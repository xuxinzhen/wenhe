import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  FastForward,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type { GuidanceSettings, PerceivedEffort } from '../types';
import {
  PLANK_IMAGES,
  formatClock,
  formatDurationShort,
} from '../data/plankData';
import {
  DEFAULT_VOICE_PACK_ID,
  VOICE_SCRIPT_MAP,
  type VoiceCueId,
} from '../data/voicePacks';
import pushupFullImg from '../assets/images/posture_pushup_full.jpg';
import wallCrunchFullImg from '../assets/images/posture_wall_crunch_full.jpg';
import { audioCoach } from '../utils/audioCoach';
import { voicePackPlayer } from '../utils/voicePackPlayer';
import {
  fetchHealth,
  getAuth,
  ttsUrl,
  type CoachEvent,
  type CoachState,
} from '../api/server';
import { useVideoCoach, type CoachSource } from '../hooks/useVideoCoach';
import { VideoCoachStage } from './VideoCoachStage';

const UNALIGNED_PROMPTS: Record<'pushup' | 'wall-crunch' | 'plank', [string, string]> = {
  pushup: [
    '俯卧撑动作还没准备好，请头朝镜头双手撑地，身体对齐屏幕剪影',
    '还没识别到俯卧撑姿势，请确认全身入镜、头朝手机方向撑成平板',
  ],
  'wall-crunch': [
    '仰卧摸腿动作还没准备好，请头朝镜头仰卧躺好，双脚轻靠远处墙面',
    '还没识别到仰卧姿势，请平躺对齐屏幕剪影、头靠近镜头再卷腹',
  ],
  plank: [
    '平板支撑动作还没准备好，请头朝镜头前臂撑地，身体对齐屏幕剪影',
    '还没识别到平板姿势，请双肘撑在肩膀正下方、身体绷直对齐剪影',
  ],
};

const READY_CONFIRM_PROMPTS: Record<
  'framing' | 'active',
  Record<'pushup' | 'wall-crunch' | 'plank', string>
> = {
  framing: {
    pushup: '俯卧撑姿势已就位，动作准备好了，可以开始！',
    'wall-crunch': '仰卧摸腿姿势已就位，动作准备好了，可以开始！',
    plank: '平板支撑姿势已就位，动作准备好了，可以开始！',
  },
  active: {
    pushup: '俯卧撑姿势已就位，动作准备好了，开始计数！',
    'wall-crunch': '仰卧摸腿姿势已就位，动作准备好了，开始计数！',
    plank: '平板支撑姿势已就位，动作准备好了，开始计时！',
  },
};

const LOST_ALIGN_PROMPT = '姿势偏离了，动作还没准备好，请重新对齐屏幕剪影';

const REP_STALL_PROMPTS: Record<'pushup' | 'wall-crunch', string> = {
  pushup: '暂时没计到新次数，请按屏幕剪影完整下放胸口再推直手臂',
  'wall-crunch': '暂时没计到新次数，请下背贴垫后吐气卷起肩胛，再缓慢躺平',
};

function getCoachReadyFallbackCue(
  exerciseId: 'pushup' | 'wall-crunch' | 'plank'
): VoiceCueId {
  if (exerciseId === 'plank') return 'coach_plank_start';
  if (exerciseId === 'wall-crunch') return 'coach_crunch_start';
  return 'coach_pushup_start';
}

export interface HomeGuidedConfig {
  pushupSets: number;
  pushupReps: number;
  crunchSets: number;
  crunchReps: number;
  plankTargetSec: number;
  plankChallengeDay?: number;
  plankIsRestDay?: boolean;
  /**
   * voice = 免看屏语音节奏跟练（原有模式）
   * video = 视频陪练：摄像头画面实时传到本机服务，由 MediaPipe 识别计数、纠姿、打气
   */
  coachMode?: 'voice' | 'video';
}

export interface HomeGuidedWorkoutResult {
  pushupSetReps: number[];
  crunchSetReps: number[];
  plankDurationSec: number;
  plankTargetSec: number;
  plankChallengeDay?: number;
  effort: PerceivedEffort;
}

interface GuidedStep {
  id: string;
  kind: 'reps' | 'plank';
  exerciseId: 'pushup' | 'wall-crunch' | 'plank';
  name: string;
  setIndex: number;
  totalSets: number;
  targetCount: number; // reps or seconds
  repCycleMs: number;
  restAfterSec: number;
  photo: string;
  downLabel: string;
  upLabel: string;
  cue: string;
}

type RunnerPhase = 'prep' | 'active' | 'rest' | 'summary';
type PaceMode = 'slow' | 'normal' | 'fast';

const PACE_MULTIPLIER: Record<PaceMode, number> = {
  slow: 1.25,
  normal: 1.0,
  fast: 0.85,
};

const PACE_LABEL: Record<PaceMode, string> = {
  slow: '慢速精控',
  normal: '标准节奏',
  fast: '稍快节奏',
};

function getStepStartCue(step: GuidedStep): VoiceCueId {
  if (step.kind === 'plank') return 'plank_start';
  if (step.exerciseId === 'wall-crunch') {
    return step.setIndex === 1 ? 'crunch_start' : 'crunch_next_set';
  }
  return step.setIndex === 1 ? 'pushup_start' : 'pushup_next_set';
}

interface HomeGuidedWorkoutOverlayProps {
  config: HomeGuidedConfig;
  settings: GuidanceSettings;
  onComplete: (result: HomeGuidedWorkoutResult) => void;
  onDiscard: () => void;
}

