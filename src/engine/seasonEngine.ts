import { AI_REALISM_CONFIG } from '../data/balanceConfig';
import {
  DEFAULT_TRAINING_SCHEDULE,
  buildSeasonCalendar,
  calculateMarketValue,
  calculateWeeklySalary,
  generateLeagueFixtures,
  generatePlayer,
  generatePokalRound1,
  getPlayerFullName,
} from '../data/database';
import { Club, GameState, LeagueTableRow, MatchFixture, Player, Position, SeasonHistoryEntry } from '../types/game';
import { RNG, getRNG } from './rng';
import { autoPickLineup } from './tactics';
import { enforceAiSquadLimits } from './transferEngine';
import { appendChronicleEntry, generateSponsorOffers, postFinance } from './weeklyEngine';
import { createInitialYouthAcademy, createYouthProspect } from './youthEngine';

export function computeLeagueTable(
  clubs: Record<string, Club>,
  fixtures: MatchFixture[],
  league: 1 | 2
): LeagueTableRow[] {
  const rows: Record<string, LeagueTableRow> = {};
  Object.values(clubs)
    .filter((c) => c.league === league)
    .forEach((c) => {
      rows[c.id] = {
        clubId: c.id,
        clubName: c.name,
        shortName: c.shortName,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDiff: 0,
        points: 0,
        form: [],
      };
    });

  const sortedFixtures = [...fixtures]
    .filter((f) => f.played && f.homeGoals !== null && f.awayGoals !== null)
    .sort((a, b) => a.round - b.round);

  sortedFixtures.forEach((f) => {
    const h = rows[f.homeClubId];
    const a = rows[f.awayClubId];
    if (!h || !a || f.homeGoals === null || f.awayGoals === null) return;

    h.played += 1;
    a.played += 1;
    h.goalsFor += f.homeGoals;
    h.goalsAgainst += f.awayGoals;
    a.goalsFor += f.awayGoals;
    a.goalsAgainst += f.homeGoals;

    if (f.homeGoals > f.awayGoals) {
      h.won += 1;
      h.points += 3;
      h.form.push('S');
      a.lost += 1;
      a.form.push('N');
    } else if (f.homeGoals < f.awayGoals) {
      a.won += 1;
      a.points += 3;
      a.form.push('S');
      h.lost += 1;
      h.form.push('N');
    } else {
      h.drawn += 1;
      a.drawn += 1;
      h.points += 1;
      a.points += 1;
      h.form.push('U');
      a.form.push('U');
    }
  });

  return Object.values(rows)
    .map((r) => ({
      ...r,
      goalDiff: r.goalsFor - r.goalsAgainst,
      form: r.form.slice(-5),
    }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
      if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
      return a.clubName.localeCompare(b.clubName);
    });
}

export function advancePokalNextRound(state: GameState, rng: RNG = getRNG()): GameState {
  const currentRoundFixtures = state.pokalFixtures.filter((f) => f.round === state.pokalRound);
  if (currentRoundFixtures.some((f) => !f.played)) return state;

  const winners: string[] = currentRoundFixtures.map((f) => {
    const hg = f.homeGoals ?? 0;
    const ag = f.awayGoals ?? 0;
    if (hg > ag) return f.homeClubId;
    if (ag > hg) return f.awayClubId;
    // Penalty shootout tie-break stored in penaltyScore if equal
    if (f.penaltyScore) {
      const [ph, pa] = f.penaltyScore.split(':').map(Number);
      return ph >= pa ? f.homeClubId : f.awayClubId;
    }
    return f.homeClubId;
  });

  if (winners.length <= 1) {
    return {
      ...state,
      pokalWinnerId: winners[0] ?? null,
    };
  }

  const nextRound = state.pokalRound + 1;
  const shuffled = rng.shuffle(winners);
  const nextFixtures: MatchFixture[] = [];

  for (let i = 0; i < shuffled.length; i += 2) {
    const c1 = state.clubs[shuffled[i]];
    const c2 = state.clubs[shuffled[i + 1]];
    if (!c1 || !c2) continue;
    // Lower-league / amateur clubs get home advantage in Pokal!
    const swap = (c2.league === 0 && c1.league !== 0) || (c2.league === 2 && c1.league === 1);
    nextFixtures.push({
      id: `POKAL_s${state.season}_r${nextRound}_m${nextFixtures.length}`,
      competition: 'POKAL',
      round: nextRound,
      homeClubId: swap ? c2.id : c1.id,
      awayClubId: swap ? c1.id : c2.id,
      homeGoals: null,
      awayGoals: null,
      played: false,
      attendance: 0,
    });
  }

  return {
    ...state,
    pokalRound: nextRound,
    pokalFixtures: [...state.pokalFixtures, ...nextFixtures],
  };
}

