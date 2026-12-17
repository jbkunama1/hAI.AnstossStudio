import {
  CalendarWeek,
  Club,
  CrestConfig,
  GameState,
  MatchFixture,
  Player,
  Position,
  SpecialAbility,
  SponsorDeal,
  TrainingUnit,
  WeeklyEvent,
  WeeklySchedule,
} from '../types/game';
import { autoPickLineup } from '../engine/tactics';
import { RNG, getRNG } from '../engine/rng';

interface ClubTemplate {
  id: string;
  name: string;
  shortName: string;
  city: string;
  league: 1 | 2;
  reputation: number;
  baseStrength: number; // 1..12 average squad level
  balance: number;
  stadiumName: string;
  standing: number;
  seated: number;
  vip: number;
  goal: string;
  targetMinRank: number;
  crest: CrestConfig;
}

export const CLUB_TEMPLATES: ClubTemplate[] = [
  // 1. LIGA (18 Vereine)
  {
    id: 'bay_isar',
    name: 'FC Bavaria Isar',
    shortName: 'BAV',
    city: 'München',
    league: 1,
    reputation: 94,
    baseStrength: 9.6,
    balance: 28500000,
    stadiumName: 'Isar-Arena',
    standing: 18000,
    seated: 52000,
    vip: 5000,
    goal: 'Meisterschaft',
    targetMinRank: 2,
    crest: { shape: 'circle', pattern: 'diamond', primaryColor: '#DC2626', secondaryColor: '#F8FAFC', accentColor: '#2563EB' },
  },
  {
    id: 'bor_westfalen',
    name: 'Borussia Westfalen',
    shortName: 'BWF',
    city: 'Dortmund',
    league: 1,
    reputation: 88,
    baseStrength: 9.0,
    balance: 19000000,
    stadiumName: 'Westfalen-Tempel',
    standing: 25000,
    seated: 53000,
    vip: 3300,
    goal: 'Champions-Ränge (Top 4)',
    targetMinRank: 4,
    crest: { shape: 'circle', pattern: 'stripes', primaryColor: '#FACC15', secondaryColor: '#111827', accentColor: '#FACC15' },
  },
  {
    id: 'bay_rheinwerk',
    name: 'Bayer Rheinwerk',
    shortName: 'BRW',
    city: 'Leverkusen',
    league: 1,
    reputation: 86,
    baseStrength: 8.9,
    balance: 17500000,
    stadiumName: 'Rheinwerk-Stadion',
    standing: 5000,
    seated: 24000,
    vip: 1500,
    goal: 'Champions-Ränge (Top 4)',
    targetMinRank: 4,
    crest: { shape: 'shield', pattern: 'cross', primaryColor: '#111827', secondaryColor: '#DC2626', accentColor: '#F8FAFC' },
  },
  {
    id: 'rb_elsterstadt',
    name: 'RB Elsterstadt',
    shortName: 'RBE',
    city: 'Leipzig',
    league: 1,
    reputation: 84,
    baseStrength: 8.7,
    balance: 21000000,
    stadiumName: 'Elster-Arena',
    standing: 9000,
    seated: 36000,
    vip: 2000,
    goal: 'Champions-Ränge (Top 4)',
    targetMinRank: 4,
    crest: { shape: 'crest', pattern: 'sash', primaryColor: '#F8FAFC', secondaryColor: '#DC2626', accentColor: '#1E3A8A' },
  },
  {
    id: 'vfb_neckar',
    name: 'VfB Neckarstolz',
    shortName: 'VFB',
    city: 'Stuttgart',
    league: 1,
    reputation: 81,
    baseStrength: 8.3,
    balance: 11000000,
    stadiumName: 'Neckar-Kampfbahn',
    standing: 12000,
    seated: 45000,
    vip: 3000,
    goal: 'Internationales Geschäft (Top 6)',
    targetMinRank: 6,
    crest: { shape: 'shield', pattern: 'hoops', primaryColor: '#F8FAFC', secondaryColor: '#DC2626', accentColor: '#FACC15' },
  },
  {
    id: 'ein_mainufer',
    name: 'Eintracht Mainufer',
    shortName: 'SGE',
    city: 'Frankfurt',
    league: 1,
    reputation: 82,
    baseStrength: 8.4,
    balance: 12500000,
    stadiumName: 'Waldstadion am Main',
    standing: 11000,
    seated: 44000,
    vip: 3000,
    goal: 'Internationales Geschäft (Top 6)',
    targetMinRank: 6,
    crest: { shape: 'circle', pattern: 'halves', primaryColor: '#111827', secondaryColor: '#DC2626', accentColor: '#F8FAFC' },
  },
  {
    id: 'sc_schwarzwald',
    name: 'SC Schwarzwald',
    shortName: 'SCS',
    city: 'Freiburg',
    league: 1,
    reputation: 76,
    baseStrength: 7.9,
    balance: 9800000,
    stadiumName: 'Dreisam-Park',
    standing: 12400,
    seated: 21000,
    vip: 1300,
    goal: 'Gesichertes Mittelfeld',
    targetMinRank: 10,
    crest: { shape: 'shield', pattern: 'stripes', primaryColor: '#DC2626', secondaryColor: '#111827', accentColor: '#F8FAFC' },
  },
  {
    id: 'bor_niederrhein',
    name: 'Borussia Niederrhein',
    shortName: 'BMG',
    city: 'Mönchengladbach',
    league: 1,
    reputation: 77,
    baseStrength: 7.8,
    balance: 8200000,
    stadiumName: 'Fohlen-Park',
    standing: 16000,
    seated: 36000,
    vip: 2000,
    goal: 'Einstelliger Tabellenplatz',
    targetMinRank: 9,
    crest: { shape: 'diamond', pattern: 'stripes', primaryColor: '#111827', secondaryColor: '#F8FAFC', accentColor: '#16A34A' },
  },
  {
    id: 'vfl_autostadt',
    name: 'VfL Nordkanal',
    shortName: 'VFL',
    city: 'Wolfsburg',
    league: 1,
    reputation: 75,
    baseStrength: 7.8,
    balance: 14500000,
    stadiumName: 'Kanal-Arena',
    standing: 8000,
    seated: 20500,
    vip: 1500,
    goal: 'Einstelliger Tabellenplatz',
    targetMinRank: 9,
    crest: { shape: 'circle', pattern: 'cross', primaryColor: '#16A34A', secondaryColor: '#F8FAFC', accentColor: '#15803D' },
  },
  {
    id: 'sv_weserblick',
    name: 'Werder Weserblick',
    shortName: 'SVW',
    city: 'Bremen',
    league: 1,
    reputation: 76,
    baseStrength: 7.7,
    balance: 6400000,
    stadiumName: 'Weser-Deichstadion',
    standing: 10000,
    seated: 30500,
    vip: 1600,
    goal: 'Gesichertes Mittelfeld',
    targetMinRank: 11,
    crest: { shape: 'diamond', pattern: 'solid', primaryColor: '#15803D', secondaryColor: '#F8FAFC', accentColor: '#16A34A' },
  },
  {
    id: 'fc_union_spree',
    name: '1. FC Union Spree',
    shortName: 'FCU',
    city: 'Berlin',
    league: 1,
    reputation: 74,
    baseStrength: 7.6,
    balance: 7100000,
    stadiumName: 'Alte Spreeschmiede',
    standing: 16500,
    seated: 5000,
    vip: 512,
    goal: 'Klassenerhalt souverän schaffen',
    targetMinRank: 13,
    crest: { shape: 'crest', pattern: 'hoops', primaryColor: '#DC2626', secondaryColor: '#F8FAFC', accentColor: '#FACC15' },
  },
  {
    id: 'tsg_kraichbach',
    name: 'TSG Kraichbach',
    shortName: 'TSG',
    city: 'Sinsheim',
    league: 1,
    reputation: 73,
    baseStrength: 7.6,
    balance: 10500000,
    stadiumName: 'Kraichgau-Arena',
    standing: 7000,
    seated: 21500,
    vip: 1650,
    goal: 'Gesichertes Mittelfeld',
    targetMinRank: 11,
    crest: { shape: 'shield', pattern: 'halves', primaryColor: '#2563EB', secondaryColor: '#F8FAFC', accentColor: '#1D4ED8' },
  },
  {
    id: 'fsv_meenzer',
    name: 'FSV Meenzer Eck',
    shortName: 'M05',
    city: 'Mainz',
    league: 1,
    reputation: 72,
    baseStrength: 7.5,
    balance: 6200000,
    stadiumName: 'Rheinhessen-Arena',
    standing: 12000,
    seated: 20000,
    vip: 1300,
    goal: 'Klassenerhalt souverän schaffen',
    targetMinRank: 13,
    crest: { shape: 'circle', pattern: 'sash', primaryColor: '#DC2626', secondaryColor: '#F8FAFC', accentColor: '#EF4444' },
  },
  {
    id: 'fc_augsburgia',
    name: 'FC Augsburgia',
    shortName: 'FCA',
    city: 'Augsburg',
    league: 1,
    reputation: 70,
    baseStrength: 7.3,
    balance: 5400000,
    stadiumName: 'Lechfeld-Stadion',
    standing: 11000,
    seated: 18500,
    vip: 1160,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'crest', pattern: 'stripes', primaryColor: '#16A34A', secondaryColor: '#DC2626', accentColor: '#F8FAFC' },
  },
  {
    id: 'fc_domstadt',
    name: '1. FC Domstadt',
    shortName: 'FCD',
    city: 'Köln',
    league: 1,
    reputation: 78,
    baseStrength: 7.5,
    balance: 5900000,
    stadiumName: 'Müngersdorfer Rund',
    standing: 8500,
    seated: 39500,
    vip: 2000,
    goal: 'Klassenerhalt souverän schaffen',
    targetMinRank: 13,
    crest: { shape: 'circle', pattern: 'halves', primaryColor: '#DC2626', secondaryColor: '#F8FAFC', accentColor: '#111827' },
  },
  {
    id: 'vfl_ruhrpott',
    name: 'VfL Ruhrpott',
    shortName: 'BOC',
    city: 'Bochum',
    league: 1,
    reputation: 69,
    baseStrength: 7.1,
    balance: 4300000,
    stadiumName: 'Castroper Flutlicht',
    standing: 11500,
    seated: 15000,
    vip: 1000,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'shield', pattern: 'hoops', primaryColor: '#1D4ED8', secondaryColor: '#F8FAFC', accentColor: '#60A5FA' },
  },
  {
    id: 'fc_st_elbe',
    name: 'FC St. Elbe',
    shortName: 'FSE',
    city: 'Hamburg',
    league: 1,
    reputation: 71,
    baseStrength: 7.2,
    balance: 4800000,
    stadiumName: 'Kiez-Kampfbahn',
    standing: 13000,
    seated: 15500,
    vip: 1046,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'shield', pattern: 'cross', primaryColor: '#78350F', secondaryColor: '#F8FAFC', accentColor: '#DC2626' },
  },
  {
    id: 'sv_foerde',
    name: 'SV Fördestadt',
    shortName: 'SVF',
    city: 'Kiel',
    league: 1,
    reputation: 66,
    baseStrength: 6.9,
    balance: 3900000,
    stadiumName: 'Ostsee-Förde-Stadion',
    standing: 8000,
    seated: 6500,
    vip: 534,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'crest', pattern: 'sash', primaryColor: '#1D4ED8', secondaryColor: '#DC2626', accentColor: '#F8FAFC' },
  },

  // 2. LIGA (18 Vereine)
  {
    id: 'hsv_elbflotte',
    name: 'Hamburger Elbflotte',
    shortName: 'HSV',
    city: 'Hamburg',
    league: 2,
    reputation: 79,
    baseStrength: 7.2,
    balance: 6500000,
    stadiumName: 'Volkspark am Hafen',
    standing: 10000,
    seated: 44000,
    vip: 3000,
    goal: 'Aufstieg in die 1. Liga',
    targetMinRank: 2,
    crest: { shape: 'diamond', pattern: 'solid', primaryColor: '#2563EB', secondaryColor: '#F8FAFC', accentColor: '#111827' },
  },
  {
    id: 'fc_knappen',
    name: 'FC Westfalia-Knappen',
    shortName: 'FWK',
    city: 'Gelsenkirchen',
    league: 2,
    reputation: 78,
    baseStrength: 7.0,
    balance: 3400000,
    stadiumName: 'Zechen-Arena',
    standing: 16000,
    seated: 43000,
    vip: 3200,
    goal: 'Oberes Tabellendrittel',
    targetMinRank: 6,
    crest: { shape: 'circle', pattern: 'halves', primaryColor: '#1D4ED8', secondaryColor: '#F8FAFC', accentColor: '#93C5FD' },
  },
  {
    id: 'fort_altstadt',
    name: 'Fortuna Altstadt',
    shortName: 'FAD',
    city: 'Düsseldorf',
    league: 2,
    reputation: 72,
    baseStrength: 6.9,
    balance: 4900000,
    stadiumName: 'Rhein-Schiff-Arena',
    standing: 12000,
    seated: 39500,
    vip: 3100,
    goal: 'Aufstiegskampf (Top 3)',
    targetMinRank: 3,
    crest: { shape: 'circle', pattern: 'sash', primaryColor: '#DC2626', secondaryColor: '#F8FAFC', accentColor: '#DC2626' },
  },
  {
    id: 'hertha_olymp',
    name: 'Hertha Olymp Berlin',
    shortName: 'HOB',
    city: 'Berlin',
    league: 2,
    reputation: 74,
    baseStrength: 6.9,
    balance: 4100000,
    stadiumName: 'Marathontor-Arena',
    standing: 5000,
    seated: 65000,
    vip: 4400,
    goal: 'Aufstiegskampf (Top 4)',
    targetMinRank: 4,
    crest: { shape: 'shield', pattern: 'stripes', primaryColor: '#2563EB', secondaryColor: '#F8FAFC', accentColor: '#1E40AF' },
  },
  {
    id: 'hannover_leine',
    name: 'Hannover Leine 96',
    shortName: 'H96',
    city: 'Hannover',
    league: 2,
    reputation: 70,
    baseStrength: 6.8,
    balance: 4500000,
    stadiumName: 'Maschsee-Stadion',
    standing: 11000,
    seated: 36000,
    vip: 2000,
    goal: 'Oberes Tabellendrittel',
    targetMinRank: 6,
    crest: { shape: 'circle', pattern: 'solid', primaryColor: '#DC2626', secondaryColor: '#111827', accentColor: '#16A34A' },
  },
  {
    id: 'ksc_faecher',
    name: 'Karlsruher Fächer',
    shortName: 'KSC',
    city: 'Karlsruhe',
    league: 2,
    reputation: 67,
    baseStrength: 6.7,
    balance: 3700000,
    stadiumName: 'Wildpark-Fächer',
    standing: 11500,
    seated: 21500,
    vip: 1300,
    goal: 'Einstelliger Tabellenplatz',
    targetMinRank: 8,
    crest: { shape: 'circle', pattern: 'hoops', primaryColor: '#1D4ED8', secondaryColor: '#F8FAFC', accentColor: '#60A5FA' },
  },
  {
    id: 'fck_kaiserturm',
    name: '1. FC Kaiserturm',
    shortName: 'FCK',
    city: 'Kaiserslautern',
    league: 2,
    reputation: 71,
    baseStrength: 6.7,
    balance: 3600000,
    stadiumName: 'Betzen-Hügel',
    standing: 16500,
    seated: 31000,
    vip: 1850,
    goal: 'Oberes Tabellendrittel',
    targetMinRank: 6,
    crest: { shape: 'circle', pattern: 'solid', primaryColor: '#B91C1C', secondaryColor: '#F8FAFC', accentColor: '#EF4444' },
  },
  {
    id: 'fcn_frankenruh',
    name: '1. FC Frankenruh',
    shortName: 'FCN',
    city: 'Nürnberg',
    league: 2,
    reputation: 71,
    baseStrength: 6.6,
    balance: 3800000,
    stadiumName: 'Noris-Achteck',
    standing: 12500,
    seated: 35500,
    vip: 2000,
    goal: 'Einstelliger Tabellenplatz',
    targetMinRank: 9,
    crest: { shape: 'circle', pattern: 'solid', primaryColor: '#7F1D1D', secondaryColor: '#F8FAFC', accentColor: '#DC2626' },
  },
  {
    id: 'sc_ostwestfalen',
    name: 'SC Ostwestfalen',
    shortName: 'SCP',
    city: 'Paderborn',
    league: 2,
    reputation: 64,
    baseStrength: 6.6,
    balance: 3500000,
    stadiumName: 'Pader-Arena',
    standing: 9200,
    seated: 5200,
    vip: 600,
    goal: 'Einstelliger Tabellenplatz',
    targetMinRank: 9,
    crest: { shape: 'shield', pattern: 'stripes', primaryColor: '#1E40AF', secondaryColor: '#111827', accentColor: '#F8FAFC' },
  },
  {
    id: 'fc_magdeburgia',
    name: '1. FC Magdeburgia',
    shortName: 'FCM',
    city: 'Magdeburg',
    league: 2,
    reputation: 65,
    baseStrength: 6.5,
    balance: 3300000,
    stadiumName: 'Elbe-Kessel',
    standing: 11000,
    seated: 18000,
    vip: 1098,
    goal: 'Gesichertes Mittelfeld',
    targetMinRank: 11,
    crest: { shape: 'crest', pattern: 'stripes', primaryColor: '#2563EB', secondaryColor: '#F8FAFC', accentColor: '#1E3A8A' },
  },
  {
    id: 'sv_darmbach',
    name: 'SV Darmbach 98',
    shortName: 'SVD',
    city: 'Darmstadt',
    league: 2,
    reputation: 64,
    baseStrength: 6.5,
    balance: 3200000,
    stadiumName: 'Böllen-Stadion',
    standing: 9800,
    seated: 7200,
    vip: 810,
    goal: 'Gesichertes Mittelfeld',
    targetMinRank: 10,
    crest: { shape: 'shield', pattern: 'halves', primaryColor: '#1D4ED8', secondaryColor: '#F8FAFC', accentColor: '#93C5FD' },
  },
  {
    id: 'spvgg_kleeblatt',
    name: 'SpVgg Kleeblatt',
    shortName: 'SGF',
    city: 'Fürth',
    league: 2,
    reputation: 63,
    baseStrength: 6.4,
    balance: 3100000,
    stadiumName: 'Ronhof-Sportpark',
    standing: 8000,
    seated: 7900,
    vip: 726,
    goal: 'Gesichertes Mittelfeld',
    targetMinRank: 11,
    crest: { shape: 'crest', pattern: 'halves', primaryColor: '#16A34A', secondaryColor: '#F8FAFC', accentColor: '#15803D' },
  },
  {
    id: 'sv_elvershoehe',
    name: 'SV Elvershöhe',
    shortName: 'SVE',
    city: 'Spiesen-Elversberg',
    league: 2,
    reputation: 58,
    baseStrength: 6.3,
    balance: 2700000,
    stadiumName: 'Kaiserlinde-Park',
    standing: 6000,
    seated: 3500,
    vip: 500,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'shield', pattern: 'sash', primaryColor: '#111827', secondaryColor: '#F8FAFC', accentColor: '#FACC15' },
  },
  {
    id: 'bs_loewen',
    name: 'Eintracht Löwenstadt',
    shortName: 'EBS',
    city: 'Braunschweig',
    league: 2,
    reputation: 63,
    baseStrength: 6.2,
    balance: 2600000,
    stadiumName: 'Oker-Stadion',
    standing: 11000,
    seated: 11500,
    vip: 825,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'circle', pattern: 'halves', primaryColor: '#FACC15', secondaryColor: '#1D4ED8', accentColor: '#111827' },
  },
  {
    id: 'preussen_dom',
    name: 'Preußen Domstadt',
    shortName: 'SCPM',
    city: 'Münster',
    league: 2,
    reputation: 59,
    baseStrength: 6.0,
    balance: 2400000,
    stadiumName: 'Hammer-Stadion',
    standing: 9000,
    seated: 3200,
    vip: 540,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'crest', pattern: 'stripes', primaryColor: '#111827', secondaryColor: '#16A34A', accentColor: '#F8FAFC' },
  },
  {
    id: 'ssv_donaublick',
    name: 'SSV Donaublick',
    shortName: 'ULM',
    city: 'Ulm',
    league: 2,
    reputation: 57,
    baseStrength: 5.9,
    balance: 2200000,
    stadiumName: 'Münster-Stadion',
    standing: 10000,
    seated: 6500,
    vip: 500,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'shield', pattern: 'halves', primaryColor: '#111827', secondaryColor: '#F8FAFC', accentColor: '#94A3B8' },
  },
  {
    id: 'jahn_regental',
    name: 'Jahn Regental',
    shortName: 'JAH',
    city: 'Regensburg',
    league: 2,
    reputation: 58,
    baseStrength: 5.9,
    balance: 2300000,
    stadiumName: 'Donau-Arena',
    standing: 6000,
    seated: 8500,
    vip: 710,
    goal: 'Klassenerhalt',
    targetMinRank: 15,
    crest: { shape: 'circle', pattern: 'cross', primaryColor: '#DC2626', secondaryColor: '#F8FAFC', accentColor: '#111827' },
  },
  {
    id: 'hansa_ostsee',
    name: 'Hansa Ostseeblick',
    shortName: 'FCH',
    city: 'Rostock',
    league: 2,
    reputation: 64,
    baseStrength: 6.1,
    balance: 2800000,
    stadiumName: 'Koggen-Stadion',
    standing: 10000,
    seated: 17500,
    vip: 1500,
    goal: 'Klassenerhalt souverän schaffen',
    targetMinRank: 13,
    crest: { shape: 'circle', pattern: 'hoops', primaryColor: '#1D4ED8', secondaryColor: '#F8FAFC', accentColor: '#DC2626' },
  },
];

