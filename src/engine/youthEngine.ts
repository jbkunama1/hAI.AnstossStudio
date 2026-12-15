import {
  calculateMarketValue,
  calculateWeeklySalary,
  generatePlayer,
} from '../data/database';
import {
  Club,
  GameState,
  Player,
  Position,
  ScoutingRegion,
  YouthAcademyState,
  YouthProspect,
} from '../types/game';
import { postFinance } from './weeklyEngine';

const POSITIONS: Position[] = ['TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function getYouthCapacity(academyLevel: 1 | 2 | 3): number {
  return academyLevel === 3 ? 10 : academyLevel === 2 ? 8 : 6;
}

export const SCOUTING_MISSIONS: Record<
  ScoutingRegion,
  {
    label: string;
    cost: number;
    count: number;
    minTalent: number;
    maxTalent: number;
    desc: string;
  }
> = {
  REGIONAL: {
    label: 'Regionale Sichtung',
    cost: 35000,
    count: 1,
    minTalent: 2,
    maxTalent: 4,
    desc: 'Beobachtet U17/U19-Turniere im Umkreis. Findet 1 solides Talent aus der Region.',
  },
  BUNDESWEIT: {
    label: 'Bundesweites Scouting',
    cost: 95000,
    count: 2,
    minTalent: 3,
    maxTalent: 5,
    desc: 'Entsendet Scouts zu Nachwuchs-Leistungszentren. Entdeckt 2 Talente mit hohem Potenzial.',
  },
  EUROPA: {
    label: 'Internationale Sichtung',
    cost: 210000,
    count: 2,
    minTalent: 4,
    maxTalent: 5,
    desc: 'Top-Sichtung bei europäischen Jugendturnieren. Hohe Chance auf Ausnahme-Talente (4–5/5).',
  },
};