export function prepareRelegationFixtures(state: GameState): GameState {
  if (state.relegationFixtures && state.relegationFixtures.length === 2) {
    return state;
  }
  const t1 = computeLeagueTable(state.clubs, state.fixturesL1, 1);
  const t2 = computeLeagueTable(state.clubs, state.fixturesL2, 2);
  const club16 = t1[15];
  const club3 = t2[2];
  if (!club16 || !club3) return state;

  const leg1: MatchFixture = {
    id: `REL_s${state.season}_1`,
    competition: 'RELEGATION',
    round: 1,
    homeClubId: club16.clubId,
    awayClubId: club3.clubId,
    homeGoals: null,
    awayGoals: null,
    played: false,
    attendance: 0,
  };

  const leg2: MatchFixture = {
    id: `REL_s${state.season}_2`,
    competition: 'RELEGATION',
    round: 2,
    homeClubId: club3.clubId, // Heimrecht im Rückspiel für den Zweitligisten
    awayClubId: club16.clubId,
    homeGoals: null,
    awayGoals: null,
    played: false,
    attendance: 0,
  };

  return {
    ...state,
    relegationFixtures: [leg1, leg2],
  };
}

export function getPokalRoundLabel(round: number): string {
  switch (round) {
    case 1:
      return '1. Hauptrunde';
    case 2:
      return '2. Hauptrunde';
    case 3:
      return 'Achtelfinale';
    case 4:
      return 'Viertelfinale';
    case 5:
      return 'Halbfinale';
    case 6:
      return 'Finale';
    default:
      return `Runde ${round}`;
  }
}