const AMATEUR_CLUB_NAMES: Array<{ name: string; shortName: string; city: string; color: string }> = [
  { name: 'SV Oberdorf 1919', shortName: 'SVO', city: 'Oberdorf', color: '#16A34A' },
  { name: 'TuS Kiez-Kickers', shortName: 'TKK', city: 'Altona', color: '#DC2626' },
  { name: 'FC Waldfrieden', shortName: 'FCW', city: 'Bad Tölz', color: '#15803D' },
  { name: 'VfR Hafenmeister', shortName: 'VFH', city: 'Bremerhaven', color: '#2563EB' },
  { name: 'SG Bergbau Süd', shortName: 'SGB', city: 'Bottrop', color: '#111827' },
  { name: 'TSV Biergarten', shortName: 'TSV', city: 'Bamberg', color: '#D97706' },
  { name: 'SC Spreewaldgurke', shortName: 'SCSG', city: 'Lübbenau', color: '#16A34A' },
  { name: '1. FC Bratwurst Thüringen', shortName: 'FCB', city: 'Erfurt', color: '#DC2626' },
  { name: 'SpVgg Heideblüte', shortName: 'SHB', city: 'Lüneburg', color: '#7C3AED' },
  { name: 'VfB Moselwein', shortName: 'VFM', city: 'Trier', color: '#991B1B' },
  { name: 'DJK Schwarzwaldblick', shortName: 'DJK', city: 'Offenburg', color: '#111827' },
  { name: 'FC Wattenscheid Nord', shortName: 'FWN', city: 'Bochum', color: '#1D4ED8' },
  { name: 'SV Deichgraf', shortName: 'SVD2', city: 'Emden', color: '#0369A1' },
  { name: 'TSG Rebenhang', shortName: 'TSR', city: 'Heilbronn', color: '#B91C1C' },
  { name: 'Rot-Weiß Harz', shortName: 'RWH', city: 'Goslar', color: '#DC2626' },
  { name: 'Blau-Weiß Bodensee', shortName: 'BWB', city: 'Konstanz', color: '#2563EB' },
  { name: 'SC Saarschleife', shortName: 'SSL', city: 'Merzig', color: '#0F766E' },
  { name: 'ESV Lokomotive Sachsen', shortName: 'ESV', city: 'Chemnitz', color: '#0284C7' },
  { name: 'TuS Sauerland', shortName: 'TUS', city: 'Arnsberg', color: '#15803D' },
  { name: 'FC Taunusgipfel', shortName: 'FCT', city: 'Bad Homburg', color: '#4338CA' },
  { name: 'SV Baggersee', shortName: 'SVB', city: 'Ingolstadt', color: '#111827' },
  { name: 'VfL Zeche Zollverein', shortName: 'VZZ', city: 'Essen', color: '#DC2626' },
  { name: 'Alemannia Kaiserpfalz', shortName: 'AKP', city: 'Aachen', color: '#FACC15' },
  { name: 'FC Ostfriesland Sturm', shortName: 'FOS', city: 'Aurich', color: '#1D4ED8' },
  { name: 'SG Alpenvorland', shortName: 'SGA', city: 'Rosenheim', color: '#16A34A' },
  { name: 'Kickers Mainspitze', shortName: 'KMS', city: 'Offenbach', color: '#DC2626' },
  { name: 'Viktoria Rheingold', shortName: 'VRG', city: 'Koblenz', color: '#D97706' },
  { name: 'TSV Rübezahl', shortName: 'TSR2', city: 'Görlitz', color: '#2563EB' },
  { name: 'FV Ostsee-Welle', shortName: 'FOW', city: 'Stralsund', color: '#0284C7' },
  { name: 'SV Vulkan Eifel', shortName: 'SVE', city: 'Daun', color: '#B91C1C' },
  { name: 'VfB Werra-Tal', shortName: 'VWT', city: 'Eschwege', color: '#15803D' },
  { name: 'SC Altmühltal', shortName: 'SCA', city: 'Eichstätt', color: '#7C3AED' },
];

