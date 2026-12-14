import { useState } from 'react';
import {
  Award,
  Briefcase,
  Coins,
  GraduationCap,
  LayoutDashboard,
  Play,
  Save,
  Shield,
  Trophy,
  Users,
  ArrowLeftRight,
} from 'lucide-react';
import { ClubCrest } from './components/ClubCrest';
import { ClubPressView } from './components/ClubPressView';
import { CompetitionsView } from './components/CompetitionsView';
import { DashboardView } from './components/DashboardView';
import { EventModal } from './components/EventModal';
import { FinancesStadiumView } from './components/FinancesStadiumView';
import { MatchdayView } from './components/MatchdayView';
import { SaveLoadModal } from './components/SaveLoadModal';
import { SeasonEndModal } from './components/SeasonEndModal';
import { SquadTrainingView } from './components/SquadTrainingView';
import { StartMenu } from './components/StartMenu';
import { TacticsView } from './components/TacticsView';
import { TransfersView } from './components/TransfersView';
import { YouthAcademyView } from './components/YouthAcademyView';
import { createInitialGameState, formatCompactEuro } from './data/database';
import { LiveMatchSession, finalizeMatchdayResults } from './engine/matchEngine';
import { transitionToNextSeason } from './engine/seasonEngine';
import { playUiTick } from './engine/sound';
import { AUTO_SAVE_SLOT_ID, loadGameFromSlot, saveGameToSlot } from './engine/storage';
import { finalizePlayerPurchase, renewPlayerContract, sellUserPlayer } from './engine/transferEngine';
import { applyWeeklyEventChoice, bookTrainingCamp, processWeeklyProgress } from './engine/weeklyEngine';
import {
  boostProspectScouting,
  createInitialYouthAcademy,
  promoteYouthProspect,
  releaseYouthProspect,
  runScoutingMission,
  setActiveScoutTarget,
} from './engine/youthEngine';
import { EventOption, GameState, SponsorDeal, StudioTab, Tactics, WeeklySchedule } from './types/game';

