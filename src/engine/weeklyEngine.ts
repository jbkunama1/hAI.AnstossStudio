import {
  DISCIPLINARY_CONFIG,
  EVENT_CONFIG,
  PERIPHERY_CONFIG,
  STADIUM_EFFECT_CONFIG,
  TRAINING_FORM_CONFIG,
} from '../data/balanceConfig';
import {
  SPONSOR_POOL,
  TRAINING_UNITS_INFO,
  WEEKLY_EVENTS_POOL,
  getPlayerName,
} from '../data/database';
import {
  ChronicleEntry,
  Club,
  ClubSanctions,
  DisciplinaryCase,
  EventOption,
  FinanceCategory,
  FinanceEntry,
  FinanceItem,
  GameState,
  IncidentSeverity,
  NewsItem,
  PeripheryLevel,
  PeripheryModuleKey,
  PeripheryUpgradeProject,
  SanctionType,
  SponsorDeal,
  StadiumPeriphery,
  TrainingUnit,
  WeeklyEvent,
  WeeklySchedule,
} from '../types/game';
import { RNG, getRNG } from './rng';
import { computeLeagueTable } from './seasonEngine';
import { autoPickLineup } from './tactics';
import { enforceAiSquadLimits, isTransferWindowOpen, processAiTransfers } from './transferEngine';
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

export function getNormalizedPeriphery(club: Club): StadiumPeriphery {
  const p = club.stadium?.periphery;
  return {
    parking: (p?.parking ?? 0) as PeripheryLevel,
    transit: (p?.transit ?? 0) as PeripheryLevel,
    gastronomy: (p?.gastronomy ?? 0) as PeripheryLevel,
    fanShop: (p?.fanShop ?? 0) as PeripheryLevel,
    security: (p?.security ?? 0) as PeripheryLevel,
  };
}

export function getArrivalCapacity(periphery?: StadiumPeriphery): number {
  const p = periphery?.parking ?? 0;
  const t = periphery?.transit ?? 0;
  return (
    PERIPHERY_CONFIG.BASE_ARRIVAL_CAPACITY +
    PERIPHERY_CONFIG.MODULES.parking.levels[p].arrivalBonus +
    PERIPHERY_CONFIG.MODULES.transit.levels[t].arrivalBonus
  );
}

export function getPeripheryWeeklyUpkeep(periphery?: StadiumPeriphery): number {
  const p = periphery?.parking ?? 0;
  const t = periphery?.transit ?? 0;
  const g = periphery?.gastronomy ?? 0;
  const f = periphery?.fanShop ?? 0;
  const s = periphery?.security ?? 0;
  return (
    PERIPHERY_CONFIG.MODULES.parking.levels[p].weeklyUpkeep +
    PERIPHERY_CONFIG.MODULES.transit.levels[t].weeklyUpkeep +
    PERIPHERY_CONFIG.MODULES.gastronomy.levels[g].weeklyUpkeep +
    PERIPHERY_CONFIG.MODULES.fanShop.levels[f].weeklyUpkeep +
    PERIPHERY_CONFIG.MODULES.security.levels[s].weeklyUpkeep
  );
}

export function getSatisfactionSpendMultiplier(fanSatisfaction?: number): number {
  const sat = clamp(fanSatisfaction ?? PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION, 0, 100);
  return Number(
    (
      PERIPHERY_CONFIG.SATISFACTION_SPEND_MIN +
      (sat / 100) * PERIPHERY_CONFIG.SATISFACTION_SPEND_SPAN
    ).toFixed(3)
  );
}

export interface FanSatisfactionBreakdown {
  target: number;
  factors: {
    tickets: number;
    comfort: number;
    arrivalPenalty: number;
    sport: number;
  };
}

export function computeFanSatisfactionDetails(
  club: Club,
  rank: number
): FanSatisfactionBreakdown {
  const s = club.stadium;
  const periphery = getNormalizedPeriphery(club);

  const refStand = club.league === 1 ? 18 : 14;
  const refSeat = club.league === 1 ? 44 : 32;
  const avgPriceRatio = (s.ticketPriceStanding / refStand + s.ticketPriceSeated / refSeat) / 2;
  const tickets = clamp(Math.round((1 - avgPriceRatio) * 28), -18, 12);

  const comfort =
    PERIPHERY_CONFIG.MODULES.parking.levels[periphery.parking].satisfactionBonus +
    PERIPHERY_CONFIG.MODULES.transit.levels[periphery.transit].satisfactionBonus +
    PERIPHERY_CONFIG.MODULES.gastronomy.levels[periphery.gastronomy].satisfactionBonus +
    PERIPHERY_CONFIG.MODULES.fanShop.levels[periphery.fanShop].satisfactionBonus +
    PERIPHERY_CONFIG.MODULES.security.levels[periphery.security].satisfactionBonus;

  const stadiumCap = Math.max(1, s.standingCapacity + s.seatedCapacity + s.vipCapacity);
  const arrivalCap = getArrivalCapacity(periphery);
  const transitFrustrationRed =
    PERIPHERY_CONFIG.MODULES.transit.levels[periphery.transit].frustrationReduction;
  const shortfallRatio = stadiumCap > arrivalCap ? (stadiumCap - arrivalCap) / stadiumCap : 0;
  const arrivalPenalty = -Math.round(shortfallRatio * 28 * (1 - transitFrustrationRed));

  const sport = clamp(Math.round((club.targetMinRank - rank) * 2.2), -14, 14);
  const target = clamp(Math.round(54 + tickets + comfort + arrivalPenalty + sport), 10, 98);

  return {
    target,
    factors: {
      tickets,
      comfort,
      arrivalPenalty,
      sport,
    },
  };
}