export const SPONSOR_POOL: Omit<SponsorDeal, 'weeksRemaining'>[] = [
  {
    id: 'sp_meisterbraeu',
    name: 'Meisterbräu Pils',
    industry: 'Brauerei',
    tagline: 'Hopfen, Malz & 90 Minuten Leidenschaft',
    weeklyIncome: 115000,
    winBonus: 45000,
    titleBonus: 950000,
  },
  {
    id: 'sp_blitzkredit',
    name: 'BlitzKredit 24',
    industry: 'Finanzdienstleister',
    tagline: 'Schneller ausgezahlt als ein Kontertor',
    weeklyIncome: 145000,
    winBonus: 25000,
    titleBonus: 650000,
  },
  {
    id: 'sp_wurstkoenig',
    name: 'Wurstwaren König',
    industry: 'Lebensmittel',
    tagline: 'Die Stadionwurst des Vertrauens',
    weeklyIncome: 82000,
    winBonus: 55000,
    titleBonus: 700000,
  },
  {
    id: 'sp_turboversicherung',
    name: 'Turbo-Assekuranz',
    industry: 'Versicherung',
    tagline: 'Schützt vor Abseitsfallen und Blutgrätschen',
    weeklyIncome: 128000,
    winBonus: 35000,
    titleBonus: 820000,
  },
  {
    id: 'sp_alpenmilch',
    name: 'Alpenfrisch Molkerei',
    industry: 'Ernährung',
    tagline: 'Starke Knochen für lange Verlängerungen',
    weeklyIncome: 95000,
    winBonus: 42000,
    titleBonus: 600000,
  },
  {
    id: 'sp_stahlwerk',
    name: 'Stahlwerk Nord',
    industry: 'Schwerindustrie',
    tagline: 'Hart wie unsere Innenverteidigung',
    weeklyIncome: 132000,
    winBonus: 30000,
    titleBonus: 750000,
  },
  {
    id: 'sp_autohaus',
    name: 'Autohaus Blitz & Donner',
    industry: 'Automobil',
    tagline: 'Jede Woche ein frischer Dienstwagen',
    weeklyIncome: 105000,
    winBonus: 48000,
    titleBonus: 780000,
  },
  {
    id: 'sp_nordsee_fisch',
    name: 'Käpt’n Matjes AG',
    industry: 'Feinkost',
    tagline: 'Frisch wie ein Sommerneuzugang',
    weeklyIncome: 76000,
    winBonus: 52000,
    titleBonus: 550000,
  },
  {
    id: 'sp_sportstech',
    name: 'TaktikSoft GmbH',
    industry: 'Software',
    tagline: 'Wir rechnen jede Flanke aus',
    weeklyIncome: 155000,
    winBonus: 38000,
    titleBonus: 1100000,
  },
  {
    id: 'sp_schrauben',
    name: 'Schrauben-Müller',
    industry: 'Werkzeuge',
    tagline: 'Hält selbst das wackligste Mittelfeld zusammen',
    weeklyIncome: 88000,
    winBonus: 40000,
    titleBonus: 620000,
  },
];

