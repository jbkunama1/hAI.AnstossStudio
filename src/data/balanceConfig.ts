import { PressingLevel } from '../types/game';

/**
 * Zentrale Balance-Konfiguration für Spielmechaniken in ANSTOSS Studio.
 * Alle Effektstärken sind moderat abgestimmt (max. ±8 % auf Tore/Spiel).
 */

export const OFFSIDE_TRAP_CONFIG = {
  /** Relative Reduktion der gegnerischen Chancenrate (z. B. 0.065 = -6,5 %) */
  OPPONENT_CHANCE_REDUCTION: 0.065,
  /** Wahrscheinlichkeit eines Durchbruchs pro gegnerischer Chance (0.05 = 5 %) */
  BREAKTHROUGH_RISK: 0.05,
  /** Erhöhung der Torwahrscheinlichkeit bei erfolgreichem Durchbruch (+0.15) */
  BREAKTHROUGH_GOAL_PROB_BONUS: 0.15,
} as const;

export const PRESSING_CONFIG: {
  POSSESSION_BONUS: Record<PressingLevel, number>;
  OPPONENT_CHANCE_MULTIPLIER: Record<PressingLevel, number>;
  FRESHNESS_DROP_DELTA: Record<PressingLevel, number>;
  LABELS: Record<PressingLevel, { label: string; short: string; desc: string }>;
} = {
  POSSESSION_BONUS: {
    NIEDRIG: 0,
    MITTEL: 3,
    HOCH: 6,
  },
  OPPONENT_CHANCE_MULTIPLIER: {
    NIEDRIG: 1.0,
    MITTEL: 0.965,
    HOCH: 0.93,
  },
  FRESHNESS_DROP_DELTA: {
    NIEDRIG: 0,
    MITTEL: 2,
    HOCH: 4,
  },
  LABELS: {
    NIEDRIG: {
      label: 'Niedrig',
      short: 'Niedrig',
      desc: 'Ballbesitz ±0 %, Gegner-Chancen ±0 %, Frischeverlust +0',
    },
    MITTEL: {
      label: 'Mittel',
      short: 'Mittel',
      desc: 'Ballbesitz +3 %, Gegner-Chancen -3,5 %, Frischeverlust +2',
    },
    HOCH: {
      label: 'Hoch',
      short: 'Hoch',
      desc: 'Ballbesitz +6 %, Gegner-Chancen -7 %, Frischeverlust +4',
    },
  },
};

export const CAPTAIN_CONFIG = {
  /** Moral-Bonus auf dem Platz bei aktivem Kapitän */
  FIELD_MORALE_BONUS: 4,
  /** Milderung des Moralverlusts bei Niederlage/Rückstand (0.5 = -50 % Verlust) */
  TRAILING_MORALE_MITIGATION: 0.5,
} as const;

export const SET_PIECE_CONFIG = {
  /** Anteil an Offensivchancen, die als Elfmeter entstehen */
  PENALTY_CHANCE_SHARE: 0.025,
  /** Anteil an Offensivchancen, die als direkter Freistoß entstehen */
  FREE_KICK_CHANCE_SHARE: 0.12,
  /** Anteil an Offensivchancen, die über Ecke/Flanke entstehen */
  CORNER_CHANCE_SHARE: 0.16,
  /** Basis-Torwahrscheinlichkeit beim Elfmeter */
  PENALTY_BASE_PROB: 0.76,
  /** Einfluss der Stärkedifferenz (Schütze - Torwart) beim Elfmeter */
  PENALTY_STRENGTH_FACTOR: 0.032,
  /** Bonus für Elfmeterschützen mit Knipser oder Freistoßspezialist */
  PENALTY_SPECIAL_BONUS: 0.05,
  /** Basis-Torwahrscheinlichkeit bei direktem Freistoß */
  FREE_KICK_BASE_PROB: 0.23,
  /** Einfluss von Schützenstärke - Torwartrating beim Freistoß */
  FREE_KICK_STRENGTH_FACTOR: 0.024,
  /** Bonus für Freistoßspezialisten */
  FREE_KICK_SPECIALIST_BONUS: 0.12,
  /** Basis-Torwahrscheinlichkeit nach Ecke/Flanke */
  CORNER_BASE_PROB: 0.22,
  /** Einfluss der Schützenstärke bei Ecken */
  CORNER_TAKER_STRENGTH_FACTOR: 0.012,
  /** Bonus bei Flankengott als Eckenschützen */
  CORNER_FLANKENGOTT_BONUS: 0.06,
  /** Bonus bei Kopfballungeheuer als Abnehmer */
  KOPFBALLUNGEHEUER_BONUS: 0.08,
} as const;

