import {
  ABILITY_CONFIG,
  AI_REALISM_CONFIG,
  CAPTAIN_CONFIG,
  DISCIPLINARY_CONFIG,
  OFFSIDE_TRAP_CONFIG,
  PERIPHERY_CONFIG,
  PRESSING_CONFIG,
  SET_PIECE_CONFIG,
  STADIUM_EFFECT_CONFIG,
} from '../data/balanceConfig';
import { getPlayerName } from '../data/database';
import {
  ChronicleEntry,
  Club,
  DisciplinaryCase,
  EffortLevel,
  GameState,
  MatchEventLog,
  MatchFixture,
  Mentality,
  NewsItem,
  Player,
  Tactics,
} from '../types/game';
import { RNG, getRNG } from './rng';
import { FORMATIONS, calculateTeamRatings, getPositionFit, isPlayerAvailable, normalizePressing } from './tactics';
import { advancePokalNextRound, getPokalRoundLabel, prepareRelegationFixtures } from './seasonEngine';
import {
  appendChronicleEntry,
  calculateMatchIncidentRisk,
  generateDisciplinaryCase,
  getArrivalCapacity,
  getNormalizedPeriphery,
  getSatisfactionSpendMultiplier,
  postFinance,
} from './weeklyEngine';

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
    id: `ev_${minute}_${eventSeq}_${getRNG().rand().toString(36).slice(2, 6)}`,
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
  attendanceDetails?: AttendanceDetails;
  events: MatchEventLog[];
  stats: LiveMatchStats;
  conference: LiveConferenceMatch[];
  userLineupIds: (string | null)[];
  userSubsUsed: number;
  userSubbedOutIds: string[];
  userYellowCardedIds: string[];
  userRedCardedIds: string[];
  opponentRedCards: number;
  oppLineupIds?: (string | null)[];
  oppSubsUsed?: number;
  oppSubbedOutIds?: string[];
  oppYellowCardedIds?: string[];
  oppRedCardedIds?: string[];
  oppInjuredIds?: string[];
  oppGoalScorerPlayerIds?: string[];
  oppAssistPlayerIds?: string[];
  userInjuredIds?: string[];
  isEvening?: boolean;
  turfCondition?: number;
  floodlightLevel?: 1 | 2 | 3;
  playedExtraTime?: boolean;
  goalScorerPlayerIds: string[];
  assistPlayerIds: string[];
  halftimeSpeechUsed: HalftimeSpeechType | null;
  halftimeAttackBoost: number;
  halftimeDefenseBoost: number;
  userTactics: Tactics | null;
  matchIncident?: DisciplinaryCase | null;
  momentumTimeline: number[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pick<T>(arr: T[], rng: RNG = getRNG()): T {
  return rng.pick(arr);
}

export function getTurfModifiers(turfCondition: number): {
  techniquePenalty: number;
  injuryMultiplier: number;
} {
  if (turfCondition >= STADIUM_EFFECT_CONFIG.TURF_POOR_THRESHOLD) {
    return { techniquePenalty: 0, injuryMultiplier: 1 };
  }
  const severity = clamp(
    (STADIUM_EFFECT_CONFIG.TURF_POOR_THRESHOLD - turfCondition) / 50,
    0,
    1
  );
  return {
    techniquePenalty: Number((severity * STADIUM_EFFECT_CONFIG.TURF_MAX_TECHNIQUE_PENALTY).toFixed(3)),
    injuryMultiplier: Number(
      (1 + severity * (STADIUM_EFFECT_CONFIG.TURF_MAX_INJURY_MULTIPLIER - 1)).toFixed(3)
    ),
  };
}

export function getFloodlightEveningModifiers(
  floodlightLevel: 1 | 2 | 3,
  isEvening: boolean
): {
  homeBonus: number;
  moraleBoost: number;
  attendanceMultiplier: number;
} {
  if (!isEvening) {
    return {
      homeBonus: 0,
      moraleBoost: 0,
      attendanceMultiplier: STADIUM_EFFECT_CONFIG.FLOODLIGHT_ATTENDANCE_MULT_DAY[floodlightLevel] ?? 1,
    };
  }
  return {
    homeBonus: STADIUM_EFFECT_CONFIG.FLOODLIGHT_EVENING_HOME_BONUS[floodlightLevel] ?? 0.4,
    moraleBoost: STADIUM_EFFECT_CONFIG.FLOODLIGHT_EVENING_MORALE_BOOST[floodlightLevel] ?? 0,
    attendanceMultiplier: STADIUM_EFFECT_CONFIG.FLOODLIGHT_ATTENDANCE_MULT_EVENING[floodlightLevel] ?? 1,
  };
}

export interface AttendanceDetails {
  stadiumCapacity: number;
  arrivalCapacity: number;
  effectiveCapacity: number;
  demand: number;
  attendance: number;
  bottleneck: 'NONE' | 'ARRIVAL' | 'STADIUM' | 'SANCTION';
  awayFanShare: number;
  awayFans: number;
  sanctionApplied?: 'NONE' | 'PARTIAL_CLOSURE' | 'GHOST_MATCH';
}

export function calculateAttendanceDetails(
  homeClub: Club,
  awayClub: Club,
  isKnockout: boolean,
  rng: RNG = getRNG(),
  isEvening = false
): AttendanceDetails {
  const s = homeClub.stadium;
  const stadiumCapacity = s.standingCapacity + s.seatedCapacity + s.vipCapacity;
  const periphery = getNormalizedPeriphery(homeClub);
  const arrivalCapacity = getArrivalCapacity(periphery);
  let effectiveCapacity = Math.min(stadiumCapacity, arrivalCapacity);

  let sanctionApplied: AttendanceDetails['sanctionApplied'] = 'NONE';
  const sanctions = homeClub.activeSanctions;
  if (sanctions && sanctions.ghostMatchesRemaining > 0) {
    sanctionApplied = 'GHOST_MATCH';
    effectiveCapacity = 0;
  } else if (sanctions && sanctions.partialClosureMatchesRemaining > 0) {
    sanctionApplied = 'PARTIAL_CLOSURE';
    const reductionPercent = sanctions.partialClosureCapacityPercent || 35;
    effectiveCapacity = Math.max(0, Math.round(effectiveCapacity * (1 - reductionPercent / 100)));
  }

  // Ticket price elasticity: sweet spot around 18/44/160 in L1, 14/32/110 in L2
  const refStand = homeClub.league === 1 ? 18 : 14;
  const refSeat = homeClub.league === 1 ? 44 : 32;
  const avgPriceRatio = (s.ticketPriceStanding / refStand + s.ticketPriceSeated / refSeat) / 2;
  const pricePenalty =
    avgPriceRatio > 1 ? Math.max(0.42, 1 - (avgPriceRatio - 1) * 0.65) : Math.min(1.12, 1 + (1 - avgPriceRatio) * 0.15);

  const transitAwayBonus = PERIPHERY_CONFIG.MODULES.transit.levels[periphery.transit].awayShareBonus;
  const awayFanShare = clamp(
    PERIPHERY_CONFIG.BASE_AWAY_FAN_SHARE + transitAwayBonus + (awayClub.reputation / 100) * 0.04,
    0.05,
    0.3
  );

  const sat = clamp(homeClub.fanSatisfaction ?? PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION, 0, 100);
  const satDemandMult = 0.88 + (sat / 100) * 0.22;

  const oppBonus = awayClub.reputation / 100;
  const baseFill = (homeClub.reputation / 100) * 0.54 + oppBonus * 0.34 + (isKnockout ? 0.16 : 0);
  const floodMult = getFloodlightEveningModifiers(s.floodlightLevel, isEvening).attendanceMultiplier;
  const fillDemandRate = clamp(
    baseFill * pricePenalty * floodMult * satDemandMult * (1 + transitAwayBonus * 0.5) * (0.9 + rng.rand() * 0.14),
    0.25,
    1.04
  );

  const demand = Math.round(stadiumCapacity * fillDemandRate);
  const attendance = sanctionApplied === 'GHOST_MATCH' ? 0 : Math.min(demand, effectiveCapacity);
  const bottleneck: AttendanceDetails['bottleneck'] =
    sanctionApplied !== 'NONE'
      ? 'SANCTION'
      : demand > effectiveCapacity
      ? arrivalCapacity < stadiumCapacity
        ? 'ARRIVAL'
        : 'STADIUM'
      : 'NONE';

  return {
    stadiumCapacity,
    arrivalCapacity,
    effectiveCapacity,
    demand,
    attendance,
    bottleneck,
    awayFanShare: Number(awayFanShare.toFixed(3)),
    awayFans: sanctionApplied === 'GHOST_MATCH' ? 0 : Math.round(attendance * awayFanShare),
    sanctionApplied,
  };
}

export function calculateMatchAttendance(
  homeClub: Club,
  awayClub: Club,
  isKnockout: boolean,
  rng: RNG = getRNG(),
  isEvening = false
): number {
  return calculateAttendanceDetails(homeClub, awayClub, isKnockout, rng, isEvening).attendance;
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
    .filter((p): p is Player => p !== undefined && p.position !== 'TW');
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
      SET_PIECE_CONFIG.PENALTY_BASE_PROB +
        ((hShooter?.strength ?? 6) - (awayGK?.strength ?? 6)) * 0.035 +
        (awayGK?.specialAbility === 'Elfmetertöter' ? -ABILITY_CONFIG.ELFMETERTOETER_SAVE_PENALTY : 0),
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
      SET_PIECE_CONFIG.PENALTY_BASE_PROB +
        ((aShooter?.strength ?? 6) - (homeGK?.strength ?? 6)) * 0.035 +
        (homeGK?.specialAbility === 'Elfmetertöter' ? -ABILITY_CONFIG.ELFMETERTOETER_SAVE_PENALTY : 0),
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
        SET_PIECE_CONFIG.PENALTY_BASE_PROB +
          ((hShooter?.strength ?? 6) - (awayGK?.strength ?? 6)) * 0.035 +
          (awayGK?.specialAbility === 'Elfmetertöter' ? -ABILITY_CONFIG.ELFMETERTOETER_SAVE_PENALTY : 0),
        0.35,
        0.95
      );
      const aProb = clamp(
        SET_PIECE_CONFIG.PENALTY_BASE_PROB +
          ((aShooter?.strength ?? 6) - (homeGK?.strength ?? 6)) * 0.035 +
          (homeGK?.specialAbility === 'Elfmetertöter' ? -ABILITY_CONFIG.ELFMETERTOETER_SAVE_PENALTY : 0),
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
  isKnockout: boolean,
  rng: RNG = getRNG(),
  isEvening = false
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
  const floodMod = getFloodlightEveningModifiers(home.stadium.floodlightLevel, isEvening);
  const turfMod = getTurfModifiers(home.stadium.turfCondition);
  const turfTechFactor = 1 - turfMod.techniquePenalty * 0.08;

  const homeAdv = 4.5 + floodMod.homeBonus + floodMod.moraleBoost * 0.2;
  const diff = hRatings.totalStrength + homeAdv - aRatings.totalStrength;

  const hPress = normalizePressing(home.tactics.pressing);
  const aPress = normalizePressing(away.tactics.pressing);
  const hOffsideMult = away.tactics.offsideTrap ? 1 - OFFSIDE_TRAP_CONFIG.OPPONENT_CHANCE_REDUCTION * 0.55 : 1;
  const aOffsideMult = home.tactics.offsideTrap ? 1 - OFFSIDE_TRAP_CONFIG.OPPONENT_CHANCE_REDUCTION * 0.55 : 1;

  const hExpected = clamp(
    (1.42 + diff * 0.055) * PRESSING_CONFIG.OPPONENT_CHANCE_MULTIPLIER[aPress] * hOffsideMult * turfTechFactor,
    0.35,
    3.8
  );
  const aExpected = clamp(
    (1.15 - diff * 0.05) * PRESSING_CONFIG.OPPONENT_CHANCE_MULTIPLIER[hPress] * aOffsideMult * turfTechFactor,
    0.25,
    3.4
  );

  const sampleGoals = (lambda: number) => {
    let g = 0;
    const L = Math.exp(-lambda);
    let p = 1;
    do {
      g++;
      p *= rng.rand();
    } while (p > L && g < 8);
    return g - 1;
  };

  let hg = sampleGoals(hExpected);
  let ag = sampleGoals(aExpected);
  let decidedByPenalties = false;
  let penaltyScore: string | undefined;

  if (isKnockout && hg === ag) {
    const res = resolveKnockoutDraw(home, away, players, hg, ag, rng);
    hg = res.homeGoals;
    ag = res.awayGoals;
    decidedByPenalties = res.decidedByPenalties;
    penaltyScore = res.penaltyScore;
  }

  return {
    homeGoals: hg,
    awayGoals: ag,
    attendance: calculateMatchAttendance(home, away, isKnockout, rng, isEvening),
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
      matchIncident: null,
      momentumTimeline: [0],
    };
  }

  const homeClub = state.clubs[userFixture.homeClubId];
  const awayClub = state.clubs[userFixture.awayClubId];
  const userSide = userFixture.homeClubId === userClub.id ? 'HOME' : 'AWAY';
  const oppClub = userSide === 'HOME' ? awayClub : homeClub;
  const isEvening = Boolean(cal?.isEvening);
  const attendanceDetails = calculateAttendanceDetails(homeClub, awayClub, isKnockout, getRNG(), isEvening);
  const attendance = attendanceDetails.attendance;

  const kickoffNotes: string[] = [
    attendanceDetails.sanctionApplied === 'GHOST_MATCH'
      ? `Geisterspiel im ${homeClub.stadium.name}: Ausschluss der Öffentlichkeit nach Sportgerichtsurteil.`
      : `${attendance.toLocaleString('de-DE')} Zuschauer im ${homeClub.stadium.name}.`,
  ];
  if (attendanceDetails.sanctionApplied === 'PARTIAL_CLOSURE') {
    kickoffNotes.push('Verbandsstrafe wirksam: Teilausschluss der Stehränge (-35% Kapazität).');
  } else if (attendanceDetails.bottleneck === 'ARRIVAL') {
    kickoffNotes.push(
      `Anreise-Flaschenhals: Nachfrage ${attendanceDetails.demand.toLocaleString('de-DE')}, Anreise-Kapazität ${attendanceDetails.arrivalCapacity.toLocaleString('de-DE')}.`
    );
  }
  if (isEvening) {
    kickoffNotes.push(`Flutlichtspiel (Stufe ${homeClub.stadium.floodlightLevel}/3)!`);
  }
  if (homeClub.stadium.turfCondition < STADIUM_EFFECT_CONFIG.TURF_POOR_THRESHOLD) {
    kickoffNotes.push(`Tiefer Rasen (${homeClub.stadium.turfCondition}% Zustand) erschwert das Kombinationsspiel.`);
  }
  kickoffNotes.push('Gleich pfeift der Schiedsrichter an!');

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
    attendanceDetails,
    events: [
      makeMatchEvent(0, 'KICKOFF', 'NEUTRAL', kickoffNotes.join(' ')),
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
    userInjuredIds: [],
    opponentRedCards: 0,
    oppLineupIds: [...oppClub.tactics.lineupIds],
    oppSubsUsed: 0,
    oppSubbedOutIds: [],
    oppYellowCardedIds: [],
    oppRedCardedIds: [],
    oppInjuredIds: [],
    oppGoalScorerPlayerIds: [],
    oppAssistPlayerIds: [],
    isEvening,
    turfCondition: homeClub.stadium.turfCondition,
    floodlightLevel: homeClub.stadium.floodlightLevel,
    playedExtraTime: false,
    goalScorerPlayerIds: [],
    assistPlayerIds: [],
    halftimeSpeechUsed: null,
    halftimeAttackBoost: 0,
    halftimeDefenseBoost: 0,
    userTactics: { ...userClub.tactics },
    matchIncident: null,
    momentumTimeline: [0],
  };
}

