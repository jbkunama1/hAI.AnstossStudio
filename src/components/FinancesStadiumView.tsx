import React, { useState } from 'react';
import { ChevronDown, ChevronRight, CheckCircle2 } from 'lucide-react';
import { formatCompactEuro, formatEuro } from '../data/database';
import { GameState, SponsorDeal } from '../types/game';

interface FinancesStadiumViewProps {
  state: GameState;
  onUpdateTicketPrices: (standing: number, seated: number, vip: number) => void;
  onStartStadiumUpgrade: (id: string, label: string, cost: number, weeks: number) => void;
  onRepairTurf: () => void;
  onLoanAction: (amount: number) => void;
  onSelectSponsor: (sponsor: SponsorDeal) => void;
}

const UPGRADE_OPTIONS = [
  { id: 'standing', label: '+3.500 Stehplätze', cost: 1650000, weeks: 5 },
  { id: 'seated', label: '+4.000 Sitzplätze', cost: 2900000, weeks: 7 },
  { id: 'vip', label: '+600 VIP-Logen', cost: 2400000, weeks: 6 },
  { id: 'floodlight', label: 'Flutlicht-Ausbau', cost: 850000, weeks: 3 },
  { id: 'heating', label: 'Rasenheizung installieren', cost: 1100000, weeks: 4 },
  { id: 'youth', label: 'Jugendinternat erweitern', cost: 1800000, weeks: 6 },
];

