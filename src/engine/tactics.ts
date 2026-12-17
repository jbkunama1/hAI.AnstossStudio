import { ABILITY_CONFIG, CAPTAIN_CONFIG } from '../data/balanceConfig';
import {
  Club,
  EffortLevel,
  FormationKey,
  Mentality,
  Player,
  Position,
  PositionGroup,
  PressingLevel,
  SpecialAbility,
  Tactics,
} from '../types/game';

export interface FormationSlot {
  index: number;
  role: Position;
  label: string;
  x: number; // 0..100 left-to-right
  y: number; // 0..100 top-to-bottom (top = opponent goal)
}

export const FORMATIONS: Record<FormationKey, FormationSlot[]> = {
  '4-4-2': [
    { index: 0, role: 'TW', label: 'TW', x: 50, y: 89 },
    { index: 1, role: 'LV', label: 'LV', x: 16, y: 72 },
    { index: 2, role: 'IV', label: 'IV', x: 38, y: 74 },
    { index: 3, role: 'IV', label: 'IV', x: 62, y: 74 },
    { index: 4, role: 'RV', label: 'RV', x: 84, y: 72 },
    { index: 5, role: 'LA', label: 'LM', x: 16, y: 47 },
    { index: 6, role: 'ZM', label: 'ZM', x: 39, y: 51 },
    { index: 7, role: 'ZM', label: 'ZM', x: 61, y: 51 },
    { index: 8, role: 'RA', label: 'RM', x: 84, y: 47 },
    { index: 9, role: 'ST', label: 'ST', x: 37, y: 20 },
    { index: 10, role: 'ST', label: 'ST', x: 63, y: 20 },
  ],
  '4-3-3': [
    { index: 0, role: 'TW', label: 'TW', x: 50, y: 89 },
    { index: 1, role: 'LV', label: 'LV', x: 16, y: 72 },
    { index: 2, role: 'IV', label: 'IV', x: 38, y: 74 },
    { index: 3, role: 'IV', label: 'IV', x: 62, y: 74 },
    { index: 4, role: 'RV', label: 'RV', x: 84, y: 72 },
    { index: 5, role: 'DM', label: 'DM', x: 50, y: 56 },
    { index: 6, role: 'ZM', label: 'ZM', x: 31, y: 46 },
    { index: 7, role: 'ZM', label: 'ZM', x: 69, y: 46 },
    { index: 8, role: 'LA', label: 'LA', x: 20, y: 23 },
    { index: 9, role: 'ST', label: 'ST', x: 50, y: 17 },
    { index: 10, role: 'RA', label: 'RA', x: 80, y: 23 },
  ],
  '3-5-2': [
    { index: 0, role: 'TW', label: 'TW', x: 50, y: 89 },
    { index: 1, role: 'IV', label: 'IV', x: 26, y: 73 },
    { index: 2, role: 'IV', label: 'IV', x: 50, y: 75 },
    { index: 3, role: 'IV', label: 'IV', x: 74, y: 73 },
    { index: 4, role: 'LA', label: 'LM', x: 14, y: 48 },
    { index: 5, role: 'DM', label: 'DM', x: 36, y: 56 },
    { index: 6, role: 'ZM', label: 'ZM', x: 64, y: 56 },
    { index: 7, role: 'OM', label: 'OM', x: 50, y: 39 },
    { index: 8, role: 'RA', label: 'RM', x: 86, y: 48 },
    { index: 9, role: 'ST', label: 'ST', x: 37, y: 19 },
    { index: 10, role: 'ST', label: 'ST', x: 63, y: 19 },
  ],
  '4-2-3-1': [
    { index: 0, role: 'TW', label: 'TW', x: 50, y: 89 },
    { index: 1, role: 'LV', label: 'LV', x: 16, y: 73 },
    { index: 2, role: 'IV', label: 'IV', x: 38, y: 75 },
    { index: 3, role: 'IV', label: 'IV', x: 62, y: 75 },
    { index: 4, role: 'RV', label: 'RV', x: 84, y: 73 },
    { index: 5, role: 'DM', label: 'DM', x: 37, y: 57 },
    { index: 6, role: 'DM', label: 'DM', x: 63, y: 57 },
    { index: 7, role: 'LA', label: 'LA', x: 20, y: 36 },
    { index: 8, role: 'OM', label: 'OM', x: 50, y: 38 },
    { index: 9, role: 'RA', label: 'RA', x: 80, y: 36 },
    { index: 10, role: 'ST', label: 'ST', x: 50, y: 17 },
  ],
  '5-3-2': [
    { index: 0, role: 'TW', label: 'TW', x: 50, y: 89 },
    { index: 1, role: 'LV', label: 'LV', x: 14, y: 69 },
    { index: 2, role: 'IV', label: 'IV', x: 33, y: 74 },
    { index: 3, role: 'IV', label: 'IV', x: 50, y: 76 },
    { index: 4, role: 'IV', label: 'IV', x: 67, y: 74 },
    { index: 5, role: 'RV', label: 'RV', x: 86, y: 69 },
    { index: 6, role: 'ZM', label: 'ZM', x: 31, y: 49 },
    { index: 7, role: 'DM', label: 'DM', x: 50, y: 54 },
    { index: 8, role: 'ZM', label: 'ZM', x: 69, y: 49 },
    { index: 9, role: 'ST', label: 'ST', x: 38, y: 20 },
    { index: 10, role: 'ST', label: 'ST', x: 62, y: 20 },
  ],
};