export const WEEKLY_EVENTS_POOL: WeeklyEvent[] = [
  {
    id: 'ev_sponsor_kick',
    category: 'KURIOSE',
    title: 'Der Sponsor will mittrainieren',
    description:
      'Der Vorstandsvorsitzende Ihres Hauptsponsors steht plötzlich in blitzblanken Neon-Schuhen auf dem Trainingsplatz und möchte beim Trainingsspiel im Sturm mitkicken.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: 'Mitspielen lassen & freundlich anfeuern',
        hint: '+120.000 € Sonderzahlung, kleine Frische-Delle durch Schongang',
        effects: {
          balance: 120000,
          freshness: -2,
          morale: 2,
          responseText: 'Der Sponsor erzielt ein Abseitstor, strahlt bis über beide Ohren und überweist prompt eine Sonderprämie.',
        },
      },
      {
        label: 'Höflich auf die Ehrentribüne verweisen',
        hint: 'Professionelle Trainingsqualität, Sponsor etwas verschnupft',
        effects: {
          boardConfidence: -2,
          stamina: 2,
          responseText: 'Das Team trainiert konzentriert weiter, der Sponsor nippt leicht beleidigt an seinem Kaffee.',
        },
      },
    ],
  },
  {
    id: 'ev_vase_strafraum',
    category: 'KURIOSE',
    title: 'Schatzfund im Fünfmeterraum',
    description:
      'Platzwart Kasuppke stößt beim Vertikutieren auf eine alte verzierte Vase. Ein Lokalhistoriker schätzt den Fund auf ein mittelalterliches Relikt.',
    conditions: { minWeek: 3, minTurfCondition: 35 },
    options: [
      {
        label: 'An das Stadtmuseum versteigern',
        hint: '+85.000 € Vereinskasse & +4 Fanbeliebtheit, -5 Rasen',
        effects: {
          balance: 85000,
          fanPopularity: 4,
          turfCondition: -5,
          responseText: 'Die Vase bringt einen ordentlichen Erlös, nur das Loch im Strafraum muss bis Samstag wieder zuwachsen.',
        },
      },
      {
        label: 'Als Glücksbringer in die Kabine stellen',
        hint: '+6 Team-Moral',
        effects: {
          morale: 6,
          responseText: 'Ab sofort klopft jeder Spieler vor dem Anpfiff zweimal auf die „Sieges-Vase“.',
        },
      },
    ],
  },
  {
    id: 'ev_presse_offensive',
    category: 'PRESSE',
    title: 'Pressekonferenz: „Zu wenig Spektakel!“',
    description:
      'Ein Boulevard-Reporter wirft Ihnen in der wöchentlichen PK vor, Ihr System sei „zu verkopft und bremse den Instinktfußball“.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: '„Am Ende zählt die Tabelle, nicht Ihr Notizblock.“',
        hint: '+4 Vorstandsvertrauen, -2 Fanbeliebtheit, +2 Moral',
        effects: {
          boardConfidence: 4,
          fanPopularity: -2,
          morale: 2,
          responseText: 'Der Vorstand nickt zustimmend ob Ihrer Abgeklärtheit, die Boulevardpresse titelt „Eiskalt“.',
        },
      },
      {
        label: '„Wir versprechen den Fans mutigen Offensivfußball!“',
        hint: '+5 Fanbeliebtheit, +3 Moral, -1 Vorstandsvertrauen',
        effects: {
          fanPopularity: 5,
          morale: 3,
          boardConfidence: -1,
          responseText: 'Die Anhänger jubeln über das Versprechen – jetzt müssen am Wochenende aber auch Tore her.',
        },
      },
      {
        label: 'Humorvoll kontern & Reporter zum Elfmeterschießen einladen',
        hint: '+3 Fanbeliebtheit, +2 Vorstandsvertrauen',
        effects: {
          fanPopularity: 3,
          boardConfidence: 2,
          responseText: 'Die versammelte Journalistenschar lacht herzlich – die Stimmung rund um den Club entspannt sich.',
        },
      },
    ],
  },
  {
    id: 'ev_kabinenparty',
    category: 'TEAM',
    title: 'Spontaner Mannschaftsabend',
    description:
      'Ihr Kapitän fragt am Donnerstagabend an, ob die Mannschaft nach dem Training geschlossen ins Schnitzelhaus gehen darf.',
    conditions: { minWeek: 2, minMorale: 35 },
    options: [
      {
        label: 'Genehmigen und die Rechnung auf den Verein nehmen',
        hint: '-12.000 € Kasse, +8 Moral, -4 Frische',
        effects: {
          balance: -12000,
          morale: 8,
          freshness: -4,
          responseText: 'Die Truppe wächst bis Mitternacht eng zusammen. Nur beim Auslaufen am Freitag gähnen einige verdächtig laut.',
        },
      },
      {
        label: 'Ablehnen – Fokus auf das nächste Spiel!',
        hint: '+3 Frische, -4 Moral',
        effects: {
          freshness: 3,
          morale: -4,
          responseText: 'Die Profis gehen früh ins Bett. Diszipliniert, aber Begeisterung sieht anders aus.',
        },
      },
    ],
  },
  {
    id: 'ev_berater_dienstwagen',
    category: 'FINANZEN',
    title: 'Spielerberater fordert „Wertschätzung“',
    description:
      'Ein umtriebiger Spielerberater taucht im Büro auf und behauptet, ein Stammspieler habe wegen eines fehlenden Parkplatzes direkt vor dem Kabinentrakt „mentale Blockaden“.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: 'VIP-Parkplatz und Präsentkorb spendieren',
        hint: '-8.000 € Kasse, +4 Moral',
        effects: {
          balance: -8000,
          morale: 4,
          responseText: 'Der Berater zieht zufrieden ab, und Ihr Schützling parkt fortan stolz zwischen den Vorstands-Limousinen.',
        },
      },
      {
        label: '„Wer gut spielt, darf auch 80 Meter laufen.“',
        hint: '+3 Vorstandsvertrauen, -2 Moral',
        effects: {
          boardConfidence: 3,
          morale: -2,
          responseText: 'Der Finanzvorstand klopft Ihnen anerkennend auf die Schulter.',
        },
      },
    ],
  },
  {
    id: 'ev_jugend_wunder',
    category: 'TEAM',
    title: 'U19-Talent glänzt beim Abschlusstraining',
    description:
      'Bei einem Trainingsspiel vernascht ein A-Jugendlicher gleich dreimal Ihren Routinier. Die Co-Trainer sind begeistert.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: 'Sondertraining mit den Profis ansetzen',
        hint: '+4 Moral, +2 Kondition, +2 Fanbeliebtheit',
        effects: {
          morale: 4,
          stamina: 2,
          fanPopularity: 2,
          responseText: 'Der Konkurrenzkampf belebt das Training spürbar, die Stammspieler legen eine Schippe drauf.',
        },
      },
      {
        label: 'Behutsam aufbauen & Interviewverbot verhängen',
        hint: '+2 Vorstandsvertrauen, +2 Frische',
        effects: {
          boardConfidence: 2,
          freshness: 2,
          responseText: 'Kein unnötiger Medienrummel – der Junge bleibt bodenständig.',
        },
      },
    ],
  },
  {
    id: 'ev_rasen_maulwurf',
    category: 'KURIOSE',
    title: 'Maulwurf-Alarm auf Platz 1',
    description:
      'Eine besonders hartnäckige Maulwurffamilie hat den Trainingsplatz in eine Hügellandschaft verwandelt. Das Risiko umzuknicken steigt.',
    conditions: { minTurfCondition: 30 },
    options: [
      {
        label: 'Spezialfirma zur Umsiedlung beauftragen',
        hint: '-22.000 € Kasse, +12 Rasenzustand, +2 Fanbeliebtheit',
        effects: {
          balance: -22000,
          turfCondition: 12,
          fanPopularity: 2,
          responseText: 'Die Tierchen ziehen friedlich auf eine Nachbarwiese um, der Rasen liegt wieder wie ein Teppich.',
        },
      },
      {
        label: 'Einfach drübertrainieren – „Fördert die Ballkontrolle!“',
        hint: '-8 Rasenzustand, Verletzungsrisiko im Kader',
        effects: {
          turfCondition: -8,
          injureRandomPlayer: true,
          responseText: 'Ein unglücklicher Tritt in ein Erdloch sorgt prompt für einen gezerrten Knöchel im Kader.',
        },
      },
    ],
  },
  {
    id: 'ev_tv_doku',
    category: 'PRESSE',
    title: 'Anfrage für Kabinen-Dokumentation',
    description:
      'Ein Sportsender bietet eine ordentliche Gage an, wenn ein Kamerateam eine Woche lang jede Taktikbesprechung begleiten darf.',
    conditions: { minWeek: 4 },
    options: [
      {
        label: 'Kameras reinlassen – Geld regiert die Welt',
        hint: '+160.000 € Kasse, -3 Moral, +4 Fanbeliebtheit',
        effects: {
          balance: 160000,
          morale: -3,
          fanPopularity: 4,
          responseText: 'Die Doku sorgt für beste Einschaltquoten und spült dringend benötigtes Geld in die Kasse.',
        },
      },
      {
        label: 'Abweisen – die Kabine bleibt heilig',
        hint: '+4 Moral, +2 Vorstandsvertrauen',
        effects: {
          morale: 4,
          boardConfidence: 2,
          responseText: 'Die Spieler schätzen Ihren Schutz vor unnötiger Ablenkung.',
        },
      },
    ],
  },
  {
    id: 'ev_fanclub_jubilaeum',
    category: 'VORSTAND',
    title: 'Besuch beim ältesten Fanclub',
    description:
      'Der Fanclub „Treue Elf“ feiert 25-jähriges Bestehen und lädt Sie samt zweier Stammspieler zum Grillabend ein.',
    conditions: { minWeek: 3 },
    options: [
      {
        label: 'Selbst erscheinen & signierte Trikots mitbringen',
        hint: '-6.000 € Kasse, +7 Fanbeliebtheit, +2 Moral',
        effects: {
          balance: -6000,
          fanPopularity: 7,
          morale: 2,
          responseText: 'Bis spät in die Nacht werden alte Pokal-Anekdoten erzählt – Ihre Beliebtheit bei den Fans steigt sprunghaft.',
        },
      },
      {
        label: 'Nur Videogruß schicken wegen Taktik-Vorbereitung',
        hint: '-2 Fanbeliebtheit, +2 Vorstandsvertrauen',
        effects: {
          fanPopularity: -2,
          boardConfidence: 2,
          responseText: 'Der Gruß wird beklatscht, doch manch alter Hase hätte sich ein persönliches Handshake gewünscht.',
        },
      },
    ],
  },
  {
    id: 'ev_physio_wundermittel',
    category: 'TEAM',
    title: 'Neuer Fitness-Trend: Eisbäder & Rote-Bete-Shots',
    description:
      'Ihr Athletiktrainer möchte die gesamte Mannschaft auf ein neuartiges Regenerationsprogramm umstellen.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: 'Programm komplett finanzieren',
        hint: '-18.000 € Kasse, +8 Frische, +2 Kondition',
        effects: {
          balance: -18000,
          freshness: 8,
          stamina: 2,
          responseText: 'Zähneklappernd steigen die Profis aus der Eistonne – fühlen sich am nächsten Tag aber taufrisch.',
        },
      },
      {
        label: 'Beim klassischen Auslaufen bleiben',
        hint: 'Keine Kosten, +1 Moral',
        effects: {
          morale: 1,
          responseText: 'Bewährte Methoden bleiben im Einsatz. Das Budget dankt es.',
        },
      },
    ],
  },
  {
    id: 'ev_stadionwurst_skandal',
    category: 'FINANZEN',
    title: 'Qualitätskontrolle bei der Stadionwurst',
    description:
      'In Fanforen kursieren Beschwerden, die Halbzeit-Bratwurst sei zuletzt „eher lauwarm“ gewesen.',
    conditions: { minWeek: 3 },
    options: [
      {
        label: 'Neuen Caterer mit Qualitätsgarantie verpflichten',
        hint: '-25.000 € Umstellung, +6 Fanbeliebtheit',
        effects: {
          balance: -25000,
          fanPopularity: 6,
          responseText: 'Knusprig, heiß und mit Senf nach Wahl – die Nordkurve skandiert bereits am Samstag.',
        },
      },
      {
        label: 'Preise leicht senken & auf Besserung hoffen',
        hint: '-5.000 € Ausgleich, +2 Fanbeliebtheit',
        effects: {
          balance: -5000,
          fanPopularity: 2,
          responseText: 'Immerhin günstig – die Stimmung bleibt gelassen.',
        },
      },
    ],
  },
  {
    id: 'ev_vorstand_krisensitzung',
    category: 'VORSTAND',
    title: 'Spontaner Anruf vom Präsidenten',
    description:
      'Der Vereinspräsident möchte beim Mittagessen über die langfristige sportliche Ausrichtung sprechen und fragt nach Ihrer Einschätzung.',
    conditions: { minWeek: 4 },
    options: [
      {
        label: 'Jugendförderung und wirtschaftliche Vernunft betonen',
        hint: '+5 Vorstandsvertrauen',
        effects: {
          boardConfidence: 5,
          responseText: 'Genau das wollte der Aufsichtsrat hören. Ihr Rückhalt in der Führungsetage wächst.',
        },
      },
      {
        label: 'Mutig Investitionen für den Kader einfordern',
        hint: '+150.000 € Sondermittel, -3 Vorstandsvertrauen',
        effects: {
          balance: 150000,
          boardConfidence: -3,
          responseText: 'Der Präsident gibt murrend etwas Geld frei, erwartet dafür nun aber prompte Ergebnisse.',
        },
      },
    ],
  },
  {
    id: 'ev_pk_abstiegsangst',
    category: 'PRESSE',
    title: 'Pressekonferenz: „Droht der Absturz in den Tabellenkeller?“',
    description:
      'Nach dem Blick auf die Tabelle wird die Tonlage im Presseraum rauer. Ein Journalist fragt direkt, ob die Mannschaft dem Druck im unteren Tabellendrittel gewachsen ist.',
    conditions: { minRank: 13, minWeek: 5 },
    options: [
      {
        label: '„Wir stellen uns dem Kampf – Schulterschluss mit den Fans!“',
        hint: '+5 Fanbeliebtheit, +4 Moral, -2 Vorstandsvertrauen',
        effects: {
          fanPopularity: 5,
          morale: 4,
          boardConfidence: -2,
          responseText: 'Ihre kämpferische Rede elektrisiert die Kurve, doch im Vorstand wird die defensive Tabellensituation kritisch beäugt.',
        },
      },
      {
        label: '„Ruhe bewahren, intern analysieren, Punkte sammeln.“',
        hint: '+4 Vorstandsvertrauen, -2 Fanbeliebtheit',
        effects: {
          boardConfidence: 4,
          fanPopularity: -2,
          responseText: 'Der Aufsichtsrat begrüßt die Sachlichkeit, einige Fans wünschen sich aber mehr Leidenschaft.',
        },
      },
      {
        label: 'Sich schützend vor den Kader stellen & Kritik abfangen',
        hint: '+6 Moral, +2 Fanbeliebtheit, -3 Vorstandsvertrauen',
        effects: {
          morale: 6,
          fanPopularity: 2,
          boardConfidence: -3,
          responseText: 'Die Kabine dankt Ihnen die Rückendeckung geschlossen – auf dem Platz will man es Ihnen zurückzahlen.',
        },
      },
    ],
  },
  {
    id: 'ev_pk_titelkampf',
    category: 'PRESSE',
    title: 'Pressekonferenz: „Reif für ganz oben?“',
    description:
      'Aufgrund der starken Tabellenposition drängen die Medien auf eine Kampfansage an die Konkurrenz an der Tabellenspitze.',
    conditions: { maxRank: 4, minWeek: 6 },
    options: [
      {
        label: 'Selbstbewusst die Spitzenplätze als Ziel ausrufen',
        hint: '+6 Fanbeliebtheit, +3 Moral, -2 Vorstandsvertrauen bei hohem Anspruch',
        effects: {
          fanPopularity: 6,
          morale: 3,
          boardConfidence: -2,
          responseText: 'Die Schlagzeilen sind Ihnen sicher – die Stadt träumt bereits vom ganz großen Wurf.',
        },
      },
      {
        label: 'Bescheiden bleiben: „Wir denken nur von Spiel zu Spiel.“',
        hint: '+5 Vorstandsvertrauen, +1 Frische',
        effects: {
          boardConfidence: 5,
          freshness: 1,
          responseText: 'Professionelle Erdung: Der Vorstand lobt das ruhige Arbeiten ohne Abheben.',
        },
      },
    ],
  },
  {
    id: 'ev_pk_taktikdebatte',
    category: 'PRESSE',
    title: 'Pressekonferenz: Debatte um Spielphilosophie',
    description:
      'Auf der PK hakt ein Taktik-Blogger nach, warum bestimmte Automatismen noch nicht greifen und ob Sie personell umbauen wollen.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: 'Transparent erklären & den Spielplan verteidigen',
        hint: '+3 Moral, +3 Vorstandsvertrauen',
        effects: {
          morale: 3,
          boardConfidence: 3,
          responseText: 'Die klare Linie überzeugt Fachpresse und Mannschaft gleichermaßen.',
        },
      },
      {
        label: 'Mehr Konkurrenzkampf ankündigen: „Jeder muss liefern!“',
        hint: '+2 Kondition, -3 Moral, +2 Vorstandsvertrauen',
        effects: {
          stamina: 2,
          morale: -3,
          boardConfidence: 2,
          responseText: 'Einige Reservisten wittern Morgenluft, bei etablierten Kräften sorgt die Ansage für Stirnrunzeln.',
        },
      },
      {
        label: 'Mit den Fans im Herzen: „Spektakel statt Schablonen!“',
        hint: '+5 Fanbeliebtheit, +2 Moral, -2 Vorstandsvertrauen',
        effects: {
          fanPopularity: 5,
          morale: 2,
          boardConfidence: -2,
          responseText: 'Ein klares Bekenntnis zum Offensivgeist – die Ränge honorieren den Mut.',
        },
      },
    ],
  },
  {
    id: 'ev_pk_schiedsrichter',
    category: 'PRESSE',
    title: 'Pressekonferenz: Diskussion um Schiedsrichter-Linie',
    description:
      'Nach strittigen Entscheidungen der letzten Wochen wollen die Reporter ein klares Statement zur Schiedsrichterleistung.',
    conditions: { minWeek: 3 },
    options: [
      {
        label: 'Deutliche Worte finden („Das war klar benachteiligend!“)',
        hint: '-15.000 € Verbandsstrafe, +5 Fanbeliebtheit, +3 Moral',
        effects: {
          balance: -15000,
          fanPopularity: 5,
          morale: 3,
          responseText: 'Die Fans feiern Ihren Klartext, doch der Verband bittet prompt mit 15.000 € zur Kasse.',
        },
      },
      {
        label: 'Diplomatisch abmoderieren („Fehler passieren auf beiden Seiten“)',
        hint: '+4 Vorstandsvertrauen, -1 Fanbeliebtheit',
        effects: {
          boardConfidence: 4,
          fanPopularity: -1,
          responseText: 'Souverän und ohne Geldstrafe – der Vorstand schätzt Ihre Besonnenheit.',
        },
      },
    ],
  },
  {
    id: 'ev_wetter_starkregen',
    category: 'KURIOSE',
    title: 'Wetter-Alarm: Sintflutartiger Dauerregen',
    description:
      'Seit 48 Stunden schüttet es unaufhörlich über dem Stadiongelände. Auf dem Platz bilden sich tiefe Pfützen.',
    conditions: { minWeek: 2, minTurfCondition: 35 },
    options: [
      {
        label: 'Mobile Absauganlagen & Drainageteam anfordern',
        hint: '-28.000 € Kasse, +4 Rasenzustand',
        effects: {
          balance: -28000,
          turfCondition: 4,
          responseText: 'Die Pumpen laufen die ganze Nacht durch – das Geläuf übersteht das Unwetter unbeschadet.',
        },
      },
      {
        label: 'Training in die Halle verlegen & Regen abwarten',
        hint: 'Keine Kosten, -14 Rasenzustand, +2 Frische',
        effects: {
          turfCondition: -14,
          freshness: 2,
          responseText: 'Die Spieler bleiben trocken, aber der Hauptplatz hat sichtlich unter dem Wasser gelitten.',
        },
      },
    ],
  },
  {
    id: 'ev_wetter_frost',
    category: 'KURIOSE',
    title: 'Wetter-Umschwung: Nächtlicher Bodenfrost',
    description:
      'Eine unerwartete Kältewelle lässt die Rasennarbe anfrieren. Der Platzwart meldet harte, unebene Stellen auf beiden Flügeln.',
    conditions: { minWeek: 10, minTurfCondition: 35 },
    options: [
      {
        label: 'Abdeckplanen & Spezialheizgebläse mieten',
        hint: '-35.000 € Kasse, nur -2 Rasenzustand',
        effects: {
          balance: -35000,
          turfCondition: -2,
          boardConfidence: 1,
          responseText: 'Der Kraftakt des Greenkeeper-Teams rettet die Bespielbarkeit des Rasens.',
        },
      },
      {
        label: 'Kosten sparen & auf Tauwetter hoffen',
        hint: 'Keine Kosten, -16 Rasenzustand, Verletzungsrisiko',
        effects: {
          turfCondition: -16,
          injureRandomPlayer: true,
          responseText: 'Auf dem brettharten Untergrund zieht sich ein Spieler beim Sprintprompt eine Zerrung zu.',
        },
      },
    ],
  },
  {
    id: 'ev_wetter_hitzewelle',
    category: 'KURIOSE',
    title: 'Wetter-Extrem: Hitzewelle trocknet Rasen aus',
    description:
      'Praller Sonnenschein und 34 Grad setzen dem Stadionrasen schwer zu. Ohne Zusatzbewässerung droht ein holpriger Acker.',
    conditions: { minTurfCondition: 40 },
    options: [
      {
        label: 'Intensive Bewässerung & Rasendünger aktivieren',
        hint: '-16.000 € Kasse, +6 Rasenzustand, +3 Frische',
        effects: {
          balance: -16000,
          turfCondition: 6,
          freshness: 3,
          responseText: 'Sattgrün und kühlende Trinkpausen – perfekte Bedingungen trotz Sommerhitze.',
        },
      },
      {
        label: 'Wasserkosten einsparen',
        hint: '-10 Rasenzustand, -4 Frische',
        effects: {
          turfCondition: -10,
          freshness: -4,
          responseText: 'Der Staub wirbelt über den Strafraum, und die Spieler wirken nach der Einheit ausgelaugt.',
        },
      },
    ],
  },
  {
    id: 'ev_finanzen_sparpaket',
    category: 'FINANZEN',
    title: 'Kassenwart schlägt Alarm wegen Liquidität',
    description:
      'Angesichts des knappen Kontostands bittet die Finanzabteilung um kurzfristige Entlastung oder kreative Zusatzeinnahmen.',
    conditions: { maxBalance: 400000, minWeek: 2 },
    options: [
      {
        label: 'VIP-Hospitality-Paket für Sponsoren vermarkten',
        hint: '+110.000 € Einnahme, -3 Fanbeliebtheit',
        effects: {
          balance: 110000,
          fanPopularity: -3,
          boardConfidence: 3,
          responseText: 'Lokale Unternehmen greifen zu – das Konto atmet auf, auch wenn auf den Rängen über „Eventpublikum“ gemurrt wird.',
        },
      },
      {
        label: 'Reise- und Hotelkosten der Auswärtsfahrten deckeln',
        hint: '+65.000 € Ersparnis, -3 Moral, +3 Vorstandsvertrauen',
        effects: {
          balance: 65000,
          morale: -3,
          boardConfidence: 3,
          responseText: 'Statt Luxushotel gibt es nun den Mannschaftsbus am Spieltag – wirtschaftlich vernünftig.',
        },
      },
    ],
  },
  {
    id: 'ev_finanzen_ueberschuss',
    category: 'FINANZEN',
    title: 'Volle Kassen wecken Erwartungen',
    description:
      'Ein Wirtschaftsmagazin hebt die komfortable Finanzlage Ihres Clubs hervor. Fans hoffen auf eine Geste, der Vorstand auf Disziplin.',
    conditions: { minBalance: 4000000, minWeek: 4 },
    options: [
      {
        label: 'Freibier & Fan-Aktion beim nächsten Heimspiel spendieren',
        hint: '-35.000 € Kasse, +8 Fanbeliebtheit, +3 Moral',
        effects: {
          balance: -35000,
          fanPopularity: 8,
          morale: 3,
          responseText: 'Großartige Geste! Im Stadion herrscht schon vor dem Anpfiff Volksfeststimmung.',
        },
      },
      {
        label: 'Rücklagen für künftige Transfers zusammenhalten',
        hint: '+5 Vorstandsvertrauen, -1 Fanbeliebtheit',
        effects: {
          boardConfidence: 5,
          fanPopularity: -1,
          responseText: 'Der Aufsichtsrat lobt Ihre hanseatische Kaufmannsmentalität.',
        },
      },
    ],
  },
  {
    id: 'ev_vorstand_vertrauensfrage',
    category: 'VORSTAND',
    title: 'Krisengipfel im Sitzungszimmer',
    description:
      'Das Vorstandsvertrauen ist spürbar gesunken. Die Clubführung erwartet heute einen überzeugenden Plan für die Trendwende.',
    conditions: { maxBoardConfidence: 52, minWeek: 5 },
    options: [
      {
        label: 'Detailanalyse vorlegen & taktische Korrekturen zusagen',
        hint: '+6 Vorstandsvertrauen, +2 Moral',
        effects: {
          boardConfidence: 6,
          morale: 2,
          responseText: 'Ihre fundierte Aufarbeitung beruhigt die Gremien – Sie erhalten frischen Kredit.',
        },
      },
      {
        label: 'Erfolgsprämie für den Kader ausloben',
        hint: '-45.000 € Kasse, +7 Moral, +4 Vorstandsvertrauen',
        effects: {
          balance: -45000,
          morale: 7,
          boardConfidence: 4,
          responseText: 'Die Mannschaft reagiert hochmotiviert auf den zusätzlichen Anreiz.',
        },
      },
    ],
  },
  {
    id: 'ev_team_kapitaensrat',
    category: 'TEAM',
    title: 'Mannschaftsrat bittet um Gespräch',
    description:
      'Nach intensiven Trainingswochen klopft der Mannschaftsrat an Ihre Tür und schlägt vor, den Schwerpunkt stärker auf Regeneration zu legen.',
    conditions: { minWeek: 4 },
    options: [
      {
        label: 'Zusätzliche Pause gewähren & Intensität drosseln',
        hint: '+6 Frische, +4 Moral, -2 Kondition',
        effects: {
          freshness: 6,
          morale: 4,
          stamina: -2,
          responseText: 'Die Spieler nehmen das Vertrauen dankbar an und wirken auf dem Platz wieder spritziger.',
        },
      },
      {
        label: 'Trainingsplan hart durchziehen',
        hint: '+3 Kondition, -3 Moral, +2 Vorstandsvertrauen',
        effects: {
          stamina: 3,
          morale: -3,
          boardConfidence: 2,
          responseText: 'Murrend ziehen die Profis ihre Sprints durch – die Grundlagenausdauer steigt.',
        },
      },
    ],
  },
  {
    id: 'ev_vorstand_autogrammstunde',
    category: 'VORSTAND',
    title: 'Großer Familientag im Einkaufszentrum',
    description:
      'Die Marketingabteilung organisiert ein großes Fan-Event in der Innenstadt und bittet um aktive Teilnahme des Lizenzspielerkaders.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: 'Mit dem gesamten Kader anrücken',
        hint: '+40.000 € Merchandising-Erlös, +6 Fanbeliebtheit, -3 Frische',
        effects: {
          balance: 40000,
          fanPopularity: 6,
          freshness: -3,
          responseText: 'Hunderte Kinder holen sich Autogramme – ein voller Erfolg für Image und Kasse.',
        },
      },
      {
        label: 'Kleine Delegation aus Ersatzspielern schicken',
        hint: '+15.000 € Erlös, +2 Fanbeliebtheit',
        effects: {
          balance: 15000,
          fanPopularity: 2,
          responseText: 'Die Stammelf regeneriert weiter, während die Nachwuchsspieler sympathisch Werbung machen.',
        },
      },
    ],
  },
  {
    id: 'ev_presse_geruecht',
    category: 'PRESSE',
    title: 'Pressekonferenz: Abwerbe-Gerücht um Leistungsträger',
    description:
      'Die Lokalzeitung spekuliert auf Seite 1 über ein angebliches Interesse eines Rivalen an einem Ihrer besten Spieler.',
    conditions: { minWeek: 3 },
    options: [
      {
        label: 'Gerücht kategorisch dementieren („Unverkäuflich!“)',
        hint: '+3 Vorstandsvertrauen, +4 Moral, +2 Fanbeliebtheit',
        effects: {
          boardConfidence: 3,
          morale: 4,
          fanPopularity: 2,
          responseText: 'Klares Signal in die Kabine und auf die Tribüne: Der Stamm bleibt zusammen.',
        },
      },
      {
        label: 'Marktwert-Poker betreiben („Jeder hat seinen Preis“)',
        hint: '+25.000 € Sponsoring-Aufmerksamkeit, -2 Moral, -2 Fanbeliebtheit',
        effects: {
          balance: 25000,
          morale: -2,
          fanPopularity: -2,
          responseText: 'Die kühle Kalkulation sorgt für Aufmerksamkeit, verunsichert aber Teile der Anhängerschaft.',
        },
      },
    ],
  },
  {
    id: 'ev_team_standardspecial',
    category: 'TEAM',
    title: 'Club-Ikone bietet Standard-Spezialtraining an',
    description:
      'Ein ehemaliger Freistoß-Spezialist Ihres Vereins schaut beim Training vorbei und bietet an, eine Sondereinheit für ruhende Bälle zu leiten.',
    conditions: { minWeek: 2 },
    options: [
      {
        label: 'Trainer-Legende für eine Einheit engagieren',
        hint: '-24.000 € Honorar, +5 Moral, +2 Kondition, +3 Fanbeliebtheit',
        effects: {
          balance: -24000,
          morale: 5,
          stamina: 2,
          fanPopularity: 3,
          responseText: 'Die Kniffe aus den Neunzigern sitzen noch! Die Spieler saugen jeden Tipp begierig auf.',
        },
      },
      {
        label: 'Freundlich Kaffee trinken, aber regulär trainieren',
        hint: '+2 Vorstandsvertrauen',
        effects: {
          boardConfidence: 2,
          responseText: 'Sympathisches Wiedersehen am Spielfeldrand ohne Zusatzkosten.',
        },
      },
    ],
  },
];

