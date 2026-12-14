import { getPlayerName } from '../data/database';
import {
  Club,
  EffortLevel,
  GameState,
  MatchEventLog,
  MatchFixture,
  Mentality,
  NewsItem,
  Player,
  Tactics,
} from '../types/game';
import { calculateTeamRatings, isPlayerAvailable } from './tactics';
import { advancePokalNextRound, getPokalRoundLabel, prepareRelegationFixtures } from './seasonEngine';

let eventSeq = 0;
export function makeMatchEvent(
  minute: number,
  type: MatchEventLog['type'],
  teamSide: MatchEventLog['teamSide'],
  text: string,
  extra?: { playerId?: string; assistPlayerId?: string }
): MatchEventLog {
  eventSeq += 1;
  return {
    id: `ev_${minute}_${eventSeq}_${Math.random().toString(36).slice(2, 6)}`,
    minute,
    type,
    teamSide,
    text,
    playerId: extra?.playerId,
    assistPlayerId: extra?.assistPlayerId,
  };
}

export type HalftimeSpeechType = 'ENCOURAGE' | 'ANALYZE' | 'HAIRDRYER' | 'PRAISE' | 'FIRE_STRIKERS';

export interface LiveMatchStats {
  homePossession: number;
  homeShots: number;
  awayShots: number;
  homeCorners: number;
  awayCorners: number;
  homeYellows: number;
  awayYellows: number;
  homeReds: number;
  awayReds: number;
}

export interface LiveConferenceMatch {
  fixtureId: string;
  homeClubId: string;
  awayClubId: string;
  homeName: string;
  awayName: string;
  homeShort: string;
  awayShort: string;
  homeGoals: number;
  awayGoals: number;
  lastScorerText?: string;
  justScoredSide?: 'HOME' | 'AWAY' | null;
}

export interface PenaltyKick {
  id: string;
  round: number;
  side: 'HOME' | 'AWAY';
  kickerId: string;
  kickerName: string;
  kickerStrength: number;
  keeperName: string;
  scored: boolean;
  text: string;
}

export interface LivePenaltyShootout {
  homeKicks: PenaltyKick[];
  awayKicks: PenaltyKick[];
  currentTurn: 'HOME' | 'AWAY';
  currentRound: number; // 1, 2, 3...
  homeScore: number;
  awayScore: number;
  homeShooters: Player[];
  awayShooters: Player[];
  homeGK: Player;
  awayGK: Player;
  isFinished: boolean;
  winnerSide: 'HOME' | 'AWAY' | null;
}

