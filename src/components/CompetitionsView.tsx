import React, { useMemo, useState } from 'react';
import { getPlayerFullName } from '../data/database';
import { computeLeagueTable, getPokalRoundLabel } from '../engine/seasonEngine';
import { GameState } from '../types/game';
import { ClubCrest } from './ClubCrest';

interface CompetitionsViewProps {
  state: GameState;
}

export const CompetitionsView: React.FC<CompetitionsViewProps> = ({ state }) => {
  const userClub = state.clubs[state.userClubId];
  const [view, setView] = useState<'L1' | 'L2' | 'POKAL' | 'SCORERS'>(userClub.league === 2 ? 'L2' : 'L1');
  const [pokalRoundView, setPokalRoundView] = useState<number>(state.pokalRound);

  const tableL1 = useMemo(
    () => computeLeagueTable(state.clubs, state.fixturesL1, 1),
    [state.clubs, state.fixturesL1]
  );
  const tableL2 = useMemo(
    () => computeLeagueTable(state.clubs, state.fixturesL2, 2),
    [state.clubs, state.fixturesL2]
  );

  const topScorers = useMemo(() => {
    const targetLeague = view === 'L2' ? 2 : userClub.league === 2 ? 2 : 1;
    return Object.values(state.players)
      .filter((p) => p.clubId && state.clubs[p.clubId]?.league === targetLeague && p.seasonGoals > 0)
      .sort((a, b) => b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists)
      .slice(0, 20);
  }, [state.players, state.clubs, userClub.league, view]);

  const pokalMatchesForRound = useMemo(
    () => state.pokalFixtures.filter((f) => f.round === pokalRoundView),
    [state.pokalFixtures, pokalRoundView]
  );

  const activeTable = view === 'L2' ? tableL2 : tableL1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Tabellen, Torjäger & Vereinspokal</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Saison {state.season} · Aktuelle Pokalrunde: {getPokalRoundLabel(state.pokalRound)}
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#131B24] p-1 rounded-lg border border-white/10">
          {[
            { id: 'L1' as const, label: '1. Liga' },
            { id: 'L2' as const, label: '2. Liga' },
            { id: 'POKAL' as const, label: 'Vereinspokal' },
            { id: 'SCORERS' as const, label: 'Torjäger' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                view === tab.id ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {(view === 'L1' || view === 'L2') && (
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <h2 className="text-base font-semibold text-white">
              {view === 'L1' ? 'Tabelle 1. Liga' : 'Tabelle 2. Liga'}
            </h2>
            <div className="text-xs text-slate-400">
              {view === 'L1'
                ? '1. Meister · 1.–4. Europapokal · 16. Relegation · 17.–18. Abstieg'
                : '1.–2. Aufstieg · 3. Relegation'}
            </div>
          </div>

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-slate-400 border-b border-white/10">
                  <th className="py-2.5 pr-3 font-medium">Pl.</th>
                  <th className="py-2.5 pr-3 font-medium">Verein</th>
                  <th className="py-2.5 px-2 text-right font-medium">Sp</th>
                  <th className="py-2.5 px-2 text-right font-medium">S</th>
                  <th className="py-2.5 px-2 text-right font-medium">U</th>
                  <th className="py-2.5 px-2 text-right font-medium">N</th>
                  <th className="py-2.5 px-2 text-right font-medium">Tore</th>
                  <th className="py-2.5 px-2 text-right font-medium">Diff</th>
                  <th className="py-2.5 px-2 text-right font-medium">Pkt</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Form</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {activeTable.map((row, idx) => {
                  const pos = idx + 1;
                  const club = state.clubs[row.clubId];
                  const isUser = row.clubId === userClub.id;
                  const zoneDivider =
                    (view === 'L1' && (pos === 4 || pos === 15 || pos === 16)) ||
                    (view === 'L2' && (pos === 2 || pos === 3));

                  return (
                    <tr
                      key={row.clubId}
                      className={`${isUser ? 'bg-emerald-500/12 text-white font-semibold' : 'text-slate-200'} ${
                        zoneDivider ? 'border-b border-white/25' : ''
                      }`}
                    >
                      <td
                        className={`py-2.5 pr-3 font-mono tabular-nums ${
                          pos === 1
                            ? 'text-emerald-400 font-bold'
                            : (view === 'L1' && pos >= 17)
                            ? 'text-red-400'
                            : (view === 'L1' && pos === 16) || (view === 'L2' && pos === 3)
                            ? 'text-amber-400'
                            : view === 'L2' && pos <= 2
                            ? 'text-emerald-400 font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {pos}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          {club && <ClubCrest crest={club.crest} shortName={club.shortName} size={22} />}
                          <span>{row.clubName}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.played}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{row.won}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{row.drawn}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{row.lost}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {row.goalsFor}:{row.goalsAgainst}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-white">
                        {row.points}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-[11px] tracking-wider">
                        {row.form.length > 0 ? row.form.join(' ') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === 'POKAL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-[#131B24] border border-white/10 rounded-xl overflow-hidden">
            <div className="aspect-square w-full overflow-hidden border-b border-white/10">
              <img
                src="/src/assets/images/pokal_trophy_studio_1797250979682.jpg"
                alt="Deutscher Vereinspokal"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-5 space-y-2">
              <div className="text-xs font-medium text-emerald-400">K.o.-Wettbewerb · 64 Teilnehmer</div>
              <h2 className="text-lg font-bold text-white">Nationaler Vereinspokal</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Alle 36 Proficlubs sowie 28 Amateur-Pokalsieger kämpfen im K.o.-Modus um den Einzug ins Finale.
                Jede überstandene Runde bringt lukrative TV-Prämien.
              </p>
              {state.pokalWinnerId && (
                <div className="pt-2 text-sm font-semibold text-emerald-400">
                  Amtierender Pokalsieger: {state.clubs[state.pokalWinnerId]?.name}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-white/10">
              {[1, 2, 3, 4, 5, 6].map((r) => {
                const exists = state.pokalFixtures.some((f) => f.round === r);
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={!exists}
                    onClick={() => setPokalRoundView(r)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors disabled:opacity-35 ${
                      pokalRoundView === r
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#0B1117] text-slate-300 hover:text-white'
                    }`}
                  >
                    {getPokalRoundLabel(r)}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              {pokalMatchesForRound.map((m) => {
                const h = state.clubs[m.homeClubId];
                const a = state.clubs[m.awayClubId];
                const isUser = m.homeClubId === userClub.id || m.awayClubId === userClub.id;
                return (
                  <div
                    key={m.id}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      isUser ? 'bg-emerald-500/12 border-emerald-500/50 text-white' : 'bg-[#0B1117]/70 border-white/8 text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="truncate font-medium">{h?.name}</div>
                      <div className="truncate font-medium">{a?.name}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums font-bold shrink-0">
                      {m.played ? (
                        <div>
                          <div>
                            {m.homeGoals}:{m.awayGoals}
                          </div>
                          {m.decidedByPenalties && m.penaltyScore && (
                            <div className="text-[10px] text-amber-400 font-normal">n.E. {m.penaltyScore}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-500 font-normal">offen</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {view === 'SCORERS' && (
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-5">
          <h2 className="text-base font-semibold text-white pb-3 border-b border-white/10">
            Torjägerkanone ({userClub.league}. Liga)
          </h2>
          {topScorers.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              In der laufenden Saison wurden noch keine Ligatore erzielt.
            </div>
          ) : (
            <table className="w-full text-xs text-left mt-2">
              <thead>
                <tr className="text-slate-400 border-b border-white/10">
                  <th className="py-2 pr-3 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Spieler</th>
                  <th className="py-2 px-2 font-medium">Verein</th>
                  <th className="py-2 px-2 text-right font-medium">Spiele</th>
                  <th className="py-2 px-2 text-right font-medium">Vorlagen</th>
                  <th className="py-2 pl-2 text-right font-medium">Tore</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {topScorers.map((p, idx) => (
                  <tr
                    key={p.id}
                    className={p.clubId === userClub.id ? 'bg-emerald-500/10 text-white font-semibold' : 'text-slate-200'}
                  >
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 pr-3">{getPlayerFullName(p)}</td>
                    <td className="py-2.5 px-2 text-slate-300">{p.clubId ? state.clubs[p.clubId]?.name : '—'}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{p.seasonMatches}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{p.seasonAssists}</td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-bold text-emerald-400">
                      {p.seasonGoals}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