export function createYouthProspect(
  club: Club,
  minTalent = 2,
  maxTalent = 5,
  initialScouting = 45,
  intlBias = false
): YouthProspect {
  const pos = POSITIONS[Math.floor(Math.random() * POSITIONS.length)];
  const age = Math.random() < 0.28 ? 16 : Math.random() < 0.68 ? 17 : 18;
  const levelBonus = club.stadium.youthAcademyLevel === 3 ? 1 : club.stadium.youthAcademyLevel === 2 ? 0.5 : 0;
  const baseStr = (club.league === 1 ? 4.2 : 3.4) + levelBonus + (age - 16) * 0.65;
  const sample = generatePlayer(null, pos, baseStr, age);

  const talent = clamp(
    Math.floor(minTalent + Math.random() * (maxTalent - minTalent + 1)),
    2,
    5
  );
  const currentStrength = clamp(sample.strength, 2, 7);
  const potentialStrength = clamp(
    currentStrength + talent + (age === 16 ? 2 : 1) + Math.floor(Math.random() * 2),
    6,
    12
  );

  const nationalities = ['AT', 'CH', 'NL', 'FR', 'DK', 'HR', 'ES'];
  const nationality = intlBias && Math.random() < 0.65
    ? nationalities[Math.floor(Math.random() * nationalities.length)]
    : sample.nationality;

  return {
    id: `yp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    firstName: sample.firstName,
    lastName: sample.lastName,
    age,
    nationality,
    position: pos,
    secondaryPosition: sample.secondaryPosition,
    currentStrength,
    talent,
    potentialStrength,
    specialAbility: sample.specialAbility,
    scoutingProgress: clamp(initialScouting + Math.floor(Math.random() * 20), 25, 100),
    weeksInAcademy: 0,
  };
}

export function createInitialYouthAcademy(club: Club): YouthAcademyState {
  const initialCount = club.stadium.youthAcademyLevel === 3 ? 5 : club.stadium.youthAcademyLevel === 2 ? 4 : 3;
  const prospects: YouthProspect[] = [];
  for (let i = 0; i < initialCount; i++) {
    prospects.push(
      createYouthProspect(
        club,
        2,
        club.stadium.youthAcademyLevel >= 2 ? 5 : 4,
        i === 0 ? 100 : 40 + i * 15
      )
    );
  }
  return {
    prospects,
    activeScoutingId: prospects[1]?.id ?? null,
    totalPromoted: 0,
  };
}

export function runScoutingMission(state: GameState, region: ScoutingRegion): GameState {
  const cfg = SCOUTING_MISSIONS[region];
  const club = state.clubs[state.userClubId];
  const academy = state.youthAcademy ?? createInitialYouthAcademy(club);
  const cap = getYouthCapacity(club.stadium.youthAcademyLevel);

  if (club.balance < cfg.cost || academy.prospects.length >= cap) {
    return state;
  }

  const slotsLeft = cap - academy.prospects.length;
  const toAdd = Math.min(cfg.count, slotsLeft);
  const newProspects: YouthProspect[] = [];

  for (let i = 0; i < toAdd; i++) {
    newProspects.push(
      createYouthProspect(
        club,
        cfg.minTalent,
        cfg.maxTalent,
        region === 'EUROPA' ? 35 : 45,
        region === 'EUROPA'
      )
    );
  }

  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;
  const names = newProspects.map((p) => `${p.firstName} ${p.lastName} (${p.position})`).join(', ');

  const stateAfterFinance = postFinance(state, {
    category: 'YOUTH',
    amount: -cfg.cost,
    label: `Jugend-Scouting (${cfg.label})`,
  });

  return {
    ...stateAfterFinance,
    youthAcademy: {
      ...academy,
      prospects: [...newProspects, ...academy.prospects],
      activeScoutingId: academy.activeScoutingId ?? newProspects[0]?.id ?? null,
    },
    news: [
      {
        id: `news_scout_${Date.now()}`,
        season: state.season,
        week: currentWeek,
        category: 'VEREIN' as const,
        title: `Jugend-Scouting (${cfg.label})`,
        body: `Ihre Scouts haben neue Talente für das Leistungszentrum gesichtet: ${names}.`,
      },
      ...stateAfterFinance.news,
    ].slice(0, 60),
  };
}

export function boostProspectScouting(state: GameState, prospectId: string): GameState {
  const club = state.clubs[state.userClubId];
  const academy = state.youthAcademy;
  if (!academy || club.balance < 15000) return state;

  const target = academy.prospects.find((p) => p.id === prospectId);
  if (!target || target.scoutingProgress >= 100) return state;

  const updatedProspects = academy.prospects.map((p) =>
    p.id === prospectId ? { ...p, scoutingProgress: Math.min(100, p.scoutingProgress + 45) } : p
  );

  const stateAfterFinance = postFinance(state, {
    category: 'YOUTH',
    amount: -15000,
    label: `Scouting-Gutachten (${target.firstName} ${target.lastName})`,
  });

  return {
    ...stateAfterFinance,
    youthAcademy: {
      ...academy,
      prospects: updatedProspects,
    },
  };
}

export function setActiveScoutTarget(state: GameState, prospectId: string | null): GameState {
  if (!state.youthAcademy) return state;
  return {
    ...state,
    youthAcademy: {
      ...state.youthAcademy,
      activeScoutingId: prospectId,
    },
  };
}

export function releaseYouthProspect(state: GameState, prospectId: string): GameState {
  if (!state.youthAcademy) return state;
  return {
    ...state,
    youthAcademy: {
      ...state.youthAcademy,
      prospects: state.youthAcademy.prospects.filter((p) => p.id !== prospectId),
      activeScoutingId: state.youthAcademy.activeScoutingId === prospectId ? null : state.youthAcademy.activeScoutingId,
    },
  };
}

export function promoteYouthProspect(state: GameState, prospectId: string): GameState {
  const club = state.clubs[state.userClubId];
  const academy = state.youthAcademy;
  if (!academy) return state;

  const prospect = academy.prospects.find((p) => p.id === prospectId);
  if (!prospect || prospect.age < 17) return state;

  const currentSquadCount = Object.values(state.players).filter((p) => p.clubId === club.id).length;
  if (currentSquadCount >= 28) return state;

  const marketValue = calculateMarketValue(prospect.currentStrength, prospect.age, prospect.talent, prospect.position);
  const rookieSalary = Math.max(2500, Math.round(calculateWeeklySalary(prospect.currentStrength, marketValue) * 0.65 / 500) * 500);

  const newPro: Player = {
    id: `pl_nlz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    firstName: prospect.firstName,
    lastName: prospect.lastName,
    age: prospect.age,
    nationality: prospect.nationality,
    position: prospect.position,
    secondaryPosition: prospect.secondaryPosition,
    strength: prospect.currentStrength,
    form: 6,
    stamina: 78,
    freshness: 92,
    morale: 86,
    talent: prospect.talent,
    salary: rookieSalary,
    contractYears: 3,
    marketValue,
    specialAbility: prospect.specialAbility,
    injuredWeeks: 0,
    suspendedMatches: 0,
    yellowCards: 0,
    redCards: 0,
    seasonGoals: 0,
    seasonAssists: 0,
    seasonMatches: 0,
    ratingSum: 0,
    ratingCount: 0,
    clubId: club.id,
    onTransferList: false,
    askingPrice: marketValue,
  };

  const remaining = academy.prospects.filter((p) => p.id !== prospectId);
  const currentWeek = state.calendar[state.weekIndex]?.week ?? state.weekIndex + 1;

  return {
    ...state,
    players: {
      ...state.players,
      [newPro.id]: newPro,
    },
    youthAcademy: {
      prospects: remaining,
      activeScoutingId:
        academy.activeScoutingId === prospectId ? remaining[0]?.id ?? null : academy.activeScoutingId,
      totalPromoted: academy.totalPromoted + 1,
    },
    news: [
      {
        id: `news_promo_${Date.now()}`,
        season: state.season,
        week: currentWeek,
        category: 'VEREIN' as const,
        title: `Profivertrag aus dem NLZ: ${newPro.firstName} ${newPro.lastName}`,
        body: `Eigengewächs ${newPro.firstName} ${newPro.lastName} (${newPro.position}, Stärke ${newPro.strength}, Talent ${newPro.talent}/5) rückt fest in den Profikader auf.`,
        important: true,
      },
      ...state.news,
    ].slice(0, 60),
  };
}