const FIRST_NAMES_DE = [
  'Lukas', 'Jonas', 'Maximilian', 'Leon', 'Tim', 'Julian', 'Niklas', 'Florian', 'Tobias', 'Fabian',
  'Moritz', 'Jan', 'Philipp', 'Kevin', 'Dennis', 'Felix', 'Marco', 'Sebastian', 'Christian', 'Stefan',
  'Patrick', 'Bastian', 'Matthias', 'Marcel', 'David', 'Robin', 'Timo', 'Kai', 'Paul', 'Luca',
  'Noah', 'Finn', 'Elias', 'Ben', 'Matteo', 'Tom', 'Erik', 'Anton', 'Henrik', 'Dominik',
];

const FIRST_NAMES_INTL = [
  'Mateo', 'Lucas', 'Hugo', 'Diogo', 'Rafael', 'Sven', 'Mikkel', 'Kacper', 'Marek', 'Dario',
  'Luka', 'Ante', 'Yannick', 'Olivier', 'Koji', 'Min-Jae', 'Ibrahim', 'Moussa', 'Kofi', 'Liam',
];

const LAST_NAMES_DE = [
  'Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann',
  'Schäfer', 'Koch', 'Bauer', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Schwarz', 'Zimmermann',
  'Braun', 'Krüger', 'Hofmann', 'Hartmann', 'Lange', 'Schmitt', 'Werner', 'Schmitz', 'Krause', 'Meier',
  'Lehmann', 'Schmid', 'Schulze', 'Maier', 'Köhler', 'Herrmann', 'König', 'Walter', 'Mayer', 'Huber',
  'Kaiser', 'Fuchs', 'Peters', 'Lang', 'Scholz', 'Möller', 'Weiß', 'Jung', 'Hahn', 'Keller',
  'Vogel', 'Friedrich', 'Günther', 'Berger', 'Winkler', 'Roth', 'Beck', 'Lorenz', 'Baumann', 'Franke',
];