export function transitionToNextSeason(
  state: GameState,
  newClubIdOverride?: string,
  rng: RNG = getRNG()
): GameState {
  const tableL1 = computeLeagueTable(state.clubs, state.fixturesL1, 1);
  const tableL2 = computeLeagueTable(state.clubs, state.fixturesL2, 2);

  const userClubBefore = state.clubs[state.userClubId];
  const userTable = userClubBefore.league === 1 ? tableL1 : tableL2;
  const userRankIdx = userTable.findIndex((r) => r.clubId === userClubBefore.id);
  const userRow = userTable[userRankIdx];

  // Top scorer across user's league
  const scorers = Object.values(state.players)
    .filter((p) => p.clubId && state.clubs[p.clubId]?.league === userClubBefore.league)
    .sort((a, b) => b.seasonGoals - a.seasonGoals);
  const topScorer = scorers[0];

  // Pokal round reached by user
  const userPokalMatches = state.pokalFixtures.filter(
    (f) => f.homeClubId === userClubBefore.id || f.awayClubId === userClubBefore.id
  );
  const maxPokalRound = userPokalMatches.reduce((m, f) => Math.max(m, f.round), 1);
  const pokalLabel =
    state.pokalWinnerId === userClubBefore.id ? 'Pokalsieger!' : getPokalRoundLabel(maxPokalRound);

  const historyEntry: SeasonHistoryEntry = {
    season: state.season,
    clubId: userClubBefore.id,
    clubName: userClubBefore.name,
    league: userClubBefore.league === 2 ? 2 : 1,
    finalRank: userRankIdx + 1,
    points: userRow?.points ?? 0,
    goalsFor: userRow?.goalsFor ?? 0,
    goalsAgainst: userRow?.goalsAgainst ?? 0,
    pokalRoundReached: pokalLabel,
    championL1: tableL1[0]?.clubName ?? '—',
    pokalWinner: state.pokalWinnerId ? state.clubs[state.pokalWinnerId]?.name ?? '—' : '—',
    topScorerName: topScorer ? getPlayerFullName(topScorer) : '—',
    topScorerGoals: topScorer?.seasonGoals ?? 0,
  };

  // Determine promotions & relegations
  const nextClubs: Record<string, Club> = {};
  Object.values(state.clubs).forEach((c) => {
    nextClubs[c.id] = { ...c };
  });

  // 17th and 18th of L1 go down; 1st and 2nd of L2 go up
  const relegatedFromL1 = [tableL1[16]?.clubId, tableL1[17]?.clubId].filter(Boolean) as string[];
  const promotedFromL2 = [tableL2[0]?.clubId, tableL2[1]?.clubId].filter(Boolean) as string[];

  relegatedFromL1.forEach((id) => {
    if (nextClubs[id]) nextClubs[id].league = 2;
  });
  promotedFromL2.forEach((id) => {
    if (nextClubs[id]) nextClubs[id].league = 1;
  });

  // Relegation 2-leg evaluation (Leg 1: L1 #16 home, Leg 2: L2 #3 home)
  const leg1 = state.relegationFixtures[0];
  const leg2 = state.relegationFixtures[1];
  if (leg1 && leg2 && leg1.played && leg2.played) {
    const club16Id = leg1.homeClubId;
    const club3Id = leg1.awayClubId;

    const goals16 = (leg1.homeGoals ?? 0) + (leg2.awayGoals ?? 0);
    const goals3 = (leg1.awayGoals ?? 0) + (leg2.homeGoals ?? 0);

    let club3Promoted = goals3 > goals16;
    if (goals3 === goals16) {
      if (leg2.penaltyScore) {
        const [p3, p16] = leg2.penaltyScore.split(':').map(Number);
        club3Promoted = p3 > p16;
      }
    }

    if (club3Promoted) {
      if (nextClubs[club16Id]) nextClubs[club16Id].league = 2;
      if (nextClubs[club3Id]) nextClubs[club3Id].league = 1;
    }
  }

  // Age players, update strengths, marketValue & askingPrice, reset season stats, handle retirements & contract expiries
  const nextPlayers: Record<string, Player> = {};
  Object.values(state.players).forEach((p) => {
    const newAge = p.age + 1;
    // Retire players age >= 36
    if (newAge >= 36 && rng.rand() < 0.75) {
      return;
    }
    let nextStr = p.strength;
    if (newAge <= 23 && p.talent >= 3 && rng.rand() < 0.45) {
      nextStr = Math.min(12, nextStr + 1);
    } else if (newAge >= 32 && rng.rand() < 0.4) {
      nextStr = Math.max(2, nextStr - 1);
    }
    const nextMv = calculateMarketValue(nextStr, newAge, p.talent, p.position);
    const nextAskingPrice = Math.max(
      50000,
      Math.round((nextMv * (p.onTransferList ? 1.04 + rng.rand() * 0.1 : 1.06 + rng.rand() * 0.16)) / 10000) * 10000
    );
    let nextClubId = p.clubId;
    let nextContractYears = p.contractYears - 1;
    if (nextContractYears <= 0) {
      if (p.clubId === state.userClubId) {
        // User club expired players become free agents!
        nextClubId = null;
        nextContractYears = 1;
      } else {
        // AI auto-renews most players
        nextContractYears = rng.randInt(2, 3);
      }
    }

    nextPlayers[p.id] = {
      ...p,
      age: newAge,
      strength: nextStr,
      marketValue: nextMv,
      askingPrice: nextAskingPrice,
      salary: nextClubId === state.userClubId ? p.salary : calculateWeeklySalary(nextStr, nextMv),
      contractYears: nextContractYears,
      clubId: nextClubId,
      freshness: 92,
      stamina: 74,
      morale: 78,
      form: 6,
      injuredWeeks: 0,
      suspendedMatches: 0,
      yellowCards: 0,
      redCards: 0,
      seasonGoals: 0,
      seasonAssists: 0,
      seasonMatches: 0,
      ratingSum: 0,
      ratingCount: 0,
    };
  });

  // Replenish free agents pool for the new season
  const currentFreeAgents = Object.values(nextPlayers).filter((p) => p.clubId === null);
  const allPos: Position[] = ['TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];
  if (currentFreeAgents.length < AI_REALISM_CONFIG.MIN_FREE_AGENTS_POOL) {
    const missing = AI_REALISM_CONFIG.MIN_FREE_AGENTS_POOL - currentFreeAgents.length;
    for (let i = 0; i < missing; i++) {
      const fa = generatePlayer(null, rng.pick(allPos), rng.rand() < 0.25 ? rng.randInt(7, 9) : rng.randInt(5, 7), rng.randInt(19, 31), rng);
      fa.onTransferList = true;
      nextPlayers[fa.id] = fa;
    }
  }

  const activeUserClubId = newClubIdOverride ?? state.userClubId;

  // Update club season goals and refresh user lineup if players retired/expired
  Object.values(nextClubs).forEach((club) => {
    if (club.isAmateur) return;
    if (club.id === activeUserClubId) {
      const userSquad = Object.values(nextPlayers).filter((p) => p.clubId === club.id);
      const picked = autoPickLineup(userSquad, club.tactics.formation);
      club.tactics = {
        ...picked,
        mentality: club.tactics.mentality,
        effort: club.tactics.effort,
        offsideTrap: club.tactics.offsideTrap,
        pressing: club.tactics.pressing,
      };
    }
    // Update season goal realistically
    if (club.league === 1) {
      club.seasonGoal = club.reputation >= 84 ? 'Champions-Ränge (Top 4)' : club.reputation >= 75 ? 'Einstelliger Tabellenplatz' : 'Klassenerhalt';
      club.targetMinRank = club.reputation >= 84 ? 4 : club.reputation >= 75 ? 9 : 15;
    } else {
      club.seasonGoal = club.reputation >= 71 ? 'Aufstieg in die 1. Liga' : 'Gesichertes Mittelfeld';
      club.targetMinRank = club.reputation >= 71 ? 3 : 11;
    }
  });

  const activeUserClub = nextClubs[activeUserClubId];

  const isChampionL1 = tableL1[0]?.clubId === userClubBefore.id;
  const isPokalWinner = state.pokalWinnerId === userClubBefore.id;
  let titleBonus = 0;
  if (isChampionL1 && userClubBefore.sponsor.titleBonus > 0) {
    titleBonus += userClubBefore.sponsor.titleBonus;
  }
  if (isPokalWinner && userClubBefore.sponsor.titleBonus > 0) {
    titleBonus += userClubBefore.sponsor.titleBonus;
  }

  // TV money distribution at season start for AI clubs
  Object.values(nextClubs).forEach((c) => {
    if (c.isAmateur || c.id === activeUserClubId) return;
    c.balance += c.league === 1 ? 6500000 : 2400000;
  });

  const nextSeason = state.season + 1;
  const l1Ids = Object.values(nextClubs)
    .filter((c) => c.league === 1)
    .map((c) => c.id);
  const l2Ids = Object.values(nextClubs)
    .filter((c) => c.league === 2)
    .map((c) => c.id);

  // Manager confidence reset reasonably
  const goalMet = userRankIdx + 1 <= userClubBefore.targetMinRank;
  const nextBoardConf = newClubIdOverride ? 75 : goalMet ? 82 : 62;

  let nextChronicle = state.chronicle ?? [];
  if (isChampionL1) {
    nextChronicle = appendChronicleEntry(nextChronicle, {
      id: `chr_champ_s${state.season}_${userClubBefore.id}`,
      season: state.season,
      week: 42,
      type: 'TROPHY',
      title: `Deutscher Meister (Saison ${state.season})!`,
      description: `${userClubBefore.name} gewinnt die Meisterschaft der 1. Liga mit ${userRow?.points ?? 0} Punkten.`,
      impactSummary: titleBonus > 0 ? 'Titelprämie aktiviert' : undefined,
    });
  }
  if (isPokalWinner) {
    nextChronicle = appendChronicleEntry(nextChronicle, {
      id: `chr_pokal_s${state.season}_${userClubBefore.id}`,
      season: state.season,
      week: 42,
      type: 'TROPHY',
      title: `Vereinspokalsieger (Saison ${state.season})!`,
      description: `${userClubBefore.name} holt den Pokal nach Berlin.`,
      impactSummary: 'Titel in der Vereinsvitrine',
    });
  }
  if (userClubBefore.league === 2 && nextClubs[userClubBefore.id]?.league === 1) {
    nextChronicle = appendChronicleEntry(nextChronicle, {
      id: `chr_promo_s${state.season}_${userClubBefore.id}`,
      season: state.season,
      week: 42,
      type: 'MILESTONE',
      title: `Aufstieg in die 1. Liga!`,
      description: `${userClubBefore.name} schafft in Saison ${state.season} den Sprung ins Oberhaus.`,
    });
  }
  if (newClubIdOverride && newClubIdOverride !== userClubBefore.id) {
    nextChronicle = appendChronicleEntry(nextChronicle, {
      id: `chr_move_s${nextSeason}_${activeUserClub.id}`,
      season: nextSeason,
      week: 1,
      type: 'MILESTONE',
      title: `Neuanfang bei ${activeUserClub.name}`,
      description: `${state.manager.name} übernimmt zur Saison ${nextSeason} das Traineramt bei ${activeUserClub.name}.`,
    });
  }

  const pokalFixtures = generatePokalRound1(nextClubs, nextSeason);
  Object.values(nextClubs).forEach((c) => {
    if (c.activeSanctions?.pokalBannedNextSeason) {
      c.activeSanctions = {
        ...c.activeSanctions,
        pokalBannedNextSeason: false,
      };
      if (c.id === activeUserClubId) {
        nextChronicle = appendChronicleEntry(nextChronicle, {
          id: `chr_pokalban_s${nextSeason}_${c.id}`,
          season: nextSeason,
          week: 1,
          type: 'SANCTION',
          title: `DFB-Pokalausschluss verbüßt`,
          description: `${c.name} nimmt in dieser Saison aufgrund der verhängten Verbandssperre nicht am DFB-Pokal teil.`,
        });
      }
    }
  });

  let nextState: GameState = {
    ...state,
    season: nextSeason,
    weekIndex: 0,
    calendar: buildSeasonCalendar(),
    phase: 'OFFICE',
    userClubId: activeUserClubId,
    clubs: nextClubs,
    players: nextPlayers,
    fixturesL1: generateLeagueFixtures(l1Ids, 'LIGA1', nextSeason),
    fixturesL2: generateLeagueFixtures(l2Ids, 'LIGA2', nextSeason),
    pokalFixtures,
    pokalRound: 1,
    pokalWinnerId: null,
    relegationFixtures: [],
    trainingSchedule: DEFAULT_TRAINING_SCHEDULE.map((r) => [...r]) as typeof state.trainingSchedule,
    trainingCampBookedThisSeason: false,
    youthAcademy: (() => {
      if (newClubIdOverride || !state.youthAcademy) {
        return createInitialYouthAcademy(activeUserClub);
      }
      const agedProspects = state.youthAcademy.prospects
        .map((yp) => ({ ...yp, age: yp.age + 1 }))
        .filter((yp) => yp.age <= 19);
      while (agedProspects.length < 3) {
        agedProspects.push(createYouthProspect(activeUserClub, 2, 4, 45));
      }
      return {
        ...state.youthAcademy,
        prospects: agedProspects,
        activeScoutingId: agedProspects.find((p) => p.scoutingProgress < 100)?.id ?? null,
      };
    })(),
    pendingEvent: null,
    chronicle: nextChronicle,
    manager: {
      ...state.manager,
      boardConfidence: nextBoardConf,
      fired: false,
      trophies:
        state.manager.trophies +
        (tableL1[0]?.clubId === userClubBefore.id ? 1 : 0) +
        (state.pokalWinnerId === userClubBefore.id ? 1 : 0),
    },
    history: [historyEntry, ...state.history],
    sponsorOffers: generateSponsorOffers(activeUserClub, nextSeason, 1, rng),
    news: [
      {
        id: `news_s${nextSeason}_start`,
        season: nextSeason,
        week: 1,
        category: 'LIGA' as const,
        title: `Saison ${nextSeason} eröffnet!`,
        body: `TV-Gelder wurden ausgezahlt. ${activeUserClub.name} startet in der ${activeUserClub.league}. Liga mit Ziel: ${activeUserClub.seasonGoal}.`,
        important: true,
      },
      ...state.news,
    ].slice(0, 60),
  };

  if (titleBonus > 0) {
    nextState = postFinance(nextState, {
      category: 'SPONSOR',
      amount: titleBonus,
      label: isChampionL1 && isPokalWinner
        ? 'Sponsoren-Titelprämie (Double: Meisterschaft & Pokal)'
        : isChampionL1
        ? 'Sponsoren-Titelprämie (Deutsche Meisterschaft)'
        : 'Sponsoren-Titelprämie (Vereinspokal)',
    });
  }

  const userTvMoney = activeUserClub.league === 1 ? 6500000 : 2400000;
  nextState = postFinance(nextState, {
    category: 'TV',
    amount: userTvMoney,
    label: `TV-Gelder ${activeUserClub.league}. Liga`,
  });

  // Guarantee valid AI squad sizes (18-28) and positional coverage at season start
  nextState = enforceAiSquadLimits(nextState, rng);

  return nextState;
}
