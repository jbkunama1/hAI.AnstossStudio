import React from 'react';
import { Binoculars, Compass, UserCheck, UserMinus } from 'lucide-react';
import { formatCompactEuro } from '../data/database';
import {
  SCOUTING_MISSIONS,
  createInitialYouthAcademy,
  getYouthCapacity,
} from '../engine/youthEngine';
import { GameState, ScoutingRegion } from '../types/game';

interface YouthAcademyViewProps {
  state: GameState;
  onStartScoutingMission: (region: ScoutingRegion) => void;
  onBoostScouting: (prospectId: string) => void;
  onSetScoutTarget: (prospectId: string | null) => void;
  onPromoteProspect: (prospectId: string) => void;
  onReleaseProspect: (prospectId: string) => void;
  onNavigateFinances: () => void;
}

export const YouthAcademyView: React.FC<YouthAcademyViewProps> = ({
  state,
  onStartScoutingMission,
  onBoostScouting,
  onSetScoutTarget,
  onPromoteProspect,
  onReleaseProspect,
  onNavigateFinances,
}) => {
  const club = state.clubs[state.userClubId];
  const academy = state.youthAcademy ?? createInitialYouthAcademy(club);
  const level = club.stadium.youthAcademyLevel;
  const capacity = getYouthCapacity(level);
  const proSquadCount = Object.values(state.players).filter((p) => p.clubId === club.id).length;
  const isFull = academy.prospects.length >= capacity;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Jugend-Leistungszentrum (NLZ)</h1>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            Ausbaustufe {level}/3 · Belegung {academy.prospects.length}/{capacity} Talente · Bisher hochgezogen:{' '}
            {academy.totalPromoted}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {level < 3 && (
            <button
              type="button"
              onClick={onNavigateFinances}
              className="px-3.5 py-2 rounded-lg bg-[#131B24] border border-white/12 hover:border-emerald-500/50 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              NLZ im Stadionbereich ausbauen
            </button>
          )}
          <div className="text-xs text-slate-400 tabular-nums">
            Budget: <span className="font-mono font-semibold text-emerald-400">{formatCompactEuro(club.balance)}</span>
          </div>
        </div>
      </div>

      {/* Scouting Missions */}
      <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div>
            <h2 className="text-base font-semibold text-white">Talent-Sichtung & Scouting-Reisen</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Entsenden Sie Ihre Jugendscouts zu Turnieren. Neue Talente werden anschließend wöchentlich genauer
              durchleuchtet.
            </p>
          </div>
          {isFull && (
            <span className="text-xs font-semibold text-amber-400">
              NLZ voll ({capacity}/{capacity}) — erst Talent hochziehen oder freigeben
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['REGIONAL', 'BUNDESWEIT', 'EUROPA'] as ScoutingRegion[]).map((region) => {
            const cfg = SCOUTING_MISSIONS[region];
            const disabled = isFull || club.balance < cfg.cost;
            return (
              <div
                key={region}
                className="p-4 rounded-lg bg-[#0B1117]/75 border border-white/10 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{cfg.label}</span>
                    <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{cfg.desc}</p>
                  <div className="text-xs text-slate-300 mt-2.5 tabular-nums">
                    Ausbeute: {cfg.count} Talent(e) · Talent {cfg.minTalent}–{cfg.maxTalent}/5
                  </div>
                </div>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onStartScoutingMission(region)}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors"
                >
                  Sichtung starten ({formatCompactEuro(cfg.cost)})
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Academy Prospects Table */}
      <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div>
            <h2 className="text-base font-semibold text-white">Akademie-Kader & Scouting-Berichte</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ab 17 Jahren können Talente in den Profikader ({proSquadCount}/28 Plätze) hochgezogen werden.
            </p>
          </div>
          <div className="text-xs text-slate-400">
            Chefscout-Fokus:{' '}
            <span className="text-white font-medium">
              {academy.activeScoutingId
                ? (() => {
                    const t = academy.prospects.find((p) => p.id === academy.activeScoutingId);
                    return t ? `${t.firstName} ${t.lastName}` : 'Keiner';
                  })()
                : 'Alle vollständig gescoutet'}
            </span>
          </div>
        </div>

        {academy.prospects.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Aktuell befinden sich keine Talente im Leistungszentrum. Starten Sie oben eine neue Sichtung!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-slate-400 border-b border-white/10">
                  <th className="py-2.5 pr-3 font-medium">Pos</th>
                  <th className="py-2.5 pr-3 font-medium">Talent</th>
                  <th className="py-2.5 px-2 text-right font-medium">Alter</th>
                  <th className="py-2.5 px-2 text-right font-medium">Stärke</th>
                  <th className="py-2.5 px-2 text-right font-medium">Talent</th>
                  <th className="py-2.5 px-2 text-right font-medium">Potenzial</th>
                  <th className="py-2.5 px-3 font-medium">Scouting</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {academy.prospects.map((p) => {
                  const isTarget = academy.activeScoutingId === p.id;
                  const strengthKnown = p.scoutingProgress >= 75;
                  const talentKnown = p.scoutingProgress >= 60;
                  const potentialKnown = p.scoutingProgress >= 95;
                  const abilityKnown = p.scoutingProgress >= 85;
                  const canPromote = p.age >= 17 && proSquadCount < 28;

                  return (
                    <tr key={p.id} className={isTarget ? 'bg-emerald-500/8' : 'hover:bg-white/[0.03]'}>
                      <td className="py-3 pr-3 font-mono font-semibold text-slate-300">{p.position}</td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-white">
                          {p.firstName} {p.lastName}
                          <span className="text-slate-500 font-normal ml-1.5">· {p.nationality}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {abilityKnown && p.specialAbility ? (
                            <span className="text-emerald-400">{p.specialAbility}</span>
                          ) : p.scoutingProgress < 85 ? (
                            'Spezialfähigkeit noch offen'
                          ) : (
                            'Keine Spezialfähigkeit'
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-200">{p.age}</td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums font-bold text-emerald-400">
                        {strengthKnown
                          ? p.currentStrength
                          : `${Math.max(1, p.currentStrength - 1)}–${Math.min(8, p.currentStrength + 1)}`}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-white">
                        {talentKnown ? `${p.talent}/5` : '?'}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-300">
                        {potentialKnown ? `bis ${p.potentialStrength}` : 'Unklar'}
                      </td>
                      <td className="py-3 px-3 min-w-[130px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-[#0B1117] overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all"
                              style={{ width: `${p.scoutingProgress}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-slate-300 w-9 text-right">
                            {p.scoutingProgress}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap space-x-2">
                        {p.scoutingProgress < 100 && (
                          <>
                            <button
                              type="button"
                              onClick={() => onSetScoutTarget(isTarget ? null : p.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-medium transition-colors ${
                                isTarget
                                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                  : 'bg-[#0B1117] border-white/10 text-slate-300 hover:text-white'
                              }`}
                              title="Wöchentlichen Fokus-Scout zuweisen"
                            >
                              <Binoculars className="w-3.5 h-3.5" />
                              {isTarget ? 'Im Fokus' : 'Fokus'}
                            </button>
                            <button
                              type="button"
                              disabled={club.balance < 15000}
                              onClick={() => onBoostScouting(p.id)}
                              className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-white transition-colors"
                              title="Sofort-Gutachten für 15.000 €"
                            >
                              Gutachten (15 Tsd.)
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          disabled={!canPromote}
                          onClick={() => onPromoteProspect(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors"
                          title={
                            p.age < 17
                              ? 'Erst ab 17 Jahren für den Profikader spielberechtigt'
                              : proSquadCount >= 28
                              ? 'Profikader ist mit 28 Spielern voll'
                              : 'Profivertrag geben (3 Jahre)'
                          }
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          {p.age < 17 ? 'Ab 17 J.' : 'Hochziehen'}
                        </button>

                        <button
                          type="button"
                          onClick={() => onReleaseProspect(p.id)}
                          className="inline-flex items-center p-1.5 rounded bg-[#0B1117] border border-white/10 text-slate-400 hover:text-red-400 hover:border-red-500/40 transition-colors"
                          title="Aus dem NLZ freigeben"
                          aria-label="Talent freigeben"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