const LAST_NAMES_INTL = [
  'Silva', 'Santos', 'Costa', 'Novak', 'Kowalski', 'Horvat', 'Babic', 'Lindqvist', 'Nielssen', 'Moreau',
  'Laurent', 'Rossi', 'Conti', 'Sato', 'Takahashi', 'Kone', 'Diallo', 'Mensah', 'Alvarez', 'Gomez',
];

const SPECIAL_ABILITIES: SpecialAbility[] = [
  'Elfmetertöter',
  'Freistoßspezialist',
  'Kopfballungeheuer',
  'Flankengott',
  'Laufwunder',
  'Joker',
  'Abwehrchef',
  'Knipser',
];

let playerSeq = 1000;

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function calculateMarketValue(strength: number, age: number, talent: number, position: Position): number {
  const baseByStrength = Math.pow(strength, 2.55) * 28000;
  const ageMult = age <= 21 ? 1.38 : age <= 25 ? 1.25 : age <= 28 ? 1.05 : age <= 31 ? 0.72 : 0.42;
  const talentMult = 0.8 + talent * 0.11;
  const posMult = position === 'ST' || position === 'OM' ? 1.15 : position === 'TW' ? 0.88 : 1.0;
  const raw = baseByStrength * ageMult * talentMult * posMult;
  return Math.round(raw / 10000) * 10000;
}

export function calculateWeeklySalary(strength: number, marketValue: number): number {
  const base = Math.round((Math.pow(strength, 2.2) * 380 + marketValue * 0.0022) / 500) * 500;
  return Math.max(2500, base);
}

function getSecondaryPosition(pos: Position, rng: RNG = getRNG()): Position | undefined {
  const map: Partial<Record<Position, Position>> = {
    IV: 'DM',
    LV: 'LA',
    RV: 'RA',
    DM: 'ZM',
    ZM: 'OM',
    OM: 'ST',
    LA: 'ST',
    RA: 'ST',
    ST: 'OM',
  };
  return rng.rand() < 0.55 ? map[pos] : undefined;
}

function pickSpecialAbility(pos: Position, rng: RNG = getRNG()): SpecialAbility | null {
  if (rng.rand() > 0.34) return null;
  if (pos === 'TW') return 'Elfmetertöter';
  if (pos === 'IV') return rng.rand() < 0.65 ? 'Abwehrchef' : 'Kopfballungeheuer';
  if (pos === 'LV' || pos === 'RV' || pos === 'LA' || pos === 'RA') return rng.rand() < 0.6 ? 'Flankengott' : 'Laufwunder';
  if (pos === 'DM' || pos === 'ZM') return rng.rand() < 0.5 ? 'Laufwunder' : 'Freistoßspezialist';
  if (pos === 'OM') return rng.rand() < 0.5 ? 'Freistoßspezialist' : 'Joker';
  if (pos === 'ST') return rng.pick(['Knipser', 'Kopfballungeheuer', 'Joker']);
  return rng.pick(SPECIAL_ABILITIES);
}

export function generatePlayer(
  clubId: string | null,
  position: Position,
  targetStrength: number,
  ageOverride?: number,
  rng: RNG = getRNG()
): Player {
  playerSeq += 1;
  const isIntl = rng.rand() < 0.28;
  const firstName = isIntl ? rng.pick(FIRST_NAMES_INTL) : rng.pick(FIRST_NAMES_DE);
  const lastName = isIntl ? rng.pick(LAST_NAMES_INTL) : rng.pick(LAST_NAMES_DE);
  const age = ageOverride ?? rng.randInt(18, 34);
  const strength = clamp(Math.round(targetStrength + (rng.rand() * 2.4 - 1.2)), 2, 12);
  const talent = clamp(strength >= 9 ? rng.randInt(3, 5) : rng.randInt(2, 5), 1, 5);
  const marketValue = calculateMarketValue(strength, age, talent, position);
  const salary = calculateWeeklySalary(strength, marketValue);

  return {
    id: `pl_${playerSeq}_${rng.rand().toString(36).slice(2, 6)}`,
    firstName,
    lastName,
    age,
    nationality: isIntl ? rng.pick(['AT', 'CH', 'NL', 'FR', 'ES', 'HR', 'DK', 'JP', 'BR']) : 'DE',
    position,
    secondaryPosition: getSecondaryPosition(position, rng),
    strength,
    form: rng.randInt(5, 8),
    stamina: rng.randInt(68, 86),
    freshness: rng.randInt(78, 95),
    morale: rng.randInt(70, 88),
    talent,
    salary,
    contractYears: rng.randInt(1, 4),
    marketValue,
    specialAbility: pickSpecialAbility(position, rng),
    injuredWeeks: 0,
    suspendedMatches: 0,
    yellowCards: 0,
    redCards: 0,
    seasonGoals: 0,
    seasonAssists: 0,
    seasonMatches: 0,
    ratingSum: 0,
    ratingCount: 0,
    clubId,
    onTransferList: false,
    askingPrice: Math.round((marketValue * (1.05 + rng.rand() * 0.2)) / 10000) * 10000,
  };
}

