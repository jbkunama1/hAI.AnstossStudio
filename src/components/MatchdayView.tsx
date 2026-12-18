import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Pause, Play, RefreshCw } from 'lucide-react';
import { getPlayerName } from '../data/database';
import { calculateCrowdIntensity } from '../engine/crowdAudio';
import {
  HalftimeSpeechType,
  LiveMatchSession,
  applyHalftimeSpeech,
  fastForwardMatchToEnd,
  initLiveMatchday,
  stepLiveMatchMinute,
} from '../engine/matchEngine';
import { computeLeagueTable } from '../engine/seasonEngine';
import { audioManager } from '../engine/sound';
import { EFFORT_LABELS, MENTALITY_LABELS, isPlayerAvailable } from '../engine/tactics';
import { EffortLevel, GameState, MatchEventLog, Mentality, Player } from '../types/game';
import { ClubCrest } from './ClubCrest';

interface MatchdayViewProps {
  state: GameState;
  onFinishMatchday: (session: LiveMatchSession) => void;
  onMatchEvent?: (event: MatchEventLog, session: LiveMatchSession) => void;
}

const SPEECH_OPTIONS: { type: HalftimeSpeechType; title: string; desc: string }[] = [
  { type: 'ENCOURAGE', title: 'Kopf hoch & weiter!', desc: 'Stärkt Moral und Einsatzbereitschaft für die 2. Hälfte.' },
  { type: 'ANALYZE', title: 'Ruhig & taktisch diszipliniert', desc: 'Stabilisiert Abwehrreihe und Mittelfeldordnung.' },
  { type: 'HAIRDRYER', title: 'Kabinenpredigt!', desc: 'Lautstarker Weckruf – ideal bei Rückstand oder Schlafmützigkeit.' },
  { type: 'PRAISE', title: 'Klasse Leistung – weiter so!', desc: 'Hält bei Führung die Spannung hoch und beflügelt das Team.' },
  { type: 'FIRE_STRIKERS', title: 'Stürmer wachrütteln!', desc: 'Fokus auf schnelleren Abschluss und Strafraumpräsenz.' },
];

