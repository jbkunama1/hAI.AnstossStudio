export type Position =
  | 'TW'
  | 'IV'
  | 'LV'
  | 'RV'
  | 'DM'
  | 'ZM'
  | 'OM'
  | 'LA'
  | 'RA'
  | 'ST';

export type PositionGroup = 'TW' | 'ABW' | 'MF' | 'STU';

export type FormationKey = '4-4-2' | '4-3-3' | '3-5-2' | '4-2-3-1' | '5-3-2';

export type Mentality = 'ABWEHRRIEGEL' | 'KONTER' | 'NORMAL' | 'OFFENSIV' | 'BRECHSTANGE';

export type EffortLevel = 'SCHONEN' | 'NORMAL' | 'VOLLGAS' | 'BRUTAL';

export type PressingLevel = 'NIEDRIG' | 'MITTEL' | 'HOCH';

export type SpecialAbility =
  | 'Elfmetertöter'
  | 'Freistoßspezialist'
  | 'Kopfballungeheuer'
  | 'Flankengott'
  | 'Laufwunder'
  | 'Joker'
  | 'Abwehrchef'
  | 'Knipser';

export interface Player {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  nationality: string;
  position: Position;
  secondaryPosition?: Position;
  strength: number; // 1 - 12 (Anstoss classic scale)
  form: number; // 1 - 10
  stamina: number; // 0 - 100 (Kondition)
  freshness: number; // 0 - 100 (Frische)
  morale: number; // 0 - 100 (Moral)
  talent: number; // 1 - 5
  salary: number; // Weekly wage in EUR
  contractYears: number; // 1 - 5
  marketValue: number; // EUR
  specialAbility: SpecialAbility | null;
  injuredWeeks: number;
  suspendedMatches: number;
  yellowCards: number;
  redCards: number;
  seasonGoals: number;
  seasonAssists: number;
  seasonMatches: number;
  ratingSum: number;
  ratingCount: number;
  clubId: string | null; // null = free agent
  onTransferList: boolean;
  askingPrice: number;
  formHistory?: number[];
}

export interface CrestConfig {
  shape: 'shield' | 'circle' | 'crest' | 'diamond';
  pattern: 'stripes' | 'halves' | 'sash' | 'hoops' | 'cross' | 'solid' | 'diamond';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  customLogoDataUrl?: string;
}

export type PeripheryModuleKey = 'parking' | 'transit' | 'gastronomy' | 'fanShop' | 'security';
export type PeripheryLevel = 0 | 1 | 2 | 3;

export interface StadiumPeriphery {
  parking: PeripheryLevel;
  transit: PeripheryLevel;
  gastronomy: PeripheryLevel;
  fanShop: PeripheryLevel;
  security: PeripheryLevel;
}

export interface PeripheryUpgradeProject {
  module: PeripheryModuleKey;
  targetLevel: 1 | 2 | 3;
  label: string;
  weeksRemaining: number;
  totalWeeks: number;
}

export interface Stadium {
  name: string;
  standingCapacity: number;
  seatedCapacity: number;
  vipCapacity: number;
  ticketPriceStanding: number;
  ticketPriceSeated: number;
  ticketPriceVip: number;
  floodlightLevel: 1 | 2 | 3;
  pitchHeating: boolean;
  turfCondition: number; // 0 - 100
  youthAcademyLevel: 1 | 2 | 3;
  activeUpgrade: {
    id: string;
    label: string;
    weeksRemaining: number;
    totalWeeks: number;
  } | null;
  periphery?: StadiumPeriphery;
  peripheryUpgrades?: Partial<Record<PeripheryModuleKey, PeripheryUpgradeProject>>;
}

export interface SponsorDeal {
  id: string;
  name: string;
  industry: string;
  tagline: string;
  weeklyIncome: number;
  winBonus: number;
  titleBonus: number;
  weeksRemaining: number;
}

export interface Tactics {
  formation: FormationKey;
  mentality: Mentality;
  effort: EffortLevel;
  offsideTrap: boolean;
  pressing: PressingLevel;
  captainId: string | null;
  penaltyTakerId: string | null;
  freeKickTakerId: string | null;
  cornerTakerId: string | null;
  lineupIds: (string | null)[]; // 11 slots matching formation
}

export interface Club {
  id: string;
  name: string;
  shortName: string;
  city: string;
  league: 1 | 2 | 0; // 0 = Amateur Pokal participant
  crest: CrestConfig;
  reputation: number; // 1 - 100
  balance: number; // EUR
  loanDebt: number; // EUR
  stadium: Stadium;
  sponsor: SponsorDeal;
  seasonGoal: string;
  targetMinRank: number;
  tactics: Tactics;
  isAmateur?: boolean;
  fanSatisfaction?: number; // 0 - 100
  consecutiveDebtWeeks?: number;
  transferBan?: boolean;
  consecutiveInsolvencyWeeks?: number;
  activeSanctions?: ClubSanctions;
  disciplinaryHistory?: DisciplinaryCase[];
}

