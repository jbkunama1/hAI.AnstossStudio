import React, { useState } from 'react';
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Finanzen, Sponsoring & Stadion</h1>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            Kontostand: <span className="text-white font-semibold font-mono">{formatEuro(club.balance)}</span> ·
            Schulden: <span className="text-amber-400 font-mono">{formatEuro(club.loanDebt)}</span>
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
            Kasse, Kredit & Sponsoren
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
          {/* Left: Weekly Finance Ledger */}
          <div className="lg:col-span-7 bg-[#131B24] border border-white/10 rounded-xl p-5">
            <h2 className="text-base font-semibold text-white pb-3 border-b border-white/10">
              Wöchentliche Gewinn- & Verlustrechnung
            </h2>
            {state.financeHistory.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nach der ersten abgeschlossenen Woche erscheinen hier alle Einnahmen und Ausgaben.
              </div>
            ) : (
              <div className="overflow-x-auto mt-2">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="text-slate-400 border-b border-white/8">
                      <th className="py-2 font-medium">Woche</th>
                      <th className="py-2 text-right font-medium">Tickets</th>
                      <th className="py-2 text-right font-medium">Sponsor</th>
                      <th className="py-2 text-right font-medium">Prämien</th>
                      <th className="py-2 text-right font-medium">Gehälter</th>
                      <th className="py-2 text-right font-medium">Stadion/Zins</th>
                      <th className="py-2 text-right font-medium">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {state.financeHistory.slice(0, 14).map((f, i) => (
                      <tr key={`${f.season}_${f.week}_${i}`}>
                        <td className="py-2 font-mono tabular-nums text-slate-300">
                          S{f.season}·W{f.week}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-emerald-400">
                          {formatCompactEuro(f.ticketIncome)}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-emerald-400">
                          {formatCompactEuro(f.sponsorIncome)}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-emerald-300">
                          {formatCompactEuro(f.prizeIncome)}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-red-400">
                          -{formatCompactEuro(f.wagesExpense)}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-red-400">
                          -{formatCompactEuro(f.stadiumUpkeep + f.interestExpense)}
                        </td>
                        <td
                          className={`py-2 text-right font-mono tabular-nums font-semibold ${
                            f.netResult >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {f.netResult >= 0 ? '+' : ''}
                          {formatCompactEuro(f.netResult)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Bank Credit & Sponsors */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">Hausbank & Kreditrahmen</h2>
              <p className="text-xs text-slate-400">
                Maximaler Kreditrahmen: 10,0 Mio. € (8% Jahreszins). Rechtzeitig tilgen schützt Ihr Vorstandsvertrauen.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={club.loanDebt >= 10000000}
                  onClick={() => onLoanAction(1000000)}
                  className="py-2 px-3 rounded-lg bg-[#0B1117] border border-white/12 hover:border-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
                >
                  +1,0 Mio. € Kredit aufnehmen
                </button>
                <button
                  type="button"
                  disabled={club.loanDebt <= 0 || club.balance < 1000000}
                  onClick={() => onLoanAction(-Math.min(1000000, club.loanDebt))}
                  className="py-2 px-3 rounded-lg bg-[#0B1117] border border-white/12 hover:border-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
                >
                  1,0 Mio. € Kredit tilgen
                </button>
              </div>
            </div>

            <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Aktueller Hauptsponsor</h2>
                <div className="text-sm font-semibold text-emerald-400 mt-1">{club.sponsor.name}</div>
                <div className="text-xs text-slate-400">„{club.sponsor.tagline}“</div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-white/8 tabular-nums">
                <div>
                  <div className="text-slate-400">Pro Woche</div>
                  <div className="font-mono font-semibold text-white">{formatCompactEuro(club.sponsor.weeklyIncome)}</div>
                </div>
                <div>
                  <div className="text-slate-400">Siegprämie</div>
                  <div className="font-mono font-semibold text-white">{formatCompactEuro(club.sponsor.winBonus)}</div>
                </div>
                <div>
                  <div className="text-slate-400">Restlaufzeit</div>
                  <div className="font-mono font-semibold text-white">{club.sponsor.weeksRemaining} Wo.</div>
                </div>
              </div>

              {club.sponsor.weeksRemaining <= 6 && state.sponsorOffers.length > 0 && (
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="text-xs font-semibold text-amber-300">Neue Sponsorenangebote liegen vor:</div>
                  {state.sponsorOffers.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onSelectSponsor(sp)}
                      className="w-full p-2.5 rounded-lg bg-[#0B1117] border border-white/10 hover:border-emerald-500 text-left flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{sp.name}</div>
                        <div className="text-slate-400">{sp.industry}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        {formatCompactEuro(sp.weeklyIncome)}/W
                      </div>
                    </button>
                  ))}
                </div>
              )}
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
