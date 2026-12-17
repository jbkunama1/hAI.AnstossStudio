import React, { useMemo } from 'react';
import { ArrowRight, Calendar, Coins, ShieldAlert, ShieldCheck, TrendingUp, Users } from 'lucide-react';
import { formatCompactEuro, getPlayerName } from '../data/database';
import { computeLeagueTable, getPokalRoundLabel } from '../engine/seasonEngine';
import { calculateTeamRatings } from '../engine/tactics';
import {
  DEBT_INSOLVENCY_THRESHOLD,
  DEBT_TRANSFER_BAN_THRESHOLD,
  DEBT_WARNING_THRESHOLD,
  calculateMatchIncidentRisk,
  getNormalizedPeriphery,
} from '../engine/weeklyEngine';
import { GameState, StudioTab } from '../types/game';
import { ClubCrest } from './ClubCrest';

interface DashboardViewProps {
  state: GameState;
  onNavigate: (tab: StudioTab) => void;
  onAdvanceWeek: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onNavigate,
  onAdvanceWeek,
}) => {
  const userClub = state.clubs[state.userClubId];
  const cal = state.calendar[state.weekIndex];
  const clubPlayers = useMemo(
    () => Object.values(state.players).filter((p) => p.clubId === userClub.id),
    [state.players, userClub.id]
  );

  const ratings = useMemo(
    () => calculateTeamRatings(userClub, state.players),
    [userClub, state.players]
  );

  const table = useMemo(
    () =>
      computeLeagueTable(
        state.clubs,
        userClub.league === 1 ? state.fixturesL1 : state.fixturesL2,
        userClub.league === 2 ? 2 : 1
      ),
    [state.clubs, state.fixturesL1, state.fixturesL2, userClub.league]
  );

  const myRank = table.findIndex((r) => r.clubId === userClub.id) + 1;
  const myRow = table[myRank - 1];

  // Next opponent determination
  const nextFixture = useMemo(() => {
    if (!cal) return null;
    if (cal.type === 'LIGA') {
      const list = userClub.league === 1 ? state.fixturesL1 : state.fixturesL2;
      return list.find(
        (f) => f.round === cal.leagueRound && (f.homeClubId === userClub.id || f.awayClubId === userClub.id)
      ) ?? null;
    }
    if (cal.type === 'POKAL') {
      return (
        state.pokalFixtures.find(
          (f) => f.round === state.pokalRound && (f.homeClubId === userClub.id || f.awayClubId === userClub.id)
        ) ?? null
      );
    }
    if (cal.type === 'RELEGATION') {
      return state.relegationFixtures[0] ?? null;
    }
    return null;
  }, [cal, state.fixturesL1, state.fixturesL2, state.pokalFixtures, state.pokalRound, state.relegationFixtures, userClub.id, userClub.league]);

  const oppClub = nextFixture
    ? state.clubs[nextFixture.homeClubId === userClub.id ? nextFixture.awayClubId : nextFixture.homeClubId]
    : null;
  const oppRatings = oppClub ? calculateTeamRatings(oppClub, state.players) : null;

  const injuredOrSuspended = clubPlayers.filter((p) => p.injuredWeeks > 0 || p.suspendedMatches > 0);
  const expiringContracts = clubPlayers.filter((p) => p.contractYears <= 1);
  const weeklyWages = clubPlayers.reduce((sum, p) => sum + p.salary, 0);

  const periphery = getNormalizedPeriphery(userClub);
  const nextIsHome = nextFixture ? nextFixture.homeClubId === userClub.id : true;
  const nextIsKo = cal?.type === 'POKAL' || cal?.type === 'RELEGATION';
  const securityRisk = calculateMatchIncidentRisk(userClub, nextIsHome, nextIsKo);
  const activeSanctions = userClub.activeSanctions;
  const hasActiveSanctions = Boolean(
    activeSanctions &&
      (activeSanctions.ghostMatchesRemaining > 0 ||
        activeSanctions.partialClosureMatchesRemaining > 0 ||
        activeSanctions.pokalBannedNextSeason)
  );

  return (
    <div className="space-y-6">
      {/* Top Hero Split: Manager Desk + Next Fixture */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Next Match Preview */}
        <div className="lg:col-span-7 bg-[#131B24] border border-white/10 rounded-xl overflow-hidden flex flex-col justify-between">
          <div className="relative h-40 w-full overflow-hidden border-b border-white/10">
            <img
              src="/src/assets/images/tactics_studio_desk_1797250980011.jpg"
              alt="Trainerbüro im Stadion"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#131B24] via-[#131B24]/50 to-transparent" />
            <div className="absolute bottom-4 left-6 right-6 flex items-end justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-emerald-400">
                  Saison {state.season} · Woche {cal?.week ?? 1} · {cal?.label}
                </div>
                <h1 className="text-2xl font-bold text-white mt-0.5">
                  Managerbüro — {userClub.name}
                </h1>
              </div>
              <div className="text-right hidden sm:block">
                <div className="text-xs text-slate-400">Tabellenplatz</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">
                  {myRank}. <span className="text-sm font-normal text-slate-400">/ {myRow?.points ?? 0} Pkt</span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 flex-1 flex flex-col justify-between gap-5">
            {nextFixture && oppClub && oppRatings ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <ClubCrest crest={userClub.crest} shortName={userClub.shortName} size={44} />
                    <div>
                      <div className="text-xs text-slate-400">
                        {nextFixture.homeClubId === userClub.id ? 'Heimspiel' : 'Auswärtsspiel'}
                        {cal?.isEvening && (
                          <span className="text-amber-300"> · Abendspiel (Flutlicht)</span>
                        )}
                      </div>
                      <div className="text-base font-semibold text-white">
                        {userClub.name} vs. {oppClub.name}
                      </div>
                    </div>
                  </div>
                  <ClubCrest crest={oppClub.crest} shortName={oppClub.shortName} size={44} />
                </div>

                <div className="grid grid-cols-3 gap-4 py-3 border-y border-white/8 text-center">
                  <div>
                    <div className="text-xs text-slate-400">Eigene Elf</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-emerald-400 mt-0.5">
                      {ratings.totalStrength.toFixed(1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Kräftevergleich</div>
                    <div className="text-xs font-medium text-slate-300 mt-1.5">
                      {ratings.totalStrength > oppRatings.totalStrength + 3
                        ? 'Klare Favoritenrolle'
                        : ratings.totalStrength < oppRatings.totalStrength - 3
                        ? 'Außenseiter-Chance'
                        : 'Duell auf Augenhöhe'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">{oppClub.shortName} Stärke</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-200 mt-0.5">
                      {oppRatings.totalStrength.toFixed(1)}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-4">
                <div className="text-sm font-semibold text-white">
                  {cal?.type === 'WINTERPAUSE'
                    ? 'Winterpause & Vorbereitung'
                    : `Spielfreie Woche (${getPokalRoundLabel(state.pokalRound)})`}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {cal?.type === 'WINTERPAUSE'
                    ? 'Nutzen Sie die spielfreie Woche für das Trainingslager im Bereich „Verein & Presse“ und pflegen Sie den Kader.'
                    : 'Ihr Club ist im Pokal bereits ausgeschieden. Sie können dennoch die Live-Konferenz der verbleibenden Teams verfolgen.'}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={() => onNavigate('TACTICS')}
                  className="text-slate-200 hover:text-emerald-400 underline underline-offset-4 transition-colors whitespace-nowrap"
                >
                  Aufstellung prüfen
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('SQUAD_TRAINING')}
                  className="text-slate-200 hover:text-emerald-400 underline underline-offset-4 transition-colors whitespace-nowrap"
                >
                  Trainingsplan anpassen
                </button>
              </div>

              <button
                type="button"
                onClick={onAdvanceWeek}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {cal?.type === 'WINTERPAUSE' ? 'Woche abschließen' : 'Zum Spieltag'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Right: Quick Club Status */}
        <div className="lg:col-span-5 bg-[#131B24] border border-white/10 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-base font-semibold text-white">Vereinslage & Stimmung</h2>
            <p className="text-xs text-slate-400 mt-0.5">Saisonziel: {userClub.seasonGoal}</p>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-400">Vorstandsvertrauen</span>
                <span className="font-mono tabular-nums text-white font-medium">
                  {state.manager.boardConfidence}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#0B1117] overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    state.manager.boardConfidence < 30
                      ? 'bg-red-500'
                      : state.manager.boardConfidence < 55
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${state.manager.boardConfidence}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-400">Fanbeliebtheit</span>
                <span className="font-mono tabular-nums text-white font-medium">
                  {state.manager.fanPopularity}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#0B1117] overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${state.manager.fanPopularity}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/8">
              <div>
                <div className="text-xs text-slate-400">Ø Frische</div>
                <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                  {ratings.avgFreshness}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Ø Kondition</div>
                <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                  {ratings.avgStamina}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Ø Moral</div>
                <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                  {ratings.avgMorale}%
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-white/8 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-400">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    securityRisk.riskLabel === 'Erhöht'
                      ? 'text-red-400'
                      : securityRisk.riskLabel === 'Mittel'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                />
                <span>
                  Sicherheitslage:{' '}
                  <span
                    className={`font-semibold ${
                      securityRisk.riskLabel === 'Erhöht'
                        ? 'text-red-300'
                        : securityRisk.riskLabel === 'Mittel'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {securityRisk.riskLabel}
                  </span>{' '}
                  <span className="text-slate-500">· Ordner Stufe {periphery.security}/3</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('FINANCES')}
                className="text-emerald-400 hover:underline whitespace-nowrap"
              >
                Verband
              </button>
            </div>
          </div>

          {hasActiveSanctions && activeSanctions && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-red-200">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <span>
                  {activeSanctions.ghostMatchesRemaining > 0
                    ? `Geisterspiel-Strafe: ${activeSanctions.ghostMatchesRemaining} Heimspiel(e)`
                    : activeSanctions.partialClosureMatchesRemaining > 0
                    ? `Teilausschluss (-35%): ${activeSanctions.partialClosureMatchesRemaining} Heimspiel(e)`
                    : 'DFB-Pokal-Ausschluss für nächste Saison aktiv'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('FINANCES')}
                className="text-xs font-semibold text-red-300 hover:text-red-200 whitespace-nowrap"
              >
                Details
              </button>
            </div>
          )}

          {ratings.incompleteSlots > 0 && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-amber-200">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{ratings.incompleteSlots} Startelf-Position(en) nicht spielberechtigt!</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('TACTICS')}
                className="text-xs font-semibold text-amber-300 hover:text-amber-200 whitespace-nowrap"
              >
                Korrigieren
              </button>
            </div>
          )}

          {userClub.balance < DEBT_WARNING_THRESHOLD && (
            <div
              className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
                userClub.balance < DEBT_INSOLVENCY_THRESHOLD
                  ? 'bg-red-500/15 border-red-500/40 text-red-200'
                  : userClub.transferBan
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2.5 text-xs">
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    userClub.balance < DEBT_INSOLVENCY_THRESHOLD ? 'text-red-400' : 'text-amber-400'
                  }`}
                />
                <div>
                  <div className="font-semibold text-white">
                    {userClub.balance < DEBT_INSOLVENCY_THRESHOLD
                      ? 'Akute Insolvenzgefahr!'
                      : userClub.transferBan
                      ? 'Transfersperre wegen Überschuldung!'
                      : 'Finanzielle Warnung: Vereinskonto überzogen'}
                  </div>
                  <div className="text-[11px] mt-0.5 opacity-90 leading-relaxed">
                    {userClub.balance < DEBT_INSOLVENCY_THRESHOLD
                      ? `Kontostand (${formatCompactEuro(userClub.balance)}) seit ${
                          userClub.consecutiveInsolvencyWeeks ?? 1
                        }/6 Wochen unter -5,0 Mio. €. Bei 6 Wochen droht die fristlose Entlassung durch den Aufsichtsrat!`
                      : userClub.transferBan
                      ? `Das Vereinskonto liegt seit ${
                          userClub.consecutiveDebtWeeks ?? 2
                        } Wochen unter -2,0 Mio. €. Spielerverpflichtungen sind untersagt.`
                      : `Das Vereinskonto ist im Minus (${formatCompactEuro(
                          userClub.balance
                        )}). Längere Überschuldung führt zu Transfersperren und Vertrauensverlust.`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('FINANCES')}
                className="text-xs font-semibold text-white underline hover:no-underline whitespace-nowrap shrink-0"
              >
                Zu den Finanzen
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Vereinskasse</span>
            <Coins className="w-4 h-4 text-slate-500" />
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-2 ${
              userClub.balance < 0 ? 'text-red-400' : 'text-white'
            }`}
          >
            {formatCompactEuro(userClub.balance)}
          </div>
          <div className="text-xs text-slate-400 mt-1 tabular-nums">
            Gehälter/Woche: {formatCompactEuro(weeklyWages)}
          </div>
        </div>

        <div className="bg-[#131B24] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Trikotsponsor</span>
            <TrendingUp className="w-4 h-4 text-slate-500" />
          </div>
          <div className="text-base font-semibold text-white mt-2 truncate">{userClub.sponsor.name}</div>
          <div className="text-xs text-slate-400 mt-1 tabular-nums">
            {formatCompactEuro(userClub.sponsor.weeklyIncome)} / Woche · {userClub.sponsor.weeksRemaining} Wo.
          </div>
        </div>

        <div className="bg-[#131B24] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Ausfälle im Kader</span>
            <Users className="w-4 h-4 text-slate-500" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-white mt-2">
            {injuredOrSuspended.length} Spieler
          </div>
          <div className="text-xs text-slate-400 mt-1 truncate">
            {injuredOrSuspended.length > 0
              ? injuredOrSuspended.map((p) => getPlayerName(p)).join(', ')
              : 'Alle Mann an Bord'}
          </div>
        </div>

        <div className="bg-[#131B24] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Auslaufende Verträge</span>
            <Calendar className="w-4 h-4 text-slate-500" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-white mt-2">
            {expiringContracts.length} Spieler
          </div>
          <div className="text-xs text-slate-400 mt-1">
            <button
              type="button"
              onClick={() => onNavigate('SQUAD_TRAINING')}
              className="text-emerald-400 hover:underline"
            >
              Im Kader prüfen
            </button>
          </div>
        </div>
      </div>

      {/* Bottom: News Inbox & Compact Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#131B24] border border-white/10 rounded-xl p-6">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <h2 className="text-base font-semibold text-white">Postfach & Vereinsmeldungen</h2>
            <span className="text-xs text-slate-400">Aktuellste Einträge</span>
          </div>
          <div className="divide-y divide-white/8 mt-2 max-h-72 overflow-y-auto pr-1">
            {state.news.slice(0, 8).map((item) => (
              <div key={item.id} className="py-3">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="text-emerald-400 font-medium">{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Saison {item.season}, Woche {item.week}
                  </span>
                </div>
                <div className="text-sm font-semibold text-white mt-0.5">{item.title}</div>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#131B24] border border-white/10 rounded-xl p-6">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <h2 className="text-base font-semibold text-white">{userClub.league}. Liga Auszug</h2>
            <button
              type="button"
              onClick={() => onNavigate('COMPETITIONS')}
              className="text-xs text-emerald-400 hover:underline"
            >
              Komplette Tabelle
            </button>
          </div>
          <table className="w-full text-xs mt-2">
            <thead>
              <tr className="text-slate-400 border-b border-white/8">
                <th className="py-2 text-left font-medium">#</th>
                <th className="py-2 text-left font-medium">Verein</th>
                <th className="py-2 text-right font-medium">Sp</th>
                <th className="py-2 text-right font-medium">TD</th>
                <th className="py-2 text-right font-medium">Pkt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {table
                .slice(Math.max(0, myRank - 4), Math.max(7, myRank + 3))
                .map((row) => {
                  const pos = table.findIndex((r) => r.clubId === row.clubId) + 1;
                  const isMe = row.clubId === userClub.id;
                  return (
                    <tr
                      key={row.clubId}
                      className={isMe ? 'bg-emerald-500/12 text-white font-semibold' : 'text-slate-300'}
                    >
                      <td className="py-2 font-mono tabular-nums">{pos}</td>
                      <td className="py-2 truncate max-w-[160px]">{row.clubName}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{row.played}</td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">{row.points}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
