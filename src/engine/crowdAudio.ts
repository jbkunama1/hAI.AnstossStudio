import { AUDIO_CONFIG } from '../data/balanceConfig';
import { MatchEventLog } from '../types/game';

export interface CrowdStateInput {
  attendance: number;
  stadiumCapacity: number;
  userSide: 'HOME' | 'AWAY' | null;
  homeGoals: number;
  awayGoals: number;
  minute: number;
  fanSatisfaction: number;
  isGhostMatch?: boolean;
  isEvening?: boolean;
  boardConfidence?: number;
}

export interface CrowdMetrics {
  /** Gesamt-Stimmungsintensität im Stadion (0..100) */
  intensity: number;
  /** Grundrauschen-Pegel (0..1) */
  murmurLevel: number;
  /** Fangesang-Pegel (0..1) */
  chantLevel: number;
  /** Anfeuerungs-/Spannungs-Pegel (0..1) */
  excitementLevel: number;
  /** Pfiff-/Unmuts-Pegel (0..1) */
  whistleLevel: number;
  /** Auslastungsquote (0..1) */
  occupancyRate: number;
  isGhostMatch: boolean;
  perspective: 'HOME' | 'AWAY' | 'NEUTRAL';
}

export type CrowdReactionKind =
  | 'HOME_GOAL_CHEER'
  | 'AWAY_GOAL_HUSH_WHISTLES'
  | 'CHANCE_GASP'
  | 'OFFSIDE_OR_FOUL'
  | 'CARD_WHISTLE'
  | 'HALFTIME_APPLAUSE'
  | 'HALFTIME_WHISTLES'
  | 'FULLTIME_APPLAUSE'
  | 'FULLTIME_WHISTLES'
  | 'PENALTY_TENSION'
  | 'FAN_INCIDENT_PYRO'
  | 'GHOST_ECHO'
  | 'NONE';

export type MatchSfxCue =
  | 'WHISTLE_SHORT'
  | 'WHISTLE_DOUBLE'
  | 'GOAL_USER'
  | 'GOAL_OPP'
  | 'CHANCE_TENSION'
  | 'INCIDENT_PA'
  | 'BALL_THUD'
  | 'NONE';

export interface MatchEventAudioReaction {
  crowdReaction: CrowdReactionKind;
  sfxCue: MatchSfxCue;
  /** Stärke der Reaktion (0..1) */
  strength: number;
  /** Bei 4x-Geschwindigkeit oder Fast-Forward werden Crowd-Cues stark gedämpft/übersprungen */
  skipCrowdCue: boolean;
  volumeScale: number;
  isGhostMatch: boolean;
}

