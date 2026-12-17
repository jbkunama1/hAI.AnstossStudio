import React, { useMemo, useState } from 'react';
import {
  Building2,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Gavel,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  TrainFront,
  Utensils,
} from 'lucide-react';
import { DISCIPLINARY_CONFIG, PERIPHERY_CONFIG, STADIUM_EFFECT_CONFIG } from '../data/balanceConfig';
import { formatCompactEuro, formatEuro } from '../data/database';
import { calculateAttendanceDetails } from '../engine/matchEngine';
import { createMulberry32 } from '../engine/rng';
import { computeLeagueTable } from '../engine/seasonEngine';
import {
  calculateMatchIncidentRisk,
  computeFanSatisfactionDetails,
  getArrivalCapacity,
  getNormalizedPeriphery,
  getPeripheryWeeklyUpkeep,
  getSatisfactionSpendMultiplier,
} from '../engine/weeklyEngine';
import { GameState, PeripheryModuleKey, SponsorDeal } from '../types/game';

interface FinancesStadiumViewProps {
  state: GameState;
  onUpdateTicketPrices: (standing: number, seated: number, vip: number) => void;
  onStartStadiumUpgrade: (id: string, label: string, cost: number, weeks: number) => void;
  onRepairTurf: () => void;
  onStartPeripheryUpgrade: (module: PeripheryModuleKey) => void;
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

const PERIPHERY_KEYS: PeripheryModuleKey[] = [
  'parking',
  'transit',
  'gastronomy',
  'fanShop',
  'security',
];

const MODULE_ICONS: Record<PeripheryModuleKey, typeof Car> = {
  parking: Car,
  transit: TrainFront,
  gastronomy: Utensils,
  fanShop: ShoppingBag,
  security: ShieldCheck,
};

function formatSignedValue(v: number, suffix = ''): string {
  if (v > 0) return `+${v}${suffix}`;
  return `${v}${suffix}`;
}

export const FinancesStadiumView: React.FC<FinancesStadiumViewProps> = ({
  state,
  onUpdateTicketPrices,
  onStartStadiumUpgrade,
  onRepairTurf,
  onStartPeripheryUpgrade,
  onLoanAction,
  onSelectSponsor,
}) => {
  const [subTab, setSubTab] = useState<'FINANCES' | 'STADIUM' | 'PERIPHERY' | 'DISCIPLINARY'>('FINANCES');
  const [expandedWeekKey, setExpandedWeekKey] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<PeripheryModuleKey>('parking');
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

  // Periphery & Satisfaction Telemetry
  const periphery = getNormalizedPeriphery(club);
  const activeUpgrades = s.peripheryUpgrades ?? {};
  const arrivalCap = getArrivalCapacity(periphery);
  const effectiveCap = Math.min(totalCap, arrivalCap);
  const peripheryUpkeep = getPeripheryWeeklyUpkeep(periphery);
  const fanSatisfaction = club.fanSatisfaction ?? PERIPHERY_CONFIG.DEFAULT_FAN_SATISFACTION;
  const satSpendMult = getSatisfactionSpendMultiplier(fanSatisfaction);

  const peripheryMetrics = useMemo(() => {
    const leagueFixtures = club.league === 1 ? state.fixturesL1 : state.fixturesL2;
    const table = computeLeagueTable(state.clubs, leagueFixtures, club.league === 2 ? 2 : 1);
    const rankIdx = table.findIndex((r) => r.clubId === club.id);
    const rank = rankIdx >= 0 ? rankIdx + 1 : 9;
    const satDetails = computeFanSatisfactionDetails(club, rank);

    // Representative next or strong home opponent for demand bottleneck projection
    const nextHomeFix = leagueFixtures.find((f) => !f.played && f.homeClubId === club.id);
    const oppClub =
      (nextHomeFix ? state.clubs[nextHomeFix.awayClubId] : undefined) ??
      Object.values(state.clubs).find((c) => c.id !== club.id && c.league === club.league) ??
      club;
    const projectedAtt = calculateAttendanceDetails(club, oppClub, false, createMulberry32(42), false);

    // Also compute top-match demand (high-reputation visitor) to expose ceiling bottleneck clearly
    const topRival =
      Object.values(state.clubs)
        .filter((c) => c.id !== club.id && c.league === club.league)
        .sort((a, b) => b.reputation - a.reputation)[0] ?? oppClub;
    const topDemand = calculateAttendanceDetails(club, topRival, false, createMulberry32(77), true);

    return {
      rank,
      satDetails,
      projectedAtt,
      topDemand,
      oppName: oppClub.shortName,
      topRivalName: topRival.shortName,
    };
  }, [club, state.clubs, state.fixturesL1, state.fixturesL2]);

  // Totals for current season (including GASTRO, MERCH, PARKING, BAU, UNTERHALT)
  const currentSeasonEntries = state.financeHistory.filter((f) => f.season === state.season);
  const seasonTotals = currentSeasonEntries.reduce(
    (acc, f) => {
      const tickets = f.ticketIncome || 0;
      const sponsor = f.sponsorIncome || 0;
      const tv = f.tvIncome || 0;
      const prize = f.prizeIncome || 0;
      const gastro = f.gastroIncome || 0;
      const merch = f.merchIncome || 0;
      const parking = f.parkingIncome || 0;
      const transferIn = f.transferNet > 0 ? f.transferNet : 0;
      const transferOut = f.transferNet < 0 ? Math.abs(f.transferNet) : 0;

      const wages = f.wagesExpense || 0;
      const stadium =
        (f.stadiumUpkeep || 0) +
        (f.stadiumUpgradeExpense || 0) +
        (f.peripheryBuildExpense || 0) +
        (f.peripheryUpkeepExpense || 0);
      const interest = f.interestExpense || 0;
      const youth = f.youthExpense || 0;
      const camp = f.campExpense || 0;
      const fine = f.fineExpense || 0;
      const credit = f.creditNet || 0;
      const event = f.eventNet || 0;

      const income =
        tickets + sponsor + tv + prize + gastro + merch + parking + transferIn + (event > 0 ? event : 0);
      const expense =
        wages + stadium + interest + youth + camp + fine + transferOut + (event < 0 ? Math.abs(event) : 0);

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

  const describeModuleEffect = (key: PeripheryModuleKey, level: 0 | 1 | 2 | 3): string => {
    switch (key) {
      case 'parking': {
        const cfg = PERIPHERY_CONFIG.MODULES.parking.levels[level];
        return `+${cfg.arrivalBonus.toLocaleString('de-DE')} Anreise-Kapazität · ${cfg.parkingFeePerFan.toFixed(2)} €/Fan Parkgebühr`;
      }
      case 'transit': {
        const cfg = PERIPHERY_CONFIG.MODULES.transit.levels[level];
        return `+${cfg.arrivalBonus.toLocaleString('de-DE')} Anreise-Kapazität · +${Math.round(cfg.awayShareBonus * 100)}% Gästefans · -${Math.round(cfg.frustrationReduction * 100)}% Anreise-Frust`;
      }
      case 'gastronomy': {
        const cfg = PERIPHERY_CONFIG.MODULES.gastronomy.levels[level];
        return `${cfg.perFanSpend.toFixed(2)} €/Zuschauer Verzehr · +${cfg.satisfactionBonus} Zufriedenheit`;
      }
      case 'fanShop': {
        const cfg = PERIPHERY_CONFIG.MODULES.fanShop.levels[level];
        return `${cfg.perFanSpend.toFixed(2)} €/Zuschauer Spieltag · ${formatCompactEuro(cfg.weeklyBaseIncome)}/Wo. Basis`;
      }
      case 'security': {
        const cfg = PERIPHERY_CONFIG.MODULES.security.levels[level];
        return `Ordnungsdienst Stufe ${level}/3 · +${cfg.satisfactionBonus} Komfort & Sicherheit`;
      }
    }
  };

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
          <button
            type="button"
            onClick={() => setSubTab('PERIPHERY')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'PERIPHERY' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Umfeld
          </button>
          <button
            type="button"
            onClick={() => setSubTab('DISCIPLINARY')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'DISCIPLINARY' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Verband & Sicherheit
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
                <div className="text-base font-bold font-mono tabular-nums text-emerald-400 mt-1">
                  +{formatCompactEuro(seasonTotals.income)}
                </div>
              </div>
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-3.5">
                <div className="text-[11px] text-slate-400">Saison-Ausgaben</div>
                <div className="text-base font-bold font-mono tabular-nums text-red-400 mt-1">
                  -{formatCompactEuro(seasonTotals.expense)}
                </div>
              </div>
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-3.5">
                <div className="text-[11px] text-slate-400">Saison-Saldo (GuV)</div>
                <div
                  className={`text-base font-bold font-mono tabular-nums mt-1 ${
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
                        const operatingIn =
                          (f.ticketIncome || 0) +
                          (f.sponsorIncome || 0) +
                          (f.tvIncome || 0) +
                          (f.prizeIncome || 0) +
                          (f.gastroIncome || 0) +
                          (f.merchIncome || 0) +
                          (f.parkingIncome || 0);
                        const infrastructureOut =
                          (f.stadiumUpkeep || 0) +
                          (f.stadiumUpgradeExpense || 0) +
                          (f.peripheryBuildExpense || 0) +
                          (f.peripheryUpkeepExpense || 0);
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
                  <span className="text-[11px] font-mono text-emerald-400">Aktiv</span>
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

              {/* Sponsor Offers List */}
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
                  <div className="divide-y divide-white/8 border-t border-white/8">
                    {state.sponsorOffers.map((sp) => {
                      const diffWeekly = sp.weeklyIncome - club.sponsor.weeklyIncome;
                      const diffWin = sp.winBonus - club.sponsor.winBonus;

                      return (
                        <div key={sp.id} className="py-3 space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-semibold text-white text-xs">{sp.name}</div>
                              <div className="text-[11px] text-slate-400">
                                {sp.industry} · „{sp.tagline}“ · 42 Wochen
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                            <div>
                              <div className="text-slate-400">Woche</div>
                              <div className="font-mono font-semibold text-emerald-400">
                                {formatCompactEuro(sp.weeklyIncome)}
                              </div>
                              <div
                                className={`text-[10px] font-mono ${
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
                                className={`text-[10px] font-mono ${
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
      ) : subTab === 'STADIUM' ? (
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

            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  Rasenpflege ({formatCompactEuro(STADIUM_EFFECT_CONFIG.TURF_REPAIR_COST)}) · Zustand{' '}
                  <span
                    className={`font-mono font-semibold ${
                      s.turfCondition < STADIUM_EFFECT_CONFIG.TURF_POOR_THRESHOLD
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {s.turfCondition}%
                  </span>
                </div>
                <button
                  type="button"
                  disabled={s.turfCondition >= 95 || club.balance < STADIUM_EFFECT_CONFIG.TURF_REPAIR_COST}
                  onClick={onRepairTurf}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-white shrink-0"
                >
                  Rasen erneuern
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Unter {STADIUM_EFFECT_CONFIG.TURF_POOR_THRESHOLD}% Rasenzustand steigt das Verletzungsrisiko und die
                Technikstärke sinkt. Eine Rasenheizung halbiert den wöchentlichen Verschleiß.
              </p>
            </div>
          </div>

          {/* Stadium Upgrades */}
          <div className="lg:col-span-7 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <h2 className="text-base font-semibold text-white">Stadion- & Infrastrukturausbau</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Flutlicht Stufe {s.floodlightLevel}/3 (Abendspiel-Heimbonus & Zuschauer) · Rasenheizung:{' '}
                  {s.pitchHeating ? 'Vorhanden' : 'Fehlt'} · Jugendinternat Stufe {s.youthAcademyLevel}/3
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
      ) : subTab === 'PERIPHERY' ? (
        /* UMFELD / STADIUM PERIPHERY TAB */
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Graphical Stadium Periphery Top-Down Plan */}
            <div className="lg:col-span-7 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-400" />
                    <span>Geländeplan · {s.name}</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Klicken Sie auf einen Umfeldbereich für Ausbaustatus, laufende Baustellen und Ertragsdaten.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  Unterhalt {formatCompactEuro(peripheryUpkeep)}/Woche
                </span>
              </div>

              <div className="rounded-lg bg-[#0B1117] border border-white/10 p-3">
                <svg
                  viewBox="0 0 680 360"
                  className="w-full h-auto select-none"
                  role="img"
                  aria-label="Stadion-Umfeld Lageplan"
                >
                  {/* Access roads & rail tracks */}
                  <line x1="20" y1="285" x2="660" y2="285" stroke="#1E293B" strokeWidth="6" strokeDasharray="10 6" />
                  <line x1="150" y1="30" x2="150" y2="330" stroke="#1E293B" strokeWidth="10" />
                  <line x1="530" y1="30" x2="530" y2="330" stroke="#1E293B" strokeWidth="10" />

                  {/* Arena Ring */}
                  <ellipse
                    cx="340"
                    cy="170"
                    rx="145"
                    ry="96"
                    fill="#16212C"
                    stroke="#334155"
                    strokeWidth="2.5"
                  />
                  {/* Green Pitch */}
                  <rect
                    x="245"
                    y="108"
                    width="190"
                    height="124"
                    rx="6"
                    fill="#0D3B26"
                    stroke="#10B981"
                    strokeWidth="1.5"
                    strokeOpacity="0.55"
                  />
                  {/* Pitch markings */}
                  <line x1="340" y1="108" x2="340" y2="232" stroke="#10B981" strokeOpacity="0.4" strokeWidth="1.2" />
                  <circle cx="340" cy="170" r="22" fill="none" stroke="#10B981" strokeOpacity="0.4" strokeWidth="1.2" />
                  <rect x="245" y="138" width="24" height="64" fill="none" stroke="#10B981" strokeOpacity="0.4" strokeWidth="1.2" />
                  <rect x="411" y="138" width="24" height="64" fill="none" stroke="#10B981" strokeOpacity="0.4" strokeWidth="1.2" />
                  <text
                    x="340"
                    y="166"
                    textAnchor="middle"
                    fill="#E2E8F0"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {club.shortName} Arena
                  </text>
                  <text
                    x="340"
                    y="182"
                    textAnchor="middle"
                    fill="#94A3B8"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {totalCap.toLocaleString('de-DE')} Plätze
                  </text>

                  {/* 5 Interactive Periphery Zone Nodes */}
                  {(
                    [
                      { key: 'parking', x: 24, y: 24, w: 175, h: 72, label: 'Parkplätze & P+R' },
                      { key: 'transit', x: 24, y: 246, w: 185, h: 72, label: 'Bahn / ÖPNV' },
                      { key: 'gastronomy', x: 472, y: 24, w: 184, h: 72, label: 'Gastronomie' },
                      { key: 'fanShop', x: 472, y: 246, w: 184, h: 72, label: 'Fanshop & Merch' },
                      { key: 'security', x: 245, y: 282, w: 190, h: 64, label: 'Sicherheit / Ordner' },
                    ] as const
                  ).map((zone) => {
                    const lvl = periphery[zone.key];
                    const building = activeUpgrades[zone.key];
                    const isSelected = selectedModule === zone.key;
                    const strokeColor = building
                      ? '#F59E0B'
                      : isSelected
                      ? '#10B981'
                      : lvl > 0
                      ? '#34D399'
                      : '#334155';

                    return (
                      <g
                        key={zone.key}
                        onClick={() => setSelectedModule(zone.key)}
                        style={{ cursor: 'pointer' }}
                      >
                        <rect
                          x={zone.x}
                          y={zone.y}
                          width={zone.w}
                          height={zone.h}
                          rx="8"
                          fill={isSelected ? '#15242E' : '#131B24'}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 2 : 1.2}
                        />
                        <text
                          x={zone.x + 12}
                          y={zone.y + 22}
                          fill="#F8FAFC"
                          fontSize="11.5"
                          fontWeight="600"
                        >
                          {zone.label}
                        </text>
                        <text
                          x={zone.x + zone.w - 12}
                          y={zone.y + 22}
                          textAnchor="end"
                          fill={building ? '#FBBF24' : '#34D399'}
                          fontSize="11"
                          fontFamily="monospace"
                          fontWeight="700"
                        >
                          {building ? `${lvl}→${building.targetLevel}` : `${lvl}/3`}
                        </text>
                        {/* Level bars */}
                        {[1, 2, 3].map((step) => (
                          <rect
                            key={step}
                            x={zone.x + 12 + (step - 1) * 32}
                            y={zone.y + 34}
                            width="26"
                            height="6"
                            rx="2"
                            fill={
                              lvl >= step
                                ? '#10B981'
                                : building && building.targetLevel === step
                                ? '#F59E0B'
                                : '#1E293B'
                            }
                          />
                        ))}
                        <text
                          x={zone.x + 12}
                          y={zone.y + zone.h - 10}
                          fill={building ? '#FBBF24' : '#94A3B8'}
                          fontSize="9.5"
                        >
                          {building
                            ? `Fertig in ${building.weeksRemaining} Wo.`
                            : PERIPHERY_CONFIG.MODULES[zone.key].levels[lvl].name}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Right: Bottleneck Capacity & Fan Satisfaction */}
            <div className="lg:col-span-5 space-y-5">
              {/* Attendance Capacity & Bottleneck */}
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">Zuschauer-Kapazität & Flaschenhals</h2>
                  <span className="text-xs font-mono tabular-nums text-emerald-400">
                    Effektiv {effectiveCap.toLocaleString('de-DE')}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                  <div>
                    <div className="text-slate-400">Stadion</div>
                    <div className="font-mono font-semibold text-white mt-0.5">
                      {totalCap.toLocaleString('de-DE')}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Anreise-Kap.</div>
                    <div
                      className={`font-mono font-semibold mt-0.5 ${
                        arrivalCap < totalCap ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {arrivalCap.toLocaleString('de-DE')}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Auswärts-Quote</div>
                    <div className="font-mono font-semibold text-white mt-0.5">
                      {Math.round(peripheryMetrics.projectedAtt.awayFanShare * 100)}%
                    </div>
                  </div>
                </div>

                {/* Bottleneck Readout */}
                <div className="pt-3 border-t border-white/8 space-y-2 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">
                      Nächstes Ligaspiel ({peripheryMetrics.oppName}):
                    </span>
                    <span className="font-mono text-white">
                      Nachfrage {peripheryMetrics.projectedAtt.demand.toLocaleString('de-DE')}, Anreise-Kapazität{' '}
                      {arrivalCap.toLocaleString('de-DE')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">
                      Spitzenspiel-Potenzial ({peripheryMetrics.topRivalName}):
                    </span>
                    <span
                      className={`font-mono ${
                        peripheryMetrics.topDemand.bottleneck === 'ARRIVAL'
                          ? 'text-amber-400 font-semibold'
                          : 'text-emerald-400'
                      }`}
                    >
                      Nachfrage {peripheryMetrics.topDemand.demand.toLocaleString('de-DE')}, Anreise-Kapazität{' '}
                      {arrivalCap.toLocaleString('de-DE')}
                    </span>
                  </div>
                  {peripheryMetrics.topDemand.bottleneck === 'ARRIVAL' ? (
                    <p className="text-[11px] text-amber-300 leading-relaxed">
                      Engpass erkannt: Bei Top-Spielen werden Zuschauer durch Parkplätze & ÖPNV auf{' '}
                      {arrivalCap.toLocaleString('de-DE')} begrenzt (min aus Stadion- und Anreisekapazität).
                    </p>
                  ) : (
                    <p className="text-[11px] text-emerald-400 leading-relaxed">
                      Kein Anreise-Engpass: Parken & ÖPNV tragen die volle Stadionkapazität ({totalCap.toLocaleString('de-DE')}).
                    </p>
                  )}
                </div>
              </div>

              {/* Fan Satisfaction & Per-Match Spending */}
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">Fanzufriedenheit & Verzehr</h2>
                  <span
                    className={`font-mono tabular-nums text-sm font-bold ${
                      fanSatisfaction >= 70
                        ? 'text-emerald-400'
                        : fanSatisfaction >= 45
                        ? 'text-amber-400'
                        : 'text-red-400'
                    }`}
                  >
                    {fanSatisfaction}/100
                  </span>
                </div>

                <div className="h-2 rounded-full bg-[#0B1117] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      fanSatisfaction >= 70
                        ? 'bg-emerald-500'
                        : fanSatisfaction >= 45
                        ? 'bg-amber-500'
                        : 'bg-red-500'
                    }`}
                    style={{ width: `${fanSatisfaction}%` }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-2 text-[11px] tabular-nums pt-1">
                  <div>
                    <div className="text-slate-400">Tickets</div>
                    <div className="font-mono font-semibold text-white">
                      {formatSignedValue(peripheryMetrics.satDetails.factors.tickets)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Umfeld</div>
                    <div className="font-mono font-semibold text-emerald-400">
                      {formatSignedValue(peripheryMetrics.satDetails.factors.comfort)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Anreise</div>
                    <div
                      className={`font-mono font-semibold ${
                        peripheryMetrics.satDetails.factors.arrivalPenalty < 0 ? 'text-amber-400' : 'text-slate-300'
                      }`}
                    >
                      {peripheryMetrics.satDetails.factors.arrivalPenalty}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Sportlich</div>
                    <div className="font-mono font-semibold text-white">
                      {formatSignedValue(peripheryMetrics.satDetails.factors.sport)}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/8 text-xs space-y-1.5 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Verzehr-Multiplikator (Gastro/Merch):</span>
                    <span className="font-mono text-white font-semibold">{satSpendMult.toFixed(2)}×</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Prognose Gastro + Merch + Parken (Heimspiel):</span>
                    <span className="font-mono text-emerald-400 font-semibold">
                      +{formatCompactEuro(
                        Math.round(
                          peripheryMetrics.projectedAtt.attendance *
                            (PERIPHERY_CONFIG.MODULES.gastronomy.levels[periphery.gastronomy].perFanSpend * satSpendMult +
                              PERIPHERY_CONFIG.MODULES.fanShop.levels[periphery.fanShop].perFanSpend * satSpendMult +
                              PERIPHERY_CONFIG.MODULES.parking.levels[periphery.parking].parkingFeePerFan)
                        )
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 5 Periphery Module Upgrade Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {PERIPHERY_KEYS.map((key) => {
              const cfg = PERIPHERY_CONFIG.MODULES[key];
              const lvl = periphery[key];
              const activeBuild = activeUpgrades[key];
              const currentSpec = cfg.levels[lvl];
              const nextLvl = lvl < 3 ? ((lvl + 1) as 1 | 2 | 3) : null;
              const nextSpec = nextLvl ? cfg.levels[nextLvl] : null;
              const Icon = MODULE_ICONS[key];
              const isHighlighted = selectedModule === key;

              return (
                <div
                  key={key}
                  onClick={() => setSelectedModule(key)}
                  className={`bg-[#131B24] rounded-xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
                    isHighlighted ? 'border-emerald-500/70' : 'border-white/10'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#0B1117] border border-white/10 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-emerald-400" />
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">{cfg.title}</div>
                          <div className="text-[11px] text-slate-400">
                            Aktuell: {currentSpec.name}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold text-emerald-400 shrink-0">
                        Stufe {lvl}/3
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">{cfg.description}</p>

                    <div className="pt-2 border-t border-white/8 text-xs space-y-1 tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Aktueller Effekt:</span>
                        <span className="text-slate-200 text-right">{describeModuleEffect(key, lvl)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Wochenkosten (UNTERHALT):</span>
                        <span className="font-mono text-amber-400">
                          -{formatCompactEuro(currentSpec.weeklyUpkeep)}/Wo.
                        </span>
                      </div>
                    </div>
                  </div>

                  {activeBuild ? (
                    <div className="pt-3 border-t border-white/8 space-y-2">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-amber-300 font-semibold">
                          Ausbau auf Stufe {activeBuild.targetLevel} läuft
                        </span>
                        <span className="font-mono text-white font-semibold">
                          Fertig in {activeBuild.weeksRemaining} Woche{activeBuild.weeksRemaining === 1 ? '' : 'n'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#0B1117] overflow-hidden">
                        <div
                          className="h-full bg-amber-400"
                          style={{
                            width: `${Math.round(
                              ((activeBuild.totalWeeks - activeBuild.weeksRemaining) / activeBuild.totalWeeks) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : nextSpec && nextLvl ? (
                    <div className="pt-3 border-t border-white/8 space-y-2.5">
                      <div className="text-xs space-y-1 tabular-nums">
                        <div className="font-semibold text-white">
                          Nächste Stufe {nextLvl}: {nextSpec.name}
                        </div>
                        <div className="text-slate-400">
                          Baukosten {formatCompactEuro(nextSpec.cost)} · Bauzeit {nextSpec.buildWeeks} Wochen · Unterhalt{' '}
                          {formatCompactEuro(nextSpec.weeklyUpkeep)}/Wo.
                        </div>
                        <div className="text-emerald-400 text-[11px]">
                          Effekt: {describeModuleEffect(key, nextLvl)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={club.balance < nextSpec.cost}
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartPeripheryUpgrade(key);
                        }}
                        className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors"
                      >
                        Ausbau beauftragen ({formatCompactEuro(nextSpec.cost)})
                      </button>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-white/8 text-xs font-semibold text-emerald-400">
                      Maximalausbau (Stufe 3/3) erreicht
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : subTab === 'DISCIPLINARY' ? (
        <div className="space-y-6">
          {/* Active Sanctions Alert Box */}
          <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Gavel className="w-5 h-5 text-red-400" />
                <h3 className="text-base font-bold text-white">Sportgerichtliche Sanktionen & DFB-Auflagen</h3>
              </div>
              <span className="text-xs text-slate-400">Status Quo</span>
            </div>

            {club.activeSanctions &&
            (club.activeSanctions.ghostMatchesRemaining > 0 ||
              club.activeSanctions.partialClosureMatchesRemaining > 0 ||
              club.activeSanctions.pokalBannedNextSeason) ? (
              <div className="space-y-3">
                {club.activeSanctions.ghostMatchesRemaining > 0 && (
                  <div className="p-4 rounded-lg bg-red-500/15 border border-red-500/40 text-xs sm:text-sm text-red-200 flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-white">Geisterspiel-Sanktion in Kraft!</div>
                      <div className="text-xs text-red-300 mt-1">
                        Noch {club.activeSanctions.ghostMatchesRemaining} Heimspiel(e) müssen unter vollständigem Ausschluss der Öffentlichkeit (0 Zuschauer) ausgetragen werden.
                      </div>
                    </div>
                  </div>
                )}
                {club.activeSanctions.partialClosureMatchesRemaining > 0 && (
                  <div className="p-4 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs sm:text-sm text-amber-200 flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-white">Teilausschluss der Stehplätze aktiv!</div>
                      <div className="text-xs text-amber-300 mt-1">
                        Noch {club.activeSanctions.partialClosureMatchesRemaining} Heimspiel(e) mit um 35 % reduzierter Gesamtkapazität.
                      </div>
                    </div>
                  </div>
                )}
                {club.activeSanctions.pokalBannedNextSeason && (
                  <div className="p-4 rounded-lg bg-red-500/15 border border-red-500/40 text-xs sm:text-sm text-red-200 flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-white">Ausschluss vom DFB-Pokal für kommende Saison!</div>
                      <div className="text-xs text-red-300 mt-1">
                        Aufgrund schwerer wiederholter Ausschreitungen ist der Verein für den DFB-Pokal der nächsten Spielzeit gesperrt.
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-xs sm:text-sm text-emerald-200 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <div className="font-semibold text-white">Keine aktiven Sanktionen verhängt</div>
                  <div className="text-xs text-emerald-300/90 mt-0.5">
                    Alle Tribünenbereiche stehen uneingeschränkt zur Verfügung. Keine Pokalsperre anhängig.
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Fan-Risikoanalyse Grid */}
          {(() => {
            const homeRisk = calculateMatchIncidentRisk(club, true);
            const awayRisk = calculateMatchIncidentRisk(club, false);
            const secLevel = periphery.security;
            const secDiscount = Math.round((1 - DISCIPLINARY_CONFIG.SECURITY_RISK_MULTIPLIER[secLevel]) * 100);

            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Home Risk Card */}
                <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white">Risikoanalyse Heimspiele</h4>
                      <p className="text-xs text-slate-400 mt-0.5">Berechnungsgrundlage im eigenen Stadion</p>
                    </div>
                    <span
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                        homeRisk.riskLabel === 'Erhöht'
                          ? 'bg-red-500/20 border-red-500/40 text-red-300'
                          : homeRisk.riskLabel === 'Mittel'
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      Risikolage: {homeRisk.riskLabel}
                    </span>
                  </div>

                  <div className="text-3xl font-bold font-mono tabular-nums text-white">
                    {(homeRisk.probability * 100).toFixed(1)} %{' '}
                    <span className="text-xs font-normal text-slate-400">Wahrscheinlichkeit / Heimspiel</span>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/8 text-xs text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Basis-Vorfallwahrscheinlichkeit Heim:</span>
                      <span className="font-mono text-white">4,5 %</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Ordnungsdienst (Stufe {secLevel}/3):</span>
                      <span className="font-mono text-emerald-400">-{secDiscount} % Risikoreduktion</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Fanzufriedenheit ({fanSatisfaction}%):</span>
                      <span className="font-mono text-white">
                        {fanSatisfaction < 40 ? '+ Frustzuschlag' : fanSatisfaction > 75 ? '- Deeskalationsbonus' : 'Neutral'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Away Risk Card */}
                <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white">Risikoanalyse Auswärtsspiele</h4>
                      <p className="text-xs text-slate-400 mt-0.5">Berechnungsgrundlage im Gästeblock</p>
                    </div>
                    <span
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                        awayRisk.riskLabel === 'Erhöht'
                          ? 'bg-red-500/20 border-red-500/40 text-red-300'
                          : awayRisk.riskLabel === 'Mittel'
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      Risikolage: {awayRisk.riskLabel}
                    </span>
                  </div>

                  <div className="text-3xl font-bold font-mono tabular-nums text-white">
                    {(awayRisk.probability * 100).toFixed(1)} %{' '}
                    <span className="text-xs font-normal text-slate-400">Wahrscheinlichkeit / Auswärtsspiel</span>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/8 text-xs text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Basis-Vorfallwahrscheinlichkeit Gast:</span>
                      <span className="font-mono text-white">3,0 %</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Ordnungsdienst (Stufe {secLevel}/3):</span>
                      <span className="font-mono text-emerald-400">-{secDiscount} % Risikoreduktion</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Dynamische Risikofaktoren:</span>
                      <span className="font-mono text-amber-300">K.o.-Spiele (+2,5 %), Hoher Rückstand (+3,5 %)</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Security Upgrade Call-out */}
          <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
              <div>
                <div className="text-sm font-bold text-white">
                  Ordnungsdienst & Sicherheitskonzept: Stufe {periphery.security}/3
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {PERIPHERY_CONFIG.MODULES.security.levels[periphery.security].name} · Ein Ausbau senkt das Vorfallrisiko um bis zu 84 % (Stufe 3).
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedModule('security');
                setSubTab('PERIPHERY');
              }}
              className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
            >
              Zum Sicherheits-Ausbau im Umfeld
            </button>
          </div>

          {/* Disciplinary History Table */}
          <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Verfahrenshistorie & Disziplinar-Chronik</h3>
              <span className="text-xs text-slate-400">
                {(club.disciplinaryHistory ?? []).length} Verfahren erfasst
              </span>
            </div>

            {(!club.disciplinaryHistory || club.disciplinaryHistory.length === 0) ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Bislang liegen keine rechtskräftigen Urteile oder Vorfälle gegen den Verein vor.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="pb-2.5 font-medium">Saison / W.</th>
                      <th className="pb-2.5 font-medium">Vorfall & Fangruppe</th>
                      <th className="pb-2.5 font-medium">Schwere</th>
                      <th className="pb-2.5 font-medium">Geldstrafe</th>
                      <th className="pb-2.5 font-medium">Sanktion</th>
                      <th className="pb-2.5 font-medium text-right">Verfahrensstatus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {club.disciplinaryHistory.map((item) => (
                      <tr key={item.id} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 font-mono text-slate-400">
                          S{item.season} · W{item.week}
                        </td>
                        <td className="py-2.5">
                          <div className="font-semibold text-white">{item.title}</div>
                          <div className="text-[11px] text-slate-400">„{item.groupName}“ ({item.incidentType})</div>
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              item.severity === 'SCHWER'
                                ? 'bg-red-500/20 text-red-300'
                                : item.severity === 'MITTEL'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {item.severity}
                          </span>
                        </td>
                        <td className="py-2.5 font-mono text-red-300">
                          {formatEuro(item.fine)}
                        </td>
                        <td className="py-2.5 text-slate-300">
                          {item.sanctionType}
                        </td>
                        <td className="py-2.5 text-right font-medium text-slate-400">
                          {item.appealStatus === 'ACCEPTED'
                            ? 'Akzeptiert'
                            : item.appealStatus === 'APPEALED_SUCCESS'
                            ? 'Milderung (Einspruch)'
                            : item.appealStatus === 'APPEALED_FAILED'
                            ? 'Einspruch abgewiesen'
                            : item.appealStatus === 'PREVENTED'
                            ? 'Fan-Dialog Programm'
                            : 'Anhängig'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

