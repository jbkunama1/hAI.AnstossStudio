import React, { useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { TRAINING_UNITS_INFO, formatCompactEuro, getPlayerAverageGrade, getPlayerFullName } from '../data/database';
import { TRAINING_PRESETS, calculateScheduleProjection } from '../engine/weeklyEngine';
import { GameState, Player, TrainingUnit, WeeklySchedule } from '../types/game';

interface SquadTrainingViewProps {
  state: GameState;
  onUpdateSchedule: (schedule: WeeklySchedule) => void;
  onToggleTransferList: (playerId: string, askingPrice?: number) => void;
  onRenewContract: (playerId: string, newSalary: number, years: number) => void;
  onRenamePlayer: (playerId: string, firstName: string, lastName: string) => void;
}

const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'] as const;
const SLOTS = ['Vormittag', 'Nachmittag', 'Taktik/Abend'] as const;

export const SquadTrainingView: React.FC<SquadTrainingViewProps> = ({
  state,
  onUpdateSchedule,
  onToggleTransferList,
  onRenewContract,
  onRenamePlayer,
}) => {
  const [subTab, setSubTab] = useState<'SQUAD' | 'TRAINING'>('SQUAD');
  const [sortBy, setSortBy] = useState<'pos' | 'str' | 'fresh' | 'age' | 'goals'>('pos');
  const [editingContractPlayer, setEditingContractPlayer] = useState<Player | null>(null);
  const [renamingPlayer, setRenamingPlayer] = useState<Player | null>(null);
  const [renameFirst, setRenameFirst] = useState('');
  const [renameLast, setRenameLast] = useState('');
  const [renewYears, setRenewYears] = useState<number>(3);
  const [renewSalary, setRenewSalary] = useState<number>(15000);
  const [activeSlot, setActiveSlot] = useState<{ day: number; slot: number } | null>(null);
  const [inspectingPlayer, setInspectingPlayer] = useState<Player | null>(null);

  const club = state.clubs[state.userClubId];

  const clubPlayers = useMemo(() => {
    const posOrder = ['TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];
    const list = Object.values(state.players).filter((p) => p.clubId === club.id);
    return list.sort((a, b) => {
      if (sortBy === 'str') return b.strength - a.strength;
      if (sortBy === 'fresh') return b.freshness - a.freshness;
      if (sortBy === 'age') return a.age - b.age;
      if (sortBy === 'goals') return b.seasonGoals - a.seasonGoals;
      return posOrder.indexOf(a.position) - posOrder.indexOf(b.position) || b.strength - a.strength;
    });
  }, [state.players, club.id, sortBy]);

  const projection = useMemo(
    () => calculateScheduleProjection(state.trainingSchedule),
    [state.trainingSchedule]
  );

  const openContractModal = (p: Player) => {
    setEditingContractPlayer(p);
    setRenewYears(Math.max(2, p.contractYears));
    setRenewSalary(Math.round((p.salary * 1.12) / 500) * 500);
  };

  const handleAssignUnit = (unit: TrainingUnit) => {
    if (!activeSlot) return;
    const next = state.trainingSchedule.map((row) => [...row]) as WeeklySchedule;
    next[activeSlot.day][activeSlot.slot] = unit;
    onUpdateSchedule(next);
    setActiveSlot(null);
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Kader & Trainingswoche</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {clubPlayers.length} Spieler unter Vertrag · Jugendinternat Stufe {club.stadium.youthAcademyLevel}/3
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#131B24] p-1 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => setSubTab('SQUAD')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'SQUAD' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Kader & Verträge
          </button>
          <button
            type="button"
            onClick={() => setSubTab('TRAINING')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'TRAINING' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Trainingsplan (Mo–Fr)
          </button>
        </div>
      </div>

      {subTab === 'SQUAD' ? (
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div className="text-xs text-slate-400">
              Sortierung:{' '}
              {(['pos', 'str', 'fresh', 'age', 'goals'] as const).map((key) => {
                const labels = {
                  pos: 'Position',
                  str: 'Stärke',
                  fresh: 'Frische',
                  age: 'Alter',
                  goals: 'Tore',
                };
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSortBy(key)}
                    className={`ml-2 px-2 py-1 rounded text-xs transition-colors ${
                      sortBy === key ? 'bg-slate-800 text-white font-semibold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {labels[key]}
                  </button>
                );
              })}
            </div>
            <div className="text-xs text-slate-400 tabular-nums">
              Wöchentliche Gehaltssumme:{' '}
              <span className="text-white font-semibold font-mono">
                {formatCompactEuro(clubPlayers.reduce((s, p) => s + p.salary, 0))}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-slate-400 border-b border-white/10">
                  <th className="py-2.5 pr-3 font-medium">Pos</th>
                  <th className="py-2.5 pr-3 font-medium">Spieler</th>
                  <th className="py-2.5 px-2 text-right font-medium">Alt</th>
                  <th className="py-2.5 px-2 text-right font-medium">Stä</th>
                  <th className="py-2.5 px-2 text-right font-medium">Form</th>
                  <th className="py-2.5 px-2 text-right font-medium">Frische</th>
                  <th className="py-2.5 px-2 text-right font-medium">Kond</th>
                  <th className="py-2.5 px-2 text-right font-medium">Moral</th>
                  <th className="py-2.5 px-2 text-right font-medium">Tore/Vor</th>
                  <th className="py-2.5 px-2 text-right font-medium">Note</th>
                  <th className="py-2.5 px-2 text-right font-medium">Vertrag</th>
                  <th className="py-2.5 px-2 text-right font-medium">Marktwert</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {clubPlayers.map((p) => {
                  const statusNote =
                    p.injuredWeeks > 0
                      ? `Verletzt (${p.injuredWeeks}W)`
                      : p.suspendedMatches > 0
                      ? `Gesperrt (${p.suspendedMatches}Sp)`
                      : p.specialAbility;

                  return (
                    <tr key={p.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-300">{p.position}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-white">{getPlayerFullName(p)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingPlayer(p);
                              setRenameFirst(p.firstName);
                              setRenameLast(p.lastName);
                            }}
                            className="p-1 rounded text-slate-500 hover:text-emerald-400 transition-colors"
                            title="Spielername bearbeiten"
                            aria-label="Spielername bearbeiten"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                        {statusNote && (
                          <div
                            className={`text-[11px] ${
                              p.injuredWeeks > 0 || p.suspendedMatches > 0 ? 'text-red-400' : 'text-emerald-400'
                            }`}
                          >
                            {statusNote}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{p.age}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-emerald-400">
                        {p.strength}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">{p.form}</td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          p.freshness < 55 ? 'text-amber-400' : 'text-slate-200'
                        }`}
                      >
                        {p.freshness}%
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{p.stamina}%</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{p.morale}%</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                        {p.seasonGoals}/{p.seasonAssists}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {getPlayerAverageGrade(p)}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          p.contractYears <= 1 ? 'text-amber-400 font-semibold' : 'text-slate-300'
                        }`}
                      >
                        {p.contractYears} J · {formatCompactEuro(p.salary)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {formatCompactEuro(p.marketValue)}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectingPlayer(p)}
                          className="text-slate-300 hover:text-white font-medium mr-3"
                        >
                          Entwicklung
                        </button>
                        <button
                          type="button"
                          onClick={() => openContractModal(p)}
                          className="text-emerald-400 hover:text-emerald-300 font-medium mr-3"
                        >
                          Vertrag
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleTransferList(p.id, p.marketValue)}
                          className={`font-medium ${
                            p.onTransferList ? 'text-amber-400 hover:text-amber-300' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {p.onTransferList ? 'Auf Liste' : 'Anbieten'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Training Grid */}
          <div className="lg:col-span-8 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-semibold text-white">Wochenplan (Montag bis Freitag)</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Klicken Sie eine Einheit an, um sie gezielt auszutauschen, oder wählen Sie eine Vorlage
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(TRAINING_PRESETS).map(([key, preset]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      onUpdateSchedule(preset.schedule.map((r) => [...r]) as WeeklySchedule)
                    }
                    className="px-2.5 py-1.5 rounded-md bg-[#0B1117] border border-white/10 hover:border-emerald-500/50 text-xs text-slate-200 transition-colors whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              {DAYS.map((dayName, dIdx) => (
                <div key={dayName} className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300 pb-1 border-b border-white/8">
                    {dayName}
                  </div>
                  {SLOTS.map((slotName, sIdx) => {
                    const unit = state.trainingSchedule[dIdx][sIdx];
                    const info = TRAINING_UNITS_INFO[unit];
                    const isActive = activeSlot?.day === dIdx && activeSlot?.slot === sIdx;
                    return (
                      <button
                        key={slotName}
                        type="button"
                        onClick={() => setActiveSlot({ day: dIdx, slot: sIdx })}
                        className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                          isActive
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : unit === 'REGEN'
                            ? 'bg-[#0B1117]/80 border-emerald-500/25 hover:border-emerald-500/50 text-slate-200'
                            : unit === 'COND' || unit === 'PENALTY'
                            ? 'bg-[#0B1117]/80 border-amber-500/25 hover:border-amber-500/50 text-slate-200'
                            : 'bg-[#0B1117]/80 border-white/10 hover:border-white/25 text-slate-200'
                        }`}
                      >
                        <div className="text-[10px] text-slate-500">{slotName}</div>
                        <div className="text-xs font-semibold mt-0.5 truncate">{info.short}</div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {activeSlot && (
              <div className="pt-4 border-t border-white/10">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-semibold text-emerald-400">
                    Einheit wählen für {DAYS[activeSlot.day]} ({SLOTS[activeSlot.slot]}):
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSlot(null)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Schließen
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(TRAINING_UNITS_INFO) as TrainingUnit[]).map((u) => {
                    const info = TRAINING_UNITS_INFO[u];
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() => handleAssignUnit(u)}
                        className="p-2.5 rounded-lg bg-[#0B1117] border border-white/10 hover:border-emerald-500 text-left transition-colors"
                      >
                        <div className="text-xs font-semibold text-white">{info.short}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{info.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Weekly Projection */}
          <div className="lg:col-span-4 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">Erwartete Wochenwirkung</h2>
            <p className="text-xs text-slate-400">
              Inklusive natürlicher Erholung bis zum Anpfiff am Wochenende.
            </p>

            <div className="space-y-3 pt-2 border-t border-white/8 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Kondition</span>
                <span className="font-mono tabular-nums font-semibold text-white">
                  {projection.staminaDelta >= 0 ? `+${projection.staminaDelta}` : projection.staminaDelta}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Frische (inkl. Erholung)</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    projection.freshnessDelta < 0 ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {projection.freshnessDelta >= 0 ? `+${projection.freshnessDelta}` : projection.freshnessDelta}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Mannschaftsmoral</span>
                <span className="font-mono tabular-nums font-semibold text-white">
                  {projection.moraleDelta >= 0 ? `+${projection.moraleDelta}` : projection.moraleDelta}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Verletzungsrisiko</span>
                <span
                  className={`font-semibold ${
                    projection.injuryRiskLabel === 'Hoch'
                      ? 'text-red-400'
                      : projection.injuryRiskLabel === 'Mittel'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {projection.injuryRiskLabel}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[#0B1117]/70 border border-white/8 text-xs text-slate-300 leading-relaxed">
              Klassische Trainer-Regel: Vor englischen Wochen oder bei müden Beinen (Frische unter 60%) rechtzeitig
              auf „Erholung“ setzen, sonst drohen Leistungseinbrüche in der Schlussviertelstunde.
            </div>
          </div>
        </div>
      )}

      {/* Contract Renewal Modal */}
      {editingContractPlayer && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-md w-full p-6 space-y-5">
            <div>
              <div className="text-xs text-emerald-400 font-medium">Vertragsverlängerung</div>
              <h3 className="text-lg font-bold text-white mt-0.5">
                {getPlayerFullName(editingContractPlayer)} ({editingContractPlayer.position}, Stärke{' '}
                {editingContractPlayer.strength})
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Aktuell: {editingContractPlayer.contractYears} Jahr(e) · {formatCompactEuro(editingContractPlayer.salary)}
                /Woche
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-400">Neue Laufzeit</span>
                  <span className="font-mono text-white font-semibold">{renewYears} Jahre</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={5}
                  step={1}
                  value={renewYears}
                  onChange={(e) => setRenewYears(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-400">Neues Wochengehalt</span>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {renewSalary.toLocaleString('de-DE')} €
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.max(2500, Math.round(editingContractPlayer.salary * 0.9))}
                  max={Math.round(editingContractPlayer.salary * 1.6)}
                  step={500}
                  value={renewSalary}
                  onChange={(e) => setRenewSalary(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingContractPlayer(null)}
                className="px-4 py-2 rounded-lg bg-[#0B1117] border border-white/10 text-xs font-medium text-slate-300 hover:text-white"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => {
                  onRenewContract(editingContractPlayer.id, renewSalary, renewYears);
                  setEditingContractPlayer(null);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Vertrag verlängern
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Rename Player Modal */}
      {renamingPlayer && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-md w-full p-6 space-y-4">
            <div>
              <div className="text-xs text-emerald-400 font-medium">Spieler umbenennen</div>
              <h3 className="text-lg font-bold text-white mt-0.5">
                {getPlayerFullName(renamingPlayer)} ({renamingPlayer.position})
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Vorname</label>
                <input
                  type="text"
                  value={renameFirst}
                  onChange={(e) => setRenameFirst(e.target.value)}
                  maxLength={24}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Nachname</label>
                <input
                  type="text"
                  value={renameLast}
                  onChange={(e) => setRenameLast(e.target.value)}
                  maxLength={24}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRenamingPlayer(null)}
                className="px-4 py-2 rounded-lg bg-[#0B1117] border border-white/10 text-xs font-medium text-slate-300 hover:text-white"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={!renameFirst.trim() || !renameLast.trim()}
                onClick={() => {
                  onRenamePlayer(renamingPlayer.id, renameFirst.trim(), renameLast.trim());
                  setRenamingPlayer(null);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-semibold text-white"
              >
                Speichern
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Player Development & Form Curve Modal */}
      {inspectingPlayer && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div>
              <div className="text-xs text-emerald-400 font-medium">Spieler-Entwicklung & Formanalyse</div>
              <h3 className="text-xl font-bold text-white mt-0.5">
                {getPlayerFullName(inspectingPlayer)} ({inspectingPlayer.position})
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Alter {inspectingPlayer.age} · Talent {inspectingPlayer.talent}/5 · Stärke {inspectingPlayer.strength}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">Formverlauf (Letzte Noten):</div>
                <div className="relative w-full h-36 bg-[#0B1117] rounded-lg border border-white/10 p-3 flex flex-col justify-between overflow-hidden">
                  <div className="flex items-end justify-between h-24 gap-2 px-2">
                    {(inspectingPlayer.formHistory ?? [inspectingPlayer.form]).map((grade, idx) => {
                      const heightPct = Math.max(15, Math.min(100, ((6 - grade) / 5) * 100));
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1">
                          <span className="text-[10px] font-mono text-slate-400">{grade.toFixed(1)}</span>
                          <div
                            className={`w-full rounded-t transition-all ${
                              grade <= 2.5 ? 'bg-emerald-500' : grade <= 4.0 ? 'bg-amber-500' : 'bg-red-500'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-[9px] text-slate-500 font-mono">#{idx + 1}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center text-xs">
                <div className="p-3 rounded-lg bg-[#0B1117] border border-white/8">
                  <div className="text-slate-400 text-[11px]">Saisonspiele</div>
                  <div className="font-mono font-bold text-white text-base mt-0.5">{inspectingPlayer.seasonMatches}</div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B1117] border border-white/8">
                  <div className="text-slate-400 text-[11px]">Tore / Vorlagen</div>
                  <div className="font-mono font-bold text-emerald-400 text-base mt-0.5">
                    {inspectingPlayer.seasonGoals} / {inspectingPlayer.seasonAssists}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#0B1117] border border-white/8">
                  <div className="text-slate-400 text-[11px]">Ø Note</div>
                  <div className="font-mono font-bold text-white text-base mt-0.5">{getPlayerAverageGrade(inspectingPlayer)}</div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInspectingPlayer(null)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Schließen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