export const MatchdayView: React.FC<MatchdayViewProps> = ({
  state,
  onFinishMatchday,
  onMatchEvent,
}) => {
  const [session, setSession] = useState<LiveMatchSession>(() => initLiveMatchday(state));
  const [speed, setSpeed] = useState<0 | 1 | 2 | 4>(1); // 0 = paused
  const [rightTab, setRightTab] = useState<'CONF' | 'BLITZ'>('CONF');
  const [leftTab, setLeftTab] = useState<'TICKER' | 'MOMENTUM'>('TICKER');
  const [subOutSlotIdx, setSubOutSlotIdx] = useState<number | null>(null);
  const lastAudioEventCountRef = useRef<number>(session.events.length);

  const userClub = state.clubs[state.userClubId];
  const homeClub = session.homeClubId ? state.clubs[session.homeClubId] : null;
  const awayClub = session.awayClubId ? state.clubs[session.awayClubId] : null;
  const maxSubs = session.minute > 90 ? 4 : 3;

  const homeCapacity = homeClub
    ? homeClub.stadium.standingCapacity + homeClub.stadium.seatedCapacity + homeClub.stadium.vipCapacity
    : userClub.stadium.standingCapacity + userClub.stadium.seatedCapacity + userClub.stadium.vipCapacity;
  const isGhostMatch =
    session.attendanceDetails?.sanctionApplied === 'GHOST_MATCH' || session.attendance <= 0;

  const crowdMetrics = useMemo(
    () =>
      calculateCrowdIntensity({
        attendance: session.attendance,
        stadiumCapacity: homeCapacity,
        userSide: session.userSide,
        homeGoals: session.homeGoals,
        awayGoals: session.awayGoals,
        minute: session.minute,
        fanSatisfaction: homeClub?.fanSatisfaction ?? userClub.fanSatisfaction ?? 65,
        isGhostMatch,
        isEvening: session.isEvening,
        boardConfidence: state.manager.boardConfidence,
      }),
    [
      session.attendance,
      homeCapacity,
      session.userSide,
      session.homeGoals,
      session.awayGoals,
      session.minute,
      homeClub?.fanSatisfaction,
      userClub.fanSatisfaction,
      isGhostMatch,
      session.isEvening,
      state.manager.boardConfidence,
    ]
  );

  // Sync external audioEnabled & manage Matchday Intro / Crowd Ambience lifecycle
  useEffect(() => {
    audioManager.syncExternalEnabled(state.audioEnabled);
  }, [state.audioEnabled]);

  useEffect(() => {
    if (session.phase === 'PRE_MATCH') {
      audioManager.playMusic('MATCHDAY_INTRO');
      audioManager.stopCrowdAmbience();
    } else if (session.phase === 'FULLTIME') {
      audioManager.stopMusic();
      audioManager.stopCrowdAmbience();
    } else {
      audioManager.stopMusic();
      audioManager.startCrowdAmbience(crowdMetrics);
    }
  }, [session.phase]);

  useEffect(() => {
    if (session.phase !== 'PRE_MATCH' && session.phase !== 'FULLTIME') {
      audioManager.updateCrowdMetrics(crowdMetrics);
    }
  }, [crowdMetrics, session.phase]);

  useEffect(() => {
    audioManager.setCrowdSpeedAttenuation(speed === 4);
  }, [speed]);

  useEffect(() => {
    return () => {
      audioManager.stopCrowdAmbience();
      audioManager.stopMusic();
    };
  }, []);

  // Process newly added match events via onMatchEvent audio hook
  useEffect(() => {
    if (session.events.length <= lastAudioEventCountRef.current) {
      return;
    }
    const newEvents = session.events.slice(lastAudioEventCountRef.current);
    lastAudioEventCountRef.current = session.events.length;

    const isFastForwardBatch = newEvents.length > 6;
    const eventsToProcess = isFastForwardBatch
      ? newEvents.filter((e) => e.type === 'FULLTIME').slice(-1)
      : newEvents;

    eventsToProcess.forEach((ev) => {
      onMatchEvent?.(ev, session);
      audioManager.handleMatchEvent(ev, {
        userSide: session.userSide,
        attendance: session.attendance,
        stadiumCapacity: homeCapacity,
        homeGoals: session.homeGoals,
        awayGoals: session.awayGoals,
        fanSatisfaction: homeClub?.fanSatisfaction ?? userClub.fanSatisfaction ?? 65,
        boardConfidence: state.manager.boardConfidence,
        isGhostMatch,
        speed,
        isFastForward: isFastForwardBatch,
        inPenaltyShootout: session.phase === 'PENALTIES',
      });
    });
  }, [
    session,
    onMatchEvent,
    homeCapacity,
    homeClub?.fanSatisfaction,
    userClub.fanSatisfaction,
    state.manager.boardConfidence,
    isGhostMatch,
    speed,
  ]);

  // Live ticker interval
  useEffect(() => {
    if (
      speed === 0 ||
      session.phase === 'PRE_MATCH' ||
      session.phase === 'HALFTIME' ||
      session.phase === 'FULLTIME'
    ) {
      return;
    }

    const delay = speed === 4 ? 110 : speed === 2 ? 240 : 480;
    const timer = window.setInterval(() => {
      setSession((prev) => {
        if (prev.phase === 'HALFTIME' || prev.phase === 'FULLTIME') return prev;
        return stepLiveMatchMinute(prev, state);
      });
    }, delay);

    return () => window.clearInterval(timer);
  }, [speed, session.phase, state]);

  const handleKickoff = () => {
    audioManager.unlock();
    audioManager.stopMusic();
    if (state.audioEnabled) {
      audioManager.playWhistle(false);
    }
    setSession((prev) => ({
      ...prev,
      phase: 'FIRST_HALF',
    }));
    if (speed === 0) setSpeed(1);
  };

  const handleFastForward = () => {
    audioManager.unlock();
    audioManager.setCrowdSpeedAttenuation(true);
    setSpeed(0);
    setSession((prev) => fastForwardMatchToEnd(prev, state));
  };

  const handleSpeech = (speech: HalftimeSpeechType) => {
    audioManager.unlock();
    if (state.audioEnabled) {
      audioManager.playWhistle(false);
    }
    setSession((prev) => applyHalftimeSpeech(prev, speech));
  };

  const handleSubstitution = (inPlayer: Player) => {
    if (subOutSlotIdx === null || session.userSubsUsed >= maxSubs) return;
    const outId = session.userLineupIds[subOutSlotIdx];
    const outPlayer = outId ? state.players[outId] : undefined;
    const nextLineup = [...session.userLineupIds];
    nextLineup[subOutSlotIdx] = inPlayer.id;

    setSession((prev) => ({
      ...prev,
      userLineupIds: nextLineup,
      userSubsUsed: prev.userSubsUsed + 1,
      userSubbedOutIds: outId ? [...prev.userSubbedOutIds, outId] : prev.userSubbedOutIds,
      events: [
        ...prev.events,
        {
          id: `ev_sub_${prev.minute}_${Date.now()}`,
          minute: prev.minute,
          type: 'SUB',
          teamSide: prev.userSide ?? 'NEUTRAL',
          text: outPlayer
            ? `Wechsel bei ${userClub.shortName}: ${getPlayerName(inPlayer)} kommt für ${getPlayerName(outPlayer)}.`
            : `Verletzungswechsel bei ${userClub.shortName}: ${getPlayerName(inPlayer)} rückt für den verletzten Mitspieler ins Team.`,
        },
      ],
    }));
    setSubOutSlotIdx(null);
  };

  // Bench players available for live substitution
  const benchPlayers = useMemo(() => {
    const onPitch = new Set(session.userLineupIds.filter((id): id is string => Boolean(id)));
    const unavailable = new Set([
      ...session.userSubbedOutIds,
      ...(session.userInjuredIds ?? []),
      ...session.userRedCardedIds,
    ]);
    return Object.values(state.players)
      .filter(
        (p) =>
          p.clubId === userClub.id &&
          !onPitch.has(p.id) &&
          !unavailable.has(p.id) &&
          isPlayerAvailable(p)
      )
      .sort((a, b) => b.strength - a.strength);
  }, [
    state.players,
    userClub.id,
    session.userLineupIds,
    session.userSubbedOutIds,
    session.userInjuredIds,
    session.userRedCardedIds,
  ]);

  // Live Blitztabelle merging current live scores with season fixtures
  const blitzTable = useMemo(() => {
    const cal = state.calendar[state.weekIndex];
    if (cal?.type !== 'LIGA') return [];
    const baseFixtures = userClub.league === 1 ? [...state.fixturesL1] : [...state.fixturesL2];

    const liveFixtures = baseFixtures.map((f) => {
      if (f.id === session.userFixtureId) {
        return { ...f, played: true, homeGoals: session.homeGoals, awayGoals: session.awayGoals };
      }
      const conf = session.conference.find((c) => c.fixtureId === f.id);
      if (conf) {
        return { ...f, played: true, homeGoals: conf.homeGoals, awayGoals: conf.awayGoals };
      }
      return f;
    });
    return computeLeagueTable(state.clubs, liveFixtures, userClub.league === 2 ? 2 : 1);
  }, [state, userClub.league, session.userFixtureId, session.homeGoals, session.awayGoals, session.conference]);

  return (
    <div className="min-h-screen bg-[#0B1117] text-slate-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Scoreboard Bar */}
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs font-medium text-emerald-400">
              {session.competitionLabel}
              {session.attendance > 0 && (
                <span className="text-slate-400 font-normal">
                  {' '}
                  · {session.attendance.toLocaleString('de-DE')} Zuschauer
                </span>
              )}
              {session.isEvening && (
                <span className="text-amber-300 font-normal">
                  {' '}
                  · Abendspiel (Flutlicht {session.floodlightLevel ?? 1}/3)
                </span>
              )}
              {session.turfCondition !== undefined && session.turfCondition < 70 && (
                <span className="text-amber-400 font-normal">
                  {' '}
                  · Rasen {session.turfCondition}%
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {session.phase === 'PRE_MATCH' ? (
                <button
                  type="button"
                  onClick={handleKickoff}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                >
                  <Play className="w-4 h-4" />
                  Anpfiff
                </button>
              ) : session.phase === 'FULLTIME' ? (
                <button
                  type="button"
                  onClick={() => onFinishMatchday(session)}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                >
                  Spieltag abschließen & zurück ins Büro
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setSpeed((s) => (s === 0 ? 1 : 0))}
                    className="p-2 rounded-lg bg-[#0B1117] border border-white/12 text-slate-200 hover:text-white"
                    aria-label={speed === 0 ? 'Fortsetzen' : 'Pause'}
                  >
                    {speed === 0 ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  {([1, 2, 4] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setSpeed(spd)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors ${
                        speed === spd
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#0B1117] border border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleFastForward}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    Bis Abpfiff
                  </button>
                </>
              )}
            </div>
          </div>

          {homeClub && awayClub ? (
            <div className="mt-5 grid grid-cols-3 items-center gap-4">
              <div className="flex items-center justify-end gap-3 text-right">
                <div className="min-w-0">
                  <div className="text-base md:text-xl font-bold text-white truncate">{homeClub.name}</div>
                  <div className="text-xs text-slate-400">{session.userSide === 'HOME' ? 'Ihr Verein' : 'Heim'}</div>
                </div>
                <ClubCrest crest={homeClub.crest} shortName={homeClub.shortName} size={48} />
              </div>

              <div className="text-center">
                <div className="text-3xl md:text-5xl font-bold font-mono tabular-nums text-white tracking-tight">
                  {session.homeGoals} : {session.awayGoals}
                </div>
                <div className="text-xs font-mono tabular-nums text-emerald-400 font-semibold mt-1">
                  {session.phase === 'PRE_MATCH'
                    ? 'Vor Anpfiff'
                    : session.phase === 'HALFTIME'
                    ? 'Halbzeit (45’)'
                    : session.phase === 'FULLTIME'
                    ? session.decidedByPenalties
                      ? `Endstand n.E. (${session.penaltyScore})`
                      : `Schlusspfiff (${session.minute}’)`
                    : `${session.minute}. Minute`}
                </div>
              </div>

              <div className="flex items-center justify-start gap-3 text-left">
                <ClubCrest crest={awayClub.crest} shortName={awayClub.shortName} size={48} />
                <div className="min-w-0">
                  <div className="text-base md:text-xl font-bold text-white truncate">{awayClub.name}</div>
                  <div className="text-xs text-slate-400">{session.userSide === 'AWAY' ? 'Ihr Verein' : 'Gast'}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 py-3 text-center">
              <div className="text-lg font-bold text-white">Konferenz-Spieltag (Minute {session.minute}’)</div>
              <p className="text-xs text-slate-400">Ihr Verein hat in dieser Runde spielfrei.</p>
            </div>
          )}
        </div>

        {/* Main Split: Live Ticker + Stats (Left) & Conference + Blitztabelle (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Live Ticker & Stats */}
          <div className="lg:col-span-7 space-y-5">
            {session.userFixtureId && (
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-4 grid grid-cols-4 gap-3 text-center text-xs tabular-nums">
                <div>
                  <div className="text-slate-400">Ballbesitz</div>
                  <div className="font-mono font-bold text-white mt-0.5">
                    {session.stats.homePossession}% : {100 - session.stats.homePossession}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Torschüsse</div>
                  <div className="font-mono font-bold text-white mt-0.5">
                    {session.stats.homeShots} : {session.stats.awayShots}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Ecken</div>
                  <div className="font-mono font-bold text-white mt-0.5">
                    {session.stats.homeCorners} : {session.stats.awayCorners}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Karten (G/R)</div>
                  <div className="font-mono font-bold text-white mt-0.5">
                    {session.stats.homeYellows}/{session.stats.homeReds} : {session.stats.awayYellows}/
                    {session.stats.awayReds}
                  </div>
                </div>
              </div>
            )}

            <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-sm font-semibold text-white">Spielverlauf & Analyse</h2>
                <div className="flex gap-1 bg-[#0B1117] p-0.5 rounded-lg border border-white/10">
                  <button
                    type="button"
                    onClick={() => setLeftTab('TICKER')}
                    className={`px-3 py-1 rounded text-xs font-medium ${
                      leftTab === 'TICKER' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    Live-Ticker
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('MOMENTUM')}
                    className={`px-3 py-1 rounded text-xs font-medium ${
                      leftTab === 'MOMENTUM' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    Momentum-Kurve
                  </button>
                </div>
              </div>

              {leftTab === 'TICKER' ? (
                <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                  {[...session.events].reverse().map((ev) => {
                    const isGoal = ev.type === 'GOAL';
                    const isRed = ev.type === 'RED';
                    const isYellow = ev.type === 'YELLOW';
                    const isInjury = ev.type === 'INJURY';
                    const isIncident = ev.type === 'FAN_INCIDENT';
                    return (
                      <div
                        key={ev.id}
                        className={`p-3 rounded-lg border text-xs leading-relaxed flex gap-3 ${
                          isGoal
                            ? ev.teamSide === session.userSide
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-white font-semibold'
                              : 'bg-red-500/12 border-red-500/40 text-red-100 font-semibold'
                            : isIncident
                            ? 'bg-red-950/60 border-red-500/60 text-red-100 font-semibold shadow-sm'
                            : isRed
                            ? 'bg-red-500/10 border-red-500/30 text-red-200'
                            : isInjury
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-100'
                            : isYellow
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-100'
                            : 'bg-[#0B1117]/70 border-white/8 text-slate-300'
                        }`}
                      >
                        <span
                          className={`font-mono tabular-nums font-bold shrink-0 w-9 ${
                            isIncident ? 'text-red-400' : 'text-emerald-400'
                          }`}
                        >
                          {ev.minute}’
                        </span>
                        <span>{ev.text}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-4 py-2">
                  <div className="text-xs text-slate-400">
                    Druck- und Momentum-Verlauf (Heimvorteil oben, Auswärtsdruck unten):
                  </div>
                  <div className="relative w-full h-48 bg-[#0B1117] rounded-lg border border-white/10 p-3 flex flex-col justify-between overflow-hidden">
                    <svg viewBox="0 0 300 120" preserveAspectRatio="none" className="w-full h-full">
                      <line x1="0" y1="60" x2="300" y2="60" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="3 3" opacity="0.2" />
                      {session.momentumTimeline && session.momentumTimeline.length > 1 && (
                        <path
                          d={`M 0 60 ` + session.momentumTimeline.map((m, idx) => {
                            const x = (idx / Math.max(1, session.momentumTimeline.length - 1)) * 300;
                            const y = 60 - m * 50;
                            return `L ${x} ${y}`;
                          }).join(' ') + ` L 300 60 L 0 60`}
                          fill="rgba(16, 185, 129, 0.15)"
                        />
                      )}
                      {session.momentumTimeline && session.momentumTimeline.length > 1 && (
                        <path
                          d={session.momentumTimeline.map((m, idx) => {
                            const x = (idx / Math.max(1, session.momentumTimeline.length - 1)) * 300;
                            const y = 60 - m * 50;
                            return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
                          }).join(' ')}
                          fill="none"
                          stroke="#10B981"
                          strokeWidth="2"
                        />
                      )}
                    </svg>
                    <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                      <span>0’</span>
                      <span>45’</span>
                      <span>90’+</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-[#0B1117] border border-white/8">
                      <div className="text-slate-400 text-[11px]">Taktische Überlegenheit</div>
                      <div className="text-sm font-bold font-mono text-emerald-400 mt-0.5">
                        {session.stats.homePossession >= 52 ? 'Heimmannschaft dominant' : session.stats.homePossession <= 48 ? 'Gäste im Vorteil' : 'Ausgeglichen'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-[#0B1117] border border-white/8">
                      <div className="text-slate-400 text-[11px]">Chancenverhältnis</div>
                      <div className="text-sm font-bold font-mono text-white mt-0.5">
                        {session.stats.homeShots} : {session.stats.awayShots} Schüsse
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Live Tactics & Substitutions */}
            {session.userFixtureId && session.userTactics && session.phase !== 'FULLTIME' && (
              <div className="bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">
                    Seitenlinie: Taktik & Wechsel ({session.userSubsUsed}/{maxSubs})
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={session.userTactics.mentality}
                      onChange={(e) =>
                        setSession((prev) =>
                          prev.userTactics
                            ? { ...prev, userTactics: { ...prev.userTactics, mentality: e.target.value as Mentality } }
                            : prev
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#0B1117] border border-white/12 text-xs text-white"
                    >
                      {(Object.keys(MENTALITY_LABELS) as Mentality[]).map((m) => (
                        <option key={m} value={m}>
                          {MENTALITY_LABELS[m].label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={session.userTactics.effort}
                      onChange={(e) =>
                        setSession((prev) =>
                          prev.userTactics
                            ? { ...prev, userTactics: { ...prev.userTactics, effort: e.target.value as EffortLevel } }
                            : prev
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#0B1117] border border-white/12 text-xs text-white"
                    >
                      {(Object.keys(EFFORT_LABELS) as EffortLevel[]).map((eff) => (
                        <option key={eff} value={eff}>
                          {EFFORT_LABELS[eff].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {session.userSubsUsed < maxSubs && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/8">
                    <div>
                      <div className="text-xs text-slate-400 mb-2">
                        1. Spieler auf dem Feld auswechseln:
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                        {session.userLineupIds.map((pid, idx) => {
                          const p = pid ? state.players[pid] : null;
                          const isOutSelected = subOutSlotIdx === idx;
                          if (!p) {
                            return (
                              <button
                                key={`empty_slot_${idx}`}
                                type="button"
                                onClick={() => setSubOutSlotIdx(isOutSelected ? null : idx)}
                                className={`w-full px-2.5 py-1.5 rounded text-xs flex justify-between text-left ${
                                  isOutSelected
                                    ? 'bg-amber-500/25 border border-amber-400 text-white'
                                    : 'bg-red-500/12 border border-red-500/30 text-amber-200 hover:text-white'
                                }`}
                              >
                                <span>Position #{idx + 1} · Verletzter Ausfall</span>
                                <span className="font-mono text-[11px] text-amber-300">Frei</span>
                              </button>
                            );
                          }
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => setSubOutSlotIdx(isOutSelected ? null : idx)}
                              className={`w-full px-2.5 py-1.5 rounded text-xs flex justify-between text-left ${
                                isOutSelected
                                  ? 'bg-amber-500/20 border border-amber-400 text-white'
                                  : 'bg-[#0B1117] text-slate-300 hover:text-white'
                              }`}
                            >
                              <span>
                                {p.position} · {getPlayerName(p)}
                              </span>
                              <span className="font-mono tabular-nums text-emerald-400">{p.strength}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-slate-400 mb-2">
                        2. Einwechselspieler wählen:
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                        {benchPlayers.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={subOutSlotIdx === null}
                            onClick={() => handleSubstitution(p)}
                            className="w-full px-2.5 py-1.5 rounded text-xs flex justify-between text-left bg-[#0B1117] text-slate-300 hover:bg-emerald-500/15 hover:text-white disabled:opacity-45"
                          >
                            <span className="flex items-center gap-1.5">
                              <RefreshCw className="w-3 h-3 text-emerald-400" />
                              {p.position} · {getPlayerName(p)}
                            </span>
                            <span className="font-mono tabular-nums text-emerald-400">
                              {p.strength} (Fr {p.freshness}%)
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Conference & Blitztabelle */}
          <div className="lg:col-span-5 bg-[#131B24] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-sm font-semibold text-white">Konferenz & Blitztabelle</h2>
              <div className="flex gap-1 bg-[#0B1117] p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setRightTab('CONF')}
                  className={`px-3 py-1 rounded text-xs font-medium ${
                    rightTab === 'CONF' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  Konferenz ({session.conference.length})
                </button>
                {blitzTable.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRightTab('BLITZ')}
                    className={`px-3 py-1 rounded text-xs font-medium ${
                      rightTab === 'BLITZ' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    Blitztabelle
                  </button>
                )}
              </div>
            </div>

            {rightTab === 'CONF' ? (
              <div className="divide-y divide-white/8 max-h-[520px] overflow-y-auto pr-1">
                {session.conference.map((cm) => (
                  <div
                    key={cm.fixtureId}
                    className={`py-2.5 px-2 rounded transition-colors ${
                      cm.justScoredSide ? 'bg-emerald-500/15' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-200 truncate flex-1 text-right">{cm.homeName}</span>
                      <span className="font-mono tabular-nums font-bold text-white px-2.5 py-0.5 rounded bg-[#0B1117] border border-white/10">
                        {cm.homeGoals} : {cm.awayGoals}
                      </span>
                      <span className="text-slate-200 truncate flex-1 text-left">{cm.awayName}</span>
                    </div>
                    {cm.lastScorerText && (
                      <div className="text-[11px] text-emerald-400 text-center mt-1">{cm.lastScorerText}</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="max-h-[520px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-400 border-b border-white/8">
                      <th className="py-1.5 text-left font-medium">#</th>
                      <th className="py-1.5 text-left font-medium">Verein</th>
                      <th className="py-1.5 text-right font-medium">Diff</th>
                      <th className="py-1.5 text-right font-medium">Pkt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {blitzTable.map((r, i) => (
                      <tr
                        key={r.clubId}
                        className={r.clubId === userClub.id ? 'bg-emerald-500/15 text-white font-semibold' : 'text-slate-300'}
                      >
                        <td className="py-1.5 font-mono tabular-nums">{i + 1}</td>
                        <td className="py-1.5 truncate max-w-[160px]">{r.clubName}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums">
                          {r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums font-bold">{r.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Halftime Speech Overlay */}
      {session.phase === 'HALFTIME' && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div>
              <div className="text-xs font-medium text-emerald-400">Halbzeitpause (45’)</div>
              <h2 className="text-2xl font-bold text-white mt-0.5">
                Kabinenansprache · Zwischenstand {session.homeGoals}:{session.awayGoals}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Wählen Sie den passenden Tonfall für die zweiten 45 Minuten.
              </p>
            </div>

            <div className="space-y-2">
              {SPEECH_OPTIONS.map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => handleSpeech(opt.type)}
                  className="w-full p-3.5 rounded-lg bg-[#0B1117] border border-white/12 hover:border-emerald-500 text-left transition-colors"
                >
                  <div className="text-sm font-semibold text-white">{opt.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