export function normalizePressing(pressing: PressingLevel | boolean | undefined): PressingLevel {
  if (pressing === 'NIEDRIG' || pressing === 'MITTEL' || pressing === 'HOCH') {
    return pressing;
  }
  if (pressing === true) return 'HOCH';
  return 'NIEDRIG';
}

export function getPositionGroup(pos: Position): PositionGroup {
  if (pos === 'TW') return 'TW';
  if (pos === 'IV' || pos === 'LV' || pos === 'RV') return 'ABW';
  if (pos === 'ST') return 'STU';
  return 'MF';
}

export function getPositionFit(player: Player, targetRole: Position): number {
  if (player.position === targetRole) return 1.0;
  if (player.secondaryPosition === targetRole) return 0.94;

  // Goalkeeper mismatch penalty
  if (targetRole === 'TW' || player.position === 'TW') return 0.35;

  const pGroup = getPositionGroup(player.position);
  const tGroup = getPositionGroup(targetRole);

  // Wingbacks / Wingers versatility
  if (
    (player.position === 'LV' && targetRole === 'LA') ||
    (player.position === 'LA' && targetRole === 'LV') ||
    (player.position === 'RV' && targetRole === 'RA') ||
    (player.position === 'RA' && targetRole === 'RV')
  ) {
    return 0.88;
  }

  // Same tactical line
  if (pGroup === tGroup) return 0.86;

  // Adjacent lines (ABW <-> DM, OM <-> ST, LA/RA <-> ST)
  if (
    (pGroup === 'ABW' && targetRole === 'DM') ||
    (player.position === 'DM' && tGroup === 'ABW') ||
    (pGroup === 'MF' && tGroup === 'STU' && (player.position === 'OM' || player.position === 'LA' || player.position === 'RA')) ||
    (pGroup === 'STU' && (targetRole === 'OM' || targetRole === 'LA' || targetRole === 'RA'))
  ) {
    return 0.8;
  }

  return 0.64;
}

export function isPlayerAvailable(player: Player): boolean {
  return player.injuredWeeks === 0 && player.suspendedMatches === 0;
}

