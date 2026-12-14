import React, { useState } from 'react';
import { Download, FolderOpen, Save, Trash2, X } from 'lucide-react';
import { formatCompactEuro } from '../data/database';
import {
  SaveSlotMeta,
  deleteSaveSlot,
  exportGameToJson,
  listSaveSlots,
  loadGameFromSlot,
  saveGameToSlot,
} from '../engine/storage';
import { GameState } from '../types/game';

interface SaveLoadModalProps {
  state: GameState;
  onClose: () => void;
  onLoadState: (loaded: GameState) => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({ state, onClose, onLoadState }) => {
  const [slots, setSlots] = useState<SaveSlotMeta[]>(() => listSaveSlots());
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = (slotId: string, label: string) => {
    const res = saveGameToSlot(state, slotId);
    if (res.ok) {
      setSlots(listSaveSlots());
      setFeedback(`Spielstand in „${label}“ gespeichert.`);
    } else {
      setFeedback(res.error ?? 'Speichern fehlgeschlagen.');
    }
  };

  const handleLoad = (slotId: string) => {
    const loaded = loadGameFromSlot(slotId);
    if (loaded) {
      onLoadState(loaded);
      onClose();
    } else {
      setFeedback('Spielstand konnte nicht geladen werden.');
    }
  };

  const handleDelete = (slotId: string) => {
    deleteSaveSlot(slotId);
    setSlots(listSaveSlots());
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-2xl w-full p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div>
            <h3 className="text-lg font-bold text-white">Speichern & Laden</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              4 manuelle Browser-Slots, automatische Sicherung nach Spieltagen und JSON-Backup
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
            aria-label="Schließen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {feedback && (
          <div className="p-3 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-200">
            {feedback}
          </div>
        )}

        <div className="divide-y divide-white/8">
          {slots.map((slot) => (
            <div key={slot.slotId} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white">
                  {slot.label}
                  {!slot.empty && <span className="text-slate-400 font-normal"> · {slot.clubName}</span>}
                </div>
                {slot.empty ? (
                  <div className="text-xs text-slate-500 mt-0.5">Freier Speicherplatz</div>
                ) : (
                  <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                    Saison {slot.season} · {slot.weekLabel} · {formatCompactEuro(slot.balance ?? 0)}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!slot.isAuto && (
                  <button
                    type="button"
                    onClick={() => handleSave(slot.slotId, slot.label)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Speichern
                  </button>
                )}
                {!slot.empty && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleLoad(slot.slotId)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Laden
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(slot.slotId)}
                      className="p-1.5 rounded-lg bg-[#0B1117] border border-white/10 text-slate-400 hover:text-red-400"
                      aria-label="Löschen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={() => exportGameToJson(state)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1117] border border-white/12 hover:border-white/25 text-xs font-medium text-slate-200"
          >
            <Download className="w-4 h-4" />
            Als JSON-Datei exportieren
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
          >
            Zurück ins Büro
          </button>
        </div>
      </div>
    </div>
  );
};