export interface LiveMatchSession {
  competitionLabel: string;
  userFixtureId: string | null; // null if user already eliminated in Pokal or not in Relegation
  userSide: 'HOME' | 'AWAY' | null;
  homeClubId: string | null;
  awayClubId: string | null;
  minute: number;
  maxMinutes: number;
  isKnockout: boolean;
  phase: 'PRE_MATCH' | 'FIRST_HALF' | 'HALFTIME' | 'SECOND_HALF' | 'EXTRA_TIME' | 'PENALTIES' | 'FULLTIME';
  homeGoals: number;
  awayGoals: number;
  penaltyScore?: string;
  decidedByPenalties?: boolean;
  penaltyShootout?: LivePenaltyShootout;
  attendance: number;
  events: MatchEventLog[];
  stats: LiveMatchStats;
  conference: LiveConferenceMatch[];
  userLineupIds: (string | null)[];
  userSubsUsed: number;
  userSubbedOutIds: string[];
  userYellowCardedIds: string[];
  userRedCardedIds: string[];
  opponentRedCards: number;
  goalScorerPlayerIds: string[];
  assistPlayerIds: string[];
  halftimeSpeechUsed: HalftimeSpeechType | null;
  halftimeAttackBoost: number;
  halftimeDefenseBoost: number;
  userTactics: Tactics | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function calculateMatchAttendance(homeClub: Club, awayClub: Club, isKnockout: boolean): number {
  const s = homeClub.stadium;
  const totalCap = s.standingCapacity + s.seatedCapacity + s.vipCapacity;

  // Ticket price elasticity: sweet spot around 18/44/160 in L1, 14/32/110 in L2
  const refStand = homeClub.league === 1 ? 18 : 14;
  const refSeat = homeClub.league === 1 ? 44 : 32;
  const avgPriceRatio = (s.ticketPriceStanding / refStand + s.ticketPriceSeated / refSeat) / 2;
  const pricePenalty = avgPriceRatio > 1 ? Math.max(0.42, 1 - (avgPriceRatio - 1) * 0.65) : Math.min(1.12, 1 + (1 - avgPriceRatio) * 0.15);

  const oppBonus = awayClub.reputation / 100;
  const baseFill = (homeClub.reputation / 100) * 0.52 + oppBonus * 0.34 + (isKnockout ? 0.15 : 0);
  const fillRate = clamp(baseFill * pricePenalty * (0.9 + Math.random() * 0.14), 0.25, 0.99);

  return Math.round(totalCap * fillRate);
}

function getClubGK(club: Club, players: Record<string, Player>): Player {
  const lineupId = club.tactics.lineupIds[0];
  if (lineupId && players[lineupId]) return players[lineupId];
  const allClubPlayers = Object.values(players).filter((p) => p.clubId === club.id);
  const gk = allClubPlayers.find((p) => p.position === 'TW');
  if (gk) return gk;
  return (
    allClubPlayers[0] ?? {
      id: `gk_fallback_${club.id}`,
      firstName: 'Ersatz',
      lastName: 'Torwart',
      strength: 5,
      specialAbility: null,
      position: 'TW',
    }
  );
}

export function getClubOutfieldPlayers(club: Club, players: Record<string, Player>, lineupOverride?: (string | null)[]): Player[] {
  const ids = lineupOverride ?? club.tactics.lineupIds;
  const list = ids
    .map((id) => (id ? players[id] : undefined))
    .filter((p): p is Player => Boolean(p) && p.position !== 'TW');
  if (list.length > 0) return list;
  return Object.values(players)
    .filter((p) => p.clubId === club.id && p.position !== 'TW' && isPlayerAvailable(p))
    .slice(0, 10);
}

export interface KnockoutResolution {
  homeGoals: number; // Final goals in 90m + 30m extra time
  awayGoals: number;
  decidedInExtraTime: boolean;
  decidedByPenalties: boolean;
  penaltyScore?: string;
  winnerClubId: string;
}

/**
 * Common knockout tie resolution for AI and user matches.
 * Simulates 30 min extra time (min 91 to 120) with minute-by-minute goal probabilities based on live-sim rates.
 * If still tied, simulates a penalty shootout sorted by player strength and goalkeeper ratings.
 */
export function resolveKnockoutDraw(
  homeClub: Club,
  awayClub: Club,
  players: Record<string, Player>,
  homeGoals90: number,
  awayGoals90: number,
  rng?: { rand: () => number }
): KnockoutResolution {
  const rand = rng ? rng.rand : Math.random;
  let hGoals = homeGoals90;
  let aGoals = awayGoals90;

  const hRating = calculateTeamRatings(homeClub, players);
  const aRating = calculateTeamRatings(awayClub, players);
  const hAtt = hRating.attack;
  const hDef = hRating.defense;
  const aAtt = aRating.attack;
  const aDef = aRating.defense;

  // 1. Extra Time (2 x 15 min): same probability distribution as live match simulation
  const homeChanceRate = clamp(0.052 + (hAtt - aDef) * 0.0055, 0.02, 0.11);
  const awayChanceRate = clamp(0.044 + (aAtt - hDef) * 0.005, 0.018, 0.1);
  const homeGoalProb = clamp(0.27 + (hAtt - aRating.goalkeeper) * 0.026, 0.14, 0.48);
  const awayGoalProb = clamp(0.25 + (aAtt - hRating.goalkeeper) * 0.026, 0.12, 0.46);

  for (let m = 91; m <= 120; m++) {
    const roll = rand();
    if (roll < homeChanceRate) {
      if (rand() < homeGoalProb) {
        hGoals += 1;
      }
    } else if (roll < homeChanceRate + awayChanceRate) {
      if (rand() < awayGoalProb) {
        aGoals += 1;
      }
    }
  }

  if (hGoals !== aGoals) {
    return {
      homeGoals: hGoals,
      awayGoals: aGoals,
      decidedInExtraTime: true,
      decidedByPenalties: false,
      winnerClubId: hGoals > aGoals ? homeClub.id : awayClub.id,
    };
  }

  // 2. Penalty Shootout
  const homeShooters = getClubOutfieldPlayers(homeClub, players).sort((a, b) => b.strength - a.strength);
  const awayShooters = getClubOutfieldPlayers(awayClub, players).sort((a, b) => b.strength - a.strength);
  const homeGK = getClubGK(homeClub, players);
  const awayGK = getClubGK(awayClub, players);

  let hPen = 0;
  let aPen = 0;

  // 5 standard rounds
  for (let r = 1; r <= 5; r++) {
    const hShooter = homeShooters[(r - 1) % Math.max(1, homeShooters.length)];
    const hProb = clamp(
      0.76 + ((hShooter?.strength ?? 6) - (awayGK?.strength ?? 6)) * 0.035 + (awayGK?.specialAbility === 'Elfmetertöter' ? -0.15 : 0),
      0.35,
      0.95
    );
    if (rand() < hProb) hPen++;

    const remAway = 5 - (r - 1);
    const remHome = 5 - r;
    if (hPen > aPen + remAway || aPen > hPen + remHome) {
      break;
    }

    const aShooter = awayShooters[(r - 1) % Math.max(1, awayShooters.length)];
    const aProb = clamp(
      0.76 + ((aShooter?.strength ?? 6) - (homeGK?.strength ?? 6)) * 0.035 + (homeGK?.specialAbility === 'Elfmetertöter' ? -0.15 : 0),
      0.35,
      0.95
    );
    if (rand() < aProb) aPen++;

    const remAwayAfter = 5 - r;
    if (hPen > aPen + remAwayAfter || aPen > hPen + remHome) {
      break;
    }
  }

  // Sudden death if tied after 5 kicks each
  if (hPen === aPen) {
    let sdRound = 6;
    while (hPen === aPen && sdRound <= 30) {
      const hShooter = homeShooters[(sdRound - 1) % Math.max(1, homeShooters.length)];
      const aShooter = awayShooters[(sdRound - 1) % Math.max(1, awayShooters.length)];
      const hProb = clamp(
        0.76 + ((hShooter?.strength ?? 6) - (awayGK?.strength ?? 6)) * 0.035 + (awayGK?.specialAbility === 'Elfmetertöter' ? -0.15 : 0),
        0.35,
        0.95
      );
      const aProb = clamp(
        0.76 + ((aShooter?.strength ?? 6) - (homeGK?.strength ?? 6)) * 0.035 + (homeGK?.specialAbility === 'Elfmetertöter' ? -0.15 : 0),
        0.35,
        0.95
      );
      const hScored = rand() < hProb;
      const aScored = rand() < aProb;
      if (hScored) hPen++;
      if (aScored) aPen++;
      sdRound++;
    }
    if (hPen === aPen) {
      hPen++;
    }
  }

  return {
    homeGoals: hGoals,
    awayGoals: aGoals,
    decidedInExtraTime: false,
    decidedByPenalties: true,
    penaltyScore: `${hPen}:${aPen}`,
    winnerClubId: hPen > aPen ? homeClub.id : awayClub.id,
  };
}

function simulateQuickMatch(
  fixture: MatchFixture,
  clubs: Record<string, Club>,
  players: Record<string, Player>,
  isKnockout: boolean
): {
  homeGoals: number;
  awayGoals: number;
  attendance: number;
  decidedByPenalties?: boolean;
  penaltyScore?: string;
} {
  const home = clubs[fixture.homeClubId];
  const away = clubs[fixture.awayClubId];
  if (!home || !away) {
    return { homeGoals: 1, awayGoals: 1, attendance: 12000 };
  }
  const hRatings = calculateTeamRatings(home, players);
  const aRatings = calculateTeamRatings(away, players);
  const homeAdv = 4.5;
  const diff = hRatings.totalStrength + homeAdv - aRatings.totalStrength;

  const hExpected = clamp(1.42 + diff * 0.055, 0.35, 3.8);
  const aExpected = clamp(1.15 - diff * 0.05, 0.25, 3.4);

  const sampleGoals = (lambda: number) => {
    let g = 0;
    const L = Math.exp(-lambda);
    let p = 1;
    do {
      g++;
      p *= Math.random();
    } while (p > L && g < 8);
    return g - 1;
  };

  let hg = sampleGoals(hExpected);
  let ag = sampleGoals(aExpected);
  let decidedByPenalties = false;
  let penaltyScore: string | undefined;

  if (isKnockout && hg === ag) {
    const res = resolveKnockoutDraw(home, away, players, hg, ag);
    hg = res.homeGoals;
    ag = res.awayGoals;
    decidedByPenalties = res.decidedByPenalties;
    penaltyScore = res.penaltyScore;
  }

  return {
    homeGoals: hg,
    awayGoals: ag,
    attendance: calculateMatchAttendance(home, away, isKnockout),
    decidedByPenalties,
    penaltyScore,
  };
}

export function initLiveMatchday(state: GameState): LiveMatchSession {
  const cal = state.calendar[state.weekIndex];
  const userClub = state.clubs[state.userClubId];

  let activeFixtures: MatchFixture[] = [];
  let isKnockout = false;
  let competitionLabel = cal.label;

  if (cal.type === 'LIGA') {
    const round = cal.leagueRound ?? 1;
    activeFixtures =
      userClub.league === 1
        ? state.fixturesL1.filter((f) => f.round === round)
        : state.fixturesL2.filter((f) => f.round === round);
    competitionLabel = `${userClub.league}. Liga · ${cal.label}`;
  } else if (cal.type === 'POKAL') {
    isKnockout = true;
    activeFixtures = state.pokalFixtures.filter((f) => f.round === state.pokalRound);
    competitionLabel = `Vereinspokal · ${getPokalRoundLabel(state.pokalRound)}`;
  } else if (cal.type === 'RELEGATION') {
    const legNum: 1 | 2 = cal.relegationLeg ?? (state.relegationFixtures[0]?.played ? 2 : 1);
    const legFix = state.relegationFixtures.find((f) => f.round === legNum);
    activeFixtures = legFix ? [legFix] : [];
    isKnockout = legNum === 2; // Only Leg 2 can trigger ET and penalties upon aggregate tie
    competitionLabel = `Relegation 1. / 2. Liga · ${legNum === 1 ? 'Hinspiel' : 'Rückspiel'}`;
  }

  const userFixture = activeFixtures.find((f) => f.homeClubId === userClub.id || f.awayClubId === userClub.id) ?? null;

  const conference: LiveConferenceMatch[] = activeFixtures
    .filter((f) => f.id !== userFixture?.id)
    .map((f) => {
      const h = state.clubs[f.homeClubId];
      const a = state.clubs[f.awayClubId];
      return {
        fixtureId: f.id,
        homeClubId: f.homeClubId,
        awayClubId: f.awayClubId,
        homeName: h?.name ?? 'Heim',
        awayName: a?.name ?? 'Gast',
        homeShort: h?.shortName ?? 'HM',
        awayShort: a?.shortName ?? 'GT',
        homeGoals: 0,
        awayGoals: 0,
        justScoredSide: null,
      };
    });

  if (!userFixture) {
    // User isn't playing in this Pokal/Relegation round: still allow watching the conference!
    return {
      competitionLabel,
      userFixtureId: null,
      userSide: null,
      homeClubId: null,
      awayClubId: null,
      minute: 0,
      maxMinutes: 90,
      isKnockout,
      phase: 'PRE_MATCH',
      homeGoals: 0,
      awayGoals: 0,
      attendance: 0,
      events: [
        makeMatchEvent(
          0,
          'KICKOFF',
          'NEUTRAL',
          'Ihr Verein hat heute spielfrei – Sie verfolgen die Live-Konferenz im Taktik-Studio.'
        ),
      ],
      stats: {
        homePossession: 50,
        homeShots: 0,
        awayShots: 0,
        homeCorners: 0,
        awayCorners: 0,
        homeYellows: 0,
        awayYellows: 0,
        homeReds: 0,
        awayReds: 0,
      },
      conference,
      userLineupIds: [...userClub.tactics.lineupIds],
      userSubsUsed: 0,
      userSubbedOutIds: [],
      userYellowCardedIds: [],
      userRedCardedIds: [],
      opponentRedCards: 0,
      goalScorerPlayerIds: [],
      assistPlayerIds: [],
      halftimeSpeechUsed: null,
      halftimeAttackBoost: 0,
      halftimeDefenseBoost: 0,
      userTactics: { ...userClub.tactics },
    };
  }

  const homeClub = state.clubs[userFixture.homeClubId];
  const awayClub = state.clubs[userFixture.awayClubId];
  const userSide = userFixture.homeClubId === userClub.id ? 'HOME' : 'AWAY';
  const attendance = calculateMatchAttendance(homeClub, awayClub, isKnockout);

  return {
    competitionLabel,
    userFixtureId: userFixture.id,
    userSide,
    homeClubId: homeClub.id,
    awayClubId: awayClub.id,
    minute: 0,
    maxMinutes: 90,
    isKnockout,
    phase: 'PRE_MATCH',
    homeGoals: 0,
    awayGoals: 0,
    attendance,
    events: [
      makeMatchEvent(
        0,
        'KICKOFF',
        'NEUTRAL',
        `${attendance.toLocaleString('de-DE')} Zuschauer im ${homeClub.stadium.name}. Gleich pfeift der Schiedsrichter an!`
      ),
    ],
    stats: {
      homePossession: 50,
      homeShots: 0,
      awayShots: 0,
      homeCorners: 0,
      awayCorners: 0,
      homeYellows: 0,
      awayYellows: 0,
      homeReds: 0,
      awayReds: 0,
    },
    conference,
    userLineupIds: [...userClub.tactics.lineupIds],
    userSubsUsed: 0,
    userSubbedOutIds: [],
    userYellowCardedIds: [],
    userRedCardedIds: [],
    opponentRedCards: 0,
    goalScorerPlayerIds: [],
    assistPlayerIds: [],
    halftimeSpeechUsed: null,
    halftimeAttackBoost: 0,
    halftimeDefenseBoost: 0,
    userTactics: { ...userClub.tactics },
  };
}

function pickWeightedScorer(teamPlayers: Player[]): { scorer?: Player; assister?: Player } {
  const outfield = teamPlayers.filter((p) => p.position !== 'TW');
  if (outfield.length === 0) return {};

  const weights = outfield.map((p) => {
    let w = p.strength * 1.1;
    if (p.position === 'ST') w *= 3.2;
    else if (p.position === 'OM' || p.position === 'LA' || p.position === 'RA') w *= 2.1;
    else if (p.position === 'ZM') w *= 1.3;
    else if (p.position === 'IV') w *= 0.45;
    if (p.specialAbility === 'Knipser') w *= 1.35;
    if (p.specialAbility === 'Joker') w *= 1.15;
    return w;
  });

  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * totalW;
  let scorer = outfield[0];
  for (let i = 0; i < outfield.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      scorer = outfield[i];
      break;
    }
  }