export function getPlayerEffectiveStrength(player: Player, targetRole?: Position, moraleBoost = 0): number {
  const fit = targetRole ? getPositionFit(player, targetRole) : 1.0;
  const formFactor = 0.88 + (player.form / 10) * 0.22; // ~0.90 to 1.10
  const freshnessFactor = 0.72 + (player.freshness / 100) * 0.32; // ~0.72 to 1.04
  const effectiveMorale = Math.min(100, Math.max(0, player.morale + moraleBoost));
  const moraleFactor = 0.9 + (effectiveMorale / 100) * 0.14; // ~0.90 to 1.04
  const raw = player.strength * fit * formFactor * freshnessFactor * moraleFactor;
  return Number(Math.max(0.5, raw).toFixed(1));
}

export function autoPickLineup(clubPlayers: Player[], formation: FormationKey): Tactics {
  const slots = FORMATIONS[formation];
  const available = clubPlayers.filter(isPlayerAvailable);
  const unavailable = clubPlayers.filter((p) => !isPlayerAvailable(p));

  const selectionScore = (p: Player, role: Position): number => {
    const base = getPlayerEffectiveStrength(p, role);
    const fatigueFactor = p.freshness < 45 ? 0.78 : p.freshness < 60 ? 0.9 : 1.0;
    const availabilityBonus = isPlayerAvailable(p) ? 1000 : 0;
    return availabilityBonus + base * fatigueFactor;
  };

  const usedIds = new Set<string>();
  const lineupIds: (string | null)[] = Array(11).fill(null);

  const pickBestForSlot = (role: Position): Player | undefined => {
    const pool = available.some((p) => !usedIds.has(p.id)) ? available : [...available, ...unavailable];
    const candidates = pool
      .filter((p) => !usedIds.has(p.id))
      .sort((a, b) => selectionScore(b, role) - selectionScore(a, role));
    return candidates[0];
  };

  // First pass: assign Goalkeeper
  const gkSlot = slots[0];
  const bestGk = pickBestForSlot(gkSlot.role);
  if (bestGk) {
    lineupIds[0] = bestGk.id;
    usedIds.add(bestGk.id);
  }

  // Second pass: assign remaining slots prioritizing exact role matches & freshness
  for (let i = 1; i < slots.length; i++) {
    const slot = slots[i];
    const best = pickBestForSlot(slot.role);
    if (best) {
      lineupIds[i] = best.id;
      usedIds.add(best.id);
    }
  }

  const starters = lineupIds
    .map((id) => clubPlayers.find((p) => p.id === id))
    .filter((p): p is Player => Boolean(p));

  const captain = [...starters].sort((a, b) => b.age * 0.4 + b.strength - (a.age * 0.4 + a.strength))[0] ?? starters[0] ?? null;
  const penaltyTaker =
    starters.find((p) => p.specialAbility === 'Knipser' || p.specialAbility === 'Freistoßspezialist') ??
    [...starters].filter((p) => p.position !== 'TW').sort((a, b) => b.strength - a.strength)[0] ??
    null;
  const freeKickTaker =
    starters.find((p) => p.specialAbility === 'Freistoßspezialist') ??
    [...starters].filter((p) => p.position !== 'TW').sort((a, b) => b.strength - a.strength)[0] ??
    null;
  const cornerTaker =
    starters.find((p) => p.specialAbility === 'Flankengott') ??
    [...starters].filter((p) => p.position === 'LA' || p.position === 'RA' || p.position === 'OM' || p.position === 'ZM')[0] ??
    freeKickTaker;

  return {
    formation,
    mentality: 'NORMAL',
    effort: 'NORMAL',
    offsideTrap: false,
    pressing: 'NIEDRIG',
    captainId: captain?.id ?? null,
    penaltyTakerId: penaltyTaker?.id ?? null,
    freeKickTakerId: freeKickTaker?.id ?? null,
    cornerTakerId: cornerTaker?.id ?? null,
    lineupIds,
  };
}

