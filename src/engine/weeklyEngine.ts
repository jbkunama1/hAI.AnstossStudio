import { TRAINING_FORM_CONFIG } from '../data/balanceConfig';
import {
  SPONSOR_POOL,
  TRAINING_UNITS_INFO,
  WEEKLY_EVENTS_POOL,
  getPlayerName,
} from '../data/database';
import {
  Club,
  EventOption,
  FinanceCategory,
  FinanceEntry,
  FinanceItem,
  GameState,
  NewsItem,
  SponsorDeal,
  TrainingUnit,
  WeeklySchedule,
} from '../types/game';
import { RNG, getRNG } from './rng';
import { autoPickLineup } from './tactics';
import { advanceYouthAcademyWeek } from './youthEngine';

export const WEEKS_PER_SEASON = 42;
export const DEBT_WARNING_THRESHOLD = 0;
export const DEBT_TRANSFER_BAN_THRESHOLD = -2000000;
export const DEBT_TRANSFER_BAN_WEEKS = 2;
export const DEBT_INSOLVENCY_THRESHOLD = -5000000;
export const DEBT_INSOLVENCY_WEEKS = 6;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface TrainingProjection {
  staminaDelta: number;
  freshnessDelta: number;
  moraleDelta: number;
  formChance: number;
  injuryRiskLabel: 'Gering' | 'Mittel' | 'Hoch';
}