export function advanceYouthAcademyWeek(state: GameState): YouthAcademyState {
  const club = state.clubs[state.userClubId];
  const academy = state.youthAcademy ?? createInitialYouthAcademy(club);
  const scoutSpeed = club.stadium.youthAcademyLevel === 3 ? 45 : club.stadium.youthAcademyLevel === 2 ? 35 : 28;
  const growthChanceBase = club.stadium.youthAcademyLevel === 3 ? 0.08 : club.stadium.youthAcademyLevel === 2 ? 0.05 : 0.03;

  const updatedProspects = academy.prospects.map((p) => {
    const isTarget = academy.activeScoutingId === p.id;
    const nextProgress = Math.min(100, p.scoutingProgress + (isTarget ? scoutSpeed : 8));
    const nextWeeks = p.weeksInAcademy + 1;
    let nextStr = p.currentStrength;

    if (nextStr < p.potentialStrength && Math.random() < growthChanceBase * (p.talent / 3)) {
      nextStr = Math.min(7, nextStr + 1);
    }

    const agedUp = nextWeeks % 20 === 0 && p.age < 19 ? p.age + 1 : p.age;

    return {
      ...p,
      scoutingProgress: nextProgress,
      weeksInAcademy: nextWeeks,
      currentStrength: nextStr,
      age: agedUp,
    };
  });

  // Auto-advance scout target if current one reached 100%
  let nextTarget = academy.activeScoutingId;
  const currentTarget = updatedProspects.find((p) => p.id === nextTarget);
  if (!currentTarget || currentTarget.scoutingProgress >= 100) {
    const nextIncomplete = updatedProspects.find((p) => p.scoutingProgress < 100);
    nextTarget = nextIncomplete?.id ?? null;
  }

  return {
    ...academy,
    prospects: updatedProspects,
    activeScoutingId: nextTarget,
  };
}