export const FinancesStadiumView: React.FC<FinancesStadiumViewProps> = ({
  state,
  onUpdateTicketPrices,
  onStartStadiumUpgrade,
  onRepairTurf,
  onLoanAction,
  onSelectSponsor,
}) => {
  const [subTab, setSubTab] = useState<'FINANCES' | 'STADIUM'>('FINANCES');
  const [expandedWeekKey, setExpandedWeekKey] = useState<string | null>(null);
  const club = state.clubs[state.userClubId];
  const s = club.stadium;
  const totalCap = s.standingCapacity + s.seatedCapacity + s.vipCapacity;

  const estAvgFill = Math.round(totalCap * 0.78);
  const estGateRevenue = Math.round(
    estAvgFill *
      ((s.standingCapacity / totalCap) * s.ticketPriceStanding +
        (s.seatedCapacity / totalCap) * s.ticketPriceSeated +
        (s.vipCapacity / totalCap) * s.ticketPriceVip)
  );

  // Totals for current season
  const currentSeasonEntries = state.financeHistory.filter((f) => f.season === state.season);
  const seasonTotals = currentSeasonEntries.reduce(
    (acc, f) => {
      const tickets = f.ticketIncome || 0;
      const sponsor = f.sponsorIncome || 0;
      const tv = f.tvIncome || 0;
      const prize = f.prizeIncome || 0;
      const transferIn = f.transferNet > 0 ? f.transferNet : 0;
      const transferOut = f.transferNet < 0 ? Math.abs(f.transferNet) : 0;

      const wages = f.wagesExpense || 0;
      const stadium = (f.stadiumUpkeep || 0) + (f.stadiumUpgradeExpense || 0);
      const interest = f.interestExpense || 0;
      const youth = f.youthExpense || 0;
      const camp = f.campExpense || 0;
      const credit = f.creditNet || 0;
      const event = f.eventNet || 0;

      const income = tickets + sponsor + tv + prize + transferIn + (event > 0 ? event : 0);
      const expense = wages + stadium + interest + youth + camp + transferOut + (event < 0 ? Math.abs(event) : 0);

      return {
        income: acc.income + income,
        expense: acc.expense + expense,
        net: acc.net + f.netResult,
        wages: acc.wages + wages,
        transfers: acc.transfers + f.transferNet,
        credit: acc.credit + credit,
      };
    },
    { income: 0, expense: 0, net: 0, wages: 0, transfers: 0, credit: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Finanzen, Sponsoring & Stadion</h1>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            Kontostand:{' '}
            <span className={`font-semibold font-mono ${club.balance < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
              {formatEuro(club.balance)}
            </span>{' '}
            · Verbindlichkeiten: <span className="text-amber-400 font-mono">{formatEuro(club.loanDebt)}</span>
          </p>
        </div>

        <div className="flex items-center gap-1 bg-[#131B24] p-1 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => setSubTab('FINANCES')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'FINANCES' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Kasse, GuV & Sponsoren
          </button>
          <button
            type="button"
            onClick={() => setSubTab('STADIUM')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'STADIUM' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Stadion & Eintrittspreise
          </button>
        </div>
      </div>

      {subTab === 'FINANCES' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Weekly Finance Ledger & GuV */}
          <div className="lg:col-span-7 space-y-4">
            {/* Quick GuV KPI bar */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-3.5">
                <div className="text-[11px] text-slate-400">Saison-Einnahmen</div>
                <div className="text-base font-bold font-mono text-emerald-400 mt-1">
                  +{formatCompactEuro(seasonTotals.income)}
                </div>
              </div>
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-3.5">
                <div className="text-[11px] text-slate-400">Saison-Ausgaben</div>
                <div className="text-base font-bold font-mono text-red-400 mt-1">
                  -{formatCompactEuro(seasonTotals.expense)}
                </div>
              </div>
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-3.5">
                <div className="text-[11px] text-slate-400">Saison-Saldo (GuV)</div>
                <div
                  className={`text-base font-bold font-mono mt-1 ${
                    seasonTotals.net >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {seasonTotals.net >= 0 ? '+' : ''}
                  {formatCompactEuro(seasonTotals.net)}
                </div>
              </div>
            </div>

            <div className="bg-[#131B24] border border-white/10 rounded-xl p-5">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h2 className="text-base font-semibold text-white">Wöchentliche Gewinn- & Verlustrechnung</h2>
                <span className="text-[11px] text-slate-400">Klick auf Zeile öffnet Einzelposten</span>
              </div>

              {state.financeHistory.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Nach der ersten Woche erscheinen hier alle gebuchten Einnahmen und Ausgaben.
                </div>
              ) : (
                <div className="overflow-x-auto mt-2">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="text-slate-400 border-b border-white/8">
                        <th className="py-2 pr-2 font-medium">Woche</th>
                        <th className="py-2 text-right font-medium">Betrieb</th>
                        <th className="py-2 text-right font-medium">Gehälter</th>
                        <th className="py-2 text-right font-medium">Transfer</th>
                        <th className="py-2 text-right font-medium">Infrastr.</th>
                        <th className="py-2 text-right font-medium">Finanz</th>
                        <th className="py-2 text-right font-medium">Saldo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {state.financeHistory.slice(0, 16).map((f, i) => {
                        const rowKey = `${f.season}_${f.week}_${i}`;
                        const isExpanded = expandedWeekKey === rowKey;
                        const operatingIn = (f.ticketIncome || 0) + (f.sponsorIncome || 0) + (f.tvIncome || 0) + (f.prizeIncome || 0);
                        const infrastructureOut = (f.stadiumUpkeep || 0) + (f.stadiumUpgradeExpense || 0);
                        const financeNet = (f.creditNet || 0) - (f.interestExpense || 0);

                        return (
                          <React.Fragment key={rowKey}>
                            <tr
                              onClick={() => setExpandedWeekKey(isExpanded ? null : rowKey)}
                              className="cursor-pointer hover:bg-white/[0.04] transition-colors"
                            >
                              <td className="py-2.5 pr-2 font-mono tabular-nums text-slate-300 flex items-center gap-1">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                )}
                                <span>
                                  S{f.season}·W{f.week}
                                </span>
                              </td>
                              <td className="py-2.5 text-right font-mono tabular-nums text-emerald-400">
                                +{formatCompactEuro(operatingIn)}
                              </td>
                              <td className="py-2.5 text-right font-mono tabular-nums text-red-400">
                                -{formatCompactEuro(f.wagesExpense)}
                              </td>
                              <td
                                className={`py-2.5 text-right font-mono tabular-nums ${
                                  f.transferNet > 0
                                    ? 'text-emerald-400'
                                    : f.transferNet < 0
                                    ? 'text-red-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {f.transferNet > 0 ? '+' : ''}
                                {f.transferNet !== 0 ? formatCompactEuro(f.transferNet) : '0 €'}
                              </td>
                              <td className="py-2.5 text-right font-mono tabular-nums text-red-400">
                                -{formatCompactEuro(infrastructureOut)}
                              </td>
                              <td
                                className={`py-2.5 text-right font-mono tabular-nums ${
                                  financeNet > 0
                                    ? 'text-emerald-400'
                                    : financeNet < 0
                                    ? 'text-amber-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {financeNet > 0 ? '+' : ''}
                                {financeNet !== 0 ? formatCompactEuro(financeNet) : '0 €'}
                              </td>
                              <td
                                className={`py-2.5 text-right font-mono tabular-nums font-semibold ${
                                  f.netResult >= 0 ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                {f.netResult >= 0 ? '+' : ''}
                                {formatCompactEuro(f.netResult)}
                              </td>
                            </tr>
                            {isExpanded && f.items && f.items.length > 0 && (
                              <tr className="bg-[#0B1117]/80">
                                <td colSpan={7} className="p-3">
                                  <div className="text-[11px] font-semibold text-slate-400 mb-2">
                                    Gebuchte Einzelbelege für Saison {f.season}, Woche {f.week}:
                                  </div>
                                  <div className="space-y-1">
                                    {f.items.map((it) => (
                                      <div
                                        key={it.id}
                                        className="flex items-center justify-between text-xs py-1 px-2 rounded bg-white/[0.03]"
                                      >
                                        <div className="flex items-center gap-2">
                                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300 font-mono">
                                            {it.category}
                                          </span>
                                          <span className="text-slate-200">{it.label}</span>
                                        </div>
                                        <span
                                          className={`font-mono font-semibold tabular-nums ${
                                            it.amount >= 0 ? 'text-emerald-400' : 'text-red-400'
                                          }`}
                                        >
                                          {it.amount >= 0 ? '+' : ''}
                                          {formatCompactEuro(it.amount)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right: Bank Credit & Sponsors */}
          <div className="lg:col-span-5 space-y-5">
            {/* Bank Loan Panel */}
            <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">Hausbank & Kreditrahmen</h2>
                <span className="text-xs font-mono text-amber-400">8% p.a.</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Maximaler Kreditrahmen: 10,0 Mio. € (8% Jahreszins, verteilt auf 42 Wochen). Rechtzeitige Tilgung
                schützt vor Vertrauensverlust des Vorstands.
              </p>
              <div className="p-3 rounded-lg bg-[#0B1117] border border-white/8 text-xs flex justify-between items-center">
                <span className="text-slate-400">Aktuelle Schulden:</span>
                <span className="font-mono font-bold text-amber-400 text-sm">{formatEuro(club.loanDebt)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={club.loanDebt >= 10000000}
                  onClick={() => onLoanAction(1000000)}
                  className="py-2 px-3 rounded-lg bg-[#0B1117] border border-white/12 hover:border-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
                >
                  +1,0 Mio. € Kredit
                </button>
                <button
                  type="button"
                  disabled={club.loanDebt <= 0 || club.balance < 1000000}
                  onClick={() => onLoanAction(-Math.min(1000000, club.loanDebt))}
                  className="py-2 px-3 rounded-lg bg-[#0B1117] border border-white/12 hover:border-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
                >
                  1,0 Mio. € tilgen
                </button>
              </div>
            </div>

            {/* Main Sponsor Panel */}
            <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">Aktueller Hauptsponsor</h2>
                  <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                    Aktiv
                  </span>
                </div>
                <div className="text-sm font-semibold text-emerald-400 mt-1">{club.sponsor.name}</div>
                <div className="text-xs text-slate-400">„{club.sponsor.tagline}“ ({club.sponsor.industry})</div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-xs pt-2 border-t border-white/8 tabular-nums">
                <div>
                  <div className="text-slate-400 text-[11px]">Pro Woche</div>
                  <div className="font-mono font-semibold text-white mt-0.5">
                    {formatCompactEuro(club.sponsor.weeklyIncome)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Siegprämie</div>
                  <div className="font-mono font-semibold text-white mt-0.5">
                    {formatCompactEuro(club.sponsor.winBonus)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Titelprämie</div>
                  <div className="font-mono font-semibold text-white mt-0.5">
                    {formatCompactEuro(club.sponsor.titleBonus)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Laufzeit</div>
                  <div className="font-mono font-semibold text-white mt-0.5">
                    {club.sponsor.weeksRemaining} Wo.
                  </div>
                </div>
              </div>

              {/* Sponsor Offers List (Always available to compare & sign) */}
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Verfügbare Sponsorenangebote</span>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {state.sponsorOffers.length} Angebot(e)
                  </span>
                </div>

                {state.sponsorOffers.length === 0 ? (
                  <div className="p-3 rounded-lg bg-[#0B1117] text-slate-400 text-xs">
                    Aktuell liegen keine alternativen Angebote vor. Neue Angebote treffen regelmäßig zu Saisonbeginn, zur Winterpause und nach Meilensteinen ein.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {state.sponsorOffers.map((sp) => {
                      const diffWeekly = sp.weeklyIncome - club.sponsor.weeklyIncome;
                      const diffWin = sp.winBonus - club.sponsor.winBonus;

                      return (
                        <div
                          key={sp.id}
                          className="p-3.5 rounded-lg bg-[#0B1117] border border-white/10 hover:border-white/25 transition-all space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-semibold text-white text-xs">{sp.name}</div>
                              <div className="text-[11px] text-slate-400">
                                {sp.industry} · „{sp.tagline}“
                              </div>
                            </div>
                            <span className="text-[11px] font-mono text-slate-400 bg-white/5 px-2 py-0.5 rounded">
                              42 Wochen
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 border-t border-white/8 tabular-nums">
                            <div>
                              <div className="text-slate-400">Woche</div>
                              <div className="font-mono font-semibold text-emerald-400">
                                {formatCompactEuro(sp.weeklyIncome)}
                              </div>
                              <div
                                className={`text-[10px] ${
                                  diffWeekly >= 0 ? 'text-emerald-500' : 'text-slate-400'
                                }`}
                              >
                                {diffWeekly > 0 ? `+${formatCompactEuro(diffWeekly)}` : diffWeekly === 0 ? '±0' : formatCompactEuro(diffWeekly)}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">Siegprämie</div>
                              <div className="font-mono font-semibold text-emerald-400">
                                {formatCompactEuro(sp.winBonus)}
                              </div>
                              <div
                                className={`text-[10px] ${
                                  diffWin >= 0 ? 'text-emerald-500' : 'text-slate-400'
                                }`}
                              >
                                {diffWin > 0 ? `+${formatCompactEuro(diffWin)}` : diffWin === 0 ? '±0' : formatCompactEuro(diffWin)}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400">Titelbonus</div>
                              <div className="font-mono font-semibold text-emerald-400">
                                {formatCompactEuro(sp.titleBonus)}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onSelectSponsor(sp)}
                            className="w-full py-1.5 px-3 rounded-md bg-emerald-600/90 hover:bg-emerald-600 text-xs font-semibold text-white transition-colors"
                          >
                            Angebot annehmen & Vertrag unterzeichnen
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Ticket Pricing & Stadium Stats */}
          <div className="lg:col-span-5 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-white">{s.name}</h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                Gesamtkapazität: {totalCap.toLocaleString('de-DE')} Plätze · Rasenzustand {s.turfCondition}%
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs pt-2 border-t border-white/8 tabular-nums">
              <div>
                <div className="text-slate-400">Stehplätze</div>
                <div className="font-mono font-semibold text-white mt-0.5">
                  {s.standingCapacity.toLocaleString('de-DE')}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Sitzplätze</div>
                <div className="font-mono font-semibold text-white mt-0.5">
                  {s.seatedCapacity.toLocaleString('de-DE')}
                </div>
              </div>
              <div>
                <div className="text-slate-400">VIP-Logen</div>
                <div className="font-mono font-semibold text-white mt-0.5">
                  {s.vipCapacity.toLocaleString('de-DE')}
                </div>
              </div>
            </div>

            <div className="space-y-4 pt-3 border-t border-white/10">
              <div className="text-xs font-semibold text-white">Eintrittspreise festlegen</div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Stehplatz</span>
                  <span className="font-mono tabular-nums text-white font-semibold">{s.ticketPriceStanding} €</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={35}
                  value={s.ticketPriceStanding}
                  onChange={(e) =>
                    onUpdateTicketPrices(Number(e.target.value), s.ticketPriceSeated, s.ticketPriceVip)
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Sitzplatz</span>
                  <span className="font-mono tabular-nums text-white font-semibold">{s.ticketPriceSeated} €</span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={85}
                  value={s.ticketPriceSeated}
                  onChange={(e) =>
                    onUpdateTicketPrices(s.ticketPriceStanding, Number(e.target.value), s.ticketPriceVip)
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">VIP-Loge</span>
                  <span className="font-mono tabular-nums text-white font-semibold">{s.ticketPriceVip} €</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={320}
                  step={5}
                  value={s.ticketPriceVip}
                  onChange={(e) =>
                    onUpdateTicketPrices(s.ticketPriceStanding, s.ticketPriceSeated, Number(e.target.value))
                  }
                  className="w-full accent-emerald-500"
                />
              </div>

              <div className="p-3 rounded-lg bg-[#0B1117] border border-white/8 text-xs text-slate-300 tabular-nums">
                Geschätzte Einnahme bei 78% Auslastung:{' '}
                <span className="text-emerald-400 font-semibold font-mono">{formatCompactEuro(estGateRevenue)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-white/10">
              <div className="text-xs text-slate-400">
                Rasenpflege (50.000 €) · Zustand {s.turfCondition}%
              </div>
              <button
                type="button"
                disabled={s.turfCondition >= 95 || club.balance < 50000}
                onClick={onRepairTurf}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-white"
              >
                Rasen erneuern
              </button>
            </div>
          </div>

          {/* Stadium Upgrades */}
          <div className="lg:col-span-7 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <h2 className="text-base font-semibold text-white">Stadion- & Infrastrukturausbau</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Flutlicht Stufe {s.floodlightLevel}/3 · Rasenheizung: {s.pitchHeating ? 'Vorhanden' : 'Fehlt'} ·
                  Jugendinternat Stufe {s.youthAcademyLevel}/3
                </p>
              </div>
            </div>

            {s.activeUpgrade && (
              <div className="p-4 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-200">
                Laufendes Bauprojekt: <span className="font-semibold text-white">{s.activeUpgrade.label}</span> — noch{' '}
                <span className="font-mono font-bold">{s.activeUpgrade.weeksRemaining}</span> Woche(n) Bauzeit.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {UPGRADE_OPTIONS.map((opt) => {
                const alreadyMax =
                  (opt.id === 'heating' && s.pitchHeating) ||
                  (opt.id === 'floodlight' && s.floodlightLevel >= 3) ||
                  (opt.id === 'youth' && s.youthAcademyLevel >= 3);
                const disabled = Boolean(s.activeUpgrade) || alreadyMax || club.balance < opt.cost;

                return (
                  <div
                    key={opt.id}
                    className="p-4 rounded-lg bg-[#0B1117]/75 border border-white/10 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{opt.label}</div>
                      <div className="text-xs text-slate-400 mt-1 tabular-nums">
                        Kosten: {formatCompactEuro(opt.cost)} · Bauzeit: {opt.weeks} Wochen
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onStartStadiumUpgrade(opt.id, opt.label, opt.cost, opt.weeks)}
                      className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors"
                    >
                      {alreadyMax ? 'Bereits Maximalstufe' : s.activeUpgrade ? 'Baustelle belegt' : 'Baufreigabe erteilen'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