export function resolveSetPieceTaker(
  club: Club,
  teamPlayers: Player[],
  role: 'PENALTY' | 'FREE_KICK' | 'CORNER'
): Player | undefined {
  const outfield = teamPlayers.filter((p) => p.position !== 'TW');
  if (outfield.length === 0) return teamPlayers[0];

  const assignedId =
    role === 'PENALTY'
      ? club.tactics.penaltyTakerId
      : role === 'FREE_KICK'
      ? club.tactics.freeKickTakerId
      : club.tactics.cornerTakerId;

  if (assignedId) {
    const found = outfield.find((p) => p.id === assignedId);
    if (found) return found;
  }

  // Fallback respects specialists even on manual lineups
  if (role === 'PENALTY') {
    return (
      outfield.find((p) => p.specialAbility === 'Knipser' || p.specialAbility === 'Freistoßspezialist') ??
      [...outfield].sort((a, b) => b.strength - a.strength)[0]
    );
  }
  if (role === 'FREE_KICK') {
    return (
      outfield.find((p) => p.specialAbility === 'Freistoßspezialist') ??
      [...outfield].sort((a, b) => b.strength - a.strength)[0]
    );
  }
  return (
    outfield.find((p) => p.specialAbility === 'Flankengott') ??
    [...outfield]
      .filter((p) => p.position === 'LA' || p.position === 'RA' || p.position === 'OM' || p.position === 'ZM')
      .sort((a, b) => b.strength - a.strength)[0] ??
    [...outfield].sort((a, b) => b.strength - a.strength)[0]
  );
}

function pickHeaderTarget(teamPlayers: Player[], excludeId: string | undefined, rng: RNG = getRNG()): Player | undefined {
  const pool = teamPlayers.filter((p) => p.position !== 'TW' && p.id !== excludeId);
  const candidates = pool.length > 0 ? pool : teamPlayers.filter((p) => p.position !== 'TW');
  if (candidates.length === 0) return undefined;

  const weights = candidates.map((p) => {
    let w = p.strength;
    if (p.position === 'ST') w *= 2.2;
    else if (p.position === 'IV') w *= 1.8;
    if (p.specialAbility === 'Kopfballungeheuer') w *= 2.8;
    return w;
  });

  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = rng.rand() * totalW;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[0];
}

function pickWeightedScorer(teamPlayers: Player[], rng: RNG = getRNG()): { scorer?: Player; assister?: Player } {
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
  let r = rng.rand() * totalW;
  let scorer = outfield[0];
  for (let i = 0; i < outfield.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      scorer = outfield[i];
      break;
    }
  }

  const others = outfield.filter((p) => p.id !== scorer.id);
  const assister = others.length > 0 ? rng.pick(others) : undefined;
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

export function stepPenaltyKick(session: LiveMatchSession, state: GameState, rng: RNG = getRNG()): LiveMatchSession {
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
    SET_PIECE_CONFIG.PENALTY_BASE_PROB +
      (shooterStr - keeperStr) * 0.035 +
      (keeper?.specialAbility === 'Elfmetertöter' ? -ABILITY_CONFIG.ELFMETERTOETER_SAVE_PENALTY : 0),
    0.35,
    0.95
  );
  const scored = rng.rand() < prob;

  const kickId = `pen_${turn}_r${shootout.currentRound}_${Date.now()}_${rng.rand().toString(36).slice(2, 6)}`;
  const kickText = scored
    ? pick(
        [
          `${shooterName} läuft an ... VERWANDELT! Eiskalt ins Eck, keine Chance für ${keeperName}!`,
          `TOR! ${shooterName} verlädt ${keeperName} und schiebt souverän unten rechts ein!`,
          `DRIN! Krachender Schuss von ${shooterName} unter die Latte!`,
        ],
        rng
      )
    : pick(
        [
          `GEHALTEN! ${keeperName} ahnt die Ecke und fischt den Schuss von ${shooterName} aus dem Winkel!`,
          `VERSCHOSSEN! ${shooterName} setzt den Ball an den Außenpfosten! Das Stadion bebt!`,
          `VORBEI! ${shooterName} zielt zu genau und verfehlt das Tor um Zentimeter!`,
        ],
        rng
      );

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

