import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, BookOpen, Check, Play, RotateCcw, Sliders, Upload, Volume2, VolumeX } from 'lucide-react';
import { processLogoUpload } from '../engine/imageUtils';
import { AudioSettings, audioManager } from '../engine/sound';
import { ChronicleEntryType, Club, GameState } from '../types/game';
import { ClubCrest } from './ClubCrest';

interface ClubPressViewProps {
  state: GameState;
  onBookTrainingCamp: (tier: 'regional' | 'south') => void;
  onToggleAudio: () => void;
  onUpdateClubDetails: (
    clubId: string,
    updates: {
      name: string;
      shortName: string;
      city: string;
      stadiumName: string;
      primaryColor: string;
      secondaryColor: string;
      accentColor: string;
      customLogoDataUrl?: string | null;
    }
  ) => void;
  onRenamePlayer: (playerId: string, firstName: string, lastName: string) => void;
}

export const ClubPressView: React.FC<ClubPressViewProps> = ({
  state,
  onBookTrainingCamp,
  onToggleAudio,
  onUpdateClubDetails,
  onRenamePlayer,
}) => {
  const [subTab, setSubTab] = useState<'EDITOR' | 'ARCHIVE' | 'AUDIO'>('EDITOR');
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => audioManager.getSettings());
  const [chronicleFilter, setChronicleFilter] = useState<'ALL' | 'MILESTONE' | 'EVENT' | 'STADIUM_TROPHY'>('ALL');
  const [selectedClubId, setSelectedClubId] = useState<string>(state.userClubId);
  const [leagueFilter, setLeagueFilter] = useState<1 | 2>(
    state.clubs[state.userClubId]?.league === 2 ? 2 : 1
  );

  useEffect(() => {
    return audioManager.subscribe(() => {
      setAudioSettings(audioManager.getSettings());
    });
  }, []);

  const selectedClub: Club = state.clubs[selectedClubId] ?? state.clubs[state.userClubId];

  useEffect(() => {
    setClubName(selectedClub.name);
    setShortName(selectedClub.shortName);
    setCity(selectedClub.city);
    setStadiumName(selectedClub.stadium.name);
    setPrimaryColor(selectedClub.crest.primaryColor);
    setSecondaryColor(selectedClub.crest.secondaryColor);
    setAccentColor(selectedClub.crest.accentColor);
    setCustomLogo(selectedClub.crest.customLogoDataUrl);
  }, [selectedClubId, selectedClub]);

  const [clubName, setClubName] = useState(selectedClub.name);
  const [shortName, setShortName] = useState(selectedClub.shortName);
  const [city, setCity] = useState(selectedClub.city);
  const [stadiumName, setStadiumName] = useState(selectedClub.stadium.name);
  const [primaryColor, setPrimaryColor] = useState(selectedClub.crest.primaryColor);
  const [secondaryColor, setSecondaryColor] = useState(selectedClub.crest.secondaryColor);
  const [accentColor, setAccentColor] = useState(selectedClub.crest.accentColor);
  const [customLogo, setCustomLogo] = useState<string | undefined>(selectedClub.crest.customLogoDataUrl);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [playerDrafts, setPlayerDrafts] = useState<Record<string, { firstName: string; lastName: string }>>({});
  const logoInputRef = useRef<HTMLInputElement>(null);

  const club = state.clubs[state.userClubId];
  const m = state.manager;
  const cal = state.calendar[state.weekIndex];
  const isWinterBreak = cal?.type === 'WINTERPAUSE';

  const editableClubs = useMemo(
    () =>
      Object.values(state.clubs)
        .filter((c) => c.league === leagueFilter)
        .sort((a, b) => (a.id === state.userClubId ? -1 : b.id === state.userClubId ? 1 : a.name.localeCompare(b.name))),
    [state.clubs, leagueFilter, state.userClubId]
  );

  const selectedClubPlayers = useMemo(() => {
    const posOrder = ['TW', 'IV', 'LV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];
    return Object.values(state.players)
      .filter((p) => p.clubId === selectedClub.id)
      .sort((a, b) => posOrder.indexOf(a.position) - posOrder.indexOf(b.position) || b.strength - a.strength);
  }, [state.players, selectedClub.id]);

  const filteredChronicle = useMemo(() => {
    const entries = state.chronicle ?? [];
    if (chronicleFilter === 'ALL') return entries;
    if (chronicleFilter === 'MILESTONE') return entries.filter((e) => e.type === 'MILESTONE');
    if (chronicleFilter === 'EVENT') return entries.filter((e) => e.type === 'EVENT');
    return entries.filter((e) => e.type === 'STADIUM' || e.type === 'TROPHY' || e.type === 'TRANSFER');
  }, [state.chronicle, chronicleFilter]);

  const chronicleTypeLabel = (type: ChronicleEntryType) => {
    switch (type) {
      case 'MILESTONE':
        return 'Meilenstein';
      case 'EVENT':
        return 'Ereignis';
      case 'TROPHY':
        return 'Titel & Saison';
      case 'STADIUM':
        return 'Stadion';
      case 'TRANSFER':
        return 'Transfer';
    }
  };

  const selectClubForEdit = (c: Club) => {
    setSelectedClubId(c.id);
    setClubName(c.name);
    setShortName(c.shortName);
    setCity(c.city);
    setStadiumName(c.stadium.name);
    setPrimaryColor(c.crest.primaryColor);
    setSecondaryColor(c.crest.secondaryColor);
    setAccentColor(c.crest.accentColor);
    setCustomLogo(c.crest.customLogoDataUrl);
    setUploadError(null);
    setSavedToast(null);
    setPlayerDrafts({});
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await processLogoUpload(file);
      setCustomLogo(processed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Logo konnte nicht geladen werden.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveClub = () => {
    if (!clubName.trim() || !shortName.trim()) return;
    onUpdateClubDetails(selectedClub.id, {
      name: clubName.trim(),
      shortName: shortName.trim().toUpperCase().slice(0, 4),
      city: city.trim() || selectedClub.city,
      stadiumName: stadiumName.trim() || selectedClub.stadium.name,
      primaryColor,
      secondaryColor,
      accentColor,
      customLogoDataUrl: customLogo ?? null,
    });
    setSavedToast(`${clubName.trim()} gespeichert.`);
    window.setTimeout(() => setSavedToast(null), 2600);
  };

  const handleSavePlayerRow = (playerId: string, origFirst: string, origLast: string) => {
    const draft = playerDrafts[playerId];
    const f = (draft?.firstName ?? origFirst).trim();
    const l = (draft?.lastName ?? origLast).trim();
    if (!f || !l) return;
    onRenamePlayer(playerId, f, l);
    setSavedToast(`Spielername „${f} ${l}“ übernommen.`);
    window.setTimeout(() => setSavedToast(null), 2200);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Verein, Editor & Archiv</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Karrierestatistik von {m.name} · Teams, Logos und Spielernamen frei anpassen
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-[#131B24] p-1 rounded-lg border border-white/10">
            <button
              type="button"
              onClick={() => setSubTab('EDITOR')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'EDITOR' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Vereins- & Spieler-Editor
            </button>
            <button
              type="button"
              onClick={() => setSubTab('ARCHIVE')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'ARCHIVE' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Managerakte & Archiv
            </button>
            <button
              type="button"
              onClick={() => setSubTab('AUDIO')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'AUDIO' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Audio & Atmosphäre
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleAudio}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#131B24] border border-white/12 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {!audioSettings.muted ? (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
            Audio: {!audioSettings.muted ? 'An' : 'Stumm'}
          </button>
        </div>
      </div>

      {subTab === 'AUDIO' ? (
        <div className="bg-[#131B24] border border-white/10 rounded-xl p-6 space-y-6 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div className="flex items-center gap-3">
              <Sliders className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <h2 className="text-lg font-bold text-white">Audio & Stadionatmosphäre</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Synthetisierte Web-Audio-Klangkulisse · Einstellungen werden lokal im Browser gespeichert
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleAudio}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  audioSettings.muted
                    ? 'bg-red-500/15 border-red-500/40 text-red-200'
                    : 'bg-[#0B1117] border-white/12 text-slate-200 hover:text-white'
                }`}
              >
                {audioSettings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                {audioSettings.muted ? 'Stummgeschaltet' : 'Stummschalten'}
              </button>

              <button
                type="button"
                onClick={() => audioManager.playTestSound()}
                disabled={audioSettings.muted}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                Sound testen
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {(
              [
                {
                  key: 'masterVolume',
                  label: 'Master-Lautstärke',
                  desc: 'Gesamtpegel für Musik, Tribüne und Signale',
                  value: audioSettings.masterVolume,
                },
                {
                  key: 'musicVolume',
                  label: 'Musik',
                  desc: 'Menü-, Büro- und Spieltags-Intro-Synthesizer',
                  value: audioSettings.musicVolume,
                },
                {
                  key: 'crowdVolume',
                  label: 'Stadion & Crowd',
                  desc: 'Rauschen, Fangesänge, Trommeln und Pfiffe',
                  value: audioSettings.crowdVolume,
                },
                {
                  key: 'sfxVolume',
                  label: 'Effekte (SFX)',
                  desc: 'Schiedsrichterpfiff, Torgong, Durchsagen und UI-Klicks',
                  value: audioSettings.sfxVolume,
                },
              ] as const
            ).map((bus) => {
              const pct = Math.round(bus.value * 100);
              return (
                <div
                  key={bus.key}
                  className="p-4 rounded-lg bg-[#0B1117]/75 border border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{bus.label}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{bus.desc}</div>
                    </div>
                    <span className="text-sm font-mono tabular-nums font-bold text-emerald-400">
                      {pct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={pct}
                    aria-label={bus.label}
                    onChange={(e) =>
                      audioManager.updateSettings({ [bus.key]: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/10">
            <div>
              <div className="text-sm font-semibold text-white">Stadionatmosphäre aus</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Deaktiviert laufendes Tribünenrauschen, Gesänge und Zuschauerreaktionen bei Erhalt der Pfiffe & Effekte
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!audioSettings.crowdAtmosphereEnabled}
              onClick={() =>
                audioManager.updateSettings({
                  crowdAtmosphereEnabled: !audioSettings.crowdAtmosphereEnabled,
                })
              }
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                !audioSettings.crowdAtmosphereEnabled
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                  : 'bg-[#0B1117] border-white/12 text-slate-300 hover:text-white'
              }`}
            >
              {!audioSettings.crowdAtmosphereEnabled ? 'Stadionatmosphäre: Aus' : 'Stadionatmosphäre: An'}
            </button>
          </div>
        </div>
      ) : subTab === 'EDITOR' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Club Selector */}
          <div className="lg:col-span-4 bg-[#131B24] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <span className="text-sm font-semibold text-white">Verein wählen</span>
              <div className="flex items-center gap-1 bg-[#0B1117] p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setLeagueFilter(1)}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    leagueFilter === 1 ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  1. Liga
                </button>
                <button
                  type="button"
                  onClick={() => setLeagueFilter(2)}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    leagueFilter === 2 ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  2. Liga
                </button>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-1">
              {editableClubs.map((c) => {
                const isSelected = c.id === selectedClub.id;
                const isMine = c.id === state.userClubId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectClubForEdit(c)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                        : 'bg-[#0B1117]/60 border-white/8 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <ClubCrest crest={c.crest} shortName={c.shortName} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">
                        {c.name}
                        {isMine && <span className="text-emerald-400 ml-1">· Dein Club</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{c.shortName} · {c.city}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Club Details + Logo Upload + Squad Name Editor */}
          <div className="lg:col-span-8 space-y-6">
            {savedToast && (
              <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400" />
                <span>{savedToast}</span>
              </div>
            )}

            <div className="bg-[#131B24] border border-white/10 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
                <div className="flex items-center gap-4">
                  <ClubCrest
                    crest={{
                      ...selectedClub.crest,
                      primaryColor,
                      secondaryColor,
                      accentColor,
                      customLogoDataUrl: customLogo,
                    }}
                    shortName={shortName || selectedClub.shortName}
                    size={56}
                  />
                  <div>
                    <div className="text-xs text-emerald-400 font-medium">Vereinsdaten & Wappen</div>
                    <h2 className="text-lg font-bold text-white">{clubName || selectedClub.name}</h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Eigenes Logo hochladen
                  </button>
                  {customLogo && (
                    <button
                      type="button"
                      onClick={() => setCustomLogo(undefined)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-xs text-slate-300 hover:text-white transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Standard-Wappen
                    </button>
                  )}
                </div>
              </div>

              {uploadError && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                  {uploadError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Vereinsname</label>
                  <input
                    type="text"
                    value={clubName}
                    onChange={(e) => setClubName(e.target.value)}
                    maxLength={36}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Kürzel (2–4 Zeichen)</label>
                  <input
                    type="text"
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value.toUpperCase())}
                    maxLength={4}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-sm font-mono uppercase text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Stadt</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    maxLength={28}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Stadionname</label>
                  <input
                    type="text"
                    value={stadiumName}
                    onChange={(e) => setStadiumName(e.target.value)}
                    maxLength={36}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B1117] border border-white/12 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {!customLogo && (
                <div className="flex flex-wrap items-center gap-6 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="w-7 h-7 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                    Hauptfarbe
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="color"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-7 h-7 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                    Zweitfarbe
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="w-7 h-7 rounded bg-transparent border border-white/15 cursor-pointer"
                    />
                    Rahmenfarbe
                  </label>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={!clubName.trim() || !shortName.trim()}
                  onClick={handleSaveClub}
                  className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-xs font-semibold text-white transition-colors"
                >
                  Vereinsdaten & Logo speichern
                </button>
              </div>
            </div>

            {/* Player Name Editor for selected club */}
            <div className="bg-[#131B24] border border-white/10 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-white/10">
                <h3 className="text-base font-semibold text-white">
                  Spielernamen editieren ({selectedClub.name})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Änderungen gelten sofort für Aufstellung, Ticker, Torjägerliste und Speicherstände
                </p>
              </div>

              <div className="max-h-[420px] overflow-y-auto divide-y divide-white/6 pr-1">
                {selectedClubPlayers.map((p) => {
                  const draft = playerDrafts[p.id];
                  const fVal = draft ? draft.firstName : p.firstName;
                  const lVal = draft ? draft.lastName : p.lastName;
                  const isDirty = fVal !== p.firstName || lVal !== p.lastName;

                  return (
                    <div key={p.id} className="py-2.5 flex flex-wrap items-center gap-2.5">
                      <span className="w-8 text-xs font-mono font-semibold text-slate-400">{p.position}</span>
                      <span className="w-10 text-xs font-mono tabular-nums text-emerald-400 font-semibold">
                        St {p.strength}
                      </span>
                      <input
                        type="text"
                        value={fVal}
                        onChange={(e) =>
                          setPlayerDrafts((prev) => ({
                            ...prev,
                            [p.id]: { firstName: e.target.value, lastName: lVal },
                          }))
                        }
                        maxLength={24}
                        aria-label={`Vorname ${p.firstName}`}
                        className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-md bg-[#0B1117] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        value={lVal}
                        onChange={(e) =>
                          setPlayerDrafts((prev) => ({
                            ...prev,
                            [p.id]: { firstName: fVal, lastName: e.target.value },
                          }))
                        }
                        maxLength={24}
                        aria-label={`Nachname ${p.lastName}`}
                        className="flex-1 min-w-[130px] px-2.5 py-1.5 rounded-md bg-[#0B1117] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={!isDirty || !fVal.trim() || !lVal.trim()}
                        onClick={() => handleSavePlayerRow(p.id, p.firstName, p.lastName)}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors"
                      >
                        Übernehmen
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Manager Profile + Trainingslager */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 bg-[#131B24] border border-white/10 rounded-xl p-6 space-y-5">
              <div className="flex items-center gap-4">
                <ClubCrest crest={club.crest} shortName={club.shortName} size={52} />
                <div>
                  <div className="text-xs text-emerald-400 font-medium">Teamchef-Profil</div>
                  <h2 className="text-xl font-bold text-white">{m.name}</h2>
                  <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                    Erfahrung: {m.xp} XP · Titel: {m.trophies}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3 pt-4 border-t border-white/10 text-center tabular-nums">
                <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                  <div className="text-xs text-slate-400">Spiele</div>
                  <div className="text-lg font-bold font-mono text-white mt-0.5">{m.matchesManaged}</div>
                </div>
                <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                  <div className="text-xs text-slate-400">Siege</div>
                  <div className="text-lg font-bold font-mono text-emerald-400 mt-0.5">{m.wins}</div>
                </div>
                <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                  <div className="text-xs text-slate-400">Remis</div>
                  <div className="text-lg font-bold font-mono text-slate-200 mt-0.5">{m.draws}</div>
                </div>
                <div className="bg-[#0B1117]/70 p-3 rounded-lg border border-white/8">
                  <div className="text-xs text-slate-400">Nied.</div>
                  <div className="text-lg font-bold font-mono text-red-400 mt-0.5">{m.losses}</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 bg-[#131B24] border border-white/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">Trainingslager buchen</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Einmal pro Saison möglich (besonders wirksam in der Winterpause)
                  </p>
                </div>
                {isWinterBreak && !state.trainingCampBookedThisSeason && (
                  <span className="text-xs font-semibold text-emerald-400">Winterpause aktiv</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-4 rounded-lg bg-[#0B1117]/75 border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Mittelgebirge-Camp</div>
                    <div className="text-xs text-slate-400 mt-1">+6 Kondition · +8 Frische · +6 Moral</div>
                  </div>
                  <button
                    type="button"
                    disabled={state.trainingCampBookedThisSeason || club.balance < 120000}
                    onClick={() => onBookTrainingCamp('regional')}
                    className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors"
                  >
                    {state.trainingCampBookedThisSeason ? 'Bereits absolviert' : 'Für 120.000 € buchen'}
                  </button>
                </div>

                <div className="p-4 rounded-lg bg-[#0B1117]/75 border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Süden-Sonne-Camp</div>
                    <div className="text-xs text-slate-400 mt-1">+12 Kondition · +14 Frische · +13 Moral · +1 Form</div>
                  </div>
                  <button
                    type="button"
                    disabled={state.trainingCampBookedThisSeason || club.balance < 380000}
                    onClick={() => onBookTrainingCamp('south')}
                    className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors"
                  >
                    {state.trainingCampBookedThisSeason ? 'Bereits absolviert' : 'Für 380.000 € buchen'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Season History / Hall of Fame */}
          <div className="bg-[#131B24] border border-white/10 rounded-xl p-6">
            <div className="flex items-center gap-2 pb-3 border-b border-white/10">
              <Award className="w-4 h-4 text-emerald-400" />
              <h2 className="text-base font-semibold text-white">Saison-Chronik & Ehrentafel</h2>
            </div>

            {state.history.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nach Abschluss Ihrer ersten Saison werden hier Platzierungen, Meister und Pokalsieger archiviert.
              </div>
            ) : (
              <div className="overflow-x-auto mt-2">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="text-slate-400 border-b border-white/10">
                      <th className="py-2 pr-3 font-medium">Saison</th>
                      <th className="py-2 pr-3 font-medium">Verein</th>
                      <th className="py-2 px-2 text-right font-medium">Liga</th>
                      <th className="py-2 px-2 text-right font-medium">Platz</th>
                      <th className="py-2 px-2 text-right font-medium">Pkt</th>
                      <th className="py-2 px-2 font-medium">Pokal</th>
                      <th className="py-2 px-2 font-medium">Meister (1. Liga)</th>
                      <th className="py-2 pl-2 font-medium">Torjäger</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {state.history.map((h) => (
                      <tr key={`${h.season}_${h.clubId}`}>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-300">Saison {h.season}</td>
                        <td className="py-2.5 pr-3 font-semibold text-white">{h.clubName}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{h.league}.</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-400 font-bold">
                          {h.finalRank}.
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{h.points}</td>
                        <td className="py-2.5 px-2 text-slate-300">{h.pokalRoundReached}</td>
                        <td className="py-2.5 px-2 text-slate-300">{h.championL1}</td>
                        <td className="py-2.5 pl-2 text-slate-300">
                          {h.topScorerName} ({h.topScorerGoals})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {/* Club Chronicle: Events & Milestones */}
          <div className="bg-[#131B24] border border-white/10 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-400" />
                <h2 className="text-base font-semibold text-white">Vereinschronik: Events & Meilensteine</h2>
              </div>
              <div className="flex items-center gap-1 bg-[#0B1117] p-0.5 rounded-lg border border-white/10 text-xs">
                {(
                  [
                    { id: 'ALL', label: 'Alle' },
                    { id: 'MILESTONE', label: 'Meilensteine' },
                    { id: 'EVENT', label: 'Ereignisse' },
                    { id: 'STADIUM_TROPHY', label: 'Stadion & Titel' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChronicleFilter(tab.id)}
                    className={`px-2.5 py-1 rounded font-medium transition-colors ${
                      chronicleFilter === tab.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredChronicle.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Für diese Auswahl liegen noch keine Einträge in der Vereinschronik vor.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {filteredChronicle.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-lg bg-[#0B1117]/75 border border-white/8 flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-emerald-400">{chronicleTypeLabel(entry.type)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Saison {entry.season}, Woche {entry.week}
                        </span>
                      </div>
                      {entry.impactSummary && (
                        <span className="font-mono text-slate-300">{entry.impactSummary}</span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-white">{entry.title}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">{entry.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
