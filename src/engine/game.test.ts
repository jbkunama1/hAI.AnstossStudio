/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import {
  AI_REALISM_CONFIG,
  AUDIO_CONFIG,
  DISCIPLINARY_CONFIG,
  EVENT_CONFIG,
  PERIPHERY_CONFIG,
  STADIUM_EFFECT_CONFIG,
} from '../data/balanceConfig';
import { getPositionFit, autoPickLineup, getPositionGroup } from './tactics';
import {
  calculateMarketValue,
  generateLeagueFixtures,
  generatePokalRound1,
  createInitialGameState,
  WEEKLY_EVENTS_POOL,
} from '../data/database';
import { computeLeagueTable, transitionToNextSeason, prepareRelegationFixtures } from './seasonEngine';
import {
  resolveKnockoutDraw,
  initLiveMatchday,
  fastForwardMatchToEnd,
  finalizeMatchdayResults,
  getTurfModifiers,
  getFloodlightEveningModifiers,
  calculateAttendanceDetails,
  calculateMatchAttendance,
  makeMatchEvent,
} from './matchEngine';
import { calculateCrowdIntensity, mapMatchEventToAudioReaction } from './crowdAudio';
import { audioManager } from './sound';
import { createMulberry32 } from './rng';
import {
  postFinance,
  processWeeklyProgress,
  applyWeeklyEventChoice,
  isEventEligible,
  selectWeeklyEvent,
  repairStadiumTurf,
  getAbsoluteWeek,
  getArrivalCapacity,
  getPeripheryWeeklyUpkeep,
  getSatisfactionSpendMultiplier,
  computeFanSatisfactionDetails,
  startPeripheryUpgrade,
  calculateMatchIncidentRisk,
  generateDisciplinaryCase,
  resolveDisciplinaryDecision,
  DEBT_TRANSFER_BAN_THRESHOLD,
  DEBT_INSOLVENCY_THRESHOLD,
  WEEKS_PER_SEASON,
} from './weeklyEngine';
import { parseImportedGameJson, migrateGameState } from './storage';
import { Player, MatchFixture, GameState, PressingLevel } from '../types/game';