export type IncidentSeverity = 'LEICHT' | 'MITTEL' | 'SCHWER';

export type SanctionType =
  | 'GELDSTRAFE'
  | 'TEILAUSSCHLUSS'
  | 'GEISTERSPIEL'
  | 'POKAL_AUSSCHLUSS'
  | 'SPONSOR_ABZUG';

export interface ClubSanctions {
  partialClosureMatchesRemaining: number;
  partialClosureCapacityPercent: number; // e.g. 35 (-35% Kapazität)
  ghostMatchesRemaining: number;
  pokalBannedNextSeason?: boolean;
  sponsorPenaltyApplied?: boolean;
}

export interface DisciplinaryCase {
  id: string;
  season: number;
  week: number;
  title: string;
  incidentType: 'PYRO' | 'KRAWALL' | 'PLATZSTURM' | 'WURF';
  groupName: string;
  severity: IncidentSeverity;
  fine: number;
  sanctionType: SanctionType;
  matchesRemaining?: number;
  appealStatus?: 'PENDING' | 'ACCEPTED' | 'APPEALED_SUCCESS' | 'APPEALED_FAILED' | 'PREVENTED';
  description: string;
  isHome: boolean;
}

export type CompetitionType = 'LIGA1' | 'LIGA2' | 'POKAL' | 'RELEGATION';

export interface MatchEventLog {
  id: string;
  minute: number;
  type:
    | 'KICKOFF'
    | 'GOAL'
    | 'CHANCE'
    | 'SAVE'
    | 'YELLOW'
    | 'RED'
    | 'INJURY'
    | 'SUB'
    | 'HALFTIME'
    | 'FULLTIME'
    | 'PENALTY_MISS'
    | 'FAN_INCIDENT';
  teamSide: 'HOME' | 'AWAY' | 'NEUTRAL';
  text: string;
  playerId?: string;
  assistPlayerId?: string;
}

export interface MatchFixture {
  id: string;
  competition: CompetitionType;
  round: number; // 1..34 for League, 1..6 for Pokal
  homeClubId: string;
  awayClubId: string;
  homeGoals: number | null;
  awayGoals: number | null;
  played: boolean;
  attendance: number;
  decidedByPenalties?: boolean;
  penaltyScore?: string;
  summaryHighlights?: string[];
}

export type TrainingUnit =
  | 'COND'
  | 'TECH'
  | 'TACTIC'
  | 'SHOOT'
  | 'SETPIECE'
  | 'REGEN'
  | 'TEAM'
  | 'PENALTY';

export type WeeklySchedule = [
  [TrainingUnit, TrainingUnit, TrainingUnit],
  [TrainingUnit, TrainingUnit, TrainingUnit],
  [TrainingUnit, TrainingUnit, TrainingUnit],
  [TrainingUnit, TrainingUnit, TrainingUnit],
  [TrainingUnit, TrainingUnit, TrainingUnit]
];

export interface EventConditions {
  minRank?: number;
  maxRank?: number;
  minBalance?: number;
  maxBalance?: number;
  maxTurfCondition?: number;
  minTurfCondition?: number;
  maxBoardConfidence?: number;
  minBoardConfidence?: number;
  maxFanPopularity?: number;
  minMorale?: number;
  minWeek?: number;
  league?: 1 | 2;
  calendarTypes?: CalendarSlotType[];
}

export interface EventOption {
  label: string;
  hint: string;
  effects: {
    balance?: number;
    morale?: number;
    freshness?: number;
    stamina?: number;
    boardConfidence?: number;
    fanPopularity?: number;
    turfCondition?: number;
    injureRandomPlayer?: boolean;
    responseText: string;
  };
}

export interface WeeklyEvent {
  id: string;
  category: 'PRESSE' | 'VORSTAND' | 'TEAM' | 'KURIOSE' | 'FINANZEN';
  title: string;
  description: string;
  conditions?: EventConditions;
  options: EventOption[];
}

export type ChronicleEntryType = 'EVENT' | 'MILESTONE' | 'TROPHY' | 'STADIUM' | 'TRANSFER' | 'SANCTION';

export interface ChronicleEntry {
  id: string;
  season: number;
  week: number;
  type: ChronicleEntryType;
  title: string;
  description: string;
  impactSummary?: string;
}

export interface NewsItem {
  id: string;
  season: number;
  week: number;
  category: 'LIGA' | 'POKAL' | 'TRANSFER' | 'FINANZEN' | 'VEREIN' | 'TRAINING';
  title: string;
  body: string;
  important?: boolean;
}