  const others = outfield.filter((p) => p.id !== scorer.id);
  const assister = others.length > 0 ? others[Math.floor(Math.random() * others.length)] : undefined;
  return { scorer, assister };
}

export function applyHalftimeSpeech(session: LiveMatchSession, speech: HalftimeSpeechType): LiveMatchSession {
  let attackBoost = 0;
  let defenseBoost = 0;
  let text = '';

  const isTrailing =
    session.userSide === 'HOME' ? session.homeGoals < session.awayGoals : session.awayGoals < session.homeGoals;
  const isLeading =
    session.userSide === 'HOME' ? session.homeGoals > session.awayGoals : session.awayGoals > session.homeGoals;

  switch (speech) {
    case 'ENCOURAGE':
      attackBoost = 0.7;
      defenseBoost = 0.6;
      text = 'Halbzeitansprache („Kopf hoch & weiter!“): Die Mannschaft wirkt spürbar belebt und glaubt an sich.';
      break;
    case 'ANALYZE':
      attackBoost = 0.4;
      defenseBoost = 1.0;
      text = 'Halbzeitansprache („Taktische Analyse“): Ruhige Korrekturen an der Taktiktafel – die Defensive steht geordneter.';
      break;
    case 'HAIRDRYER':
      attackBoost = isTrailing ? 1.7 : 0.5;
      defenseBoost = isTrailing ? 0.2 : -0.4;
      text = isTrailing
        ? 'Halbzeitansprache („Kabinenpredigt!“): Es scheppert in der Kabine! Mit hochroten Köpfen stürmen die Spieler wieder auf den Platz.'
        : 'Halbzeitansprache („Kabinenpredigt!“): Einige Spieler wirken nach der lauten Kritik trotz Führung etwas verunsichert.';
      break;
    case 'PRAISE':
      attackBoost = isLeading ? 1.1 : 0.2;
      defenseBoost = isLeading ? 0.9 : 0.1;
      text = isLeading
        ? 'Halbzeitansprache („Weiter so!“): Die Brust ist breit, das Team strotzt vor Spielfreude.'
        : 'Halbzeitansprache („Lob“): Nett gemeint, aber bei diesem Spielstand hätte etwas mehr Feuer nicht geschadet.';
      break;
    case 'FIRE_STRIKERS':
      attackBoost = 1.4;
      defenseBoost = -0.2;
      text = 'Halbzeitansprache („Mehr Zug zum Tor!“): Die Offensivabteilung bekommt klare Ansagen – jetzt wird früher geschossen.';
      break;
  }

  return {
    ...session,
    phase: 'SECOND_HALF',
    halftimeSpeechUsed: speech,
    halftimeAttackBoost: attackBoost,
    halftimeDefenseBoost: defenseBoost,
    events: [
      ...session.events,
      makeMatchEvent(45, 'HALFTIME', session.userSide ?? 'NEUTRAL', text),
    ],
  };
}

export function initPenaltyShootout(
  session: LiveMatchSession,
  homeClub: Club,
  awayClub: Club,
  players: Record<string, Player>
): LivePenaltyShootout {
  const homeShooters = getClubOutfieldPlayers(homeClub, players, session.userSide === 'HOME' ? session.userLineupIds : undefined)
    .sort((a, b) => b.strength - a.strength);
  const awayShooters = getClubOutfieldPlayers(awayClub, players, session.userSide === 'AWAY' ? session.userLineupIds : undefined)
    .sort((a, b) => b.strength - a.strength);
  const homeGK = getClubGK(homeClub, players);
  const awayGK = getClubGK(awayClub, players);

  return {
    homeKicks: [],
    awayKicks: [],
    currentTurn: 'HOME',
    currentRound: 1,
    homeScore: 0,
    awayScore: 0,
    homeShooters,
    awayShooters,
    homeGK,
    awayGK,
    isFinished: false,
    winnerSide: null,
  };
}