export interface TeamRatings {
  totalStrength: number;
  attack: number;
  midfield: number;
  defense: number;
  goalkeeper: number;
  avgFreshness: number;
  avgMorale: number;
  avgStamina: number;
  incompleteSlots: number;
}

export function calculateTeamRatings(club: Club, allPlayers: Record<string, Player>): TeamRatings {
  const slots = FORMATIONS[club.tactics.formation];
  let sum = 0;
  let attSum = 0;
  let attCount = 0;
  let midSum = 0;
  let midCount = 0;
  let defSum = 0;
  let defCount = 0;
  let gk = 0;
  let freshSum = 0;
  let moraleSum = 0;
  let stamSum = 0;
  let validCount = 0;
  let incompleteSlots = 0;

  const availableStarters: { slotRole: Position; player: Player }[] = [];
  slots.forEach((slot, idx) => {
    const pid = club.tactics.lineupIds[idx];
    const player = pid ? allPlayers[pid] : undefined;
    if (!player || !isPlayerAvailable(player)) {
      incompleteSlots += 1;
      return;
    }
    availableStarters.push({ slotRole: slot.role, player });
  });

  const captainOnPitch = Boolean(
    club.tactics.captainId && availableStarters.some((s) => s.player.id === club.tactics.captainId)
  );
  const captainMoraleBoost = captainOnPitch ? CAPTAIN_CONFIG.FIELD_MORALE_BONUS : 0;

  const abwehrchefEntry = availableStarters.find((s) => s.player.specialAbility === 'Abwehrchef');

  availableStarters.forEach(({ slotRole, player }) => {
    const eff = getPlayerEffectiveStrength(player, slotRole, captainMoraleBoost);
    sum += eff;
    freshSum += player.freshness;
    moraleSum += Math.min(100, player.morale + captainMoraleBoost);
    stamSum += player.stamina;
    validCount += 1;

    const grp = getPositionGroup(slotRole);
    if (grp === 'TW') {
      gk = eff;
    } else if (grp === 'ABW') {
      const abwehrchefBonus =
        abwehrchefEntry && abwehrchefEntry.player.id !== player.id ? ABILITY_CONFIG.ABWEHRCHEF_DEFENSE_BONUS : 0;
      defSum += eff + abwehrchefBonus;
      sum += abwehrchefBonus;
      defCount += 1;
    } else if (grp === 'MF') {
      midSum += eff;
      midCount += 1;
    } else {
      attSum += eff;
      attCount += 1;
    }
  });

  // Mentality modifiers subtly shift Attack vs Defense balance
  const mentalityBonus: Record<Mentality, { att: number; def: number }> = {
    ABWEHRRIEGEL: { att: -0.9, def: 1.1 },
    KONTER: { att: -0.3, def: 0.5 },
    NORMAL: { att: 0, def: 0 },
    OFFENSIV: { att: 0.7, def: -0.5 },
    BRECHSTANGE: { att: 1.3, def: -1.1 },
  };
  const effortFactor: Record<EffortLevel, number> = {
    SCHONEN: 0.94,
    NORMAL: 1.0,
    VOLLGAS: 1.06,
    BRUTAL: 1.1,
  };

  const mMod = mentalityBonus[club.tactics.mentality];
  const eFac = effortFactor[club.tactics.effort];

  return {
    totalStrength: Number((sum * eFac).toFixed(1)),
    attack: Number((((attCount ? attSum / attCount : 4) + mMod.att) * eFac).toFixed(1)),
    midfield: Number(((midCount ? midSum / midCount : 4) * eFac).toFixed(1)),
    defense: Number((((defCount ? defSum / defCount : 4) + mMod.def) * eFac).toFixed(1)),
    goalkeeper: Number(gk.toFixed(1)),
    avgFreshness: validCount ? Math.round(freshSum / validCount) : 0,
    avgMorale: validCount ? Math.round(moraleSum / validCount) : 0,
    avgStamina: validCount ? Math.round(stamSum / validCount) : 0,
    incompleteSlots,
  };
}

