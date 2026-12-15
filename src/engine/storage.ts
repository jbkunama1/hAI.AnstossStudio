import { GameState, PressingLevel } from '../types/game';
import { normalizePressing } from './tactics';

const STORAGE_PREFIX = 'anstoss_studio_slot_v1_';
export const AUTO_SAVE_SLOT_ID = 'auto';
export const MANUAL_SLOT_IDS = ['slot_1', 'slot_2', 'slot_3', 'slot_4'] as const;

export interface SaveSlotMeta {
  slotId: string;
  label: string;
  isAuto: boolean;
  empty: boolean;
  clubName?: string;
  managerName?: string;
  season?: number;
  weekLabel?: string;
  league?: 1 | 2;
  balance?: number;
  lastSavedAt?: string;
}

export function saveGameToSlot(state: GameState, slotId: string): { ok: boolean; error?: string } {
  try {
    const updated: GameState = {
      ...state,
      saveSlotId: slotId,
      lastSavedAt: new Date().toISOString(),
    };
    localStorage.setItem(`${STORAGE_PREFIX}${slotId}`, JSON.stringify(updated));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Speicherstand konnte nicht gesichert werden (${err.message}).`
          : 'Speicherstand konnte nicht im Browser gesichert werden.',
    };
  }
}

export function migrateGameState(state: GameState): GameState {
  const clubs = { ...state.clubs };
  Object.keys(clubs).forEach((id) => {
    const c = clubs[id];
    const rawPressing = c.tactics?.pressing as PressingLevel | boolean | undefined;
    clubs[id] = {
      ...c,
      consecutiveDebtWeeks: c.consecutiveDebtWeeks ?? 0,
      consecutiveInsolvencyWeeks: c.consecutiveInsolvencyWeeks ?? 0,
      transferBan: Boolean(c.transferBan),
      tactics: c.tactics
        ? {
            ...c.tactics,
            pressing: normalizePressing(rawPressing),
          }
        : c.tactics,
    };
  });

  const financeHistory = (state.financeHistory ?? []).map((f) => ({
    ...f,
    transferNet: f.transferNet ?? 0,
    items: f.items ?? [],
  }));

  const sponsorOffers = Array.isArray(state.sponsorOffers) ? state.sponsorOffers : [];

  return {
    ...state,
    clubs,
    financeHistory,
    sponsorOffers,
  };
}

export function loadGameFromSlot(slotId: string): GameState | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${slotId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !parsed.clubs || !parsed.players || !parsed.userClubId) {
      return null;
    }
    return migrateGameState(parsed);
  } catch {
    return null;
  }
}

export function deleteSaveSlot(slotId: string): void {
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${slotId}`);
  } catch {
    // ignore storage errors on deletion
  }
}

export function listSaveSlots(): SaveSlotMeta[] {
  const allIds = [AUTO_SAVE_SLOT_ID, ...MANUAL_SLOT_IDS];
  return allIds.map((slotId, index) => {
    const isAuto = slotId === AUTO_SAVE_SLOT_ID;
    const label = isAuto ? 'Auto-Save' : `Spielstand ${index}`;
    const state = loadGameFromSlot(slotId);
    if (!state) {
      return { slotId, label, isAuto, empty: true };
    }
    const club = state.clubs[state.userClubId];
    const cal = state.calendar[state.weekIndex];
    return {
      slotId,
      label,
      isAuto,
      empty: false,
      clubName: club?.name ?? 'Unbekannt',
      managerName: state.manager.name,
      season: state.season,
      weekLabel: cal?.label ?? `Woche ${state.weekIndex + 1}`,
      league: club?.league === 1 || club?.league === 2 ? club.league : 1,
      balance: club?.balance ?? 0,
      lastSavedAt: state.lastSavedAt,
    };
  });
}

export function exportGameToJson(state: GameState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const club = state.clubs[state.userClubId];
  const safeName = (club?.shortName ?? 'anstoss').toLowerCase();
  a.href = url;
  a.download = `anstoss-studio-${safeName}-s${state.season}-w${state.weekIndex + 1}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedGameJson(raw: string): GameState | null {
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (
      !parsed ||
      typeof parsed.season !== 'number' ||
      !parsed.userClubId ||
      !parsed.clubs?.[parsed.userClubId] ||
      !parsed.players ||
      !Array.isArray(parsed.calendar)
    ) {
      return null;
    }
    return migrateGameState(parsed);
  } catch {
    return null;
  }
}