export function stepLiveMatchMinute(session: LiveMatchSession, state: GameState, rng: RNG = getRNG()): LiveMatchSession {
  if (session.phase === 'FULLTIME' || session.phase === 'HALFTIME') {
    return session;
  }

  // If we are in penalty shootout, delegate to single kick step
  if (session.phase === 'PENALTIES') {
    return stepPenaltyKick(session, state, rng);
  }

  const nextMin = session.minute + 1;
  const events = [...session.events];
  const stats = { ...session.stats };
  let homeGoals = session.homeGoals;
  let awayGoals = session.awayGoals;
  const userYellows = [...session.userYellowCardedIds];
  const userReds = [...session.userRedCardedIds];
  const userInjuredIds = [...(session.userInjuredIds ?? [])];
  const userLineupIds = [...session.userLineupIds];
  let sessionMatchIncident: DisciplinaryCase | null = session.matchIncident ?? null;
  let oppReds = session.opponentRedCards;
  const oppYellows = [...(session.oppYellowCardedIds ?? [])];
  const oppRedIds = [...(session.oppRedCardedIds ?? [])];
  const oppInjuredIds = [...(session.oppInjuredIds ?? [])];
  const oppSubbedOutIds = [...(session.oppSubbedOutIds ?? [])];
  let oppSubsUsed = session.oppSubsUsed ?? 0;
  let oppLineupIds = [...(session.oppLineupIds ?? [])];
  const oppGoalScorers = [...(session.oppGoalScorerPlayerIds ?? [])];
  const oppAssisters = [...(session.oppAssistPlayerIds ?? [])];
  const goalScorers = [...session.goalScorerPlayerIds];
  const assisters = [...session.assistPlayerIds];
  const playedExtraTime = Boolean(session.playedExtraTime || nextMin > 90);
  const calSlot = state.calendar[state.weekIndex];
  const isEvening = Boolean(session.isEvening ?? calSlot?.isEvening);

  // Update Conference matches simultaneously
  const conference = session.conference.map((cm) => {
    const hClub = state.clubs[cm.homeClubId];
    const aClub = state.clubs[cm.awayClubId];
    if (!hClub || !aClub) return { ...cm, justScoredSide: null };

    const floodMod = getFloodlightEveningModifiers(hClub.stadium.floodlightLevel, isEvening);
    const turfMod = getTurfModifiers(hClub.stadium.turfCondition);
    const turfMult = 1 - turfMod.techniquePenalty * 0.08;
    const hStr = calculateTeamRatings(hClub, state.players).totalStrength + 3.5 + floodMod.homeBonus;
    const aStr = calculateTeamRatings(aClub, state.players).totalStrength;
    const hProb = clamp((0.015 + (hStr - aStr) * 0.0005) * turfMult, 0.004, 0.032);
    const aProb = clamp((0.012 + (aStr - hStr) * 0.0005) * turfMult, 0.004, 0.03);

    const r = rng.rand();
    if (r < hProb) {
      const hPlayers = getClubOutfieldPlayers(hClub, state.players);
      const { scorer } = pickWeightedScorer(hPlayers, rng);
      return {
        ...cm,
        homeGoals: cm.homeGoals + 1,
        justScoredSide: 'HOME' as const,
        lastScorerText: `${nextMin}' ${scorer ? getPlayerName(scorer) : hClub.shortName}`,
      };
    }
    if (r < hProb + aProb) {
      const aPlayers = getClubOutfieldPlayers(aClub, state.players);
      const { scorer } = pickWeightedScorer(aPlayers, rng);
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
    events.push(
      makeMatchEvent(
        1,
        'KICKOFF',
        'NEUTRAL',
        isEvening ? 'Anpfiff unter Flutlicht! Der Ball rollt.' : 'Anpfiff! Der Ball rollt.'
      )
    );
  }

  let activeTurfMod = { techniquePenalty: 0, injuryMultiplier: 1 };

  // Simulate user's match minute if user is playing
  if (session.userFixtureId && session.homeClubId && session.awayClubId && session.userSide) {
    const homeClub = state.clubs[session.homeClubId];
    const awayClub = state.clubs[session.awayClubId];
    const oppSide: 'HOME' | 'AWAY' = session.userSide === 'HOME' ? 'AWAY' : 'HOME';
    const rawOppClub = oppSide === 'HOME' ? homeClub : awayClub;
    if (oppLineupIds.length === 0) {
      oppLineupIds = [...rawOppClub.tactics.lineupIds];
    }

    const effectiveHomeClub: Club =
      session.userSide === 'HOME' && session.userTactics
        ? { ...homeClub, tactics: { ...session.userTactics, lineupIds: userLineupIds } }
        : { ...homeClub, tactics: { ...homeClub.tactics, lineupIds: oppLineupIds } };
    const effectiveAwayClub: Club =
      session.userSide === 'AWAY' && session.userTactics
        ? { ...awayClub, tactics: { ...session.userTactics, lineupIds: userLineupIds } }
        : { ...awayClub, tactics: { ...awayClub.tactics, lineupIds: oppLineupIds } };

    const hRating = calculateTeamRatings(effectiveHomeClub, state.players);
    const aRating = calculateTeamRatings(effectiveAwayClub, state.players);

    const turfCond = session.turfCondition ?? homeClub.stadium.turfCondition;
    activeTurfMod = getTurfModifiers(turfCond);
    const floodMod = getFloodlightEveningModifiers(
      session.floodlightLevel ?? homeClub.stadium.floodlightLevel,
      isEvening
    );
    const gastroMoodBoost = getNormalizedPeriphery(homeClub).gastronomy * 0.15;
    const floodChanceBonus = floodMod.homeBonus * 0.35 + floodMod.moraleBoost * 0.08 + gastroMoodBoost;

    const hAtt = Math.max(
      1,
      hRating.attack + (session.userSide === 'HOME' ? session.halftimeAttackBoost : 0) + floodChanceBonus - activeTurfMod.techniquePenalty
    );
    const hDef = Math.max(
      1,
      hRating.defense + (session.userSide === 'HOME' ? session.halftimeDefenseBoost : 0) + floodChanceBonus * 0.7
    );
    const aAtt = Math.max(
      1,
      aRating.attack + (session.userSide === 'AWAY' ? session.halftimeAttackBoost : 0) - activeTurfMod.techniquePenalty
    );
    const aDef = Math.max(
      1,
      aRating.defense + (session.userSide === 'AWAY' ? session.halftimeDefenseBoost : 0)
    );

    // Pressing & Red card modifiers
    const homePressing = normalizePressing(effectiveHomeClub.tactics.pressing);
    const awayPressing = normalizePressing(effectiveAwayClub.tactics.pressing);
    const pressingPossDelta =
      PRESSING_CONFIG.POSSESSION_BONUS[homePressing] - PRESSING_CONFIG.POSSESSION_BONUS[awayPressing];

    const userRedPenalty = userReds.length * 1.4;
    const oppRedPenalty = oppReds * 1.4;
    const hEff = hRating.totalStrength + 3.5 + floodMod.homeBonus - (session.userSide === 'HOME' ? userRedPenalty : oppRedPenalty);
    const aEff = aRating.totalStrength - (session.userSide === 'AWAY' ? userRedPenalty : oppRedPenalty);

    // Smooth possession adjustment
    const targetPoss = clamp(50 + (hEff - aEff) * 1.15 + pressingPossDelta, 28, 74);
    stats.homePossession = Math.round(stats.homePossession * 0.9 + targetPoss * 0.1);

    const excludedIds = new Set([...userReds, ...userInjuredIds, ...oppRedIds, ...oppInjuredIds]);
    const hTeamPlayers = getClubOutfieldPlayers(effectiveHomeClub, state.players).filter((p) => !excludedIds.has(p.id));
    const aTeamPlayers = getClubOutfieldPlayers(effectiveAwayClub, state.players).filter((p) => !excludedIds.has(p.id));
    const homeGK = getClubGK(effectiveHomeClub, state.players);
    const awayGK = getClubGK(effectiveAwayClub, state.players);

    let homeChanceRate = clamp(0.052 + (hAtt - aDef) * 0.0055, 0.02, 0.11);
    let awayChanceRate = clamp(0.044 + (aAtt - hDef) * 0.005, 0.018, 0.1);

    // Pressing lowers opponent chance rate
    homeChanceRate *= PRESSING_CONFIG.OPPONENT_CHANCE_MULTIPLIER[awayPressing];
    awayChanceRate *= PRESSING_CONFIG.OPPONENT_CHANCE_MULTIPLIER[homePressing];

    // Offside trap lowers opponent chance rate
    if (effectiveAwayClub.tactics.offsideTrap) {
      homeChanceRate *= 1 - OFFSIDE_TRAP_CONFIG.OPPONENT_CHANCE_REDUCTION;
    }
    if (effectiveHomeClub.tactics.offsideTrap) {
      awayChanceRate *= 1 - OFFSIDE_TRAP_CONFIG.OPPONENT_CHANCE_REDUCTION;
    }

    const resolveAttackingChance = (
      side: 'HOME' | 'AWAY',
      attClub: Club,
      defClub: Club,
      attPlayers: Player[],
      defGK: Player,
      attRating: number,
      gkRating: number
    ) => {
      if (side === 'HOME') stats.homeShots += 1;
      else stats.awayShots += 1;

      const baseOpenProb = clamp(
        (side === 'HOME' ? 0.27 : 0.25) + (attRating - gkRating) * 0.026,
        side === 'HOME' ? 0.14 : 0.12,
        side === 'HOME' ? 0.48 : 0.46
      );

      // 1. Check Offside Trap breakthrough risk
      const offsideBreakthrough =
        defClub.tactics.offsideTrap && rng.rand() < OFFSIDE_TRAP_CONFIG.BREAKTHROUGH_RISK;

      if (offsideBreakthrough) {
        const { scorer, assister } = pickWeightedScorer(attPlayers, rng);
        const sName = scorer ? getPlayerName(scorer) : attClub.shortName;
        const goalProb = clamp(baseOpenProb + OFFSIDE_TRAP_CONFIG.BREAKTHROUGH_GOAL_PROB_BONUS, 0.14, 0.72);
        if (rng.rand() < goalProb) {
          if (side === 'HOME') homeGoals += 1;
          else awayGoals += 1;
          if (side === session.userSide) {
            if (scorer) goalScorers.push(scorer.id);
            if (assister) assisters.push(assister.id);
          } else {
            if (scorer) oppGoalScorers.push(scorer.id);
            if (assister) oppAssisters.push(assister.id);
          }
          events.push(
            makeMatchEvent(
              nextMin,
              'GOAL',
              side,
              `Abseitsfalle ausgehebelt! ${sName} läuft allein auf ${getPlayerName(defGK)} zu und trifft für ${attClub.shortName}!`,
              { playerId: scorer?.id, assistPlayerId: assister?.id }
            )
          );
        } else {
          events.push(
            makeMatchEvent(
              nextMin,
              'SAVE',
              side,
              `Durchbruch nach Missverständnis in der Abseitsfalle! ${sName} scheitert frei vor ${getPlayerName(defGK)}!`
            )
          );
        }
        return;
      }

      // 2. Classify chance into Penalty, Free Kick, Corner, or Open Play
      const spRoll = rng.rand();

      if (spRoll < SET_PIECE_CONFIG.PENALTY_CHANCE_SHARE) {
        const taker = resolveSetPieceTaker(attClub, attPlayers, 'PENALTY');
        const takerName = taker ? getPlayerName(taker) : attClub.shortName;
        const keeperName = getPlayerName(defGK);
        const specialBonus =
          taker?.specialAbility === 'Knipser' || taker?.specialAbility === 'Freistoßspezialist'
            ? SET_PIECE_CONFIG.PENALTY_SPECIAL_BONUS
            : 0;
        const gkSavePenalty =
          defGK.specialAbility === 'Elfmetertöter' ? ABILITY_CONFIG.ELFMETERTOETER_SAVE_PENALTY : 0;
        const penProb = clamp(
          SET_PIECE_CONFIG.PENALTY_BASE_PROB +
            ((taker?.strength ?? 6) - defGK.strength) * SET_PIECE_CONFIG.PENALTY_STRENGTH_FACTOR +
            specialBonus -
            gkSavePenalty,
          0.35,
          0.95
        );

        if (rng.rand() < penProb) {
          if (side === 'HOME') homeGoals += 1;
          else awayGoals += 1;
          if (side === session.userSide) {
            if (taker) goalScorers.push(taker.id);
          } else {
            if (taker) oppGoalScorers.push(taker.id);
          }
          events.push(
            makeMatchEvent(
              nextMin,
              'GOAL',
              side,
              `ELFMETER für ${attClub.name}! ${takerName} tritt an und verwandelt eiskalt gegen ${keeperName}!`,
              { playerId: taker?.id }
            )
          );
        } else {
          events.push(
            makeMatchEvent(
              nextMin,
              'PENALTY_MISS',
              side,
              defGK.specialAbility === 'Elfmetertöter'
                ? `ELFMETER-PARADE! Elfmetertöter ${keeperName} entschärft den Strafstoß von ${takerName}!`
                : `ELFMETER GEHALTEN! ${keeperName} pariert den Strafstoß von ${takerName}!`,
              { playerId: taker?.id }
            )
          );
        }
        return;
      }

      if (spRoll < SET_PIECE_CONFIG.PENALTY_CHANCE_SHARE + SET_PIECE_CONFIG.FREE_KICK_CHANCE_SHARE) {
        const taker = resolveSetPieceTaker(attClub, attPlayers, 'FREE_KICK');
        const takerName = taker ? getPlayerName(taker) : attClub.shortName;
        const fkProb = clamp(
          SET_PIECE_CONFIG.FREE_KICK_BASE_PROB +
            ((taker?.strength ?? 6) - gkRating) * SET_PIECE_CONFIG.FREE_KICK_STRENGTH_FACTOR +
            (taker?.specialAbility === 'Freistoßspezialist' ? SET_PIECE_CONFIG.FREE_KICK_SPECIALIST_BONUS : 0),
          0.1,
          0.55
        );

        if (rng.rand() < fkProb) {
          if (side === 'HOME') homeGoals += 1;
          else awayGoals += 1;
          if (side === session.userSide) {
            if (taker) goalScorers.push(taker.id);
          } else {
            if (taker) oppGoalScorers.push(taker.id);
          }
          events.push(
            makeMatchEvent(
              nextMin,
              'GOAL',
              side,
              `FREISTOSS-TOR! ${takerName} zirkelt den Ball für ${attClub.shortName} unhaltbar über die Mauer in den Winkel!`,
              { playerId: taker?.id }
            )
          );
        } else if (rng.rand() < 0.55) {
          events.push(
            makeMatchEvent(
              nextMin,
              'SAVE',
              side,
              `Direkter Freistoß durch ${takerName} – ${getPlayerName(defGK)} lenkt den Schuss über die Latte.`
            )
          );
        }
        return;
      }

      if (
        spRoll <
        SET_PIECE_CONFIG.PENALTY_CHANCE_SHARE +
          SET_PIECE_CONFIG.FREE_KICK_CHANCE_SHARE +
          SET_PIECE_CONFIG.CORNER_CHANCE_SHARE
      ) {
        if (side === 'HOME') stats.homeCorners += 1;
        else stats.awayCorners += 1;
        const taker = resolveSetPieceTaker(attClub, attPlayers, 'CORNER');
        const headerTarget = pickHeaderTarget(attPlayers, taker?.id, rng);
        const takerName = taker ? getPlayerName(taker) : attClub.shortName;
        const targetName = headerTarget ? getPlayerName(headerTarget) : 'der Angreifer';

        const cornerProb = clamp(
          SET_PIECE_CONFIG.CORNER_BASE_PROB +
            ((taker?.strength ?? 6) - 6) * SET_PIECE_CONFIG.CORNER_TAKER_STRENGTH_FACTOR +
            (attRating - gkRating) * 0.02 +
            (taker?.specialAbility === 'Flankengott' ? SET_PIECE_CONFIG.CORNER_FLANKENGOTT_BONUS : 0) +
            (headerTarget?.specialAbility === 'Kopfballungeheuer' ? SET_PIECE_CONFIG.KOPFBALLUNGEHEUER_BONUS : 0),
          0.12,
          0.52
        );

        if (rng.rand() < cornerProb) {
          if (side === 'HOME') homeGoals += 1;
          else awayGoals += 1;
          if (side === session.userSide) {
            if (headerTarget) goalScorers.push(headerTarget.id);
            if (taker && taker.id !== headerTarget?.id) assisters.push(taker.id);
          } else {
            if (headerTarget) oppGoalScorers.push(headerTarget.id);
            if (taker && taker.id !== headerTarget?.id) oppAssisters.push(taker.id);
          }
          events.push(
            makeMatchEvent(
              nextMin,
              'GOAL',
              side,
              `TOR nach Ecke von ${takerName}! ${targetName} steigt am höchsten und köpft für ${attClub.shortName} ein!`,
              { playerId: headerTarget?.id, assistPlayerId: taker?.id }
            )
          );
        } else if (rng.rand() < 0.5) {
          events.push(
            makeMatchEvent(
              nextMin,
              'SAVE',
              side,
              `Gefährliche Ecke von ${takerName} auf ${targetName} – knapp über das Tor geköpft!`
            )
          );
        }
        return;
      }

      // Open play chance
      const { scorer, assister } = pickWeightedScorer(attPlayers, rng);
      const hasFlankengott = attPlayers.some((p) => p.specialAbility === 'Flankengott');
      const goalProb = clamp(
        baseOpenProb +
          (hasFlankengott ? ABILITY_CONFIG.FLANKENGOTT_OPEN_PLAY_BONUS : 0) +
          (scorer?.specialAbility === 'Knipser' ? ABILITY_CONFIG.KNIPSER_OPEN_PLAY_BONUS : 0),
        0.12,
        0.54
      );

      if (rng.rand() < goalProb) {
        if (side === 'HOME') homeGoals += 1;
        else awayGoals += 1;
        if (side === session.userSide) {
          if (scorer) goalScorers.push(scorer.id);
          if (assister) assisters.push(assister.id);
        } else {
          if (scorer) oppGoalScorers.push(scorer.id);
          if (assister) oppAssisters.push(assister.id);
        }
        const sName = scorer ? getPlayerName(scorer) : attClub.shortName;
        const aName = assister ? getPlayerName(assister) : '';
        const goalTexts =
          side === 'HOME'
            ? [
                `TOOOOR für ${attClub.name}! ${sName} hämmert die Kugel nach Zuspiel von ${aName} unhaltbar ins linke Eck!`,
                `TOR! Traumflanke von ${aName} — ${sName} steigt am höchsten und köpft wuchtig ein!`,
                `TOR für ${attClub.shortName}! ${sName} tanzt im Strafraum zwei Gegenspieler aus und schiebt eiskalt ein!`,
                `JUBEL IM ${attClub.stadium.name.toUpperCase()}! ${sName} zieht aus 22 Metern ab – Traumtor in den Winkel!`,
              ]
            : [
                `TOR für ${attClub.name}! Blitzkonter über ${aName}, ${sName} vollendet trocken ins kurze Eck!`,
                `Aus dem Nichts schlägt ${attClub.shortName} zu! ${sName} stochert den Ball über die Linie.`,
                `TOOOOR für die Gäste! ${sName} verwandelt einen präzisen Steckpass eiskalt.`,
              ];
        events.push(
          makeMatchEvent(nextMin, 'GOAL', side, pick(goalTexts, rng), {
            playerId: scorer?.id,
            assistPlayerId: assister?.id,
          })
        );
      } else if (rng.rand() < 0.48) {
        if (rng.rand() < 0.45) {
          if (side === 'HOME') stats.homeCorners += 1;
          else stats.awayCorners += 1;
        }
        const sName = scorer ? getPlayerName(scorer) : 'Der Angreifer';
        events.push(
          makeMatchEvent(
            nextMin,
            'SAVE',
            side,
            side === 'HOME'
              ? pick(
                  [
                    `Riesentat! ${sName} kommt frei zum Abschluss, doch ${getPlayerName(defGK)} lenkt den Ball noch an die Latte!`,
                    `Knapp vorbei! ${sName} prüft den Keeper aus spitzem Winkel – Ecke für ${attClub.shortName}.`,
                    `Pfosten! Das Aluminium rettet ${defClub.shortName} nach einem Gewaltschuss von ${sName}!`,
                  ],
                  rng
                )
              : pick(
                  [
                    `Glanzparade! ${getPlayerName(defGK)} fischt den Schlenzer von ${sName} aus dem Kreuzeck.`,
                    `Durchatmen im Stadion: ${sName} verzieht aus 14 Metern hauchdünn.`,
                  ],
                  rng
                )
          )
        );
      }
    };

    const roll = rng.rand();
    if (roll < homeChanceRate) {
      resolveAttackingChance('HOME', effectiveHomeClub, effectiveAwayClub, hTeamPlayers, awayGK, hAtt, aRating.goalkeeper);
    } else if (roll < homeChanceRate + awayChanceRate) {
      resolveAttackingChance('AWAY', effectiveAwayClub, effectiveHomeClub, aTeamPlayers, homeGK, aAtt, hRating.goalkeeper);
    } else {
      // Cards / Foul check based on effort level
      const userEffort: EffortLevel = session.userTactics?.effort ?? 'NORMAL';
      const cardMod = userEffort === 'BRUTAL' ? 2.1 : userEffort === 'VOLLGAS' ? 1.4 : userEffort === 'SCHONEN' ? 0.55 : 1.0;
      let oppCardTriggered = false;
      let injuryVacatedSlotIdx: number | null = null;

      if (rng.rand() < 0.024 * cardMod) {
        const isUserFoul = rng.rand() < (userEffort === 'BRUTAL' ? 0.65 : 0.48);
        const side: 'HOME' | 'AWAY' = isUserFoul ? session.userSide : session.userSide === 'HOME' ? 'AWAY' : 'HOME';
        const pool = side === 'HOME' ? hTeamPlayers : aTeamPlayers;
        const candidates = pool.filter(
          (p) =>
            p.position !== 'TW' &&
            !userReds.includes(p.id) &&
            !userInjuredIds.includes(p.id) &&
            !oppRedIds.includes(p.id) &&
            !oppInjuredIds.includes(p.id)
        );
        const offender = candidates.length > 0 ? rng.pick(candidates) : undefined;

        if (offender) {
          const alreadyYellow = isUserFoul ? userYellows.includes(offender.id) : oppYellows.includes(offender.id);
          if (alreadyYellow || (rng.rand() < 0.05 && nextMin > 25)) {
            if (side === 'HOME') stats.homeReds += 1;
            else stats.awayReds += 1;
            if (isUserFoul) {
              userReds.push(offender.id);
            } else {
              oppReds += 1;
              oppRedIds.push(offender.id);
              oppCardTriggered = true;
              const slotIdx = oppLineupIds.indexOf(offender.id);
              if (slotIdx !== -1) oppLineupIds[slotIdx] = null;
            }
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
            if (isUserFoul) {
              userYellows.push(offender.id);
            } else {
              oppYellows.push(offender.id);
            }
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
      } else if (
        nextMin >= 12 &&
        rng.rand() < STADIUM_EFFECT_CONFIG.BASE_LIVE_INJURY_CHANCE_PER_MIN * activeTurfMod.injuryMultiplier * 1.4
      ) {
        const injureUser = rng.rand() < 0.42 && userInjuredIds.length < 2;
        if (injureUser) {
          const userOutfieldOnPitch = userLineupIds
            .map((id, idx) => ({ id, idx, p: id ? state.players[id] : undefined }))
            .filter(
              (x): x is { id: string; idx: number; p: Player } =>
                Boolean(
                  x.id &&
                    x.p &&
                    x.p.position !== 'TW' &&
                    !userReds.includes(x.id) &&
                    !userInjuredIds.includes(x.id)
                )
            );
          if (userOutfieldOnPitch.length > 0) {
            const victimEntry = rng.pick(userOutfieldOnPitch);
            userInjuredIds.push(victimEntry.id);
            userLineupIds[victimEntry.idx] = null;
            events.push(
              makeMatchEvent(
                nextMin,
                'INJURY',
                session.userSide,
                `Verletzung! ${getPlayerName(victimEntry.p)} vertritt sich auf dem Rasen und muss angeschlagen ausgewechselt werden.`,
                { playerId: victimEntry.id }
              )
            );
          }
        } else if (oppLineupIds.length > 0) {
          const oppOutfieldOnPitch = oppLineupIds
            .map((id, idx) => ({ id, idx, p: id ? state.players[id] : undefined }))
            .filter((x): x is { id: string; idx: number; p: Player } => Boolean(x.p && x.p.position !== 'TW'));
          if (oppOutfieldOnPitch.length > 0) {
            const victimEntry = rng.pick(oppOutfieldOnPitch);
            oppInjuredIds.push(victimEntry.id);
            oppLineupIds[victimEntry.idx] = null;
            injuryVacatedSlotIdx = victimEntry.idx;
            events.push(
              makeMatchEvent(
                nextMin,
                'INJURY',
                oppSide,
                `Verletzung bei ${rawOppClub.shortName}: ${getPlayerName(victimEntry.p)} muss angeschlagen vom Platz!`,
                { playerId: victimEntry.id }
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

      // Fan Incident Check (Minutes 18..82, at most 1 incident per live match)
      if (
        nextMin >= 18 &&
        nextMin <= 82 &&
        !session.events.some((e) => e.type === 'FAN_INCIDENT') &&
        !events.some((e) => e.type === 'FAN_INCIDENT')
      ) {
        const homeDiff = homeGoals - awayGoals;
        const awayDiff = -homeDiff;
        const homeRisk = calculateMatchIncidentRisk(homeClub, true, session.isKnockout, homeDiff);
        const awayRisk = calculateMatchIncidentRisk(awayClub, false, session.isKnockout, awayDiff);

        const homeMinProb = homeRisk.probability / 65;
        const awayMinProb = awayRisk.probability / 65;
        const r = rng.rand();

        let incidentSide: 'HOME' | 'AWAY' | null = null;
        if (r < homeMinProb) {
          incidentSide = 'HOME';
        } else if (r < homeMinProb + awayMinProb) {
          incidentSide = 'AWAY';
        }

        if (incidentSide !== null) {
          const culpritClub = incidentSide === 'HOME' ? homeClub : awayClub;
          const isCulpritHome = incidentSide === 'HOME';
          const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;
          const caseObj = generateDisciplinaryCase(culpritClub, isCulpritHome, state.season, currentWeek, rng);

          const userIsCulprit =
            (session.userSide === 'HOME' && incidentSide === 'HOME') ||
            (session.userSide === 'AWAY' && incidentSide === 'AWAY');

          if (userIsCulprit) {
            sessionMatchIncident = caseObj;
          }

          const incidentTexts: Record<DisciplinaryCase['incidentType'], string> = {
            PYRO: `Spielunterbrechung: Im Fanblock von „${caseObj.groupName}“ wird massiv Pyrotechnik gezündet. Dichter Rauch vernebelt das Spielfeld.`,
            KRAWALL: `Aufruhr auf den Rängen: Schwere Auseinandersetzungen im Block von „${caseObj.groupName}“. Der Schiedsrichter unterbricht die Partie.`,
            PLATZSTURM: `Sicherheitsalarm! Anhänger von „${caseObj.groupName}“ überklettern die Absperrungen in Richtung Innenraum. Ordner greifen ein.`,
            WURF: `Spielunterbrechung: Wurfgeschosse und Becher fliegen aus dem Fanblock von „${caseObj.groupName}“ auf das Spielfeld.`,
          };

          events.push(
            makeMatchEvent(
              nextMin,
              'FAN_INCIDENT',
              incidentSide,
              incidentTexts[caseObj.incidentType]
            )
          );
        }
      }

      // AI live substitutions (up to 3 subs): injury replacement, red-card rebalance, or fatigue
      if (
        oppSubsUsed < AI_REALISM_CONFIG.LIVE_MAX_SUBS &&
        (injuryVacatedSlotIdx !== null || oppCardTriggered || nextMin >= 58)
      ) {
        const onPitchSet = new Set(oppLineupIds.filter((id): id is string => Boolean(id)));
        const unavailableSet = new Set([...oppSubbedOutIds, ...oppRedIds, ...oppInjuredIds]);
        const oppBench = Object.values(state.players).filter(
          (p) =>
            p.clubId === rawOppClub.id &&
            p.position !== 'TW' &&
            !onPitchSet.has(p.id) &&
            !unavailableSet.has(p.id) &&
            isPlayerAvailable(p)
        );

        if (oppBench.length > 0) {
          const oppSlots = FORMATIONS[rawOppClub.tactics.formation];
          const oppPress = normalizePressing(rawOppClub.tactics.pressing);

          // 1. Injury replacement on vacated slot
          if (injuryVacatedSlotIdx !== null) {
            const role = oppSlots[injuryVacatedSlotIdx]?.role ?? 'ZM';
            const replacement = [...oppBench].sort(
              (a, b) => getPositionFit(b, role) * b.strength - getPositionFit(a, role) * a.strength
            )[0];
            if (replacement) {
              oppLineupIds[injuryVacatedSlotIdx] = replacement.id;
              oppSubsUsed += 1;
              events.push(
                makeMatchEvent(
                  nextMin,
                  'SUB',
                  oppSide,
                  `Verletzungsbedingter Wechsel bei ${rawOppClub.shortName}: ${getPlayerName(replacement)} ersetzt den verletzten Mitspieler.`
                )
              );
            }
          } else if (oppCardTriggered) {
            // 2. Red-card tactical adjustment: swap an offensive player off for a defender
            const defendersOnBench = oppBench
              .filter((p) => p.position === 'IV' || p.position === 'LV' || p.position === 'RV')
              .sort((a, b) => b.strength - a.strength);
            const offensiveOnPitch = oppLineupIds
              .map((id, idx) => ({ idx, p: id ? state.players[id] : undefined }))
              .filter(
                (x): x is { idx: number; p: Player } =>
                  Boolean(x.p && (x.p.position === 'ST' || x.p.position === 'OM' || x.p.position === 'LA' || x.p.position === 'RA'))
              )
              .sort((a, b) => a.p.strength - b.p.strength);
            if (defendersOnBench[0] && offensiveOnPitch[0]) {
              const outEntry = offensiveOnPitch[0];
              const inDef = defendersOnBench[0];
              oppLineupIds[outEntry.idx] = inDef.id;
              oppSubbedOutIds.push(outEntry.p.id);
              oppSubsUsed += 1;
              events.push(
                makeMatchEvent(
                  nextMin,
                  'SUB',
                  oppSide,
                  `Taktischer Wechsel nach Platzverweis bei ${rawOppClub.shortName}: Verteidiger ${getPlayerName(inDef)} kommt für ${getPlayerName(outEntry.p)}.`
                )
              );
            }
          } else if (nextMin >= 58) {
            // 3. Fatigue substitution (second half & extra time)
            const oppOutfield = oppLineupIds
              .map((id, idx) => {
                const p = id ? state.players[id] : undefined;
                if (!p || p.position === 'TW') return null;
                const abilFac = p.specialAbility === 'Laufwunder' ? 1 - ABILITY_CONFIG.LAUFWUNDER_FRESHNESS_REDUCTION : 1;
                const liveFresh = p.freshness - (nextMin / 90) * (12 + PRESSING_CONFIG.FRESHNESS_DROP_DELTA[oppPress]) * abilFac;
                return { idx, p, liveFresh };
              })
              .filter((x): x is { idx: number; p: Player; liveFresh: number } => Boolean(x))
              .sort((a, b) => a.liveFresh - b.liveFresh);

            const tired = oppOutfield[0];
            const milestoneTrigger =
              (nextMin === 64 && oppSubsUsed === 0) ||
              (nextMin === 76 && oppSubsUsed <= 1) ||
              (nextMin === 96 && oppSubsUsed < AI_REALISM_CONFIG.LIVE_MAX_SUBS);

            if (tired && (tired.liveFresh < AI_REALISM_CONFIG.LIVE_FATIGUE_SUB_THRESHOLD || milestoneTrigger)) {
              const role = oppSlots[tired.idx]?.role ?? tired.p.position;
              const bestSub = [...oppBench].sort(
                (a, b) =>
                  getPositionFit(b, role) * b.strength * (b.freshness / 100) -
                  getPositionFit(a, role) * a.strength * (a.freshness / 100)
              )[0];
              if (bestSub) {
                oppLineupIds[tired.idx] = bestSub.id;
                oppSubbedOutIds.push(tired.p.id);
                oppSubsUsed += 1;
                events.push(
                  makeMatchEvent(
                    nextMin,
                    'SUB',
                    oppSide,
                    `Wechsel bei ${rawOppClub.shortName}: ${getPlayerName(bestSub)} kommt für den müden ${getPlayerName(tired.p)}.`
                  )
                );
              }
            }
          }
        }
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

  const lastMom = session.momentumTimeline?.[session.momentumTimeline.length - 1] ?? 0;
  const possDiff = (stats.homePossession - 50) / 50;
  const newMom = clamp(lastMom * 0.65 + possDiff * 0.35 + (rng.rand() - 0.5) * 0.25, -1, 1);
  const momentumTimeline = [...(session.momentumTimeline ?? [0]), newMom];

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
    userLineupIds,
    userYellowCardedIds: userYellows,
    userRedCardedIds: userReds,
    userInjuredIds,
    opponentRedCards: oppReds,
    oppLineupIds,
    oppSubsUsed,
    oppSubbedOutIds,
    oppYellowCardedIds: oppYellows,
    oppRedCardedIds: oppRedIds,
    oppInjuredIds,
    oppGoalScorerPlayerIds: oppGoalScorers,
    oppAssistPlayerIds: oppAssisters,
    playedExtraTime,
    goalScorerPlayerIds: goalScorers,
    assistPlayerIds: assisters,
    matchIncident: sessionMatchIncident,
    momentumTimeline,
  };
}

export function fastForwardMatchToEnd(session: LiveMatchSession, state: GameState, rng: RNG = getRNG()): LiveMatchSession {
  let curr = { ...session };
  if (curr.phase === 'PRE_MATCH') curr.phase = 'FIRST_HALF';
  let guard = 0;
  while (curr.phase !== 'FULLTIME' && guard < 180) {
    guard += 1;
    if (curr.phase === 'HALFTIME') {
      curr = applyHalftimeSpeech(curr, 'ANALYZE');
    } else if (curr.phase === 'PENALTIES') {
      curr = stepPenaltyKick(curr, state, rng);
    } else {
      curr = stepLiveMatchMinute(curr, state, rng);
    }
  }
  return curr;
}

export function finalizeMatchdayResults(session: LiveMatchSession, state: GameState, rng: RNG = getRNG()): GameState {
  const cal = state.calendar[state.weekIndex];
  const nextClubs = { ...state.clubs };
  const nextPlayers = { ...state.players };
  const userClub = { ...nextClubs[state.userClubId] };
  const newNews: NewsItem[] = [...state.news];

  // Build map of simulated conference scores
  const confMap = new Map<string, LiveConferenceMatch>();
  session.conference.forEach((c) => confMap.set(c.fixtureId, c));
  const extraTimeFixtureIds = new Set<string>();

  const isEvening = Boolean(session.isEvening ?? cal?.isEvening);

  const applyFixtureUpdates = (list: MatchFixture[], isKnockout: boolean): MatchFixture[] =>
    list.map((fix) => {
      if (fix.played) return fix;

      if (fix.id === session.userFixtureId) {
        if (session.playedExtraTime || session.maxMinutes > 90) extraTimeFixtureIds.add(fix.id);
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
          const res = resolveKnockoutDraw(home, away, nextPlayers, hg, ag, rng);
          hg = res.homeGoals;
          ag = res.awayGoals;
          decidedByPenalties = res.decidedByPenalties;
          penaltyScore = res.penaltyScore;
          if (res.decidedInExtraTime || res.decidedByPenalties) extraTimeFixtureIds.add(fix.id);
        }

        return {
          ...fix,
          homeGoals: hg,
          awayGoals: ag,
          played: true,
          attendance: home && away ? calculateMatchAttendance(home, away, isKnockout, rng, isEvening) : 15000,
          decidedByPenalties,
          penaltyScore,
        };
      }

      // Also simulate the other league on LIGA weeks silently!
      if (cal.type === 'LIGA' && fix.round === cal.leagueRound) {
        const sim = simulateQuickMatch(fix, nextClubs, nextPlayers, false, rng, isEvening);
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
        const sim = simulateQuickMatch(f, nextClubs, nextPlayers, false, rng, isEvening);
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
        const sim = simulateQuickMatch(f, nextClubs, nextPlayers, false, rng, isEvening);
        let hg = sim.homeGoals;
        let ag = sim.awayGoals;
        let decidedByPenalties = false;
        let penaltyScore: string | undefined;

        // In Leg 2: Home is Club 3, Away is Club 16
        const goals3 = (leg1?.awayGoals ?? 0) + hg;
        const goals16 = (leg1?.homeGoals ?? 0) + ag;
        if (goals3 === goals16) {
          const res = resolveKnockoutDraw(home, away, nextPlayers, hg, ag, rng);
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

  // Collect clubs playing in this round so suspensions only tick down when a club has a match
  const activeRoundFixtures =
    cal.type === 'LIGA'
      ? [...fixturesL1, ...fixturesL2].filter((f) => f.round === cal.leagueRound && f.played)
      : cal.type === 'POKAL'
      ? pokalFixtures.filter((f) => f.round === state.pokalRound && f.played)
      : cal.type === 'RELEGATION'
      ? relegationFixtures.filter(
          (f) => f.round === (cal.relegationLeg ?? (state.relegationFixtures[0]?.played ? 2 : 1)) && f.played
        )
      : [];

  const playingClubIds = new Set<string>();
  activeRoundFixtures.forEach((f) => {
    playingClubIds.add(f.homeClubId);
    playingClubIds.add(f.awayClubId);
    // Home match causes turf wear on the host's stadium
    const hostClub = nextClubs[f.homeClubId];
    if (hostClub) {
      const wear = hostClub.stadium.pitchHeating
        ? STADIUM_EFFECT_CONFIG.TURF_MATCH_WEAR_HEATING
        : STADIUM_EFFECT_CONFIG.TURF_MATCH_WEAR_NO_HEATING;
      const nextTurf = clamp(hostClub.stadium.turfCondition - wear, 20, 100);
      if (hostClub.id === userClub.id) {
        userClub.stadium = { ...userClub.stadium, turfCondition: nextTurf };
      } else {
        nextClubs[hostClub.id] = {
          ...hostClub,
          stadium: { ...hostClub.stadium, turfCondition: nextTurf },
        };
      }
    }
  });

  // Tick down existing suspensions for playing clubs BEFORE applying new cards from today
  Object.values(nextPlayers)
    .filter((p) => p.suspendedMatches > 0 && p.clubId && playingClubIds.has(p.clubId))
    .forEach((p) => {
      nextPlayers[p.id] = { ...p, suspendedMatches: Math.max(0, p.suspendedMatches - 1) };
    });

  // Pre-group players by clubId once for O(1) lookup across all AI fixtures
  const aiPlayersByClub: Record<string, Player[]> = {};
  Object.values(nextPlayers).forEach((p) => {
    if (!p.clubId) return;
    if (!aiPlayersByClub[p.clubId]) aiPlayersByClub[p.clubId] = [];
    aiPlayersByClub[p.clubId].push(p);
  });

  // Helper to apply match fatigue, stats, cards and suspensions for an AI club match
  const applyAiClubMatchOutcomes = (
    clubId: string,
    goalsScored: number,
    isExtraTime: boolean,
    homeTurfCondition: number,
    explicitStats?: {
      participantIds: Set<string>;
      yellowIds: string[];
      redIds: string[];
      injuredIds: string[];
      goalIds: string[];
      assistIds: string[];
    }
  ) => {
    const club = nextClubs[clubId];
    if (!club || club.isAmateur) return;

    const lineupStarters = club.tactics.lineupIds
      .map((id) => (id ? nextPlayers[id] : undefined))
      .filter((p): p is Player => Boolean(p));
    const fallbackOutfield = lineupStarters.length > 0 ? lineupStarters : getClubOutfieldPlayers(club, nextPlayers);

    let participantIds: Set<string>;
    let yellowIds: string[];
    let redIds: string[];
    let injuredIds: string[];
    let goalIds: string[];
    let assistIds: string[];

    if (explicitStats) {
      participantIds = explicitStats.participantIds;
      yellowIds = explicitStats.yellowIds;
      redIds = explicitStats.redIds;
      injuredIds = explicitStats.injuredIds;
      goalIds = explicitStats.goalIds;
      assistIds = explicitStats.assistIds;
    } else {
      participantIds = new Set(fallbackOutfield.map((p) => p.id));
      // Simulate up to 3 AI bench subs in background matches
      const bench = (aiPlayersByClub[clubId] ?? [])
        .filter((p) => p.position !== 'TW' && !participantIds.has(p.id) && isPlayerAvailable(p))
        .slice(0, 3);
      bench.forEach((b) => participantIds.add(b.id));

      const outfieldParticipants = Array.from(participantIds)
        .map((id) => nextPlayers[id])
        .filter((p): p is Player => Boolean(p && p.position !== 'TW'));

      yellowIds = [];
      redIds = [];
      injuredIds = [];

      if (outfieldParticipants.length > 0) {
        const expectedYellows = AI_REALISM_CONFIG.AI_MATCH_CARD_YELLOW_RATE;
        const yellowCount = rng.rand() < expectedYellows - 1 ? 2 : rng.rand() < 0.72 ? 1 : 0;
        for (let yc = 0; yc < yellowCount; yc++) {
          const picked = rng.pick(outfieldParticipants);
          if (yellowIds.includes(picked.id)) {
            if (!redIds.includes(picked.id)) redIds.push(picked.id);
          } else {
            yellowIds.push(picked.id);
          }
        }
        if (rng.rand() < AI_REALISM_CONFIG.AI_MATCH_CARD_RED_PROB) {
          const redPicked = rng.pick(outfieldParticipants);
          if (!redIds.includes(redPicked.id)) redIds.push(redPicked.id);
        }
        const turfInjMult = getTurfModifiers(homeTurfCondition).injuryMultiplier;
        if (rng.rand() < STADIUM_EFFECT_CONFIG.AI_QUICK_MATCH_INJURY_BASE * turfInjMult) {
          const injPicked = rng.pick(outfieldParticipants);
          injuredIds.push(injPicked.id);
        }
      }

      goalIds = [];
      assistIds = [];
      for (let g = 0; g < goalsScored; g++) {
        const { scorer, assister } = pickWeightedScorer(outfieldParticipants, rng);
        if (scorer) goalIds.push(scorer.id);
        if (assister) assistIds.push(assister.id);
      }
    }

    const aiPress = normalizePressing(club.tactics.pressing);
    const baseDrop =
      (AI_REALISM_CONFIG.AI_MATCH_BASE_FRESHNESS_DROP + PRESSING_CONFIG.FRESHNESS_DROP_DELTA[aiPress]) *
      (isExtraTime ? AI_REALISM_CONFIG.EXTRA_TIME_FRESHNESS_MULTIPLIER : 1);

    participantIds.forEach((pid) => {
      const p = nextPlayers[pid];
      if (!p) return;
      const staminaProt = p.stamina / 160;
      const abilFac = p.specialAbility === 'Laufwunder' ? 1 - ABILITY_CONFIG.LAUFWUNDER_FRESHNESS_REDUCTION : 1.0;
      const drop = Math.round(baseDrop * abilFac * (1.25 - staminaProt));

      const newYellow = p.yellowCards + yellowIds.filter((id) => id === pid).length;
      const newRed = p.redCards + (redIds.includes(pid) ? 1 : 0);
      const fifthYellowSusp =
        newYellow > p.yellowCards && Math.floor(newYellow / 5) > Math.floor(p.yellowCards / 5) ? 1 : 0;
      const redSusp = newRed > p.redCards ? 2 : 0;
      const injuredAdd = injuredIds.includes(pid) ? 1 : 0;

      nextPlayers[pid] = {
        ...p,
        freshness: clamp(p.freshness - drop, 15, 100),
        seasonMatches: p.seasonMatches + 1,
        seasonGoals: p.seasonGoals + goalIds.filter((id) => id === pid).length,
        seasonAssists: p.seasonAssists + assistIds.filter((id) => id === pid).length,
        yellowCards: newYellow,
        redCards: newRed,
        suspendedMatches: p.suspendedMatches + fifthYellowSusp + redSusp,
        injuredWeeks: p.injuredWeeks + injuredAdd,
        ratingSum: p.ratingSum + (2.5 + rng.rand() * 1.8),
        ratingCount: p.ratingCount + 1,
      };
    });
  };

  // Process all non-user fixtures across LIGA, POKAL, and RELEGATION
  const roundFixtures =
    cal.type === 'LIGA'
      ? [...fixturesL1, ...fixturesL2].filter((f) => f.round === cal.leagueRound && f.played && f.id !== session.userFixtureId)
      : cal.type === 'POKAL'
      ? pokalFixtures.filter((f) => f.round === state.pokalRound && f.played && f.id !== session.userFixtureId)
      : cal.type === 'RELEGATION'
      ? relegationFixtures.filter(
          (f) =>
            f.round === (cal.relegationLeg ?? (state.relegationFixtures[0]?.played ? 2 : 1)) &&
            f.played &&
            f.id !== session.userFixtureId
        )
      : [];

  roundFixtures.forEach((f) => {
    const isEt = Boolean(extraTimeFixtureIds.has(f.id) || f.decidedByPenalties);
    const homeClub = nextClubs[f.homeClubId];
    const awayClub = nextClubs[f.awayClubId];
    const homeTurf = homeClub?.stadium.turfCondition ?? 85;
    applyAiClubMatchOutcomes(f.homeClubId, f.homeGoals ?? 0, isEt, homeTurf);
    applyAiClubMatchOutcomes(f.awayClubId, f.awayGoals ?? 0, isEt, homeTurf);

    // AI Disciplinary incident simulation for background matches
    if (homeClub && !homeClub.isAmateur) {
      const hRisk = calculateMatchIncidentRisk(homeClub, true, cal.type === 'POKAL', (f.homeGoals ?? 0) - (f.awayGoals ?? 0));
      if (rng.rand() < hRisk.probability) {
        const cCase = generateDisciplinaryCase(homeClub, true, state.season, cal.week, rng);
        homeClub.balance -= cCase.fine;
        const sanc = { ...(homeClub.activeSanctions ?? { partialClosureMatchesRemaining: 0, partialClosureCapacityPercent: 0, ghostMatchesRemaining: 0, pokalBannedNextSeason: false, sponsorPenaltyApplied: false }) };
        if (cCase.sanctionType === 'TEILAUSSCHLUSS') {
          sanc.partialClosureMatchesRemaining = Math.max(sanc.partialClosureMatchesRemaining, 2);
          sanc.partialClosureCapacityPercent = 35;
        } else if (cCase.sanctionType === 'GEISTERSPIEL') {
          sanc.ghostMatchesRemaining = Math.max(sanc.ghostMatchesRemaining, 1);
        } else if (cCase.sanctionType === 'POKAL_AUSSCHLUSS') {
          sanc.pokalBannedNextSeason = true;
        }
        homeClub.activeSanctions = sanc;
        homeClub.disciplinaryHistory = [cCase, ...(homeClub.disciplinaryHistory ?? [])].slice(0, 30);
        if (cCase.severity === 'SCHWER' || cCase.sanctionType !== 'GELDSTRAFE') {
          newNews.unshift({
            id: `news_ai_disc_${homeClub.id}_${Date.now()}_${rng.rand().toString(36).slice(2, 6)}`,
            season: state.season,
            week: cal.week,
            category: 'LIGA',
            title: `Sportgerichtsurteil gegen ${homeClub.name}`,
            body: `Wegen Vorfällen der Gruppe „${cCase.groupName}“ verhängt das Verbandssportgericht eine Geldstrafe von ${cCase.fine.toLocaleString('de-DE')} €${cCase.sanctionType === 'GEISTERSPIEL' ? ' und ein Geisterspiel' : cCase.sanctionType === 'TEILAUSSCHLUSS' ? ' sowie einen Teilausschluss' : ''}.`,
          });
        }
      }
    }

    if (awayClub && !awayClub.isAmateur) {
      const aRisk = calculateMatchIncidentRisk(awayClub, false, cal.type === 'POKAL', (f.awayGoals ?? 0) - (f.homeGoals ?? 0));
      if (rng.rand() < aRisk.probability) {
        const cCase = generateDisciplinaryCase(awayClub, false, state.season, cal.week, rng);
        awayClub.balance -= cCase.fine;
        const sanc = { ...(awayClub.activeSanctions ?? { partialClosureMatchesRemaining: 0, partialClosureCapacityPercent: 0, ghostMatchesRemaining: 0, pokalBannedNextSeason: false, sponsorPenaltyApplied: false }) };
        if (cCase.sanctionType === 'TEILAUSSCHLUSS') {
          sanc.partialClosureMatchesRemaining = Math.max(sanc.partialClosureMatchesRemaining, 2);
          sanc.partialClosureCapacityPercent = 35;
        } else if (cCase.sanctionType === 'GEISTERSPIEL') {
          sanc.ghostMatchesRemaining = Math.max(sanc.ghostMatchesRemaining, 1);
        } else if (cCase.sanctionType === 'POKAL_AUSSCHLUSS') {
          sanc.pokalBannedNextSeason = true;
        }
        awayClub.activeSanctions = sanc;
        awayClub.disciplinaryHistory = [cCase, ...(awayClub.disciplinaryHistory ?? [])].slice(0, 30);
      }
    }
  });

  // Decrement active match sanctions for clubs that played at home this week
  const homeClubsPlayedThisWeek = new Set<string>();
  if (session.userFixtureId && session.userSide === 'HOME' && session.homeClubId) {
    homeClubsPlayedThisWeek.add(session.homeClubId);
  }
  roundFixtures.forEach((f) => {
    if (f.homeClubId) homeClubsPlayedThisWeek.add(f.homeClubId);
  });
  homeClubsPlayedThisWeek.forEach((cid) => {
    const c = nextClubs[cid];
    if (c?.activeSanctions) {
      const cur = { ...c.activeSanctions };
      if (cur.ghostMatchesRemaining > 0) {
        cur.ghostMatchesRemaining = Math.max(0, cur.ghostMatchesRemaining - 1);
      } else if (cur.partialClosureMatchesRemaining > 0) {
        cur.partialClosureMatchesRemaining = Math.max(0, cur.partialClosureMatchesRemaining - 1);
        if (cur.partialClosureMatchesRemaining === 0) {
          cur.partialClosureCapacityPercent = 0;
        }
      }
      c.activeSanctions = cur;
    }
  });

  // Process opponent AI club in user's live match
  if (session.userFixtureId && session.userSide && session.homeClubId && session.awayClubId) {
    const oppClubId = session.userSide === 'HOME' ? session.awayClubId : session.homeClubId;
    const oppGoals = session.userSide === 'HOME' ? session.awayGoals : session.homeGoals;
    const homeTurf = nextClubs[session.homeClubId]?.stadium.turfCondition ?? 85;
    const oppParticipantIds = new Set<string>([
      ...(session.oppLineupIds ?? nextClubs[oppClubId]?.tactics.lineupIds ?? []).filter((id): id is string => Boolean(id)),
      ...(session.oppSubbedOutIds ?? []),
      ...(session.oppRedCardedIds ?? []),
      ...(session.oppInjuredIds ?? []),
    ]);
    applyAiClubMatchOutcomes(oppClubId, oppGoals, Boolean(session.playedExtraTime || session.maxMinutes > 90), homeTurf, {
      participantIds: oppParticipantIds,
      yellowIds: session.oppYellowCardedIds ?? [],
      redIds: session.oppRedCardedIds ?? [],
      injuredIds: session.oppInjuredIds ?? [],
      goalIds: session.oppGoalScorerPlayerIds ?? [],
      assistIds: session.oppAssistPlayerIds ?? [],
    });
  }

  // User match stats, freshness, ratings, cards, gate receipts, manager stats
  let manager = { ...state.manager };
  let nextChronicle: ChronicleEntry[] = state.chronicle ?? [];
  let ticketIncome = 0;
  let gastroIncome = 0;
  let merchIncome = 0;
  let parkingIncome = 0;
  let prizeIncome = 0;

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
    const userInjured = session.userInjuredIds ?? [];
    const participatedIds = new Set<string>([
      ...session.userLineupIds.filter((id): id is string => Boolean(id)),
      ...session.userSubbedOutIds,
      ...userInjured,
    ]);

    const pressingLevel = normalizePressing(session.userTactics?.pressing ?? userClub.tactics.pressing);
    const isEt = Boolean(session.playedExtraTime || session.maxMinutes > 90);
    const effortDrop =
      ((session.userTactics?.effort === 'BRUTAL'
        ? 17
        : session.userTactics?.effort === 'VOLLGAS'
        ? 13
        : session.userTactics?.effort === 'SCHONEN'
        ? 6
        : 9) +
        PRESSING_CONFIG.FRESHNESS_DROP_DELTA[pressingLevel]) *
      (isEt ? AI_REALISM_CONFIG.EXTRA_TIME_FRESHNESS_MULTIPLIER : 1);

    const captainId = session.userTactics?.captainId ?? userClub.tactics.captainId;
    const captainParticipated = Boolean(captainId && participatedIds.has(captainId));
    const lossMoraleDelta = captainParticipated
      ? Math.round(-4 * (1 - CAPTAIN_CONFIG.TRAILING_MORALE_MITIGATION))
      : -4;

    participatedIds.forEach((pid) => {
      const p = nextPlayers[pid];
      if (!p) return;
      const staminaProtection = p.stamina / 160; // better stamina reduces freshness loss
      const abilityFactor =
        p.specialAbility === 'Laufwunder' ? 1 - ABILITY_CONFIG.LAUFWUNDER_FRESHNESS_REDUCTION : 1.0;
      const drop = Math.round(effortDrop * abilityFactor * (1.25 - staminaProtection));
      const goalsByP = session.goalScorerPlayerIds.filter((id) => id === pid).length;
      const assistsByP = session.assistPlayerIds.filter((id) => id === pid).length;

      const baseGrade = userWon ? 2.4 : userDrew ? 3.2 : 4.0;
      const grade = clamp(Number((baseGrade - goalsByP * 0.55 - assistsByP * 0.3 + (rng.rand() * 1.1 - 0.5)).toFixed(1)), 1.0, 6.0);

      const newYellow = session.userYellowCardedIds.includes(pid) ? p.yellowCards + 1 : p.yellowCards;
      const newRed = session.userRedCardedIds.includes(pid) ? p.redCards + 1 : p.redCards;
      const fifthYellowSusp = newYellow > p.yellowCards && newYellow % 5 === 0 ? 1 : 0;
      const redSusp = newRed > p.redCards ? 2 : 0;
      const injuredAdd = userInjured.includes(pid) ? (rng.rand() < 0.65 ? 1 : 2) : 0;

      const nextFormHistory = [...(p.formHistory ?? [p.form]), grade].slice(-8);

      nextPlayers[pid] = {
        ...p,
        freshness: clamp(p.freshness - drop, 10, 100),
        morale: clamp(p.morale + (userWon ? 4 : userDrew ? 0 : lossMoraleDelta), 10, 100),
        form: clamp(p.form + (userWon && grade <= 2.5 ? 1 : !userWon && grade >= 4.5 ? -1 : 0), 1, 10),
        seasonGoals: p.seasonGoals + goalsByP,
        seasonAssists: p.seasonAssists + assistsByP,
        seasonMatches: p.seasonMatches + 1,
        yellowCards: newYellow,
        redCards: newRed,
        suspendedMatches: p.suspendedMatches + fifthYellowSusp + redSusp,
        injuredWeeks: p.injuredWeeks + injuredAdd,
        ratingSum: p.ratingSum + grade,
        ratingCount: p.ratingCount + 1,
        formHistory: nextFormHistory,
      };

      if (injuredAdd > 0) {
        newNews.unshift({
          id: `news_inj_match_${pid}_${Date.now()}`,
          season: state.season,
          week: cal.week,
          category: 'VEREIN',
          title: `Spielverletzung: ${getPlayerName(p)}`,
          body: `${getPlayerName(p)} zog sich im Spiel eine Verletzung zu und fällt ${injuredAdd} Woche(n) aus.`,
          important: true,
        });
      }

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

    // Gate receipts & periphery revenues (Home match) & Sponsor win bonus & Pokal prize money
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

      const periphery = getNormalizedPeriphery(userClub);
      const satSpendMult = getSatisfactionSpendMultiplier(userClub.fanSatisfaction);
      gastroIncome = Math.round(
        session.attendance * PERIPHERY_CONFIG.MODULES.gastronomy.levels[periphery.gastronomy].perFanSpend * satSpendMult
      );
      const fanPopFactor = (0.78 + manager.fanPopularity / 220) * (userWon ? 1.15 : 1.0);
      merchIncome = Math.round(
        session.attendance *
          PERIPHERY_CONFIG.MODULES.fanShop.levels[periphery.fanShop].perFanSpend *
          satSpendMult *
          fanPopFactor
      );
      parkingIncome = Math.round(
        session.attendance *
          PERIPHERY_CONFIG.MODULES.parking.levels[periphery.parking].parkingFeePerFan *
          (0.9 + (userClub.fanSatisfaction ?? PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION) / 500)
      );
    }

    const arrivalBottleneckPenalty =
      session.userSide === 'HOME' && session.attendanceDetails?.bottleneck === 'ARRIVAL' ? -2 : 0;
    const matchSatDelta = (userWon ? 2 : userDrew ? 0 : -2) + arrivalBottleneckPenalty;
    userClub.fanSatisfaction = clamp(
      (userClub.fanSatisfaction ?? PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION) + matchSatDelta,
      0,
      100
    );

    if (userWon) {
      prizeIncome += userClub.sponsor.winBonus;
    }
    if (cal.type === 'POKAL' && userWon) {
      prizeIncome += state.pokalRound * 260000;
    }

    // Manager stats & confidence
    const confDelta = userWon ? 4 : userDrew ? 0 : -4;
    const fanDelta = userWon ? 3 : userDrew ? 0 : -3;
    const nextXp = manager.xp + (userWon ? 120 : userDrew ? 50 : 25);
    const nextLevel = Math.floor(nextXp / 600) + 1;
    const nextMatchesManaged = manager.matchesManaged + 1;
    const nextWins = manager.wins + (userWon ? 1 : 0);

    manager = {
      ...manager,
      matchesManaged: nextMatchesManaged,
      wins: nextWins,
      draws: manager.draws + (userDrew ? 1 : 0),
      losses: manager.losses + (!userWon && !userDrew ? 1 : 0),
      boardConfidence: clamp(manager.boardConfidence + confDelta, 0, 100),
      fanPopularity: clamp(manager.fanPopularity + fanDelta, 0, 100),
      xp: nextXp,
      level: nextLevel,
    };

    // Chronicle milestones (matches, wins, high-margin victory, Pokal semi/final)
    const oppClub = nextClubs[session.userSide === 'HOME' ? session.awayClubId! : session.homeClubId!];
    if ([25, 50, 100, 150, 200].includes(nextMatchesManaged)) {
      nextChronicle = appendChronicleEntry(nextChronicle, {
        id: `chr_ms_matches_${nextMatchesManaged}`,
        season: state.season,
        week: cal.week,
        type: 'MILESTONE',
        title: `${nextMatchesManaged}. Pflichtspiel als Teamchef`,
        description: `${manager.name} steht beim ${session.homeGoals}:${session.awayGoals} gegen ${oppClub?.name ?? 'den Gegner'} zum ${nextMatchesManaged}. Mal an der Seitenlinie.`,
        impactSummary: `Bilanz: ${nextWins}S · ${manager.draws}U · ${manager.losses}N`,
      });
    }
    if (userWon && [10, 25, 50, 100].includes(nextWins)) {
      nextChronicle = appendChronicleEntry(nextChronicle, {
        id: `chr_ms_wins_${nextWins}`,
        season: state.season,
        week: cal.week,
        type: 'MILESTONE',
        title: `${nextWins}. Pflichtspielsieg gefeiert`,
        description: `Mit dem Erfolg gegen ${oppClub?.name ?? 'den Gegner'} knackt ${manager.name} die Marke von ${nextWins} Siegen.`,
      });
    }
    if (userWon && userGoals - oppGoals >= 4) {
      nextChronicle = appendChronicleEntry(nextChronicle, {
        id: `chr_kanter_s${state.season}_w${cal.week}`,
        season: state.season,
        week: cal.week,
        type: 'MILESTONE',
        title: `Kantersieg gegen ${oppClub?.shortName ?? 'Gegner'} (${session.homeGoals}:${session.awayGoals})`,
        description: `${userClub.name} feiert im ${cal.label} einen begeisternden ${userGoals}:${oppGoals}-Erfolg.`,
      });
    }
    if (cal.type === 'POKAL' && userWon && state.pokalRound >= 5) {
      nextChronicle = appendChronicleEntry(nextChronicle, {
        id: `chr_pokalfinale_s${state.season}`,
        season: state.season,
        week: cal.week,
        type: 'MILESTONE',
        title: state.pokalRound === 5 ? `Einzug ins Pokal-Finale!` : `Pokal-Triumph in Berlin!`,
        description: `${userClub.name} bezwingt ${oppClub?.name ?? 'den Gegner'} (${session.homeGoals}:${session.awayGoals}).`,
      });
    }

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
    chronicle: nextChronicle,
    pendingDisciplinary: session.matchIncident ?? state.pendingDisciplinary ?? null,
    news: newNews.slice(0, 60),
  };

  if (session.userFixtureId && session.userSide) {
    if (ticketIncome > 0) {
      nextState = postFinance(nextState, {
        category: 'TICKETS',
        amount: ticketIncome,
        label: `Zuschauereinnahmen (${session.attendance.toLocaleString('de-DE')} Fans)`,
      });
    }
    if (gastroIncome > 0) {
      nextState = postFinance(nextState, {
        category: 'GASTRO',
        amount: gastroIncome,
        label: `Stadion-Gastronomie (${session.attendance.toLocaleString('de-DE')} Besucher)`,
      });
    }
    if (merchIncome > 0) {
      nextState = postFinance(nextState, {
        category: 'MERCH',
        amount: merchIncome,
        label: `Spieltags-Merchandising & Fanshop`,
      });
    }
    if (parkingIncome > 0) {
      nextState = postFinance(nextState, {
        category: 'PARKING',
        amount: parkingIncome,
        label: `Parkplatzgebühren (Heimspiel)`,
      });
    }
    if (prizeIncome > 0) {
      nextState = postFinance(nextState, {
        category: 'PRIZE',
        amount: prizeIncome,
        label: cal.type === 'POKAL'
          ? `Pokal-Prämie (Runde ${state.pokalRound})`
          : `Siegprämie (${userClub.sponsor.name})`,
      });
    }
  }

  // Advance Pokal round if we just finished a Pokal week
  if (cal.type === 'POKAL') {
    nextState = advancePokalNextRound(nextState, rng);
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