export const ABILITY_CONFIG = {
  /** Defensiv-Bonus für Abwehr-Mitspieler bei aktivem Abwehrchef */
  ABWEHRCHEF_DEFENSE_BONUS: 0.45,
  /** Reduktion des Frischeverlusts pro Spiel bei Laufwunder (0.30 = -30 %) */
  LAUFWUNDER_FRESHNESS_REDUCTION: 0.3,
  /** Elfmeter-Paraden-Malus für Schützen gegen einen Elfmetertöter */
  ELFMETERTOETER_SAVE_PENALTY: 0.15,
  /** Moderater Flanken-Bonus im offenen Spiel bei Flankengott auf dem Platz */
  FLANKENGOTT_OPEN_PLAY_BONUS: 0.025,
  /** Moderater Abschluss-Bonus bei Knipser im offenen Spiel */
  KNIPSER_OPEN_PLAY_BONUS: 0.025,
} as const;

export const TRAINING_FORM_CONFIG = {
  /** Skalierungsfaktor auf den wöchentlichen Durchschnitt von TRAINING_UNITS_INFO.formChance */
  FORM_CHANCE_MULTIPLIER: 2.0,
} as const;

export const AI_REALISM_CONFIG = {
  /** Kaderuntergrenze und -obergrenze für KI-Profivereine */
  AI_SQUAD_MIN: 18,
  AI_SQUAD_MAX: 28,
  /** Positions-Mindestbesetzung für KI-Profikader */
  MIN_GOALKEEPERS: 2,
  MIN_DEFENDERS: 5,
  MIN_MIDFIELDERS: 5,
  MIN_FORWARDS: 3,
  /** Frischeverlust-Faktor bei Verlängerung (>90 Min.) */
  EXTRA_TIME_FRESHNESS_MULTIPLIER: 1.35,
  /** Maximale Anzahl KI-Auswechslungen pro Live-Spiel */
  LIVE_MAX_SUBS: 3,
  /** Live-Frischeschwelle, ab der die KI ermüdete Feldspieler auswechselt */
  LIVE_FATIGUE_SUB_THRESHOLD: 62,
  /** Verletzungsrisiko pro Minute für Live-Wechsel durch Verletzung */
  LIVE_INJURY_CHANCE_PER_MIN: 0.0012,
  /** Durchschnittliche Gelbe Karten pro Team in KI-Einzelspielen */
  AI_MATCH_CARD_YELLOW_RATE: 1.15,
  /** Wahrscheinlichkeit für einen Platzverweis in KI-Einzelspielen */
  AI_MATCH_CARD_RED_PROB: 0.045,
  /** Basis-Frischeverlust pro KI-Spiel */
  AI_MATCH_BASE_FRESHNESS_DROP: 9,
  /** Transferfenster: Sommer (Woche 1..6) und Winter (Woche 19..23) */
  TRANSFER_SUMMER_MAX_WEEK_INDEX: 5,
  TRANSFER_WINTER_MIN_WEEK_INDEX: 18,
  TRANSFER_WINTER_MAX_WEEK_INDEX: 22,
  /** Maximale KI-Transfers pro Woche im Sommer- bzw. Winterfenster */
  AI_TRANSFERS_PER_WEEK_SUMMER: 5,
  AI_TRANSFERS_PER_WEEK_WINTER: 4,
  /** Mindest-Finanzpuffer, den KI-Clubs beim Einkauf behalten */
  AI_RESERVE_BALANCE_L1: 800000,
  AI_RESERVE_BALANCE_L2: 250000,
  /** Schwellenwerte für Top-Transfer-Meldungen im News-Feed */
  AI_TOP_TRANSFER_FEE_NEWS: 2000000,
  AI_TOP_TRANSFER_STRENGTH_NEWS: 9,
  /** Mindestanzahl Vereinsloser auf dem Markt */
  MIN_FREE_AGENTS_POOL: 28,
} as const;

