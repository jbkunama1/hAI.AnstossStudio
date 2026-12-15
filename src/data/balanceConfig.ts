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