export function startPeripheryUpgrade(state: GameState, module: PeripheryModuleKey): GameState {
  const club = state.clubs[state.userClubId];
  if (!club) return state;

  const periphery = getNormalizedPeriphery(club);
  const currentLevel = periphery[module];
  if (currentLevel >= 3) return state;

  const activeProjects = club.stadium.peripheryUpgrades ?? {};
  if (activeProjects[module]) return state;

  const targetLevel = (currentLevel + 1) as 1 | 2 | 3;
  const moduleCfg = PERIPHERY_CONFIG.MODULES[module];
  const levelCfg = moduleCfg.levels[targetLevel];
  if (club.balance < levelCfg.cost) return state;

  const booked = postFinance(state, {
    category: 'BAU',
    amount: -levelCfg.cost,
    label: `Umfeld-Ausbau: ${moduleCfg.shortTitle} Stufe ${targetLevel} (${levelCfg.name})`,
  });

  const updatedClub = booked.clubs[booked.userClubId];
  const project: PeripheryUpgradeProject = {
    module,
    targetLevel,
    label: `${moduleCfg.shortTitle}: ${levelCfg.name}`,
    weeksRemaining: levelCfg.buildWeeks,
    totalWeeks: levelCfg.buildWeeks,
  };

  return {
    ...booked,
    clubs: {
      ...booked.clubs,
      [updatedClub.id]: {
        ...updatedClub,
        stadium: {
          ...updatedClub.stadium,
          periphery,
          peripheryUpgrades: {
            ...(updatedClub.stadium.peripheryUpgrades ?? {}),
            [module]: project,
          },
        },
      },
    },
  };
}

export function appendChronicleEntry(
  chronicle: ChronicleEntry[] | undefined,
  entry: ChronicleEntry
): ChronicleEntry[] {
  const existing = chronicle ?? [];
  if (existing.some((c) => c.id === entry.id)) return existing;
  return [entry, ...existing].slice(0, EVENT_CONFIG.MAX_CHRONICLE_ENTRIES);
}

export function getAbsoluteWeek(season: number, weekIndex: number): number {
  return Math.max(0, (season - 1) * WEEKS_PER_SEASON + weekIndex);
}

export function isEventEligible(
  event: WeeklyEvent,
  state: GameState,
  context: { rank: number; avgMorale: number; absWeek: number }
): boolean {
  const lastWeek = state.eventCooldowns?.[event.id];
  if (lastWeek !== undefined && context.absWeek - lastWeek < EVENT_CONFIG.EVENT_COOLDOWN_WEEKS) {
    return false;
  }

  const cond = event.conditions;
  if (!cond) return true;

  const userClub = state.clubs[state.userClubId];
  if (!userClub) return false;
  const cal = state.calendar[state.weekIndex];
  const currentWeek = cal?.week ?? state.weekIndex + 1;

  if (cond.minWeek !== undefined && currentWeek < cond.minWeek) return false;
  if (cond.minRank !== undefined && context.rank < cond.minRank) return false;
  if (cond.maxRank !== undefined && context.rank > cond.maxRank) return false;
  if (cond.minBalance !== undefined && userClub.balance < cond.minBalance) return false;
  if (cond.maxBalance !== undefined && userClub.balance > cond.maxBalance) return false;
  if (cond.minTurfCondition !== undefined && userClub.stadium.turfCondition < cond.minTurfCondition) return false;
  if (cond.maxTurfCondition !== undefined && userClub.stadium.turfCondition > cond.maxTurfCondition) return false;
  if (cond.minBoardConfidence !== undefined && state.manager.boardConfidence < cond.minBoardConfidence) return false;
  if (cond.maxBoardConfidence !== undefined && state.manager.boardConfidence > cond.maxBoardConfidence) return false;
  if (cond.maxFanPopularity !== undefined && state.manager.fanPopularity > cond.maxFanPopularity) return false;
  if (cond.minMorale !== undefined && context.avgMorale < cond.minMorale) return false;
  if (cond.league !== undefined && userClub.league !== cond.league) return false;
  if (cond.calendarTypes && cal && !cond.calendarTypes.includes(cal.type)) return false;

  return true;
}