const SQUAD_BLUEPRINT: Position[] = [
  'TW', 'TW', 'TW',
  'IV', 'IV', 'IV', 'IV',
  'LV', 'LV', 'RV', 'RV',
  'DM', 'DM', 'ZM', 'ZM', 'ZM',
  'OM', 'LA', 'RA',
  'ST', 'ST', 'ST',
];

export const DEFAULT_TRAINING_SCHEDULE: WeeklySchedule = [
  ['COND', 'TACTIC', 'TECH'],
  ['TECH', 'SHOOT', 'TEAM'],
  ['COND', 'SETPIECE', 'REGEN'],
  ['TACTIC', 'SHOOT', 'TECH'],
  ['SETPIECE', 'PENALTY', 'REGEN'],
];

/**
 * Generates a proper 18-team double round-robin schedule using the Berger circle algorithm.
 */
export function generateLeagueFixtures(
  clubIds: string[],
  competition: 'LIGA1' | 'LIGA2',
  season: number
): MatchFixture[] {
  const n = clubIds.length; // 18
  const teams = [...clubIds];
  // Shuffle order slightly per season
  for (let i = teams.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [teams[i], teams[j]] = [teams[j], teams[i]];
  }

  const rounds = n - 1; // 17
  const half = n / 2; // 9
  const firstHalf: MatchFixture[] = [];

  const rotating = teams.slice(1);
  const fixed = teams[0];

  for (let r = 0; r < rounds; r++) {
    const roundNumber = r + 1;
    const roundTeams = [fixed, ...rotating];
    for (let m = 0; m < half; m++) {
      const t1 = roundTeams[m];
      const t2 = roundTeams[n - 1 - m];
      const swapHome = (r + m) % 2 === 1;
      const homeClubId = swapHome ? t2 : t1;
      const awayClubId = swapHome ? t1 : t2;
      firstHalf.push({
        id: `${competition}_s${season}_r${roundNumber}_m${m}`,
        competition,
        round: roundNumber,
        homeClubId,
        awayClubId,
        homeGoals: null,
        awayGoals: null,
        played: false,
        attendance: 0,
      });
    }
    // Rotate clockwise
    const last = rotating.pop()!;
    rotating.unshift(last);
  }

  // Second half (Rückrunde) mirrors Home/Away
  const secondHalf: MatchFixture[] = firstHalf.map((fix, idx) => ({
    id: `${competition}_s${season}_r${fix.round + rounds}_m${idx % half}`,
    competition,
    round: fix.round + rounds,
    homeClubId: fix.awayClubId,
    awayClubId: fix.homeClubId,
    homeGoals: null,
    awayGoals: null,
    played: false,
    attendance: 0,
  }));

  return [...firstHalf, ...secondHalf];
}

export function generatePokalRound1(clubs: Record<string, Club>, season: number): MatchFixture[] {
  const proClubs = Object.values(clubs).filter(
    (c) => (c.league === 1 || c.league === 2) && !c.activeSanctions?.pokalBannedNextSeason
  );
  const amateurClubs = Object.values(clubs).filter((c) => c.league === 0);

  const shuffledPros = [...proClubs].sort(() => Math.random() - 0.5);
  const targetAmateursCount = Math.max(0, 64 - shuffledPros.length);
  const shuffledAmateurs = [...amateurClubs].sort(() => Math.random() - 0.5).slice(0, targetAmateursCount);

  const fixtures: MatchFixture[] = [];
  const tiesWithAmateurs = Math.min(shuffledAmateurs.length, shuffledPros.length);
  for (let i = 0; i < tiesWithAmateurs; i++) {
    fixtures.push({
      id: `POKAL_s${season}_r1_m${i}`,
      competition: 'POKAL',
      round: 1,
      homeClubId: shuffledAmateurs[i].id,
      awayClubId: shuffledPros[i].id,
      homeGoals: null,
      awayGoals: null,
      played: false,
      attendance: 0,
    });
  }

  for (let j = tiesWithAmateurs; j < shuffledPros.length; j += 2) {
    if (j + 1 < shuffledPros.length) {
      fixtures.push({
        id: `POKAL_s${season}_r1_m${fixtures.length}`,
        competition: 'POKAL',
        round: 1,
        homeClubId: shuffledPros[j].id,
        awayClubId: shuffledPros[j + 1].id,
        homeGoals: null,
        awayGoals: null,
        played: false,
        attendance: 0,
      });
    }
  }

  return fixtures;
}

export function buildSeasonCalendar(): CalendarWeek[] {
  // 42 weeks: 34 League matchdays + 6 Pokal rounds + 1 Winterpause + 2 Relegation legs
  const calendar: CalendarWeek[] = [];
  let week = 1;
  let lRound = 1;

  const pushLiga = () => {
    calendar.push({
      week: week++,
      type: 'LIGA',
      label: `${lRound}. Spieltag`,
      leagueRound: lRound,
      isEvening: lRound % 4 === 0,
    });
    lRound += 1;
  };
  const pushPokal = (pr: number, name: string) => {
    calendar.push({
      week: week++,
      type: 'POKAL',
      label: name,
      pokalRound: pr,
      isEvening: true,
    });
  };

  pushPokal(1, 'Pokal 1. Hauptrunde');
  for (let i = 0; i < 6; i++) pushLiga(); // Spieltag 1-6
  pushPokal(2, 'Pokal 2. Hauptrunde');
  for (let i = 0; i < 5; i++) pushLiga(); // Spieltag 7-11
  pushPokal(3, 'Pokal Achtelfinale');
  for (let i = 0; i < 6; i++) pushLiga(); // Spieltag 12-17 (Ende Hinrunde)

  calendar.push({
    week: week++,
    type: 'WINTERPAUSE',
    label: 'Winterpause & Trainingslager',
    isEvening: false,
  });

  for (let i = 0; i < 5; i++) pushLiga(); // Spieltag 18-22
  pushPokal(4, 'Pokal Viertelfinale');
  for (let i = 0; i < 5; i++) pushLiga(); // Spieltag 23-27
  pushPokal(5, 'Pokal Halbfinale');
  for (let i = 0; i < 6; i++) pushLiga(); // Spieltag 28-33
  pushLiga(); // Spieltag 34 (Saisonfinale Liga)
  pushPokal(6, 'Pokal-Finale in Berlin');
  calendar.push({
    week: week++,
    type: 'RELEGATION',
    label: 'Relegation Hinspiel (1. / 2. Liga)',
    relegationLeg: 1,
    isEvening: true,
  });
  calendar.push({
    week: week++,
    type: 'RELEGATION',
    label: 'Relegation Rückspiel (1. / 2. Liga)',
    relegationLeg: 2,
    isEvening: true,
  });

  return calendar;
}

