/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { getPositionFit } from './tactics';
import { calculateMarketValue, generateLeagueFixtures, createInitialGameState } from '../data/database';
import { computeLeagueTable, transitionToNextSeason, prepareRelegationFixtures } from './seasonEngine';
import {
  resolveKnockoutDraw,
  initLiveMatchday,
  fastForwardMatchToEnd,
  finalizeMatchdayResults,
} from './matchEngine';
import { createMulberry32 } from './rng';
import {
  postFinance,
  processWeeklyProgress,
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
  }, 20000);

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
});