export function selectWeeklyEvent(state: GameState, rng: RNG = getRNG()): WeeklyEvent | null {
  const userClub = state.clubs[state.userClubId];
  if (!userClub) return null;

  const fixtures = userClub.league === 1 ? state.fixturesL1 : state.fixturesL2;
  const table = computeLeagueTable(state.clubs, fixtures, userClub.league === 2 ? 2 : 1);
  const rankIdx = table.findIndex((r) => r.clubId === userClub.id);
  const rank = rankIdx >= 0 ? rankIdx + 1 : 9;

  const squad = Object.values(state.players).filter((p) => p.clubId === userClub.id);
  const avgMorale =
    squad.length > 0 ? squad.reduce((s, p) => s + p.morale, 0) / squad.length : 70;
  const absWeek = getAbsoluteWeek(state.season, state.weekIndex);

  const eligible = WEEKLY_EVENTS_POOL.filter((ev) =>
    isEventEligible(ev, state, { rank, avgMorale, absWeek })
  );
  if (eligible.length === 0) return null;
  return rng.pick(eligible);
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
      gastroIncome: 0,
      merchIncome: 0,
      parkingIncome: 0,
      wagesExpense: 0,
      stadiumUpkeep: 0,
      stadiumUpgradeExpense: 0,
      peripheryBuildExpense: 0,
      peripheryUpkeepExpense: 0,
      fineExpense: 0,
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
    case 'GASTRO':
      currentEntry.gastroIncome = (currentEntry.gastroIncome ?? 0) + amt;
      break;
    case 'MERCH':
      currentEntry.merchIncome = (currentEntry.merchIncome ?? 0) + amt;
      break;
    case 'PARKING':
      currentEntry.parkingIncome = (currentEntry.parkingIncome ?? 0) + amt;
      break;
    case 'BAU':
      currentEntry.peripheryBuildExpense = (currentEntry.peripheryBuildExpense ?? 0) + Math.abs(amt);
      break;
    case 'UNTERHALT':
      currentEntry.peripheryUpkeepExpense = (currentEntry.peripheryUpkeepExpense ?? 0) + Math.abs(amt);
      break;
    case 'STRAFE':
      currentEntry.fineExpense = (currentEntry.fineExpense ?? 0) + Math.abs(amt);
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
  const playersByClub: Record<string, typeof userPlayers> = {};
  Object.values(nextPlayers).forEach((p) => {
    if (!p.clubId) return;
    if (!playersByClub[p.clubId]) playersByClub[p.clubId] = [];
    playersByClub[p.clubId].push(p);
  });

  Object.values(nextClubs).forEach((club) => {
    if (club.id === userClub.id || club.isAmateur) return;
    const cPlayers = playersByClub[club.id] ?? [];
    const refreshedClubPlayers = cPlayers.map((p) => {
      const up = { ...p };
      if (up.injuredWeeks > 0) up.injuredWeeks = Math.max(0, up.injuredWeeks - 1);
      up.freshness = clamp(up.freshness + 12, 45, 98);
      up.stamina = clamp(up.stamina + 1, 55, 95);
      nextPlayers[up.id] = up;
      return up;
    });
    const nextTurf =
      club.stadium.turfCondition < 60
        ? clamp(club.stadium.turfCondition + 8, 25, 95)
        : club.stadium.turfCondition;

    nextClubs[club.id] = {
      ...club,
      stadium: {
        ...club.stadium,
        turfCondition: nextTurf,
      },
      tactics: {
        ...autoPickLineup(refreshedClubPlayers, club.tactics.formation),
        mentality: club.tactics.mentality,
        effort: club.tactics.effort,
        offsideTrap: club.tactics.offsideTrap,
        pressing: club.tactics.pressing,
      },
    };
  });

  // 3. Stadium upgrade countdown, periphery build countdown & turf wear / winter recovery
  let nextChronicle = state.chronicle ?? [];
  const calSlot = state.calendar[state.weekIndex];
  const stadium = {
    ...userClub.stadium,
    periphery: getNormalizedPeriphery(userClub),
    peripheryUpgrades: { ...(userClub.stadium.peripheryUpgrades ?? {}) },
  };
  if (calSlot?.type === 'WINTERPAUSE') {
    stadium.turfCondition = clamp(
      stadium.turfCondition + (stadium.pitchHeating ? 5 : 3),
      20,
      100
    );
  } else {
    const wear = stadium.pitchHeating
      ? STADIUM_EFFECT_CONFIG.TURF_WEEKLY_WEAR_HEATING
      : STADIUM_EFFECT_CONFIG.TURF_WEEKLY_WEAR_NO_HEATING;
    stadium.turfCondition = clamp(stadium.turfCondition - wear, 20, 100);
  }

  if (stadium.activeUpgrade) {
    const rem = stadium.activeUpgrade.weeksRemaining - 1;
    if (rem <= 0) {
      const upId = stadium.activeUpgrade.id;
      const upLabel = stadium.activeUpgrade.label;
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
        title: `Bauarbeiten abgeschlossen: ${upLabel}`,
        body: `Die Erweiterung im ${stadium.name} ist ab sofort einsatzbereit.`,
        important: true,
      });
      nextChronicle = appendChronicleEntry(nextChronicle, {
        id: `chr_stad_${state.season}_${currentWeek}_${upId}`,
        season: state.season,
        week: currentWeek,
        type: 'STADIUM',
        title: `Stadionausbau: ${upLabel}`,
        description: `Die Bauarbeiten im ${stadium.name} wurden erfolgreich abgeschlossen.`,
      });
      stadium.activeUpgrade = null;
    } else {
      stadium.activeUpgrade = {
        ...stadium.activeUpgrade,
        weeksRemaining: rem,
      };
    }
  }

  // Periphery background construction countdowns
  (Object.keys(stadium.peripheryUpgrades) as PeripheryModuleKey[]).forEach((modKey) => {
    const project = stadium.peripheryUpgrades?.[modKey];
    if (!project) return;
    const rem = project.weeksRemaining - 1;
    if (rem <= 0) {
      stadium.periphery = {
        ...stadium.periphery,
        [modKey]: project.targetLevel,
      };
      delete stadium.peripheryUpgrades[modKey];
      newNews.unshift({
        id: `news_peri_${modKey}_${Date.now()}`,
        season: state.season,
        week: currentWeek,
        category: 'VEREIN',
        title: `Umfeld-Projekt fertiggestellt: ${project.label}`,
        body: `Der Ausbau rund um das ${stadium.name} (${project.label}, Stufe ${project.targetLevel}) ist ab sofort geöffnet.`,
        important: true,
      });
      nextChronicle = appendChronicleEntry(nextChronicle, {
        id: `chr_peri_s${state.season}_w${currentWeek}_${modKey}_${project.targetLevel}`,
        season: state.season,
        week: currentWeek,
        type: 'STADIUM',
        title: `Stadion-Umfeld: ${project.label}`,
        description: `Ausbaustufe ${project.targetLevel}/3 im Umfeld von ${stadium.name} wurde eröffnet.`,
      });
    } else {
      stadium.peripheryUpgrades[modKey] = {
        ...project,
        weeksRemaining: rem,
      };
    }
  });

  userClub.stadium = stadium;
  nextClubs[userClub.id] = userClub;

  // 4. Advance Youth Academy scouting & talent development
  const nextYouthAcademy = advanceYouthAcademyWeek({
    ...state,
    clubs: nextClubs,
  });

  // Compute current league rank & fan satisfaction before weekly periphery merch / popularity effects
  const userLeagueFixtures = userClub.league === 1 ? state.fixturesL1 : state.fixturesL2;
  const userLeagueTable = computeLeagueTable(nextClubs, userLeagueFixtures, userClub.league === 2 ? 2 : 1);
  const rankIdx = userLeagueTable.findIndex((r) => r.clubId === userClub.id);
  const currentRank = rankIdx >= 0 ? rankIdx + 1 : 9;
  const satDetails = computeFanSatisfactionDetails(userClub, currentRank);
  const prevSatisfaction = userClub.fanSatisfaction ?? PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION;
  const nextFanSatisfaction = clamp(Math.round(prevSatisfaction * 0.72 + satDetails.target * 0.28), 0, 100);
  userClub.fanSatisfaction = nextFanSatisfaction;
  nextClubs[userClub.id] = userClub;

  // 5. Weekly Sponsor, Wage, Upkeep, Periphery Upkeep & Merch Ledger via postFinance
  const wagesExpense = userPlayers.reduce((sum, p) => sum + p.salary, 0);
  const stadiumUpkeep = Math.round(
    (stadium.standingCapacity * 0.4 + stadium.seatedCapacity * 0.8 + stadium.vipCapacity * 3.5) * 1.1
  );
  const peripheryUpkeep = getPeripheryWeeklyUpkeep(stadium.periphery);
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

  if (peripheryUpkeep > 0) {
    curState = postFinance(curState, {
      category: 'UNTERHALT',
      amount: -peripheryUpkeep,
      label: 'Stadion-Umfeld Unterhalt (Parken, ÖPNV, Gastro, Sicherheit)',
    });
  }

  const fanShopLvl = stadium.periphery.fanShop;
  const weeklyBaseMerch = PERIPHERY_CONFIG.MODULES.fanShop.levels[fanShopLvl].weeklyBaseIncome;
  if (weeklyBaseMerch > 0) {
    const sportMult = clamp(1.22 - (currentRank - 1) * 0.025 + (userClub.reputation - 60) * 0.005, 0.72, 1.48);
    const fanBaseMult = 0.75 + (curState.manager.fanPopularity / 100) * 0.5;
    const satSpendMult = getSatisfactionSpendMultiplier(nextFanSatisfaction);
    const weeklyMerchIncome = Math.round(weeklyBaseMerch * sportMult * fanBaseMult * satSpendMult);
    if (weeklyMerchIncome > 0) {
      curState = postFinance(curState, {
        category: 'MERCH',
        amount: weeklyMerchIncome,
        label: `Fanshop-Wochenumsatz (${PERIPHERY_CONFIG.MODULES.fanShop.levels[fanShopLvl].name})`,
      });
    }
  }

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
  const fanPopSatisfactionDelta =
    nextFanSatisfaction >= 80 ? 1 : nextFanSatisfaction <= 30 ? -1 : 0;
  const fanPop = clamp(curState.manager.fanPopularity + fanPopSatisfactionDelta, 0, 100);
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

  // 6. Pick a weekly event using conditions and 6-week cooldown
  const absWeek = getAbsoluteWeek(curState.season, curState.weekIndex);
  const preEventState: GameState = {
    ...curState,
    clubs: {
      ...curState.clubs,
      [activeClub.id]: activeClub,
    },
    manager: {
      ...curState.manager,
      boardConfidence: boardConf,
      fanPopularity: fanPop,
      fired: insolvencyDismissed || curState.manager.fired,
    },
  };
  const pendingEvent =
    !insolvencyDismissed && rng.rand() < EVENT_CONFIG.WEEKLY_EVENT_CHANCE
      ? selectWeeklyEvent(preEventState, rng)
      : null;

  const nextCooldowns = { ...(curState.eventCooldowns ?? {}) };
  if (pendingEvent) {
    nextCooldowns[pendingEvent.id] = absWeek;
  }

  let nextState: GameState = {
    ...preEventState,
    phase: insolvencyDismissed ? 'DISMISSED' : curState.phase,
    news: newNews.slice(0, 60),
    pendingEvent,
    eventCooldowns: nextCooldowns,
    chronicle: nextChronicle,
    sponsorOffers,
  };

  // 7. Run AI transfers during Sommer/Winter windows and always enforce AI squad limits (18–28, valid positions)
  if (!insolvencyDismissed) {
    nextState = isTransferWindowOpen(nextState)
      ? processAiTransfers(nextState, rng)
      : enforceAiSquadLimits(nextState, rng);
  }

  return nextState;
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
      turfCondition: clamp(updatedClub.stadium.turfCondition + eff.turfCondition, 20, 100),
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
  const eventTitle = state.pendingEvent?.title ?? 'Vereinsmeldung';
  const newsItem: NewsItem = {
    id: `news_ev_${Date.now()}_${rng.rand().toString(36).slice(2, 6)}`,
    season: state.season,
    week: currentWeek,
    category: 'VEREIN',
    title: eventTitle,
    body: eff.responseText,
  };

  const impacts: string[] = [];
  if (eff.balance) impacts.push(`${eff.balance > 0 ? '+' : ''}${eff.balance.toLocaleString('de-DE')} €`);
  if (eff.boardConfidence) impacts.push(`Vorstand ${eff.boardConfidence > 0 ? '+' : ''}${eff.boardConfidence}`);
  if (eff.fanPopularity) impacts.push(`Fans ${eff.fanPopularity > 0 ? '+' : ''}${eff.fanPopularity}`);
  if (eff.morale) impacts.push(`Moral ${eff.morale > 0 ? '+' : ''}${eff.morale}`);
  if (eff.freshness) impacts.push(`Frische ${eff.freshness > 0 ? '+' : ''}${eff.freshness}`);
  if (eff.turfCondition) impacts.push(`Rasen ${eff.turfCondition > 0 ? '+' : ''}${eff.turfCondition}%`);

  const nextCooldowns = { ...(stateAfterFinance.eventCooldowns ?? {}) };
  if (state.pendingEvent?.id) {
    nextCooldowns[state.pendingEvent.id] = getAbsoluteWeek(state.season, state.weekIndex);
  }

  const nextChronicle = appendChronicleEntry(stateAfterFinance.chronicle, {
    id: `chr_ev_s${state.season}_w${currentWeek}_${state.pendingEvent?.id ?? Date.now()}`,
    season: state.season,
    week: currentWeek,
    type: 'EVENT',
    title: eventTitle,
    description: `${option.label} — ${eff.responseText}`,
    impactSummary: impacts.length > 0 ? impacts.join(' · ') : undefined,
  });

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
      eventCooldowns: nextCooldowns,
      chronicle: nextChronicle,
      news: [newsItem, ...stateAfterFinance.news].slice(0, 60),
    },
    responseText: eff.responseText,
  };
}