export interface MatchEventAudioContext {
  userSide: 'HOME' | 'AWAY' | null;
  attendance: number;
  stadiumCapacity: number;
  homeGoals: number;
  awayGoals: number;
  fanSatisfaction: number;
  boardConfidence: number;
  isGhostMatch?: boolean;
  speed: 0 | 1 | 2 | 4;
  isFastForward?: boolean;
  inPenaltyShootout?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Reine Crowd-Engine (keine Audio-API- oder React-Abhängigkeiten).
 * Berechnet Stadion-Intensität (0..100) sowie Ebenen für Grundrauschen, Gesänge, Spannung und Pfiffe.
 */
export function calculateCrowdIntensity(input: CrowdStateInput): CrowdMetrics {
  const safeCapacity = Math.max(1000, input.stadiumCapacity || 25000);
  const occupancyRate = clamp(input.attendance / safeCapacity, 0, 1);
  const isGhostMatch = Boolean(input.isGhostMatch) || input.attendance <= 0;
  const perspective: CrowdMetrics['perspective'] = input.userSide ?? 'NEUTRAL';

  if (isGhostMatch) {
    return {
      intensity: Math.min(AUDIO_CONFIG.CROWD.GHOST_MATCH_MAX_INTENSITY, 3),
      murmurLevel: AUDIO_CONFIG.CROWD.GHOST_MATCH_MURMUR,
      chantLevel: 0,
      excitementLevel: 0.03,
      whistleLevel: 0,
      occupancyRate: 0,
      isGhostMatch: true,
      perspective,
    };
  }

  const satNorm = clamp(input.fanSatisfaction / 100, 0, 1);
  const homeDiff = input.homeGoals - input.awayGoals;
  const userDiff =
    perspective === 'HOME' ? homeDiff : perspective === 'AWAY' ? -homeDiff : homeDiff;

  // Basis aus Auslastung, Fanzufriedenheit & Spielbedeutung
  let intensity =
    AUDIO_CONFIG.CROWD.BASE_INTENSITY +
    occupancyRate * AUDIO_CONFIG.CROWD.OCCUPANCY_WEIGHT +
    satNorm * AUDIO_CONFIG.CROWD.SATISFACTION_WEIGHT;

  if (input.isEvening) {
    intensity += AUDIO_CONFIG.CROWD.EVENING_ATMOSPHERE_BONUS;
  }

  // Spielstand-Dynamik:
  // Heimführung hebt das Heimstadion an; Auswärtsführung hebt die Gäste-Ecke, dämpft aber die Heimtribüne etwas.
  if (homeDiff > 0) {
    intensity += Math.min(12, homeDiff * 4.5);
  } else if (homeDiff < 0 && homeDiff > AUDIO_CONFIG.CROWD.HEAVY_DEFICIT_THRESHOLD) {
    intensity -= Math.abs(homeDiff) * 3.5;
  }

  // Rückstand um 3+ Tore (aus Sicht der jeweiligen Heimtribüne bzw. des Users bei >= 3 Toren Rückstand)
  const heavyHomeDeficit = homeDiff <= AUDIO_CONFIG.CROWD.HEAVY_DEFICIT_THRESHOLD;
  const heavyUserDeficit =
    perspective !== 'NEUTRAL' && userDiff <= AUDIO_CONFIG.CROWD.HEAVY_DEFICIT_THRESHOLD;

  if (heavyHomeDeficit || heavyUserDeficit) {
    intensity -= AUDIO_CONFIG.CROWD.HEAVY_DEFICIT_PENALTY;
  }

  // Enge Schlussphase (ab 75. Min) sorgt für spürbares Knistern
  if (input.minute >= 75 && Math.abs(homeDiff) <= 1) {
    intensity += AUDIO_CONFIG.CROWD.LATE_TENSE_BONUS;
  }

  // Auswärtsspiel-Perspektive: aus Usersicht etwas gedämpftere eigene Fan-Gesänge
  if (perspective === 'AWAY') {
    intensity *= 0.92;
  }

  intensity = Math.round(clamp(intensity, 5, 100));

  // Grundrauschen ist bei Zuschauern immer präsent
  const murmurLevel = Number(clamp(0.18 + occupancyRate * 0.62, 0.15, 0.88).toFixed(3));

  // Gesänge erst ab guter Stimmung & soliden Rängen, mit Pausen-Modulation im AudioManager
  let chantLevel = 0;
  if (
    intensity >= AUDIO_CONFIG.CROWD.CHANT_INTENSITY_THRESHOLD &&
    occupancyRate >= AUDIO_CONFIG.CROWD.CHANT_OCCUPANCY_THRESHOLD &&
    !heavyHomeDeficit
  ) {
    const rawChant =
      ((intensity - AUDIO_CONFIG.CROWD.CHANT_INTENSITY_THRESHOLD) / 58) *
      (0.55 + occupancyRate * 0.45);
    chantLevel = clamp(rawChant, 0.1, 0.95);
    if (perspective === 'AWAY') {
      chantLevel *= AUDIO_CONFIG.CROWD.AWAY_CHANT_SCALE;
    }
  }

  // Pfiff-Anteil: steigt stark bei 3+ Toren Rückstand, geringer Fanzufriedenheit oder im Auswärtsspiel gegen den User
  let whistleLevel = 0;
  if (heavyHomeDeficit || heavyUserDeficit) {
    whistleLevel += 0.58;
  } else if (homeDiff < 0) {
    whistleLevel += 0.14 * Math.abs(homeDiff);
  }
  if (input.fanSatisfaction < 45) {
    whistleLevel += ((45 - input.fanSatisfaction) / 45) * 0.3;
  }
  if (perspective === 'AWAY' && userDiff >= 0) {
    // Heimfans pfeifen verstärkt bei Ballbesitz/Führung des Auswärtsteams (User)
    whistleLevel = Math.max(whistleLevel, 0.18) * AUDIO_CONFIG.CROWD.AWAY_WHISTLE_MULTIPLIER;
  }
  whistleLevel = Number(clamp(whistleLevel, 0, 1).toFixed(3));

  const excitementLevel = Number(
    clamp(intensity / 100 - whistleLevel * 0.25, 0.08, 1).toFixed(3)
  );

  return {
    intensity,
    murmurLevel,
    chantLevel: Number(chantLevel.toFixed(3)),
    excitementLevel,
    whistleLevel,
    occupancyRate: Number(occupancyRate.toFixed(3)),
    isGhostMatch: false,
    perspective,
  };
}

/**
 * Ordnet einem Live-Spielereignis die passende Stadion- und SFX-Reaktion zu.
 */
export function mapMatchEventToAudioReaction(
  event: MatchEventLog,
  ctx: MatchEventAudioContext
): MatchEventAudioReaction {
  const isGhostMatch = Boolean(ctx.isGhostMatch) || ctx.attendance <= 0;
  const isFast = ctx.speed === 4 || Boolean(ctx.isFastForward);
  const volumeScale = isFast ? AUDIO_CONFIG.CROWD.FAST_SPEED_CROWD_SCALE : 1;
  const skipCrowdCue = isFast;

  const userDiff =
    ctx.userSide === 'HOME'
      ? ctx.homeGoals - ctx.awayGoals
      : ctx.userSide === 'AWAY'
      ? ctx.awayGoals - ctx.homeGoals
      : ctx.homeGoals - ctx.awayGoals;
  const goodMood = userDiff >= 0 && (ctx.fanSatisfaction >= 50 || ctx.boardConfidence >= 50);

  if (isGhostMatch) {
    let sfxCue: MatchSfxCue = 'NONE';
    if (event.type === 'KICKOFF' || event.type === 'HALFTIME') sfxCue = 'WHISTLE_SHORT';
    else if (event.type === 'FULLTIME') sfxCue = 'WHISTLE_DOUBLE';
    else if (event.type === 'FAN_INCIDENT') sfxCue = 'INCIDENT_PA';
    else if (event.type === 'GOAL' || event.type === 'SAVE' || event.type === 'PENALTY_MISS') {
      sfxCue = 'BALL_THUD';
    }

    return {
      crowdReaction: event.type === 'FAN_INCIDENT' ? 'FAN_INCIDENT_PYRO' : 'GHOST_ECHO',
      sfxCue,
      strength: 0.25,
      skipCrowdCue,
      volumeScale,
      isGhostMatch: true,
    };
  }

  const lowerText = event.text.toLowerCase();
  const isPenaltyText = lowerText.includes('elfmeter') || Boolean(ctx.inPenaltyShootout);
  const isOffsideOrFoulText =
    lowerText.includes('abseits') || lowerText.includes('freistoß') || lowerText.includes('foul');

  switch (event.type) {
    case 'GOAL': {
      const isUserGoal = event.teamSide === ctx.userSide;
      const isHomeGoal = event.teamSide === 'HOME';
      return {
        crowdReaction: isHomeGoal ? 'HOME_GOAL_CHEER' : 'AWAY_GOAL_HUSH_WHISTLES',
        sfxCue: isUserGoal ? 'GOAL_USER' : 'GOAL_OPP',
        strength: isHomeGoal ? 1 : 0.72,
        skipCrowdCue,
        volumeScale,
        isGhostMatch: false,
      };
    }

    case 'FAN_INCIDENT':
      return {
        crowdReaction: 'FAN_INCIDENT_PYRO',
        sfxCue: 'INCIDENT_PA',
        strength: 0.9,
        skipCrowdCue: false, // Stadiondurchsage / Pyro-Signal bleibt auch bei 4x hörbar, aber skaliert
        volumeScale: isFast ? 0.5 : 1,
        isGhostMatch: false,
      };

    case 'KICKOFF':
      return {
        crowdReaction: 'CHANCE_GASP',
        sfxCue: 'WHISTLE_SHORT',
        strength: 0.55,
        skipCrowdCue,
        volumeScale,
        isGhostMatch: false,
      };

    case 'HALFTIME':
      return {
        crowdReaction: goodMood ? 'HALFTIME_APPLAUSE' : 'HALFTIME_WHISTLES',
        sfxCue: 'WHISTLE_SHORT',
        strength: 0.7,
        skipCrowdCue,
        volumeScale,
        isGhostMatch: false,
      };

    case 'FULLTIME':
      return {
        crowdReaction: goodMood ? 'FULLTIME_APPLAUSE' : 'FULLTIME_WHISTLES',
        sfxCue: 'WHISTLE_DOUBLE',
        strength: 0.85,
        skipCrowdCue: false,
        volumeScale: isFast ? 0.45 : 1,
        isGhostMatch: false,
      };

    case 'YELLOW':
    case 'RED': {
      const againstUser = event.teamSide === ctx.userSide;
      const againstHome = event.teamSide === 'HOME';
      const whistleWeight =
        ctx.userSide === 'AWAY'
          ? againstUser
            ? 0.65
            : 0.9
          : againstHome
          ? 0.85
          : 0.55;
      return {
        crowdReaction: 'CARD_WHISTLE',
        sfxCue: 'WHISTLE_SHORT',
        strength: event.type === 'RED' ? Math.min(1, whistleWeight + 0.15) : whistleWeight,
        skipCrowdCue,
        volumeScale,
        isGhostMatch: false,
      };
    }

    case 'PENALTY_MISS':
      return {
        crowdReaction: 'PENALTY_TENSION',
        sfxCue: 'CHANCE_TENSION',
        strength: 0.92,
        skipCrowdCue,
        volumeScale,
        isGhostMatch: false,
      };

    case 'SAVE':
    case 'CHANCE':
      if (isPenaltyText) {
        return {
          crowdReaction: 'PENALTY_TENSION',
          sfxCue: 'CHANCE_TENSION',
          strength: 0.85,
          skipCrowdCue,
          volumeScale,
          isGhostMatch: false,
        };
      }
      if (isOffsideOrFoulText) {
        return {
          crowdReaction: 'OFFSIDE_OR_FOUL',
          sfxCue: 'WHISTLE_SHORT',
          strength: 0.6,
          skipCrowdCue,
          volumeScale,
          isGhostMatch: false,
        };
      }
      return {
        crowdReaction: 'CHANCE_GASP',
        sfxCue: 'CHANCE_TENSION',
        strength: 0.72,
        skipCrowdCue,
        volumeScale,
        isGhostMatch: false,
      };

    case 'INJURY':
      return {
        crowdReaction: 'OFFSIDE_OR_FOUL',
        sfxCue: 'WHISTLE_SHORT',
        strength: 0.55,
        skipCrowdCue,
        volumeScale,
        isGhostMatch: false,
      };

    case 'SUB':
    default:
      return {
        crowdReaction: 'NONE',
        sfxCue: 'NONE',
        strength: 0.2,
        skipCrowdCue: true,
        volumeScale,
        isGhostMatch: false,
      };
  }
}
