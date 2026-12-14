import {
  SPONSOR_POOL,
  TRAINING_UNITS_INFO,
  WEEKLY_EVENTS_POOL,
  getPlayerName,
} from '../data/database';
import {
  EventOption,
  FinanceEntry,
  GameState,
  NewsItem,
  TrainingUnit,
  WeeklySchedule,
} from '../types/game';
import { autoPickLineup } from './tactics';
import { advanceYouthAcademyWeek } from './youthEngine';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface TrainingProjection {
  staminaDelta: number;
  freshnessDelta: number;
  moraleDelta: number;
  injuryRiskLabel: 'Gering' | 'Mittel' | 'Hoch';
}

export function calculateScheduleProjection(schedule: WeeklySchedule): TrainingProjection {
  let stamina = 0;
  let freshness = 0;
  let morale = 0;
  let hardCount = 0;

  schedule.flat().forEach((unit: TrainingUnit) => {
    const info = TRAINING_UNITS_INFO[unit];
    stamina += info.staminaDelta;
    freshness += info.freshnessDelta;
    morale += info.moraleDelta;
    if (unit === 'COND' || unit === 'PENALTY') hardCount += 1;
  });

  // Base natural weekly recovery of freshness
  freshness += 14;

  const injuryRiskLabel = hardCount >= 6 || freshness < -12 ? 'Hoch' : hardCount >= 3 ? 'Mittel' : 'Gering';
  return {
    staminaDelta: Number(stamina.toFixed(1)),
    freshnessDelta: Number(freshness.toFixed(1)),
    moraleDelta: Number(morale.toFixed(1)),
    injuryRiskLabel,
  };
}

export const TRAINING_PRESETS: Record<string, { label: string; schedule: WeeklySchedule }> = {
  balanced: {
    label: 'Ausgewogen',
    schedule: [
      ['COND', 'TACTIC', 'TECH'],
      ['TECH', 'SHOOT', 'TEAM'],
      ['COND', 'SETPIECE', 'REGEN'],
      ['TACTIC', 'SHOOT', 'TECH'],
      ['SETPIECE', 'PENALTY', 'REGEN'],
    ],
  },
  fitness: {
    label: 'Konditions-Schliff',
    schedule: [
      ['COND', 'COND', 'TACTIC'],
      ['COND', 'TECH', 'COND'],
      ['SHOOT', 'COND', 'REGEN'],
      ['COND', 'TACTIC', 'PENALTY'],
      ['TECH', 'REGEN', 'REGEN'],
    ],
  },
  freshness: {
    label: 'Englische Woche (Erholung)',
    schedule: [
      ['REGEN', 'TACTIC', 'REGEN'],
      ['TECH', 'SETPIECE', 'TEAM'],
      ['REGEN', 'SHOOT', 'REGEN'],
      ['TACTIC', 'TECH', 'REGEN'],
      ['TEAM', 'REGEN', 'REGEN'],
    ],
  },
  attack: {
    label: 'Offensiv & Standards',
    schedule: [
      ['TECH', 'SHOOT', 'SHOOT'],
      ['TACTIC', 'SETPIECE', 'TECH'],
      ['SHOOT', 'TEAM', 'REGEN'],
      ['SETPIECE', 'PENALTY', 'SHOOT'],
      ['TACTIC', 'TEAM', 'REGEN'],
    ],
  },
};

