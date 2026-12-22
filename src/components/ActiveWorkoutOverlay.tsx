import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipForward,
  Square,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type {
  BreathSoundStyle,
  GuidanceSettings,
  PerceivedEffort,
  WorkoutSessionConfig,
} from '../types';
import {
  LIVE_POSTURE_CUES,
  formatClock,
  formatDurationShort,
} from '../data/plankData';
import { audioCoach } from '../utils/audioCoach';

interface ActiveWorkoutOverlayProps {
  session: WorkoutSessionConfig;
  settings: GuidanceSettings;
  previousBestSec: number;
  onUpdateBreathStyle: (style: BreathSoundStyle) => void;
  onComplete: (result: {
    totalDurationSec: number;
    completedSets: number;
    effort: PerceivedEffort;
  }) => void;
  onDiscard: () => void;
}

type Phase = 'prep' | 'work' | 'rest' | 'summary';

const BREATH_HALF_CYCLE_SEC = 4; // 4s inhale, 4s exhale
const BREATH_STYLES: Array<{ key: BreathSoundStyle; label: string }> = [
  { key: 'wave', label: '海浪呼吸' },
  { key: 'zen', label: '颂钵冥想' },
  { key: 'rhythm', label: '律动节拍' },
];

export function ActiveWorkoutOverlay({
  session,
  settings,
  previousBestSec,
  onUpdateBreathStyle,
  onComplete,
  onDiscard,
}: ActiveWorkoutOverlayProps) {
  const [phase, setPhase] = useState<Phase>('prep');
  const [stageIndex, setStageIndex] = useState(0);
  const [phaseElapsedMs, setPhaseElapsedMs] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [minimalMode, setMinimalMode] = useState(settings.defaultMinimalMode);
  const [muted, setMuted] = useState(false);
  const [effort, setEffort] = useState<PerceivedEffort>('moderate');
  const [confirmExit, setConfirmExit] = useState(false);

  // Accumulated actual plank work seconds across all stages
  const [accumulatedWorkSec, setAccumulatedWorkSec] = useState(0);
  const [completedSetsCount, setCompletedSetsCount] = useState(0);
  const [activeCueText, setActiveCueText] = useState(
    session.stages[0]?.focusCue || LIVE_POSTURE_CUES[0]
  );

  // Refs for drift-free animation frame loop & deduplicated audio cues
  const lastFrameRef = useRef<number | null>(null);
  const phaseElapsedRef = useRef(0);
  const lastTriggeredSecondRef = useRef<number>(-1);
  const cueIndexRef = useRef(0);
  const halfwaySpokenRef = useRef(false);
  const lastBreathPhaseRef = useRef<'inhale' | 'exhale' | null>(null);
  const lastBreathBeatRef = useRef<number>(-1);

  const currentStage = session.stages[stageIndex] ?? session.stages[0];
  const isFreeStopwatch = currentStage.durationSec === 0;
  const totalStages = session.stages.length;

  const voiceActive = settings.voiceEnabled && !muted;
  const soundActive = settings.soundEffectsEnabled && !muted;
  const breathActive = settings.breathGuideEnabled;
  const breathAudioActive = breathActive && soundActive;
  const breathStyle = settings.breathSoundStyle ?? 'wave';

  const cycleBreathStyle = () => {
    audioCoach.unlock();
    const idx = BREATH_STYLES.findIndex((s) => s.key === breathStyle);
    const nextStyle = BREATH_STYLES[(idx + 1) % BREATH_STYLES.length].key;
    onUpdateBreathStyle(nextStyle);
    if (phase === 'work' && !isPaused && breathAudioActive) {
      const cyclePos = (phaseElapsedRef.current / 1000) % (BREATH_HALF_CYCLE_SEC * 2);
      const currentBreathPhase: 'inhale' | 'exhale' =
        cyclePos < BREATH_HALF_CYCLE_SEC ? 'inhale' : 'exhale';
      audioCoach.playBreathPhase(currentBreathPhase, nextStyle, true, 3.6);
    }
  };

  // Keep screen awake during active session
  useEffect(() => {
    void audioCoach.requestWakeLock();
    return () => {
      audioCoach.cancelSpeech();
      audioCoach.stopBreathAudio();
      void audioCoach.releaseWakeLock();
    };
  }, []);

  // Announce initial prep
  useEffect(() => {
    audioCoach.unlock();
    if (voiceActive) {
      audioCoach.speak(`准备就位，${settings.prepSeconds}秒后开始${currentStage.name}`, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Helper to reset phase timer cleanly
  const transitionToPhase = (nextPhase: Phase, nextStageIdx?: number) => {
    phaseElapsedRef.current = 0;
    setPhaseElapsedMs(0);
    lastTriggeredSecondRef.current = -1;
    halfwaySpokenRef.current = false;
    lastBreathPhaseRef.current = null;
    lastBreathBeatRef.current = -1;
    if (nextPhase !== 'work') {
      audioCoach.stopBreathAudio();
    }
    if (typeof nextStageIdx === 'number') {
      setStageIndex(nextStageIdx);
      const st = session.stages[nextStageIdx];
      if (st) setActiveCueText(st.focusCue);
    }
    setPhase(nextPhase);
  };

  // Main high-precision timer loop
  useEffect(() => {
    if (isPaused || phase === 'summary') {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const delta = Math.min(now - lastFrameRef.current, 250);
      lastFrameRef.current = now;

      phaseElapsedRef.current += delta;
      const elapsedMs = phaseElapsedRef.current;
      setPhaseElapsedMs(elapsedMs);

      const elapsedSec = Math.floor(elapsedMs / 1000);

      if (phase === 'prep') {
        const remaining = settings.prepSeconds - elapsedSec;
        if (elapsedSec !== lastTriggeredSecondRef.current) {
          lastTriggeredSecondRef.current = elapsedSec;
          if (remaining > 0 && remaining <= 3) {
            audioCoach.playCountdownTick(soundActive);
            if (voiceActive) {
              audioCoach.speak(String(remaining), true);
            }
          }
        }
        if (elapsedMs >= settings.prepSeconds * 1000) {
          audioCoach.playStartGo(soundActive);
          if (voiceActive) {
            audioCoach.speak(`开始！${currentStage.focusCue}`, true);
          }
          setActiveCueText(currentStage.focusCue);
          transitionToPhase('work');
          return;
        }
      } else if (phase === 'work') {
        // Breathing rhythm soundscape & 4-beat cadence (4s inhale / 4s exhale)
        if (breathActive) {
          const remainingWorkSec = isFreeStopwatch
            ? 999
            : currentStage.durationSec - elapsedSec;
          const inFinalCountdown = !isFreeStopwatch && remainingWorkSec <= 3;

          const cyclePos = (elapsedMs / 1000) % (BREATH_HALF_CYCLE_SEC * 2);
          const breathPhase: 'inhale' | 'exhale' =
            cyclePos < BREATH_HALF_CYCLE_SEC ? 'inhale' : 'exhale';
          const beatInPhase = Math.floor(cyclePos % BREATH_HALF_CYCLE_SEC); // 0, 1, 2, 3

          if (lastBreathPhaseRef.current !== breathPhase) {
            lastBreathPhaseRef.current = breathPhase;
            lastBreathBeatRef.current = beatInPhase;
            if (!inFinalCountdown) {
              audioCoach.playBreathPhase(
                breathPhase,
                breathStyle,
                breathAudioActive,
                3.85
              );
              audioCoach.playBreathBeat(
                breathPhase,
                beatInPhase,
                breathStyle,
                breathAudioActive
              );
            }
          } else if (lastBreathBeatRef.current !== beatInPhase) {
            lastBreathBeatRef.current = beatInPhase;
            if (!inFinalCountdown) {
              audioCoach.playBreathBeat(
                breathPhase,
                beatInPhase,
                breathStyle,
                breathAudioActive
              );
            }
          }
        }

        if (elapsedSec !== lastTriggeredSecondRef.current) {
          lastTriggeredSecondRef.current = elapsedSec;

          if (!isFreeStopwatch) {
            const target = currentStage.durationSec;
            const remaining = target - elapsedSec;

            // Final 3-2-1 countdown ticks
            if (remaining > 0 && remaining <= 3) {
              audioCoach.playCountdownTick(soundActive);
              if (voiceActive) {
                audioCoach.speak(String(remaining), true);
              }
            } else if (remaining === 10 && target >= 25) {
              const cue = '最后 10 秒，收紧核心稳住呼吸！';
              setActiveCueText(cue);
              if (voiceActive) audioCoach.speak(cue, true);
            } else if (
              !halfwaySpokenRef.current &&
              target >= 30 &&
              elapsedSec === Math.floor(target / 2)
            ) {
              halfwaySpokenRef.current = true;
              const cue = '已过半程，保持臀部与肩部在一条直线上';
              setActiveCueText(cue);
              if (voiceActive) audioCoach.speak(cue, true);
            } else if (elapsedSec > 0 && elapsedSec % 20 === 0 && remaining > 12) {
              const nextCue = LIVE_POSTURE_CUES[cueIndexRef.current % LIVE_POSTURE_CUES.length];
              cueIndexRef.current += 1;
              setActiveCueText(nextCue);
              if (voiceActive) audioCoach.speak(nextCue, false);
            }

            // Stage complete
            if (elapsedMs >= target * 1000) {
              const nextAccumulated = accumulatedWorkSec + target;
              const nextSets = completedSetsCount + 1;
              setAccumulatedWorkSec(nextAccumulated);
              setCompletedSetsCount(nextSets);

              const hasNextStage = stageIndex + 1 < totalStages;
              if (hasNextStage && currentStage.restAfterSec > 0) {
                audioCoach.playRestChime(soundActive);
                const nextSt = session.stages[stageIndex + 1];
                if (voiceActive) {
                  audioCoach.speak(
                    `本组完成，放松休息${currentStage.restAfterSec}秒。下一组是${nextSt.name}`,
                    true
                  );
                }
                transitionToPhase('rest');
              } else if (hasNextStage) {
                audioCoach.playStartGo(soundActive);
                const nextSt = session.stages[stageIndex + 1];
                if (voiceActive) {
                  audioCoach.speak(`切换下一组：${nextSt.name}`, true);
                }
                transitionToPhase('work', stageIndex + 1);
              } else {
                audioCoach.playCompleteChime(soundActive);
                if (voiceActive) {
                  audioCoach.speak('恭喜完成本次平板支撑训练！', true);
                }
                transitionToPhase('summary');
              }
              return;
            }
          } else {
            // Free stopwatch milestones every 15s / 30s
            if (elapsedSec > 0 && elapsedSec % 30 === 0) {
              const label = formatDurationShort(elapsedSec);
              const nextCue = LIVE_POSTURE_CUES[cueIndexRef.current % LIVE_POSTURE_CUES.length];
              cueIndexRef.current += 1;
              setActiveCueText(`已坚持 ${label} · ${nextCue}`);
              if (voiceActive) {
                audioCoach.speak(`已坚持${label}。${nextCue}`, true);
              }
            } else if (elapsedSec > 0 && elapsedSec % 15 === 0) {
              const nextCue = LIVE_POSTURE_CUES[cueIndexRef.current % LIVE_POSTURE_CUES.length];
              cueIndexRef.current += 1;
              setActiveCueText(nextCue);
              if (voiceActive) {
                audioCoach.speak(nextCue, false);
              }
            }
          }
        }
      } else if (phase === 'rest') {
        const restTarget = currentStage.restAfterSec;
        const remaining = restTarget - elapsedSec;

        if (elapsedSec !== lastTriggeredSecondRef.current) {
          lastTriggeredSecondRef.current = elapsedSec;
          if (remaining > 0 && remaining <= 3) {
            audioCoach.playCountdownTick(soundActive);
            if (voiceActive) {
              audioCoach.speak(String(remaining), true);
            }
          }
        }

        if (elapsedMs >= restTarget * 1000) {
          const nextIdx = stageIndex + 1;
          const nextSt = session.stages[nextIdx];
          audioCoach.playStartGo(soundActive);
          if (voiceActive && nextSt) {
            audioCoach.speak(`开始${nextSt.name}！${nextSt.focusCue}`, true);
          }
          transitionToPhase('work', nextIdx);
          return;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isPaused,
    phase,
    stageIndex,
    currentStage,
    isFreeStopwatch,
    totalStages,
    settings.prepSeconds,
    voiceActive,
    soundActive,
    breathActive,
    breathAudioActive,
    breathStyle,
    accumulatedWorkSec,
    completedSetsCount,
    session.stages,
  ]);

  const handleTogglePause = () => {
    audioCoach.unlock();
    if (!isPaused) {
      audioCoach.cancelSpeech();
      audioCoach.stopBreathAudio();
      setIsPaused(true);
    } else {
      lastBreathPhaseRef.current = null;
      lastBreathBeatRef.current = -1;
      setIsPaused(false);
    }
  };

  const handleFinishEarly = () => {
    audioCoach.cancelSpeech();
    audioCoach.stopBreathAudio();
    const currentStageElapsedSec =
      phase === 'work' ? Math.floor(phaseElapsedRef.current / 1000) : 0;
    const totalHeld = accumulatedWorkSec + currentStageElapsedSec;
    const setsDone =
      completedSetsCount + (phase === 'work' && currentStageElapsedSec >= 5 ? 1 : 0);

    if (totalHeld < 5) {
      onDiscard();
      return;
    }

    setAccumulatedWorkSec(totalHeld);
    setCompletedSetsCount(Math.max(1, setsDone));
    audioCoach.playCompleteChime(soundActive);
    setPhase('summary');
  };

  const handleSkipRest = () => {
    const nextIdx = stageIndex + 1;
    const nextSt = session.stages[nextIdx];
    audioCoach.playStartGo(soundActive);
    if (voiceActive && nextSt) {
      audioCoach.speak(`开始${nextSt.name}`, true);
    }
    transitionToPhase('work', nextIdx);
  };

  // Derived display numbers & progress ring geometry
  let displayPrimaryText = '00:00';
  let progressRatio = 0;

  if (phase === 'prep') {
    const rem = Math.max(1, Math.ceil((settings.prepSeconds * 1000 - phaseElapsedMs) / 1000));
    displayPrimaryText = String(rem);
    progressRatio = Math.min(1, phaseElapsedMs / (settings.prepSeconds * 1000));
  } else if (phase === 'work') {
    if (isFreeStopwatch) {
      displayPrimaryText = formatClock(phaseElapsedMs / 1000);
      // Subtle 60-second lap sweep for stopwatch ring
      progressRatio = ((phaseElapsedMs / 1000) % 60) / 60;
    } else {
      const remSec = Math.max(
        0,
        Math.ceil((currentStage.durationSec * 1000 - phaseElapsedMs) / 1000)
      );
      displayPrimaryText = formatClock(remSec);
      progressRatio = Math.min(1, phaseElapsedMs / (currentStage.durationSec * 1000));
    }
  } else if (phase === 'rest') {
    const remSec = Math.max(
      0,
      Math.ceil((currentStage.restAfterSec * 1000 - phaseElapsedMs) / 1000)
    );
    displayPrimaryText = formatClock(remSec);
    progressRatio = Math.min(1, phaseElapsedMs / (currentStage.restAfterSec * 1000));
  }

  // Smooth breathing phase calculation (0..1 expansion) + active 1..4 beat index
  const breathCycleSec = (phaseElapsedMs / 1000) % (BREATH_HALF_CYCLE_SEC * 2);
  const isInhaling = breathCycleSec < BREATH_HALF_CYCLE_SEC;
  const currentBeatNum = Math.min(
    4,
    Math.floor(breathCycleSec % BREATH_HALF_CYCLE_SEC) + 1
  );
  const breathFraction = isInhaling
    ? breathCycleSec / BREATH_HALF_CYCLE_SEC
    : 1 - (breathCycleSec - BREATH_HALF_CYCLE_SEC) / BREATH_HALF_CYCLE_SEC;
  // Smooth ease-in-out sine curve
  const smoothBreath = 0.5 - 0.5 * Math.cos(breathFraction * Math.PI);
  const breathScale = 0.88 + smoothBreath * 0.16;
  const activeStyleLabel =
    BREATH_STYLES.find((s) => s.key === breathStyle)?.label ?? '海浪呼吸';

  const ringRadius = 128;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringStrokeDashoffset = ringCircumference * (1 - progressRatio);

  const ringColor =
    phase === 'rest'
      ? '#38BDF8'
      : phase === 'prep'
      ? '#F4F6F8'
      : '#C8F53B';

  const isNewPersonalBest =
    phase === 'summary' && accumulatedWorkSec > 0 && accumulatedWorkSec > previousBestSec;

  // Summary screen
  if (phase === 'summary') {
    return (
      <div className="fixed inset-0 z-50 bg-[#0B0D10] flex flex-col items-center justify-center p-5 overflow-y-auto">
        <div className="w-full max-w-md bg-[#14181F] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <p className="text-xs font-medium text-[#8E98A8]">训练完成</p>
              <h2 className="text-2xl font-bold text-[#F4F6F8] mt-1">{session.title}</h2>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[#C8F53B]/15 text-[#C8F53B] flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
          </div>

          {isNewPersonalBest && (
            <div className="mb-6 rounded-2xl bg-[#C8F53B]/12 border border-[#C8F53B]/30 px-4 py-3 flex items-center gap-3">
              <Trophy className="w-5 h-5 text-[#C8F53B] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#C8F53B]">刷新个人最长纪录</p>
                <p className="text-xs text-[#D3DCE6] mt-0.5">
                  较此前最佳提升 {formatDurationShort(accumulatedWorkSec - previousBestSec)}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mb-6">
            <div className="rounded-2xl bg-[#0F1319] border border-white/6 p-4">
              <p className="text-xs text-[#8E98A8]">本次有效支撑</p>
              <p className="font-timer text-4xl font-bold text-[#C8F53B] mt-1 tracking-tight">
                {formatClock(accumulatedWorkSec)}
              </p>
              <p className="text-xs text-[#8E98A8] mt-1 tabular-nums">
                {formatDurationShort(accumulatedWorkSec)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#0F1319] border border-white/6 p-4">
              <p className="text-xs text-[#8E98A8]">完成组数</p>
              <p className="font-timer text-4xl font-bold text-[#F4F6F8] mt-1 tracking-tight">
                {completedSetsCount}
                <span className="text-lg font-sans font-normal text-[#8E98A8] ml-1">
                  / {totalStages} 组
                </span>
              </p>
              <p className="text-xs text-[#8E98A8] mt-1">
                {session.isBaselineTest
                  ? '将以此成绩定制 30 天专属曲线'
                  : session.challengeDay
                  ? `第 ${session.challengeDay} 天打卡已达成`
                  : '核心肌群有效激活'}
              </p>
            </div>
          </div>

          <div className="mb-7">
            <p className="text-sm font-medium text-[#F4F6F8] mb-3">
              {session.challengeDay
                ? '本次体感难度如何？（将自动微调后续天数强度）'
                : '本次体感难度如何？'}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: 'easy', label: '轻松完成' },
                  { value: 'moderate', label: '发力适中' },
                  { value: 'hard', label: '很有挑战' },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setEffort(option.value)}
                  className={`min-h-[44px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    effort === option.value
                      ? 'bg-[#C8F53B] text-[#0B0D10] font-semibold'
                      : 'bg-[#1C222B] text-[#D3DCE6] hover:bg-[#252D39]'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onComplete({
                totalDurationSec: accumulatedWorkSec,
                completedSets: completedSetsCount,
                effort,
              })
            }
            className="w-full min-h-[52px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] font-bold text-base flex items-center justify-center gap-2 hover:bg-[#d6fc59] active:scale-[0.98] transition-transform"
          >
            <Check className="w-5 h-5" />
            {session.isBaselineTest
              ? '保存成绩并生成我的 30 天计划'
              : '保存本次训练记录'}
          </button>
        </div>
      </div>
    );
  }

  const nextStage = session.stages[stageIndex + 1];

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0D10] flex flex-col justify-between select-none overflow-hidden">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 sm:px-6 pt-safe py-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (phase === 'prep') {
              onDiscard();
            } else {
              setIsPaused(true);
              audioCoach.cancelSpeech();
              audioCoach.stopBreathAudio();
              setConfirmExit(true);
            }
          }}
          aria-label="退出训练"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#14181F] border border-white/8 text-[#D3DCE6] hover:text-white flex items-center justify-center transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {!minimalMode ? (
          <div className="text-center px-2 min-w-0">
            <p className="text-sm font-semibold text-[#F4F6F8] truncate">{session.title}</p>
            <p className="text-xs text-[#8E98A8] tabular-nums mt-0.5">
              {totalStages > 1
                ? `第 ${stageIndex + 1} / ${totalStages} 组 · ${currentStage.name}`
                : isFreeStopwatch
                ? '自由正计时'
                : `目标 ${formatDurationShort(currentStage.durationSec)}`}
            </p>
          </div>
        ) : (
          <span className="text-xs font-medium text-[#8E98A8]">极简专注视图</span>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!muted) {
                audioCoach.cancelSpeech();
                audioCoach.stopBreathAudio();
              }
              setMuted((prev) => !prev);
            }}
            aria-label={muted ? '取消静音' : '静音'}
            className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-colors ${
              muted
                ? 'bg-[#1C222B] border-white/10 text-[#8E98A8]'
                : 'bg-[#14181F] border-white/8 text-[#F4F6F8]'
            }`}
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setMinimalMode((prev) => !prev)}
            aria-label={minimalMode ? '退出极简大字模式' : '切换极简大字模式'}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              minimalMode
                ? 'bg-[#C8F53B] text-[#0B0D10] border-[#C8F53B]'
                : 'bg-[#14181F] text-[#D3DCE6] border-white/8 hover:text-white'
            }`}
          >
            {minimalMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{minimalMode ? '标准' : '极简'}</span>
          </button>
        </div>
      </header>

      {/* Center Giant Timer Focal Anchor */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 relative">
        {minimalMode ? (
          /* Ultra-Minimalist Giant Numeral Mode for reading from yoga mat distance */
          <div className="flex flex-col items-center justify-center w-full text-center">
            <p
              className={`text-sm font-semibold tracking-wider mb-3 ${
                phase === 'rest'
                  ? 'text-[#38BDF8]'
                  : phase === 'prep'
                  ? 'text-[#8E98A8]'
                  : 'text-[#C8F53B]'
              }`}
            >
              {phase === 'prep'
                ? '准备就位'
                : phase === 'rest'
                ? '组间休息'
                : isPaused
                ? '已暂停'
                : currentStage.name}
            </p>
            <div
              className="font-timer font-bold leading-none tracking-tight text-[clamp(7rem,32vw,13rem)]"
              style={{ color: phase === 'rest' ? '#38BDF8' : '#F4F6F8' }}
            >
              {displayPrimaryText}
            </div>
            {phase === 'work' && breathActive && (
              <div className="mt-6 flex flex-col items-center gap-3 text-[#38BDF8]">
                <div className="flex items-center gap-2.5">
                  <Wind className="w-5 h-5" />
                  <span className="text-lg font-medium tabular-nums">
                    {isInhaling ? '慢吸气' : '稳呼气'} · {currentBeatNum}/4
                  </span>
                </div>
                <div className="flex items-center gap-2" aria-hidden="true">
                  {[1, 2, 3, 4].map((step) => (
                    <span
                      key={step}
                      className={`h-2 rounded-full transition-all duration-150 ${
                        step <= currentBeatNum
                          ? 'w-6 bg-[#38BDF8]'
                          : 'w-2.5 bg-white/15'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Standard Rich Guidance Mode with Progress Ring + Breathing Halo */
          <div className="flex flex-col items-center w-full max-w-md">
            <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
              {/* Synchronized Breathing Aura Ring */}
              {phase === 'work' && breathActive && !isPaused && (
                <div
                  aria-hidden="true"
                  className="absolute inset-4 rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/[0.06] pointer-events-none transition-transform duration-100"
                  style={{ transform: `scale(${breathScale})` }}
                />
              )}

              {/* Circular SVG Progress Track */}
              <svg
                viewBox="0 0 288 288"
                className="w-full h-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="144"
                  cy="144"
                  r={ringRadius}
                  fill="none"
                  stroke="#1C222B"
                  strokeWidth="8"
                />
                <circle
                  cx="144"
                  cy="144"
                  r={ringRadius}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringStrokeDashoffset}
                />
              </svg>

              {/* Center Numerals */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <span
                  className={`text-xs font-semibold tracking-wide mb-1 ${
                    phase === 'rest'
                      ? 'text-[#38BDF8]'
                      : phase === 'prep'
                      ? 'text-[#8E98A8]'
                      : 'text-[#C8F53B]'
                  }`}
                >
                  {phase === 'prep'
                    ? '准备就位'
                    : phase === 'rest'
                    ? '组间放松休息'
                    : isPaused
                    ? '计时已暂停'
                    : isFreeStopwatch
                    ? '持续支撑中'
                    : '剩余时间'}
                </span>

                <div className="font-timer text-[5.75rem] sm:text-[6.5rem] font-bold leading-none tracking-tight text-[#F4F6F8]">
                  {displayPrimaryText}
                </div>

                {phase === 'work' && breathActive && (
                  <div className="mt-3 flex flex-col items-center gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#38BDF8] tabular-nums">
                      <Wind className="w-4 h-4" />
                      <span>
                        {isInhaling ? '慢吸气' : '稳呼气'} · {currentBeatNum}/4
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 rounded-full transition-all duration-150 ${
                            step <= currentBeatNum
                              ? 'w-5 bg-[#38BDF8]'
                              : 'w-2 bg-white/15'
                          }`}
                        />
                      ))}
                    </div>
                    {soundActive && (
                      <button
                        type="button"
                        onClick={cycleBreathStyle}
                        className="mt-0.5 text-[11px] font-medium text-[#8E98A8] hover:text-[#38BDF8] transition-colors"
                      >
                        音效：{activeStyleLabel}（点击切换）
                      </button>
                    )}
                  </div>
                )}

                {phase === 'rest' && nextStage && (
                  <p className="mt-3 text-xs text-[#8E98A8] truncate max-w-[200px]">
                    下一组：{nextStage.name}
                  </p>
                )}
              </div>
            </div>

            {/* Live Form Cue Card */}
            <div className="mt-6 w-full rounded-2xl bg-[#14181F] border border-white/8 px-5 py-4 text-center">
              <p className="text-xs text-[#8E98A8] mb-1">
                {phase === 'rest'
                  ? '恢复建议'
                  : phase === 'prep'
                  ? '动作预备要点'
                  : '实时姿势提醒'}
              </p>
              <p className="text-sm sm:text-base font-medium text-[#F4F6F8] leading-relaxed">
                {phase === 'rest'
                  ? '跪姿放松双肩与手腕，深呼吸准备下一组发力'
                  : activeCueText}
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Thumb-Zone Controls */}
      <footer className="px-5 pb-safe py-5 shrink-0 w-full max-w-md mx-auto">
        {phase === 'rest' ? (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleTogglePause}
              className="min-h-14 rounded-2xl bg-[#1C222B] text-[#F4F6F8] font-semibold text-base flex items-center justify-center gap-2 hover:bg-[#252D39] active:scale-[0.98] transition-transform"
            >
              {isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
              <span>{isPaused ? '继续休息' : '暂停'}</span>
            </button>
            <button
              type="button"
              onClick={handleSkipRest}
              className="min-h-14 rounded-2xl bg-[#38BDF8] text-[#0B0D10] font-bold text-base flex items-center justify-center gap-2 hover:bg-[#5ccbfa] active:scale-[0.98] transition-transform"
            >
              <SkipForward className="w-5 h-5" />
              <span>跳过休息</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleTogglePause}
              disabled={phase === 'prep'}
              className="min-h-14 rounded-2xl bg-[#C8F53B] text-[#0B0D10] font-bold text-base flex items-center justify-center gap-2 hover:bg-[#d6fc59] active:scale-[0.98] transition-transform disabled:opacity-40"
            >
              {isPaused ? <Play className="w-5 h-5 fill-current" /> : <Pause className="w-5 h-5" />}
              <span>{isPaused ? '继续计时' : '暂停'}</span>
            </button>

            <button
              type="button"
              onClick={handleFinishEarly}
              className="min-h-14 rounded-2xl bg-[#1C222B] border border-white/10 text-[#F4F6F8] font-semibold text-base flex items-center justify-center gap-2 hover:bg-[#252D39] active:scale-[0.98] transition-transform"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>{isFreeStopwatch ? '完成结算' : '提前结束'}</span>
            </button>
          </div>
        )}
      </footer>

      {/* Exit Confirmation Modal */}
      {confirmExit && (
        <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#14181F] border border-white/10 rounded-3xl p-6">
            <h3 className="text-lg font-bold text-[#F4F6F8]">确认退出本次训练？</h3>
            <p className="text-sm text-[#8E98A8] mt-2 leading-relaxed">
              当前训练尚未保存。你可以直接保存已坚持的时长，或放弃本次训练返回主界面。
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmExit(false);
                  setIsPaused(false);
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#C8F53B] text-[#0B0D10] font-bold text-sm"
              >
                继续坚持训练
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExit(false);
                  handleFinishEarly();
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#1C222B] text-[#F4F6F8] font-medium text-sm"
              >
                结算并保存当前成绩
              </button>
              <button
                type="button"
                onClick={onDiscard}
                className="w-full min-h-[44px] rounded-xl text-[#F25F5C] font-medium text-sm hover:bg-[#F25F5C]/10"
              >
                放弃并返回
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
