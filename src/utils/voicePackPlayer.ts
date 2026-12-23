import {
  BUILTIN_VOICE_PACKS,
  DEFAULT_VOICE_PACK_ID,
  VOICE_SCRIPT_MAP,
  type VoiceCueId,
  type VoicePackMeta,
} from '../data/voicePacks';
import { audioCoach } from './audioCoach';
import {
  loadCustomVoicePacks,
  type CustomVoicePackRecord,
} from './voicePackStore';

/**
 * Unified Offline + Dynamic Voice Pack Audio Engine
 * - Single audio channel across built-in packs, custom packs, and dynamic server TTS URLs
 *   so cues can NEVER overlap or talk over each other.
 * - Exposes live cue + caption subscribers for UI subtitle rendering and smart scheduling.
 */
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

class VoicePackPlayerEngine {
  private activePackId: string = DEFAULT_VOICE_PACK_ID;
  private customPacksById = new Map<string, CustomVoicePackRecord>();
  private blobUrlCache = new Map<string, string>();
  private sharedAudio: HTMLAudioElement | null = null;
  private audioUnlocked = false;
  private playToken = 0;
  private currentAudio: HTMLAudioElement | null = null;
  private currentResolve: (() => void) | null = null;
  private currentCueId: VoiceCueId | null = null;
  private currentCaption: string | null = null;
  private onSpeakingChange: ((cueId: VoiceCueId | null) => void) | null = null;
  private onCaptionChange: ((caption: string | null) => void) | null = null;
  private idleWaiters: Array<() => void> = [];
  private loadedCustomPacks = false;

