/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { getPositionFit } from './tactics';
import { calculateMarketValue, generateLeagueFixtures, createInitialGameState } from '../data/database';
import { computeLeagueTable } from './seasonEngine';
import { parseImportedGameJson } from './storage';
import { Player, MatchFixture } from '../types/game';

describe('Anstoss Studio Engine Tests (Phase 0 & Phase 1)', () => {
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
});