const NAV_ITEMS: { id: StudioTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'OVERVIEW', label: 'Managerbüro', icon: LayoutDashboard },
  { id: 'TACTICS', label: 'Aufstellung & Taktik', icon: Shield },
  { id: 'SQUAD_TRAINING', label: 'Kader & Training', icon: Users },
  { id: 'YOUTH_ACADEMY', label: 'Jugend-NLZ', icon: GraduationCap },
  { id: 'TRANSFERS', label: 'Transfermarkt', icon: ArrowLeftRight },
  { id: 'FINANCES', label: 'Finanzen & Stadion', icon: Coins },
  { id: 'COMPETITIONS', label: 'Tabellen & Pokal', icon: Trophy },
  { id: 'CLUB_PRESS', label: 'Verein & Editor', icon: Award },
];

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('OVERVIEW');
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  const handleStartNewCareer = (clubId: string, managerName: string) => {
    const initial = createInitialGameState(clubId, managerName);
    saveGameToSlot(initial, AUTO_SAVE_SLOT_ID);
    setGameState(initial);
    setActiveTab('OVERVIEW');
  };

  const handleLoadSlotId = (slotId: string) => {
    const loaded = loadGameFromSlot(slotId);
    if (loaded) {
      if (!loaded.youthAcademy) {
        loaded.youthAcademy = createInitialYouthAcademy(loaded.clubs[loaded.userClubId]);
      }
      setGameState(loaded);
      setActiveTab('OVERVIEW');
    }
  };

  const handleAdvanceWeek = () => {
    if (!gameState) return;
    playUiTick(gameState.audioEnabled);
    const progressed = processWeeklyProgress(gameState);
    const currentCal = progressed.calendar[progressed.weekIndex];

    // If Winterpause and no pending event, immediately advance weekIndex to next week cleanly
    if (currentCal?.type === 'WINTERPAUSE') {
      const nextIdx = Math.min(progressed.calendar.length - 1, progressed.weekIndex + 1);
      const updated: GameState = {
        ...progressed,
        weekIndex: nextIdx,
        phase: 'OFFICE',
      };
      saveGameToSlot(updated, AUTO_SAVE_SLOT_ID);
      setGameState(updated);
      return;
    }

    // Enter matchday once any weekly event has been handled (or right away if none)
    const nextState: GameState = {
      ...progressed,
      phase: progressed.pendingEvent ? 'OFFICE' : 'MATCHDAY',
    };
    setGameState(nextState);
  };

  const handleEventChoice = (option: EventOption): string => {
    if (!gameState) return '';
    const { nextState, responseText } = applyWeeklyEventChoice(gameState, option);
    setGameState(nextState);
    return responseText;
  };

  const handleCloseEventModal = () => {
    if (!gameState) return;
    const cal = gameState.calendar[gameState.weekIndex];
    const shouldGoToMatchday = cal && cal.type !== 'WINTERPAUSE';
    const nextState: GameState = {
      ...gameState,
      phase: shouldGoToMatchday ? 'MATCHDAY' : 'OFFICE',
    };
    setGameState(nextState);
  };

  const handleFinishMatchday = (session: LiveMatchSession) => {
    if (!gameState) return;
    const updated = finalizeMatchdayResults(session, gameState);
    saveGameToSlot(updated, AUTO_SAVE_SLOT_ID);
    setGameState(updated);
    setActiveTab('OVERVIEW');
  };

  if (!gameState) {
    return (
      <StartMenu
        onStartNewCareer={handleStartNewCareer}
        onLoadGame={(loaded) => {
          if (!loaded.youthAcademy) {
            loaded.youthAcademy = createInitialYouthAcademy(loaded.clubs[loaded.userClubId]);
          }
          setGameState(loaded);
          setActiveTab('OVERVIEW');
        }}
        onLoadSlotId={handleLoadSlotId}
      />
    );
  }

  if (gameState.phase === 'MATCHDAY') {
    return <MatchdayView state={gameState} onFinishMatchday={handleFinishMatchday} />;
  }

  const userClub = gameState.clubs[gameState.userClubId];
  const cal = gameState.calendar[gameState.weekIndex];

  const handleUpdateTactics = (tactics: Tactics) => {
    setGameState((prev) =>
      prev
        ? {
            ...prev,
            clubs: {
              ...prev.clubs,
              [prev.userClubId]: {
                ...prev.clubs[prev.userClubId],
                tactics,
              },
            },
          }
        : prev
    );
  };

  const handleUpdateSchedule = (trainingSchedule: WeeklySchedule) => {
    setGameState((prev) => (prev ? { ...prev, trainingSchedule } : prev));
  };

  const handleToggleTransferList = (playerId: string, askingPrice?: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const p = prev.players[playerId];
      if (!p) return prev;
      return {
        ...prev,
        players: {
          ...prev.players,
          [playerId]: {
            ...p,
            onTransferList: !p.onTransferList,
            askingPrice: askingPrice ?? p.askingPrice,
          },
        },
      };
    });
  };

  const handleRenewContract = (playerId: string, newSalary: number, years: number) => {
    setGameState((prev) => (prev ? renewPlayerContract(prev, playerId, newSalary, years) : prev));
  };

  const handleCompleteTransfer = (playerId: string, fee: number, salary: number, years: number) => {
    setGameState((prev) => (prev ? finalizePlayerPurchase(prev, playerId, fee, salary, years) : prev));
  };

  const handleSellPlayer = (playerId: string, price: number) => {
    setGameState((prev) => (prev ? sellUserPlayer(prev, playerId, price) : prev));
  };

  const handleUpdateTicketPrices = (standing: number, seated: number, vip: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      return {
        ...prev,
        clubs: {
          ...prev.clubs,
          [c.id]: {
            ...c,
            stadium: {
              ...c.stadium,
              ticketPriceStanding: standing,
              ticketPriceSeated: seated,
              ticketPriceVip: vip,
            },
          },
        },
      };
    });
  };

  const handleStartStadiumUpgrade = (id: string, label: string, cost: number, weeks: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      if (c.balance < cost || c.stadium.activeUpgrade) return prev;
      return {
        ...prev,
        clubs: {
          ...prev.clubs,
          [c.id]: {
            ...c,
            balance: c.balance - cost,
            stadium: {
              ...c.stadium,
              activeUpgrade: { id, label, weeksRemaining: weeks, totalWeeks: weeks },
            },
          },
        },
      };
    });
  };

  const handleRepairTurf = () => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      if (c.balance < 50000) return prev;
      return {
        ...prev,
        clubs: {
          ...prev.clubs,
          [c.id]: {
            ...c,
            balance: c.balance - 50000,
            stadium: { ...c.stadium, turfCondition: 100 },
          },
        },
      };
    });
  };

  const handleLoanAction = (amount: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      return {
        ...prev,
        clubs: {
          ...prev.clubs,
          [c.id]: {
            ...c,
            balance: c.balance + amount,
            loanDebt: Math.max(0, c.loanDebt + amount),
          },
        },
      };
    });
  };

  const handleSelectSponsor = (sponsor: SponsorDeal) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      return {
        ...prev,
        clubs: {
          ...prev.clubs,
          [c.id]: { ...c, sponsor },
        },
      };
    });
  };

  return (
    <div className="min-h-screen bg-[#0B1117] text-slate-100 flex">
      {/* Studio Sidebar (Desktop) */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0E151D] border-r border-white/10">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <ClubCrest crest={userClub.crest} shortName={userClub.shortName} size={38} />
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">ANSTOSS Studio</div>
            <div className="text-xs text-slate-400 truncate">{userClub.name}</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  playUiTick(gameState.audioEnabled);
                  setActiveTab(item.id);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600/18 text-emerald-300 font-semibold'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          <button
            type="button"
            onClick={() => setSaveModalOpen(true)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.05] transition-colors"
          >
            <Save className="w-4 h-4 text-slate-400" />
            Speichern & Laden
          </button>
          <button
            type="button"
            onClick={() => setGameState(null)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.05] transition-colors"
          >
            <Briefcase className="w-4 h-4 text-slate-500" />
            Karriere wechseln
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Studio Context Bar (3 clean zones) */}
        <header className="h-16 px-4 md:px-6 border-b border-white/10 bg-[#0E151D]/90 flex items-center justify-between gap-8 shrink-0">
          {/* Zone 1: Brand / Active Club */}
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-base font-bold text-white whitespace-nowrap shrink-0 lg:hidden">
              ANSTOSS Studio
            </span>
            <span className="hidden lg:inline text-sm font-semibold text-white whitespace-nowrap shrink-0">
              {userClub.name}
            </span>
          </div>

          {/* Zone 2: Concise Mobile Nav / Desktop Week Summary */}
          <div className="hidden md:flex items-center gap-4 text-xs text-slate-400 whitespace-nowrap">
            <span>{userClub.league}. Liga</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Saison {gameState.season} · {cal?.label}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                userClub.balance < 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {formatCompactEuro(userClub.balance)}
            </span>
          </div>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleAdvanceWeek}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {cal?.type === 'WINTERPAUSE' ? 'Woche abschließen' : 'Zum Spieltag'}
            </button>
          </div>
        </header>

        {/* Mobile Quick Nav */}
        <div className="lg:hidden flex items-center gap-1 overflow-x-auto px-4 py-2 border-b border-white/10 bg-[#0E151D]">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === item.id ? 'bg-emerald-600 text-white' : 'text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSaveModalOpen(true)}
            className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-300 whitespace-nowrap shrink-0"
          >
            Speichern
          </button>
        </div>

        {/* Active Workspace */}
        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'OVERVIEW' && (
            <DashboardView
              state={gameState}
              onNavigate={setActiveTab}
              onAdvanceWeek={handleAdvanceWeek}
            />
          )}
          {activeTab === 'TACTICS' && (
            <TacticsView state={gameState} onUpdateTactics={handleUpdateTactics} />
          )}
          {activeTab === 'SQUAD_TRAINING' && (
            <SquadTrainingView
              state={gameState}
              onUpdateSchedule={handleUpdateSchedule}
              onToggleTransferList={handleToggleTransferList}
              onRenewContract={handleRenewContract}
              onRenamePlayer={(playerId, firstName, lastName) => {
                setGameState((prev) => {
                  if (!prev || !prev.players[playerId]) return prev;
                  const next: GameState = {
                    ...prev,
                    players: {
                      ...prev.players,
                      [playerId]: {
                        ...prev.players[playerId],
                        firstName,
                        lastName,
                      },
                    },
                  };
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                });
              }}
            />
          )}
          {activeTab === 'YOUTH_ACADEMY' && (
            <YouthAcademyView
              state={gameState}
              onStartScoutingMission={(region) =>
                setGameState((prev) => (prev ? runScoutingMission(prev, region) : prev))
              }
              onBoostScouting={(id) =>
                setGameState((prev) => (prev ? boostProspectScouting(prev, id) : prev))
              }
              onSetScoutTarget={(id) =>
                setGameState((prev) => (prev ? setActiveScoutTarget(prev, id) : prev))
              }
              onPromoteProspect={(id) =>
                setGameState((prev) => (prev ? promoteYouthProspect(prev, id) : prev))
              }
              onReleaseProspect={(id) =>
                setGameState((prev) => (prev ? releaseYouthProspect(prev, id) : prev))
              }
              onNavigateFinances={() => setActiveTab('FINANCES')}
            />
          )}
          {activeTab === 'TRANSFERS' && (
            <TransfersView
              state={gameState}
              onCompleteTransfer={handleCompleteTransfer}
              onSellPlayer={handleSellPlayer}
            />
          )}
          {activeTab === 'FINANCES' && (
            <FinancesStadiumView
              state={gameState}
              onUpdateTicketPrices={handleUpdateTicketPrices}
              onStartStadiumUpgrade={handleStartStadiumUpgrade}
              onRepairTurf={handleRepairTurf}
              onLoanAction={handleLoanAction}
              onSelectSponsor={handleSelectSponsor}
            />
          )}
          {activeTab === 'COMPETITIONS' && <CompetitionsView state={gameState} />}
          {activeTab === 'CLUB_PRESS' && (
            <ClubPressView
              state={gameState}
              onBookTrainingCamp={(tier) => setGameState((prev) => (prev ? bookTrainingCamp(prev, tier) : prev))}
              onToggleAudio={() =>
                setGameState((prev) => (prev ? { ...prev, audioEnabled: !prev.audioEnabled } : prev))
              }
              onUpdateClubDetails={(clubId, updates) => {
                setGameState((prev) => {
                  if (!prev || !prev.clubs[clubId]) return prev;
                  const c = prev.clubs[clubId];
                  const next: GameState = {
                    ...prev,
                    clubs: {
                      ...prev.clubs,
                      [clubId]: {
                        ...c,
                        name: updates.name,
                        shortName: updates.shortName,
                        city: updates.city,
                        stadium: {
                          ...c.stadium,
                          name: updates.stadiumName,
                        },
                        crest: {
                          ...c.crest,
                          primaryColor: updates.primaryColor,
                          secondaryColor: updates.secondaryColor,
                          accentColor: updates.accentColor,
                          customLogoDataUrl:
                            updates.customLogoDataUrl === null
                              ? undefined
                              : updates.customLogoDataUrl ?? c.crest.customLogoDataUrl,
                        },
                      },
                    },
                  };
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                });
              }}
              onRenamePlayer={(playerId, firstName, lastName) => {
                setGameState((prev) => {
                  if (!prev || !prev.players[playerId]) return prev;
                  const next: GameState = {
                    ...prev,
                    players: {
                      ...prev.players,
                      [playerId]: {
                        ...prev.players[playerId],
                        firstName,
                        lastName,
                      },
                    },
                  };
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                });
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {gameState.pendingEvent && (
        <EventModal
          event={gameState.pendingEvent}
          onChoose={handleEventChoice}
          onClose={handleCloseEventModal}
        />
      )}

      {saveModalOpen && (
        <SaveLoadModal
          state={gameState}
          onClose={() => setSaveModalOpen(false)}
          onLoadState={(loaded) => {
            if (!loaded.youthAcademy) {
              loaded.youthAcademy = createInitialYouthAcademy(loaded.clubs[loaded.userClubId]);
            }
            setGameState(loaded);
            setActiveTab('OVERVIEW');
          }}
        />
      )}

      {gameState.phase === 'SEASON_END' && (
        <SeasonEndModal
          state={gameState}
          onStartNextSeason={(newClubId) => {
            const next = transitionToNextSeason(gameState, newClubId);
            saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
            setGameState(next);
            setActiveTab('OVERVIEW');
          }}
          onReturnToMenu={() => setGameState(null)}
        />
      )}
    </div>
  );
}