export function stepPenaltyKick(session: LiveMatchSession, state: GameState): LiveMatchSession {
  if (session.phase !== 'PENALTIES' || !session.homeClubId || !session.awayClubId) {
    return session;
  }

  const homeClub = state.clubs[session.homeClubId];
  const awayClub = state.clubs[session.awayClubId];
  if (!homeClub || !awayClub) return session;

  const shootout: LivePenaltyShootout = session.penaltyShootout
    ? {
        ...session.penaltyShootout,
        homeKicks: [...session.penaltyShootout.homeKicks],
        awayKicks: [...session.penaltyShootout.awayKicks],
      }
    : initPenaltyShootout(session, homeClub, awayClub, state.players);

  if (shootout.isFinished) {
    return {
      ...session,
      phase: 'FULLTIME',
    };
  }

  const events = [...session.events];
  const turn = shootout.currentTurn;
  const isHomeTurn = turn === 'HOME';

  const shooter = isHomeTurn
    ? shootout.homeShooters[shootout.homeKicks.length % Math.max(1, shootout.homeShooters.length)]
    : shootout.awayShooters[shootout.awayKicks.length % Math.max(1, shootout.awayShooters.length)];
  const keeper = isHomeTurn ? shootout.awayGK : shootout.homeGK;

  const shooterName = shooter ? getPlayerName(shooter) : isHomeTurn ? homeClub.shortName : awayClub.shortName;
  const keeperName = keeper ? getPlayerName(keeper) : isHomeTurn ? awayClub.shortName : homeClub.shortName;
  const shooterStr = shooter?.strength ?? 6;
  const keeperStr = keeper?.strength ?? 6;

  const prob = clamp(
    0.76 + (shooterStr - keeperStr) * 0.035 + (keeper?.specialAbility === 'Elfmetertöter' ? -0.15 : 0),
    0.35,
    0.95
  );
  const scored = Math.random() < prob;

  const kickId = `pen_${turn}_r${shootout.currentRound}_${Date.now()}`;
  const kickText = scored
    ? pick([
        `${shooterName} läuft an ... VERWANDELT! Eiskalt ins Eck, keine Chance für ${keeperName}!`,
        `TOR! ${shooterName} verlädt ${keeperName} und schiebt souverän unten rechts ein!`,
        `DRIN! Krachender Schuss von ${shooterName} unter die Latte!`,
      ])
    : pick([
        `GEHALTEN! ${keeperName} ahnt die Ecke und fischt den Schuss von ${shooterName} aus dem Winkel!`,
        `VERSCHOSSEN! ${shooterName} setzt den Ball an den Außenpfosten! Das Stadion bebt!`,
        `VORBEI! ${shooterName} zielt zu genau und verfehlt das Tor um Zentimeter!`,
      ]);

  const kick: PenaltyKick = {
    id: kickId,
    round: shootout.currentRound,
    side: turn,
    kickerId: shooter?.id ?? kickId,
    kickerName: shooterName,
    kickerStrength: shooterStr,
    keeperName,
    scored,
    text: kickText,
  };

  if (isHomeTurn) {
    shootout.homeKicks.push(kick);
    if (scored) shootout.homeScore += 1;
    events.push(
      makeMatchEvent(
        120,
        scored ? 'GOAL' : 'PENALTY_MISS',
        'HOME',
        `Elfmeter [${homeClub.shortName}]: ${kickText} (${shootout.homeScore}:${shootout.awayScore})`,
        { playerId: shooter?.id }
      )
    );
  } else {
    shootout.awayKicks.push(kick);
    if (scored) shootout.awayScore += 1;
    events.push(
      makeMatchEvent(
        120,
        scored ? 'GOAL' : 'PENALTY_MISS',
        'AWAY',
        `Elfmeter [${awayClub.shortName}]: ${kickText} (${shootout.homeScore}:${shootout.awayScore})`,
        { playerId: shooter?.id }
      )
    );
  }

  // Check if shootout has concluded
  let isFinished = false;
  let winnerSide: 'HOME' | 'AWAY' | null = null;

  if (isHomeTurn) {
    // Check if away team can mathematically no longer catch up in regular 5 rounds
    if (shootout.currentRound <= 5) {
      const remAway = 5 - shootout.awayKicks.length;
      if (shootout.homeScore > shootout.awayScore + remAway) {
        isFinished = true;
        winnerSide = 'HOME';
      }
    }
    shootout.currentTurn = 'AWAY';
  } else {
    // Away just kicked, round complete!
    if (shootout.currentRound < 5) {
      const remHome = 5 - shootout.homeKicks.length;
      const remAway = 5 - shootout.awayKicks.length;
      if (shootout.awayScore > shootout.homeScore + remHome) {
        isFinished = true;
        winnerSide = 'AWAY';
      } else if (shootout.homeScore > shootout.awayScore + remAway) {
        isFinished = true;
        winnerSide = 'HOME';
      }
    } else {
      // 5 or more rounds: if scores differ, shootout is complete!
      if (shootout.homeScore !== shootout.awayScore) {
        isFinished = true;
        winnerSide = shootout.homeScore > shootout.awayScore ? 'HOME' : 'AWAY';
      }
    }

    if (!isFinished) {
      shootout.currentRound += 1;
      shootout.currentTurn = 'HOME';
    }
  }

  let nextPhase: LiveMatchSession['phase'] = 'PENALTIES';
  let penaltyScore = session.penaltyScore;
  let decidedByPenalties = session.decidedByPenalties;

  if (isFinished && winnerSide) {
    shootout.isFinished = true;
    shootout.winnerSide = winnerSide;
    decidedByPenalties = true;
    penaltyScore = `${shootout.homeScore}:${shootout.awayScore}`;
    nextPhase = 'FULLTIME';

    const winnerClub = winnerSide === 'HOME' ? homeClub : awayClub;
    events.push(
      makeMatchEvent(
        120,
        'FULLTIME',
        winnerSide,
        `ENTSCHEIDUNG IM ELFMETERSCHIESSEN! ${winnerClub.name} gewinnt das Drama vom Punkt mit ${penaltyScore}!`
      )
    );
  }

  return {
    ...session,
    phase: nextPhase,
    penaltyScore,
    decidedByPenalties,
    penaltyShootout: shootout,
    events,
  };
}

