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
 * Offline Voice Pack Audio Engine
 * - Plays pre-generated expressive MP3 voice clips from `/public/voices/<packId>/`
 *   or user-imported custom packs stored in IndexedDB.
 * - Falls back cleanly to built-in female coach or Web Speech API if any clip is missing.
 * - Handles mobile WebView / iOS audio unlocking and clean interruption so cues never overlap awkwardly.
 */
class VoicePackPlayerEngine {
  private activePackId: string = DEFAULT_VOICE_PACK_ID;
  private customPacksById = new Map<string, CustomVoicePackRecord>();
  private blobUrlCache = new Map<string, string>();
  private currentAudio: HTMLAudioElement | null = null;
  private currentResolve: (() => void) | null = null;
  private currentCueId: VoiceCueId | null = null;
  private onSpeakingChange: ((cueId: VoiceCueId | null) => void) | null = null;
  private loadedCustomPacks = false;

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

  private notifySpeaking(cueId: VoiceCueId | null): void {
    this.currentCueId = cueId;
    this.onSpeakingChange?.(cueId);
  }

  public isCurrentlySpeaking(): boolean {
    return this.currentCueId !== null;
  }

  private packUrl(pack: VoicePackMeta | undefined, cueId: VoiceCueId): string | null {
    if (!pack?.baseUrl) return null;
    const ext = pack.ext ?? 'mp3';
    return `${pack.baseUrl}/${cueId}.${ext}?v=3`;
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
      // Coach lines are not part of the legacy 48-clip custom packs -> full built-in pack
      if (isCoachCue && fullPack) {
        return this.packUrl(fullPack, cueId);
      }
      // If custom pack didn't record this specific clip, fall back cleanly to default pack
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
    return this.packUrl(fallbackBuiltin, cueId);
  }

  public stop(): void {
    if (this.currentAudio) {
      const audio = this.currentAudio;
      this.currentAudio = null;
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.currentTime = 0;
        audio.src = '';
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
    this.notifySpeaking(null);
  }

  /**
   * Plays an expressive voice pack cue.
   * - `interrupt: true` (default): stops any lower-priority audio and speaks immediately.
   * - `interrupt: false`: skips if a high-priority long phrase is currently mid-sentence.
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

    if (interrupt) {
      this.stop();
    }

    return new Promise<void>((resolve) => {
      let settled = false;
      try {
        const audio = new Audio(url);
        audio.preload = 'auto';
        audio.volume = Math.max(0, Math.min(1, volume));
        this.currentAudio = audio;
        this.notifySpeaking(cueId);

        const finish = () => {
          if (settled) return;
          settled = true;
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.notifySpeaking(null);
          }
          if (this.currentResolve === finish) {
            this.currentResolve = null;
          }
          resolve();
        };
        this.currentResolve = finish;

        audio.onended = finish;
        audio.onerror = () => {
          const stillActive = this.currentAudio === audio;
          finish();
          if (stillActive && spokenFallback) {
            audioCoach.speak(spokenFallback, true, true);
          }
        };

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            const stillActive = this.currentAudio === audio;
            finish();
            if (stillActive && spokenFallback) {
              audioCoach.speak(spokenFallback, true, true);
            }
          });
        }
      } catch {
        if (!settled) {
          settled = true;
          if (spokenFallback) {
            audioCoach.speak(spokenFallback, true, true);
          }
          resolve();
        }
      }
    });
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