export const STADIUM_EFFECT_CONFIG = {
  /** Rasenzustand-Schwelle, unterhalb derer Technik-Malus und höheres Verletzungsrisiko greifen */
  TURF_POOR_THRESHOLD: 70,
  /** Maximaler Abzug auf die Technikstärke (Angriff/Mittelfeld-Kreativität) bei katastrophalem Rasen */
  TURF_MAX_TECHNIQUE_PENALTY: 0.75,
  /** Maximaler Multiplikator für Spielverletzungen auf sehr schlechtem Rasen (z. B. 2.2 = +120 %) */
  TURF_MAX_INJURY_MULTIPLIER: 2.2,
  /** Wöchentlicher Grundverschleiß ohne / mit Rasenheizung */
  TURF_WEEKLY_WEAR_NO_HEATING: 2,
  TURF_WEEKLY_WEAR_HEATING: 1,
  /** Zusätzlicher Rasenverschleiß durch ein Heimspiel */
  TURF_MATCH_WEAR_NO_HEATING: 3,
  TURF_MATCH_WEAR_HEATING: 2,
  /** Kosten für komplette Rasenerneuerung (100 %) */
  TURF_REPAIR_COST: 50000,
  /** Basis-Verletzungsrisiko pro Minute im Live-Spiel */
  BASE_LIVE_INJURY_CHANCE_PER_MIN: 0.0012,
  /** Basis-Verletzungsrisiko pro Spieler/Spiel in simulierten KI-Spielen */
  AI_QUICK_MATCH_INJURY_BASE: 0.032,
  /** Zuschauer-Faktor je Flutlichtstufe (1..3) bei Tagspielen */
  FLOODLIGHT_ATTENDANCE_MULT_DAY: {
    1: 1.0,
    2: 1.015,
    3: 1.03,
  } as Record<1 | 2 | 3, number>,
  /** Zuschauer-Faktor je Flutlichtstufe (1..3) bei Abendspielen */
  FLOODLIGHT_ATTENDANCE_MULT_EVENING: {
    1: 0.98,
    2: 1.03,
    3: 1.075,
  } as Record<1 | 2 | 3, number>,
  /** Heimbonus (Teamstärkepunkte) durch Flutlicht bei Abendspielen */
  FLOODLIGHT_EVENING_HOME_BONUS: {
    1: 0.4,
    2: 1.4,
    3: 2.6,
  } as Record<1 | 2 | 3, number>,
  /** Stimmungs-/Moralplus für das Heimteam bei Flutlicht-Abendspielen */
  FLOODLIGHT_EVENING_MORALE_BOOST: {
    1: 0,
    2: 2,
    3: 4,
  } as Record<1 | 2 | 3, number>,
} as const;

export const EVENT_CONFIG = {
  /** Wöchentliche Wahrscheinlichkeit für das Auslösen eines Ereignisses */
  WEEKLY_EVENT_CHANCE: 0.58,
  /** Wiederholungssperre in Wochen je Event-ID */
  EVENT_COOLDOWN_WEEKS: 6,
  /** Maximale Anzahl gespeicherter Chronik-Einträge */
  MAX_CHRONICLE_ENTRIES: 120,
} as const;