export function createInitialGameState(userClubId: string, managerName: string): GameState {
  playerSeq = 1000;
  const clubs: Record<string, Club> = {};
  const players: Record<string, Player> = {};

  CLUB_TEMPLATES.forEach((tpl, idx) => {
    const clubPlayers: Player[] = SQUAD_BLUEPRINT.map((pos, pIdx) => {
      // Create realistic internal squad variance (stars + backups + youngsters)
      const tierOffset = pIdx % 3 === 0 ? 0.9 : pIdx % 3 === 1 ? -0.1 : -1.0;
      return generatePlayer(tpl.id, pos, tpl.baseStrength + tierOffset);
    });

    clubPlayers.forEach((p) => {
      players[p.id] = p;
    });

    const sponsorBase = SPONSOR_POOL[idx % SPONSOR_POOL.length];
    const leagueFactor = tpl.league === 1 ? 1.15 + (tpl.reputation - 70) * 0.025 : 0.45 + (tpl.reputation - 55) * 0.015;
    const sponsor: SponsorDeal = {
      ...sponsorBase,
      weeklyIncome: Math.round((sponsorBase.weeklyIncome * Math.max(0.35, leagueFactor)) / 1000) * 1000,
      winBonus: Math.round((sponsorBase.winBonus * Math.max(0.35, leagueFactor)) / 1000) * 1000,
      titleBonus: Math.round((sponsorBase.titleBonus * Math.max(0.4, leagueFactor)) / 10000) * 10000,
      weeksRemaining: randInt(24, 42),
    };

    const formation = idx % 4 === 0 ? '4-2-3-1' : idx % 3 === 0 ? '4-3-3' : idx % 5 === 0 ? '3-5-2' : '4-4-2';

    const totalCap = tpl.standing + tpl.seated + tpl.vip;
    const initArrivalLvl = totalCap >= 55000 ? 2 : totalCap >= 36000 ? 1 : 0;

    clubs[tpl.id] = {
      id: tpl.id,
      name: tpl.name,
      shortName: tpl.shortName,
      city: tpl.city,
      league: tpl.league,
      crest: tpl.crest,
      reputation: tpl.reputation,
      balance: tpl.balance,
      loanDebt: 0,
      fanSatisfaction: tpl.league === 1 ? 72 : 66,
      stadium: {
        name: tpl.stadiumName,
        standingCapacity: tpl.standing,
        seatedCapacity: tpl.seated,
        vipCapacity: tpl.vip,
        ticketPriceStanding: tpl.league === 1 ? 18 : 14,
        ticketPriceSeated: tpl.league === 1 ? 44 : 32,
        ticketPriceVip: tpl.league === 1 ? 160 : 110,
        floodlightLevel: tpl.league === 1 ? 2 : 1,
        pitchHeating: tpl.league === 1,
        turfCondition: randInt(84, 98),
        youthAcademyLevel: tpl.reputation >= 80 ? 3 : tpl.reputation >= 68 ? 2 : 1,
        activeUpgrade: null,
        periphery: {
          parking: initArrivalLvl as 0 | 1 | 2,
          transit: initArrivalLvl as 0 | 1 | 2,
          gastronomy: tpl.league === 1 ? 1 : 0,
          fanShop: 0,
          security: tpl.league === 1 ? 1 : 0,
        },
        peripheryUpgrades: {},
      },
      sponsor,
      seasonGoal: tpl.goal,
      targetMinRank: tpl.targetMinRank,
      activeSanctions: {
        partialClosureMatchesRemaining: 0,
        partialClosureCapacityPercent: 0,
        ghostMatchesRemaining: 0,
        pokalBannedNextSeason: false,
        sponsorPenaltyApplied: false,
      },
      disciplinaryHistory: [],
      tactics: autoPickLineup(clubPlayers, formation),
    };
  });

  // Create 28 Amateur Clubs for Pokal Round 1
  AMATEUR_CLUB_NAMES.forEach((am, idx) => {
    const amId = `am_${idx + 1}`;
    const amPlayers: Player[] = SQUAD_BLUEPRINT.slice(0, 16).map((pos) => generatePlayer(amId, pos, 3.6));
    amPlayers.forEach((p) => {
      players[p.id] = p;
    });
    clubs[amId] = {
      id: amId,
      name: am.name,
      shortName: am.shortName,
      city: am.city,
      league: 0,
      isAmateur: true,
      fanSatisfaction: 65,
      crest: {
        shape: 'shield',
        pattern: 'stripes',
        primaryColor: am.color,
        secondaryColor: '#F8FAFC',
        accentColor: am.color,
      },
      reputation: 38,
      balance: 250000,
      loanDebt: 0,
      stadium: {
        name: `Sportpark ${am.city}`,
        standingCapacity: 5500,
        seatedCapacity: 1500,
        vipCapacity: 100,
        ticketPriceStanding: 12,
        ticketPriceSeated: 24,
        ticketPriceVip: 65,
        floodlightLevel: 1,
        pitchHeating: false,
        turfCondition: 78,
        youthAcademyLevel: 1,
        activeUpgrade: null,
        periphery: {
          parking: 0,
          transit: 0,
          gastronomy: 0,
          fanShop: 0,
          security: 0,
        },
        peripheryUpgrades: {},
      },
      sponsor: {
        id: `sp_am_${idx}`,
        name: 'Lokal-Bäckerei',
        industry: 'Handwerk',
        tagline: 'Frische Brötchen zur Halbzeit',
        weeklyIncome: 8000,
        winBonus: 2000,
        titleBonus: 25000,
        weeksRemaining: 40,
      },
      seasonGoal: 'Pokal-Sensation schaffen',
      targetMinRank: 1,
      activeSanctions: {
        partialClosureMatchesRemaining: 0,
        partialClosureCapacityPercent: 0,
        ghostMatchesRemaining: 0,
        pokalBannedNextSeason: false,
        sponsorPenaltyApplied: false,
      },
      disciplinaryHistory: [],
      tactics: autoPickLineup(amPlayers, '4-4-2'),
    };
  });

  // Generate ~48 Free Agents & Transfer Listed Stars across all positions and strengths
  const allPositions: Position[] = ['TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];
  for (let i = 0; i < 48; i++) {
    const pos = allPositions[i % allPositions.length];
    const targetStr = i < 12 ? randInt(8, 10) : i < 30 ? randInt(6, 8) : randInt(4, 6);
    const fa = generatePlayer(null, pos, targetStr, randInt(19, 31));
    fa.onTransferList = true;
    players[fa.id] = fa;
  }

  // Mark ~28 club players on transfer list initially
  const nonUserClubPlayers = Object.values(players).filter((p) => p.clubId && !p.clubId.startsWith('am_') && p.clubId !== userClubId);
  nonUserClubPlayers
    .sort(() => Math.random() - 0.5)
    .slice(0, 28)
    .forEach((p) => {
      p.onTransferList = true;
    });

  const l1Ids = Object.values(clubs)
    .filter((c) => c.league === 1)
    .map((c) => c.id);
  const l2Ids = Object.values(clubs)
    .filter((c) => c.league === 2)
    .map((c) => c.id);

  const fixturesL1 = generateLeagueFixtures(l1Ids, 'LIGA1', 1);
  const fixturesL2 = generateLeagueFixtures(l2Ids, 'LIGA2', 1);
  const pokalFixtures = generatePokalRound1(clubs, 1);
  const calendar = buildSeasonCalendar();
  const userClub = clubs[userClubId];

  const sponsorOffers = SPONSOR_POOL.slice(0, 3).map((sp) => ({
    ...sp,
    weeklyIncome: Math.round((sp.weeklyIncome * (userClub.league === 1 ? 1.15 : 0.5)) / 1000) * 1000,
    winBonus: Math.round((sp.winBonus * (userClub.league === 1 ? 1.1 : 0.5)) / 1000) * 1000,
    weeksRemaining: 36,
  }));

  const initialProspectCount =
    userClub.stadium.youthAcademyLevel === 3 ? 5 : userClub.stadium.youthAcademyLevel === 2 ? 4 : 3;
  const initialProspects = Array.from({ length: initialProspectCount }).map((_, idx) => {
    const pos = allPositions[(idx * 2) % allPositions.length];
    const age = idx === 0 ? 18 : idx % 2 === 0 ? 17 : 16;
    const baseStr = (userClub.league === 1 ? 4.2 : 3.4) + (age - 16) * 0.6;
    const sample = generatePlayer(null, pos, baseStr, age);
    const talent = clamp(2 + Math.floor(Math.random() * 4), 2, 5);
    const currentStrength = clamp(sample.strength, 2, 7);
    const potentialStrength = clamp(currentStrength + talent + (age === 16 ? 2 : 1), 6, 12);
    return {
      id: `yp_init_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      firstName: sample.firstName,
      lastName: sample.lastName,
      age,
      nationality: sample.nationality,
      position: pos,
      secondaryPosition: sample.secondaryPosition,
      currentStrength,
      talent,
      potentialStrength,
      specialAbility: sample.specialAbility,
      scoutingProgress: idx === 0 ? 100 : 40 + idx * 15,
      weeksInAcademy: 0,
    };
  });

  return {
    version: 1,
    manager: {
      name: managerName.trim() || 'Otto Rehagel Jr.',
      level: 1,
      xp: 0,
      boardConfidence: 74,
      fanPopularity: 68,
      trophies: 0,
      matchesManaged: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      fired: false,
    },
    season: 1,
    weekIndex: 0,
    calendar,
    phase: 'OFFICE',
    userClubId,
    clubs,
    players,
    fixturesL1,
    fixturesL2,
    pokalFixtures,
    pokalRound: 1,
    pokalWinnerId: null,
    relegationFixtures: [],
    trainingSchedule: DEFAULT_TRAINING_SCHEDULE.map((row) => [...row]) as WeeklySchedule,
    trainingCampBookedThisSeason: false,
    youthAcademy: {
      prospects: initialProspects,
      activeScoutingId: initialProspects[1]?.id ?? null,
      totalPromoted: 0,
    },
    news: [
      {
        id: 'news_welcome',
        season: 1,
        week: 1,
        category: 'VEREIN',
        title: `Willkommen bei ${userClub.name}, ${managerName.trim() || 'Cheftrainer'}!`,
        body: `Der Vorstand setzt großes Vertrauen in Ihre Arbeit. Saisonziel: ${userClub.seasonGoal}. Zum Auftakt wartet bereits die 1. Hauptrunde im Pokal!`,
        important: true,
      },
    ],
    financeHistory: [],
    pendingEvent: null,
    pendingDisciplinary: null,
    eventCooldowns: {},
    chronicle: [
      {
        id: 'chr_init_start',
        season: 1,
        week: 1,
        type: 'MILESTONE',
        title: `Amtsantritt bei ${userClub.name}`,
        description: `${managerName.trim() || 'Otto Rehagel Jr.'} übernimmt die sportliche Leitung in der ${userClub.league}. Liga.`,
        impactSummary: `Ziel: ${userClub.seasonGoal}`,
      },
    ],
    sponsorOffers,
    history: [],
    audioEnabled: true,
    lastSavedAt: new Date().toISOString(),
  };
}

export function formatEuro(amount: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatCompactEuro(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(2).replace('.', ',')} Mio. €`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)} Tsd. €`;
  }
  return `${sign}${Math.round(abs)} €`;
}

export function getPlayerName(p: Player): string {
  return `${p.firstName[0]}. ${p.lastName}`;
}

export function getPlayerFullName(p: Player): string {
  return `${p.firstName} ${p.lastName}`;
}

export function getPlayerAverageGrade(p: Player): string {
  if (p.ratingCount === 0) return '—';
  return (p.ratingSum / p.ratingCount).toFixed(2).replace('.', ',');
}

export const TRAINING_UNITS_INFO: Record<
  TrainingUnit,
  {
    label: string;
    short: string;
    desc: string;
    staminaDelta: number;
    freshnessDelta: number;
    moraleDelta: number;
    formChance: number;
  }
> = {
  COND: {
    label: 'Kondition & Waldlauf',
    short: 'Kondition',
    desc: 'Steigert Kondition deutlich, kostet aber spürbar Frische.',
    staminaDelta: 3.2,
    freshnessDelta: -4.2,
    moraleDelta: -0.6,
    formChance: 0.04,
  },
  TECH: {
    label: 'Technik & Kurzpass',
    short: 'Technik',
    desc: 'Fördert Ballsicherheit und Form bei moderater Belastung.',
    staminaDelta: 0.6,
    freshnessDelta: -1.6,
    moraleDelta: 0.5,
    formChance: 0.14,
  },
  TACTIC: {
    label: 'Taktiktafel & Laufwege',
    short: 'Taktik',
    desc: 'Verbessert Zusammenspiel ohne große körperliche Ermüdung.',
    staminaDelta: 0.3,
    freshnessDelta: -1.1,
    moraleDelta: 0.2,
    formChance: 0.12,
  },
  SHOOT: {
    label: 'Torschuss & Flanken',
    short: 'Torschuss',
    desc: 'Schärft den Abschluss – Spieler lieben diese Einheit.',
    staminaDelta: 0.8,
    freshnessDelta: -2.0,
    moraleDelta: 1.0,
    formChance: 0.16,
  },
  SETPIECE: {
    label: 'Freistöße & Ecken',
    short: 'Standards',
    desc: 'Erhöht Torgefahr bei ruhenden Bällen.',
    staminaDelta: 0.2,
    freshnessDelta: -1.0,
    moraleDelta: 0.4,
    formChance: 0.1,
  },
  REGEN: {
    label: 'Regeneration & Massage',
    short: 'Erholung',
    desc: 'Bringt Frische zurück und senkt das Verletzungsrisiko.',
    staminaDelta: -0.2,
    freshnessDelta: 4.5,
    moraleDelta: 0.8,
    formChance: 0.03,
  },
  TEAM: {
    label: 'Spielform & Kabinenklima',
    short: 'Teambuilding',
    desc: 'Hebt die Moral im Kader spürbar an.',
    staminaDelta: 0.4,
    freshnessDelta: -0.5,
    moraleDelta: 2.2,
    formChance: 0.08,
  },
  PENALTY: {
    label: 'Elfmeter & Straftraining',
    short: 'Elfmeter',
    desc: 'Trainiert Nervenstärke vom Punkt, drückt leicht auf die Stimmung.',
    staminaDelta: 0.9,
    freshnessDelta: -1.8,
    moraleDelta: -0.4,
    formChance: 0.1,
  },
};
