import React, { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { PRESSING_CONFIG } from '../data/balanceConfig';
import { getPlayerName } from '../data/database';
import {
  EFFORT_LABELS,
  FORMATIONS,
  MENTALITY_LABELS,
  autoPickLineup,
  calculateTeamRatings,
  getPlayerEffectiveStrength,
  getPositionFit,
  isPlayerAvailable,
} from '../engine/tactics';
import { EffortLevel, FormationKey, GameState, Mentality, Player, Tactics } from '../types/game';

interface TacticsViewProps {
  state: GameState;
  onUpdateTactics: (tactics: Tactics) => void;
}

export const TacticsView: React.FC<TacticsViewProps> = ({ state, onUpdateTactics }) => {
  const club = state.clubs[state.userClubId];
  const tactics = club.tactics;
  const slots = FORMATIONS[tactics.formation];

  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [selectedBenchPlayerId, setSelectedBenchPlayerId] = useState<string | null>(null);

  const clubPlayers = useMemo(() => {
    const order = ['TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];
    return Object.values(state.players)
      .filter((p) => p.clubId === club.id)
      .sort((a, b) => order.indexOf(a.position) - order.indexOf(b.position) || b.strength - a.strength);
  }, [state.players, club.id]);

  const ratings = useMemo(() => calculateTeamRatings(club, state.players), [club, state.players]);

  const startersSet = useMemo(
    () => new Set(tactics.lineupIds.filter((id): id is string => Boolean(id))),
    [tactics.lineupIds]
  );

  const handleSelectSlot = (idx: number) => {
    if (selectedBenchPlayerId) {
      // Assign bench player into this slot
      const nextIds = [...tactics.lineupIds];
      const existingIdx = nextIds.indexOf(selectedBenchPlayerId);
      if (existingIdx !== -1) {
        // Swap with existing slot
        nextIds[existingIdx] = nextIds[idx];
      }
      nextIds[idx] = selectedBenchPlayerId;
      onUpdateTactics({ ...tactics, lineupIds: nextIds });
      setSelectedBenchPlayerId(null);
      setSelectedSlotIdx(null);
      return;
    }

    if (selectedSlotIdx === null) {
      setSelectedSlotIdx(idx);
    } else if (selectedSlotIdx === idx) {
      setSelectedSlotIdx(null);
    } else {
      // Swap two pitch slots
      const nextIds = [...tactics.lineupIds];
      const temp = nextIds[selectedSlotIdx];
      nextIds[selectedSlotIdx] = nextIds[idx];
      nextIds[idx] = temp;
      onUpdateTactics({ ...tactics, lineupIds: nextIds });
      setSelectedSlotIdx(null);
    }
  };

  const handleSelectPlayerRow = (player: Player) => {
    if (!isPlayerAvailable(player)) return;

    if (selectedSlotIdx !== null) {
      const nextIds = [...tactics.lineupIds];
      const existingIdx = nextIds.indexOf(player.id);
      if (existingIdx !== -1) {
        nextIds[existingIdx] = nextIds[selectedSlotIdx];
      }
      nextIds[selectedSlotIdx] = player.id;
      onUpdateTactics({ ...tactics, lineupIds: nextIds });
      setSelectedSlotIdx(null);
      setSelectedBenchPlayerId(null);
      return;
    }

    setSelectedBenchPlayerId((prev) => (prev === player.id ? null : player.id));
  };

  const handleFormationChange = (formation: FormationKey) => {
    // Re-pick best fit or preserve current lineup mapped cleanly
    const auto = autoPickLineup(clubPlayers, formation);
    onUpdateTactics({
      ...tactics,
      formation,
      lineupIds: auto.lineupIds,
    });
    setSelectedSlotIdx(null);
    setSelectedBenchPlayerId(null);
  };

  const handleAutoPick = () => {
    const auto = autoPickLineup(clubPlayers, tactics.formation);
    onUpdateTactics({
      ...tactics,
      ...auto,
      mentality: tactics.mentality,
      effort: tactics.effort,
      offsideTrap: tactics.offsideTrap,
      pressing: tactics.pressing,
    });
    setSelectedSlotIdx(null);
    setSelectedBenchPlayerId(null);
  };

  const starters = tactics.lineupIds
    .map((id) => (id ? state.players[id] : undefined))
    .filter((p): p is Player => Boolean(p));

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Aufstellung & Taktiktafel</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Klicken Sie auf eine Feldposition und anschließend auf einen Spieler (oder umgekehrt) zum Wechseln
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-[#131B24] p-1 rounded-lg border border-white/10">
            {(Object.keys(FORMATIONS) as FormationKey[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => handleFormationChange(fmt)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  tactics.formation === fmt
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleAutoPick}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#131B24] border border-white/12 hover:border-emerald-500/50 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            Beste Elf aufstellen
          </button>
        </div>
      </div>

      {/* Main Split: 2D Pitch + Squad List */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Pitch + Tactical Settings */}
        <div className="xl:col-span-7 space-y-5">
          {/* Team Rating Summary Strip */}
          <div className="grid grid-cols-5 gap-3 bg-[#131B24] border border-white/10 rounded-xl p-4 text-center">
            <div>
              <div className="text-xs text-slate-400">Gesamt</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                {ratings.totalStrength.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Angriff</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white">{ratings.attack.toFixed(1)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Mittelfeld</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white">{ratings.midfield.toFixed(1)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Abwehr</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white">{ratings.defense.toFixed(1)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Torwart</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white">
                {ratings.goalkeeper.toFixed(1)}
              </div>
            </div>
          </div>

          {/* Interactive 2D Pitch */}
          <div
            className="relative w-full aspect-[4/3] sm:aspect-[16/11] rounded-xl overflow-hidden border border-emerald-500/25 select-none"
            style={{
              background:
                'repeating-linear-gradient(0deg, #0D3B26 0px, #0D3B26 42px, #0F442C 42px, #0F442C 84px)',
            }}
          >
            {/* Pitch Markings SVG */}
            <svg viewBox="0 0 400 300" preserveAspectRatio="none" className="absolute inset-0 w-full h-full opacity-35">
              <rect x="14" y="10" width="372" height="280" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
              <line x1="14" y1="150" x2="386" y2="150" stroke="#FFFFFF" strokeWidth="1.5" />
              <circle cx="200" cy="150" r="36" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
              <circle cx="200" cy="150" r="2.5" fill="#FFFFFF" />
              {/* Top penalty area */}
              <rect x="115" y="10" width="170" height="46" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
              <rect x="155" y="10" width="90" height="18" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
              {/* Bottom penalty area */}
              <rect x="115" y="244" width="170" height="46" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
              <rect x="155" y="272" width="90" height="18" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
            </svg>

            {/* 11 Formation Slots */}
            {slots.map((slot, idx) => {
              const pid = tactics.lineupIds[idx];
              const player = pid ? state.players[pid] : undefined;
              const isSelected = selectedSlotIdx === idx;
              const available = player ? isPlayerAvailable(player) : false;
              const fit = player ? getPositionFit(player, slot.role) : 1;
              const eff = player ? getPlayerEffectiveStrength(player, slot.role) : 0;

              return (
                <button
                  key={`${slot.role}_${idx}`}
                  type="button"
                  onClick={() => handleSelectSlot(idx)}
                  style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group transition-transform ${
                    isSelected ? 'scale-110 z-20' : 'hover:scale-105 z-10'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-full flex flex-col items-center justify-center border-2 shadow-md transition-colors ${
                      !player || !available
                        ? 'bg-red-950/90 border-red-400 text-red-200'
                        : isSelected
                        ? 'bg-emerald-500 border-white text-slate-950'
                        : fit < 0.8
                        ? 'bg-amber-950/90 border-amber-400 text-amber-100'
                        : 'bg-[#0B1117]/95 border-emerald-400 text-white group-hover:border-white'
                    }`}
                  >
                    <span className="text-[11px] font-bold font-mono tabular-nums leading-none">
                      {player ? eff.toFixed(1) : '—'}
                    </span>
                    <span className="text-[9px] text-slate-300 leading-none mt-0.5">{slot.label}</span>
                  </div>
                  <div className="mt-1 px-2 py-0.5 rounded bg-[#0B1117]/90 border border-white/15 text-[11px] font-medium text-white whitespace-nowrap max-w-[104px] truncate">
                    {player ? getPlayerName(player) : 'Frei'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Tactical Instructions */}
          <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">Spielausrichtung</label>
                <div className="space-y-1.5">
                  {(Object.keys(MENTALITY_LABELS) as Mentality[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateTactics({ ...tactics, mentality: m })}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                        tactics.mentality === m
                          ? 'bg-emerald-500/15 border-emerald-500/60 text-white font-semibold'
                          : 'bg-[#0B1117]/60 border-white/8 text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <span>{MENTALITY_LABELS[m].label}</span>
                      <span className="text-[11px] text-slate-400 truncate ml-2">
                        {MENTALITY_LABELS[m].desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-2">Einsatzhärte</label>
                  <div className="space-y-1.5">
                    {(Object.keys(EFFORT_LABELS) as EffortLevel[]).map((eff) => (
                      <button
                        key={eff}
                        type="button"
                        onClick={() => onUpdateTactics({ ...tactics, effort: eff })}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                          tactics.effort === eff
                            ? 'bg-emerald-500/15 border-emerald-500/60 text-white font-semibold'
                            : 'bg-[#0B1117]/60 border-white/8 text-slate-300 hover:border-white/20'
                        }`}
                      >
                        <span>{EFFORT_LABELS[eff].label}</span>
                        <span className="text-[11px] text-slate-400 truncate ml-2">
                          {EFFORT_LABELS[eff].desc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onUpdateTactics({ ...tactics, offsideTrap: !tactics.offsideTrap })}
                    title="Senkt die gegnerische Chancenrate um 6,5%. Risiko: 5% Durchbruch pro Chance mit +15% Torchance."
                    className={`flex-1 py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                      tactics.offsideTrap
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-white'
                        : 'bg-[#0B1117]/60 border-white/8 text-slate-400'
                    }`}
                  >
                    Abseitsfalle: {tactics.offsideTrap ? 'An' : 'Aus'}
                  </button>

                  <div className="flex-1">
                    <label className="block text-[11px] text-slate-400 mb-1">Pressing</label>
                    <div className="flex bg-[#0B1117] border border-white/12 rounded-lg p-0.5">
                      {(['NIEDRIG', 'MITTEL', 'HOCH'] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => onUpdateTactics({ ...tactics, pressing: lvl })}
                          title={PRESSING_CONFIG.LABELS[lvl].desc}
                          className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors ${
                            tactics.pressing === lvl
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {PRESSING_CONFIG.LABELS[lvl].short}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Set-piece takers & Captain */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/10">
              {[
                { key: 'captainId' as const, label: 'Kapitän (+4 Moral)' },
                { key: 'penaltyTakerId' as const, label: 'Elfmeter (Knipser/Spezi)' },
                { key: 'freeKickTakerId' as const, label: 'Freistoß (+12%)' },
                { key: 'cornerTakerId' as const, label: 'Ecken (Flankengott)' },
              ].map((role) => (
                <div key={role.key}>
                  <label className="block text-[11px] text-slate-400 mb-1">{role.label}</label>
                  <select
                    value={tactics[role.key] ?? ''}
                    onChange={(e) => onUpdateTactics({ ...tactics, [role.key]: e.target.value || null })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B1117] border border-white/12 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">Automatisch</option>
                    {starters.map((p) => (
                      <option key={p.id} value={p.id}>
                        {getPlayerName(p)} ({p.position})
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Clickable Squad Pool */}
        <div className="xl:col-span-5 bg-[#131B24] border border-white/10 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div>
              <h2 className="text-base font-semibold text-white">Kader-Auswahl</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {selectedSlotIdx !== null
                  ? `Position ${slots[selectedSlotIdx].label} ersetzen: Spieler wählen`
                  : selectedBenchPlayerId
                  ? 'Jetzt Feldposition auf dem Rasen anklicken'
                  : 'Startelf oben · Bank & Reserve darunter'}
              </p>
            </div>
            {(selectedSlotIdx !== null || selectedBenchPlayerId) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSlotIdx(null);
                  setSelectedBenchPlayerId(null);
                }}
                className="text-xs text-slate-400 hover:text-white"
              >
                Auswahl aufheben
              </button>
            )}
          </div>

          <div className="mt-3 max-h-[670px] overflow-y-auto divide-y divide-white/6 pr-1">
            {clubPlayers.map((p) => {
              const isStarter = startersSet.has(p.id);
              const available = isPlayerAvailable(p);
              const isPicked = selectedBenchPlayerId === p.id;
              const targetSlotRole = selectedSlotIdx !== null ? slots[selectedSlotIdx].role : p.position;
              const effStr = getPlayerEffectiveStrength(p, targetSlotRole);

              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!available}
                  onClick={() => handleSelectPlayerRow(p)}
                  className={`w-full py-2.5 px-2.5 flex items-center justify-between gap-3 text-left transition-colors rounded ${
                    !available
                      ? 'opacity-45 cursor-not-allowed'
                      : isPicked
                      ? 'bg-emerald-500/20 text-white'
                      : isStarter
                      ? 'bg-white/[0.03] hover:bg-white/[0.06] text-white'
                      : 'hover:bg-white/[0.05] text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 text-xs font-mono font-semibold text-slate-400 shrink-0">
                      {p.position}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {getPlayerName(p)}
                        {!available && (
                          <span className="text-red-400 font-normal ml-1.5">
                            {p.injuredWeeks > 0 ? `Verletzt (${p.injuredWeeks}W)` : `Gesperrt (${p.suspendedMatches}Sp)`}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {isStarter ? 'Startelf' : 'Bank'} · Frische {p.freshness}% · Form {p.form}/10
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                    <div className="text-right">
                      <div className="text-xs font-bold text-emerald-400">{effStr.toFixed(1)}</div>
                      <div className="text-[10px] text-slate-500">Basis {p.strength}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