export const PERIPHERY_CONFIG = {
  /** Basis-Anreisekapazität bei Parkplatz- & ÖPNV-Stufe 0 */
  BASE_ARRIVAL_CAPACITY: 26000,
  /** Basis-Auswärtsfan-Anteil ohne ÖPNV-Ausbau */
  BASE_AWAY_FAN_SHARE: 0.08,
  /** Basis-Verzehr (Gastro) pro Zuschauer bei Stufe 0 */
  BASE_GASTRO_PER_FAN: 1.4,
  /** Basis-Merchandise pro Zuschauer bei Stufe 0 */
  BASE_MERCH_PER_FAN: 0.4,
  /** Standardwert für Fanzufriedenheit bei Migration */
  DEFAULT_FAN_SATISFACTION: 65,
  /** Faktor-Gewichtung der Fanzufriedenheit auf Verzehr/Merch: 0.65 + (sat/100)*0.65 */
  SATISFACTION_SPEND_MIN: 0.65,
  SATISFACTION_SPEND_SPAN: 0.65,

  /** Modul-Konfiguration je Ausbaustufe 0..3 */
  MODULES: {
    parking: {
      title: 'Parkplätze & P+R',
      shortTitle: 'Parken',
      description: 'Erhöht die Anreise-Kapazität für Pkw/Busse und generiert Parkplatzgebühren.',
      levels: {
        0: { name: 'Unbefestigte Seitenflächen', cost: 0, buildWeeks: 0, weeklyUpkeep: 0, arrivalBonus: 0, parkingFeePerFan: 0, satisfactionBonus: 0 },
        1: { name: 'Befestigte Parkflächen', cost: 450000, buildWeeks: 3, weeklyUpkeep: 4500, arrivalBonus: 10000, parkingFeePerFan: 1.8, satisfactionBonus: 2 },
        2: { name: 'Parkhaus Süd', cost: 1150000, buildWeeks: 5, weeklyUpkeep: 9500, arrivalBonus: 21000, parkingFeePerFan: 2.4, satisfactionBonus: 4 },
        3: { name: 'Multifunktions-Parkdeck', cost: 2100000, buildWeeks: 7, weeklyUpkeep: 16000, arrivalBonus: 35000, parkingFeePerFan: 3.1, satisfactionBonus: 6 },
      },
    },
    transit: {
      title: 'Bahn / ÖPNV & Zufahrten',
      shortTitle: 'ÖPNV & Bahn',
      description: 'Senkt Anreise-Frust spürbar, steigert die Auswärtsfan-Quote und erweitert die Anreise-Kapazität.',
      levels: {
        0: { name: 'Regulärer Linienbus', cost: 0, buildWeeks: 0, weeklyUpkeep: 0, arrivalBonus: 0, awayShareBonus: 0, frustrationReduction: 0, satisfactionBonus: 0 },
        1: { name: 'Stadion-Shuttle & Busbucht', cost: 380000, buildWeeks: 3, weeklyUpkeep: 4000, arrivalBonus: 8000, awayShareBonus: 0.03, frustrationReduction: 0.3, satisfactionBonus: 3 },
        2: { name: 'S-Bahn-Haltepunkt Arena', cost: 1350000, buildWeeks: 6, weeklyUpkeep: 10500, arrivalBonus: 18000, awayShareBonus: 0.06, frustrationReduction: 0.6, satisfactionBonus: 6 },
        3: { name: 'Express-Knotenbahnhof', cost: 2450000, buildWeeks: 8, weeklyUpkeep: 17500, arrivalBonus: 30000, awayShareBonus: 0.1, frustrationReduction: 0.9, satisfactionBonus: 10 },
      },
    },
    gastronomy: {
      title: 'Gastronomie & Verpflegung',
      shortTitle: 'Gastro',
      description: 'Steigert den Verzehr pro Zuschauer und hebt die Stadionstimmung sowie Fanzufriedenheit.',
      levels: {
        0: { name: 'Mobile Getränkewagen', cost: 0, buildWeeks: 0, weeklyUpkeep: 0, perFanSpend: 1.4, satisfactionBonus: 0 },
        1: { name: 'Imbiss- & Getränkestände', cost: 320000, buildWeeks: 2, weeklyUpkeep: 3500, perFanSpend: 3.2, satisfactionBonus: 3 },
        2: { name: 'Stadion-Biergarten & Food-Meile', cost: 850000, buildWeeks: 4, weeklyUpkeep: 8000, perFanSpend: 5.2, satisfactionBonus: 6 },
        3: { name: 'Arena-Restaurant & Fan-Treff', cost: 1750000, buildWeeks: 6, weeklyUpkeep: 14500, perFanSpend: 7.8, satisfactionBonus: 9 },
      },
    },
    fanShop: {
      title: 'Fanshop & Merchandising',
      shortTitle: 'Fanshop',
      description: 'Erlöse aus Trikot- und Fanartikelverkäufen — skalieren mit Erfolg und Fanbasis.',
      levels: {
        0: { name: 'Kleiner Bauchladen am Eingang', cost: 0, buildWeeks: 0, weeklyUpkeep: 0, perFanSpend: 0.4, weeklyBaseIncome: 0, satisfactionBonus: 0 },
        1: { name: 'Fan-Pavillon am Vorplatz', cost: 280000, buildWeeks: 2, weeklyUpkeep: 3000, perFanSpend: 1.5, weeklyBaseIncome: 6000, satisfactionBonus: 2 },
        2: { name: 'Vereins-Fanshop mit Versand', cost: 780000, buildWeeks: 4, weeklyUpkeep: 7500, perFanSpend: 2.9, weeklyBaseIncome: 16000, satisfactionBonus: 4 },
        3: { name: 'Flagship-Megastore & Erlebniswelt', cost: 1600000, buildWeeks: 6, weeklyUpkeep: 13500, perFanSpend: 4.8, weeklyBaseIncome: 32000, satisfactionBonus: 6 },
      },
    },
    security: {
      title: 'Sicherheit & Ordnungsdienst',
      shortTitle: 'Sicherheit',
      description: 'Optimiert Einlasskontrollen und Sicherheitskonzept rund um die Arena.',
      levels: {
        0: { name: 'Basis-Ordnerteam', cost: 0, buildWeeks: 0, weeklyUpkeep: 0, satisfactionBonus: 0 },
        1: { name: 'Geschulter Ordnungsdienst', cost: 240000, buildWeeks: 2, weeklyUpkeep: 4000, satisfactionBonus: 1 },
        2: { name: 'Video-Leitstelle & Sektortrennung', cost: 680000, buildWeeks: 4, weeklyUpkeep: 9000, satisfactionBonus: 2 },
        3: { name: 'Integriertes Sicherheitszentrum', cost: 1450000, buildWeeks: 5, weeklyUpkeep: 16000, satisfactionBonus: 3 },
      },
    },
  },
} as const;

