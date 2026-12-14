import React, { useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { getPlayerFullName } from '../data/database';
import { computeLeagueTable } from '../engine/seasonEngine';
import { GameState } from '../types/game';

interface SeasonEndModalProps {
  state: GameState;
  onStartNextSeason: (newClubId?: string) => void;
  onReturnToMenu: () => void;
}

export const SeasonEndModal: React.FC<SeasonEndModalProps> = ({
  state,
  onStartNextSeason,
  onReturnToMenu,
}) => {
  const tableL1 = useMemo(() => computeLeagueTable(state.clubs, state.fixturesL1, 1), [state.clubs, state.fixturesL1]);
  const tableL2 = useMemo(() => computeLeagueTable(state.clubs, state.fixturesL2, 2), [state.clubs, state.fixturesL2]);
  const userClub = state.clubs[state.userClubId];
  const userTable = userClub.league === 1 ? tableL1 : tableL2;
  const rank = userTable.findIndex((r) => r.clubId === userClub.id) + 1;
  const userRow = userTable[rank - 1];

  const jobOffers = useMemo(() => {
    if (!state.manager.fired) return [];
    return Object.values(state.clubs)
      .filter((c) => !c.isAmateur && c.id !== userClub.id && c.league === 2)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
  }, [state.manager.fired, state.clubs, userClub.id]);

  const [pickedClubId, setPickedClubId] = useState<string>(jobOffers[0]?.id ?? '');

  const topScorer = useMemo(() => {
    return Object.values(state.players)
      .filter((p) => p.clubId && state.clubs[p.clubId]?.league === userClub.league)
      .sort((a, b) => b.seasonGoals - a.seasonGoals)[0];
  }, [state.players, state.clubs, userClub.league]);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-2xl w-full p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <div className="text-xs font-medium text-emerald-400">
              {state.manager.fired ? 'Vorstandsentscheidung' : `Saisonabschluss · Saison ${state.season}`}
            </div>
            <h2 className="text-2xl font-bold text-white mt-1">
              {state.manager.fired
                ? 'Entlassung beim aktuellen Verein'
                : `${userClub.name} beendet die Saison auf Platz ${rank}`}
            </h2>
          </div>
          <Trophy className="w-8 h-8 text-emerald-400 shrink-0" />
        </div>

        {state.manager.fired ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">
              Aufgrund der anhaltenden sportlichen Talfahrt hat der Vorstand das Vertrauen entzogen. Doch Ihr Name
              hat in der 2. Liga noch Klang – folgende Vereine bieten Ihnen einen Neuanfang an:
            </p>
            <div className="space-y-2">
              {jobOffers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setPickedClubId(c.id)}
                  className={`w-full p-3.5 rounded-lg border text-left flex items-center justify-between text-sm ${
                    pickedClubId === c.id
                      ? 'bg-emerald-500/15 border-emerald-500 text-white font-semibold'
                      : 'bg-[#0B1117] border-white/10 text-slate-300'
                  }`}
                >
                  <span>{c.name} (2. Liga)</span>
                  <span className="text-xs text-slate-400">Ziel: {c.seasonGoal}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-[#0B1117] border border-white/10 space-y-2">
              <div className="text-slate-400">Ihre Saisonbilanz</div>
              <div className="text-base font-bold text-white tabular-nums">
                {rank}. Platz · {userRow?.points ?? 0} Punkte · {userRow?.goalsFor ?? 0}:{userRow?.goalsAgainst ?? 0} Tore
              </div>
              <div className="text-slate-400">
                Saisonziel ({userClub.seasonGoal}):{' '}
                <span className={rank <= userClub.targetMinRank ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                  {rank <= userClub.targetMinRank ? 'Erfüllt' : 'Verpasst'}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B1117] border border-white/10 space-y-1.5">
              <div className="text-slate-400">Saison-Titelträger</div>
              <div className="text-white">
                Deutscher Meister: <span className="font-semibold text-emerald-400">{tableL1[0]?.clubName}</span>
              </div>
              <div className="text-white">
                Pokalsieger:{' '}
                <span className="font-semibold text-emerald-400">
                  {state.pokalWinnerId ? state.clubs[state.pokalWinnerId]?.name : '—'}
                </span>
              </div>
              <div className="text-slate-300">
                Torjäger: {topScorer ? `${getPlayerFullName(topScorer)} (${topScorer.seasonGoals})` : '—'}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B1117] border border-white/10 space-y-1">
              <div className="text-slate-400">Aufsteiger in die 1. Liga</div>
              <div className="text-white font-medium">1. {tableL2[0]?.clubName}</div>
              <div className="text-white font-medium">2. {tableL2[1]?.clubName}</div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B1117] border border-white/10 space-y-1">
              <div className="text-slate-400">Absteiger in die 2. Liga</div>
              <div className="text-white font-medium">17. {tableL1[16]?.clubName}</div>
              <div className="text-white font-medium">18. {tableL1[17]?.clubName}</div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onReturnToMenu}
            className="px-4 py-2 rounded-lg bg-[#0B1117] border border-white/10 text-xs font-medium text-slate-300 hover:text-white"
          >
            Zum Hauptmenü
          </button>

          <button
            type="button"
            onClick={() => onStartNextSeason(state.manager.fired ? pickedClubId : undefined)}
            className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white transition-colors"
          >
            {state.manager.fired ? 'Neues Angebot annehmen' : `Saison ${state.season + 1} starten`}
          </button>
        </div>
      </div>
    </div>
  );
};
