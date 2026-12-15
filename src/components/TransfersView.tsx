import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatCompactEuro, getPlayerFullName } from '../data/database';
import { NegotiationState, startNegotiation, submitNegotiationOffer } from '../engine/transferEngine';
import { GameState, Player, Position } from '../types/game';

interface TransfersViewProps {
  state: GameState;
  onCompleteTransfer: (playerId: string, fee: number, salary: number, years: number) => void;
  onSellPlayer: (playerId: string, price: number) => void;
}

const POS_FILTERS: ('ALLE' | Position)[] = ['ALLE', 'TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];

export const TransfersView: React.FC<TransfersViewProps> = ({
  state,
  onCompleteTransfer,
  onSellPlayer,
}) => {
  const [tab, setTab] = useState<'MARKET' | 'SELL'>('MARKET');
  const [search, setSearch] = useState('');
  const [posFilter, setPosFilter] = useState<'ALLE' | Position>('ALLE');
  const [onlyFreeAgents, setOnlyFreeAgents] = useState(false);
  const [neg, setNeg] = useState<NegotiationState | null>(null);
  const [feeInput, setFeeInput] = useState(0);
  const [salaryInput, setSalaryInput] = useState(0);
  const [yearsInput, setYearsInput] = useState(3);

  const userClub = state.clubs[state.userClubId];

  const marketPlayers = useMemo(() => {
    return Object.values(state.players)
      .filter((p) => {
        if (p.clubId === userClub.id) return false;
        if (p.clubId && state.clubs[p.clubId]?.isAmateur) return false;
        if (!p.onTransferList && p.clubId !== null) return false;
        if (onlyFreeAgents && p.clubId !== null) return false;
        if (posFilter !== 'ALLE' && p.position !== posFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          if (!getPlayerFullName(p).toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.strength - a.strength || a.askingPrice - b.askingPrice);
  }, [state.players, state.clubs, userClub.id, onlyFreeAgents, posFilter, search]);

  const ownPlayers = useMemo(
    () =>
      Object.values(state.players)
        .filter((p) => p.clubId === userClub.id)
        .sort((a, b) => Number(b.onTransferList) - Number(a.onTransferList) || b.strength - a.strength),
    [state.players, userClub.id]
  );

  const handleOpenNegotiation = (p: Player) => {
    const initial = startNegotiation(p, Boolean(userClub.transferBan));
    setNeg(initial);
    setFeeInput(initial.clubFeeOffer);
    setSalaryInput(initial.salaryOffer);
    setYearsInput(initial.contractYears);
  };

  const handleSubmitOffer = () => {
    if (!neg) return;
    const next = submitNegotiationOffer(
      neg,
      feeInput,
      salaryInput,
      yearsInput,
      userClub.league,
      userClub.reputation
    );
    setNeg(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Transfermarkt & Verhandlungen</h1>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            Verfügbares Vereinsbudget:{' '}
            <span className="text-emerald-400 font-semibold font-mono">{formatCompactEuro(userClub.balance)}</span>
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#131B24] p-1 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => setTab('MARKET')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'MARKET' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Spieler verpflichten ({marketPlayers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('SELL')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'SELL' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Eigene Spieler verkaufen
          </button>
        </div>
      </div>

      {tab === 'MARKET' ? (
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
          {userClub.transferBan && (
            <div className="p-3.5 rounded-lg bg-red-500/15 border border-red-500/35 text-xs text-red-200">
              <strong className="font-semibold text-white">Transfersperre aktiv:</strong> Wegen einer Überschuldung von mehr als 2 Mio. € hat der Ligaverband Ihnen Spielerverpflichtungen untersagt. Spielerverkäufe sind weiterhin möglich.
            </div>
          )}
          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-3 pb-4 border-b border-white/10">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Spielername suchen..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {POS_FILTERS.map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPosFilter(pos)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    posFilter === pos ? 'bg-emerald-600 text-white' : 'bg-[#0B1117] text-slate-400 hover:text-white'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOnlyFreeAgents((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                onlyFreeAgents
                  ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                  : 'bg-[#0B1117] border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              Nur ablösefrei
            </button>
          </div>

          {marketPlayers.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Keine Spieler entsprechen Ihren aktuellen Filterkriterien.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="text-slate-400 border-b border-white/10">
                    <th className="py-2.5 pr-3 font-medium">Pos</th>
                    <th className="py-2.5 pr-3 font-medium">Name</th>
                    <th className="py-2.5 px-2 font-medium">Aktueller Verein</th>
                    <th className="py-2.5 px-2 text-right font-medium">Alter</th>
                    <th className="py-2.5 px-2 text-right font-medium">Stärke</th>
                    <th className="py-2.5 px-2 text-right font-medium">Talent</th>
                    <th className="py-2.5 px-2 text-right font-medium">Gehalt/W</th>
                    <th className="py-2.5 px-2 text-right font-medium">Ablöse / Marktwert</th>
                    <th className="py-2.5 pl-3 text-right font-medium">Verhandlung</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {marketPlayers.map((p) => {
                    const currentClub = p.clubId ? state.clubs[p.clubId] : null;
                    const fee = p.clubId ? p.askingPrice : 0;
                    return (
                      <tr key={p.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-2.5 pr-3 font-mono font-semibold text-slate-300">{p.position}</td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-white">{getPlayerFullName(p)}</div>
                          {p.specialAbility && <div className="text-[11px] text-emerald-400">{p.specialAbility}</div>}
                        </td>
                        <td className="py-2.5 px-2 text-slate-300">
                          {currentClub ? currentClub.name : 'Vertragslos (Ablösefrei)'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{p.age}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-emerald-400">
                          {p.strength}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{p.talent}/5</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                          {formatCompactEuro(p.salary)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-white font-medium">
                          {fee === 0 ? 'Ablösefrei' : formatCompactEuro(fee)}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            disabled={Boolean(userClub.transferBan)}
                            onClick={() => handleOpenNegotiation(p)}
                            className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold transition-colors whitespace-nowrap"
                          >
                            Verhandeln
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
      ) : (
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-5">
          <div className="pb-3 border-b border-white/10">
            <h2 className="text-base font-semibold text-white">Kader-Abgänge</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Spieler direkt zu einem marktüblichen Sofortangebot verkaufen (Mindestkadergröße: 15 Spieler)
            </p>
          </div>
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="text-slate-400 border-b border-white/10">
                  <th className="py-2.5 pr-3 font-medium">Pos</th>
                  <th className="py-2.5 pr-3 font-medium">Spieler</th>
                  <th className="py-2.5 px-2 text-right font-medium">Alter</th>
                  <th className="py-2.5 px-2 text-right font-medium">Stärke</th>
                  <th className="py-2.5 px-2 text-right font-medium">Marktwert</th>
                  <th className="py-2.5 px-2 text-right font-medium">Sofort-Ablöse</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Aktion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {ownPlayers.map((p) => {
                  const quickOffer = Math.round((p.marketValue * (p.onTransferList ? 0.92 : 0.85)) / 10000) * 10000;
                  const canSell = ownPlayers.length > 15;
                  return (
                    <tr key={p.id} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-300">{p.position}</td>
                      <td className="py-2.5 pr-3 font-semibold text-white">{getPlayerFullName(p)}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{p.age}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-400 font-bold">
                        {p.strength}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                        {formatCompactEuro(p.marketValue)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-white font-semibold">
                        {formatCompactEuro(quickOffer)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          disabled={!canSell}
                          onClick={() => onSellPlayer(p.id, quickOffer)}
                          className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-medium transition-colors"
                        >
                          Verkaufen
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Interactive Negotiation Modal */}
      {neg && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-emerald-400 font-medium">
                  Transferverhandlung · Runde {neg.round}/4
                </div>
                <h3 className="text-xl font-bold text-white mt-0.5">
                  {getPlayerFullName(neg.player)} ({neg.player.position}, Stärke {neg.player.strength})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Alter {neg.player.age} · Talent {neg.player.talent}/5 · Marktwert{' '}
                  {formatCompactEuro(neg.player.marketValue)}
                </p>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Stimmung</div>
                <div
                  className={`text-base font-bold font-mono tabular-nums ${
                    neg.mood < 35 ? 'text-red-400' : neg.mood < 65 ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {neg.mood}%
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[#0B1117] border border-white/10 text-xs text-slate-200 leading-relaxed">
              {neg.feedback}
            </div>

            {neg.status === 'ACTIVE' && (
              <div className="space-y-4">
                {neg.player.clubId && (
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-400">Gebotene Ablösesumme</span>
                      <span className="font-mono tabular-nums text-white font-semibold">
                        {formatCompactEuro(feeInput)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={Math.round((neg.player.askingPrice * 0.65) / 10000) * 10000}
                      max={Math.round((neg.player.askingPrice * 1.35) / 10000) * 10000}
                      step={10000}
                      value={feeInput}
                      onChange={(e) => setFeeInput(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                  </div>
                )}

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-400">Gebotenes Wochengehalt</span>
                    <span className="font-mono tabular-nums text-white font-semibold">
                      {salaryInput.toLocaleString('de-DE')} €
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.max(2000, Math.round(neg.player.salary * 0.75))}
                    max={Math.round(neg.player.salary * 1.7)}
                    step={500}
                    value={salaryInput}
                    onChange={(e) => setSalaryInput(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-400">Vertragslaufzeit</span>
                    <span className="font-mono text-white font-semibold">{yearsInput} Jahre</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={yearsInput}
                    onChange={(e) => setYearsInput(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>

                {feeInput > userClub.balance && (
                  <div className="text-xs text-red-400">
                    Hinweis: Die Ablöse übersteigt Ihren aktuellen Kontostand ({formatCompactEuro(userClub.balance)}).
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setNeg(null)}
                className="px-4 py-2 rounded-lg bg-[#0B1117] border border-white/10 text-xs font-medium text-slate-300 hover:text-white"
              >
                {neg.status === 'WALKED_AWAY' ? 'Schließen' : 'Abbrechen'}
              </button>

              {neg.status === 'ACTIVE' && (
                <button
                  type="button"
                  disabled={feeInput > userClub.balance}
                  onClick={handleSubmitOffer}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-semibold text-white"
                >
                  Angebot vorlegen
                </button>
              )}

              {neg.status === 'ACCEPTED' && (
                <button
                  type="button"
                  disabled={neg.clubFeeOffer > userClub.balance}
                  onClick={() => {
                    onCompleteTransfer(neg.player.id, neg.clubFeeOffer, neg.salaryOffer, neg.contractYears);
                    setNeg(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-semibold text-white"
                >
                  Transfer perfekt machen
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