export const MENTALITY_LABELS: Record<Mentality, { label: string; desc: string; tooltip: string }> = {
  ABWEHRRIEGEL: {
    label: 'Abwehrriegel',
    desc: 'Tief stehen, Strafraum dichtmachen',
    tooltip: 'Angriff -0,9 · Abwehr +1,1',
  },
  KONTER: {
    label: 'Konter',
    desc: 'Kompakt verteidigen, blitzschnell umschalten',
    tooltip: 'Angriff -0,3 · Abwehr +0,5',
  },
  NORMAL: {
    label: 'Ausgewogen',
    desc: 'Kontrollierter Spielaufbau ohne Risiko',
    tooltip: 'Angriff ±0 · Abwehr ±0',
  },
  OFFENSIV: {
    label: 'Offensiv',
    desc: 'Früh stören, Druck über beide Flügel',
    tooltip: 'Angriff +0,7 · Abwehr -0,5',
  },
  BRECHSTANGE: {
    label: 'Brechstange',
    desc: 'Alles nach vorn, hohe Bälle in den Strafraum',
    tooltip: 'Angriff +1,3 · Abwehr -1,1',
  },
};

export const EFFORT_LABELS: Record<EffortLevel, { label: string; desc: string; tooltip: string }> = {
  SCHONEN: {
    label: 'Kräfte sparen',
    desc: 'Schont Frische, geringes Kartenrisiko',
    tooltip: 'Teamstärke ×0,94 · Frischeverlust -6 · Kartenrisiko ×0,55',
  },
  NORMAL: {
    label: 'Normal',
    desc: 'Solider Einsatz über 90 Minuten',
    tooltip: 'Teamstärke ×1,00 · Frischeverlust -9 · Kartenrisiko ×1,00',
  },
  VOLLGAS: {
    label: 'Vollgas',
    desc: 'Hohe Zweikampfintensität, kostet mehr Frische',
    tooltip: 'Teamstärke ×1,06 · Frischeverlust -13 · Kartenrisiko ×1,40',
  },
  BRUTAL: {
    label: 'Brecheisen (120%)',
    desc: 'Maximale Härte, hohes Gelb-Rot-Risiko',
    tooltip: 'Teamstärke ×1,10 · Frischeverlust -17 · Kartenrisiko ×2,10',
  },
};

export const SPECIAL_ABILITY_DESCRIPTIONS: Record<SpecialAbility, string> = {
  Elfmetertöter: `Senkt die gegnerische Elfmeter-Trefferquote um ${(ABILITY_CONFIG.ELFMETERTOETER_SAVE_PENALTY * 100).toFixed(0)} % (Spiel & Elfmeterschießen).`,
  Freistoßspezialist: 'Erhöht die direkte Freistoß-Torquote um +12 % (wirkt auch bei manueller Aufstellung).',
  Kopfballungeheuer: 'Erhöht die Kopfball-Torquote bei Ecken und Flanken um +8 %.',
  Flankengott: 'Erhöht Eckball-Chancen (+6 %) und Flanken-Abschlüsse im offenen Spiel (+2,5 %), auch bei manueller Aufstellung.',
  Laufwunder: `Reduziert den Frischeverlust im Spiel um ${(ABILITY_CONFIG.LAUFWUNDER_FRESHNESS_REDUCTION * 100).toFixed(0)} %.`,
  Joker: 'Starke Abschlusspräsenz und erhöhte Torgefahr im Strafraum.',
  Abwehrchef: `Verleiht jedem Abwehr-Mitspieler auf dem Platz +${ABILITY_CONFIG.ABWEHRCHEF_DEFENSE_BONUS.toFixed(2)} Defensivstärke.`,
  Knipser: 'Erhöhte Torgefahr im offenen Spiel (+2,5 %) und Bonus bei Strafstößen (+5 %).',
};