export const DISCIPLINARY_CONFIG = {
  /** Basis-Vorfallwahrscheinlichkeit pro Heimspiel (0.045 = 4.5 %) */
  BASE_INCIDENT_PROB_HOME: 0.045,
  /** Basis-Vorfallwahrscheinlichkeit pro Auswärtsspiel (0.03 = 3.0 %) */
  BASE_INCIDENT_PROB_AWAY: 0.03,
  /** Multiplikator je Ordnungsdienst- / Sicherheitsstufe (0..3) */
  SECURITY_RISK_MULTIPLIER: {
    0: 1.0,
    1: 0.65,
    2: 0.38,
    3: 0.16,
  } as Record<0 | 1 | 2 | 3, number>,
  /** Risikoaufschlag bei Frust durch Niederlage mit >= 3 Toren Rückstand */
  BLOWOUT_LOSS_RISK_BONUS: 0.035,
  /** Risikoaufschlag bei K.o.-Spielen (Pokal / Relegation) */
  KNOCKOUT_RISK_BONUS: 0.025,
  /** Fanzufriedenheits-Schwelle, ab der Frust-Risiko steigt */
  SATISFACTION_FRUSTRATION_THRESHOLD: 40,
  /** Geldstrafen-Spannen je Schweregrad */
  FINES: {
    LEICHT: { min: 15000, max: 45000 },
    MITTEL: { min: 45000, max: 120000 },
    SCHWER: { min: 120000, max: 320000 },
  },
  /** Kapazitätsabzug bei Teilausschluss (z. B. 0.35 = 35 % Abzug) */
  PARTIAL_CLOSURE_CAPACITY_FACTOR: 0.35,
  /** Dauer Teilausschluss in Heimspielen */
  PARTIAL_CLOSURE_MATCHES: 2,
  /** Dauer Geisterspiel in Heimspielen */
  GHOST_MATCH_MATCHES: 1,
  /** Anwaltskosten bei DFB-Einspruch */
  APPEAL_COST: 25000,
  /** Erfolgschance bei Einspruch (45 %) */
  APPEAL_SUCCESS_PROB: 0.45,
  /** Kosten für Sofort-Fan-Dialog & Sicherheitsverstärkung */
  PREVENTION_COST: 35000,
  /** Fiktive Fangruppierungen für sachliche Berichterstattung */
  FICTIONAL_GROUPS: [
    'Sektor Nord 90',
    'Brigade Kurve',
    'Ultras Treuefront',
    'Kanal-Front',
    'Bande Flutlicht',
    'Rote Phalanx',
    'Kommando Stadtgrenze',
    'Block Eichenlaub',
  ],
} as const;