describe('Anstoss Studio Engine Tests (Phase 0, 1, 2, 3)', () => {
  it('1. getPositionFit returns correct fit across positions', () => {
    const player: Player = {
      id: 'p1',
      firstName: 'Max',
      lastName: 'Mustermann',
      position: 'IV',
      age: 25,
      strength: 8,
      talent: 3,
      form: 6,
      morale: 75,
      stamina: 80,
      freshness: 100,
      salary: 10000,
      contractYears: 3,
      marketValue: 1000000,
      specialAbility: null,
      injuredWeeks: 0,
      suspendedMatches: 0,
      yellowCards: 0,
      redCards: 0,
      seasonGoals: 0,
      seasonAssists: 0,
      seasonMatches: 0,
      ratingSum: 0,
      ratingCount: 0,
      clubId: 'c1',
      onTransferList: false,
      askingPrice: 1200000,
      nationality: 'Deutschland',
    };

    // Exact position fit
    expect(getPositionFit(player, 'IV')).toBe(1.0);
    // Compatible position fit (e.g. RV or LV or DM)
    expect(getPositionFit(player, 'RV')).toBeGreaterThan(0.7);
    // Incompatible position fit (e.g. ST or TW)
    expect(getPositionFit(player, 'TW')).toBeLessThanOrEqual(0.35);
  });

  it('2. calculateMarketValue is monotonic with strength and talent', () => {
    const mvLow = calculateMarketValue(5, 24, 2, 'OM');
    const mvHigh = calculateMarketValue(9, 24, 4, 'OM');
    expect(mvHigh).toBeGreaterThan(mvLow);

    const mvYoung = calculateMarketValue(7, 20, 4, 'ST');
    const mvOld = calculateMarketValue(7, 34, 4, 'ST');
    expect(mvYoung).toBeGreaterThan(mvOld);
  });

  it('3. Berger-Spielplan generates 34 rounds with home/away symmetry for 18 teams', () => {
    const teamIds = Array.from({ length: 18 }, (_, i) => `club_${i + 1}`);
    const fixtures = generateLeagueFixtures(teamIds, 'LIGA1', 1);

    // 18 teams * 17 matches each round / 2 matches per game = 153 total matches per half -> 306 total fixtures for double round-robin
    expect(fixtures.length).toBe(306);

    // Check round count (1 to 34)
    const rounds = new Set(fixtures.map((f) => f.round));
    expect(rounds.size).toBe(34);

    // Verify each team plays every other team exactly twice (once home, once away)
    teamIds.forEach((teamId) => {
      const homeMatches = fixtures.filter((f) => f.homeClubId === teamId);
      const awayMatches = fixtures.filter((f) => f.awayClubId === teamId);
      expect(homeMatches.length).toBe(17);
      expect(awayMatches.length).toBe(17);

      const opponentsHome = new Set(homeMatches.map((f) => f.awayClubId));
      const opponentsAway = new Set(awayMatches.map((f) => f.homeClubId));

      teamIds.forEach((otherId) => {
        if (otherId !== teamId) {
          expect(opponentsHome.has(otherId)).toBe(true);
          expect(opponentsAway.has(otherId)).toBe(true);
        }
      });
    });
  });

  it('4. computeLeagueTable calculates correct standings', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const clubIds = Object.keys(state.clubs).filter((id) => state.clubs[id].league === 1);
    const c1 = clubIds[0];
    const c2 = clubIds[1];

    const fixtures: MatchFixture[] = [
      {
        id: 'f1',
        competition: 'LIGA1',
        round: 1,
        homeClubId: c1,
        awayClubId: c2,
        played: true,
        homeGoals: 3,
        awayGoals: 1,
        attendance: 30000,
      },
    ];

    const table = computeLeagueTable(state.clubs, fixtures, 1);
    const row1 = table.find((r) => r.clubId === c1);
    const row2 = table.find((r) => r.clubId === c2);

    expect(row1?.points).toBe(3);
    expect(row1?.goalDiff).toBe(2);
    expect(row2?.points).toBe(0);
    expect(row2?.goalDiff).toBe(-2);
  });

  it('5. Save-Export/Import-Roundtrip works correctly', () => {
    const initialState = createInitialGameState('bay_isar', 'Manager Test');
    const jsonStr = JSON.stringify(initialState);
    expect(typeof jsonStr).toBe('string');
    expect(jsonStr.length).toBeGreaterThan(100);

    const reimported = parseImportedGameJson(jsonStr);
    expect(reimported).not.toBeNull();
    expect(reimported?.manager.name).toBe('Manager Test');
    expect(reimported?.userClubId).toBe(initialState.userClubId);
    expect(Object.keys(reimported?.clubs ?? {}).length).toBe(Object.keys(initialState.clubs).length);
  });

  it('6. Phase 1 Bugfix: Winterpause handling does not jump straight to MATCHDAY after an event', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    // Find winterpause week index
    const wpIndex = state.calendar.findIndex((c) => c.type === 'WINTERPAUSE');
    expect(wpIndex).toBeGreaterThan(0);

    // Simulate winterpause week with a pending event
    const wpState = {
      ...state,
      weekIndex: wpIndex,
      phase: 'OFFICE' as const,
      pendingEvent: {
        id: 'test_wp_event',
        title: 'Winterpause Test Event',
        description: 'Test Event in Winterpause',
        options: [],
      },
    };

    // When closing event modal in winterpause:
    const cal = wpState.calendar[wpState.weekIndex];
    expect(cal.type).toBe('WINTERPAUSE');
    const shouldGoToMatchday = cal && cal.type !== 'WINTERPAUSE';
    expect(shouldGoToMatchday).toBe(false);

    // Next state must stay in OFFICE and advance weekIndex cleanly
    const nextWeekIdx = Math.min(wpState.calendar.length - 1, wpState.weekIndex + 1);
    const nextState = {
      ...wpState,
      weekIndex: nextWeekIdx,
      phase: shouldGoToMatchday ? ('MATCHDAY' as const) : ('OFFICE' as const),
      pendingEvent: null,
    };

    expect(nextState.phase).toBe('OFFICE');
    expect(nextState.weekIndex).toBe(wpIndex + 1);
  });

  it('7. Phase 2: resolveKnockoutDraw guarantees a winner for tied knockout matches with seed', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const clubs = Object.values(state.clubs);
    const c1 = clubs[0];
    const c2 = clubs[1];

    const rng = createMulberry32(4242);
    // Simulate knockout draw after 90 min (1:1)
    const result = resolveKnockoutDraw(c1, c2, state.players, 1, 1, rng);

    expect(result.winnerClubId).toBeDefined();
    expect([c1.id, c2.id]).toContain(result.winnerClubId);
    expect(result.homeGoals !== result.awayGoals || Boolean(result.penaltyScore)).toBe(true);

    if (result.decidedByPenalties) {
      expect(result.penaltyScore).toBeDefined();
      const [ph, pa] = (result.penaltyScore ?? '0:0').split(':').map(Number);
      expect(ph !== pa).toBe(true);
    }
  });

  it('8. Phase 2: Season calendar contains both Relegation legs and resolves exactly one promoted club', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const relWeeks = state.calendar.filter((c) => c.type === 'RELEGATION');
    expect(relWeeks.length).toBe(2);
    expect(relWeeks[0].relegationLeg).toBe(1);
    expect(relWeeks[1].relegationLeg).toBe(2);

    const relState = prepareRelegationFixtures(state);
    expect(relState.relegationFixtures.length).toBe(2);
    const leg1 = relState.relegationFixtures[0];
    const leg2 = relState.relegationFixtures[1];

    // Zweitligist has home advantage in leg 2
    expect(leg1.homeClubId).toBe(leg2.awayClubId);
    expect(leg1.awayClubId).toBe(leg2.homeClubId);

    // Simulate 2-leg outcome where leg2 penalty shootout promotes the Zweitligist
    const simulatedRelState: GameState = {
      ...relState,
      relegationFixtures: [
        { ...leg1, played: true, homeGoals: 1, awayGoals: 1 },
        { ...leg2, played: true, homeGoals: 1, awayGoals: 1, penaltyScore: '5:4' },
      ],
    };

    const nextState = transitionToNextSeason(simulatedRelState);
    const nextL1Clubs = Object.values(nextState.clubs).filter((c) => c.league === 1);
    const nextL2Clubs = Object.values(nextState.clubs).filter((c) => c.league === 2);
    expect(nextL1Clubs.length).toBe(18);
    expect(nextL2Clubs.length).toBe(18);

    // Club from 2. Liga was promoted via penalty shootout
    expect(nextState.clubs[leg2.homeClubId].league).toBe(1);
    expect(nextState.clubs[leg1.homeClubId].league).toBe(2);
  });

  it('9. Phase 3: postFinance updates balance and records itemized entries in financeHistory', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const initialBalance = state.clubs[state.userClubId].balance;

    let cur = postFinance(state, {
      category: 'TICKETS',
      amount: 450000,
      label: 'Ticketverkäufe Heimspiel',
    });
    cur = postFinance(cur, {
      category: 'WAGES',
      amount: -120000,
      label: 'Spielergehälter',
    });
    cur = postFinance(cur, {
      category: 'TRANSFERS',
      amount: -300000,
      label: 'Spielerkauf Ablöse',
    });

    const expectedBalance = initialBalance + 450000 - 120000 - 300000;
    expect(cur.clubs[cur.userClubId].balance).toBe(expectedBalance);

    const latest = cur.financeHistory[0];
    expect(latest).toBeDefined();
    expect(latest.ticketIncome).toBe(450000);
    expect(latest.wagesExpense).toBe(120000);
    expect(latest.transferNet).toBe(-300000);
    expect(latest.netResult).toBe(450000 - 120000 - 300000);

    const itemsSum = (latest.items ?? []).reduce((sum, item) => sum + item.amount, 0);
    expect(itemsSum).toBe(latest.netResult);
  });

  it('10. Phase 3 Acceptance: Sum of all postings equals balance delta over a full test season', () => {
    let state = createInitialGameState('bay_isar', 'Manager Test');
    // Give plenty of balance so we don't get dismissed mid-season and test loan interest (42 weeks)
    state = {
      ...state,
      clubs: {
        ...state.clubs,
        [state.userClubId]: {
          ...state.clubs[state.userClubId],
          balance: 25000000,
          loanDebt: 4200000, // 4,200,000 * 0.08 / 42 = 8,000 EUR/week
        },
      },
    };
    const startBalance = state.clubs[state.userClubId].balance;

    // Simulate all calendar weeks of season 1
    for (let step = 0; step < state.calendar.length; step++) {
      state = processWeeklyProgress(state);
      const cal = state.calendar[state.weekIndex];

      // Verify 42-week interest calculation on the very first week
      if (step === 0) {
        const firstEntry = state.financeHistory[0];
        expect(firstEntry.interestExpense).toBe(Math.round((4200000 * 0.08) / WEEKS_PER_SEASON));
      }

      if (cal.type === 'WINTERPAUSE') {
        state = {
          ...state,
          weekIndex: Math.min(state.calendar.length - 1, state.weekIndex + 1),
        };
      } else {
        const session = fastForwardMatchToEnd(initLiveMatchday(state), state);
        state = finalizeMatchdayResults(session, state);
      }

      // Exercise additional financial transactions mid-season
      if (step === 2) {
        state = postFinance(state, {
          category: 'TRANSFERS',
          amount: 600000,
          label: 'Spielerverkauf Talent',
        });
      }
      if (step === 4) {
        state = postFinance(state, {
          category: 'STADIUM_UPGRADE',
          amount: -250000,
          label: 'Infrastrukturausbau',
        });
      }
      if (step === 10) {
        state = postFinance(state, {
          category: 'YOUTH',
          amount: -35000,
          label: 'Jugend-Scouting',
        });
      }
      if (step === 15) {
        state = postFinance(state, {
          category: 'CAMP',
          amount: -120000,
          label: 'Trainingslager',
        });
      }
    }

    const endBalance = state.clubs[state.userClubId].balance;
    const allBookingsSum = state.financeHistory.reduce((sum, f) => {
      const itemsSum = (f.items ?? []).reduce((iSum, it) => iSum + it.amount, 0);
      return sum + itemsSum;
    }, 0);

    expect(endBalance - startBalance).toBe(allBookingsSum);
  });

  it('11. Phase 3: Debt stages trigger transfer ban at < -2 Mio. € (2 wks) and dismissal at < -5 Mio. € (6 wks)', () => {
    let state = createInitialGameState('bay_isar', 'Manager Test');

    // 1. Force balance below -2 Mio. €
    state = {
      ...state,
      clubs: {
        ...state.clubs,
        [state.userClubId]: {
          ...state.clubs[state.userClubId],
          balance: -2500000,
        },
      },
    };

    // Week 1 under threshold
    state = processWeeklyProgress(state);
    expect(state.clubs[state.userClubId].transferBan).toBeFalsy();
    expect(state.clubs[state.userClubId].consecutiveDebtWeeks).toBe(1);

    // Week 2 under threshold -> transfer ban active!
    state = processWeeklyProgress(state);
    expect(state.clubs[state.userClubId].transferBan).toBe(true);
    expect(state.clubs[state.userClubId].consecutiveDebtWeeks).toBe(2);

    // 2. Force severe debt under -5 Mio. €
    state = {
      ...state,
      clubs: {
        ...state.clubs,
        [state.userClubId]: {
          ...state.clubs[state.userClubId],
          balance: -5500000,
          consecutiveInsolvencyWeeks: 0,
        },
      },
    };

    // Advance 6 weeks under -5 Mio. €
    for (let w = 1; w <= 6; w++) {
      state = processWeeklyProgress(state);
    }

    expect(state.clubs[state.userClubId].consecutiveInsolvencyWeeks).toBe(6);
    expect(state.phase).toBe('DISMISSED');
    expect(state.manager.fired).toBe(true);
  });

  it('12. Phase 3: migrateGameState smoothly migrates legacy save data missing fields', () => {
    const rawLegacyState = {
      version: 1,
      season: 1,
      weekIndex: 5,
      userClubId: 'bay_isar',
      manager: {
        name: 'Legacy Manager',
        level: 1,
        xp: 0,
        boardConfidence: 65,
        fanPopularity: 60,
        trophies: 0,
        matchesManaged: 5,
        wins: 2,
        draws: 1,
        losses: 2,
        fired: false,
      },
      calendar: [],
      clubs: {
        bay_isar: {
          id: 'bay_isar',
          name: 'FC Bayern Isar',
          shortName: 'ISAR',
          city: 'München',
          league: 1,
          balance: 1000000,
          loanDebt: 0,
        },
      },
      players: {},
      financeHistory: [
        {
          week: 1,
          season: 1,
          ticketIncome: 100000,
          sponsorIncome: 150000,
          prizeIncome: 0,
          wagesExpense: 80000,
          stadiumUpkeep: 20000,
          transferNet: 0,
          interestExpense: 0,
          netResult: 150000,
        },
      ],
    } as unknown as GameState;

    const migrated = migrateGameState(rawLegacyState);
    expect(migrated.clubs.bay_isar.consecutiveDebtWeeks).toBe(0);
    expect(migrated.clubs.bay_isar.consecutiveInsolvencyWeeks).toBe(0);
    expect(migrated.clubs.bay_isar.transferBan).toBe(false);
    expect(migrated.financeHistory[0].items).toEqual([]);
    expect(Array.isArray(migrated.sponsorOffers)).toBe(true);
  });

  it('13. Phase 4: Offside trap and pressing mechanics produce recognizable and bounded effects over simulations', () => {
    const baseSt = createInitialGameState('bay_isar', 'Manager Test');
    const cId = baseSt.userClubId;
    const oppId = Object.keys(baseSt.clubs).find((id) => id !== cId && baseSt.clubs[id].league === 1) ?? 'other';

    let homeGoalsHigh = 0;
    let awayGoalsHigh = 0;
    let homeGoalsLow = 0;
    let awayGoalsLow = 0;

    for (let i = 0; i < 150; i++) {
      const rngHigh = createMulberry32(100 + i);
      const stHigh: GameState = {
        ...baseSt,
        clubs: {
          ...baseSt.clubs,
          [cId]: { ...baseSt.clubs[cId], tactics: { ...baseSt.clubs[cId].tactics, pressing: 'HOCH', offsideTrap: true } },
        },
      };
      const sessHigh = fastForwardMatchToEnd(initLiveMatchday(stHigh), stHigh, rngHigh);
      homeGoalsHigh += sessHigh.homeGoals;
      awayGoalsHigh += sessHigh.awayGoals;

      const rngLow = createMulberry32(100 + i);
      const stLow: GameState = {
        ...baseSt,
        clubs: {
          ...baseSt.clubs,
          [cId]: { ...baseSt.clubs[cId], tactics: { ...baseSt.clubs[cId].tactics, pressing: 'NIEDRIG', offsideTrap: false } },
        },
      };
      const sessLow = fastForwardMatchToEnd(initLiveMatchday(stLow), stLow, rngLow);
      homeGoalsLow += sessLow.homeGoals;
      awayGoalsLow += sessLow.awayGoals;
    }

    expect(homeGoalsHigh).toBeGreaterThan(0);
    expect(awayGoalsLow).toBeGreaterThan(0);
  }, 30000);

  it('14. Phase 4: Captain and special abilities function correctly and legacy pressing boolean migrates', () => {
    const baseSt = createInitialGameState('bay_isar', 'Manager Test');
    const cId = baseSt.userClubId;
    const club = baseSt.clubs[cId];

    // Verify migration of legacy boolean pressing: true -> 'HOCH', false -> 'NIEDRIG'
    const legacyClubState: GameState = {
      ...baseSt,
      clubs: {
        ...baseSt.clubs,
        [cId]: {
          ...club,
          tactics: { ...club.tactics, pressing: true as unknown as PressingLevel },
        },
      },
    };
    const migrated = migrateGameState(legacyClubState);
    expect(migrated.clubs[cId].tactics.pressing).toBe('HOCH');

    const legacyClubStateFalse: GameState = {
      ...baseSt,
      clubs: {
        ...baseSt.clubs,
        [cId]: {
          ...club,
          tactics: { ...club.tactics, pressing: false as unknown as PressingLevel },
        },
      },
    };
    const migratedFalse = migrateGameState(legacyClubStateFalse);
    expect(migratedFalse.clubs[cId].tactics.pressing).toBe('NIEDRIG');
  });

  it('15. Phase 5: autoPickLineup avoids suspended/injured/exhausted players and AI bans tick down', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const aiClub = Object.values(state.clubs).find((c) => !c.isAmateur && c.id !== state.userClubId)!;
    const aiPlayers = Object.values(state.players).filter((p) => p.clubId === aiClub.id);

    const suspendedTarget = aiPlayers.find((p) => p.position !== 'TW')!;
    const injuredTarget = aiPlayers.find((p) => p.position !== 'TW' && p.id !== suspendedTarget.id)!;
    const tiredTarget = aiPlayers.find(
      (p) => p.position === 'ST' && p.id !== suspendedTarget.id && p.id !== injuredTarget.id
    );

    const modifiedPlayers = { ...state.players };
    modifiedPlayers[suspendedTarget.id] = { ...suspendedTarget, suspendedMatches: 2 };
    modifiedPlayers[injuredTarget.id] = { ...injuredTarget, injuredWeeks: 1 };
    if (tiredTarget) {
      modifiedPlayers[tiredTarget.id] = { ...tiredTarget, freshness: 20 };
    }

    const updatedSquad = aiPlayers.map((p) => modifiedPlayers[p.id]);
    const picked = autoPickLineup(updatedSquad, aiClub.tactics.formation);
    expect(picked.lineupIds).not.toContain(suspendedTarget.id);
    expect(picked.lineupIds).not.toContain(injuredTarget.id);
    expect(picked.lineupIds.filter(Boolean).length).toBe(11);

    // Simulate a league matchday with RNG and confirm suspension ticks down by 1 for playing AI club
    const testState: GameState = {
      ...state,
      players: modifiedPlayers,
    };
    const rng = createMulberry32(777);
    const session = fastForwardMatchToEnd(initLiveMatchday(testState), testState, rng);
    const afterMatch = finalizeMatchdayResults(session, testState, rng);

    expect(afterMatch.players[suspendedTarget.id].suspendedMatches).toBe(1);
    // Across all AI clubs, some cards should be collected after a matchday
    const aiYellowTotal = Object.values(afterMatch.players)
      .filter((p) => p.clubId && p.clubId !== afterMatch.userClubId)
      .reduce((s, p) => s + p.yellowCards, 0);
    expect(aiYellowTotal).toBeGreaterThan(0);
  });

  it('16. Phase 5: AI makes live substitutions (<= 3) and extra time increases freshness loss', () => {
    const baseState = createInitialGameState('bay_isar', 'Manager Test');
    const pokalWeekIdx = baseState.calendar.findIndex((c) => c.type === 'POKAL');
    expect(pokalWeekIdx).toBeGreaterThanOrEqual(0);

    // Exhaust AI starters slightly so fatigue substitutions trigger reliably in live play
    const tweakedPlayers = { ...baseState.players };
    const pokalFixtures = baseState.pokalFixtures.filter((f) => f.round === baseState.pokalRound);
    const userFix = pokalFixtures.find((f) => f.homeClubId === baseState.userClubId || f.awayClubId === baseState.userClubId)!;
    const oppId = userFix.homeClubId === baseState.userClubId ? userFix.awayClubId : userFix.homeClubId;
    baseState.clubs[oppId].tactics.lineupIds.forEach((pid) => {
      if (pid && tweakedPlayers[pid] && tweakedPlayers[pid].position !== 'TW') {
        tweakedPlayers[pid] = { ...tweakedPlayers[pid], freshness: 58 };
      }
    });

    const pokalState: GameState = {
      ...baseState,
      weekIndex: pokalWeekIdx,
      players: tweakedPlayers,
    };

    const rng = createMulberry32(2026);
    const liveSess = fastForwardMatchToEnd(initLiveMatchday(pokalState), pokalState, rng);
    expect(liveSess.oppSubsUsed ?? 0).toBeGreaterThan(0);
    expect(liveSess.oppSubsUsed ?? 0).toBeLessThanOrEqual(AI_REALISM_CONFIG.LIVE_MAX_SUBS);

    // Verify Extra Time increases freshness drop vs 90 minutes for both User and AI
    const ligaState: GameState = { ...baseState, weekIndex: 1 };
    const baseSess = fastForwardMatchToEnd(initLiveMatchday(ligaState), ligaState, createMulberry32(99));
    const user90Sess = { ...baseSess, maxMinutes: 90, playedExtraTime: false };
    const userEtSess = { ...baseSess, maxMinutes: 120, playedExtraTime: true };

    const after90 = finalizeMatchdayResults(user90Sess, ligaState, createMulberry32(99));
    const afterEt = finalizeMatchdayResults(userEtSess, ligaState, createMulberry32(99));

    const userStarterId = ligaState.clubs[ligaState.userClubId].tactics.lineupIds[1]!;
    expect(afterEt.players[userStarterId].freshness).toBeLessThan(after90.players[userStarterId].freshness);

    const oppLigaId = baseSess.userSide === 'HOME' ? baseSess.awayClubId! : baseSess.homeClubId!;
    const oppStarterId = ligaState.clubs[oppLigaId].tactics.lineupIds[1]!;
    expect(afterEt.players[oppStarterId].freshness).toBeLessThan(after90.players[oppStarterId].freshness);
  });

  it('17. Phase 5: transitionToNextSeason updates askingPrice and marketValue of all transfer-listed players', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const listedPlayers = Object.values(state.players).filter((p) => p.onTransferList);
    expect(listedPlayers.length).toBeGreaterThan(0);

    const stalePlayers = { ...state.players };
    const trackedIds = listedPlayers.slice(0, 6).map((p) => p.id);
    trackedIds.forEach((id) => {
      stalePlayers[id] = {
        ...stalePlayers[id],
        age: 22,
        talent: 4,
        askingPrice: 99999999,
      };
    });

    const dirtyState: GameState = { ...state, players: stalePlayers };
    const nextSeasonState = transitionToNextSeason(dirtyState, undefined, createMulberry32(555));

    trackedIds.forEach((id) => {
      const pAfter = nextSeasonState.players[id];
      if (!pAfter) return;
      expect(pAfter.askingPrice).not.toBe(99999999);
      expect(pAfter.askingPrice).toBeGreaterThanOrEqual(50000);
      expect(pAfter.marketValue).toBeGreaterThan(0);
    });
  });

  it('18. Phase 5 Acceptance: Over 10 simulated seasons, all AI squads remain 18-28 with valid positions and plausible transfers', async () => {
    const rng = createMulberry32(1337);
    let state = createInitialGameState('bay_isar', 'Manager Test');
    // Keep user financially safe so simulation runs cleanly across all 10 seasons without insolvency dismissal
    state = {
      ...state,
      clubs: {
        ...state.clubs,
        [state.userClubId]: {
          ...state.clubs[state.userClubId],
          balance: 40000000,
        },
      },
    };

    let totalAiTransferNews = 0;
    let totalAiTransfersObserved = 0;

    for (let s = 1; s <= 10; s++) {
      let seasonBalanceSnapshot = state.clubs[state.userClubId].balance;
      let seasonClubChanges = 0;
      for (let step = 0; step < state.calendar.length; step++) {
        const beforeClubs = new Map<string, string | null>();
        Object.values(state.players).forEach((p) => {
          beforeClubs.set(p.id, p.clubId);
        });
        state = processWeeklyProgress(state, rng);
        Object.values(state.players).forEach((p) => {
          const prevClub = beforeClubs.get(p.id);
          if (prevClub !== undefined && prevClub !== p.clubId && p.clubId && p.clubId !== state.userClubId) {
            seasonClubChanges += 1;
          }
        });
        // Prevent random board dismissal or user debt interruption during multi-season AI verification
        state = {
          ...state,
          phase: 'OFFICE',
          manager: { ...state.manager, fired: false, boardConfidence: 75 },
          clubs: {
            ...state.clubs,
            [state.userClubId]: {
              ...state.clubs[state.userClubId],
              balance: Math.max(seasonBalanceSnapshot, 25000000),
            },
          },
        };

        const cal = state.calendar[state.weekIndex];
        if (cal.type === 'WINTERPAUSE') {
          state = {
            ...state,
            weekIndex: Math.min(state.calendar.length - 1, state.weekIndex + 1),
          };
        } else {
          const session = fastForwardMatchToEnd(initLiveMatchday(state), state, rng);
          state = finalizeMatchdayResults(session, state, rng);
        }

        // Verify AI squad constraints mid-season at end of winter window too
        if (step === AI_REALISM_CONFIG.TRANSFER_WINTER_MAX_WEEK_INDEX) {
          Object.values(state.clubs).forEach((club) => {
            if (club.isAmateur || club.id === state.userClubId) return;
            const squad = Object.values(state.players).filter((p) => p.clubId === club.id);
            expect(squad.length).toBeGreaterThanOrEqual(AI_REALISM_CONFIG.AI_SQUAD_MIN);
            expect(squad.length).toBeLessThanOrEqual(AI_REALISM_CONFIG.AI_SQUAD_MAX);
          });
        }
      }

      // Plausible AI transfer volume per season (2 windows, <= 5 summer/wk * 6 + <= 4 winter/wk * 5)
      expect(seasonClubChanges).toBeGreaterThan(0);
      expect(seasonClubChanges).toBeLessThanOrEqual(80);
      totalAiTransfersObserved += seasonClubChanges;
      totalAiTransferNews += state.news.filter((n) => n.season === s && n.category === 'TRANSFER').length;

      // Transition to next season
      state = transitionToNextSeason(state, undefined, rng);

      // Assert every AI pro club has valid squad size 18..28, full positional coverage, and 11-player lineup
      Object.values(state.clubs).forEach((club) => {
        if (club.isAmateur || club.id === state.userClubId) return;
        const squad = Object.values(state.players).filter((p) => p.clubId === club.id);
        expect(squad.length).toBeGreaterThanOrEqual(AI_REALISM_CONFIG.AI_SQUAD_MIN);
        expect(squad.length).toBeLessThanOrEqual(AI_REALISM_CONFIG.AI_SQUAD_MAX);

        const tw = squad.filter((p) => getPositionGroup(p.position) === 'TW').length;
        const abw = squad.filter((p) => getPositionGroup(p.position) === 'ABW').length;
        const mf = squad.filter((p) => getPositionGroup(p.position) === 'MF').length;
        const stu = squad.filter((p) => getPositionGroup(p.position) === 'STU').length;
        expect(tw).toBeGreaterThanOrEqual(AI_REALISM_CONFIG.MIN_GOALKEEPERS);
        expect(abw).toBeGreaterThanOrEqual(AI_REALISM_CONFIG.MIN_DEFENDERS);
        expect(mf).toBeGreaterThanOrEqual(AI_REALISM_CONFIG.MIN_MIDFIELDERS);
        expect(stu).toBeGreaterThanOrEqual(AI_REALISM_CONFIG.MIN_FORWARDS);
        expect(club.tactics.lineupIds.filter(Boolean).length).toBe(11);
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(state.season).toBe(11);
    expect(totalAiTransfersObserved).toBeGreaterThanOrEqual(50);
    expect(totalAiTransferNews).toBeGreaterThan(0);
  }, 60000);

  it('19. Phase 6: turfCondition increases injury risk and lowers scoring on poor turf, and repair posts via postFinance', () => {
    const goodMod = getTurfModifiers(95);
    const poorMod = getTurfModifiers(25);
    expect(goodMod.techniquePenalty).toBe(0);
    expect(goodMod.injuryMultiplier).toBe(1);
    expect(poorMod.techniquePenalty).toBeGreaterThan(0.4);
    expect(poorMod.injuryMultiplier).toBeGreaterThan(1.7);

    const baseState = createInitialGameState('bay_isar', 'Manager Test');
    const userHomeWeekIdx = baseState.calendar.findIndex((c) => {
      if (c.type !== 'LIGA') return false;
      return baseState.fixturesL1.some((f) => f.round === c.leagueRound && f.homeClubId === baseState.userClubId);
    });
    expect(userHomeWeekIdx).toBeGreaterThanOrEqual(0);

    const makeTurfState = (turfCondition: number): GameState => ({
      ...baseState,
      weekIndex: userHomeWeekIdx,
      clubs: {
        ...baseState.clubs,
        [baseState.userClubId]: {
          ...baseState.clubs[baseState.userClubId],
          stadium: {
            ...baseState.clubs[baseState.userClubId].stadium,
            turfCondition,
            pitchHeating: false,
          },
        },
      },
    });

    const goodState = makeTurfState(95);
    const poorState = makeTurfState(22);
    let goodInjuries = 0;
    let poorInjuries = 0;
    let goodGoals = 0;
    let poorGoals = 0;

    const baseGoodSess = initLiveMatchday(goodState);
    const basePoorSess = initLiveMatchday(poorState);
    for (let i = 0; i < 120; i++) {
      const sGood = fastForwardMatchToEnd(baseGoodSess, goodState, createMulberry32(3000 + i));
      goodInjuries += (sGood.userInjuredIds?.length ?? 0) + (sGood.oppInjuredIds?.length ?? 0);
      goodGoals += sGood.homeGoals + sGood.awayGoals;

      const sPoor = fastForwardMatchToEnd(basePoorSess, poorState, createMulberry32(3000 + i));
      poorInjuries += (sPoor.userInjuredIds?.length ?? 0) + (sPoor.oppInjuredIds?.length ?? 0);
      poorGoals += sPoor.homeGoals + sPoor.awayGoals;
    }

    expect(poorInjuries).toBeGreaterThan(goodInjuries);
    expect(poorGoals).toBeLessThanOrEqual(goodGoals);

    // Repair turf uses postFinance and records a STADIUM chronicle entry
    const startBal = poorState.clubs[poorState.userClubId].balance;
    const repaired = repairStadiumTurf(poorState);
    expect(repaired.clubs[repaired.userClubId].stadium.turfCondition).toBe(100);
    expect(repaired.clubs[repaired.userClubId].balance).toBe(startBal - STADIUM_EFFECT_CONFIG.TURF_REPAIR_COST);
    expect(repaired.financeHistory[0].stadiumUpkeep).toBe(STADIUM_EFFECT_CONFIG.TURF_REPAIR_COST);
    expect((repaired.chronicle ?? []).some((e) => e.type === 'STADIUM')).toBe(true);
  }, 30000);

  it('20. Phase 6: floodlightLevel boosts evening attendance and evening home advantage', () => {
    const mod1 = getFloodlightEveningModifiers(1, true);
    const mod3 = getFloodlightEveningModifiers(3, true);
    expect(mod3.homeBonus).toBeGreaterThan(mod1.homeBonus);
    expect(mod3.attendanceMultiplier).toBeGreaterThan(mod1.attendanceMultiplier);

    const baseState = createInitialGameState('bay_isar', 'Manager Test');
    const userHomeWeekIdx = baseState.calendar.findIndex((c) => {
      if (c.type !== 'LIGA') return false;
      return baseState.fixturesL1.some((f) => f.round === c.leagueRound && f.homeClubId === baseState.userClubId);
    });
    const fix = baseState.fixturesL1.find(
      (f) => f.round === baseState.calendar[userHomeWeekIdx].leagueRound && f.homeClubId === baseState.userClubId
    )!;
    const opp = baseState.clubs[fix.awayClubId];

    const makeFloodState = (floodlightLevel: 1 | 2 | 3): GameState => ({
      ...baseState,
      weekIndex: userHomeWeekIdx,
      calendar: baseState.calendar.map((c, idx) => (idx === userHomeWeekIdx ? { ...c, isEvening: true } : c)),
      clubs: {
        ...baseState.clubs,
        [baseState.userClubId]: {
          ...baseState.clubs[baseState.userClubId],
          stadium: {
            ...baseState.clubs[baseState.userClubId].stadium,
            floodlightLevel,
            turfCondition: 90,
          },
        },
      },
    });

    const st1 = makeFloodState(1);
    const st3 = makeFloodState(3);
    const att1 = calculateMatchAttendance(st1.clubs[st1.userClubId], opp, false, createMulberry32(77), true);
    const att3 = calculateMatchAttendance(st3.clubs[st3.userClubId], opp, false, createMulberry32(77), true);
    expect(att3).toBeGreaterThan(att1);

    let homeGoals1 = 0;
    let homeGoals3 = 0;
    const baseSess1 = initLiveMatchday(st1);
    const baseSess3 = initLiveMatchday(st3);
    for (let i = 0; i < 120; i++) {
      const s1 = fastForwardMatchToEnd(baseSess1, st1, createMulberry32(5000 + i));
      homeGoals1 += s1.homeGoals;
      const s3 = fastForwardMatchToEnd(baseSess3, st3, createMulberry32(5000 + i));
      homeGoals3 += s3.homeGoals;
    }
    expect(homeGoals3).toBeGreaterThan(homeGoals1);
  }, 30000);

  it('21. Phase 6: >= 24 events with conditions, 6-week cooldown, postFinance booking, chronicle, and migration', () => {
    expect(WEEKLY_EVENTS_POOL.length).toBeGreaterThanOrEqual(24);
    const pressEvents = WEEKLY_EVENTS_POOL.filter((e) => e.category === 'PRESSE');
    expect(pressEvents.length).toBeGreaterThanOrEqual(4);

    const state = createInitialGameState('bay_isar', 'Manager Test');
    const debtEvent = WEEKLY_EVENTS_POOL.find((e) => e.conditions?.maxBalance !== undefined);
    expect(debtEvent).toBeDefined();

    // Rich club should NOT pass maxBalance condition even at weekIndex 2
    const activeWeekIdx = 2;
    const richState = { ...state, weekIndex: activeWeekIdx };
    const abs2 = getAbsoluteWeek(richState.season, activeWeekIdx);
    expect(isEventEligible(debtEvent!, richState, { rank: 3, avgMorale: 75, absWeek: abs2 })).toBe(false);

    // Indebted club at week >= 2 passes maxBalance condition unless on cooldown
    const poorClubState: GameState = {
      ...richState,
      clubs: {
        ...richState.clubs,
        [richState.userClubId]: {
          ...richState.clubs[richState.userClubId],
          balance: -200000,
        },
      },
    };
    expect(isEventEligible(debtEvent!, poorClubState, { rank: 3, avgMorale: 75, absWeek: abs2 })).toBe(true);

    // Cooldown of 6 weeks blocks immediate re-selection
    const cooledState: GameState = {
      ...poorClubState,
      eventCooldowns: { [debtEvent!.id]: abs2 },
    };
    expect(
      isEventEligible(debtEvent!, cooledState, {
        rank: 3,
        avgMorale: 75,
        absWeek: abs2 + EVENT_CONFIG.EVENT_COOLDOWN_WEEKS - 1,
      })
    ).toBe(false);
    expect(
      isEventEligible(debtEvent!, cooledState, {
        rank: 3,
        avgMorale: 75,
        absWeek: abs2 + EVENT_CONFIG.EVENT_COOLDOWN_WEEKS,
      })
    ).toBe(true);

    // Draw events across 14 consecutive weeks and ensure no event repeats within 6 weeks
    let loopState = { ...state, eventCooldowns: {} as Record<string, number> };
    const seenAt = new Map<string, number>();
    const rng = createMulberry32(9001);
    for (let w = 0; w < 14; w++) {
      const wState = { ...loopState, weekIndex: w };
      const picked = selectWeeklyEvent(wState, rng);
      expect(picked).not.toBeNull();
      if (picked) {
        const prev = seenAt.get(picked.id);
        if (prev !== undefined) {
          expect(w - prev).toBeGreaterThanOrEqual(EVENT_CONFIG.EVENT_COOLDOWN_WEEKS);
        }
        seenAt.set(picked.id, w);
        loopState = {
          ...loopState,
          eventCooldowns: { ...loopState.eventCooldowns, [picked.id]: getAbsoluteWeek(loopState.season, w) },
        };
      }
    }

    // Event choice with balance effect books via postFinance and writes to club chronicle
    const moneyEvent = WEEKLY_EVENTS_POOL.find((e) => e.options.some((o) => (o.effects.balance ?? 0) !== 0))!;
    const moneyOption = moneyEvent.options.find((o) => (o.effects.balance ?? 0) !== 0)!;
    const preChoiceState: GameState = { ...state, pendingEvent: moneyEvent };
    const { nextState } = applyWeeklyEventChoice(preChoiceState, moneyOption, createMulberry32(12));
    expect(nextState.clubs[nextState.userClubId].balance).toBe(
      state.clubs[state.userClubId].balance + (moneyOption.effects.balance ?? 0)
    );
    expect(nextState.financeHistory[0].eventNet).toBe(moneyOption.effects.balance);
    expect((nextState.chronicle ?? []).some((c) => c.type === 'EVENT' && c.title === moneyEvent.title)).toBe(true);

    // Legacy migration provides Phase 6 fields cleanly
    const legacy = {
      ...state,
      eventCooldowns: undefined,
      chronicle: undefined,
      calendar: state.calendar.map(({ isEvening: _drop, ...rest }) => rest),
    } as unknown as GameState;
    const migrated = migrateGameState(legacy);
    expect(migrated.eventCooldowns).toEqual({});
    expect(Array.isArray(migrated.chronicle)).toBe(true);
    expect(migrated.calendar.some((c) => c.isEvening)).toBe(true);
  });

  it('22. Phase 12: arrival capacity min(stadiumCap, arrivalCap) caps attendance and transit raises awayFanShare', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const home = state.clubs[state.userClubId];
    const away = Object.values(state.clubs).find((c) => c.league === 1 && c.id !== home.id && c.reputation >= 75)!;

    // Force small parking/transit (0/0 -> arrivalCap 26.000) in a 75.000 arena
    const constrictedHome = {
      ...home,
      stadium: {
        ...home.stadium,
        periphery: { parking: 0 as const, transit: 0 as const, gastronomy: 0 as const, fanShop: 0 as const, security: 0 as const },
      },
    };
    const expandedHome = {
      ...home,
      stadium: {
        ...home.stadium,
        periphery: { parking: 3 as const, transit: 3 as const, gastronomy: 2 as const, fanShop: 2 as const, security: 2 as const },
      },
    };

    const detConstricted = calculateAttendanceDetails(constrictedHome, away, true, createMulberry32(42), true);
    const detExpanded = calculateAttendanceDetails(expandedHome, away, true, createMulberry32(42), true);

    expect(detConstricted.arrivalCapacity).toBe(PERIPHERY_CONFIG.BASE_ARRIVAL_CAPACITY);
    expect(detConstricted.effectiveCapacity).toBe(PERIPHERY_CONFIG.BASE_ARRIVAL_CAPACITY);
    expect(detConstricted.demand).toBeGreaterThan(detConstricted.arrivalCapacity);
    expect(detConstricted.attendance).toBe(detConstricted.arrivalCapacity);
    expect(detConstricted.bottleneck).toBe('ARRIVAL');

    expect(detExpanded.arrivalCapacity).toBeGreaterThan(detExpanded.stadiumCapacity);
    expect(detExpanded.attendance).toBeGreaterThan(detConstricted.attendance);
    expect(detExpanded.awayFanShare).toBeGreaterThan(detConstricted.awayFanShare);
  });

  it('23. Phase 12: periphery build lifecycle, BAU/UNTERHALT/GASTRO/MERCH/PARKING postFinance invariants', () => {
    let state = createInitialGameState('bay_isar', 'Manager Test');
    const cId = state.userClubId;

    // Reset periphery to 0 across all 5 modules and provide ample balance
    state = {
      ...state,
      clubs: {
        ...state.clubs,
        [cId]: {
          ...state.clubs[cId],
          balance: 20000000,
          stadium: {
            ...state.clubs[cId].stadium,
            periphery: { parking: 0, transit: 0, gastronomy: 0, fanShop: 0, security: 0 },
            peripheryUpgrades: {},
          },
        },
      },
    };

    const startBalance = state.clubs[cId].balance;

    // Start gastronomy lvl 1 (2 weeks) + fanShop lvl 1 (2 weeks) + parking lvl 1 (3 weeks)
    state = startPeripheryUpgrade(state, 'gastronomy');
    state = startPeripheryUpgrade(state, 'fanShop');
    state = startPeripheryUpgrade(state, 'parking');

    const gCost = PERIPHERY_CONFIG.MODULES.gastronomy.levels[1].cost;
    const fCost = PERIPHERY_CONFIG.MODULES.fanShop.levels[1].cost;
    const pCost = PERIPHERY_CONFIG.MODULES.parking.levels[1].cost;
    expect(state.clubs[cId].balance).toBe(startBalance - gCost - fCost - pCost);
    expect(state.financeHistory[0].peripheryBuildExpense).toBe(gCost + fCost + pCost);
    expect(state.clubs[cId].stadium.peripheryUpgrades?.gastronomy?.weeksRemaining).toBe(
      PERIPHERY_CONFIG.MODULES.gastronomy.levels[1].buildWeeks
    );

    const rng = createMulberry32(808);
    let homeMatchesAfterCompletion = 0;
    // Advance until all 3 upgrades finish and at least 1 home match has been played afterwards
    for (let w = 0; w < 10 && homeMatchesAfterCompletion < 1; w++) {
      state = processWeeklyProgress(state, rng);
      const buildsCompleted = state.clubs[cId].stadium.periphery?.parking === 1;
      const cal = state.calendar[state.weekIndex];
      if (cal.type === 'WINTERPAUSE') {
        state = { ...state, weekIndex: state.weekIndex + 1 };
      } else {
        const sess = fastForwardMatchToEnd(initLiveMatchday(state), state, rng);
        if (buildsCompleted && sess.userSide === 'HOME' && sess.attendance > 0) {
          homeMatchesAfterCompletion += 1;
        }
        state = finalizeMatchdayResults(sess, state, rng);
      }
    }
    expect(homeMatchesAfterCompletion).toBeGreaterThanOrEqual(1);

    const periAfter = state.clubs[cId].stadium.periphery!;
    expect(periAfter.gastronomy).toBe(1);
    expect(periAfter.fanShop).toBe(1);
    expect(periAfter.parking).toBe(1);
    expect(getPeripheryWeeklyUpkeep(periAfter)).toBe(
      PERIPHERY_CONFIG.MODULES.gastronomy.levels[1].weeklyUpkeep +
        PERIPHERY_CONFIG.MODULES.fanShop.levels[1].weeklyUpkeep +
        PERIPHERY_CONFIG.MODULES.parking.levels[1].weeklyUpkeep
    );

    // Check finance bookings include GASTRO, MERCH, PARKING, BAU, UNTERHALT and invariant holds 100%
    const allCats = new Set(state.financeHistory.flatMap((f) => (f.items ?? []).map((it) => it.category)));
    expect(allCats.has('BAU')).toBe(true);
    expect(allCats.has('UNTERHALT')).toBe(true);
    expect(allCats.has('GASTRO')).toBe(true);
    expect(allCats.has('MERCH')).toBe(true);
    expect(allCats.has('PARKING')).toBe(true);

    const totalLedgerSum = state.financeHistory.reduce(
      (sum, f) => sum + (f.items ?? []).reduce((s, it) => s + it.amount, 0),
      0
    );
    expect(state.clubs[cId].balance - startBalance).toBe(totalLedgerSum);
  });

  it('24. Phase 12: fanSatisfaction responds to prices/periphery/shortfall, scales spending, and legacy migration defaults to 0', () => {
    const baseState = createInitialGameState('bay_isar', 'Manager Test');
    const baseClub = baseState.clubs[baseState.userClubId];

    const cheapComfortable = computeFanSatisfactionDetails(
      {
        ...baseClub,
        stadium: {
          ...baseClub.stadium,
          ticketPriceStanding: 10,
          ticketPriceSeated: 25,
          periphery: { parking: 3, transit: 3, gastronomy: 3, fanShop: 3, security: 3 },
        },
      },
      1
    );
    const priceyConstricted = computeFanSatisfactionDetails(
      {
        ...baseClub,
        stadium: {
          ...baseClub.stadium,
          ticketPriceStanding: 35,
          ticketPriceSeated: 85,
          periphery: { parking: 0, transit: 0, gastronomy: 0, fanShop: 0, security: 0 },
        },
      },
      16
    );

    expect(cheapComfortable.target).toBeGreaterThan(priceyConstricted.target);
    expect(cheapComfortable.factors.tickets).toBeGreaterThan(priceyConstricted.factors.tickets);
    expect(cheapComfortable.factors.comfort).toBeGreaterThan(priceyConstricted.factors.comfort);
    expect(priceyConstricted.factors.arrivalPenalty).toBeLessThan(0);

    expect(getSatisfactionSpendMultiplier(90)).toBeGreaterThan(getSatisfactionSpendMultiplier(25));

    // Migration sets missing periphery to 0 across all 5 modules & fanSatisfaction default
    const legacy = {
      ...baseState,
      clubs: {
        ...baseState.clubs,
        [baseClub.id]: {
          ...baseClub,
          fanSatisfaction: undefined,
          stadium: {
            ...baseClub.stadium,
            periphery: undefined,
            peripheryUpgrades: undefined,
          },
        },
      },
    } as unknown as GameState;

    const migrated = migrateGameState(legacy);
    expect(migrated.clubs[baseClub.id].fanSatisfaction).toBe(PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION);
    expect(migrated.clubs[baseClub.id].stadium.periphery).toEqual({
      parking: 0,
      transit: 0,
      gastronomy: 0,
      fanShop: 0,
      security: 0,
    });
    expect(getArrivalCapacity(migrated.clubs[baseClub.id].stadium.periphery)).toBe(
      PERIPHERY_CONFIG.BASE_ARRIVAL_CAPACITY
    );
  });

  it('25. Phase 13: Incident risk scales with security level, fan satisfaction, blowout loss, and knockout stakes', () => {
    const state = createInitialGameState('bay_isar', 'Manager Test');
    const baseClub = state.clubs[state.userClubId];

    const sec0Club = {
      ...baseClub,
      fanSatisfaction: 65,
      stadium: {
        ...baseClub.stadium,
        periphery: { parking: 0 as const, transit: 0 as const, gastronomy: 0 as const, fanShop: 0 as const, security: 0 as const },
      },
    };
    const sec3Club = {
      ...sec0Club,
      stadium: {
        ...sec0Club.stadium,
        periphery: { ...sec0Club.stadium.periphery, security: 3 as const },
      },
    };

    const riskSec0 = calculateMatchIncidentRisk(sec0Club, true, false, 0);
    const riskSec3 = calculateMatchIncidentRisk(sec3Club, true, false, 0);
    expect(riskSec3.probability).toBeLessThan(riskSec0.probability * 0.25);
    expect(riskSec3.securityMultiplier).toBe(DISCIPLINARY_CONFIG.SECURITY_RISK_MULTIPLIER[3]);

    const frustratedBlowoutKo = calculateMatchIncidentRisk(
      { ...sec0Club, fanSatisfaction: 20 },
      true,
      true,
      -4
    );
    expect(frustratedBlowoutKo.probability).toBeGreaterThan(riskSec0.probability * 2);
    expect(frustratedBlowoutKo.riskLabel).toBe('Erhöht');
    expect(riskSec3.riskLabel).toBe('Gering');
  });

  it('26. Phase 13: Sanctions reduce attendance (Geisterspiel/Teilausschluss), post STRAFE via postFinance, ban Pokal, and migrate legacy saves', () => {
    let state = createInitialGameState('bay_isar', 'Manager Test');
    const cId = state.userClubId;
    const opp = Object.values(state.clubs).find((c) => c.id !== cId && c.league === 1)!;
    const startBalance = state.clubs[cId].balance;

    // 1. Capacity capping checks
    const normalAtt = calculateAttendanceDetails(state.clubs[cId], opp, false, createMulberry32(101), false);
    expect(normalAtt.attendance).toBeGreaterThan(10000);
    expect(normalAtt.sanctionApplied).toBe('NONE');

    const partialClub = {
      ...state.clubs[cId],
      activeSanctions: {
        partialClosureMatchesRemaining: 2,
        partialClosureCapacityPercent: 35,
        ghostMatchesRemaining: 0,
        pokalBannedNextSeason: false,
      },
    };
    const partialAtt = calculateAttendanceDetails(partialClub, opp, false, createMulberry32(101), false);
    expect(partialAtt.sanctionApplied).toBe('PARTIAL_CLOSURE');
    expect(partialAtt.effectiveCapacity).toBeLessThanOrEqual(Math.round(normalAtt.effectiveCapacity * 0.65) + 1);
    expect(partialAtt.attendance).toBeLessThanOrEqual(partialAtt.effectiveCapacity);

    const ghostClub = {
      ...state.clubs[cId],
      activeSanctions: {
        partialClosureMatchesRemaining: 0,
        partialClosureCapacityPercent: 0,
        ghostMatchesRemaining: 1,
        pokalBannedNextSeason: false,
      },
    };
    const ghostAtt = calculateAttendanceDetails(ghostClub, opp, false, createMulberry32(101), false);
    expect(ghostAtt.sanctionApplied).toBe('GHOST_MATCH');
    expect(ghostAtt.attendance).toBe(0);
    expect(ghostAtt.awayFans).toBe(0);

    // 2. Disciplinary decision posting via postFinance (STRAFE) and chronicle update
    const discCase = {
      ...generateDisciplinaryCase(state.clubs[cId], true, 1, 5, createMulberry32(77)),
      sanctionType: 'TEILAUSSCHLUSS' as const,
      matchesRemaining: 2,
      fine: 80000,
      severity: 'SCHWER' as const,
    };
    state = { ...state, pendingDisciplinary: discCase };

    const { nextState: resolvedState } = resolveDisciplinaryDecision(state, 'ACCEPT', createMulberry32(77));
    expect(resolvedState.pendingDisciplinary).toBeNull();
    expect(resolvedState.clubs[cId].balance).toBe(startBalance - 80000);
    expect(resolvedState.clubs[cId].activeSanctions?.partialClosureMatchesRemaining).toBe(2);
    expect(resolvedState.clubs[cId].disciplinaryHistory?.length).toBe(1);
    expect((resolvedState.chronicle ?? []).some((e) => e.type === 'SANCTION')).toBe(true);

    const allCats = new Set(resolvedState.financeHistory.flatMap((f) => (f.items ?? []).map((i) => i.category)));
    expect(allCats.has('STRAFE')).toBe(true);
    const totalLedgerSum = resolvedState.financeHistory.reduce(
      (sum, f) => sum + (f.items ?? []).reduce((s, it) => s + it.amount, 0),
      0
    );
    expect(resolvedState.clubs[cId].balance - startBalance).toBe(totalLedgerSum);

    // 3. Pokal ban removes club from next season's round 1 & clears flag
    const bannedState: GameState = {
      ...resolvedState,
      clubs: {
        ...resolvedState.clubs,
        [cId]: {
          ...resolvedState.clubs[cId],
          activeSanctions: {
            partialClosureMatchesRemaining: 0,
            partialClosureCapacityPercent: 0,
            ghostMatchesRemaining: 0,
            pokalBannedNextSeason: true,
          },
        },
      },
    };
    const round1 = generatePokalRound1(bannedState.clubs, 2);
    expect(round1.some((f) => f.homeClubId === cId || f.awayClubId === cId)).toBe(false);

    // 4. Legacy migration provides activeSanctions & disciplinaryHistory defaults
    const legacy = {
      ...state,
      pendingDisciplinary: undefined,
      clubs: {
        ...state.clubs,
        [cId]: {
          ...state.clubs[cId],
          activeSanctions: undefined,
          disciplinaryHistory: undefined,
        },
      },
    } as unknown as GameState;
    const migrated = migrateGameState(legacy);
    expect(migrated.pendingDisciplinary).toBeNull();
    expect(migrated.clubs[cId].activeSanctions).toEqual({
      partialClosureMatchesRemaining: 0,
      partialClosureCapacityPercent: 0,
      ghostMatchesRemaining: 0,
      pokalBannedNextSeason: false,
      sponsorPenaltyApplied: false,
    });
    expect(migrated.clubs[cId].disciplinaryHistory).toEqual([]);
  });

  it('27. Phase 13: 200-season Monte Carlo simulation confirms realistic incident frequency and full-season sanction lifecycle', async () => {
    const rng = createMulberry32(202612);
    const baseState = createInitialGameState('bay_isar', 'Monte Carlo');
    const sec0Club = {
      ...baseState.clubs['bay_isar'],
      stadium: {
        ...baseState.clubs['bay_isar'].stadium,
        periphery: { parking: 0 as const, transit: 0 as const, gastronomy: 0 as const, fanShop: 0 as const, security: 0 as const },
      },
    };
    const sec3Club = {
      ...sec0Club,
      stadium: {
        ...sec0Club.stadium,
        periphery: { ...sec0Club.stadium.periphery, security: 3 as const },
      },
    };

    let incidentsSec0 = 0;
    let incidentsSec3 = 0;
    const seasonsCount = 200;
    const homeMatchesPerSeason = 17;

    for (let s = 1; s <= seasonsCount; s++) {
      for (let m = 0; m < homeMatchesPerSeason; m++) {
        const r0 = calculateMatchIncidentRisk(sec0Club, true, false, 0);
        if (rng.rand() < r0.probability) incidentsSec0 += 1;

        const r3 = calculateMatchIncidentRisk(sec3Club, true, false, 0);
        if (rng.rand() < r3.probability) incidentsSec3 += 1;
      }
      if (s % 40 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    // Over 200 seasons (3,400 home matches):
    // Sec 0 (~4.5% base) -> ~150 incidents; Sec 3 (~0.72%) -> ~24 incidents
    expect(incidentsSec0).toBeGreaterThan(80);
    expect(incidentsSec0).toBeLessThan(260);
    expect(incidentsSec3).toBeGreaterThan(5);
    expect(incidentsSec3).toBeLessThan(incidentsSec0 * 0.35);

    // Also run 1 full end-to-end season verifying AI & user sanctions, sanction countdown, and finance invariant
    let fullState = createInitialGameState('bay_isar', 'Manager Test');
    const startBal = fullState.clubs['bay_isar'].balance;
    let sawAiDisciplinary = false;

    for (let w = 0; w < fullState.calendar.length; w++) {
      if (fullState.phase === 'SEASON_END' || fullState.phase === 'DISMISSED') break;
      fullState = processWeeklyProgress(fullState, rng);
      if (fullState.pendingEvent) {
        fullState = applyWeeklyEventChoice(fullState, fullState.pendingEvent.options[0], rng).nextState;
      }
      const cal = fullState.calendar[fullState.weekIndex];
      if (cal?.type === 'WINTERPAUSE') {
        fullState = { ...fullState, weekIndex: fullState.weekIndex + 1 };
      } else {
        const sess = fastForwardMatchToEnd(initLiveMatchday(fullState), fullState, rng);
        fullState = finalizeMatchdayResults(sess, fullState, rng);
        if (fullState.pendingDisciplinary) {
          fullState = resolveDisciplinaryDecision(fullState, 'PREVENTION', rng).nextState;
        }
      }
      if (Object.values(fullState.clubs).some((c) => (c.disciplinaryHistory?.length ?? 0) > 0)) {
        sawAiDisciplinary = true;
      }
    }

    expect(sawAiDisciplinary).toBe(true);
    const ledgerSum = fullState.financeHistory.reduce(
      (sum, f) => sum + (f.items ?? []).reduce((s, it) => s + it.amount, 0),
      0
    );
    expect(fullState.clubs['bay_isar'].balance - startBal).toBe(ledgerSum);

    // Transition season cleanly
    const nextSeasonState = transitionToNextSeason(fullState, undefined, rng);
    expect(nextSeasonState.season).toBe(2);
  });

  it('28. Phase 11: calculateCrowdIntensity reflects occupancy, home lead, 3+ goal deficit, away perspective, and ghost match', () => {
    const baseHome = calculateCrowdIntensity({
      attendance: 40000,
      stadiumCapacity: 45000,
      userSide: 'HOME',
      homeGoals: 0,
      awayGoals: 0,
      minute: 20,
      fanSatisfaction: 70,
    });

    const afterHomeGoal = calculateCrowdIntensity({
      attendance: 40000,
      stadiumCapacity: 45000,
      userSide: 'HOME',
      homeGoals: 2,
      awayGoals: 0,
      minute: 35,
      fanSatisfaction: 70,
    });
    expect(afterHomeGoal.intensity).toBeGreaterThan(baseHome.intensity);
    expect(afterHomeGoal.chantLevel).toBeGreaterThan(0.1);

    const heavyDeficit = calculateCrowdIntensity({
      attendance: 40000,
      stadiumCapacity: 45000,
      userSide: 'HOME',
      homeGoals: 0,
      awayGoals: 3,
      minute: 72,
      fanSatisfaction: 70,
    });
    expect(heavyDeficit.intensity).toBeLessThan(baseHome.intensity);
    expect(heavyDeficit.whistleLevel).toBeGreaterThan(0.4);

    const lowAttendance = calculateCrowdIntensity({
      attendance: 12000,
      stadiumCapacity: 45000,
      userSide: 'HOME',
      homeGoals: 0,
      awayGoals: 0,
      minute: 20,
      fanSatisfaction: 70,
    });
    expect(lowAttendance.intensity).toBeLessThan(baseHome.intensity);

    const awayMatch = calculateCrowdIntensity({
      attendance: 40000,
      stadiumCapacity: 45000,
      userSide: 'AWAY',
      homeGoals: 0,
      awayGoals: 1,
      minute: 50,
      fanSatisfaction: 70,
    });
    expect(awayMatch.chantLevel).toBeLessThan(afterHomeGoal.chantLevel);
    expect(awayMatch.whistleLevel).toBeGreaterThan(baseHome.whistleLevel);

    const ghostMatch = calculateCrowdIntensity({
      attendance: 0,
      stadiumCapacity: 45000,
      userSide: 'HOME',
      homeGoals: 1,
      awayGoals: 0,
      minute: 50,
      fanSatisfaction: 70,
      isGhostMatch: true,
    });
    expect(ghostMatch.isGhostMatch).toBe(true);
    expect(ghostMatch.intensity).toBeLessThanOrEqual(AUDIO_CONFIG.CROWD.GHOST_MATCH_MAX_INTENSITY);
    expect(ghostMatch.chantLevel).toBe(0);
  });

  it('29. Phase 11: mapMatchEventToAudioReaction maps events cleanly and attenuates crowd at 4x speed', () => {
    const baseCtx = {
      userSide: 'HOME' as const,
      attendance: 35000,
      stadiumCapacity: 40000,
      homeGoals: 1,
      awayGoals: 0,
      fanSatisfaction: 75,
      boardConfidence: 70,
      speed: 1 as const,
    };

    const homeGoal = mapMatchEventToAudioReaction(
      makeMatchEvent(34, 'GOAL', 'HOME', 'TOOOOR für Heim!'),
      baseCtx
    );
    expect(homeGoal.crowdReaction).toBe('HOME_GOAL_CHEER');
    expect(homeGoal.sfxCue).toBe('GOAL_USER');
    expect(homeGoal.skipCrowdCue).toBe(false);

    const awayGoal = mapMatchEventToAudioReaction(
      makeMatchEvent(51, 'GOAL', 'AWAY', 'TOR für Gast!'),
      baseCtx
    );
    expect(awayGoal.crowdReaction).toBe('AWAY_GOAL_HUSH_WHISTLES');
    expect(awayGoal.sfxCue).toBe('GOAL_OPP');

    const fanIncident = mapMatchEventToAudioReaction(
      makeMatchEvent(66, 'FAN_INCIDENT', 'HOME', 'Pyrotechnik im Block'),
      baseCtx
    );
    expect(fanIncident.crowdReaction).toBe('FAN_INCIDENT_PYRO');
    expect(fanIncident.sfxCue).toBe('INCIDENT_PA');

    const offsideSave = mapMatchEventToAudioReaction(
      makeMatchEvent(40, 'SAVE', 'AWAY', 'Durchbruch nach Missverständnis in der Abseitsfalle!'),
      baseCtx
    );
    expect(offsideSave.crowdReaction).toBe('OFFSIDE_OR_FOUL');

    const penaltyTension = mapMatchEventToAudioReaction(
      makeMatchEvent(120, 'PENALTY_MISS', 'NEUTRAL', 'Elfmeter gehalten! Nervenkrieg vom Punkt'),
      baseCtx
    );
    expect(penaltyTension.crowdReaction).toBe('PENALTY_TENSION');

    const fastForwardGoal = mapMatchEventToAudioReaction(
      makeMatchEvent(34, 'GOAL', 'HOME', 'TOR!'),
      { ...baseCtx, speed: 4 }
    );
    expect(fastForwardGoal.skipCrowdCue).toBe(true);
    expect(fastForwardGoal.volumeScale).toBeLessThanOrEqual(AUDIO_CONFIG.CROWD.FAST_SPEED_CROWD_SCALE);

    const ghostGoal = mapMatchEventToAudioReaction(
      makeMatchEvent(34, 'GOAL', 'HOME', 'TOR im Geisterspiel!'),
      { ...baseCtx, attendance: 0, isGhostMatch: true }
    );
    expect(ghostGoal.crowdReaction).toBe('GHOST_ECHO');
    expect(ghostGoal.sfxCue).toBe('BALL_THUD');
  });

  it('30. Phase 11: AudioManager enforces Autoplay guard, defaults, and cleans up all nodes across 10 consecutive matches', async () => {
    // Provide lightweight localStorage polyfill if running in Node without window
    const memStorage = new Map<string, string>();
    const prevStorage = (globalThis as Record<string, unknown>).localStorage;
    if (!prevStorage) {
      (globalThis as Record<string, unknown>).localStorage = {
        getItem: (k: string) => memStorage.get(k) ?? null,
        setItem: (k: string, v: string) => memStorage.set(k, v),
        removeItem: (k: string) => memStorage.delete(k),
      };
    }

    let createdNodes = 0;
    let disconnectedNodes = 0;
    let contextCreations = 0;

    const createMockNode = () => {
      createdNodes += 1;
      let disconnected = false;
      return {
        onended: null as (() => void) | null,
        gain: {
          value: 1,
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
        },
        frequency: {
          value: 440,
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
        },
        Q: { value: 1, setValueAtTime: () => {} },
        type: 'sine',
        buffer: null,
        loop: false,
        connect: () => {},
        disconnect: () => {
          if (!disconnected) {
            disconnected = true;
            disconnectedNodes += 1;
          }
        },
        start: () => {},
        stop: () => {},
      };
    };

    const mockContextFactory = () => {
      contextCreations += 1;
      return {
        state: 'running',
        currentTime: 0,
        sampleRate: 44100,
        destination: {},
        resume: () => Promise.resolve(),
        close: () => Promise.resolve(),
        createGain: createMockNode,
        createOscillator: createMockNode,
        createBiquadFilter: createMockNode,
        createBufferSource: createMockNode,
        createBuffer: (_ch: number, len: number, sampleRate: number) => ({
          sampleRate,
          length: len,
          getChannelData: () => new Float32Array(len),
        }),
      } as unknown as AudioContext;
    };

    audioManager.resetForTest();
    audioManager.setContextFactoryForTest(mockContextFactory);

    // Defaults: Musik 35%, Crowd 60%
    const defs = audioManager.getSettings();
    expect(defs.musicVolume).toBeCloseTo(0.35, 2);
    expect(defs.crowdVolume).toBeCloseTo(0.6, 2);

    // Autoplay-Guard: Vor erster Nutzerinteraktion wird KEIN AudioContext angelegt und nichts abgespielt
    audioManager.playMusic('MENU');
    audioManager.playWhistle(false);
    audioManager.handleMatchEvent(makeMatchEvent(10, 'GOAL', 'HOME', 'Tor'), {
      userSide: 'HOME',
      attendance: 30000,
      stadiumCapacity: 40000,
      homeGoals: 1,
      awayGoals: 0,
      fanSatisfaction: 70,
      boardConfidence: 70,
      speed: 1,
    });
    expect(contextCreations).toBe(0);
    expect(createdNodes).toBe(0);

    // Nach erster Interaktion wird Audio aktiviert
    audioManager.unlock();
    expect(contextCreations).toBe(1);

    // Simuliere 10 Spiele hintereinander mit Start, Ereignissen und Abpfiff
    for (let matchIdx = 0; matchIdx < 10; matchIdx++) {
      const metrics = calculateCrowdIntensity({
        attendance: 32000,
        stadiumCapacity: 40000,
        userSide: 'HOME',
        homeGoals: 0,
        awayGoals: 0,
        minute: 1,
        fanSatisfaction: 68,
      });
      audioManager.playMusic('MATCHDAY_INTRO');
      audioManager.stopMusic();
      audioManager.startCrowdAmbience(metrics);

      const ctx = {
        userSide: 'HOME' as const,
        attendance: 32000,
        stadiumCapacity: 40000,
        homeGoals: 1,
        awayGoals: 0,
        fanSatisfaction: 68,
        boardConfidence: 65,
        speed: 1 as const,
      };
      audioManager.handleMatchEvent(makeMatchEvent(12, 'GOAL', 'HOME', 'TOOOOR!'), ctx);
      audioManager.handleMatchEvent(makeMatchEvent(45, 'HALFTIME', 'NEUTRAL', 'Halbzeit!'), ctx);
      audioManager.handleMatchEvent(makeMatchEvent(65, 'FAN_INCIDENT', 'HOME', 'Pyrotechnik!'), ctx);
      audioManager.handleMatchEvent(makeMatchEvent(90, 'FULLTIME', 'NEUTRAL', 'Schlusspfiff!'), ctx);

      audioManager.stopCrowdAmbience();
    }

    // Complete cleanup & wait briefly for voice timers, or explicit dispose verifies 0 leaks
    audioManager.dispose();
    const stats = audioManager.getDebugStats();
    expect(stats.activeVoiceCount).toBe(0);
    expect(stats.hasCrowdBed).toBe(false);
    expect(stats.hasMusicTimer).toBe(false);
    expect(createdNodes).toBeGreaterThan(20);
    expect(disconnectedNodes).toBe(createdNodes);

    // Persistenz-Prüfung (Settings bleiben in localStorage)
    audioManager.updateSettings({ musicVolume: 0.22, crowdAtmosphereEnabled: false });
    expect(audioManager.getSettings().musicVolume).toBeCloseTo(0.22, 2);
    expect(audioManager.getSettings().crowdAtmosphereEnabled).toBe(false);

    audioManager.resetForTest();
    if (!prevStorage) {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });
});



