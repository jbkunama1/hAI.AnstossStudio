import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Play, Trash2, Upload } from 'lucide-react';
import { CLUB_TEMPLATES, formatCompactEuro } from '../data/database';
import { audioManager } from '../engine/sound';
import { SaveSlotMeta, deleteSaveSlot, listSaveSlots, parseImportedGameJson } from '../engine/storage';
import { GameState } from '../types/game';
import { ClubCrest } from './ClubCrest';

interface StartMenuProps {
  onStartNewCareer: (clubId: string, managerName: string) => void;
  onLoadGame: (state: GameState) => void;
  onLoadSlotId: (slotId: string) => void;
}

export const StartMenu: React.FC<StartMenuProps> = ({
  onStartNewCareer,
  onLoadGame,
  onLoadSlotId,
}) => {
  const [mode, setMode] = useState<'NEW' | 'LOAD'>('NEW');
  const [leagueFilter, setLeagueFilter] = useState<1 | 2>(1);
  const [selectedClubId, setSelectedClubId] = useState<string>('ein_mainufer');
  const [managerName, setManagerName] = useState<string>('Thomas König');
  const [slots, setSlots] = useState<SaveSlotMeta[]>(() => listSaveSlots());
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    audioManager.playMusic('MENU');
  }, []);

  const filteredClubs = useMemo(
    () => CLUB_TEMPLATES.filter((c) => c.league === leagueFilter),
    [leagueFilter]
  );

  const selectedClub = useMemo(
    () => CLUB_TEMPLATES.find((c) => c.id === selectedClubId) ?? filteredClubs[0],
    [selectedClubId, filteredClubs]
  );

  const hasSavedGames = slots.some((s) => !s.empty);

  const handleDeleteSlot = (slotId: string) => {
    deleteSaveSlot(slotId);
    setSlots(listSaveSlots());
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedGameJson(text);
      if (!parsed) {
        setImportError('Die gewählte JSON-Datei enthält keinen gültigen ANSTOSS-Spielstand.');
        return;
      }
      onLoadGame(parsed);
    } catch {
      setImportError('Datei konnte nicht gelesen werden.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1117] text-slate-100 flex flex-col">
      {/* Hero Banner */}
      <div className="relative w-full h-64 md:h-72 overflow-hidden border-b border-white/10">
        <img
          src="/src/assets/images/hero_floodlight_stadium_1797250979845.jpg"
          alt="Modernes Flutlichtstadion bei Nacht"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1117] via-[#0B1117]/65 to-[#0B1117]/30" />

        <div className="absolute inset-0 max-w-6xl mx-auto px-6 flex flex-col justify-end pb-7">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-xs font-medium tracking-wide text-emerald-400 mb-1.5">
                Taktik-Studio · 1. & 2. Liga · Vereinspokal
              </p>
              <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-white">
                ANSTOSS Studio
              </h1>
              <p className="text-sm md:text-base text-slate-300 mt-2 max-w-2xl">
                Das klassische Manager-Prinzip der 90er in moderner Taktik-Oberfläche: Aufstellung, Training,
                Transferpoker, Finanzen und Live-Konferenz mit Halbzeitansprache.
              </p>
            </div>

            <div className="flex items-center gap-2 bg-[#131B24]/90 p-1 rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setMode('NEW')}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'NEW'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Neue Karriere
              </button>
              <button
                type="button"
                onClick={() => setMode('LOAD')}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'LOAD'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Spielstand laden {hasSavedGames ? `(${slots.filter((s) => !s.empty).length})` : ''}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8">
        {mode === 'NEW' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Club Directory */}
            <div className="lg:col-span-7 bg-[#131B24] border border-white/10 rounded-xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
                <div>
                  <h2 className="text-lg font-semibold text-white">Verein auswählen</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    36 deutsche Proficlubs mit individuellen Kadern, Stadien und Zielen
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-[#0B1117] p-1 rounded-lg border border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setLeagueFilter(1);
                      setSelectedClubId(CLUB_TEMPLATES.find((c) => c.league === 1)!.id);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      leagueFilter === 1
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    1. Liga (18)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLeagueFilter(2);
                      setSelectedClubId(CLUB_TEMPLATES.find((c) => c.league === 2)!.id);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      leagueFilter === 2
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    2. Liga (18)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4 max-h-[430px] overflow-y-auto pr-1">
                {filteredClubs.map((club) => {
                  const active = club.id === selectedClub?.id;
                  return (
                    <button
                      key={club.id}
                      type="button"
                      onClick={() => setSelectedClubId(club.id)}
                      className={`flex items-center gap-3 p-3 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-emerald-500/12 border-emerald-500/50 text-white'
                          : 'bg-[#0B1117]/60 border-white/8 text-slate-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      <ClubCrest crest={club.crest} shortName={club.shortName} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{club.name}</div>
                        <div className="text-xs text-slate-400 truncate">
                          {club.city} · Ø Stärke {club.baseStrength.toFixed(1)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Manager Profile & Club Briefing */}
            <div className="lg:col-span-5 bg-[#131B24] border border-white/10 rounded-xl p-6 space-y-6">
              <div>
                <label htmlFor="manager-name" className="block text-xs font-medium text-slate-400 mb-2">
                  Name des Teamchefs
                </label>
                <input
                  id="manager-name"
                  type="text"
                  value={managerName}
                  onChange={(e) => setManagerName(e.target.value)}
                  maxLength={32}
                  placeholder="Dein Managername"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B1117] border border-white/12 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              {selectedClub && (
                <div className="pt-4 border-t border-white/10 space-y-4">
                  <div className="flex items-center gap-4">
                    <ClubCrest crest={selectedClub.crest} shortName={selectedClub.shortName} size={56} />
                    <div>
                      <div className="text-xs text-emerald-400 font-medium">
                        {selectedClub.league}. Liga · {selectedClub.city}
                      </div>
                      <h3 className="text-xl font-bold text-white">{selectedClub.name}</h3>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-2">
                    <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                      <div className="text-xs text-slate-400">Startbudget</div>
                      <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                        {formatCompactEuro(selectedClub.balance)}
                      </div>
                    </div>
                    <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                      <div className="text-xs text-slate-400">Stadionkapazität</div>
                      <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                        {(selectedClub.standing + selectedClub.seated + selectedClub.vip).toLocaleString('de-DE')}
                      </div>
                    </div>
                    <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                      <div className="text-xs text-slate-400">Kaderstärke (Ø)</div>
                      <div className="text-base font-semibold font-mono tabular-nums text-emerald-400 mt-0.5">
                        {selectedClub.baseStrength.toFixed(1)} / 12
                      </div>
                    </div>
                    <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                      <div className="text-xs text-slate-400">Vereinsansehen</div>
                      <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                        {selectedClub.reputation} / 100
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#0B1117]/70 p-3.5 rounded-lg border border-white/8">
                    <div className="text-xs text-slate-400">Erwartung des Vorstands</div>
                    <div className="text-sm font-medium text-white mt-1">{selectedClub.goal}</div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStartNewCareer(selectedClub.id, managerName)}
                    className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" />
                    Vertrag unterschreiben & Saison starten
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-[#131B24] border border-white/10 rounded-xl p-6 max-w-4xl mx-auto">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/10">
              <div>
                <h2 className="text-xl font-semibold text-white">Lokale Spielstände</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Gespeichert im Browser · Bis zu 4 manuelle Slots plus automatische Sicherung
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4" />
                  JSON importieren
                </button>
              </div>
            </div>

            {importError && (
              <div className="mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">
                {importError}
              </div>
            )}

            <div className="divide-y divide-white/8 mt-4">
              {slots.map((slot) => (
                <div key={slot.slotId} className="py-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {slot.label}
                      {!slot.empty && (
                        <span className="text-slate-400 font-normal"> · {slot.clubName}</span>
                      )}
                    </div>
                    {slot.empty ? (
                      <div className="text-xs text-slate-500 mt-0.5">Leerer Speicherplatz</div>
                    ) : (
                      <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        Trainer {slot.managerName} · Saison {slot.season} · {slot.weekLabel} ·{' '}
                        {formatCompactEuro(slot.balance ?? 0)}
                      </div>
                    )}
                  </div>

                  {!slot.empty && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onLoadSlotId(slot.slotId)}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Laden
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSlot(slot.slotId)}
                        className="p-2 rounded-lg bg-[#0B1117] border border-white/10 text-slate-400 hover:text-red-400 hover:border-red-500/40 transition-colors"
                        title="Spielstand löschen"
                        aria-label="Spielstand löschen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