  private ensureSharedAudio(): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    if (!this.sharedAudio) {
      const a = new Audio();
      a.preload = 'auto';
      a.setAttribute('playsinline', 'true');
      this.sharedAudio = a;
    }
    return this.sharedAudio;
  }

  /**
   * Unlocks the persistent HTMLAudioElement inside a user click/tap gesture so subsequent
   * timer/WebSocket voice prompts are NEVER blocked by mobile autoplay policies.
   */
  public unlock(): void {
    audioCoach.unlock();
    const audio = this.ensureSharedAudio();
    if (!audio || this.audioUnlocked) return;
    // Do not interrupt if real audio is already playing cleanly
    if (this.currentAudio && !this.currentAudio.paused) {
      this.audioUnlocked = true;
      return;
    }
    try {
      const prevVol = audio.volume;
      audio.volume = 0;
      audio.src = SILENT_WAV_DATA_URI;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          this.audioUnlocked = true;
          // Only reset if no real clip took over the element in the meantime
          if (!this.currentAudio) {
            try {
              audio.pause();
              audio.currentTime = 0;
            } catch {
              // ignore
            }
          }
          audio.volume = prevVol || 1;
        }).catch(() => {
          audio.volume = prevVol || 1;
        });
      }
    } catch {
      // ignore unlock errors
    }
  }

  public async ensureCustomPacksLoaded(): Promise<CustomVoicePackRecord[]> {
    const packs = await loadCustomVoicePacks();
    this.setCustomPacks(packs);
    this.loadedCustomPacks = true;
    return packs;
  }

  public setCustomPacks(packs: CustomVoicePackRecord[]): void {
    this.customPacksById.clear();
    for (const p of packs) {
      this.customPacksById.set(p.id, p);
    }
  }

  public setActivePackId(packId?: string): void {
    this.activePackId = packId || DEFAULT_VOICE_PACK_ID;
  }

  public getActivePackId(): string {
    return this.activePackId;
  }

  public subscribeSpeaking(
    cb: ((cueId: VoiceCueId | null) => void) | null
  ): void {
    this.onSpeakingChange = cb;
  }

  public subscribeCaption(cb: ((caption: string | null) => void) | null): void {
    this.onCaptionChange = cb;
  }

  private notifySpeaking(cueId: VoiceCueId | null, caption: string | null): void {
    this.currentCueId = cueId;
    this.currentCaption = caption;
    this.onSpeakingChange?.(cueId);
    this.onCaptionChange?.(caption);
    if (cueId === null && caption === null && this.idleWaiters.length > 0) {
      const waiters = this.idleWaiters.splice(0, this.idleWaiters.length);
      for (const fn of waiters) fn();
    }
  }

  public isCurrentlySpeaking(): boolean {
    return this.currentCueId !== null || this.currentCaption !== null;
  }

  public getCurrentCueId(): VoiceCueId | null {
    return this.currentCueId;
  }

  /** Wait for the current audio clip (if any) to finish naturally or be stopped. */
  public waitUntilIdle(maxMs = 3500): Promise<void> {
    if (!this.isCurrentlySpeaking()) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(done, maxMs);
      this.idleWaiters.push(done);
    });
  }

  private packUrl(pack: VoicePackMeta | undefined, cueId: VoiceCueId): string | null {
    if (!pack?.baseUrl) return null;
    const ext = pack.ext ?? 'mp3';
    return `${pack.baseUrl}/${cueId}.${ext}?v=4`;
  }

  /** The built-in pack that ships every cue (including coach_* live-coach lines). */
  private fullPack(): VoicePackMeta | undefined {
    return BUILTIN_VOICE_PACKS.find((p) => p.source === 'builtin' && p.full && p.baseUrl);
  }

  /** Resolves a clip URL for the active pack (with graceful fallback to built-in packs) */
  private resolveClipUrl(packId: string, cueId: VoiceCueId): string | null {
    if (packId === 'system-tts') return null;
    const isCoachCue = cueId.startsWith('coach_');
    const fullPack = this.fullPack();

    // 1. Check custom pack in IndexedDB
    const custom = this.customPacksById.get(packId);
    if (custom) {
      const blob = custom.clips[cueId];
      if (blob) {
        const cacheKey = `${packId}:${cueId}`;
        let url = this.blobUrlCache.get(cacheKey);
        if (!url) {
          url = URL.createObjectURL(blob);
          this.blobUrlCache.set(cacheKey, url);
        }
        return url;
      }
      if (isCoachCue && fullPack) {
        return this.packUrl(fullPack, cueId);
      }
      const defaultBuiltin = BUILTIN_VOICE_PACKS.find(
        (p) => p.id === DEFAULT_VOICE_PACK_ID
      );
      return this.packUrl(defaultBuiltin, cueId);
    }

    // 2. Check built-in packs
    const builtin = BUILTIN_VOICE_PACKS.find((p) => p.id === packId);
    if (builtin?.baseUrl) {
      if (isCoachCue && !builtin.full && fullPack) {
        return this.packUrl(fullPack, cueId);
      }
      return this.packUrl(builtin, cueId);
    }

    // 3. Fallback to default built-in pack
    const fallbackBuiltin = BUILTIN_VOICE_PACKS.find(
      (p) => p.id === DEFAULT_VOICE_PACK_ID
    );
    if (isCoachCue && fallbackBuiltin && !fallbackBuiltin.full && fullPack) {
      return this.packUrl(fullPack, cueId);
    }
    return this.packUrl(fallbackBuiltin, cueId);
  }

  public stop(): void {
    this.playToken += 1;
    if (this.currentAudio) {
      const audio = this.currentAudio;
      this.currentAudio = null;
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore cleanup errors
      }
    }
    if (this.currentResolve) {
      const resolve = this.currentResolve;
      this.currentResolve = null;
      resolve();
    }
    audioCoach.cancelSpeech();
    this.notifySpeaking(null, null);
  }

  private playUrlInternal(
    url: string,
    cueId: VoiceCueId | null,
    caption: string | null,
    fallbackText: string,
    interrupt: boolean,
    volume: number,
    fallbackUrl?: string | null
  ): Promise<void> {
    if (!interrupt && this.isCurrentlySpeaking()) {
      return Promise.resolve();
    }

    if (interrupt) {
      this.stop();
    }

    const audio = this.ensureSharedAudio();
    if (!audio) {
      if (fallbackText) {
        audioCoach.speak(fallbackText, true, interrupt);
      }
      return Promise.resolve();
    }

    const token = ++this.playToken;

    return new Promise<void>((resolve) => {
      let settled = false;
      let safetyTimer: number | null = null;

      const clearSafety = () => {
        if (safetyTimer !== null) {
          window.clearTimeout(safetyTimer);
          safetyTimer = null;
        }
      };

      const finish = () => {
        if (settled) return;
        settled = true;
        clearSafety();
        if (this.playToken === token) {
          audio.onended = null;
          audio.onerror = null;
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.notifySpeaking(null, null);
          }
        }
        if (this.currentResolve === finish) {
          this.currentResolve = null;
        }
        resolve();
      };

      const handleFailure = () => {
        const stillActive = this.playToken === token;
        finish();
        if (!stillActive) return;
        if (fallbackUrl && fallbackUrl !== url) {
          void this.playUrlInternal(
            fallbackUrl,
            cueId,
            caption,
            fallbackText,
            true,
            volume,
            null
          );
          return;
        }
        if (fallbackText) {
          audioCoach.speak(fallbackText, true, true);
        }
      };

      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.volume = Math.max(0, Math.min(1, volume));
        audio.src = url;
        audio.currentTime = 0;

        this.currentAudio = audio;
        this.currentResolve = finish;
        this.notifySpeaking(cueId, caption || fallbackText || null);

        audio.onended = () => {
          if (this.playToken === token) finish();
        };
        audio.onerror = () => {
          if (this.playToken === token) handleFailure();
        };

        // Guard against stalled media streams never firing onended
        safetyTimer = window.setTimeout(() => {
          if (this.playToken === token) finish();
        }, 18000);

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              this.audioUnlocked = true;
            })
            .catch(() => {
              if (this.playToken === token) handleFailure();
            });
        }
      } catch {
        handleFailure();
      }
    });
  }

  /**
   * Plays a dynamic server TTS URL on the exact same single audio channel as voice packs,
   * preventing simultaneous double-speaking.
   */
  public playDynamicUrl(
    url: string,
    options: {
      enabled: boolean;
      caption?: string;
      fallbackText?: string;
      fallbackCueId?: VoiceCueId;
      packId?: string;
      interrupt?: boolean;
      volume?: number;
    }
  ): Promise<void> {
    const {
      enabled,
      caption = '',
      fallbackText = caption,
      fallbackCueId,
      packId = this.activePackId,
      interrupt = true,
      volume = 0.95,
    } = options;
    if (!enabled || !url || typeof Audio === 'undefined') {
      if (enabled && fallbackText) {
        audioCoach.speak(fallbackText, true, interrupt);
      }
      return Promise.resolve();
    }
    const fallbackUrl = fallbackCueId
      ? this.resolveClipUrl(packId, fallbackCueId)
      : null;
    return this.playUrlInternal(
      url,
      null,
      caption,
      fallbackText,
      interrupt,
      volume,
      fallbackUrl
    );
  }

  /**
   * Speaks a contextual coaching guidance line reliably across every runtime:
   * 1. If server TTS is explicitly enabled (Windows PC host), uses `/api/tts` WAV (with offline clip fallback).
   * 2. Otherwise if browser has a working Chinese Web Speech voice, speaks directly with an onstart watchdog;
   *    if Web Speech fails silently within 750ms, automatically falls back to the recorded offline clip!
   * 3. Otherwise plays a real recorded offline clip (`fallbackCueId`) while showing the exact `text` caption.
   */
  public speakGuidance(
    text: string,
    options: {
      enabled: boolean;
      ttsUrl?: string;
      preferServerTts?: boolean;
      fallbackCueId?: VoiceCueId;
      packId?: string;
      interrupt?: boolean;
    }
  ): Promise<void> {
    const {
      enabled,
      ttsUrl,
      preferServerTts = false,
      fallbackCueId,
      packId = this.activePackId,
      interrupt = false,
    } = options;
    if (!enabled || !text) return Promise.resolve();
    if (!interrupt && this.isCurrentlySpeaking()) {
      return Promise.resolve();
    }

    const fallbackUrl = fallbackCueId
      ? this.resolveClipUrl(packId, fallbackCueId)
      : null;

    // 1. Windows PC host with offline SAPI TTS enabled
    if (preferServerTts && ttsUrl && typeof Audio !== 'undefined') {
      return this.playUrlInternal(
        ttsUrl,
        null,
        text,
        text,
        interrupt,
        0.95,
        fallbackUrl
      );
    }

    // 2. Browser native zh-CN Web Speech synthesis with silent-hang fallback to real audio clip
    if (audioCoach.hasChineseVoice()) {
      if (interrupt) this.stop();
      const token = ++this.playToken;
      return new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (
            this.playToken === token &&
            this.currentCaption === text &&
            this.currentAudio === null
          ) {
            this.notifySpeaking(null, null);
          }
          if (this.currentResolve === finish) {
            this.currentResolve = null;
          }
          resolve();
        };
        const onStartFailed = () => {
          if (settled) return;
          settled = true;
          if (this.currentResolve === finish) {
            this.currentResolve = null;
          }
          if (this.playToken !== token) {
            resolve();
            return;
          }
          // Web Speech did not start audibly -> immediately play real recorded clip!
          if (fallbackUrl && typeof Audio !== 'undefined') {
            this.notifySpeaking(null, null);
            void this.playUrlInternal(
              fallbackUrl,
              fallbackCueId ?? null,
              text,
              '',
              true,
              1.0,
              null
            ).finally(resolve);
            return;
          }
          this.notifySpeaking(null, null);
          resolve();
        };
        this.currentResolve = finish;
        this.notifySpeaking(null, text);
        audioCoach.speak(text, true, true, finish, onStartFailed);
      });
    }

    // 3. Offline / Linux / Android WebView fallback: play a real recorded cue while keeping exact guidance caption
    if (fallbackUrl && typeof Audio !== 'undefined') {
      return this.playUrlInternal(
        fallbackUrl,
        fallbackCueId ?? null,
        text,
        text,
        interrupt,
        1.0,
        null
      );
    }

    audioCoach.speak(text, true, interrupt);
    return Promise.resolve();
  }

  /**
   * Plays an expressive voice pack cue.
   * - `interrupt: true` (default): stops any lower-priority audio and speaks immediately.
   * - `interrupt: false`: skips if an audio clip is currently mid-sentence.
   */
  public playCue(
    cueId: VoiceCueId,
    options: {
      enabled: boolean;
      packId?: string;
      interrupt?: boolean;
      fallbackText?: string;
      volume?: number;
    }
  ): Promise<void> {
    const {
      enabled,
      packId = this.activePackId,
      interrupt = true,
      fallbackText,
      volume = 1.0,
    } = options;

    if (!enabled) return Promise.resolve();

    if (!interrupt && this.currentAudio && !this.currentAudio.paused) {
      return Promise.resolve();
    }

    if (!this.loadedCustomPacks && packId.startsWith('custom_voice_')) {
      void this.ensureCustomPacksLoaded();
    }

    const script = VOICE_SCRIPT_MAP[cueId];
    const spokenFallback = fallbackText ?? script?.text ?? '';
    const url = this.resolveClipUrl(packId, cueId);

    if (!url || typeof Audio === 'undefined') {
      if (spokenFallback) {
        audioCoach.speak(spokenFallback, true, interrupt);
      }
      return Promise.resolve();
    }

    return this.playUrlInternal(
      url,
      cueId,
      script?.text ?? spokenFallback,
      spokenFallback,
      interrupt,
      volume
    );
  }

  /** Plays natural human voice rep count (1..25 via MP3 resource, >25 via speech fallback) */
  public playRep(
    repNum: number,
    options: { enabled: boolean; packId?: string; interrupt?: boolean }
  ): Promise<void> {
    if (!options.enabled || repNum <= 0) return Promise.resolve();
    if (repNum <= 25) {
      return this.playCue(`rep_${repNum}` as VoiceCueId, {
        enabled: true,
        packId: options.packId,
        interrupt: options.interrupt ?? false,
        fallbackText: String(repNum),
      });
    }
    if (!options.interrupt && this.currentAudio && !this.currentAudio.paused) {
      return Promise.resolve();
    }
    audioCoach.speak(String(repNum), true, Boolean(options.interrupt));
    return Promise.resolve();
  }
}

export const voicePackPlayer = new VoicePackPlayerEngine();