export function processWeeklyProgress(state: GameState): GameState {
  const nextClubs = { ...state.clubs };
  const nextPlayers = { ...state.players };
  const newNews: NewsItem[] = [...state.news];
  const userClub = { ...nextClubs[state.userClubId] };
  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;

  const proj = calculateScheduleProjection(state.trainingSchedule);

  // 1. Apply training and natural recovery to user's squad
  const userPlayers = Object.values(nextPlayers).filter((p) => p.clubId === userClub.id);
  let injuredTrainingName: string | null = null;

  userPlayers.forEach((p) => {
    const updated = { ...p };
    if (updated.injuredWeeks > 0) {
      updated.injuredWeeks = Math.max(0, updated.injuredWeeks - 1);
      updated.freshness = clamp(updated.freshness + 10, 0, 100);
      updated.stamina = clamp(updated.stamina - 3, 20, 100);
    } else {
      updated.stamina = clamp(Math.round(updated.stamina + proj.staminaDelta * 0.7), 20, 100);
      updated.freshness = clamp(Math.round(updated.freshness + proj.freshnessDelta * 0.65), 15, 100);
      updated.morale = clamp(Math.round(updated.morale + proj.moraleDelta * 0.6), 15, 100);

      // Slight form drift from training
      if (Math.random() < 0.25) {
        updated.form = clamp(updated.form + (proj.moraleDelta >= 2 ? 1 : Math.random() < 0.5 ? 1 : -1), 1, 10);
      }

      // Training injury risk if low freshness + hard schedule
      const riskProb =
        (proj.injuryRiskLabel === 'Hoch' ? 0.045 : proj.injuryRiskLabel === 'Mittel' ? 0.015 : 0.005) +
        (updated.freshness < 45 ? 0.04 : 0);
      if (!injuredTrainingName && Math.random() < riskProb) {
        updated.injuredWeeks = Math.random() < 0.7 ? 1 : 2;
        injuredTrainingName = getPlayerName(updated);
      }
    }
    nextPlayers[updated.id] = updated;
  });

  if (injuredTrainingName) {
    newNews.unshift({
      id: `news_inj_${Date.now()}_${Math.random()}`,
      season: state.season,
      week: currentWeek,
      category: 'TRAINING',
      title: `Trainingsverletzung: ${injuredTrainingName}`,
      body: `Beim intensiven Training hat sich ${injuredTrainingName} vertreten und fällt voraussichtlich aus.`,
      important: true,
    });
  }

  // 2. Apply mild maintenance recovery to AI clubs and ensure valid lineups
  Object.values(nextClubs).forEach((club) => {
    if (club.id === userClub.id || club.isAmateur) return;
    const cPlayers = Object.values(nextPlayers).filter((p) => p.clubId === club.id);
    cPlayers.forEach((p) => {
      const up = { ...p };
      if (up.injuredWeeks > 0) up.injuredWeeks = Math.max(0, up.injuredWeeks - 1);
      up.freshness = clamp(up.freshness + 12, 45, 98);
      up.stamina = clamp(up.stamina + 1, 55, 95);
      nextPlayers[up.id] = up;
    });
    const refreshedClubPlayers = cPlayers.map((p) => nextPlayers[p.id]);
    nextClubs[club.id] = {
      ...club,
      tactics: autoPickLineup(refreshedClubPlayers, club.tactics.formation),
    };
  });

  // 3. Stadium upgrade countdown & turf wear
  const stadium = { ...userClub.stadium };
  stadium.turfCondition = clamp(stadium.turfCondition - (stadium.pitchHeating ? 1 : 2), 35, 100);
  if (stadium.activeUpgrade) {
    const rem = stadium.activeUpgrade.weeksRemaining - 1;
    if (rem <= 0) {
      const upId = stadium.activeUpgrade.id;
      if (upId === 'standing') stadium.standingCapacity += 3500;
      if (upId === 'seated') stadium.seatedCapacity += 4000;
      if (upId === 'vip') stadium.vipCapacity += 600;
      if (upId === 'floodlight') stadium.floodlightLevel = Math.min(3, stadium.floodlightLevel + 1) as 1 | 2 | 3;
      if (upId === 'heating') stadium.pitchHeating = true;
      if (upId === 'youth') stadium.youthAcademyLevel = Math.min(3, stadium.youthAcademyLevel + 1) as 1 | 2 | 3;

      newNews.unshift({
        id: `news_stad_${Date.now()}`,
        season: state.season,
        week: currentWeek,
        category: 'VEREIN',
        title: `Bauarbeiten abgeschlossen: ${stadium.activeUpgrade.label}`,
        body: `Die Erweiterung im ${stadium.name} ist ab sofort einsatzbereit.`,
        important: true,
      });
      stadium.activeUpgrade = null;
    } else {
      stadium.activeUpgrade = {
        ...stadium.activeUpgrade,
        weeksRemaining: rem,
      };
    }
  }
  userClub.stadium = stadium;

  // 4. Advance Youth Academy scouting & talent development
  const nextYouthAcademy = advanceYouthAcademyWeek({
    ...state,
    clubs: { ...nextClubs, [userClub.id]: userClub },
  });

  // 5. Weekly Sponsor & Wage Ledger (Matchday ticket income added after matchday; if Winterpause/no match, still settle weekly ops)
  const wagesExpense = userPlayers.reduce((sum, p) => sum + p.salary, 0);
  const stadiumUpkeep = Math.round(
    (stadium.standingCapacity * 0.4 + stadium.seatedCapacity * 0.8 + stadium.vipCapacity * 3.5) * 1.1
  );
  const sponsorIncome = userClub.sponsor.weeklyIncome;
  const interestExpense = Math.round((userClub.loanDebt * 0.08) / 40);
  const netResult = sponsorIncome - wagesExpense - stadiumUpkeep - interestExpense;

  userClub.balance += netResult;

  // Tick down sponsor weeks & refresh offers if expiring
  let sponsorOffers = state.sponsorOffers;
  const nextSponsorWeeks = userClub.sponsor.weeksRemaining - 1;
  userClub.sponsor = {
    ...userClub.sponsor,
    weeksRemaining: Math.max(0, nextSponsorWeeks),
  };
  if (nextSponsorWeeks <= 0) {
    // Auto-extend fallback or pick highest offer notice
    const fallback = sponsorOffers[0] ?? {
      ...SPONSOR_POOL[0],
      weeklyIncome: Math.round(userClub.sponsor.weeklyIncome * 0.95),
      winBonus: userClub.sponsor.winBonus,
      titleBonus: userClub.sponsor.titleBonus,
      weeksRemaining: 36,
    };
    userClub.sponsor = { ...fallback, weeksRemaining: 36 };
    newNews.unshift({
      id: `news_sp_${Date.now()}`,
      season: state.season,
      week: currentWeek,
      category: 'FINANZEN',
      title: `Neuer Trikotsponsor aktiv: ${userClub.sponsor.name}`,
      body: `Ihr bisheriger Sponsorenvertrag ist ausgelaufen. ${userClub.sponsor.name} übernimmt ab sofort (${userClub.sponsor.weeklyIncome.toLocaleString('de-DE')} €/Woche).`,
    });
    sponsorOffers = [...SPONSOR_POOL]
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((sp) => ({
        ...sp,
        weeklyIncome: Math.round((sp.weeklyIncome * (userClub.league === 1 ? 1.15 : 0.52)) / 1000) * 1000,
        winBonus: Math.round((sp.winBonus * (userClub.league === 1 ? 1.1 : 0.52)) / 1000) * 1000,
        weeksRemaining: 36,
      }));
  }

  const financeEntry: FinanceEntry = {
    week: currentWeek,
    season: state.season,
    ticketIncome: 0,
    sponsorIncome,
    prizeIncome: 0,
    wagesExpense,
    stadiumUpkeep,
    transferNet: 0,
    interestExpense,
    netResult,
  };

  nextClubs[userClub.id] = userClub;

  // 6. Pick a humorous classic Anstoss weekly event (~55% chance per week)
  const pendingEvent =
    Math.random() < 0.58 ? WEEKLY_EVENTS_POOL[Math.floor(Math.random() * WEEKLY_EVENTS_POOL.length)] : null;

  return {
    ...state,
    clubs: nextClubs,
    players: nextPlayers,
    youthAcademy: nextYouthAcademy,
    news: newNews.slice(0, 60),
    financeHistory: [financeEntry, ...state.financeHistory].slice(0, 50),
    pendingEvent,
    sponsorOffers,
  };
}