export function calculateScheduleProjection(schedule: WeeklySchedule): TrainingProjection {
  let stamina = 0;
  let freshness = 0;
  let morale = 0;
  let formChanceSum = 0;
  let hardCount = 0;

  const units = schedule.flat();
  units.forEach((unit: TrainingUnit) => {
    const info = TRAINING_UNITS_INFO[unit];
    stamina += info.staminaDelta;
    freshness += info.freshnessDelta;
    morale += info.moraleDelta;
    formChanceSum += info.formChance;
    if (unit === 'COND' || unit === 'PENALTY') hardCount += 1;
  });

  // Base natural weekly recovery of freshness
  freshness += 14;

  const avgFormChance = units.length > 0 ? formChanceSum / units.length : 0.1;
  const injuryRiskLabel = hardCount >= 6 || freshness < -12 ? 'Hoch' : hardCount >= 3 ? 'Mittel' : 'Gering';
  return {
    staminaDelta: Number(stamina.toFixed(1)),
    freshnessDelta: Number(freshness.toFixed(1)),
    moraleDelta: Number(morale.toFixed(1)),
    formChance: Number(avgFormChance.toFixed(3)),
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

export function generateSponsorOffers(club: Club, season: number, week: number, rng: RNG = getRNG()): SponsorDeal[] {
  const isL1 = club.league === 1;
  const repMultiplier = 0.8 + (club.reputation / 100) * 0.4;
  return rng
    .shuffle([...SPONSOR_POOL])
    .slice(0, 3)
    .map((sp, idx) => ({
      id: `offer_${sp.id}_s${season}_w${week}_${idx}`,
      name: sp.name,
      industry: sp.industry,
      tagline: sp.tagline,
      weeklyIncome: Math.round((sp.weeklyIncome * (isL1 ? 1.15 : 0.55) * repMultiplier) / 1000) * 1000,
      winBonus: Math.round((sp.winBonus * (isL1 ? 1.1 : 0.52) * repMultiplier) / 1000) * 1000,
      titleBonus: Math.round((sp.titleBonus * (isL1 ? 1.2 : 0.5) * repMultiplier) / 50000) * 50000,
      weeksRemaining: 42,
    }));
}

/**
 * Central accounting function for all financial flows in ANSTOSS Studio.
 * Every single transaction modifies the club's balance and records an entry in financeHistory.
 */
export function postFinance(
  state: GameState,
  posting: {
    category: FinanceCategory;
    amount: number;
    label: string;
    clubId?: string;
  }
): GameState {
  const targetClubId = posting.clubId ?? state.userClubId;
  const club = state.clubs[targetClubId];
  if (!club) return state;

  const nextBalance = club.balance + posting.amount;
  const nextClub: Club = {
    ...club,
    balance: nextBalance,
  };

  const nextClubs = {
    ...state.clubs,
    [targetClubId]: nextClub,
  };

  // If this booking is for another club (e.g. AI seller in transfers), only update clubs state
  if (targetClubId !== state.userClubId) {
    return {
      ...state,
      clubs: nextClubs,
    };
  }

  // User club: record into weekly ledger
  const cal = state.calendar[state.weekIndex];
  const currentWeek = cal?.week ?? state.weekIndex + 1;
  const currentSeason = state.season;

  const financeHistory = [...state.financeHistory];
  let currentEntry: FinanceEntry;
  let isNew = false;

  if (financeHistory.length > 0 && financeHistory[0].week === currentWeek && financeHistory[0].season === currentSeason) {
    currentEntry = { ...financeHistory[0] };
  } else {
    isNew = true;
    currentEntry = {
      week: currentWeek,
      season: currentSeason,
      ticketIncome: 0,
      sponsorIncome: 0,
      prizeIncome: 0,
      tvIncome: 0,
      wagesExpense: 0,
      stadiumUpkeep: 0,
      stadiumUpgradeExpense: 0,
      transferNet: 0,
      interestExpense: 0,
      creditNet: 0,
      youthExpense: 0,
      campExpense: 0,
      eventNet: 0,
      items: [],
      netResult: 0,
    };
  }

  const amt = posting.amount;
  switch (posting.category) {
    case 'TICKETS':
      currentEntry.ticketIncome += amt;
      break;
    case 'SPONSOR':
      currentEntry.sponsorIncome += amt;
      break;
    case 'PRIZE':
      currentEntry.prizeIncome += amt;
      break;
    case 'TV':
      currentEntry.tvIncome = (currentEntry.tvIncome ?? 0) + amt;
      break;
    case 'TRANSFERS':
      currentEntry.transferNet += amt;
      break;
    case 'WAGES':
      currentEntry.wagesExpense += Math.abs(amt);
      break;
    case 'STADIUM_UPKEEP':
      currentEntry.stadiumUpkeep += Math.abs(amt);
      break;
    case 'STADIUM_UPGRADE':
      currentEntry.stadiumUpgradeExpense = (currentEntry.stadiumUpgradeExpense ?? 0) + Math.abs(amt);
      break;
    case 'INTEREST':
      currentEntry.interestExpense += Math.abs(amt);
      break;
    case 'CREDIT':
      currentEntry.creditNet = (currentEntry.creditNet ?? 0) + amt;
      break;
    case 'YOUTH':
      currentEntry.youthExpense = (currentEntry.youthExpense ?? 0) + Math.abs(amt);
      break;
    case 'CAMP':
      currentEntry.campExpense = (currentEntry.campExpense ?? 0) + Math.abs(amt);
      break;
    case 'EVENT':
      currentEntry.eventNet = (currentEntry.eventNet ?? 0) + amt;
      break;
    default:
      break;
  }

  currentEntry.netResult += amt;
  const newItem: FinanceItem = {
    id: `fi_${Date.now()}_${getRNG().rand().toString(36).slice(2, 7)}`,
    category: posting.category,
    amount: amt,
    label: posting.label,
  };
  currentEntry.items = [...(currentEntry.items ?? []), newItem];

  if (isNew) {
    financeHistory.unshift(currentEntry);
  } else {
    financeHistory[0] = currentEntry;
  }

  return {
    ...state,
    clubs: nextClubs,
    financeHistory: financeHistory.slice(0, 50),
  };
}

export function processWeeklyProgress(state: GameState, rng: RNG = getRNG()): GameState {
  const nextClubs = { ...state.clubs };
  const nextPlayers = { ...state.players };
  const newNews: NewsItem[] = [...state.news];
  const userClub = { ...nextClubs[state.userClubId] };
  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;

  const proj = calculateScheduleProjection(state.trainingSchedule);
  const effectiveFormChance = clamp(proj.formChance * TRAINING_FORM_CONFIG.FORM_CHANCE_MULTIPLIER, 0.02, 0.6);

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

      // Form drift from training using TRAINING_UNITS_INFO.formChance
      if (rng.rand() < effectiveFormChance) {
        const upBias = proj.moraleDelta >= 2 || proj.formChance >= 0.12 ? 0.68 : 0.5;
        updated.form = clamp(updated.form + (rng.rand() < upBias ? 1 : -1), 1, 10);
      }

      // Training injury risk if low freshness + hard schedule
      const riskProb =
        (proj.injuryRiskLabel === 'Hoch' ? 0.045 : proj.injuryRiskLabel === 'Mittel' ? 0.015 : 0.005) +
        (updated.freshness < 45 ? 0.04 : 0);
      if (!injuredTrainingName && rng.rand() < riskProb) {
        updated.injuredWeeks = rng.rand() < 0.7 ? 1 : 2;
        injuredTrainingName = getPlayerName(updated);
      }
    }
    nextPlayers[updated.id] = updated;
  });

  if (injuredTrainingName) {
    newNews.unshift({
      id: `news_inj_${Date.now()}_${rng.rand()}`,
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
      tactics: {
        ...autoPickLineup(refreshedClubPlayers, club.tactics.formation),
        mentality: club.tactics.mentality,
        effort: club.tactics.effort,
        offsideTrap: club.tactics.offsideTrap,
        pressing: club.tactics.pressing,
      },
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
  nextClubs[userClub.id] = userClub;

  // 4. Advance Youth Academy scouting & talent development
  const nextYouthAcademy = advanceYouthAcademyWeek({
    ...state,
    clubs: nextClubs,
  });

  // 5. Weekly Sponsor & Wage Ledger via postFinance
  const wagesExpense = userPlayers.reduce((sum, p) => sum + p.salary, 0);
  const stadiumUpkeep = Math.round(
    (stadium.standingCapacity * 0.4 + stadium.seatedCapacity * 0.8 + stadium.vipCapacity * 3.5) * 1.1
  );
  const sponsorIncome = userClub.sponsor.weeklyIncome;
  // Interest rate: 8% per annum divided by 42 weeks per season
  const interestExpense = Math.round((userClub.loanDebt * 0.08) / WEEKS_PER_SEASON);

  let curState: GameState = {
    ...state,
    clubs: nextClubs,
    players: nextPlayers,
    youthAcademy: nextYouthAcademy,
    news: newNews,
  };

  curState = postFinance(curState, {
    category: 'SPONSOR',
    amount: sponsorIncome,
    label: `Trikotsponsor (${userClub.sponsor.name})`,
  });

  curState = postFinance(curState, {
    category: 'WAGES',
    amount: -wagesExpense,
    label: 'Spielergehälter (Kader)',
  });

  curState = postFinance(curState, {
    category: 'STADIUM_UPKEEP',
    amount: -stadiumUpkeep,
    label: 'Stadionunterhalt & Betriebskosten',
  });

  if (interestExpense > 0) {
    curState = postFinance(curState, {
      category: 'INTEREST',
      amount: -interestExpense,
      label: `Kreditzinsen (8% p.a., 1/${WEEKS_PER_SEASON})`,
    });
  }

  // 5b. Debt & Insolvency Stages
  const activeClub = { ...curState.clubs[curState.userClubId] };
  let consecutiveDebtWeeks = activeClub.consecutiveDebtWeeks ?? 0;
  let consecutiveInsolvencyWeeks = activeClub.consecutiveInsolvencyWeeks ?? 0;
  let transferBan = Boolean(activeClub.transferBan);
  let boardConf = curState.manager.boardConfidence;
  let insolvencyDismissed = false;

  if (activeClub.balance < DEBT_WARNING_THRESHOLD) {
    // Minus weeks lower board confidence continuously
    boardConf = clamp(boardConf - 2, 0, 100);
  }

  if (activeClub.balance < DEBT_TRANSFER_BAN_THRESHOLD) {
    consecutiveDebtWeeks += 1;
    if (consecutiveDebtWeeks >= DEBT_TRANSFER_BAN_WEEKS) {
      if (!transferBan) {
        newNews.unshift({
          id: `news_ban_${Date.now()}`,
          season: curState.season,
          week: currentWeek,
          category: 'FINANZEN',
          title: 'Ligaverband verhängt Transfersperre!',
          body: `Wegen anhaltender Überschuldung (unter -2,0 Mio. € seit ${consecutiveDebtWeeks} Wochen) darf ${activeClub.name} bis auf Weiteres keine neuen Spieler verpflichten. Spielerverkäufe sind weiterhin gestattet.`,
          important: true,
        });
      }
      transferBan = true;
    }
  } else {
    if (transferBan) {
      newNews.unshift({
        id: `news_unban_${Date.now()}`,
        season: curState.season,
        week: currentWeek,
        category: 'FINANZEN',
        title: 'Transfersperre aufgehoben',
        body: `Die finanzielle Lage bei ${activeClub.name} hat sich stabilisiert. Der Transfermarkt ist wieder freigegeben.`,
      });
    }
    consecutiveDebtWeeks = 0;
    transferBan = false;
  }

  if (activeClub.balance < DEBT_INSOLVENCY_THRESHOLD) {
    consecutiveInsolvencyWeeks += 1;
    if (consecutiveInsolvencyWeeks >= DEBT_INSOLVENCY_WEEKS) {
      insolvencyDismissed = true;
      boardConf = 0;
      newNews.unshift({
        id: `news_insolvent_${Date.now()}`,
        season: curState.season,
        week: currentWeek,
        category: 'VEREIN',
        title: 'Aufsichtsrat zieht Notbremse: Insolvenz-Entlassung!',
        body: `Aufgrund der dramatischen Überschuldung von mehr als 5 Mio. € über 6 aufeinanderfolgende Wochen wurde Trainer ${curState.manager.name} mit sofortiger Wirkung freigestellt.`,
        important: true,
      });
    }
  } else {
    consecutiveInsolvencyWeeks = 0;
  }

  activeClub.consecutiveDebtWeeks = consecutiveDebtWeeks;
  activeClub.consecutiveInsolvencyWeeks = consecutiveInsolvencyWeeks;
  activeClub.transferBan = transferBan;

  // 5c. Sponsoring renewal and offer regular generation
  let sponsorOffers = curState.sponsorOffers ?? [];
  const nextSponsorWeeks = activeClub.sponsor.weeksRemaining - 1;
  activeClub.sponsor = {
    ...activeClub.sponsor,
    weeksRemaining: Math.max(0, nextSponsorWeeks),
  };

  const shouldRefreshOffers =
    sponsorOffers.length === 0 ||
    nextSponsorWeeks <= 6 ||
    currentWeek === 1 ||
    currentWeek % 8 === 0 ||
    curState.calendar[curState.weekIndex]?.type === 'WINTERPAUSE';

  if (shouldRefreshOffers) {
    sponsorOffers = generateSponsorOffers(activeClub, curState.season, currentWeek, rng);
  }

  if (nextSponsorWeeks <= 0) {
    const fallback = sponsorOffers[0] ?? {
      ...SPONSOR_POOL[0],
      weeklyIncome: Math.round(activeClub.sponsor.weeklyIncome * 0.95),
      winBonus: activeClub.sponsor.winBonus,
      titleBonus: activeClub.sponsor.titleBonus,
      weeksRemaining: 42,
    };
    activeClub.sponsor = { ...fallback, weeksRemaining: 42 };
    newNews.unshift({
      id: `news_sp_${Date.now()}`,
      season: curState.season,
      week: currentWeek,
      category: 'FINANZEN',
      title: `Neuer Trikotsponsor aktiv: ${activeClub.sponsor.name}`,
      body: `Ihr bisheriger Sponsorenvertrag ist ausgelaufen. ${activeClub.sponsor.name} übernimmt ab sofort (${activeClub.sponsor.weeklyIncome.toLocaleString('de-DE')} €/Woche).`,
    });
  }

  // 6. Pick a humorous classic Anstoss weekly event (~58% chance per week)
  const pendingEvent = rng.rand() < 0.58 ? rng.pick(WEEKLY_EVENTS_POOL) : null;

  return {
    ...curState,
    clubs: {
      ...curState.clubs,
      [activeClub.id]: activeClub,
    },
    manager: {
      ...curState.manager,
      boardConfidence: boardConf,
      fired: insolvencyDismissed || curState.manager.fired,
    },
    phase: insolvencyDismissed ? 'DISMISSED' : curState.phase,
    news: newNews.slice(0, 60),
    pendingEvent,
    sponsorOffers,
  };
}

export function applyWeeklyEventChoice(
  state: GameState,
  option: EventOption,
  rng: RNG = getRNG()
): { nextState: GameState; responseText: string } {
  const nextPlayers = { ...state.players };
  const eff = option.effects;

  let stateAfterFinance = state;
  if (eff.balance) {
    stateAfterFinance = postFinance(stateAfterFinance, {
      category: 'EVENT',
      amount: eff.balance,
      label: `Ereignis: ${state.pendingEvent?.title ?? 'Vereinsereignis'}`,
    });
  }

  const updatedClub = { ...stateAfterFinance.clubs[stateAfterFinance.userClubId] };
  if (eff.turfCondition) {
    updatedClub.stadium = {
      ...updatedClub.stadium,
      turfCondition: clamp(updatedClub.stadium.turfCondition + eff.turfCondition, 25, 100),
    };
  }

  const userPlayers = Object.values(nextPlayers).filter((p) => p.clubId === updatedClub.id);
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
      const victim = rng.pick(healthy);
      nextPlayers[victim.id] = { ...nextPlayers[victim.id], injuredWeeks: 1 };
    }
  }

  const manager = {
    ...stateAfterFinance.manager,
    boardConfidence: clamp(stateAfterFinance.manager.boardConfidence + (eff.boardConfidence ?? 0), 0, 100),
    fanPopularity: clamp(stateAfterFinance.manager.fanPopularity + (eff.fanPopularity ?? 0), 0, 100),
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
      ...stateAfterFinance,
      clubs: {
        ...stateAfterFinance.clubs,
        [updatedClub.id]: updatedClub,
      },
      players: nextPlayers,
      manager,
      pendingEvent: null,
      news: [newsItem, ...stateAfterFinance.news].slice(0, 60),
    },
    responseText: eff.responseText,
  };
}

