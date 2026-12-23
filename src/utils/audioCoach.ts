import type { BreathSoundStyle } from '../types';

/**
 * Offline Audio, Voice & Procedural Breathing Soundscape Engine
 * - Uses Web Speech API (zh-CN) for posture reminders and countdown announcements
 * - Uses Web Audio API procedural synthesis for:
 *   1. Rich breathing soundscapes (wave / zen / rhythm) synchronized to 4s inhale & 4s exhale
 *   2. Per-beat rhythmic tactile ticks (1-2-3-4) so users can pace breathing eyes-closed
 *   3. Crisp 3-2-1 countdown beeps, start/rest/complete chimes
 * - Manages Screen Wake Lock API during active plank sessions
 */

class AudioCoachEngine {
  private audioCtx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeBreathNodes: AudioNode[] = [];
  private zhVoice: SpeechSynthesisVoice | null = null;
  private speechStartFailed = false;
  private wakeLockSentinel: WakeLockSentinel | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.resolveChineseVoice();
      window.speechSynthesis.onvoiceschanged = () => {
        this.resolveChineseVoice();
      };
    }
  }

  private resolveChineseVoice(): void {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      // Prefer local on-device Chinese voices first (remote cloud voices often stall silently offline/on LAN)
      this.zhVoice =
        voices.find((v) => v.localService && v.lang.toLowerCase() === 'zh-cn') ||
        voices.find((v) => v.localService && v.lang.toLowerCase().startsWith('zh')) ||
        voices.find((v) => v.lang.toLowerCase() === 'zh-cn') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('zh')) ||
        null;
    } catch {
      this.zhVoice = null;
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.audioCtx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /** Lazily generates a 2-second warm pink noise buffer for organic wave/breath swells */
  private ensurePinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /** Must be called inside a user gesture handler to unlock mobile audio playback */
  public unlock(): void {
    const ctx = this.ensureAudioContext();
    if (ctx) {
      this.ensurePinkNoiseBuffer(ctx);
    }
    this.speechStartFailed = false;
    this.resolveChineseVoice();
  }

  public hasChineseVoice(): boolean {
    if (
      this.speechStartFailed ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return false;
    }
    if (!this.zhVoice) {
      this.resolveChineseVoice();
    }
    return Boolean(this.zhVoice);
  }

  public speak(
    text: string,
    enabled: boolean,
    interrupt = true,
    onEnd?: () => void,
    onStartFailed?: () => void
  ): boolean {
    if (
      !enabled ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      if (onStartFailed) onStartFailed();
      else onEnd?.();
      return false;
    }
    try {
      if (interrupt) {
        window.speechSynthesis.cancel();
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = 1.04;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      if (this.zhVoice) {
        utterance.voice = this.zhVoice;
      }

      let done = false;
      let started = false;
      let startTimer: number | null = null;
      let maxTimer: number | null = null;

      const clearTimers = () => {
        if (startTimer !== null) {
          window.clearTimeout(startTimer);
          startTimer = null;
        }
        if (maxTimer !== null) {
          window.clearTimeout(maxTimer);
          maxTimer = null;
        }
      };

      const finish = () => {
        if (done) return;
        done = true;
        clearTimers();
        onEnd?.();
      };

      const failStart = () => {
        if (done || started) return;
        done = true;
        clearTimers();
        this.speechStartFailed = true;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        if (onStartFailed) onStartFailed();
        else onEnd?.();
      };

      utterance.onstart = () => {
        started = true;
        if (startTimer !== null) {
          window.clearTimeout(startTimer);
          startTimer = null;
        }
      };
      utterance.onend = finish;
      utterance.onerror = () => {
        if (!started && onStartFailed) {
          failStart();
        } else {
          finish();
        }
      };

      // If Web Speech fails silently without firing onstart within 750ms, fall back to recorded clips
      if (onStartFailed) {
        startTimer = window.setTimeout(failStart, 750);
      }
      maxTimer = window.setTimeout(finish, Math.max(2800, text.length * 320));

      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      if (onStartFailed) onStartFailed();
      else onEnd?.();
      return false;
    }
  }

  public cancelSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  /** Immediately stops any continuous breathing swell nodes (on pause / mute / exit) */
  public stopBreathAudio(): void {
    for (const node of this.activeBreathNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.activeBreathNodes = [];
  }

  private trackBreathNode(node: AudioNode): void {
    this.activeBreathNodes.push(node);
    if (this.activeBreathNodes.length > 24) {
      this.activeBreathNodes.splice(0, this.activeBreathNodes.length - 24);
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.16,
    delaySec = 0,
    attackSec = 0.015
  ): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + attackSec);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.03);
    } catch {
      // Ignore audio errors
    }
  }

  /**
   * Plays a continuous 4-second organic breath soundscape swell at the start of Inhale or Exhale
   */
  public playBreathPhase(
    phase: 'inhale' | 'exhale',
    style: BreathSoundStyle,
    enabled: boolean,
    durationSec = 3.85
  ): void {
    if (!enabled) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    this.stopBreathAudio();
    const now = ctx.currentTime;

    try {
      if (style === 'wave') {
        // 1. Filtered pink noise ocean/breath airflow sweep
        const src = ctx.createBufferSource();
        src.buffer = this.ensurePinkNoiseBuffer(ctx);
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(1.15, now);

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.0001, now);

        if (phase === 'inhale') {
          filter.frequency.setValueAtTime(220, now);
          filter.frequency.exponentialRampToValueAtTime(980, now + durationSec * 0.85);
          noiseGain.gain.linearRampToValueAtTime(0.24, now + durationSec * 0.65);
          noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
        } else {
          filter.frequency.setValueAtTime(900, now);
          filter.frequency.exponentialRampToValueAtTime(180, now + durationSec * 0.9);
          noiseGain.gain.linearRampToValueAtTime(0.22, now + 0.35);
          noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
        }

        src.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(ctx.destination);
        src.start(now);
        src.stop(now + durationSec + 0.05);
        this.trackBreathNode(src);
        this.trackBreathNode(noiseGain);

        // 2. Gentle harmonic cue chord marking the breath turnaround
        if (phase === 'inhale') {
          this.playTone(392.0, 0.55, 'sine', 0.14, 0, 0.04); // G4
          this.playTone(523.25, 0.65, 'sine', 0.13, 0.12, 0.05); // C5 (lifting)
        } else {
          this.playTone(440.0, 0.5, 'sine', 0.13, 0, 0.04); // A4
          this.playTone(329.63, 0.75, 'sine', 0.14, 0.12, 0.06); // E4 (grounding)
        }
      } else if (style === 'zen') {
        // Warm singing bowl harmonic swell
        const baseFreq = phase === 'inhale' ? 261.63 : 196.0; // C4 inhale, G3 exhale
        const harmonics = [
          { mult: 1, peak: 0.18 },
          { mult: 2, peak: 0.07 },
          { mult: 3.01, peak: 0.035 },
        ];

        for (const h of harmonics) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(baseFreq * h.mult, now);
          if (phase === 'inhale') {
            osc.frequency.linearRampToValueAtTime(
              baseFreq * h.mult * 1.015,
              now + durationSec * 0.8
            );
          } else {
            osc.frequency.linearRampToValueAtTime(
              baseFreq * h.mult * 0.985,
              now + durationSec * 0.9
            );
          }

          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(
            h.peak,
            now + (phase === 'inhale' ? 0.65 : 0.25)
          );
          gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + durationSec + 0.05);
          this.trackBreathNode(osc);
          this.trackBreathNode(gain);
        }
      } else {
        // 'rhythm' style: crisp athletic turnaround cue + subtle low sub pulse
        if (phase === 'inhale') {
          this.playTone(130.81, 0.24, 'triangle', 0.18, 0, 0.01); // C3 grounding thump
        } else {
          this.playTone(98.0, 0.28, 'triangle', 0.18, 0, 0.01); // G2 grounding thump
        }
      }
    } catch {
      // Ignore audio scheduling errors
    }
  }

  /**
   * Plays a subtle, distinct per-second rhythmic pulse (beatIndex: 0, 1, 2, 3)
   * synchronized to the 4-count inhale and 4-count exhale cadence.
   */
  public playBreathBeat(
    phase: 'inhale' | 'exhale',
    beatIndex: number, // 0..3
    style: BreathSoundStyle,
    enabled: boolean
  ): void {
    if (!enabled) return;

    const clampedBeat = Math.max(0, Math.min(3, beatIndex));

    if (style === 'rhythm') {
      // Crisp wooden/marimba melodic cadence: rises on inhale, descends on exhale
      const inhaleNotes = [392.0, 440.0, 523.25, 587.33]; // G4 A4 C5 D5
      const exhaleNotes = [523.25, 440.0, 392.0, 329.63]; // C5 A4 G4 E4
      const freq =
        phase === 'inhale' ? inhaleNotes[clampedBeat] : exhaleNotes[clampedBeat];
      const accent = clampedBeat === 0 ? 0.2 : 0.12;
      this.playTone(freq, 0.14, 'triangle', accent, 0, 0.008);
      // Subtle wood-click overtone
      this.playTone(freq * 2, 0.045, 'sine', accent * 0.35, 0, 0.004);
      return;
    }

    if (style === 'zen') {
      // Delicate Tibetan bell tap on beats 2, 3, 4 (beat 0 already has the bowl resonance)
      if (clampedBeat === 0) return;
      const inhaleSteps = [523.25, 587.33, 659.25, 783.99];
      const exhaleSteps = [587.33, 523.25, 440.0, 392.0];
      const freq =
        phase === 'inhale' ? inhaleSteps[clampedBeat] : exhaleSteps[clampedBeat];
      this.playTone(freq, 0.24, 'sine', 0.085, 0, 0.01);
      return;
    }

    // 'wave' style: gentle warm pulse on beats 2, 3, 4 to anchor timing without cluttering the ocean swell
    if (clampedBeat === 0) return;
    const freq =
      phase === 'inhale'
        ? 293.66 + clampedBeat * 36
        : 349.23 - clampedBeat * 34;
    this.playTone(freq, 0.12, 'sine', 0.09, 0, 0.012);
  }

  /**
   * Plays a clean rhythmic cadence beat for rep-based home exercises (push-ups, wall crunches).
   * 'down' = lower/inhale prep pulse, 'up' = push/crunch peak pulse (accented on milestones).
   */
  public playRepBeat(
    phase: 'down' | 'up',
    isAccent: boolean,
    enabled: boolean
  ): void {
    if (!enabled) return;
    if (phase === 'down') {
      this.playTone(329.63, 0.09, 'sine', 0.11, 0, 0.008); // E4 soft lower
      return;
    }
    const freq = isAccent ? 783.99 : 587.33; // G5 milestone / D5 standard rep peak
    this.playTone(freq, 0.12, 'triangle', isAccent ? 0.2 : 0.15, 0, 0.006);
  }

  public playCountdownTick(enabled: boolean): void {
    if (!enabled) return;
    this.playTone(720, 0.12, 'sine', 0.18);
  }

  public playStartGo(enabled: boolean): void {
    if (!enabled) return;
    this.playTone(880, 0.16, 'triangle', 0.2, 0);
    this.playTone(1174.66, 0.26, 'triangle', 0.18, 0.11);
  }

  /** Bright rising confirmation chime when the expected exercise posture locks in (ready). */
  public playReadyChime(enabled: boolean): void {
    if (!enabled) return;
    this.playTone(587.33, 0.11, 'triangle', 0.19, 0, 0.008); // D5
    this.playTone(783.99, 0.13, 'triangle', 0.2, 0.085, 0.008); // G5
    this.playTone(1174.66, 0.22, 'sine', 0.18, 0.17, 0.01); // D6
  }

  /** Soft gentle two-note cue before periodic "posture not ready" voice prompts. */
  public playAlignPromptChime(enabled: boolean): void {
    if (!enabled) return;
    this.playTone(440.0, 0.11, 'sine', 0.13, 0, 0.01); // A4
    this.playTone(392.0, 0.15, 'sine', 0.12, 0.1, 0.01); // G4
  }

  public playRestChime(enabled: boolean): void {
    if (!enabled) return;
    this.stopBreathAudio();
    this.playTone(587.33, 0.18, 'sine', 0.15, 0);
    this.playTone(440, 0.28, 'sine', 0.14, 0.15);
  }

  public playCompleteChime(enabled: boolean): void {
    if (!enabled) return;
    this.stopBreathAudio();
    this.playTone(523.25, 0.18, 'triangle', 0.16, 0);
    this.playTone(659.25, 0.18, 'triangle', 0.16, 0.13);
    this.playTone(783.99, 0.22, 'triangle', 0.16, 0.26);
    this.playTone(1046.5, 0.44, 'triangle', 0.19, 0.39);
  }

  public async requestWakeLock(): Promise<void> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
      };
      if (nav.wakeLock) {
        this.wakeLockSentinel = await nav.wakeLock.request('screen');
      }
    } catch {
      // Ignore if wake lock is blocked or unsupported
    }
  }

  public async releaseWakeLock(): Promise<void> {
    if (!this.wakeLockSentinel) return;
    try {
      await this.wakeLockSentinel.release();
    } catch {
      // Ignore
    } finally {
      this.wakeLockSentinel = null;
    }
  }
}

export const audioCoach = new AudioCoachEngine();