export type FinanceCategory =
  | 'TICKETS'
  | 'SPONSOR'
  | 'PRIZE'
  | 'TV'
  | 'TRANSFERS'
  | 'WAGES'
  | 'STADIUM_UPKEEP'
  | 'STADIUM_UPGRADE'
  | 'INTEREST'
  | 'CREDIT'
  | 'YOUTH'
  | 'CAMP'
  | 'EVENT'
  | 'GASTRO'
  | 'MERCH'
  | 'PARKING'
  | 'BAU'
  | 'UNTERHALT'
  | 'STRAFE'
  | 'OTHER';

export interface FinanceItem {
  id: string;
  category: FinanceCategory | string;
  amount: number;
  label: string;
}

export interface FinanceEntry {
  week: number;
  season: number;
  ticketIncome: number;
  sponsorIncome: number;
  prizeIncome: number;
  tvIncome?: number;
  gastroIncome?: number;
  merchIncome?: number;
  parkingIncome?: number;
  wagesExpense: number;
  stadiumUpkeep: number;
  stadiumUpgradeExpense?: number;
  peripheryBuildExpense?: number;
  peripheryUpkeepExpense?: number;
  fineExpense?: number;
  transferNet: number;
  interestExpense: number;
  creditNet?: number;
  youthExpense?: number;
  campExpense?: number;
  eventNet?: number;
  items?: FinanceItem[];
  netResult: number;
}

export interface SeasonHistoryEntry {
  season: number;
  clubId: string;
  clubName: string;
  league: 1 | 2;
  finalRank: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  pokalRoundReached: string;
  championL1: string;
  pokalWinner: string;
  topScorerName: string;
  topScorerGoals: number;
}

export interface ManagerProfile {
  name: string;
  level: number;
  xp: number;
  boardConfidence: number; // 0 - 100
  fanPopularity: number; // 0 - 100
  trophies: number;
  matchesManaged: number;
  wins: number;
  draws: number;
  losses: number;
  fired: boolean;
}

export type StudioTab =
  | 'OVERVIEW'
  | 'TACTICS'
  | 'SQUAD_TRAINING'
  | 'YOUTH_ACADEMY'
  | 'TRANSFERS'
  | 'FINANCES'
  | 'COMPETITIONS'
  | 'CLUB_PRESS';

export type ScoutingRegion = 'REGIONAL' | 'BUNDESWEIT' | 'EUROPA';

export interface YouthProspect {
  id: string;
  firstName: string;
  lastName: string;
  age: number; // 16..19
  nationality: string;
  position: Position;
  secondaryPosition?: Position;
  currentStrength: number; // 2..7
  talent: number; // 2..5
  potentialStrength: number; // 6..12
  specialAbility: SpecialAbility | null;
  scoutingProgress: number; // 0..100
  weeksInAcademy: number;
}

export interface YouthAcademyState {
  prospects: YouthProspect[];
  activeScoutingId: string | null;
  totalPromoted: number;
}

export type CalendarSlotType = 'LIGA' | 'POKAL' | 'WINTERPAUSE' | 'RELEGATION';

export interface CalendarWeek {
  week: number; // 1..43
  type: CalendarSlotType;
  label: string;
  leagueRound?: number;
  pokalRound?: number;
  relegationLeg?: 1 | 2;
  isEvening?: boolean;
}

export interface GameState {
  version: number;
  saveSlotId?: string;
  manager: ManagerProfile;
  season: number;
  weekIndex: number; // index into calendar (0..calendar.length-1)
  calendar: CalendarWeek[];
  phase: 'OFFICE' | 'MATCHDAY' | 'SEASON_END' | 'DISMISSED';
  userClubId: string;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  fixturesL1: MatchFixture[];
  fixturesL2: MatchFixture[];
  pokalFixtures: MatchFixture[];
  pokalRound: number; // 1..6
  pokalWinnerId: string | null;
  relegationFixtures: MatchFixture[];
  trainingSchedule: WeeklySchedule;
  trainingCampBookedThisSeason: boolean;
  youthAcademy: YouthAcademyState;
  news: NewsItem[];
  financeHistory: FinanceEntry[];
  pendingEvent: WeeklyEvent | null;
  pendingDisciplinary?: DisciplinaryCase | null;
  eventCooldowns?: Record<string, number>;
  chronicle?: ChronicleEntry[];
  sponsorOffers: SponsorDeal[];
  history: SeasonHistoryEntry[];
  audioEnabled: boolean;
  lastSavedAt: string;
}

export interface LeagueTableRow {
  clubId: string;
  clubName: string;
  shortName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: ('S' | 'U' | 'N')[];
}