export const AUDIO_CONFIG = {
  STORAGE_KEY: 'anstoss_studio_audio_settings_v1',
  DEFAULTS: {
    muted: false,
    masterVolume: 0.85,
    musicVolume: 0.35,
    crowdVolume: 0.6,
    sfxVolume: 0.75,
    crowdAtmosphereEnabled: true,
  },
  CROWD: {
    /** Basis-Intensität bei voller Auslastung ohne Sondereffekte */
    OCCUPANCY_WEIGHT: 52,
    /** Anteil der Fanzufriedenheit (0..100) an der Grundstimmung */
    SATISFACTION_WEIGHT: 26,
    /** Basis-Offset für normale Ligaspiele */
    BASE_INTENSITY: 14,
    /** Zusatzintensität bei Flutlicht-/Abendspiel */
    EVENING_ATMOSPHERE_BONUS: 6,
    /** Zusatzintensität in der heißen Schlussphase (>= 75. Minute bei engem Spiel) */
    LATE_TENSE_BONUS: 8,
    /** Zusatzintensität bei eigener Führung */
    LEAD_INTENSITY_BONUS: 9,
    /** Intensitätsabzug bei Rückstand ab 3 Toren */
    HEAVY_DEFICIT_PENALTY: 24,
    /** Schwellenwert für hohen Rückstand (Tordifferenz <= -3) */
    HEAVY_DEFICIT_THRESHOLD: -3,
    /** Geisterspiel Maximalintensität */
    GHOST_MATCH_MAX_INTENSITY: 4,
    /** Geisterspiel Grundrauschen */
    GHOST_MATCH_MURMUR: 0.04,
    /** Schwelle (Intensität 0..100), ab der rhythmische Fangesänge einsetzen */
    CHANT_INTENSITY_THRESHOLD: 42,
    /** Schwelle (Belegung 0..1), ab der Fangesänge kräftig einsetzen */
    CHANT_OCCUPANCY_THRESHOLD: 0.38,
    /** Dämpfungsfaktor für Gesänge im Auswärtsspiel */
    AWAY_CHANT_SCALE: 0.55,
    /** Verstärkungsfaktor für gegnerische Pfiffe im Auswärtsspiel */
    AWAY_WHISTLE_MULTIPLIER: 1.35,
    /** Dämpfungsfaktor bei 4x-Geschwindigkeit */
    FAST_SPEED_CROWD_SCALE: 0.2,
  },
} as const;