export function applyWeeklyEventChoice(state: GameState, option: EventOption): { nextState: GameState; responseText: string } {
  const nextClubs = { ...state.clubs };
  const nextPlayers = { ...state.players };
  const userClub = { ...nextClubs[state.userClubId] };
  const eff = option.effects;

  if (eff.balance) {
    userClub.balance += eff.balance;
  }
  if (eff.turfCondition) {
    userClub.stadium = {
      ...userClub.stadium,
      turfCondition: clamp(userClub.stadium.turfCondition + eff.turfCondition, 25, 100),
    };
  }

  const userPlayers = Object.values(nextPlayers).filter((p) => p.clubId === userClub.id);
  userPlayers.forEach((p) => {
    const up = { ...p };
    if (eff.morale) up.morale = clamp(up.morale + eff.morale, 10, 100);
    if (eff.freshness) up.freshness = clamp(up.freshness + eff.freshness, 10, 100);
    if (eff.stamina) up.stamina = clamp(up.stamina + eff.stamina, 20, 100);
    nextPlayers[up.id] = up;
  });

  if (eff.injureRandomPlayer && userPlayers.length > 0) {
    const healthy = userPlayers.filter((p) => p.injuredWeeks === 0);
    if (healthy.length > 0) {
      const victim = healthy[Math.floor(Math.random() * healthy.length)];
      nextPlayers[victim.id] = { ...nextPlayers[victim.id], injuredWeeks: 1 };
    }
  }

  nextClubs[userClub.id] = userClub;

  const manager = {
    ...state.manager,
    boardConfidence: clamp(state.manager.boardConfidence + (eff.boardConfidence ?? 0), 0, 100),
    fanPopularity: clamp(state.manager.fanPopularity + (eff.fanPopularity ?? 0), 0, 100),
  };

  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;
  const newsItem: NewsItem = {
    id: `news_ev_${Date.now()}`,
    season: state.season,
    week: currentWeek,
    category: 'VEREIN',
    title: state.pendingEvent?.title ?? 'Vereinsmeldung',
    body: eff.responseText,
  };

  return {
    nextState: {
      ...state,
      clubs: nextClubs,
      players: nextPlayers,
      manager,
      pendingEvent: null,
      news: [newsItem, ...state.news].slice(0, 60),
    },
    responseText: eff.responseText,
  };
}

