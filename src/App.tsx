/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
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
import { DisciplinaryModal } from './components/DisciplinaryModal';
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
import { audioManager, playUiTick } from './engine/sound';
import { AUTO_SAVE_SLOT_ID, loadGameFromSlot, saveGameToSlot } from './engine/storage';
import { finalizePlayerPurchase, renewPlayerContract, sellUserPlayer } from './engine/transferEngine';
import {
  appendChronicleEntry,
  applyWeeklyEventChoice,
  bookTrainingCamp,
  postFinance,
  processWeeklyProgress,
  repairStadiumTurf,
  resolveDisciplinaryDecision,
  startPeripheryUpgrade,
} from './engine/weeklyEngine';
import {
  boostProspectScouting,
  createInitialYouthAcademy,
  promoteYouthProspect,
  releaseYouthProspect,
  runScoutingMission,
  setActiveScoutTarget,
} from './engine/youthEngine';
import {
  DisciplinaryCase,
  EventOption,
  GameState,
  PeripheryModuleKey,
  SponsorDeal,
  StudioTab,
  Tactics,
  WeeklySchedule,
} from './types/game';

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
  const [resolvedDisciplinary, setResolvedDisciplinary] = useState<{
    cCase: DisciplinaryCase;
    text: string;
  } | null>(null);
  const tacticsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!gameState) return;
    if (gameState.phase === 'OFFICE') {
      audioManager.playMusic('OFFICE');
    } else if (gameState.phase === 'MATCHDAY') {
      // MatchdayView manages PRE_MATCH intro and crowd ambience
    }
  }, [gameState?.phase]);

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
    if (gameState.pendingDisciplinary) return;
    playUiTick(gameState.audioEnabled);
    const progressed = processWeeklyProgress(gameState);

    if (progressed.phase === 'DISMISSED') {
      const dismissedState: GameState = {
        ...progressed,
        pendingEvent: null,
      };
      saveGameToSlot(dismissedState, AUTO_SAVE_SLOT_ID);
      setGameState(dismissedState);
      return;
    }

    const currentCal = progressed.calendar[progressed.weekIndex];

    // If Winterpause and pending event, keep weekIndex on winterpause so modal shows up
    if (currentCal?.type === 'WINTERPAUSE') {
      if (progressed.pendingEvent) {
        setGameState({
          ...progressed,
          phase: 'OFFICE',
        });
        return;
      }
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
    saveGameToSlot(nextState, AUTO_SAVE_SLOT_ID);
    setGameState(nextState);
    return responseText;
  };

  const handleCloseEventModal = () => {
    if (!gameState) return;
    const cal = gameState.calendar[gameState.weekIndex];
    const isWinterpause = cal && cal.type === 'WINTERPAUSE';
    if (isWinterpause) {
      const nextIdx = Math.min(gameState.calendar.length - 1, gameState.weekIndex + 1);
      const nextState: GameState = {
        ...gameState,
        weekIndex: nextIdx,
        phase: 'OFFICE',
        pendingEvent: null,
      };
      saveGameToSlot(nextState, AUTO_SAVE_SLOT_ID);
      setGameState(nextState);
      return;
    }
    const nextState: GameState = {
      ...gameState,
      phase: 'MATCHDAY',
      pendingEvent: null,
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

  const handleDisciplinaryResolve = (action: 'ACCEPT' | 'APPEAL' | 'PREVENTION'): string => {
    if (!gameState || !gameState.pendingDisciplinary) return '';
    const originalCase = gameState.pendingDisciplinary;
    const { nextState, resultText } = resolveDisciplinaryDecision(gameState, action);
    saveGameToSlot(nextState, AUTO_SAVE_SLOT_ID);
    setGameState(nextState);
    setResolvedDisciplinary({ cCase: originalCase, text: resultText });
    return resultText;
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
    setGameState((prev) => {
      if (!prev) return prev;
      const next: GameState = {
        ...prev,
        clubs: {
          ...prev.clubs,
          [prev.userClubId]: {
            ...prev.clubs[prev.userClubId],
            tactics,
          },
        },
      };
      if (tacticsDebounceRef.current) {
        clearTimeout(tacticsDebounceRef.current);
      }
      tacticsDebounceRef.current = setTimeout(() => {
        saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      }, 1000);
      return next;
    });
  };

  const handleUpdateSchedule = (trainingSchedule: WeeklySchedule) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = { ...prev, trainingSchedule };
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleToggleTransferList = (playerId: string, askingPrice?: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const p = prev.players[playerId];
      if (!p) return prev;
      const next: GameState = {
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
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleRenewContract = (playerId: string, newSalary: number, years: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = renewPlayerContract(prev, playerId, newSalary, years);
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleCompleteTransfer = (playerId: string, fee: number, salary: number, years: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = finalizePlayerPurchase(prev, playerId, fee, salary, years);
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleSellPlayer = (playerId: string, price: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = sellUserPlayer(prev, playerId, price);
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleUpdateTicketPrices = (standing: number, seated: number, vip: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      const next: GameState = {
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
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleStartStadiumUpgrade = (id: string, label: string, cost: number, weeks: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      if (c.balance < cost || c.stadium.activeUpgrade) return prev;
      const booked = postFinance(prev, {
        category: 'STADIUM_UPGRADE',
        amount: -cost,
        label: `Stadionausbau: ${label}`,
      });
      const updatedClub = booked.clubs[booked.userClubId];
      const next: GameState = {
        ...booked,
        clubs: {
          ...booked.clubs,
          [updatedClub.id]: {
            ...updatedClub,
            stadium: {
              ...updatedClub.stadium,
              activeUpgrade: { id, label, weeksRemaining: weeks, totalWeeks: weeks },
            },
          },
        },
      };
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleRepairTurf = () => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = repairStadiumTurf(prev);
      if (next === prev) return prev;
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleStartPeripheryUpgrade = (module: PeripheryModuleKey) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const next = startPeripheryUpgrade(prev, module);
      if (next === prev) return prev;
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleLoanAction = (amount: number) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      const booked = postFinance(prev, {
        category: 'CREDIT',
        amount,
        label:
          amount > 0
            ? `Kreditaufnahme (+${formatCompactEuro(amount)})`
            : `Kredittilgung (-${formatCompactEuro(Math.abs(amount))})`,
      });
      const updatedClub = booked.clubs[booked.userClubId];
      const next: GameState = {
        ...booked,
        clubs: {
          ...booked.clubs,
          [updatedClub.id]: {
            ...updatedClub,
            loanDebt: Math.max(0, updatedClub.loanDebt + amount),
          },
        },
      };
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
    });
  };

  const handleSelectSponsor = (sponsor: SponsorDeal) => {
    setGameState((prev) => {
      if (!prev) return prev;
      const c = prev.clubs[prev.userClubId];
      const nextOffers = (prev.sponsorOffers ?? []).filter((s) => s.id !== sponsor.id);
      const next: GameState = {
        ...prev,
        clubs: {
          ...prev.clubs,
          [c.id]: { ...c, sponsor },
        },
        sponsorOffers: nextOffers,
      };
      saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
      return next;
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
                setGameState((prev) => {
                  if (!prev) return prev;
                  const next = runScoutingMission(prev, region);
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                })
              }
              onBoostScouting={(id) =>
                setGameState((prev) => {
                  if (!prev) return prev;
                  const next = boostProspectScouting(prev, id);
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                })
              }
              onSetScoutTarget={(id) =>
                setGameState((prev) => {
                  if (!prev) return prev;
                  const next = setActiveScoutTarget(prev, id);
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                })
              }
              onPromoteProspect={(id) =>
                setGameState((prev) => {
                  if (!prev) return prev;
                  const next = promoteYouthProspect(prev, id);
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                })
              }
              onReleaseProspect={(id) =>
                setGameState((prev) => {
                  if (!prev) return prev;
                  const next = releaseYouthProspect(prev, id);
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                })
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
              onStartPeripheryUpgrade={handleStartPeripheryUpgrade}
              onLoanAction={handleLoanAction}
              onSelectSponsor={handleSelectSponsor}
            />
          )}
          {activeTab === 'COMPETITIONS' && <CompetitionsView state={gameState} />}
          {activeTab === 'CLUB_PRESS' && (
            <ClubPressView
              key={`club_press_${gameState.userClubId}_${gameState.lastSavedAt ?? ''}`}
              state={gameState}
              onBookTrainingCamp={(tier) =>
                setGameState((prev) => {
                  if (!prev) return prev;
                  const next = bookTrainingCamp(prev, tier);
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                })
              }
              onToggleAudio={() => {
                const nextMuted = audioManager.toggleMute();
                setGameState((prev) => {
                  if (!prev) return prev;
                  const next = { ...prev, audioEnabled: !nextMuted };
                  saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
                  return next;
                });
              }}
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
      {(gameState.pendingDisciplinary || resolvedDisciplinary) && (
        <DisciplinaryModal
          cCase={gameState.pendingDisciplinary ?? resolvedDisciplinary!.cCase}
          resolutionTextProp={resolvedDisciplinary?.text ?? null}
          onResolve={handleDisciplinaryResolve}
          onClose={() => setResolvedDisciplinary(null)}
        />
      )}

      {gameState.pendingEvent && !gameState.pendingDisciplinary && !resolvedDisciplinary && (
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

      {(gameState.phase === 'SEASON_END' || gameState.phase === 'DISMISSED') && (
        <SeasonEndModal
          state={gameState}
          onStartNextSeason={(newClubId) => {
            const next = transitionToNextSeason(gameState, newClubId);
            saveGameToSlot(next, AUTO_SAVE_SLOT_ID);
            setGameState(next);
            setActiveTab('OVERVIEW');
          }}
          onAcceptMidSeasonJob={(clubId) => {
            const newClub = gameState.clubs[clubId];
            const currentWeek = gameState.calendar[gameState.weekIndex]?.week ?? gameState.weekIndex + 1;
            const next: GameState = {
              ...gameState,
              userClubId: clubId,
              phase: 'OFFICE',
              manager: {
                ...gameState.manager,
                fired: false,
                boardConfidence: 50,
              },
              chronicle: appendChronicleEntry(gameState.chronicle, {
                id: `chr_job_s${gameState.season}_w${currentWeek}_${clubId}`,
                season: gameState.season,
                week: currentWeek,
                type: 'MILESTONE',
                title: `Neuanfang bei ${newClub?.name ?? clubId}`,
                description: `${gameState.manager.name} übernimmt mitten in der Saison das Traineramt.`,
              }),
            };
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
