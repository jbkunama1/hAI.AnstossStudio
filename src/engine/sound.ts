import { AUDIO_CONFIG } from '../data/balanceConfig';
import { MatchEventLog } from '../types/game';
import {
  CrowdMetrics,
  MatchEventAudioContext,
  mapMatchEventToAudioReaction,
} from './crowdAudio';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  crowdVolume: number;
  sfxVolume: number;
  crowdAtmosphereEnabled: boolean;
}

export type MusicTrackId =
  | 'NONE'
  | 'MENU'
  | 'OFFICE'
  | 'MATCHDAY_INTRO'
  | 'SEASON_CHAMPION'
  | 'SEASON_RELEGATION'
  | 'SEASON_COMPLETE';

interface TrackedVoice {
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  timerId?: ReturnType<typeof setTimeout>;
  disposed: boolean;
}

interface PersistentCrowdBed {
  nodes: AudioNode[];
  source: AudioBufferSourceNode;
  masterBedGain: GainNode;
  murmurGain: GainNode;
  murmurFilter: BiquadFilterNode;
}

type AudioContextFactory = () => AudioContext;

// Erkennt optionale Audio-Dateien in src/assets/audio/ zur Build-Zeit (kein 404-Netzwerkspam, falls leer)
const OPTIONAL_AUDIO_GLOB: Record<string, () => Promise<string>> =
  typeof import.meta !== 'undefined' &&
  typeof (import.meta as unknown as { glob?: unknown }).glob === 'function'
    ? (import.meta as unknown as {
        glob: (
          pattern: string,
          opts: { query: string; import: string }
        ) => Record<string, () => Promise<string>>;
      }).glob('/src/assets/audio/*.{ogg,mp3}', {
        query: '?url',
        import: 'default',
      })
    : {};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function getDefaultAudioSettings(): AudioSettings {
  return {
    muted: AUDIO_CONFIG.DEFAULTS.muted,
    masterVolume: AUDIO_CONFIG.DEFAULTS.masterVolume,
    musicVolume: AUDIO_CONFIG.DEFAULTS.musicVolume,
    crowdVolume: AUDIO_CONFIG.DEFAULTS.crowdVolume,
    sfxVolume: AUDIO_CONFIG.DEFAULTS.sfxVolume,
    crowdAtmosphereEnabled: AUDIO_CONFIG.DEFAULTS.crowdAtmosphereEnabled,
  };
}

function loadSettingsFromStorage(): AudioSettings {
  const defaults = getDefaultAudioSettings();
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return defaults;
  }
  try {
    const raw = localStorage.getItem(AUDIO_CONFIG.STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? clamp01(parsed.masterVolume)
          : defaults.masterVolume,
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? clamp01(parsed.musicVolume)
          : defaults.musicVolume,
      crowdVolume:
        typeof parsed.crowdVolume === 'number'
          ? clamp01(parsed.crowdVolume)
          : defaults.crowdVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? clamp01(parsed.sfxVolume)
          : defaults.sfxVolume,
      crowdAtmosphereEnabled:
        typeof parsed.crowdAtmosphereEnabled === 'boolean'
          ? parsed.crowdAtmosphereEnabled
          : defaults.crowdAtmosphereEnabled,
    };
  } catch {
    return defaults;
  }
}