export function bookTrainingCamp(state: GameState, tier: 'regional' | 'south'): GameState {
  const cost = tier === 'regional' ? 120000 : 380000;
  const staminaGain = tier === 'regional' ? 6 : 12;
  const moraleGain = tier === 'regional' ? 6 : 13;
  const freshnessGain = tier === 'regional' ? 8 : 14;

  const nextClubs = { ...state.clubs };
  const nextPlayers = { ...state.players };
  const userClub = { ...nextClubs[state.userClubId] };
  if (userClub.balance < cost) return state;

  userClub.balance -= cost;
  nextClubs[userClub.id] = userClub;

  Object.values(nextPlayers)
    .filter((p) => p.clubId === userClub.id)
    .forEach((p) => {
      nextPlayers[p.id] = {
        ...p,
        stamina: clamp(p.stamina + staminaGain, 0, 100),
        morale: clamp(p.morale + moraleGain, 0, 100),
        freshness: clamp(p.freshness + freshnessGain, 0, 100),
        form: clamp(p.form + (tier === 'south' ? 1 : 0), 1, 10),
      };
    });

  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;
  return {
    ...state,
    clubs: nextClubs,
    players: nextPlayers,
    trainingCampBookedThisSeason: true,
    news: [
      {
        id: `news_camp_${Date.now()}`,
        season: state.season,
        week: currentWeek,
        category: 'TRAINING' as const,
        title: tier === 'south' ? 'Trainingslager unter Palmen abgeschlossen' : 'Kurz-Trainingslager im Mittelgebirge',
        body: `Die Mannschaft kehrt hochmotiviert und topfit aus dem Trainingslager zurück.`,
        important: true,
      },
      ...state.news,
    ].slice(0, 60),
  };
}