export function bookTrainingCamp(state: GameState, tier: 'regional' | 'south'): GameState {
  const cost = tier === 'regional' ? 120000 : 380000;
  const staminaGain = tier === 'regional' ? 6 : 12;
  const moraleGain = tier === 'regional' ? 6 : 13;
  const freshnessGain = tier === 'regional' ? 8 : 14;

  const userClub = state.clubs[state.userClubId];
  if (!userClub || userClub.balance < cost) return state;

  const nextState = postFinance(state, {
    category: 'CAMP',
    amount: -cost,
    label: tier === 'south' ? 'Trainingslager (Süden)' : 'Trainingslager (Mittelgebirge)',
  });

  const nextPlayers = { ...nextState.players };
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

  const currentWeek = nextState.calendar[nextState.weekIndex]?.week ?? nextState.weekIndex + 1;
  return {
    ...nextState,
    players: nextPlayers,
    trainingCampBookedThisSeason: true,
    news: [
      {
        id: `news_camp_${Date.now()}`,
        season: nextState.season,
        week: currentWeek,
        category: 'TRAINING' as const,
        title: tier === 'south' ? 'Trainingslager unter Palmen abgeschlossen' : 'Kurz-Trainingslager im Mittelgebirge',
        body: 'Die Mannschaft kehrt hochmotiviert und topfit aus dem Trainingslager zurück.',
        important: true,
      },
      ...nextState.news,
    ].slice(0, 60),
  };
}