export function HomeGuidedWorkoutOverlay({
  config,
  settings,
  onComplete,
  onDiscard,
}: HomeGuidedWorkoutOverlayProps) {
  const steps = useMemo<GuidedStep[]>(() => {
    const list: GuidedStep[] = [];
    for (let i = 1; i <= config.pushupSets; i++) {
      list.push({
        id: `pushup-${i}`,
        kind: 'reps',
        exerciseId: 'pushup',
        name: '标准俯卧撑',
        setIndex: i,
        totalSets: config.pushupSets,
        targetCount: config.pushupReps,
        // Controlled realistic tempo: 1.6s eccentric down + 1.6s concentric up
        repCycleMs: 3200,
        restAfterSec: i < config.pushupSets ? 35 : 40,
        photo: pushupFullImg,
        downLabel: '慢放吸气',
        upLabel: '推起吐气',
        cue: '全身绷直五点一线，手肘向后斜收 45°',
      });
    }
    for (let i = 1; i <= config.crunchSets; i++) {
      list.push({
        id: `crunch-${i}`,
        kind: 'reps',
        exerciseId: 'wall-crunch',
        name: '靠墙仰卧摸腿',
        setIndex: i,
        totalSets: config.crunchSets,
        targetCount: config.crunchReps,
        // Controlled realistic tempo: 1.45s eccentric down + 1.45s concentric up
        repCycleMs: 2900,
        restAfterSec: i < config.crunchSets ? 30 : 40,
        photo: wallCrunchFullImg,
        downLabel: '慢落吸气',
        upLabel: '卷起摸腿',
        cue: '下背贴紧瑜伽垫，吐气卷起肩胛摸小腿',
      });
    }
    list.push({
      id: 'plank-final',
      kind: 'plank',
      exerciseId: 'plank',
      name: '标准平板支撑',
      setIndex: 1,
      totalSets: 1,
      targetCount: Math.max(15, config.plankTargetSec),
      repCycleMs: 1000,
      restAfterSec: 0,
      photo: PLANK_IMAGES.correctForm,
      downLabel: '鼻吸 4 秒',
      upLabel: '口呼 4 秒',
      cue: '沉肩推地、收紧腹部、夹紧臀部，不要憋气',
    });
    return list;
  }, [config]);

  const [stepIdx, setStepIdx] = useState(0);
  const [phase, setPhase] = useState<RunnerPhase>('prep');
  const [isPaused, setIsPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [paceMode, setPaceMode] = useState<PaceMode>('normal');

  // Voice mode uses 16s timed intro; Video mode opens live camera framing first (user taps 5s countdown or start)
  const [prepRemaining, setPrepRemaining] = useState<number>(
    config.coachMode === 'video'
      ? 0
      : settings.voiceEnabled
      ? 16
      : settings.prepSeconds
  );
  const [videoPrepCountdown, setVideoPrepCountdown] = useState<number | null>(null);
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [waitingLeadIn, setWaitingLeadIn] = useState(false);

  // Active rep exercise state
  const [currentRep, setCurrentRep] = useState(0);
  const [repHalfPhase, setRepHalfPhase] = useState<'down' | 'up'>('down');

  // Active plank state
  const [plankElapsed, setPlankElapsed] = useState(0);

  // Live companion speaking caption state
  const [speakingCue, setSpeakingCue] = useState<VoiceCueId | null>(null);
  const [liveCaption, setLiveCaption] = useState<string | null>(null);

  // Recorded actuals for auto-logging
  const [pushupRecords, setPushupRecords] = useState<number[]>([]);
  const [crunchRecords, setCrunchRecords] = useState<number[]>([]);
  const [recordedPlankSec, setRecordedPlankSec] = useState(0);
  const [lastCompletedType, setLastCompletedType] = useState<
    'pushup' | 'wall-crunch' | null
  >(null);

  const [effort, setEffort] = useState<PerceivedEffort>('moderate');
  const [confirmExit, setConfirmExit] = useState(false);

  // ---- 视频陪练（本机服务端实时识别）-------------------------------------
  const [forceVoiceMode, setForceVoiceMode] = useState(false);
  const [coachSource, setCoachSource] = useState<CoachSource>('camera');
  const [coachFile, setCoachFile] = useState<File | null>(null);
  const [coachFileStart, setCoachFileStart] = useState(0);
  const videoMode = config.coachMode === 'video' && !forceVoiceMode;
  const immersiveVideo = videoMode && (phase === 'prep' || phase === 'active');
  const keepCameraMounted = videoMode && phase !== 'summary';

  const currentStep = steps[stepIdx] ?? steps[0];
  const nextStep = steps[stepIdx + 1];

  const coachExercise: 'pushup' | 'crunch' | 'plank' =
    currentStep.exerciseId === 'pushup'
      ? 'pushup'
      : currentStep.exerciseId === 'wall-crunch'
      ? 'crunch'
      : 'plank';
  const stepFinishRef = useRef(false);
  const manualOffsetRef = useRef(0);
  const noPersonSinceRef = useRef(0);
  const unalignedSinceRef = useRef(0);
  const readySinceRef = useRef(0);
  const lastAnnouncedReadyRef = useRef<'unknown' | 'not_ready' | 'ready'>('unknown');
  const lastReadyAnnounceAtRef = useRef(0);
  const lastRepActivityAtRef = useRef(0);
  const lastWatchdogPromptAtRef = useRef(0);
  const promptRotateIdxRef = useRef(0);
  const latestCoachStateRef = useRef<CoachState | null>(null);
  const serverTtsAvailableRef = useRef(false);
  const coachVoiceGenRef = useRef(0);
  const lastGlobalTipAtRef = useRef(0);
  const lastCueAtMapRef = useRef<Record<string, number>>({});
  const plankMilestonesRef = useRef<{
    breath?: boolean;
    posture?: boolean;
    breath2?: boolean;
    half?: boolean;
    last15?: boolean;
    last10?: boolean;
    final5?: boolean;
  }>({});
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const videoPrepCountdownRef = useRef(videoPrepCountdown);
  videoPrepCountdownRef.current = videoPrepCountdown;
  const currentRepRef = useRef(currentRep);
  currentRepRef.current = currentRep;
  const plankElapsedRef = useRef(plankElapsed);
  plankElapsedRef.current = plankElapsed;

  useEffect(() => {
    stepFinishRef.current = false;
    manualOffsetRef.current = 0;
    noPersonSinceRef.current = 0;
    unalignedSinceRef.current = 0;
    readySinceRef.current = 0;
    lastAnnouncedReadyRef.current = 'unknown';
    lastReadyAnnounceAtRef.current = 0;
    lastRepActivityAtRef.current = performance.now();
    lastWatchdogPromptAtRef.current = 0;
    promptRotateIdxRef.current = 0;
    latestCoachStateRef.current = null;
    lastGlobalTipAtRef.current = 0;
    lastCueAtMapRef.current = {};
    coachVoiceGenRef.current += 1;
    plankMilestonesRef.current = {};
  }, [stepIdx]);

  const voiceOn = settings.voiceEnabled && !muted;
  const sfxOn = settings.soundEffectsEnabled && !muted;
  const breathAudioOn = settings.breathGuideEnabled && !muted;
  const activeVoicePackId = settings.voicePackId || DEFAULT_VOICE_PACK_ID;

  const plankCueToggleRef = useRef(0);
  const finishDelayTimerRef = useRef<number | null>(null);
  const breathCycleSec = plankElapsed % 8;
  const isInhale = breathCycleSec < 4;
  const breathBeatIndex = breathCycleSec % 4;

  // ---- 视频陪练：单声道优先级 + 冷却语音调度器 ----------------------------
  // P0（里程碑/转场/倒数）立即打断；P1（报数）即时播报并取消挂起纠姿；
  // P2（实时纠姿/表扬）冷却去重，若正在报数则排队等当前音轨自然结束，绝不重叠！
  const scheduleCoachTip = (params: {
    cueId?: VoiceCueId;
    dynamicText?: string;
    cooldownKey: string;
    minCueGapMs?: number;
    minGlobalGapMs?: number;
    waitIfBusy?: boolean;
  }) => {
    if (!voiceOn || mutedRef.current || isPausedRef.current || stepFinishRef.current) {
      return;
    }
    const {
      cueId,
      dynamicText,
      cooldownKey,
      minCueGapMs = 8000,
      minGlobalGapMs = 4000,
      waitIfBusy = true,
    } = params;

    const now = performance.now();
    if (now - lastGlobalTipAtRef.current < minGlobalGapMs) return;
    const prevSame = lastCueAtMapRef.current[cooldownKey] ?? 0;
    if (now - prevSame < minCueGapMs) return;

    const gen = ++coachVoiceGenRef.current;

    const run = async () => {
      if (voicePackPlayer.isCurrentlySpeaking()) {
        if (!waitIfBusy) return;
        await voicePackPlayer.waitUntilIdle(2200);
      }
      if (
        gen !== coachVoiceGenRef.current ||
        mutedRef.current ||
        isPausedRef.current ||
        stepFinishRef.current
      ) {
        return;
      }
      const fireAt = performance.now();
      lastGlobalTipAtRef.current = fireAt;
      lastCueAtMapRef.current[cooldownKey] = fireAt;

      if (cueId) {
        void voicePackPlayer.playCue(cueId, {
          enabled: true,
          packId: activeVoicePackId,
          interrupt: false,
        });
      } else if (dynamicText) {
        void voicePackPlayer.speakGuidance(dynamicText, {
          enabled: true,
          ttsUrl: ttsUrl(dynamicText),
          preferServerTts: serverTtsAvailableRef.current,
          fallbackCueId: getStepStartCue(currentStep),
          packId: activeVoicePackId,
          interrupt: false,
        });
      }
    };

    void run();
  };

  const maybeFinishReps = (count: number) => {
    if (stepFinishRef.current || currentStep.kind !== 'reps') return;
    if (count >= currentStep.targetCount) {
      stepFinishRef.current = true;
      coachVoiceGenRef.current += 1;
      window.setTimeout(() => {
        finishRepStep(currentStep.targetCount);
      }, 900);
    }
  };

  const maybeFinishPlank = (hold: number) => {
    if (stepFinishRef.current || currentStep.kind !== 'plank') return;
    if (hold >= currentStep.targetCount) {
      stepFinishRef.current = true;
      coachVoiceGenRef.current += 1;
      window.setTimeout(() => {
        finishPlankStep(currentStep.targetCount);
      }, 650);
    }
  };

  const handleCoachState = (st: CoachState) => {
    latestCoachStateRef.current = st;
    if (videoMode) {
      const now = performance.now();
      if (st.ok) {
        noPersonSinceRef.current = 0;
      } else if (!noPersonSinceRef.current) {
        noPersonSinceRef.current = now;
      }

      if (st.ready) {
        unalignedSinceRef.current = 0;
        if (!readySinceRef.current) {
          readySinceRef.current = now;
        }
      } else {
        readySinceRef.current = 0;
        if (!unalignedSinceRef.current) {
          unalignedSinceRef.current = now;
        }
      }
    }

    // During framing (prep), only track posture readiness; never count reps or finish sets
    if (phaseRef.current !== 'active') {
      return;
    }

    if (currentStep.kind === 'reps') {
      const shown = Math.min(
        currentStep.targetCount,
        (st.reps || 0) + manualOffsetRef.current
      );
      setCurrentRep(shown);
      setRepHalfPhase(st.phase === 'down' ? 'down' : 'up');
      maybeFinishReps(shown);
    } else if (currentStep.kind === 'plank') {
      const hold = st.hold || 0;
      setPlankElapsed(hold);

      const target = currentStep.targetCount;
      const remaining = Math.max(0, target - hold);
      const halfSec = Math.floor(target / 2);
      const fired = plankMilestonesRef.current;

      // P0：知夏专属平板冲刺倒数（剩余 5s / 10s / 15s / 过半）
      if (remaining <= 5.2 && remaining > 0.5 && !fired.final5) {
        fired.final5 = true;
        coachVoiceGenRef.current += 1;
        audioCoach.playCountdownTick(sfxOn);
        void voicePackPlayer.playCue('plank_final_5', {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      } else if (remaining <= 11.2 && remaining > 6 && target >= 22 && !fired.last10) {
        fired.last10 = true;
        coachVoiceGenRef.current += 1;
        void voicePackPlayer.playCue('plank_last_10', {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      } else if (remaining <= 16.2 && remaining > 11.5 && target >= 32 && !fired.last15) {
        fired.last15 = true;
        coachVoiceGenRef.current += 1;
        void voicePackPlayer.playCue('plank_last_15', {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      } else if (hold >= halfSec && target >= 25 && remaining > 19 && !fired.half) {
        fired.half = true;
        coachVoiceGenRef.current += 1;
        void voicePackPlayer.playCue('plank_half', {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      } else if (target >= 25 && hold >= 10 && remaining > 18 && !fired.breath) {
        fired.breath = true;
        scheduleCoachTip({
          cueId: 'plank_breath',
          cooldownKey: 'plank_breath',
          minCueGapMs: 18000,
          minGlobalGapMs: 5000,
          waitIfBusy: false,
        });
      } else if (target >= 35 && hold >= 22 && remaining > 18 && !fired.posture) {
        fired.posture = true;
        scheduleCoachTip({
          cueId: 'plank_posture',
          cooldownKey: 'plank_posture',
          minCueGapMs: 18000,
          minGlobalGapMs: 5000,
          waitIfBusy: false,
        });
      }

      maybeFinishPlank(hold);
    }
  };

  const handleCoachEvent = (ev: CoachEvent, st: CoachState) => {
    if (phaseRef.current !== 'active' || stepFinishRef.current) return;

    // P1 / P0：动作计数与关键节点
    if (ev.kind === 'rep') {
      lastRepActivityAtRef.current = performance.now();
      const n = ev.rep_total ?? ev.rep ?? st.reps;
      const target = currentStep.targetCount;
      const remaining = target - n;
      const isMilestone = n % 5 === 0 || remaining <= 3 || remaining === 0;
      audioCoach.playRepBeat('up', isMilestone, sfxOn);
      // 取消之前排队的低优先级纠姿，避免抢断报数
      coachVoiceGenRef.current += 1;

      if (remaining === 0) {
        // finish is scheduled by maybeFinishReps
      } else if (remaining === 3 && target >= 6) {
        void voicePackPlayer.playCue('last_3_reps', {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      } else if (remaining === 1) {
        void voicePackPlayer.playCue('last_1_rep', {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      } else if (target >= 6 && n === Math.floor(target / 2)) {
        const halfCue: VoiceCueId =
          currentStep.exerciseId === 'wall-crunch' ? 'crunch_half' : 'pushup_half';
        void voicePackPlayer.playCue(halfCue, {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      } else {
        void voicePackPlayer.playRep(n, {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: false,
        });
      }
      return;
    }

    // 过滤与主流程重复的后端开场/结束播报（统一由知夏开场/转场/通关语音承担）
    if (
      ev.kind === 'segment_start' ||
      ev.kind === 'segment_end' ||
      ev.kind === 'session_end'
    ) {
      return;
    }

    // 平板支撑最后 18 秒完全交由知夏倒数冲刺，跳过后端里程碑防止打架
    if (
      currentStep.kind === 'plank' &&
      ev.kind === 'milestone' &&
      currentStep.targetCount - (st.hold || 0) <= 18
    ) {
      return;
    }

    // P2：实时纠姿与表扬
    if (ev.kind === 'form' || ev.kind === 'praise' || ev.kind === 'milestone') {
      const vk = ev.voice_key;
      const isTip = ev.kind === 'form';
      scheduleCoachTip({
        cueId: vk && vk.startsWith('coach_') ? (vk as VoiceCueId) : undefined,
        dynamicText: vk && vk.startsWith('coach_') ? undefined : ev.speak || ev.text,
        cooldownKey: vk || ev.text || ev.kind,
        minCueGapMs: isTip ? 8500 : 12000,
        minGlobalGapMs: isTip ? 4000 : 6000,
        waitIfBusy: isTip,
      });
    }
  };

  // Decoupled lifecycles:
  // - mediaActive stays true across prep/active/rest so the camera opens immediately & stays warm!
  // - analysisActive runs MediaPipe WS in BOTH prep (framing readiness voice) AND active sets.
  const mediaActive =
    keepCameraMounted && (coachSource === 'camera' || Boolean(coachFile));
  const analysisActive =
    videoMode &&
    (phase === 'prep' || phase === 'active') &&
    !isPaused &&
    !waitingLeadIn &&
    (coachSource === 'camera' || Boolean(coachFile));

  const videoCoach = useVideoCoach({
    mediaActive,
    analysisActive,
    exercise: coachExercise,
    target: currentStep.targetCount,
    source: coachSource,
    file: coachFile,
    fileStartSec: coachFileStart,
    token: getAuth()?.token ?? null,
    onState: handleCoachState,
    onEvent: handleCoachEvent,
  });

  // Probe once whether the server has Windows SAPI TTS enabled
  useEffect(() => {
    if (!videoMode) return;
    let active = true;
    void fetchHealth()
      .then((h) => {
        if (active) serverTtsAvailableRef.current = Boolean(h.tts);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [videoMode]);

  // Real-time Posture Readiness Announcer + Periodic Watchdog (500ms tick)
  // Runs in BOTH framing (prep) and active sets so the user always hears:
  //   1. Instant confirmation ("姿势已就位，动作准备好了！") the moment expected posture locks in
  //   2. Clear periodic guidance when no person is visible or expected posture is not ready yet
  //   3. Alignment-lost alert if posture drifts away mid-set
  useEffect(() => {
    if (
      !videoMode ||
      (phase !== 'prep' && phase !== 'active') ||
      isPaused ||
      waitingLeadIn ||
      videoCoach.cameraStatus !== 'ready' ||
      videoCoach.wsStatus !== 'live'
    ) {
      return;
    }

    const enteredAt = performance.now();
    noPersonSinceRef.current = 0;
    unalignedSinceRef.current = enteredAt;
    readySinceRef.current = 0;
    lastAnnouncedReadyRef.current = 'unknown';
    lastRepActivityAtRef.current = enteredAt;
    lastWatchdogPromptAtRef.current = 0;

    const timer = window.setInterval(() => {
      if (
        !voiceOn ||
        mutedRef.current ||
        isPausedRef.current ||
        stepFinishRef.current ||
        videoPrepCountdownRef.current !== null
      ) {
        return;
      }

      const now = performance.now();
      const st = latestCoachStateRef.current;

      // Priority 1: Posture BECAME READY (held continuously >= 500ms) -> announce immediately!
      if (st?.ok && st.ready) {
        const heldReadyMs = readySinceRef.current ? now - readySinceRef.current : 0;
        if (
          heldReadyMs >= 500 &&
          lastAnnouncedReadyRef.current !== 'ready' &&
          now - lastReadyAnnounceAtRef.current >= 4500
        ) {
          lastAnnouncedReadyRef.current = 'ready';
          lastReadyAnnounceAtRef.current = now;
          lastWatchdogPromptAtRef.current = now;
          audioCoach.playReadyChime(sfxOn);

          const stageKey = phase === 'prep' ? 'framing' : 'active';
          const text = READY_CONFIRM_PROMPTS[stageKey][currentStep.exerciseId];
          const canInterrupt =
            phase === 'prep' ||
            (currentRepRef.current === 0 && plankElapsedRef.current < 1);

          void voicePackPlayer.speakGuidance(text, {
            enabled: true,
            ttsUrl: ttsUrl(text),
            preferServerTts: serverTtsAvailableRef.current,
            fallbackCueId: getCoachReadyFallbackCue(currentStep.exerciseId),
            packId: activeVoicePackId,
            interrupt: canInterrupt,
          });
          return;
        }

        // Priority 3: Active rep exercise posture is locked, but no new rep counted for >= 11s
        if (
          phase === 'active' &&
          currentStep.kind === 'reps' &&
          (currentStep.exerciseId === 'pushup' ||
            currentStep.exerciseId === 'wall-crunch') &&
          !voicePackPlayer.isCurrentlySpeaking() &&
          now - lastRepActivityAtRef.current >= 11000 &&
          now - lastWatchdogPromptAtRef.current >= 9000
        ) {
          lastWatchdogPromptAtRef.current = now;
          lastRepActivityAtRef.current = now;
          const text = REP_STALL_PROMPTS[currentStep.exerciseId];
          void voicePackPlayer.speakGuidance(text, {
            enabled: true,
            ttsUrl: ttsUrl(text),
            preferServerTts: serverTtsAvailableRef.current,
            fallbackCueId: getStepStartCue(currentStep),
            packId: activeVoicePackId,
            interrupt: false,
          });
        }
        return;
      }

      // Never talk over active voice playback for periodic "not ready" reminders
      if (voicePackPlayer.isCurrentlySpeaking()) {
        return;
      }

      // Brief grace period right after entering framing/active before first "not ready" reminder
      if (now - enteredAt < 3200) return;

      const wasReady = lastAnnouncedReadyRef.current === 'ready';
      const minGap = wasReady ? 3500 : 9000;
      if (
        lastWatchdogPromptAtRef.current > 0 &&
        now - lastWatchdogPromptAtRef.current < minGap
      ) {
        return;
      }

      // Case A: No person detected in frame for >= 3s
      if (!st || !st.ok) {
        const missingMs = noPersonSinceRef.current
          ? now - noPersonSinceRef.current
          : now - enteredAt;
        if (missingMs >= 3000) {
          lastAnnouncedReadyRef.current = 'not_ready';
          lastWatchdogPromptAtRef.current = now;
          audioCoach.playAlignPromptChime(sfxOn);
          void voicePackPlayer.playCue('coach_no_person', {
            enabled: true,
            packId: activeVoicePackId,
            interrupt: false,
          });
        }
        return;
      }

      // Case B: Person is visible, but expected exercise posture is NOT ready for >= 3s
      const unalignedMs = unalignedSinceRef.current
        ? now - unalignedSinceRef.current
        : now - enteredAt;
      if (unalignedMs >= 3000) {
        lastAnnouncedReadyRef.current = 'not_ready';
        lastWatchdogPromptAtRef.current = now;
        audioCoach.playAlignPromptChime(sfxOn);

        let text: string;
        if (wasReady) {
          text = LOST_ALIGN_PROMPT;
        } else {
          const variants = UNALIGNED_PROMPTS[currentStep.exerciseId];
          text = variants[promptRotateIdxRef.current % variants.length];
          promptRotateIdxRef.current += 1;
        }

        void voicePackPlayer.speakGuidance(text, {
          enabled: true,
          ttsUrl: ttsUrl(text),
          preferServerTts: serverTtsAvailableRef.current,
          fallbackCueId: getStepStartCue(currentStep),
          packId: activeVoicePackId,
          interrupt: false,
        });
      }
    }, 500);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    videoMode,
    phase,
    isPaused,
    waitingLeadIn,
    videoCoach.cameraStatus,
    videoCoach.wsStatus,
    stepIdx,
    voiceOn,
    sfxOn,
    activeVoicePackId,
  ]);

  const clearPendingFinishTimer = () => {
    if (finishDelayTimerRef.current !== null) {
      window.clearTimeout(finishDelayTimerRef.current);
      finishDelayTimerRef.current = null;
    }
  };

  // Keep screen awake, bind voice pack, & deliver warm opening greeting
  useEffect(() => {
    audioCoach.unlock();
    voicePackPlayer.unlock();
    void audioCoach.requestWakeLock();
    voicePackPlayer.setActivePackId(activeVoicePackId);
    voicePackPlayer.subscribeSpeaking((cue) => setSpeakingCue(cue));
    voicePackPlayer.subscribeCaption((cap) => setLiveCaption(cap));

    // In video mode, deliver a crisp 2s camera-ready cue so real-time posture readiness prompts can follow immediately
    void voicePackPlayer.playCue(videoMode ? 'coach_camera_ready' : 'session_intro', {
      enabled: voiceOn,
      packId: activeVoicePackId,
      interrupt: true,
    });

    return () => {
      clearPendingFinishTimer();
      coachVoiceGenRef.current += 1;
      voicePackPlayer.subscribeSpeaking(null);
      voicePackPlayer.subscribeCaption(null);
      voicePackPlayer.stop();
      audioCoach.stopBreathAudio();
      audioCoach.cancelSpeech();
      void audioCoach.releaseWakeLock();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stop voice immediately if user mutes or pauses
  useEffect(() => {
    if (muted || isPaused) {
      coachVoiceGenRef.current += 1;
      voicePackPlayer.stop();
    }
  }, [muted, isPaused]);

  // Stop breath audio on mute/pause/phase leave
  useEffect(() => {
    if (
      muted ||
      isPaused ||
      phase !== 'active' ||
      currentStep.kind !== 'plank'
    ) {
      audioCoach.stopBreathAudio();
    }
  }, [muted, isPaused, phase, currentStep.kind]);

  // Helper to commit a rep step and transition to rest or next
  const finishRepStep = (completedCount: number) => {
    const safeCount = Math.max(1, completedCount);
    if (currentStep.exerciseId === 'pushup') {
      setPushupRecords((prev) => [...prev, safeCount]);
      setLastCompletedType('pushup');
    } else if (currentStep.exerciseId === 'wall-crunch') {
      setCrunchRecords((prev) => [...prev, safeCount]);
      setLastCompletedType('wall-crunch');
    }

    if (stepIdx < steps.length - 1) {
      const restSec = currentStep.restAfterSec || 30;
      const upcoming = steps[stepIdx + 1];
      setRestRemaining(restSec);
      setPhase('rest');
      audioCoach.playRestChime(sfxOn);

      if (upcoming) {
        const transitionCue: VoiceCueId =
          upcoming.exerciseId === 'wall-crunch' &&
          currentStep.exerciseId !== 'wall-crunch'
            ? 'crunch_transition'
            : upcoming.exerciseId === 'plank'
            ? 'plank_transition'
            : 'rest_great';
        void voicePackPlayer.playCue(transitionCue, {
          enabled: voiceOn,
          packId: activeVoicePackId,
          interrupt: true,
        });
      }
    } else {
      setPhase('summary');
      audioCoach.playCompleteChime(sfxOn);
      void voicePackPlayer.playCue('session_complete', {
        enabled: voiceOn,
        packId: activeVoicePackId,
        interrupt: true,
      });
    }
  };

  // Helper to finish plank step
  const finishPlankStep = (heldSec: number) => {
    const safeSec = Math.max(1, heldSec);
    setRecordedPlankSec(safeSec);
    setPhase('summary');
    audioCoach.stopBreathAudio();
    audioCoach.playCompleteChime(sfxOn);
    void voicePackPlayer.playCue('session_complete', {
      enabled: voiceOn,
      packId: activeVoicePackId,
      interrupt: true,
    });
  };

  // 1a. Voice-Mode Prep Countdown Timer: session_intro -> posture cue -> 3-2-1-Go -> Rep 1
  useEffect(() => {
    if (videoMode || phase !== 'prep' || isPaused) return;
    const timer = window.setInterval(() => {
      setPrepRemaining((prev) => {
        if (prev <= 1) {
          audioCoach.playStartGo(sfxOn);
          setWaitingLeadIn(false);
          setPhase('active');
          setCurrentRep(0);
          setRepHalfPhase('down');
          setPlankElapsed(0);
          return 0;
        }
        if (prev === 8) {
          void voicePackPlayer.playCue(getStepStartCue(steps[0]), {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (prev === 4) {
          void voicePackPlayer.playCue('countdown_321_go', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        }
        if (prev <= 4) {
          audioCoach.playCountdownTick(sfxOn);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [videoMode, phase, isPaused, sfxOn, voiceOn, activeVoicePackId, steps]);

  // 1b. Video-Mode 5s Walk-to-Mat Countdown (started intentionally by user after framing camera)
  useEffect(() => {
    if (!videoMode || phase !== 'prep' || isPaused || videoPrepCountdown === null) {
      return;
    }
    const timer = window.setInterval(() => {
      setVideoPrepCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          audioCoach.playStartGo(sfxOn);
          videoCoach.resetSession();
          setWaitingLeadIn(false);
          setPhase('active');
          setCurrentRep(0);
          setRepHalfPhase('down');
          setPlankElapsed(0);
          return null;
        }
        if (prev === 4) {
          void voicePackPlayer.playCue('countdown_321_go', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        }
        if (prev <= 4) {
          audioCoach.playCountdownTick(sfxOn);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [videoMode, phase, isPaused, videoPrepCountdown, sfxOn, voiceOn, activeVoicePackId]);

  // 2. Active Rep-Based Cadence Engine (Push-ups & Wall Crunches)
  useEffect(() => {
    if (
      videoMode ||
      phase !== 'active' ||
      isPaused ||
      waitingLeadIn ||
      currentStep.kind !== 'reps'
    ) {
      return;
    }

    const halfMs = Math.round(
      (currentStep.repCycleMs * PACE_MULTIPLIER[paceMode]) / 2
    );

    let subTick = 0;
    let repCounter = currentRep;

    // Immediate opening downbeat if starting at 0
    if (repCounter === 0) {
      audioCoach.playRepBeat('down', false, sfxOn);
      setRepHalfPhase('down');
      void voicePackPlayer.playCue('pace_down', {
        enabled: voiceOn,
        packId: activeVoicePackId,
        interrupt: false,
      });
    }

    const timer = window.setInterval(() => {
      subTick += 1;
      if (subTick % 2 === 1) {
        // Concentric UP beat -> complete 1 rep
        repCounter += 1;
        setRepHalfPhase('up');
        setCurrentRep(repCounter);

        const remaining = currentStep.targetCount - repCounter;
        const isMilestone =
          repCounter % 5 === 0 || remaining <= 3 || remaining === 0;
        audioCoach.playRepBeat('up', isMilestone, sfxOn);

        if (remaining === 0) {
          window.clearInterval(timer);
          clearPendingFinishTimer();
          // Give 1.05s breath room so trailing voice finishes naturally before rest transition speaks
          finishDelayTimerRef.current = window.setTimeout(() => {
            finishDelayTimerRef.current = null;
            finishRepStep(repCounter);
          }, 1050);
          return;
        }

        if (remaining === 3 && currentStep.targetCount >= 6) {
          void voicePackPlayer.playCue('last_3_reps', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (remaining === 1) {
          void voicePackPlayer.playCue('last_1_rep', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (
          currentStep.targetCount >= 6 &&
          repCounter === Math.floor(currentStep.targetCount / 2)
        ) {
          const halfCue: VoiceCueId =
            currentStep.exerciseId === 'wall-crunch'
              ? 'crunch_half'
              : 'pushup_half';
          void voicePackPlayer.playCue(halfCue, {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else {
          // Every rep counted aloud cleanly without interrupting mid-sentence coaching
          void voicePackPlayer.playRep(repCounter, {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: false,
          });
        }
      } else {
        // Eccentric DOWN beat
        setRepHalfPhase('down');
        audioCoach.playRepBeat('down', false, sfxOn);
        // Gentle "慢放" tempo anchor on the first 2 eccentric drops
        if (repCounter >= 1 && repCounter <= 2) {
          void voicePackPlayer.playCue('pace_down', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: false,
          });
        }
      }
    }, halfMs);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    phase,
    isPaused,
    waitingLeadIn,
    stepIdx,
    paceMode,
    sfxOn,
    voiceOn,
    activeVoicePackId,
    videoMode,
  ]);

  // 3. Active Plank Countdown + Breathing Soundscape + Expressive Eyes-Free Companion
  useEffect(() => {
    if (videoMode || phase !== 'active' || isPaused || currentStep.kind !== 'plank') return;

    const target = currentStep.targetCount;
    const halfSec = Math.floor(target / 2);

    const timer = window.setInterval(() => {
      setPlankElapsed((prev) => {
        const next = prev + 1;
        const remaining = target - next;

        if (remaining <= 0) {
          window.clearInterval(timer);
          audioCoach.stopBreathAudio();
          clearPendingFinishTimer();
          // Let "停！" land completely before playing session_complete celebration
          finishDelayTimerRef.current = window.setTimeout(() => {
            finishDelayTimerRef.current = null;
            finishPlankStep(target);
          }, 650);
          return target;
        }

        // Breathing soundscape cues
        if (breathAudioOn) {
          const cyclePos = next % 8;
          const phaseNow: 'inhale' | 'exhale' =
            cyclePos < 4 ? 'inhale' : 'exhale';
          const beatIdx = cyclePos % 4;
          if (cyclePos === 0) {
            audioCoach.playBreathPhase(
              'inhale',
              settings.breathSoundStyle,
              true
            );
          } else if (cyclePos === 4) {
            audioCoach.playBreathPhase(
              'exhale',
              settings.breathSoundStyle,
              true
            );
          }
          audioCoach.playBreathBeat(
            phaseNow,
            beatIdx,
            settings.breathSoundStyle,
            true
          );
        }

        // Expressive eyes-free plank companion cues spaced cleanly by measured clip durations
        if (remaining <= 3) {
          audioCoach.playCountdownTick(sfxOn);
        }

        if (remaining === 5) {
          void voicePackPlayer.playCue('plank_final_5', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (remaining === 11 && target >= 22) {
          void voicePackPlayer.playCue('plank_last_10', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (remaining === 16 && target >= 32) {
          void voicePackPlayer.playCue('plank_last_15', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (next === halfSec && target >= 25 && remaining > 19) {
          void voicePackPlayer.playCue('plank_half', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (
          next === 14 &&
          target >= 40 &&
          Math.abs(next - halfSec) >= 7
        ) {
          void voicePackPlayer.playCue('plank_breath', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: false,
          });
        } else if (
          next > 20 &&
          next % 25 === 0 &&
          remaining > 21 &&
          Math.abs(next - halfSec) >= 8
        ) {
          const cue: VoiceCueId =
            plankCueToggleRef.current % 2 === 0
              ? 'plank_posture'
              : 'plank_breath';
          plankCueToggleRef.current += 1;
          void voicePackPlayer.playCue(cue, {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: false,
          });
        }

        return next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    phase,
    isPaused,
    stepIdx,
    sfxOn,
    voiceOn,
    activeVoicePackId,
    breathAudioOn,
    settings.breathSoundStyle,
    videoMode,
  ]);

  // Trigger initial breath swell when Plank step begins
  useEffect(() => {
    if (
      phase === 'active' &&
      !isPaused &&
      currentStep.kind === 'plank' &&
      plankElapsed === 0 &&
      breathAudioOn
    ) {
      audioCoach.playBreathPhase('inhale', settings.breathSoundStyle, true);
    }
  }, [
    phase,
    isPaused,
    currentStep.kind,
    plankElapsed,
    breathAudioOn,
    settings.breathSoundStyle,
  ]);

  // 4. Rest Countdown Timer: rest_almost (8s left) -> upcoming posture cue / 3-2-1-Go -> zero-overlap start
  useEffect(() => {
    if (phase !== 'rest' || isPaused) return;
    const upcoming = steps[stepIdx + 1];
    const upcomingCue = upcoming ? getStepStartCue(upcoming) : null;
    // crunch_start (4.0s) & crunch_next_set (3.5s) fire at 4s left; pushup_next_set (3.0s) & plank 3-2-1 (2.9s) fire at 3s left
    const preStartTriggerPrev =
      upcomingCue === 'crunch_start' || upcomingCue === 'crunch_next_set'
        ? 5
        : 4;

    const timer = window.setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 1) {
          advanceToNextStep(true);
          return 0;
        }
        if (prev === 9) {
          void voicePackPlayer.playCue('rest_almost', {
            enabled: voiceOn,
            packId: activeVoicePackId,
            interrupt: true,
          });
        } else if (prev === preStartTriggerPrev && upcoming) {
          if (upcoming.kind === 'plank') {
            void voicePackPlayer.playCue('countdown_321_go', {
              enabled: voiceOn,
              packId: activeVoicePackId,
              interrupt: true,
            });
          } else if (upcomingCue) {
            void voicePackPlayer.playCue(upcomingCue, {
              enabled: voiceOn,
              packId: activeVoicePackId,
              interrupt: true,
            });
          }
        }
        if (prev <= 4) {
          audioCoach.playCountdownTick(sfxOn);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isPaused, stepIdx, sfxOn, voiceOn, activeVoicePackId, steps]);

  const advanceToNextStep = (preStartCueAlreadyPlayed = false) => {
    clearPendingFinishTimer();
    const nextIdx = stepIdx + 1;
    if (nextIdx >= steps.length) {
      setPhase('summary');
      audioCoach.playCompleteChime(sfxOn);
      void voicePackPlayer.playCue('session_complete', {
        enabled: voiceOn,
        packId: activeVoicePackId,
        interrupt: true,
      });
      return;
    }
    const upcoming = steps[nextIdx];
    setStepIdx(nextIdx);
    setCurrentRep(0);
    setRepHalfPhase('down');
    setPlankElapsed(0);
    setPhase('active');
    audioCoach.playStartGo(sfxOn);

    const startCue = getStepStartCue(upcoming);

    if (upcoming.kind === 'plank') {
      // Plank start coaching plays right as the hold timer starts
      setWaitingLeadIn(false);
      void voicePackPlayer.playCue(startCue, {
        enabled: voiceOn,
        packId: activeVoicePackId,
        interrupt: true,
      });
    } else if (!preStartCueAlreadyPlayed && voiceOn) {
      // User manually tapped "跳过休息开始": let the short posture start cue finish before Rep 1 ticks
      setWaitingLeadIn(true);
      void voicePackPlayer
        .playCue(startCue, {
          enabled: true,
          packId: activeVoicePackId,
          interrupt: true,
        })
        .finally(() => {
          setWaitingLeadIn(false);
        });
    } else {
      // Natural rest transition: startCue already finished at 0s, start Rep 1 immediately!
      setWaitingLeadIn(false);
    }
  };

  const adjustLastCompletedRep = (delta: number) => {
    if (lastCompletedType === 'pushup') {
      setPushupRecords((prev) => {
        if (prev.length === 0) return prev;
        const copy = [...prev];
        copy[copy.length - 1] = Math.max(1, copy[copy.length - 1] + delta);
        return copy;
      });
    } else if (lastCompletedType === 'wall-crunch') {
      setCrunchRecords((prev) => {
        if (prev.length === 0) return prev;
        const copy = [...prev];
        copy[copy.length - 1] = Math.max(1, copy[copy.length - 1] + delta);
        return copy;
      });
    }
  };

  const lastCompletedValue =
    lastCompletedType === 'pushup'
      ? pushupRecords[pushupRecords.length - 1] ?? 0
      : lastCompletedType === 'wall-crunch'
      ? crunchRecords[crunchRecords.length - 1] ?? 0
      : 0;

  const handleManualRepAdd = () => {
    if (stepFinishRef.current) return;
    const next = Math.min(currentStep.targetCount, currentRep + 1);
    manualOffsetRef.current += 1;
    setCurrentRep(next);
    audioCoach.playRepBeat('up', next % 5 === 0, sfxOn);
    void voicePackPlayer.playRep(next, {
      enabled: voiceOn,
      packId: activeVoicePackId,
      interrupt: false,
    });
    maybeFinishReps(next);
  };

  const progressRatio =
    currentStep.kind === 'reps'
      ? Math.min(1, currentRep / Math.max(1, currentStep.targetCount))
      : Math.min(1, plankElapsed / Math.max(1, currentStep.targetCount));

  const totalPushupReps = pushupRecords.reduce((a, b) => a + b, 0);
  const totalCrunchReps = crunchRecords.reduce((a, b) => a + b, 0);

  return (
    <div
      className={
        immersiveVideo
          ? 'fixed inset-0 z-50 bg-black text-[#F4F6F8] overflow-hidden'
          : 'fixed inset-0 z-50 bg-[#07090C] text-[#F4F6F8] flex flex-col pt-safe-header pb-safe'
      }
      role="dialog"
      aria-modal="true"
      aria-label="晚间居家三件套音效跟练"
    >
      {/* Top Minimal Control Bar */}
      <header
        className={
          immersiveVideo
            ? 'absolute top-0 inset-x-0 z-30 pt-safe-header px-3 pb-3 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center justify-between gap-2'
            : 'relative z-10 px-4 h-14 flex items-center justify-between gap-2 border-b border-white/8 shrink-0'
        }
      >
        <button
          type="button"
          onClick={() => {
            if (phase === 'summary') {
              onDiscard();
            } else {
              setIsPaused(true);
              setConfirmExit(true);
            }
          }}
          className={`min-h-11 min-w-11 px-2.5 rounded-xl flex items-center justify-center ${
            immersiveVideo
              ? 'bg-black/45 border border-white/20 text-white backdrop-blur-md'
              : 'bg-white/[0.06] hover:bg-white/[0.1] text-[#D3DCE6]'
          }`}
          aria-label="退出跟练"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center min-w-0">
          <p
            className={`text-sm font-semibold text-[#F4F6F8] truncate ${
              immersiveVideo ? 'drop-shadow' : ''
            }`}
          >
            晚间居家三件套
          </p>
          <p
            className={`text-xs tabular-nums ${
              immersiveVideo
                ? 'text-[#E4EAF1] drop-shadow'
                : 'text-[#8E98A8]'
            }`}
          >
            {videoMode
              ? phase === 'prep'
                ? '视频陪练 · 机位预览'
                : isPaused
                ? '已暂停 · 视频陪练'
                : '视频陪练 · 实时识别'
              : voiceOn
              ? '免看屏语音陪练'
              : '静音跟练'}{' '}
            · 第 {Math.min(stepIdx + 1, steps.length)} / {steps.length} 步
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {!videoMode && currentStep.kind === 'reps' && phase !== 'summary' && (
            <button
              type="button"
              onClick={() =>
                setPaceMode((prev) =>
                  prev === 'normal'
                    ? 'slow'
                    : prev === 'slow'
                    ? 'fast'
                    : 'normal'
                )
              }
              className="min-h-10 px-2.5 rounded-xl text-xs font-medium whitespace-nowrap bg-white/[0.06] hover:bg-white/[0.1] text-[#D3DCE6]"
            >
              {PACE_LABEL[paceMode]}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (muted) {
                voicePackPlayer.unlock();
              }
              setMuted((m) => !m);
            }}
            className={`min-h-11 min-w-11 rounded-xl flex items-center justify-center border transition-colors ${
              muted
                ? 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                : immersiveVideo
                ? 'bg-black/45 border-white/20 text-[#C8F53B] backdrop-blur-md'
                : 'bg-white/[0.06] border-white/10 text-[#C8F53B]'
            }`}
            aria-label={muted ? '取消静音' : '静音'}
          >
            {muted ? (
              <VolumeX className="w-5 h-5" />
            ) : (
              <Volume2 className="w-5 h-5" />
            )}
          </button>
        </div>
      </header>

      {/* Overall 3-Exercise Step Progress Bar (hidden while camera fills the screen) */}
      {!immersiveVideo && (
      <div className="relative z-10 px-4 pt-3 shrink-0">
        <div className="grid grid-cols-3 gap-1.5">
          {(['pushup', 'wall-crunch', 'plank'] as const).map((exId, idx) => {
            const label =
              exId === 'pushup'
                ? '1. 俯卧撑'
                : exId === 'wall-crunch'
                ? '2. 靠墙摸腿'
                : '3. 平板支撑';
            const isCurrent =
              phase !== 'summary' && currentStep.exerciseId === exId;
            const isDone =
              phase === 'summary' ||
              (exId === 'pushup' && currentStep.exerciseId !== 'pushup') ||
              (exId === 'wall-crunch' && currentStep.exerciseId === 'plank');
            return (
              <div
                key={exId}
                className={`rounded-xl px-2.5 py-1.5 text-center border text-xs font-medium transition-colors ${
                  isCurrent
                    ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
                    : isDone
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                    : 'bg-white/[0.03] border-white/8 text-[#7C8797]'
                }`}
              >
                <span className="truncate block">
                  {isDone ? `${idx + 1}. 已完成` : label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* Main Content Body */}
      <div
        className={
          immersiveVideo
            ? 'absolute inset-0 z-0'
            : 'flex-1 overflow-y-auto px-4 py-4 flex flex-col justify-between gap-4 max-w-xl w-full mx-auto'
        }
      >
        {phase === 'summary' ? (
          <div className="my-auto space-y-5">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 rounded-full bg-[#C8F53B]/15 border border-[#C8F53B]/40 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9 text-[#C8F53B]" />
              </div>
              <h2 className="text-2xl font-bold text-[#F4F6F8]">
                今晚三件套全部完成
              </h2>
              <p className="text-sm text-[#9AA5B4]">
                确认下方实记数据与体感后，将自动同步至今日日历并优化明天的训练目标。
              </p>
            </div>

            <div className="rounded-3xl bg-[#14181F] border border-white/10 divide-y divide-white/8">
              <div className="px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#F4F6F8]">
                    标准俯卧撑
                  </p>
                  <p className="text-xs text-[#8E98A8] mt-0.5 tabular-nums">
                    {pushupRecords.length > 0
                      ? pushupRecords.map((r, i) => `第${i + 1}组 ${r}次`).join(' · ')
                      : '未记录组数'}
                  </p>
                </div>
                <span className="font-timer text-2xl font-bold text-[#C8F53B] tabular-nums shrink-0">
                  {totalPushupReps} 次
                </span>
              </div>

              <div className="px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#F4F6F8]">
                    靠墙仰卧摸腿
                  </p>
                  <p className="text-xs text-[#8E98A8] mt-0.5 tabular-nums">
                    {crunchRecords.length > 0
                      ? crunchRecords.map((r, i) => `第${i + 1}组 ${r}次`).join(' · ')
                      : '未记录组数'}
                  </p>
                </div>
                <span className="font-timer text-2xl font-bold text-[#C8F53B] tabular-nums shrink-0">
                  {totalCrunchReps} 次
                </span>
              </div>

              <div className="px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#F4F6F8]">
                    标准平板支撑
                  </p>
                  <p className="text-xs text-[#8E98A8] mt-0.5">
                    {typeof config.plankChallengeDay === 'number'
                      ? `自动打卡 30 天挑战第 ${config.plankChallengeDay} 天`
                      : '核心耐力记录'}
                  </p>
                </div>
                <span className="font-timer text-2xl font-bold text-[#C8F53B] tabular-nums shrink-0">
                  {formatDurationShort(recordedPlankSec)}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#9AA5B4] text-center">
                今晚整体体感如何？（用于微调明天推荐目标）
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'easy', label: '轻松', desc: '明天可微涨' },
                    { id: 'moderate', label: '适中', desc: '节奏正好' },
                    { id: 'hard', label: '吃力', desc: '明天先稳住' },
                  ] as const
                ).map((item) => {
                  const selected = effort === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setEffort(item.id)}
                      className={`min-h-[60px] rounded-2xl border px-3 py-2.5 text-center transition-colors ${
                        selected
                          ? 'bg-[#C8F53B]/15 border-[#C8F53B] text-[#C8F53B]'
                          : 'bg-[#14181F] border-white/10 text-[#D3DCE6]'
                      }`}
                    >
                      <span className="block text-sm font-bold">
                        {item.label}
                      </span>
                      <span className="block text-[11px] opacity-75 mt-0.5">
                        {item.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onComplete({
                  pushupSetReps: pushupRecords,
                  crunchSetReps: crunchRecords,
                  plankDurationSec: recordedPlankSec,
                  plankTargetSec: config.plankTargetSec,
                  plankChallengeDay: config.plankChallengeDay,
                  effort,
                })
              }
              className="w-full min-h-[56px] rounded-2xl bg-[#C8F53B] hover:bg-[#d5ff4d] active:scale-[0.98] text-[#0B0D10] text-base font-bold flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#C8F53B]/15"
            >
              <Check className="w-5 h-5" />
              <span>确认并自动写入今日日历</span>
            </button>
          </div>
        ) : (
          <>
            {/* Persistent Warm VideoCoachStage across prep (framing) / active / rest */}
            {keepCameraMounted && (
              <div
                className={
                  immersiveVideo
                    ? 'contents'
                    : 'fixed inset-0 z-0 pointer-events-none'
                }
              >
                <VideoCoachStage
                  mode={
                    phase === 'prep'
                      ? 'framing'
                      : phase === 'rest'
                      ? 'rest'
                      : 'active'
                  }
                  exerciseId={currentStep.exerciseId}
                  label={`${currentStep.name} · 第 ${currentStep.setIndex}/${currentStep.totalSets} 组`}
                  exerciseCue={currentStep.cue}
                  kind={currentStep.kind === 'plank' ? 'hold' : 'reps'}
                  target={currentStep.targetCount}
                  source={coachSource}
                  onChangeSource={setCoachSource}
                  file={coachFile}
                  onPickFile={setCoachFile}
                  fileStartSec={coachFileStart}
                  onFileStartSec={setCoachFileStart}
                  cameraStatus={videoCoach.cameraStatus}
                  wsStatus={videoCoach.wsStatus}
                  cameraError={videoCoach.cameraError}
                  wsError={videoCoach.wsError}
                  coachState={videoCoach.state}
                  bindVideoEl={videoCoach.bindVideoEl}
                  fps={videoCoach.fps}
                  poseMs={videoCoach.poseMs}
                  reps={currentRep}
                  holdSec={plankElapsed}
                  prepCountdown={videoPrepCountdown}
                  liveCaption={voiceOn ? liveCaption : null}
                  camera={videoCoach.camera}
                  onRestartCamera={videoCoach.restartCamera}
                  onRestartAnalysis={videoCoach.restartAnalysis}
                  onUseVoice={() => {
                    setForceVoiceMode(true);
                    setVideoPrepCountdown(null);
                    if (phase === 'prep') {
                      setPrepRemaining(settings.voiceEnabled ? 10 : settings.prepSeconds);
                    }
                  }}
                  onManualAdd={
                    currentStep.kind === 'reps' ? handleManualRepAdd : undefined
                  }
                />
              </div>
            )}

            {/* Posture reference card (Voice Mode, or Rest phase in Video Mode) */}
            {!immersiveVideo && (
              <div className="relative z-10 rounded-3xl overflow-hidden bg-[#12161D]/90 border border-white/10 aspect-[16/9] shrink-0">
                <img
                  src={
                    phase === 'rest' && nextStep
                      ? nextStep.photo
                      : currentStep.photo
                  }
                  alt={
                    phase === 'rest' && nextStep
                      ? nextStep.name
                      : currentStep.name
                  }
                  className="w-full h-full object-contain bg-[#0D1015]"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 py-3 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-[#C8F53B] font-semibold">
                      {phase === 'rest' && nextStep
                        ? `下一组准备 · ${nextStep.name}`
                        : `${currentStep.name} · 第 ${currentStep.setIndex}/${currentStep.totalSets} 组`}
                    </p>
                    <p className="text-xs text-[#E4EAF1] truncate mt-0.5">
                      {phase === 'rest' && nextStep
                        ? nextStep.cue
                        : currentStep.cue}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Live Companion Voice Caption Strip */}
            {voiceOn && !immersiveVideo && (
              <div
                className={`relative z-10 rounded-2xl border px-3.5 py-2.5 flex items-center gap-2.5 shrink-0 transition-colors ${
                  speakingCue
                    ? 'bg-[#C8F53B]/10 border-[#C8F53B]/35'
                    : 'bg-[#12161D]/90 border-white/8'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    speakingCue
                      ? 'bg-[#C8F53B]/20 text-[#C8F53B]'
                      : 'bg-white/[0.06] text-[#8E98A8]'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs text-[#E4EAF1] leading-snug line-clamp-2 min-w-0">
                  {speakingCue && VOICE_SCRIPT_MAP[speakingCue]
                    ? `“${VOICE_SCRIPT_MAP[speakingCue].text}”`
                    : '陪练语音已就绪 · 手机放垫旁即可，全程听口令无需看屏'}
                </p>
              </div>
            )}

            {/* Giant Readable Center Telemetry Display (video mode shows it inside the stage) */}
            {!immersiveVideo && (
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center py-2">
              {phase === 'prep' && (
                <div className="space-y-3">
                  <p className="text-sm font-medium text-[#C8F53B]">
                    {videoMode
                      ? '手机竖放在垫子头端、镜头沿身体方向 · 倒计时后自动开启视频识别'
                      : '把手机放瑜伽垫旁 · 全程听陪练口令即可'}
                  </p>
                  <div className="font-timer text-[96px] leading-none font-bold text-[#C8F53B] tabular-nums">
                    {prepRemaining}
                  </div>
                  <p className="text-sm text-[#9AA5B4]">
                    第一项：{currentStep.name}（目标 {currentStep.targetCount} 次）
                  </p>
                </div>
              )}

              {phase === 'rest' && (
                <div className="w-full space-y-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-sky-400">
                      组间休息 · 调整呼吸
                    </p>
                    <div className="font-timer text-[84px] leading-none font-bold text-[#F4F6F8] tabular-nums">
                      {restRemaining}s
                    </div>
                  </div>

                  {/* Quick actual-reps correction for the set just completed */}
                  {lastCompletedType && (
                    <div className="rounded-2xl bg-[#14181F] border border-white/10 px-4 py-3 flex items-center justify-between gap-3">
                      <div className="text-left">
                        <p className="text-xs text-[#8E98A8]">
                          刚完成本组实记（可随时微调）
                        </p>
                        <p className="text-sm font-semibold text-[#F4F6F8] tabular-nums mt-0.5">
                          {lastCompletedType === 'pushup'
                            ? '标准俯卧撑'
                            : '靠墙仰卧摸腿'}{' '}
                          · {lastCompletedValue} 次
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => adjustLastCompletedRep(-1)}
                          className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#F4F6F8]"
                          aria-label="减少1次"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustLastCompletedRep(1)}
                          className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#F4F6F8]"
                          aria-label="增加1次"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {phase === 'active' && currentStep.kind === 'reps' && (
                <div className="w-full space-y-4">
                  <div className="flex items-baseline justify-center gap-2">
                    <span className="font-timer text-[96px] leading-none font-bold text-[#C8F53B] tabular-nums">
                      {String(currentRep).padStart(2, '0')}
                    </span>
                    <span className="font-timer text-3xl text-[#7C8797] tabular-nums">
                      / {currentStep.targetCount}
                    </span>
                  </div>

                  {/* Rhythmic Phase Visual Cue */}
                  <div className="flex items-center justify-center gap-3">
                    {waitingLeadIn ? (
                      <span className="px-4 py-2 rounded-2xl text-sm font-bold bg-[#C8F53B]/15 text-[#C8F53B] border border-[#C8F53B]/40">
                        听口令就位 · 马上开始计数
                      </span>
                    ) : (
                      <>
                        <span
                          className={`px-4 py-2 rounded-2xl text-sm font-bold transition-all duration-200 ${
                            repHalfPhase === 'down'
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40 scale-105'
                              : 'bg-white/[0.04] text-[#7C8797] border border-white/6'
                          }`}
                        >
                          {currentStep.downLabel}
                        </span>
                        <span
                          className={`px-4 py-2 rounded-2xl text-sm font-bold transition-all duration-200 ${
                            repHalfPhase === 'up'
                              ? 'bg-[#C8F53B]/20 text-[#C8F53B] border border-[#C8F53B]/50 scale-105'
                              : 'bg-white/[0.04] text-[#7C8797] border border-white/6'
                          }`}
                        >
                          {currentStep.upLabel}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Progress Track */}
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden max-w-xs mx-auto">
                    <div
                      className="h-full bg-[#C8F53B] transition-all duration-300"
                      style={{ width: `${Math.round(progressRatio * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {phase === 'active' && currentStep.kind === 'plank' && (
                <div className="w-full space-y-4">
                  <div className="font-timer text-[92px] leading-none font-bold text-[#C8F53B] tabular-nums">
                    {formatClock(
                      Math.max(0, Math.ceil(currentStep.targetCount - plankElapsed))
                    )}
                  </div>

                  {/* Synchronized 4s Inhale / 4s Exhale Indicator */}
                  <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-[#14181F] border border-white/10">
                    <Wind
                      className={`w-4 h-4 ${
                        isInhale ? 'text-sky-400' : 'text-[#C8F53B]'
                      }`}
                    />
                    <span className="text-sm font-semibold text-[#F4F6F8]">
                      {isInhale ? '缓慢鼻吸气' : '稳定口呼气'}
                    </span>
                    <span className="font-timer text-sm text-[#8E98A8] tabular-nums">
                      {breathBeatIndex + 1} / 4
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-white/10 overflow-hidden max-w-xs mx-auto">
                    <div
                      className="h-full bg-[#C8F53B] transition-all duration-500"
                      style={{ width: `${Math.round(progressRatio * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Bottom Thumb Controls (floating over the camera in immersive mode) */}
            <div
              className={
                immersiveVideo
                  ? 'absolute bottom-0 inset-x-0 z-30 px-3 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-8 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex justify-center'
                  : 'relative z-10 grid grid-cols-2 gap-3 shrink-0'
              }
            >
              <div className={immersiveVideo ? 'grid grid-cols-2 gap-2.5 w-full max-w-xl' : 'contents'}>
              {phase === 'rest' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setRestRemaining((r) => r + 15)}
                    className="min-h-[54px] rounded-2xl bg-[#14181F] border border-white/10 text-sm font-semibold text-[#D3DCE6] flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>多休 15 秒</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceToNextStep(false)}
                    className="min-h-[54px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <FastForward className="w-4 h-4 shrink-0" />
                    <span>跳过休息开始</span>
                  </button>
                </>
              ) : phase === 'prep' && videoMode ? (
                <>
                  {videoPrepCountdown !== null ? (
                    <button
                      type="button"
                      onClick={() => {
                        setVideoPrepCountdown(null);
                        voicePackPlayer.stop();
                      }}
                      className="min-h-[54px] rounded-2xl bg-[#14181F]/90 border border-white/15 text-sm font-semibold text-[#F4F6F8] flex items-center justify-center gap-2 backdrop-blur-md whitespace-nowrap"
                    >
                      <X className="w-4 h-4 shrink-0" />
                      <span>取消倒计时</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        voicePackPlayer.unlock();
                        videoCoach.resetSession();
                        setVideoPrepCountdown(null);
                        setPrepRemaining(0);
                        setPhase('active');
                        audioCoach.playStartGo(sfxOn);
                        setWaitingLeadIn(false);
                        void voicePackPlayer.playCue(getStepStartCue(steps[0]), {
                          enabled: voiceOn,
                          packId: activeVoicePackId,
                          interrupt: true,
                        });
                      }}
                      className="min-h-[54px] rounded-2xl bg-[#14181F]/90 border border-white/15 text-sm font-semibold text-[#F4F6F8] flex items-center justify-center gap-1.5 backdrop-blur-md whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 text-[#C8F53B] shrink-0" />
                      <span>立即开始</span>
                    </button>
                  )}

                  {videoPrepCountdown !== null ? (
                    <button
                      type="button"
                      onClick={() => {
                        voicePackPlayer.unlock();
                        videoCoach.resetSession();
                        setVideoPrepCountdown(null);
                        setPrepRemaining(0);
                        setPhase('active');
                        audioCoach.playStartGo(sfxOn);
                        setWaitingLeadIn(false);
                      }}
                      className="min-h-[54px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <FastForward className="w-4 h-4 shrink-0" />
                      <span>跳过倒计时</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        voicePackPlayer.unlock();
                        setVideoPrepCountdown(5);
                        audioCoach.playCountdownTick(sfxOn);
                        void voicePackPlayer.playCue(getStepStartCue(steps[0]), {
                          enabled: voiceOn,
                          packId: activeVoicePackId,
                          interrupt: true,
                        });
                      }}
                      className="min-h-[54px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shadow-lg shadow-[#C8F53B]/20"
                    >
                      <Play className="w-4 h-4 shrink-0" />
                      <span>5 秒后开练</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setIsPaused((p) => !p)}
                    className="min-h-[54px] rounded-2xl bg-[#14181F]/90 border border-white/12 text-sm font-semibold text-[#F4F6F8] flex items-center justify-center gap-2 backdrop-blur-md whitespace-nowrap"
                  >
                    {isPaused ? (
                      <>
                        <Play className="w-4 h-4 text-[#C8F53B] shrink-0" />
                        <span>继续跟练</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-4 h-4 shrink-0" />
                        <span>暂停</span>
                      </>
                    )}
                  </button>

                  {phase === 'active' && currentStep.kind === 'reps' ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingFinishTimer();
                        setWaitingLeadIn(false);
                        finishRepStep(
                          currentRep > 0 ? currentRep : currentStep.targetCount
                        );
                      }}
                      className="min-h-[54px] rounded-2xl bg-[#C8F53B]/18 border border-[#C8F53B]/50 text-sm font-bold text-[#C8F53B] flex items-center justify-center gap-1.5 backdrop-blur-md whitespace-nowrap"
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      <span>
                        {currentRep > 0
                          ? `已完成(${currentRep}次)`
                          : '直接记满本组'}
                      </span>
                    </button>
                  ) : phase === 'active' && currentStep.kind === 'plank' ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingFinishTimer();
                        finishPlankStep(Math.max(1, plankElapsed));
                      }}
                      className="min-h-[54px] rounded-2xl bg-[#C8F53B]/18 border border-[#C8F53B]/50 text-sm font-bold text-[#C8F53B] flex items-center justify-center gap-1.5 backdrop-blur-md whitespace-nowrap"
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      <span>结束平板并结算</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPrepRemaining(0);
                        setPhase('active');
                        audioCoach.playStartGo(sfxOn);
                        if (voiceOn) {
                          setWaitingLeadIn(true);
                          void voicePackPlayer
                            .playCue(getStepStartCue(steps[0]), {
                              enabled: true,
                              packId: activeVoicePackId,
                              interrupt: true,
                            })
                            .finally(() => {
                              setWaitingLeadIn(false);
                            });
                        } else {
                          setWaitingLeadIn(false);
                        }
                      }}
                      className="min-h-[54px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 shrink-0" />
                      <span>立即开始</span>
                    </button>
                  )}
                </>
              )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Confirm Exit Modal */}
      {confirmExit && (
        <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="w-full max-w-sm rounded-3xl bg-[#14181F] border border-white/12 p-5 space-y-4">
            <h3 className="text-base font-bold text-[#F4F6F8]">
              退出晚间三件套跟练？
            </h3>
            <p className="text-xs text-[#9AA5B4] leading-relaxed">
              {pushupRecords.length > 0 ||
              crunchRecords.length > 0 ||
              plankElapsed >= 5
                ? '你可以直接保存目前已完成的部分到今日日历，或放弃本次训练。'
                : '尚未完成任何一组，退出不会写入今日日历。'}
            </p>
            <div className="space-y-2">
              {(pushupRecords.length > 0 ||
                crunchRecords.length > 0 ||
                plankElapsed >= 5) && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmExit(false);
                    setRecordedPlankSec((prev) =>
                      prev > 0 ? prev : plankElapsed
                    );
                    setPhase('summary');
                  }}
                  className="w-full min-h-[46px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-sm font-bold"
                >
                  保存已完成部分到日历
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmExit(false);
                    setIsPaused(false);
                  }}
                  className="min-h-[44px] rounded-2xl bg-white/[0.06] text-sm font-semibold text-[#F4F6F8]"
                >
                  继续练
                </button>
                <button
                  type="button"
                  onClick={onDiscard}
                  className="min-h-[44px] rounded-2xl bg-rose-500/15 border border-rose-500/35 text-sm font-semibold text-rose-300"
                >
                  放弃退出
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