export function stepLiveMatchMinute(session: LiveMatchSession, state: GameState): LiveMatchSession {
  if (session.phase === 'FULLTIME' || session.phase === 'HALFTIME') {
    return session;
  }

  // If we are in penalty shootout, delegate to single kick step
  if (session.phase === 'PENALTIES') {
    return stepPenaltyKick(session, state);
  }

  const nextMin = session.minute + 1;
  const events = [...session.events];
  const stats = { ...session.stats };
  let homeGoals = session.homeGoals;
  let awayGoals = session.awayGoals;
  const userYellows = [...session.userYellowCardedIds];
  const userReds = [...session.userRedCardedIds];
  let oppReds = session.opponentRedCards;
  const goalScorers = [...session.goalScorerPlayerIds];
  const assisters = [...session.assistPlayerIds];

  // Update Conference matches simultaneously
  const conference = session.conference.map((cm) => {
    const hClub = state.clubs[cm.homeClubId];
    const aClub = state.clubs[cm.awayClubId];
    if (!hClub || !aClub) return { ...cm, justScoredSide: null };

    const hStr = calculateTeamRatings(hClub, state.players).totalStrength + 3.5;
    const aStr = calculateTeamRatings(aClub, state.players).totalStrength;
    const hProb = clamp(0.015 + (hStr - aStr) * 0.0005, 0.004, 0.032);
    const aProb = clamp(0.012 + (aStr - hStr) * 0.0005, 0.004, 0.03);

    const r = Math.random();
    if (r < hProb) {
      const hPlayers = getClubOutfieldPlayers(hClub, state.players);
      const { scorer } = pickWeightedScorer(hPlayers);
      return {
        ...cm,
        homeGoals: cm.homeGoals + 1,
        justScoredSide: 'HOME' as const,
        lastScorerText: `${nextMin}' ${scorer ? getPlayerName(scorer) : hClub.shortName}`,
      };
    }
    if (r < hProb + aProb) {
      const aPlayers = getClubOutfieldPlayers(aClub, state.players);
      const { scorer } = pickWeightedScorer(aPlayers);
      return {
        ...cm,
        awayGoals: cm.awayGoals + 1,
        justScoredSide: 'AWAY' as const,
        lastScorerText: `${nextMin}' ${scorer ? getPlayerName(scorer) : aClub.shortName}`,
      };
    }
    return { ...cm, justScoredSide: null };
  });

  // Check kickoff message on minute 1
  if (nextMin === 1) {
    events.push(makeMatchEvent(1, 'KICKOFF', 'NEUTRAL', 'Anpfiff! Der Ball rollt.'));
  }

  // Simulate user's match minute if user is playing
  if (session.userFixtureId && session.homeClubId && session.awayClubId && session.userSide) {
    const homeClub = state.clubs[session.homeClubId];
    const awayClub = state.clubs[session.awayClubId];

    const effectiveHomeClub: Club =
      session.userSide === 'HOME' && session.userTactics
        ? { ...homeClub, tactics: { ...session.userTactics, lineupIds: session.userLineupIds } }
        : homeClub;
    const effectiveAwayClub: Club =
      session.userSide === 'AWAY' && session.userTactics
        ? { ...awayClub, tactics: { ...session.userTactics, lineupIds: session.userLineupIds } }
        : awayClub;

    const hRating = calculateTeamRatings(effectiveHomeClub, state.players);
    const aRating = calculateTeamRatings(effectiveAwayClub, state.players);

    const hAtt = hRating.attack + (session.userSide === 'HOME' ? session.halftimeAttackBoost : 0);
    const hDef = hRating.defense + (session.userSide === 'HOME' ? session.halftimeDefenseBoost : 0);
    const aAtt = aRating.attack + (session.userSide === 'AWAY' ? session.halftimeAttackBoost : 0);
    const aDef = aRating.defense + (session.userSide === 'AWAY' ? session.halftimeDefenseBoost : 0);

    // Red card penalty
    const userRedPenalty = userReds.length * 1.4;
    const oppRedPenalty = oppReds * 1.4;
    const hEff = hRating.totalStrength + 3.5 - (session.userSide === 'HOME' ? userRedPenalty : oppRedPenalty);
    const aEff = aRating.totalStrength - (session.userSide === 'AWAY' ? userRedPenalty : oppRedPenalty);

    // Smooth possession adjustment
    const targetPoss = clamp(50 + (hEff - aEff) * 1.15, 30, 72);
    stats.homePossession = Math.round(stats.homePossession * 0.9 + targetPoss * 0.1);

    const hTeamPlayers = getClubOutfieldPlayers(effectiveHomeClub, state.players);
    const aTeamPlayers = getClubOutfieldPlayers(effectiveAwayClub, state.players);

    const homeChanceRate = clamp(0.052 + (hAtt - aDef) * 0.0055, 0.02, 0.11);
    const awayChanceRate = clamp(0.044 + (aAtt - hDef) * 0.005, 0.018, 0.1);

    const roll = Math.random();
    if (roll < homeChanceRate) {
      stats.homeShots += 1;
      const { scorer, assister } = pickWeightedScorer(hTeamPlayers);
      const gkRating = aRating.goalkeeper;
      const goalProb = clamp(0.27 + (hAtt - gkRating) * 0.026, 0.14, 0.48);

      if (Math.random() < goalProb) {
        homeGoals += 1;
        if (scorer) goalScorers.push(scorer.id);
        if (assister) assisters.push(assister.id);
        const sName = scorer ? getPlayerName(scorer) : homeClub.shortName;
        const aName = assister ? getPlayerName(assister) : '';
        const goalTexts = [
          `TOOOOR für ${homeClub.name}! ${sName} hämmert die Kugel nach Zuspiel von ${aName} unhaltbar ins linke Eck!`,
          `TOR! Traumflanke von ${aName} — ${sName} steigt am höchsten und köpft wuchtig ein!`,
          `TOR für ${homeClub.shortName}! ${sName} tanzt im Strafraum zwei Gegenspieler aus und schiebt eiskalt ein!`,
          `JUBEL IM ${homeClub.stadium.name.toUpperCase()}! ${sName} zieht aus 22 Metern ab – Traumtor in den Winkel!`,
        ];
        events.push(
          makeMatchEvent(nextMin, 'GOAL', 'HOME', pick(goalTexts), {
            playerId: scorer?.id,
            assistPlayerId: assister?.id,
          })
        );
      } else if (Math.random() < 0.48) {
        if (Math.random() < 0.45) stats.homeCorners += 1;
        const sName = scorer ? getPlayerName(scorer) : 'Der Stürmer';
        events.push(
          makeMatchEvent(
            nextMin,
            'SAVE',
            'HOME',
            pick([
              `Riesentat! ${sName} kommt frei zum Abschluss, doch der Gästetorwart lenkt den Ball noch an die Latte!`,
              `Knapp vorbei! ${sName} prüft den Keeper aus spitzem Winkel – Ecke für ${homeClub.shortName}.`,
              `Pfosten! Das Aluminium rettet ${awayClub.shortName} nach einem Gewaltschuss von ${sName}!`,
            ])
          )
        );
      }
    } else if (roll < homeChanceRate + awayChanceRate) {
      stats.awayShots += 1;
      const { scorer, assister } = pickWeightedScorer(aTeamPlayers);
      const gkRating = hRating.goalkeeper;
      const goalProb = clamp(0.25 + (aAtt - gkRating) * 0.026, 0.12, 0.46);

      if (Math.random() < goalProb) {
        awayGoals += 1;
        if (scorer) goalScorers.push(scorer.id);
        if (assister) assisters.push(assister.id);
        const sName = scorer ? getPlayerName(scorer) : awayClub.shortName;
        const aName = assister ? getPlayerName(assister) : '';
        events.push(
          makeMatchEvent(
            nextMin,
            'GOAL',
            'AWAY',
            pick([
              `TOR für ${awayClub.name}! Blitzkonter über ${aName}, ${sName} vollendet trocken ins kurze Eck!`,
              `Aus dem Nichts schlägt ${awayClub.shortName} zu! ${sName} stochert den Ball nach einer Ecke über die Linie.`,
              `TOOOOR für die Gäste! ${sName} verwandelt einen präzisen Steckpass eiskalt.`,
            ]),
            {
              playerId: scorer?.id,
              assistPlayerId: assister?.id,
            }
          )
        );
      } else if (Math.random() < 0.48) {
        if (Math.random() < 0.45) stats.awayCorners += 1;
        const sName = scorer ? getPlayerName(scorer) : 'Der Angreifer';
        events.push(
          makeMatchEvent(
            nextMin,
            'SAVE',
            'AWAY',
            pick([
              `Glanzparade! Unser Schlussmann fischt den Schlenzer von ${sName} aus dem Kreuzeck.`,
              `Durchatmen im Stadion: ${sName} verzieht aus 14 Metern hauchdünn.`,
            ])
          )
        );
      }
    } else {
      // Cards / Foul check based on effort level
      const userEffort: EffortLevel = session.userTactics?.effort ?? 'NORMAL';
      const cardMod = userEffort === 'BRUTAL' ? 2.1 : userEffort === 'VOLLGAS' ? 1.4 : userEffort === 'SCHONEN' ? 0.55 : 1.0;
      if (Math.random() < 0.024 * cardMod) {
        const isUserFoul = Math.random() < (userEffort === 'BRUTAL' ? 0.65 : 0.48);
        const side: 'HOME' | 'AWAY' = isUserFoul ? session.userSide : session.userSide === 'HOME' ? 'AWAY' : 'HOME';
        const pool = side === 'HOME' ? hTeamPlayers : aTeamPlayers;
        const offender = pool.filter((p) => p.position !== 'TW' && !userReds.includes(p.id))[
          Math.floor(Math.random() * Math.max(1, pool.length - 1))
        ];

        if (offender) {
          const alreadyYellow = isUserFoul && userYellows.includes(offender.id);
          if (alreadyYellow || (Math.random() < 0.05 && nextMin > 25)) {
            if (side === 'HOME') stats.homeReds += 1;
            else stats.awayReds += 1;
            if (isUserFoul) userReds.push(offender.id);
            else oppReds += 1;
            events.push(
              makeMatchEvent(
                nextMin,
                'RED',
                side,
                `${alreadyYellow ? 'GELB-ROT' : 'ROTE KARTE'} für ${getPlayerName(offender)} (${
                  side === 'HOME' ? homeClub.shortName : awayClub.shortName
                })! Überhartes Einsteigen an der Seitenlinie.`,
                { playerId: offender.id }
              )
            );
          } else {
            if (side === 'HOME') stats.homeYellows += 1;
            else stats.awayYellows += 1;
            if (isUserFoul) userYellows.push(offender.id);
            events.push(
              makeMatchEvent(
                nextMin,
                'YELLOW',
                side,
                `Gelbe Karte für ${getPlayerName(offender)} (${
                  side === 'HOME' ? homeClub.shortName : awayClub.shortName
                }) nach taktischem Trikotzupfer.`,
                { playerId: offender.id }
              )
            );
          }
        }
      } else if (nextMin === 25 || nextMin === 68) {
        events.push(
          makeMatchEvent(
            nextMin,
            'CHANCE',
            'NEUTRAL',
            nextMin === 25
              ? 'Intensive Zweikämpfe im Mittelfeld – beide Trainer geben lautstark Kommandos von der Seitenlinie.'
              : 'Die Schlussphase bahnt sich an. Erste Spieler greifen sich an die Waden.'
          )
        );
      }
    }
  }

  // Handle Halftime & Fulltime / Extra Time transitions
  let nextPhase: LiveMatchSession['phase'] = session.phase === 'PRE_MATCH' ? 'FIRST_HALF' : session.phase;
  let maxMinutes = session.maxMinutes;
  let penaltyScore = session.penaltyScore;
  let decidedByPenalties = session.decidedByPenalties;
  let penaltyShootout = session.penaltyShootout;

  const cal = state.calendar[state.weekIndex];

  if (nextMin === 45 && nextPhase === 'FIRST_HALF') {
    if (session.userFixtureId) {
      nextPhase = 'HALFTIME';
      events.push(
        makeMatchEvent(
          45,
          'HALFTIME',
          'NEUTRAL',
          `Halbzeitpfiff! Zwischenstand: ${homeGoals}:${awayGoals}. Zeit für die Kabinenansprache.`
        )
      );
    } else {
      nextPhase = 'SECOND_HALF';
      events.push(
        makeMatchEvent(45, 'HALFTIME', 'NEUTRAL', 'Halbzeit auf allen Plätzen der Konferenz.')
      );
    }
  } else if (nextMin >= maxMinutes) {
    // Check if match needs Extra Time at 90 minutes
    const isPokalTie = cal.type === 'POKAL' && session.isKnockout && homeGoals === awayGoals;
    let isRelegationLeg2Tie = false;

    if (cal.type === 'RELEGATION' && cal.relegationLeg === 2 && session.isKnockout) {
      // In Leg 2: Home is Club 3 (L2), Away is Club 16 (L1)
      const leg1 = state.relegationFixtures.find((f) => f.round === 1);
      const club3Total = (leg1?.awayGoals ?? 0) + homeGoals;
      const club16Total = (leg1?.homeGoals ?? 0) + awayGoals;
      isRelegationLeg2Tie = club3Total === club16Total;
    }

    if (maxMinutes === 90 && session.userFixtureId && (isPokalTie || isRelegationLeg2Tie)) {
      // Go to Extra Time (2 x 15 minutes)!
      maxMinutes = 120;
      nextPhase = 'EXTRA_TIME';
      events.push(
        makeMatchEvent(
          90,
          'HALFTIME',
          'NEUTRAL',
          isRelegationLeg2Tie
            ? '90 Minuten vorbei – Gesamtergebnis ausgeglichen! Es geht in die Verlängerung (2 × 15 Minuten)!'
            : '90 Minuten vorbei – Unentschieden! Es geht in die Verlängerung (2 × 15 Minuten)!'
        )
      );
    } else if (maxMinutes === 120 && session.userFixtureId && (isPokalTie || isRelegationLeg2Tie)) {
      // Still tied after Extra Time: Transition to animated PENALTIES phase!
      nextPhase = 'PENALTIES';
      const homeClub = state.clubs[session.homeClubId!];
      const awayClub = state.clubs[session.awayClubId!];
      penaltyShootout = initPenaltyShootout(session, homeClub, awayClub, state.players);
      events.push(
        makeMatchEvent(
          120,
          'HALFTIME',
          'NEUTRAL',
          '120 Minuten gespielt – Gleichstand! Nervenkrieg vom Punkt: Elfmeterschießen!'
        )
      );
    } else {
      nextPhase = 'FULLTIME';
      events.push(
        makeMatchEvent(
          nextMin,
          'FULLTIME',
          'NEUTRAL',
          session.userFixtureId
            ? `Schlusspfiff! Endstand ${homeGoals}:${awayGoals}.`
            : 'Schlusspfiff in der Konferenz!'
        )
      );
    }
  }

  return {
    ...session,
    minute: nextMin,
    maxMinutes,
    phase: nextPhase,
    homeGoals,
    awayGoals,
    penaltyScore,
    decidedByPenalties,
    penaltyShootout,
    events,
    stats,
    conference,
    userYellowCardedIds: userYellows,
    userRedCardedIds: userReds,
    opponentRedCards: oppReds,
    goalScorerPlayerIds: goalScorers,
    assistPlayerIds: assisters,
  };
}