export function repairStadiumTurf(state: GameState): GameState {
  const club = state.clubs[state.userClubId];
  const cost = STADIUM_EFFECT_CONFIG.TURF_REPAIR_COST;
  if (!club || club.balance < cost || club.stadium.turfCondition >= 100) return state;

  const booked = postFinance(state, {
    category: 'STADIUM_UPKEEP',
    amount: -cost,
    label: 'Rasenpflege & Tiefenbelüftung',
  });
  const updatedClub = booked.clubs[booked.userClubId];
  const currentWeek = booked.calendar[booked.weekIndex]?.week ?? booked.weekIndex + 1;

  return {
    ...booked,
    clubs: {
      ...booked.clubs,
      [updatedClub.id]: {
        ...updatedClub,
        stadium: {
          ...updatedClub.stadium,
          turfCondition: 100,
        },
      },
    },
    chronicle: appendChronicleEntry(booked.chronicle, {
      id: `chr_turf_s${booked.season}_w${currentWeek}_${Date.now()}`,
      season: booked.season,
      week: currentWeek,
      type: 'STADIUM',
      title: `Rasenerneuerung im ${updatedClub.stadium.name}`,
      description: `Der Stadionrasen wurde für ${cost.toLocaleString('de-DE')} € komplett regeneriert (100 %).`,
      impactSummary: `-${cost.toLocaleString('de-DE')} € · Rasen 100 %`,
    }),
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

export interface IncidentRiskEvaluation {
  probability: number;
  securityLevel: PeripheryLevel;
  securityMultiplier: number;
  riskLabel: 'Gering' | 'Mittel' | 'Erhöht';
  factors: {
    base: number;
    securityDiscount: number;
    satisfactionImpact: number;
    blowoutLossImpact: number;
    knockoutImpact: number;
  };
}

export function calculateMatchIncidentRisk(
  club: Club,
  isHome: boolean,
  isKnockout = false,
  goalDiff = 0
): IncidentRiskEvaluation {
  const base = isHome
    ? DISCIPLINARY_CONFIG.BASE_INCIDENT_PROB_HOME
    : DISCIPLINARY_CONFIG.BASE_INCIDENT_PROB_AWAY;

  const periphery = getNormalizedPeriphery(club);
  const sec = periphery.security;
  const secMult = DISCIPLINARY_CONFIG.SECURITY_RISK_MULTIPLIER[sec];

  const sat = clamp(club.fanSatisfaction ?? PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION, 0, 100);
  let satisfactionImpact = 0;
  if (sat < DISCIPLINARY_CONFIG.SATISFACTION_FRUSTRATION_THRESHOLD) {
    satisfactionImpact = (DISCIPLINARY_CONFIG.SATISFACTION_FRUSTRATION_THRESHOLD - sat) * 0.0008;
  } else if (sat > 75) {
    satisfactionImpact = -(sat - 75) * 0.0003;
  }

  const blowoutLossImpact = goalDiff <= -3 ? DISCIPLINARY_CONFIG.BLOWOUT_LOSS_RISK_BONUS : 0;
  const knockoutImpact = isKnockout ? DISCIPLINARY_CONFIG.KNOCKOUT_RISK_BONUS : 0;

  const rawProb = (base + satisfactionImpact + blowoutLossImpact + knockoutImpact) * secMult;
  const probability = Number(clamp(rawProb, 0.002, 0.16).toFixed(4));
  const riskLabel: IncidentRiskEvaluation['riskLabel'] =
    probability > 0.035 ? 'Erhöht' : probability > 0.018 ? 'Mittel' : 'Gering';

  return {
    probability,
    securityLevel: sec,
    securityMultiplier: secMult,
    riskLabel,
    factors: {
      base,
      securityDiscount: Number((1 - secMult).toFixed(2)),
      satisfactionImpact: Number(satisfactionImpact.toFixed(4)),
      blowoutLossImpact,
      knockoutImpact,
    },
  };
}

export function generateDisciplinaryCase(
  club: Club,
  isHome: boolean,
  season: number,
  week: number,
  rng: RNG = getRNG()
): DisciplinaryCase {
  const group = rng.pick([...DISCIPLINARY_CONFIG.FICTIONAL_GROUPS]);
  const roll = rng.rand();
  let severity: IncidentSeverity = 'LEICHT';
  let incidentType: DisciplinaryCase['incidentType'] = 'PYRO';

  if (roll < 0.6) {
    severity = 'LEICHT';
    incidentType = rng.rand() < 0.65 ? 'PYRO' : 'WURF';
  } else if (roll < 0.88) {
    severity = 'MITTEL';
    incidentType = rng.rand() < 0.5 ? 'KRAWALL' : 'PLATZSTURM';
  } else {
    severity = 'SCHWER';
    incidentType = rng.rand() < 0.6 ? 'KRAWALL' : 'PLATZSTURM';
  }

  const fineRange = DISCIPLINARY_CONFIG.FINES[severity];
  const fine = Math.round((fineRange.min + rng.rand() * (fineRange.max - fineRange.min)) / 1000) * 1000;

  let sanctionType: SanctionType = 'GELDSTRAFE';
  let matchesRemaining = 0;

  const pastCases = club.disciplinaryHistory ?? [];
  const repeatCount = pastCases.filter((c) => c.severity === 'SCHWER' || c.severity === 'MITTEL').length;

  if (severity === 'LEICHT') {
    sanctionType = 'GELDSTRAFE';
  } else if (severity === 'MITTEL') {
    if (repeatCount >= 1 && rng.rand() < 0.45) {
      sanctionType = 'TEILAUSSCHLUSS';
      matchesRemaining = DISCIPLINARY_CONFIG.PARTIAL_CLOSURE_MATCHES;
    } else {
      sanctionType = 'GELDSTRAFE';
    }
  } else {
    // SCHWER
    if (repeatCount >= 2 && rng.rand() < 0.35) {
      sanctionType = rng.rand() < 0.5 ? 'GEISTERSPIEL' : 'POKAL_AUSSCHLUSS';
      matchesRemaining = sanctionType === 'GEISTERSPIEL' ? DISCIPLINARY_CONFIG.GHOST_MATCH_MATCHES : 0;
    } else {
      sanctionType = 'TEILAUSSCHLUSS';
      matchesRemaining = DISCIPLINARY_CONFIG.PARTIAL_CLOSURE_MATCHES;
    }
  }

  const titles: Record<DisciplinaryCase['incidentType'], string> = {
    PYRO: `DFB-Sportgericht: Pyrotechnik im ${isHome ? 'Heimblock' : 'Gästeblock'}`,
    KRAWALL: `Verbandsstrafe: Schwere Auseinandersetzungen im Stadionumfeld`,
    PLATZSTURM: `Sicherheitsverstoß: Platzsturm & Spielunterbrechung`,
    WURF: `Urteil: Wurfgeschosse auf Spielfeld und Schiedsrichtergespann`,
  };

  const descriptions: Record<DisciplinaryCase['incidentType'], string> = {
    PYRO: `Im Bereich der Gruppierung „${group}“ wurden verbotene pyrotechnische Gegenstände entzündet. Das Sportgericht verhängt eine Geldstrafe von ${fine.toLocaleString('de-DE')} €.`,
    KRAWALL: `Nach Schlusspfiff kam es zu gewaltsamen Krawallen der Gruppierung „${group}“ mit Ordnungskräften. Das Verbandssportgericht sanktioniert das Fehlverhalten mit ${fine.toLocaleString('de-DE')} € Geldstrafe${sanctionType === 'TEILAUSSCHLUSS' ? ' und einem Teilausschluss der Stehtribüne für 2 Heimspiele' : ''}.`,
    PLATZSTURM: `Mehrere Personen aus dem Block von „${group}“ verschafften sich gewaltsam Zugang zum Innenraum. Das Sportgericht verhängt ${fine.toLocaleString('de-DE')} € Geldstrafe${sanctionType === 'GEISTERSPIEL' ? ' sowie 1 Geisterspiel' : sanctionType === 'TEILAUSSCHLUSS' ? ' und Teilausschluss' : ''}.`,
    WURF: `Aus dem Fanblock von „${group}“ flogen Gegenstände in Richtung der Trainerbank. Der Kontrollausschuss des Verbandes ahndet den Vorfall mit einer Geldbuße von ${fine.toLocaleString('de-DE')} €.`,
  };

  return {
    id: `disc_${season}_w${week}_${Date.now()}_${rng.rand().toString(36).slice(2, 6)}`,
    season,
    week,
    title: titles[incidentType],
    incidentType,
    groupName: group,
    severity,
    fine,
    sanctionType,
    matchesRemaining,
    appealStatus: 'PENDING',
    description: descriptions[incidentType],
    isHome,
  };
}

export function resolveDisciplinaryDecision(
  state: GameState,
  action: 'ACCEPT' | 'APPEAL' | 'PREVENTION',
  rng: RNG = getRNG()
): { nextState: GameState; resultText: string } {
  const cCase = state.pendingDisciplinary;
  if (!cCase) return { nextState: state, resultText: '' };

  const club = state.clubs[state.userClubId];
  if (!club) return { nextState: state, resultText: '' };

  const currentSanctions = club.activeSanctions ?? {
    partialClosureMatchesRemaining: 0,
    partialClosureCapacityPercent: 0,
    ghostMatchesRemaining: 0,
    pokalBannedNextSeason: false,
    sponsorPenaltyApplied: false,
  };

  let curState = state;
  let resultText = '';
  const updatedCase = { ...cCase };
  const nextSanctions = { ...currentSanctions };

  if (action === 'ACCEPT') {
    curState = postFinance(curState, {
      category: 'STRAFE',
      amount: -cCase.fine,
      label: `Verbandsstrafe DFB-Sportgericht (${cCase.title})`,
    });

    if (cCase.sanctionType === 'TEILAUSSCHLUSS') {
      nextSanctions.partialClosureMatchesRemaining = Math.max(
        nextSanctions.partialClosureMatchesRemaining,
        cCase.matchesRemaining ?? DISCIPLINARY_CONFIG.PARTIAL_CLOSURE_MATCHES
      );
      nextSanctions.partialClosureCapacityPercent = Math.round(
        DISCIPLINARY_CONFIG.PARTIAL_CLOSURE_CAPACITY_FACTOR * 100
      );
    } else if (cCase.sanctionType === 'GEISTERSPIEL') {
      nextSanctions.ghostMatchesRemaining = Math.max(
        nextSanctions.ghostMatchesRemaining,
        cCase.matchesRemaining ?? DISCIPLINARY_CONFIG.GHOST_MATCH_MATCHES
      );
    } else if (cCase.sanctionType === 'POKAL_AUSSCHLUSS') {
      nextSanctions.pokalBannedNextSeason = true;
    }

    updatedCase.appealStatus = 'ACCEPTED';
    resultText = `Urteil akzeptiert: Die Geldstrafe von ${cCase.fine.toLocaleString('de-DE')} € wurde beglichen.${
      cCase.sanctionType === 'TEILAUSSCHLUSS'
        ? ' Die Tribünen-Teilsperre greift für die nächsten 2 Heimspiele (-35% Kapazität).'
        : cCase.sanctionType === 'GEISTERSPIEL'
        ? ' Das nächste Heimspiel findet unter vollständigem Ausschluss der Öffentlichkeit (Geisterspiel) statt.'
        : cCase.sanctionType === 'POKAL_AUSSCHLUSS'
        ? ' Der Verein ist für die kommende Saison vom DFB-Pokal ausgeschlossen.'
        : ''
    }`;
  } else if (action === 'APPEAL') {
    curState = postFinance(curState, {
      category: 'STRAFE',
      amount: -DISCIPLINARY_CONFIG.APPEAL_COST,
      label: `Einspruchs- & Verfahrenskosten beim Bundesgericht`,
    });

    const isSuccess = rng.rand() < DISCIPLINARY_CONFIG.APPEAL_SUCCESS_PROB;
    if (isSuccess) {
      const reducedFine = Math.round(cCase.fine * 0.5);
      curState = postFinance(curState, {
        category: 'STRAFE',
        amount: -reducedFine,
        label: `Reduzierte Verbandsstrafe nach erfolgreichem Einspruch`,
      });
      if (cCase.sanctionType === 'TEILAUSSCHLUSS') {
        nextSanctions.partialClosureMatchesRemaining = Math.max(
          nextSanctions.partialClosureMatchesRemaining,
          1
        );
        nextSanctions.partialClosureCapacityPercent = 20;
      } else if (cCase.sanctionType === 'GEISTERSPIEL') {
        nextSanctions.ghostMatchesRemaining = 0;
        nextSanctions.partialClosureMatchesRemaining = 1;
        nextSanctions.partialClosureCapacityPercent = 35;
      }
      updatedCase.fine = reducedFine;
      updatedCase.appealStatus = 'APPEALED_SUCCESS';
      resultText = `Einspruch erfolgreich! Das Sportgericht mildert die Strafe auf ${reducedFine.toLocaleString('de-DE')} €.${
        cCase.sanctionType !== 'GELDSTRAFE' ? ' Die Zuschauersperre wurde zur Bewährung abgemildert.' : ''
      }`;
    } else {
      curState = postFinance(curState, {
        category: 'STRAFE',
        amount: -cCase.fine,
        label: `Bestätigte Verbandsstrafe nach abgewiesenem Einspruch`,
      });
      if (cCase.sanctionType === 'TEILAUSSCHLUSS') {
        nextSanctions.partialClosureMatchesRemaining = Math.max(
          nextSanctions.partialClosureMatchesRemaining,
          cCase.matchesRemaining ?? DISCIPLINARY_CONFIG.PARTIAL_CLOSURE_MATCHES
        );
        nextSanctions.partialClosureCapacityPercent = Math.round(
          DISCIPLINARY_CONFIG.PARTIAL_CLOSURE_CAPACITY_FACTOR * 100
        );
      } else if (cCase.sanctionType === 'GEISTERSPIEL') {
        nextSanctions.ghostMatchesRemaining = Math.max(
          nextSanctions.ghostMatchesRemaining,
          cCase.matchesRemaining ?? DISCIPLINARY_CONFIG.GHOST_MATCH_MATCHES
        );
      } else if (cCase.sanctionType === 'POKAL_AUSSCHLUSS') {
        nextSanctions.pokalBannedNextSeason = true;
      }
      updatedCase.appealStatus = 'APPEALED_FAILED';
      resultText = `Einspruch abgewiesen! Die Verbandsinstanz bestätigt das Urteil vollumfänglich. Strafe (${cCase.fine.toLocaleString('de-DE')} €) plus Verfahrenskosten fällig.`;
    }
  } else if (action === 'PREVENTION') {
    curState = postFinance(curState, {
      category: 'STRAFE',
      amount: -DISCIPLINARY_CONFIG.PREVENTION_COST,
      label: `Sofortprogramm Fan-Dialog & Deeskalations-Schulung`,
    });
    curState = postFinance(curState, {
      category: 'STRAFE',
      amount: -cCase.fine,
      label: `Verbandsstrafe (beglichen im Rahmen des Präventionspakets)`,
    });
    if (cCase.sanctionType === 'TEILAUSSCHLUSS') {
      nextSanctions.partialClosureMatchesRemaining = Math.max(
        nextSanctions.partialClosureMatchesRemaining,
        1
      );
      nextSanctions.partialClosureCapacityPercent = 20;
    }
    updatedCase.appealStatus = 'PREVENTED';
    resultText = `Präventionsprogramm verabschiedet: Runder Tisch mit Fangruppen einberufen. Vorstand (+4) und Fans (+4) honorieren die Initiative, der Teilausschluss wird vom Verband auf 1 Spiel verkürzt.`;
  }

  const updatedClub: Club = {
    ...curState.clubs[curState.userClubId],
    activeSanctions: nextSanctions,
    disciplinaryHistory: [updatedCase, ...(curState.clubs[curState.userClubId].disciplinaryHistory ?? [])].slice(0, 40),
    fanSatisfaction: clamp(
      (curState.clubs[curState.userClubId].fanSatisfaction ?? 65) +
        (action === 'PREVENTION' ? 4 : action === 'APPEAL' ? 1 : -2),
      0,
      100
    ),
  };

  const currentWeek = curState.calendar[curState.weekIndex]?.week ?? curState.weekIndex + 1;
  const nextChronicle = appendChronicleEntry(curState.chronicle, {
    id: `chr_sanction_${curState.season}_${currentWeek}_${Date.now()}`,
    season: curState.season,
    week: currentWeek,
    type: 'SANCTION',
    title: cCase.title,
    description: resultText,
    impactSummary: `-${cCase.fine.toLocaleString('de-DE')} € · ${cCase.sanctionType}`,
  });

  const nextManager = {
    ...curState.manager,
    boardConfidence: clamp(
      curState.manager.boardConfidence + (action === 'PREVENTION' ? 4 : action === 'ACCEPT' ? 0 : -2),
      0,
      100
    ),
    fanPopularity: clamp(
      curState.manager.fanPopularity + (action === 'PREVENTION' ? 4 : action === 'APPEAL' ? 2 : -2),
      0,
      100
    ),
  };

  return {
    nextState: {
      ...curState,
      clubs: {
        ...curState.clubs,
        [updatedClub.id]: updatedClub,
      },
      manager: nextManager,
      chronicle: nextChronicle,
      pendingDisciplinary: null,
      news: [
        {
          id: `news_disc_${Date.now()}`,
          season: curState.season,
          week: currentWeek,
          category: 'VEREIN' as const,
          title: `Sportgerichtsurteil vollstreckt`,
          body: resultText,
          important: true,
        },
        ...curState.news,
      ].slice(0, 60),
    },
    resultText,
  };
}