function saveSettingsToStorage(settings: AudioSettings): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(AUDIO_CONFIG.STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export class AudioManager {
  private settings: AudioSettings = loadSettingsFromStorage();
  private listeners = new Set<() => void>();

  private ctx: AudioContext | null = null;
  private contextFactory: AudioContextFactory | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private unlocked = false;
  private listenersInstalled = false;

  private activeVoices = new Set<TrackedVoice>();
  private noiseBuffer: AudioBuffer | null = null;
  private decodedAssets = new Map<string, AudioBuffer>();
  private assetLoadAttempted = new Set<string>();

  // Music state
  private currentMusicTrack: MusicTrackId = 'NONE';
  private pendingMusicTrack: MusicTrackId = 'NONE';
  private musicStepTimer: ReturnType<typeof setInterval> | null = null;
  private musicBufferSource: AudioBufferSourceNode | null = null;
  private musicBufferGain: GainNode | null = null;
  private musicStepIdx = 0;

  // Crowd ambience state
  private crowdActive = false;
  private crowdBed: PersistentCrowdBed | null = null;
  private crowdPulseTimer: ReturnType<typeof setInterval> | null = null;
  private crowdPulseTick = 0;
  private currentCrowdMetrics: CrowdMetrics | null = null;
  private pendingCrowdMetrics: CrowdMetrics | null = null;
  private crowdAttenuation = 1;

  constructor() {
    this.installInteractionHooks();
  }

  public installInteractionHooks(): void {
    if (this.listenersInstalled || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.listenersInstalled = true;
    const onFirstGesture = () => {
      this.unlock();
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
      window.removeEventListener('click', onFirstGesture, true);
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    if (this.pendingMusicTrack !== 'NONE' && this.currentMusicTrack === 'NONE') {
      const track = this.pendingMusicTrack;
      this.playMusic(track);
    }
    if (this.pendingCrowdMetrics && !this.crowdActive) {
      this.startCrowdAmbience(this.pendingCrowdMetrics);
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    this.listeners.forEach((fn) => fn());
  }

  public updateSettings(partial: Partial<AudioSettings>): void {
    const next: AudioSettings = {
      muted: typeof partial.muted === 'boolean' ? partial.muted : this.settings.muted,
      masterVolume:
        typeof partial.masterVolume === 'number'
          ? clamp01(partial.masterVolume)
          : this.settings.masterVolume,
      musicVolume:
        typeof partial.musicVolume === 'number'
          ? clamp01(partial.musicVolume)
          : this.settings.musicVolume,
      crowdVolume:
        typeof partial.crowdVolume === 'number'
          ? clamp01(partial.crowdVolume)
          : this.settings.crowdVolume,
      sfxVolume:
        typeof partial.sfxVolume === 'number'
          ? clamp01(partial.sfxVolume)
          : this.settings.sfxVolume,
      crowdAtmosphereEnabled:
        typeof partial.crowdAtmosphereEnabled === 'boolean'
          ? partial.crowdAtmosphereEnabled
          : this.settings.crowdAtmosphereEnabled,
    };

    this.settings = next;
    saveSettingsToStorage(next);
    this.applyBusVolumes();

    if (!next.crowdAtmosphereEnabled || next.muted) {
      this.stopCrowdBedOnly();
    } else if (this.crowdActive && this.currentCrowdMetrics && this.unlocked && !this.crowdBed) {
      this.ensureCrowdBed(this.currentCrowdMetrics);
    }

    if (next.muted) {
      this.pauseMusicLoopOnly();
    } else if (this.pendingMusicTrack !== 'NONE' && this.unlocked && !this.musicStepTimer && !this.musicBufferSource) {
      this.playMusic(this.pendingMusicTrack);
    }

    this.emitChange();
  }

  public setMuted(muted: boolean): void {
    this.updateSettings({ muted });
  }

  public toggleMute(): boolean {
    const nextMuted = !this.settings.muted;
    this.setMuted(nextMuted);
    return nextMuted;
  }

  public syncExternalEnabled(enabled: boolean): void {
    if (this.settings.muted === enabled) {
      this.updateSettings({ muted: !enabled });
    }
  }

  /** Test-Helfer: erlaubt das Injizieren eines AudioContext-Mocks in Vitest */
  public setContextFactoryForTest(factory: AudioContextFactory | null): void {
    this.dispose();
    this.contextFactory = factory;
  }

  public resetForTest(): void {
    this.dispose();
    this.unlocked = false;
    this.contextFactory = null;
    this.settings = getDefaultAudioSettings();
    this.pendingMusicTrack = 'NONE';
    this.pendingCrowdMetrics = null;
    this.crowdActive = false;
    this.crowdAttenuation = 1;
    this.emitChange();
  }

  public getDebugStats(): {
    unlocked: boolean;
    hasContext: boolean;
    activeVoiceCount: number;
    hasCrowdBed: boolean;
    hasMusicTimer: boolean;
    currentMusicTrack: MusicTrackId;
  } {
    return {
      unlocked: this.unlocked,
      hasContext: Boolean(this.ctx),
      activeVoiceCount: this.activeVoices.size,
      hasCrowdBed: Boolean(this.crowdBed),
      hasMusicTimer: Boolean(this.musicStepTimer || this.musicBufferSource),
      currentMusicTrack: this.currentMusicTrack,
    };
  }

  private ensureContext(): AudioContext | null {
    // Autoplay-Guard: Vor erster Nutzerinteraktion keinen AudioContext anlegen oder bespielen
    if (!this.unlocked) return null;
    if (this.ctx) return this.ctx;

    let ctx: AudioContext | null = null;
    if (this.contextFactory) {
      ctx = this.contextFactory();
    } else if (typeof window !== 'undefined') {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        ctx = new Ctor();
      }
    }

    if (!ctx) return null;

    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.crowdGain = ctx.createGain();
    this.sfxGain = ctx.createGain();

    this.musicGain.connect(this.masterGain);
    this.crowdGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    this.applyBusVolumes();
    return ctx;
  }

  private applyBusVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.crowdGain || !this.sfxGain) {
      return;
    }
    const now = this.ctx.currentTime ?? 0;
    const masterVal = this.settings.muted ? 0 : this.settings.masterVolume;
    const crowdVal =
      this.settings.crowdAtmosphereEnabled && !this.settings.muted
        ? this.settings.crowdVolume * this.crowdAttenuation
        : 0;
    const musicVal = this.settings.muted ? 0 : this.settings.musicVolume;
    const sfxVal = this.settings.muted ? 0 : this.settings.sfxVolume;

    this.setGainSafe(this.masterGain, masterVal, now);
    this.setGainSafe(this.musicGain, musicVal, now);
    this.setGainSafe(this.crowdGain, crowdVal, now);
    this.setGainSafe(this.sfxGain, sfxVal, now);
  }

  private setGainSafe(gainNode: GainNode, value: number, time: number): void {
    if (typeof gainNode.gain.setValueAtTime === 'function') {
      gainNode.gain.setValueAtTime(value, time);
    } else {
      gainNode.gain.value = value;
    }
  }

  private getOrCreateNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.max(1024, Math.floor(ctx.sampleRate * 2));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Pink/Brown-ish Noise für warmes Stadionrauschen
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 0.8));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private trackVoice(
    nodes: AudioNode[],
    sources: AudioScheduledSourceNode[],
    lifetimeMs: number
  ): void {
    const voice: TrackedVoice = {
      nodes,
      sources,
      disposed: false,
    };
    this.activeVoices.add(voice);

    const cleanup = () => {
      if (voice.disposed) return;
      voice.disposed = true;
      if (voice.timerId !== undefined) {
        clearTimeout(voice.timerId);
        voice.timerId = undefined;
      }
      for (const src of voice.sources) {
        try {
          if (typeof src.stop === 'function') src.stop();
        } catch {
          // already stopped
        }
      }
      for (const node of voice.nodes) {
        try {
          node.disconnect();
        } catch {
          // already disconnected
        }
      }
      this.activeVoices.delete(voice);
    };

    const primarySrc = sources[0];
    if (primarySrc) {
      primarySrc.onended = cleanup;
    }
    voice.timerId = setTimeout(cleanup, Math.max(80, lifetimeMs));
  }

  private async tryLoadOptionalBuffer(assetStem: string): Promise<AudioBuffer | null> {
    if (!this.ctx || typeof fetch !== 'function' || typeof this.ctx.decodeAudioData !== 'function') {
      return null;
    }
    if (this.decodedAssets.has(assetStem)) {
      return this.decodedAssets.get(assetStem) ?? null;
    }
    if (this.assetLoadAttempted.has(assetStem)) {
      return null;
    }
    this.assetLoadAttempted.add(assetStem);

    const matchedKey = Object.keys(OPTIONAL_AUDIO_GLOB).find((k) =>
      k.toLowerCase().includes(`/${assetStem.toLowerCase()}.`)
    );
    if (!matchedKey) {
      return null;
    }

    try {
      const url = await OPTIONAL_AUDIO_GLOB[matchedKey]();
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const buf = await resp.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(buf);
      this.decodedAssets.set(assetStem, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  // =========================================================================
  // SFX & MATCH EVENTS
  // =========================================================================

  public playUiTick(forceCheck = true): void {
    if (!forceCheck || !this.unlocked || this.settings.muted || this.settings.sfxVolume <= 0) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
    this.trackVoice([osc, gain], [osc], 120);
  }

  public playWhistle(double = false, scale = 1): void {
    if (!this.unlocked || this.settings.muted || this.settings.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const playBlast = (startOffset: number, duration: number) => {
      const start = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2680, start);
      osc.frequency.exponentialRampToValueAtTime(2840, start + duration * 0.55);

      mod.type = 'sine';
      mod.frequency.setValueAtTime(40, start);
      modGain.gain.setValueAtTime(90, start);

      mod.connect(modGain);
      modGain.connect(osc.frequency);

      const peak = Math.max(0.01, 0.14 * scale);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

      osc.connect(gain);
      gain.connect(this.sfxGain!);

      osc.start(start);
      mod.start(start);
      osc.stop(start + duration + 0.02);
      mod.stop(start + duration + 0.02);
      this.trackVoice(
        [osc, mod, modGain, gain],
        [osc, mod],
        Math.ceil((startOffset + duration + 0.08) * 1000)
      );
    };

    playBlast(0, 0.26);
    if (double) {
      playBlast(0.34, 0.44);
    }
  }

  public playGoalChime(isUserGoal: boolean): void {
    if (!this.unlocked || this.settings.muted || this.settings.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const notes = isUserGoal ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 311.13];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.085;
      osc.type = isUserGoal ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 0.3);
      this.trackVoice([osc, gain], [osc], Math.ceil((idx * 0.085 + 0.36) * 1000));
    });
  }

  public playIncidentAlert(): void {
    if (!this.unlocked || this.settings.muted || this.settings.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    // Zweiklang-Stadiondurchsage (Gong) + Warnton
    const chimeNotes = [660, 523.25];
    chimeNotes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.22;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);

      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 0.36);
      this.trackVoice([osc, gain], [osc], Math.ceil((idx * 0.22 + 0.42) * 1000));
    });
  }

  public playBallThud(volumeScale = 0.6): void {
    if (!this.unlocked || this.settings.muted || this.settings.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);

    gain.gain.setValueAtTime(Math.max(0.02, 0.2 * volumeScale), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.14);
    this.trackVoice([osc, gain], [osc], 200);
  }

  public playTestSound(): void {
    this.unlock();
    if (this.settings.muted) return;
    this.playWhistle(false, 1);
    this.playGoalChime(true);
    if (this.settings.crowdAtmosphereEnabled) {
      this.triggerCrowdRoar(0.85, 1.0);
    }
  }

  // =========================================================================
  // CROWD ATMOSPHERE & EVENT REACTIONS
  // =========================================================================

  public startCrowdAmbience(metrics: CrowdMetrics): void {
    this.crowdActive = true;
    this.currentCrowdMetrics = metrics;
    this.pendingCrowdMetrics = metrics;

    if (!this.unlocked || this.settings.muted || !this.settings.crowdAtmosphereEnabled) {
      return;
    }

    this.ensureCrowdBed(metrics);
    this.updateCrowdMetrics(metrics);
  }

  public updateCrowdMetrics(metrics: CrowdMetrics): void {
    this.currentCrowdMetrics = metrics;
    this.pendingCrowdMetrics = metrics;

    if (!this.crowdActive || !this.unlocked || this.settings.muted || !this.settings.crowdAtmosphereEnabled) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureCrowdBed(metrics);

    if (this.crowdBed) {
      const now = ctx.currentTime;
      const murmurTarget = metrics.isGhostMatch
        ? AUDIO_CONFIG.CROWD.GHOST_MATCH_MURMUR
        : Math.max(0.08, metrics.murmurLevel * (0.55 + metrics.intensity / 200));
      this.setGainSafe(this.crowdBed.murmurGain, murmurTarget, now);
      this.crowdBed.murmurFilter.frequency.setValueAtTime(
        metrics.isGhostMatch ? 260 : 480 + metrics.intensity * 6,
        now
      );
    }
  }

  public setCrowdSpeedAttenuation(isFastSpeed: boolean): void {
    this.crowdAttenuation = isFastSpeed ? AUDIO_CONFIG.CROWD.FAST_SPEED_CROWD_SCALE : 1;
    this.applyBusVolumes();
  }

  public stopCrowdAmbience(): void {
    this.crowdActive = false;
    this.currentCrowdMetrics = null;
    this.pendingCrowdMetrics = null;
    this.crowdAttenuation = 1;
    this.stopCrowdBedOnly();
    this.applyBusVolumes();
  }

  private stopCrowdBedOnly(): void {
    if (this.crowdPulseTimer !== null) {
      clearInterval(this.crowdPulseTimer);
      this.crowdPulseTimer = null;
    }
    if (this.crowdBed) {
      try {
        if (typeof this.crowdBed.source.stop === 'function') {
          this.crowdBed.source.stop();
        }
      } catch {
        // ignore
      }
      for (const n of this.crowdBed.nodes) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
      this.crowdBed = null;
    }
  }

  private ensureCrowdBed(metrics: CrowdMetrics): void {
    if (this.crowdBed || !this.unlocked || this.settings.muted || !this.settings.crowdAtmosphereEnabled) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain) return;

    const noiseBuf = this.getOrCreateNoiseBuffer(ctx);
    const source = ctx.createBufferSource();
    source.buffer = noiseBuf;
    source.loop = true;

    const murmurFilter = ctx.createBiquadFilter();
    murmurFilter.type = 'bandpass';
    murmurFilter.frequency.setValueAtTime(metrics.isGhostMatch ? 260 : 540, ctx.currentTime);
    murmurFilter.Q.setValueAtTime(0.75, ctx.currentTime);

    const murmurGain = ctx.createGain();
    murmurGain.gain.setValueAtTime(metrics.murmurLevel, ctx.currentTime);

    const masterBedGain = ctx.createGain();
    masterBedGain.gain.setValueAtTime(0.65, ctx.currentTime);

    source.connect(murmurFilter);
    murmurFilter.connect(murmurGain);
    murmurGain.connect(masterBedGain);
    masterBedGain.connect(this.crowdGain);
    source.start(ctx.currentTime);

    this.crowdBed = {
      nodes: [source, murmurFilter, murmurGain, masterBedGain],
      source,
      masterBedGain,
      murmurGain,
      murmurFilter,
    };

    // Periodischer Gesangs- und Trommel-Generator mit natürlichen Pausen
    this.crowdPulseTimer = setInterval(() => {
      this.stepCrowdAmbiencePulse();
    }, 1600);
  }

  private stepCrowdAmbiencePulse(): void {
    if (
      !this.crowdActive ||
      !this.unlocked ||
      this.settings.muted ||
      !this.settings.crowdAtmosphereEnabled ||
      !this.currentCrowdMetrics
    ) {
      return;
    }
    const metrics = this.currentCrowdMetrics;
    this.crowdPulseTick += 1;

    if (metrics.isGhostMatch) {
      // Nur seltene entfernte Rufe / Ballgeräusch beim Geisterspiel
      if (this.crowdPulseTick % 5 === 0) {
        this.playBallThud(0.35);
      }
      return;
    }

    // Natürliche Pausen zwischen Gesängen (z.B. 3 Takte aktiv, 2 Takte Pause)
    const phaseSlot = this.crowdPulseTick % 5;
    if (metrics.chantLevel > 0.12 && phaseSlot < 3) {
      this.triggerSynthesizedChantPhrase(metrics.chantLevel * this.crowdAttenuation);
    }

    if (metrics.whistleLevel > 0.35 && this.crowdPulseTick % 2 === 0) {
      this.triggerCrowdWhistleBurst(metrics.whistleLevel * 0.55 * this.crowdAttenuation, 0.45);
    }
  }

  public handleMatchEvent(event: MatchEventLog, context: MatchEventAudioContext): void {
    const reaction = mapMatchEventToAudioReaction(event, context);
    if (!this.unlocked || this.settings.muted) return;

    // 1. SFX Cue
    switch (reaction.sfxCue) {
      case 'WHISTLE_SHORT':
        this.playWhistle(false, reaction.volumeScale);
        break;
      case 'WHISTLE_DOUBLE':
        this.playWhistle(true, reaction.volumeScale);
        break;
      case 'GOAL_USER':
        this.playGoalChime(true);
        break;
      case 'GOAL_OPP':
        this.playGoalChime(false);
        break;
      case 'INCIDENT_PA':
        this.playIncidentAlert();
        break;
      case 'BALL_THUD':
        this.playBallThud(0.45);
        break;
      case 'CHANCE_TENSION':
        this.playBallThud(0.5);
        break;
      case 'NONE':
      default:
        break;
    }

    // 2. Crowd Reaction (bei 4x/Fast-Forward übersprungen bzw. stark gedämpft)
    if (reaction.skipCrowdCue || !this.settings.crowdAtmosphereEnabled) {
      return;
    }

    const level = clamp01(reaction.strength * reaction.volumeScale);
    switch (reaction.crowdReaction) {
      case 'HOME_GOAL_CHEER':
        this.triggerCrowdRoar(level, 1.45);
        this.triggerSynthesizedChantPhrase(level * 0.9);
        break;
      case 'AWAY_GOAL_HUSH_WHISTLES':
        this.triggerHushThenWhistles(level);
        break;
      case 'CHANCE_GASP':
        this.triggerCrowdGasp(level);
        break;
      case 'OFFSIDE_OR_FOUL':
        this.triggerCrowdWhistleBurst(level * 0.6, 0.42);
        break;
      case 'CARD_WHISTLE':
        this.triggerCrowdWhistleBurst(level * 0.9, 0.72);
        break;
      case 'HALFTIME_APPLAUSE':
      case 'FULLTIME_APPLAUSE':
        this.triggerCrowdApplause(level, reaction.crowdReaction === 'FULLTIME_APPLAUSE' ? 1.4 : 0.9);
        break;
      case 'HALFTIME_WHISTLES':
      case 'FULLTIME_WHISTLES':
        this.triggerCrowdWhistleBurst(level, reaction.crowdReaction === 'FULLTIME_WHISTLES' ? 1.3 : 0.85);
        break;
      case 'PENALTY_TENSION':
        this.triggerPenaltyDrumTension(level);
        break;
      case 'FAN_INCIDENT_PYRO':
        this.triggerPyroHiss(level);
        break;
      case 'GHOST_ECHO':
      case 'NONE':
      default:
        break;
    }
  }

  private triggerSynthesizedChantPhrase(level: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain || level <= 0.02) return;

    const now = ctx.currentTime;
    // Fiktive Stadion-Trommel (2 Schläge) + einfacher Formant-Chor
    [0, 0.42].forEach((offset) => {
      const drumOsc = ctx.createOscillator();
      const drumGain = ctx.createGain();
      drumOsc.type = 'sine';
      drumOsc.frequency.setValueAtTime(92, now + offset);
      drumOsc.frequency.exponentialRampToValueAtTime(42, now + offset + 0.16);
      drumGain.gain.setValueAtTime(0.001, now + offset);
      drumGain.gain.exponentialRampToValueAtTime(0.16 * level, now + offset + 0.015);
      drumGain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);

      drumOsc.connect(drumGain);
      drumGain.connect(this.crowdGain!);
      drumOsc.start(now + offset);
      drumOsc.stop(now + offset + 0.24);
      this.trackVoice([drumOsc, drumGain], [drumOsc], Math.ceil((offset + 0.3) * 1000));
    });

    // Chor-Phrase aus 3 fiktiven Terz/Quart-Tönen
    const motif = [196, 220, 246.94];
    motif.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const start = now + idx * 0.34;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(580, start);
      filter.Q.setValueAtTime(2.6, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.055 * level, start + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.crowdGain!);
      osc.start(start);
      osc.stop(start + 0.34);
      this.trackVoice([osc, filter, gain], [osc], Math.ceil((idx * 0.34 + 0.4) * 1000));
    });
  }

  private triggerCrowdRoar(level: number, durationSec: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain || level <= 0.02) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getOrCreateNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + durationSec * 0.35);
    filter.Q.setValueAtTime(0.65, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.36 * level, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.crowdGain);
    src.start(now);
    src.stop(now + durationSec + 0.03);
    this.trackVoice([src, filter, gain], [src], Math.ceil((durationSec + 0.12) * 1000));
  }

  private triggerCrowdGasp(level: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain || level <= 0.02) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getOrCreateNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.48);
    filter.Q.setValueAtTime(1.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.24 * level, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.crowdGain);
    src.start(now);
    src.stop(now + 0.55);
    this.trackVoice([src, filter, gain], [src], 640);
  }

  private triggerHushThenWhistles(level: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain) return;

    // Kurzzeitiger Dämpfer auf Grundrauschen
    if (this.crowdBed) {
      const now = ctx.currentTime;
      const cur = this.currentCrowdMetrics?.murmurLevel ?? 0.3;
      this.setGainSafe(this.crowdBed.murmurGain, Math.max(0.05, cur * 0.35), now);
      setTimeout(() => {
        if (this.crowdBed && this.ctx && this.currentCrowdMetrics) {
          this.setGainSafe(this.crowdBed.murmurGain, this.currentCrowdMetrics.murmurLevel, this.ctx.currentTime);
        }
      }, 650);
    }

    setTimeout(() => {
      if (this.unlocked && !this.settings.muted && this.settings.crowdAtmosphereEnabled) {
        this.triggerCrowdWhistleBurst(level * 0.65, 0.55);
      }
    }, 320);
  }

  private triggerCrowdWhistleBurst(level: number, durationSec: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain || level <= 0.02) return;

    const now = ctx.currentTime;
    const freqs = [1820, 2140];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.06;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.linearRampToValueAtTime(f - 110, start + durationSec);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.045 * level, start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

      osc.connect(gain);
      gain.connect(this.crowdGain!);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
      this.trackVoice([osc, gain], [osc], Math.ceil((durationSec + 0.14) * 1000));
    });
  }

  private triggerCrowdApplause(level: number, durationSec: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain || level <= 0.02) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getOrCreateNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.2 * level, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.crowdGain);
    src.start(now);
    src.stop(now + durationSec + 0.03);
    this.trackVoice([src, filter, gain], [src], Math.ceil((durationSec + 0.12) * 1000));
  }

  private triggerPenaltyDrumTension(level: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain || level <= 0.02) return;

    const now = ctx.currentTime;
    [0, 0.28, 0.52, 0.72].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(84, now + offset);
      osc.frequency.exponentialRampToValueAtTime(46, now + offset + 0.14);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18 * level, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);

      osc.connect(gain);
      gain.connect(this.crowdGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
      this.trackVoice([osc, gain], [osc], Math.ceil((offset + 0.25) * 1000));
    });
  }

  private triggerPyroHiss(level: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.crowdGain || level <= 0.02) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getOrCreateNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2200, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18 * level, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.crowdGain);
    src.start(now);
    src.stop(now + 1.28);
    this.trackVoice([src, filter, gain], [src], 1360);
  }

  // =========================================================================
  // MUSIC STEP-SEQUENCER & OPTIONAL FILE PLAYER
  // =========================================================================

  public playMusic(track: MusicTrackId): void {
    if (track === 'NONE') {
      this.stopMusic();
      return;
    }
    this.pendingMusicTrack = track;
    if (this.currentMusicTrack === track && (this.musicStepTimer || this.musicBufferSource)) {
      return;
    }

    this.pauseMusicLoopOnly();
    this.currentMusicTrack = track;

    if (!this.unlocked || this.settings.muted || this.settings.musicVolume <= 0) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    // Einmal-Fanfaren zum Saisonende
    if (track === 'SEASON_CHAMPION' || track === 'SEASON_RELEGATION' || track === 'SEASON_COMPLETE') {
      this.playSeasonJingle(track);
      return;
    }

    const assetMap: Record<'MENU' | 'OFFICE' | 'MATCHDAY_INTRO', string> = {
      MENU: 'menu',
      OFFICE: 'office',
      MATCHDAY_INTRO: 'matchday_intro',
    };

    const assetName = assetMap[track];
    void this.tryLoadOptionalBuffer(assetName).then((buf) => {
      if (buf && this.currentMusicTrack === track && this.unlocked && !this.settings.muted && this.ctx && this.musicGain) {
        this.pauseMusicLoopOnly();
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.8, this.ctx.currentTime);
        src.connect(g);
        g.connect(this.musicGain);
        src.start(this.ctx.currentTime);
        this.musicBufferSource = src;
        this.musicBufferGain = g;
        return;
      }
    });

    // Sofortiger Fallback: lizenzfreier Web-Audio-Step-Sequencer
    this.startStepSequencerLoop(track);
  }

  public stopMusic(): void {
    this.currentMusicTrack = 'NONE';
    this.pendingMusicTrack = 'NONE';
    this.pauseMusicLoopOnly();
  }

  private pauseMusicLoopOnly(): void {
    if (this.musicStepTimer !== null) {
      clearInterval(this.musicStepTimer);
      this.musicStepTimer = null;
    }
    if (this.musicBufferSource) {
      try {
        if (typeof this.musicBufferSource.stop === 'function') {
          this.musicBufferSource.stop();
        }
      } catch {
        // ignore
      }
      try {
        this.musicBufferSource.disconnect();
      } catch {
        // ignore
      }
      this.musicBufferSource = null;
    }
    if (this.musicBufferGain) {
      try {
        this.musicBufferGain.disconnect();
      } catch {
        // ignore
      }
      this.musicBufferGain = null;
    }
  }

  private startStepSequencerLoop(track: 'MENU' | 'OFFICE' | 'MATCHDAY_INTRO'): void {
    const patterns: Record<'MENU' | 'OFFICE' | 'MATCHDAY_INTRO', { stepMs: number; notes: number[]; bass: number[] }> = {
      MENU: {
        stepMs: 420,
        notes: [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 440.0, 392.0],
        bass: [130.81, 0, 130.81, 0, 146.83, 0, 110.0, 0],
      },
      OFFICE: {
        stepMs: 520,
        notes: [220.0, 261.63, 329.63, 0, 196.0, 246.94, 293.66, 0],
        bass: [110.0, 0, 0, 110.0, 98.0, 0, 0, 98.0],
      },
      MATCHDAY_INTRO: {
        stepMs: 280,
        notes: [261.63, 261.63, 329.63, 392.0, 392.0, 440.0, 392.0, 523.25],
        bass: [130.81, 130.81, 146.83, 146.83, 164.81, 164.81, 196.0, 196.0],
      },
    };

    const pat = patterns[track];
    this.musicStepIdx = 0;

    const triggerStep = () => {
      if (!this.unlocked || this.settings.muted || this.settings.musicVolume <= 0) return;
      const ctx = this.ensureContext();
      if (!ctx || !this.musicGain) return;

      const idx = this.musicStepIdx % pat.notes.length;
      this.musicStepIdx += 1;
      const now = ctx.currentTime;

      const leadFreq = pat.notes[idx];
      if (leadFreq > 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = track === 'MATCHDAY_INTRO' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(leadFreq, now);

        const peak = track === 'MATCHDAY_INTRO' ? 0.14 : 0.08;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + pat.stepMs / 1000 - 0.03);

        osc.connect(gain);
        gain.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + pat.stepMs / 1000);
        this.trackVoice([osc, gain], [osc], pat.stepMs + 80);
      }

      const bassFreq = pat.bass[idx];
      if (bassFreq > 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(bassFreq, now);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + pat.stepMs / 1000 - 0.02);

        osc.connect(gain);
        gain.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + pat.stepMs / 1000);
        this.trackVoice([osc, gain], [osc], pat.stepMs + 80);
      }
    };

    triggerStep();
    this.musicStepTimer = setInterval(triggerStep, pat.stepMs);
  }

  private playSeasonJingle(
    kind: 'SEASON_CHAMPION' | 'SEASON_RELEGATION' | 'SEASON_COMPLETE'
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    const seq =
      kind === 'SEASON_CHAMPION'
        ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5]
        : kind === 'SEASON_RELEGATION'
        ? [392.0, 349.23, 329.63, 293.66, 329.63]
        : [392.0, 440.0, 493.88, 587.33];

    seq.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.16;
      const dur = idx === seq.length - 1 ? 0.55 : 0.22;

      osc.type = kind === 'SEASON_CHAMPION' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(this.musicGain!);
      osc.start(start);
      osc.stop(start + dur + 0.02);
      this.trackVoice([osc, gain], [osc], Math.ceil((idx * 0.16 + dur + 0.1) * 1000));
    });
  }

  public dispose(): void {
    this.stopMusic();
    this.stopCrowdAmbience();

    for (const voice of Array.from(this.activeVoices)) {
      if (voice.timerId !== undefined) {
        clearTimeout(voice.timerId);
      }
      for (const src of voice.sources) {
        try {
          if (typeof src.stop === 'function') src.stop();
        } catch {
          // ignore
        }
      }
      for (const n of voice.nodes) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
      voice.disposed = true;
    }
    this.activeVoices.clear();

    [this.musicGain, this.crowdGain, this.sfxGain, this.masterGain].forEach((node) => {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
    });
    this.musicGain = null;
    this.crowdGain = null;
    this.sfxGain = null;
    this.masterGain = null;
    this.noiseBuffer = null;

    if (this.ctx) {
      if (typeof this.ctx.close === 'function') {
        this.ctx.close().catch(() => {});
      }
      this.ctx = null;
    }
  }
}

export const audioManager = new AudioManager();

// Rückwärtskompatible Wrapper für bestehende Aufrufe
export function playWhistle(enabled: boolean, double = false): void {
  if (!enabled) return;
  audioManager.playWhistle(double);
}

export function playGoalChime(enabled: boolean, isUserGoal: boolean): void {
  if (!enabled) return;
  audioManager.playGoalChime(isUserGoal);
}

export function playUiTick(enabled: boolean): void {
  if (!enabled) return;
  audioManager.playUiTick(true);
}

export function playIncidentAlert(enabled: boolean): void {
  if (!enabled) return;
  audioManager.playIncidentAlert();
}