export function fastForwardMatchToEnd(session: LiveMatchSession, state: GameState): LiveMatchSession {
  let curr = { ...session };
  if (curr.phase === 'PRE_MATCH') curr.phase = 'FIRST_HALF';
  let guard = 0;
  while (curr.phase !== 'FULLTIME' && guard < 180) {
    guard += 1;
    if (curr.phase === 'HALFTIME') {
      curr = applyHalftimeSpeech(curr, 'ANALYZE');
    } else if (curr.phase === 'PENALTIES') {
      curr = stepPenaltyKick(curr, state);
    } else {
      curr = stepLiveMatchMinute(curr, state);
    }
  }
  return curr;
}

export function finalizeMatchdayResults(session: LiveMatchSession, state: GameState): GameState {
  const cal = state.calendar[state.weekIndex];
  const nextClubs = { ...state.clubs };
  const nextPlayers = { ...state.players };
  const userClub = { ...nextClubs[state.userClubId] };
  const newNews: NewsItem[] = [...state.news];

  // Build map of simulated conference scores
  const confMap = new Map<string, LiveConferenceMatch>();
  session.conference.forEach((c) => confMap.set(c.fixtureId, c));

  const applyFixtureUpdates = (list: MatchFixture[], isKnockout: boolean): MatchFixture[] =>
    list.map((fix) => {
      if (fix.played) return fix;

      if (fix.id === session.userFixtureId) {
        return {
          ...fix,
          homeGoals: session.homeGoals,
          awayGoals: session.awayGoals,
          played: true,
          attendance: session.attendance,
          decidedByPenalties: session.decidedByPenalties,
          penaltyScore: session.penaltyScore,
          summaryHighlights: session.events
            .filter((e) => e.type === 'GOAL' || e.type === 'RED')
            .map((e) => `${e.minute}' ${e.text}`),
        };
      }

      const conf = confMap.get(fix.id);
      if (conf) {
        const home = nextClubs[fix.homeClubId];
        const away = nextClubs[fix.awayClubId];
        let hg = conf.homeGoals;
        let ag = conf.awayGoals;
        let decidedByPenalties = false;
        let penaltyScore: string | undefined;

        if (isKnockout && hg === ag) {
          const res = resolveKnockoutDraw(home, away, nextPlayers, hg, ag);
          hg = res.homeGoals;
          ag = res.awayGoals;
          decidedByPenalties = res.decidedByPenalties;
          penaltyScore = res.penaltyScore;
        }

        return {
          ...fix,
          homeGoals: hg,
          awayGoals: ag,
          played: true,
          attendance: home && away ? calculateMatchAttendance(home, away, isKnockout) : 15000,
          decidedByPenalties,
          penaltyScore,
        };
      }

      // Also simulate the other league on LIGA weeks silently!
      if (cal.type === 'LIGA' && fix.round === cal.leagueRound) {
        const sim = simulateQuickMatch(fix, nextClubs, nextPlayers, false);
        return {
          ...fix,
          homeGoals: sim.homeGoals,
          awayGoals: sim.awayGoals,
          played: true,
          attendance: sim.attendance,
        };
      }

      return fix;
    });

  let fixturesL1 = state.fixturesL1;
  let fixturesL2 = state.fixturesL2;
  let pokalFixtures = state.pokalFixtures;
  let relegationFixtures = state.relegationFixtures;

  if (cal.type === 'LIGA') {
    fixturesL1 = applyFixtureUpdates(fixturesL1, false);
    fixturesL2 = applyFixtureUpdates(fixturesL2, false);
  } else if (cal.type === 'POKAL') {
    pokalFixtures = applyFixtureUpdates(pokalFixtures, true);
  } else if (cal.type === 'RELEGATION') {
    const legNum: 1 | 2 = cal.relegationLeg ?? (state.relegationFixtures[0]?.played ? 2 : 1);
    if (legNum === 1) {
      // Leg 1 is 90 mins, no extra time/penalties
      relegationFixtures = state.relegationFixtures.map((f) => {
        if (f.round !== 1 || f.played) return f;
        if (f.id === session.userFixtureId) {
          return {
            ...f,
            homeGoals: session.homeGoals,
            awayGoals: session.awayGoals,
            played: true,
            attendance: session.attendance,
          };
        }
        const sim = simulateQuickMatch(f, nextClubs, nextPlayers, false);
        return {
          ...f,
          homeGoals: sim.homeGoals,
          awayGoals: sim.awayGoals,
          played: true,
          attendance: sim.attendance,
        };
      });
    } else {
      // Leg 2: check aggregate score with Leg 1
      const leg1 = state.relegationFixtures.find((f) => f.round === 1);
      relegationFixtures = state.relegationFixtures.map((f) => {
        if (f.round !== 2 || f.played) return f;
        if (f.id === session.userFixtureId) {
          return {
            ...f,
            homeGoals: session.homeGoals,
            awayGoals: session.awayGoals,
            played: true,
            attendance: session.attendance,
            decidedByPenalties: session.decidedByPenalties,
            penaltyScore: session.penaltyScore,
          };
        }
        // AI match simulation for Leg 2:
        const home = nextClubs[f.homeClubId];
        const away = nextClubs[f.awayClubId];
        const sim = simulateQuickMatch(f, nextClubs, nextPlayers, false);
        let hg = sim.homeGoals;
        let ag = sim.awayGoals;
        let decidedByPenalties = false;
        let penaltyScore: string | undefined;

        // In Leg 2: Home is Club 3, Away is Club 16
        const goals3 = (leg1?.awayGoals ?? 0) + hg;
        const goals16 = (leg1?.homeGoals ?? 0) + ag;
        if (goals3 === goals16) {
          const res = resolveKnockoutDraw(home, away, nextPlayers, hg, ag);
          hg = res.homeGoals;
          ag = res.awayGoals;
          decidedByPenalties = res.decidedByPenalties;
          penaltyScore = res.penaltyScore;
        }

        return {
          ...f,
          homeGoals: hg,
          awayGoals: ag,
          played: true,
          attendance: sim.attendance,
          decidedByPenalties,
          penaltyScore,
        };
      });
    }
  }

  // Credit goal scorers & match stats for ALL clubs on LIGA matchdays (keeps Torjägerkanone realistic!)
  if (cal.type === 'LIGA') {
    const playedThisRound = [...fixturesL1, ...fixturesL2].filter(
      (f) => f.round === cal.leagueRound && f.played && f.id !== session.userFixtureId
    );
    playedThisRound.forEach((f) => {
      [
        { clubId: f.homeClubId, goals: f.homeGoals ?? 0 },
        { clubId: f.awayClubId, goals: f.awayGoals ?? 0 },
      ].forEach(({ clubId, goals }) => {
        const club = nextClubs[clubId];
        if (!club) return;
        const lineup = getClubOutfieldPlayers(club, nextPlayers);
        lineup.forEach((p) => {
          nextPlayers[p.id] = {
            ...nextPlayers[p.id],
            seasonMatches: nextPlayers[p.id].seasonMatches + 1,
            ratingSum: nextPlayers[p.id].ratingSum + (2.5 + Math.random() * 1.8),
            ratingCount: nextPlayers[p.id].ratingCount + 1,
          };
        });
        for (let g = 0; g < goals; g++) {
          const { scorer, assister } = pickWeightedScorer(lineup);
          if (scorer) {
            nextPlayers[scorer.id] = {
              ...nextPlayers[scorer.id],
              seasonGoals: nextPlayers[scorer.id].seasonGoals + 1,
            };
          }
          if (assister) {
            nextPlayers[assister.id] = {
              ...nextPlayers[assister.id],
              seasonAssists: nextPlayers[assister.id].seasonAssists + 1,
            };
          }
        }
      });
    });
  }

  // User match stats, freshness, ratings, cards, gate receipts, manager stats
  let manager = { ...state.manager };
  let financeHistory = [...state.financeHistory];

  // Tick down existing suspensions for user's players BEFORE applying new cards from today
  Object.values(nextPlayers)
    .filter((p) => p.clubId === userClub.id && p.suspendedMatches > 0)
    .forEach((p) => {
      nextPlayers[p.id] = { ...p, suspendedMatches: Math.max(0, p.suspendedMatches - 1) };
    });

  if (session.userFixtureId && session.userSide) {
    const userGoals = session.userSide === 'HOME' ? session.homeGoals : session.awayGoals;
    const oppGoals = session.userSide === 'HOME' ? session.awayGoals : session.homeGoals;
    let userWon = userGoals > oppGoals;
    let userDrew = userGoals === oppGoals;

    if (session.decidedByPenalties && session.penaltyScore) {
      const [ph, pa] = session.penaltyScore.split(':').map(Number);
      userWon = session.userSide === 'HOME' ? ph > pa : pa > ph;
      userDrew = false;
    }

    // Update user players who played
    const participatedIds = new Set<string>([
      ...session.userLineupIds.filter((id): id is string => Boolean(id)),
      ...session.userSubbedOutIds,
    ]);

    const effortDrop =
      session.userTactics?.effort === 'BRUTAL' ? 17 : session.userTactics?.effort === 'VOLLGAS' ? 13 : session.userTactics?.effort === 'SCHONEN' ? 6 : 9;

    participatedIds.forEach((pid) => {
      const p = nextPlayers[pid];
      if (!p) return;
      const staminaProtection = p.stamina / 160; // better stamina reduces freshness loss
      const drop = Math.round(effortDrop * (1.25 - staminaProtection));
      const goalsByP = session.goalScorerPlayerIds.filter((id) => id === pid).length;
      const assistsByP = session.assistPlayerIds.filter((id) => id === pid).length;

      const baseGrade = userWon ? 2.4 : userDrew ? 3.2 : 4.0;
      const grade = clamp(Number((baseGrade - goalsByP * 0.55 - assistsByP * 0.3 + (Math.random() * 1.1 - 0.5)).toFixed(1)), 1.0, 6.0);

      const newYellow = session.userYellowCardedIds.includes(pid) ? p.yellowCards + 1 : p.yellowCards;
      const newRed = session.userRedCardedIds.includes(pid) ? p.redCards + 1 : p.redCards;
      const fifthYellowSusp = newYellow > p.yellowCards && newYellow % 5 === 0 ? 1 : 0;
      const redSusp = newRed > p.redCards ? 2 : 0;

      nextPlayers[pid] = {
        ...p,
        freshness: clamp(p.freshness - drop, 10, 100),
        morale: clamp(p.morale + (userWon ? 4 : userDrew ? 0 : -4), 10, 100),
        form: clamp(p.form + (userWon && grade <= 2.5 ? 1 : !userWon && grade >= 4.5 ? -1 : 0), 1, 10),
        seasonGoals: p.seasonGoals + goalsByP,
        seasonAssists: p.seasonAssists + assistsByP,
        seasonMatches: p.seasonMatches + 1,
        yellowCards: newYellow,
        redCards: newRed,
        suspendedMatches: p.suspendedMatches + fifthYellowSusp + redSusp,
        ratingSum: p.ratingSum + grade,
        ratingCount: p.ratingCount + 1,
      };

      if (fifthYellowSusp > 0 || redSusp > 0) {
        newNews.unshift({
          id: `news_susp_${pid}_${Date.now()}`,
          season: state.season,
          week: cal.week,
          category: 'VEREIN',
          title: `Sperre: ${getPlayerName(p)}`,
          body: `${getPlayerName(p)} fehlt im nächsten Pflichtspiel wegen ${redSusp > 0 ? 'Platzverweis' : 'der 5. Gelben Karte'}.`,
        });
      }
    });

    // Gate receipts (Home match) & Sponsor win bonus & Pokal prize money
    let ticketIncome = 0;
    let prizeIncome = 0;
    if (session.userSide === 'HOME') {
      const s = userClub.stadium;
      const totalCap = Math.max(1, s.standingCapacity + s.seatedCapacity + s.vipCapacity);
      const standShare = s.standingCapacity / totalCap;
      const seatShare = s.seatedCapacity / totalCap;
      const vipShare = s.vipCapacity / totalCap;
      ticketIncome = Math.round(
        session.attendance *
          (standShare * s.ticketPriceStanding + seatShare * s.ticketPriceSeated + vipShare * s.ticketPriceVip)
      );
    }

    if (userWon) {
      prizeIncome += userClub.sponsor.winBonus;
    }
    if (cal.type === 'POKAL' && userWon) {
      prizeIncome += state.pokalRound * 260000;
    }

    userClub.balance += ticketIncome + prizeIncome;

    if (financeHistory.length > 0 && financeHistory[0].week === cal.week && financeHistory[0].season === state.season) {
      const top = { ...financeHistory[0] };
      top.ticketIncome += ticketIncome;
      top.prizeIncome += prizeIncome;
      top.netResult += ticketIncome + prizeIncome;
      financeHistory[0] = top;
    }

    // Manager stats & confidence
    const confDelta = userWon ? 4 : userDrew ? 0 : -4;
    const fanDelta = userWon ? 3 : userDrew ? 0 : -3;
    const nextXp = manager.xp + (userWon ? 120 : userDrew ? 50 : 25);
    const nextLevel = Math.floor(nextXp / 600) + 1;

    manager = {
      ...manager,
      matchesManaged: manager.matchesManaged + 1,
      wins: manager.wins + (userWon ? 1 : 0),
      draws: manager.draws + (userDrew ? 1 : 0),
      losses: manager.losses + (!userWon && !userDrew ? 1 : 0),
      boardConfidence: clamp(manager.boardConfidence + confDelta, 0, 100),
      fanPopularity: clamp(manager.fanPopularity + fanDelta, 0, 100),
      xp: nextXp,
      level: nextLevel,
    };

    const oppClub = nextClubs[session.userSide === 'HOME' ? session.awayClubId! : session.homeClubId!];
    newNews.unshift({
      id: `news_match_${cal.week}_${Date.now()}`,
      season: state.season,
      week: cal.week,
      category: cal.type === 'POKAL' ? 'POKAL' : 'LIGA',
      title: `${cal.label}: ${userClub.shortName} ${userWon ? 'siegt' : userDrew ? 'remisiert' : 'verliert'} (${
        session.homeGoals
      }:${session.awayGoals}${session.penaltyScore ? ` n.E. ${session.penaltyScore}` : ''})`,
      body: `Gegen ${oppClub?.name ?? 'den Gegner'} gab es vor ${session.attendance.toLocaleString('de-DE')} Zuschauern ein ${
        session.homeGoals
      }:${session.awayGoals}.`,
    });
  }

  // Save updated club tactics back
  if (session.userTactics) {
    userClub.tactics = {
      ...session.userTactics,
      lineupIds: userClub.tactics.lineupIds,
    };
  }
  nextClubs[userClub.id] = userClub;

  let nextState: GameState = {
    ...state,
    clubs: nextClubs,
    players: nextPlayers,
    fixturesL1,
    fixturesL2,
    pokalFixtures,
    relegationFixtures,
    manager,
    financeHistory,
    news: newNews.slice(0, 60),
  };

  // Advance Pokal round if we just finished a Pokal week
  if (cal.type === 'POKAL') {
    nextState = advancePokalNextRound(nextState);
  }

  // Check if next week is Relegation -> prepare fixtures!
  const nextWeekIdx = state.weekIndex + 1;
  if (nextWeekIdx < nextState.calendar.length && nextState.calendar[nextWeekIdx].type === 'RELEGATION') {
    nextState = prepareRelegationFixtures(nextState);
  }

  // Check if season is complete!
  if (nextWeekIdx >= nextState.calendar.length) {
    return {
      ...nextState,
      phase: 'SEASON_END',
    };
  }

  // Check manager firing threshold (< 15% confidence after at least 8 matches)
  const fired = nextState.manager.matchesManaged >= 8 && nextState.manager.boardConfidence < 14;

  return {
    ...nextState,
    weekIndex: nextWeekIdx,
    phase: fired ? 'DISMISSED' : 'OFFICE',
    manager: {
      ...nextState.manager,
      fired,
    },
  };
}
