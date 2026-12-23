import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardEdit,
  Headphones,
  Mic,
  Minus,
  Moon,
  Play,
  Plus,
  SlidersHorizontal,
  Square,
  Sun,
  Timer,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import type {
  BreathSoundStyle,
  ChallengeDaySpec,
  ExerciseSpec,
  GuidanceSettings,
  StrengthLogEntry,
  WorkoutRecord,
  WorkoutSessionConfig,
} from '../types';
import { formatDurationShort } from '../data/plankData';
import { findExerciseById, getAllExercises } from '../data/parkWorkoutData';
import {
  BUILTIN_VOICE_PACKS,
  DEFAULT_VOICE_PACK_ID,
} from '../data/voicePacks';
import {
  PARK_THEMES,
  PARK_THEME_ORDER,
  computeDailyPrescription,
  type ParkThemeKey,
} from '../utils/dailyCoach';
import { audioCoach } from '../utils/audioCoach';
import { voicePackPlayer } from '../utils/voicePackPlayer';
import type { CustomVoicePackRecord } from '../utils/voicePackStore';
import type { HomeGuidedConfig } from './HomeGuidedWorkoutOverlay';
import { ParkSetLoggerSheet } from './ParkSetLoggerSheet';
import { VoicePackSheet } from './VoicePackSheet';

interface TrainViewProps {
  records: WorkoutRecord[];
  strengthLogs: StrengthLogEntry[];
  customExercises: ExerciseSpec[];
  streakDays: number;
  settings: GuidanceSettings;
  nextChallengeDaySpec: ChallengeDaySpec;
  focusExerciseId: string | null;
  onClearFocusExercise: () => void;
  onUpdateSettings: (patch: Partial<GuidanceSettings>) => void;
  onStartHomeGuided: (config: HomeGuidedConfig) => void;
  onStartSession: (config: WorkoutSessionConfig) => void;
  onLogStrengthSet: (payload: {
    exercise: ExerciseSpec;
    value: number;
    weightLabel?: string;
  }) => void;
  onRemoveStrengthSet: (logId: string, setId: string) => void;
  onAddCustomExercise: (exercise: ExerciseSpec) => void;
  onJumpToGuide: () => void;
  onJumpToCalendar: () => void;
}

const BREATH_STYLE_OPTIONS: Array<{ id: BreathSoundStyle; label: string }> = [
  { id: 'wave', label: '海浪呼吸引导' },
  { id: 'zen', label: '颂钵空灵' },
  { id: 'rhythm', label: '节拍器' },
];

export function TrainView({
  records,
  strengthLogs,
  customExercises,
  streakDays,
  settings,
  nextChallengeDaySpec,
  focusExerciseId,
  onClearFocusExercise,
  onUpdateSettings,
  onStartHomeGuided,
  onStartSession,
  onLogStrengthSet,
  onRemoveStrengthSet,
  onAddCustomExercise,
  onJumpToGuide,
  onJumpToCalendar,
}: TrainViewProps) {
  const [overrideParkTheme, setOverrideParkTheme] =
    useState<ParkThemeKey | null>(null);
  const [activeLogExercise, setActiveLogExercise] =
    useState<ExerciseSpec | null>(null);
  const [activeLogMeta, setActiveLogMeta] = useState<{
    targetSets?: number;
    targetValue?: number;
    restSec?: number;
  }>({});

  // Collapsible drawers to keep the primary page super calm
  const [extraExercisesOpen, setExtraExercisesOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customTargetVal, setCustomTargetVal] = useState(10);

  // Evening customization & audio settings drawer
  const [homeSettingsOpen, setHomeSettingsOpen] = useState(false);
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const [customVoicePacks, setCustomVoicePacks] = useState<
    CustomVoicePackRecord[]
  >([]);
  const [quickPreviewing, setQuickPreviewing] = useState(false);
  const [customPushupSets, setCustomPushupSets] = useState<number | null>(null);
  const [customPushupReps, setCustomPushupReps] = useState<number | null>(null);
  const [customCrunchSets, setCustomCrunchSets] = useState<number | null>(null);
  const [customCrunchReps, setCustomCrunchReps] = useState<number | null>(null);
  const [customPlankSec, setCustomPlankSec] = useState<number | null>(null);

  useEffect(() => {
    void voicePackPlayer.ensureCustomPacksLoaded().then(setCustomVoicePacks);
  }, []);

  const activeVoicePackId = settings.voicePackId || DEFAULT_VOICE_PACK_ID;
  const activeVoicePackName = useMemo(() => {
    const builtin = BUILTIN_VOICE_PACKS.find((p) => p.id === activeVoicePackId);
    if (builtin) return builtin.name;
    const custom = customVoicePacks.find((p) => p.id === activeVoicePackId);
    if (custom) return custom.name;
    return BUILTIN_VOICE_PACKS[0].name;
  }, [activeVoicePackId, customVoicePacks]);

  const handleQuickPreviewVoice = () => {
    if (quickPreviewing) {
      voicePackPlayer.stop();
      setQuickPreviewing(false);
      return;
    }
    setQuickPreviewing(true);
    void voicePackPlayer
      .playCue('session_intro', {
        enabled: true,
        packId: activeVoicePackId,
        interrupt: true,
      })
      .finally(() => {
        setQuickPreviewing(false);
      });
  };

  const prescription = useMemo(
    () =>
      computeDailyPrescription({
        records,
        strengthLogs,
        customExercises,
        nextChallengeDaySpec,
        overrideParkTheme,
      }),
    [
      records,
      strengthLogs,
      customExercises,
      nextChallengeDaySpec,
      overrideParkTheme,
    ]
  );

  // Open logger directly if navigated from GuideView ("去快记这个动作")
  useEffect(() => {
    if (!focusExerciseId) return;
    const found = findExerciseById(focusExerciseId, customExercises);
    if (found) {
      setActiveLogExercise(found);
      setActiveLogMeta({
        targetSets: found.defaultTargetSets,
        targetValue: found.defaultTargetValue,
        restSec: 90,
      });
    }
    onClearFocusExercise();
  }, [focusExerciseId, customExercises, onClearFocusExercise]);

  const allExercises = useMemo(
    () => getAllExercises(customExercises),
    [customExercises]
  );

  const todayStrengthById = useMemo(() => {
    const map = new Map<string, StrengthLogEntry>();
    for (const log of strengthLogs) {
      if (log.dateKey === prescription.todayKey) {
        map.set(log.exerciseId, log);
      }
    }
    return map;
  }, [strengthLogs, prescription.todayKey]);

  const effectivePushupSets =
    customPushupSets ?? prescription.eveningHome.pushupSets;
  const effectivePushupReps =
    customPushupReps ?? prescription.eveningHome.pushupReps;
  const effectiveCrunchSets =
    customCrunchSets ?? prescription.eveningHome.crunchSets;
  const effectiveCrunchReps =
    customCrunchReps ?? prescription.eveningHome.crunchReps;
  const effectivePlankSec =
    customPlankSec ?? prescription.eveningHome.plankTargetSec;

  // Smart time-of-day ordering on mobile: evening card rises to top after 18:00, on weekends, or once noon park is done
  const isEveningPriority =
    new Date().getHours() >= 18 ||
    prescription.isWeekend ||
    prescription.parkAllDoneToday;

  const handleLaunchEveningTrio = (coachMode: 'voice' | 'video' = 'voice') => {
    voicePackPlayer.stop();
    setQuickPreviewing(false);
    audioCoach.unlock();
    voicePackPlayer.unlock();
    onStartHomeGuided({
      pushupSets: effectivePushupSets,
      pushupReps: effectivePushupReps,
      crunchSets: effectiveCrunchSets,
      crunchReps: effectiveCrunchReps,
      plankTargetSec: effectivePlankSec,
      plankChallengeDay: nextChallengeDaySpec.isRestDay
        ? undefined
        : nextChallengeDaySpec.day,
      plankIsRestDay: nextChallengeDaySpec.isRestDay,
      coachMode,
    });
  };

  const handleLaunchStandalonePlank = () => {
    audioCoach.unlock();
    onStartSession({
      mode: nextChallengeDaySpec.isRestDay ? 'countdown' : 'challenge',
      title: nextChallengeDaySpec.isRestDay
        ? '标准平板支撑激活'
        : `第 ${nextChallengeDaySpec.day} 天 · 30天平板挑战`,
      subtitle: nextChallengeDaySpec.title,
      challengeDay: nextChallengeDaySpec.isRestDay
        ? undefined
        : nextChallengeDaySpec.day,
      stages: [
        {
          id: `plank-day-${nextChallengeDaySpec.day}`,
          name: '标准肘撑平板',
          durationSec: effectivePlankSec,
          restAfterSec: 0,
          focusCue: nextChallengeDaySpec.tip,
        },
      ],
    });
  };

  const handleCreateCustomExercise = () => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    const newEx: ExerciseSpec = {
      id: `custom_${Date.now()}`,
      name: trimmed,
      shortName: trimmed.slice(0, 6),
      category: 'bodyweight',
      equipment: '自定义器械',
      metricType: 'reps',
      defaultTargetSets: 3,
      defaultTargetValue: Math.max(1, customTargetVal),
      step: 1,
      unit: '次',
      targetMuscles: '综合肌群',
      breathingCue: '发力吐气，还原吸气',
      steps: ['保持动作全程受控，核心收紧不借力。'],
      commonMistake: '速度过快借惯性完成。',
      mistakeFix: '放慢离心下放阶段，专注目标肌群发力。',
      voiceCue: '收紧核心，控制动作节奏',
      formCue: '全程控制发力节奏，避免惯性借力。',
      safetyNote: '量力而行，关节不适立即停止。',
      isCustom: true,
    };
    onAddCustomExercise(newEx);
    setCustomName('');
    setExtraExercisesOpen(false);
    setActiveLogExercise(newEx);
    setActiveLogMeta({
      targetSets: newEx.defaultTargetSets,
      targetValue: newEx.defaultTargetValue,
      restSec: 60,
    });
  };

  const parkCard = (
    <section className="rounded-3xl bg-[#14181F] border border-white/10 p-5 space-y-4">
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#9AA5B4]">
            <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>午间 · 单位室外公园（手动完成并填表）</span>
          </div>
          <h2 className="text-xl font-bold text-[#F4F6F8] tracking-tight">
            {prescription.parkThemeTitle}
          </h2>
        </div>

        <span
          className={`text-xs font-semibold tabular-nums shrink-0 mt-1 ${
            prescription.parkAllDoneToday
              ? 'text-[#C8F53B]'
              : prescription.todayParkSetsTotal > 0
              ? 'text-sky-300'
              : 'text-[#8E98A8]'
          }`}
        >
          {prescription.parkAllDoneToday
            ? '已完成'
            : `${prescription.parkCompletedExercisesCount}/${prescription.parkItems.length} 项达标`}
        </span>
      </div>

      {/* Why Today Rationale */}
      <p className="text-xs text-[#A5B0BF] leading-relaxed">
        {prescription.parkReason}
      </p>

      {/* Interactive Park Theme Switcher */}
      <div
        role="tablist"
        aria-label="切换今日公园训练主题"
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#0D1015] border border-white/8"
      >
        {PARK_THEME_ORDER.map((key) => {
          const meta = PARK_THEMES[key];
          const isActive = prescription.activeParkTheme === key;
          const isRecommended = prescription.recommendedParkTheme === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() =>
                setOverrideParkTheme(
                  key === prescription.recommendedParkTheme ? null : key
                )
              }
              className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                isActive
                  ? 'bg-[#202733] text-[#F4F6F8]'
                  : 'text-[#7F8A9A] hover:text-[#D3DCE6]'
              }`}
            >
              {meta.shortTitle}
              {isRecommended ? ' · 荐' : ''}
            </button>
          );
        })}
      </div>

      {/* Checklist Rows */}
      <div className="divide-y divide-white/8 border-t border-white/8">
        {prescription.parkItems.map((item, idx) => {
          const isDone = item.todaySetsDone >= item.targetSets;
          return (
            <div
              key={item.exercise.id}
              className="py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 tabular-nums ${
                    isDone
                      ? 'bg-[#C8F53B] text-[#0B0D10]'
                      : 'bg-white/[0.06] text-[#9AA5B4]'
                  }`}
                >
                  {isDone ? <Check className="w-4 h-4" /> : idx + 1}
                </div>

                <div className="min-w-0">
                  <p
                    className={`text-sm font-semibold leading-snug ${
                      isDone ? 'text-[#C8F53B]' : 'text-[#F4F6F8]'
                    }`}
                  >
                    {item.exercise.shortName}
                  </p>
                  <p className="text-xs text-[#C6D0DC] mt-0.5 tabular-nums">
                    目标 {item.targetSets} 组 × {item.targetValue}
                    {item.exercise.unit}
                    {item.exercise.defaultWeightLabel
                      ? ` · ${item.exercise.defaultWeightLabel.split(' ')[0]}`
                      : ''}
                  </p>
                  <p className="text-[11px] text-[#7E8999] mt-0.5 leading-snug">
                    {item.progressionHint}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {item.todaySetsDone > 0 && (
                  <span className="text-xs font-semibold text-[#C8F53B] tabular-nums">
                    {item.todaySetsDone}/{item.targetSets}组
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveLogExercise(item.exercise);
                    setActiveLogMeta({
                      targetSets: item.targetSets,
                      targetValue: item.targetValue,
                      restSec: item.restSec,
                    });
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    isDone
                      ? 'bg-white/[0.06] text-[#D3DCE6] hover:bg-white/[0.1]'
                      : 'bg-[#C8F53B]/15 border border-[#C8F53B]/45 text-[#C8F53B] hover:bg-[#C8F53B]/25'
                  }`}
                >
                  <ClipboardEdit className="w-3.5 h-3.5" />
                  <span>{item.todaySetsDone > 0 ? '续填' : '填表'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quiet Footer Utilities */}
      <div className="pt-1 flex items-center justify-between gap-3 border-t border-white/8 text-xs">
        <button
          type="button"
          onClick={() => setExtraExercisesOpen(true)}
          className="min-h-[40px] text-[#9AA5B4] hover:text-[#F4F6F8] font-medium flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>补记其他公园动作</span>
        </button>
        <button
          type="button"
          onClick={onJumpToGuide}
          className="min-h-[40px] text-[#9AA5B4] hover:text-[#C8F53B] font-medium"
        >
          看动作短视频
        </button>
      </div>
    </section>
  );

  const eveningCard = (
    <section className="rounded-3xl bg-[#14181F] border border-white/10 p-5 space-y-4">
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#9AA5B4]">
            <Moon className="w-3.5 h-3.5 text-[#C8F53B] shrink-0" />
            <span>晚间 · 居家瑜伽垫（视频陪练 · 语音陪练）</span>
          </div>
          <h2 className="text-xl font-bold text-[#F4F6F8] tracking-tight">
            居家三件套一体跟练
          </h2>
        </div>

        <span
          className={`text-xs font-semibold tabular-nums shrink-0 mt-1 ${
            prescription.eveningHome.allCompletedToday
              ? 'text-[#C8F53B]'
              : 'text-[#8E98A8]'
          }`}
        >
          {prescription.eveningHome.allCompletedToday
            ? '今晚已完成'
            : `${prescription.eveningHome.completedModulesCount}/3 项已记`}
        </span>
      </div>

      <p className="text-xs text-[#A5B0BF] leading-relaxed">
        {prescription.eveningHome.reason}
      </p>

      {/* 3-Exercise Guided Sequence List */}
      <div className="divide-y divide-white/8 border-t border-b border-white/8">
        {/* 1. Push-ups */}
        <div className="py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${
                prescription.eveningHome.pushupDoneSets > 0
                  ? 'bg-[#C8F53B] text-[#0B0D10]'
                  : 'bg-white/[0.06] text-[#D3DCE6]'
              }`}
            >
              {prescription.eveningHome.pushupDoneSets > 0 ? (
                <Check className="w-4 h-4" />
              ) : (
                '1'
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F4F6F8]">标准俯卧撑</p>
              <p className="text-xs text-[#8E98A8] mt-0.5 tabular-nums">
                {effectivePushupSets} 组 × {effectivePushupReps} 次 · 节奏音效带练
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-[#9AA5B4] tabular-nums shrink-0">
            {prescription.eveningHome.pushupDoneSets > 0
              ? `已记 ${prescription.eveningHome.pushupDoneSets} 组`
              : '自动记录'}
          </span>
        </div>

        {/* 2. Wall Crunch */}
        <div className="py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${
                prescription.eveningHome.crunchDoneSets > 0
                  ? 'bg-[#C8F53B] text-[#0B0D10]'
                  : 'bg-white/[0.06] text-[#D3DCE6]'
              }`}
            >
              {prescription.eveningHome.crunchDoneSets > 0 ? (
                <Check className="w-4 h-4" />
              ) : (
                '2'
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F4F6F8]">
                靠墙仰卧摸腿
              </p>
              <p className="text-xs text-[#8E98A8] mt-0.5 tabular-nums">
                {effectiveCrunchSets} 组 × {effectiveCrunchReps} 次 · 语音防拽颈提醒
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-[#9AA5B4] tabular-nums shrink-0">
            {prescription.eveningHome.crunchDoneSets > 0
              ? `已记 ${prescription.eveningHome.crunchDoneSets} 组`
              : '自动记录'}
          </span>
        </div>

        {/* 3. Plank */}
        <div className="py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${
                prescription.eveningHome.plankDoneToday
                  ? 'bg-[#C8F53B] text-[#0B0D10]'
                  : 'bg-white/[0.06] text-[#D3DCE6]'
              }`}
            >
              {prescription.eveningHome.plankDoneToday ? (
                <Check className="w-4 h-4" />
              ) : (
                '3'
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F4F6F8]">
                标准平板支撑
              </p>
              <p className="text-xs text-[#8E98A8] mt-0.5 tabular-nums">
                {nextChallengeDaySpec.isRestDay
                  ? `轻松激活 · 目标 ${formatDurationShort(effectivePlankSec)}`
                  : `30天第 ${nextChallengeDaySpec.day} 天 · 目标 ${formatDurationShort(
                      effectivePlankSec
                    )}`}
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-[#9AA5B4] tabular-nums shrink-0">
            {prescription.eveningHome.plankDoneToday
              ? `已记 ${formatDurationShort(
                  prescription.eveningHome.plankDoneSecToday
                )}`
              : '呼吸引导'}
          </span>
        </div>
      </div>

      {/* Compact Companion Voice Selector & Instant Preview Row */}
      <div className="rounded-2xl bg-[#0D1015] border border-white/8 px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#C8F53B]/12 text-[#C8F53B] flex items-center justify-center shrink-0">
            <Mic className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#F4F6F8] truncate">
              {settings.voiceEnabled ? activeVoicePackName : '陪练语音已关闭'}
            </p>
            <p className="text-[11px] text-[#8E98A8] truncate">
              全程报数与情绪打气 · 可随时换声音
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleQuickPreviewVoice}
            className={`min-h-[34px] px-2.5 rounded-xl text-xs font-semibold flex items-center gap-1 border transition-colors ${
              quickPreviewing
                ? 'bg-[#C8F53B]/20 border-[#C8F53B] text-[#C8F53B]'
                : 'bg-white/[0.06] border-white/8 text-[#E4EAF1] hover:bg-white/[0.12]'
            }`}
          >
            {quickPreviewing ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>停止</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-[#C8F53B]" />
                <span>试听</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              voicePackPlayer.stop();
              setQuickPreviewing(false);
              setVoiceSheetOpen(true);
            }}
            className="min-h-[34px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/8 text-xs font-medium text-[#CBD5E1]"
          >
            换声
          </button>
        </div>
      </div>

      {/* Primary CTA: video coaching (camera -> home server) + voice-only fallback */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => handleLaunchEveningTrio('video')}
          className="w-full min-h-[54px] rounded-2xl bg-[#C8F53B] hover:bg-[#d5ff4d] active:scale-[0.98] text-[#0B0D10] text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#C8F53B]/15"
        >
          <Video className="w-5 h-5" />
          <span>
            {prescription.eveningHome.allCompletedToday
              ? '再跟练一轮 · 视频陪练（三件套）'
              : '开始视频陪练（三件套 · 摄像头计数）'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => handleLaunchEveningTrio('voice')}
          className="w-full min-h-[46px] rounded-2xl bg-[#14181F] hover:bg-[#1B212B] active:scale-[0.98] border border-white/12 text-sm font-semibold text-[#E4EAF1] flex items-center justify-center gap-2 transition-all"
        >
          <Headphones className="w-4 h-4 text-[#C8F53B]" />
          <span>免看屏语音跟练（不用摄像头）</span>
        </button>
        <p className="text-[11px] text-[#7C8797] text-center leading-relaxed">
          视频陪练：手机采集画面 → 家里电脑实时识别动作、计数、纠姿、打气；不用摄像头时走原来的语音节奏。
        </p>
      </div>

      {/* Secondary Quiet Controls */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={() => setHomeSettingsOpen(true)}
          className="min-h-[40px] text-[#9AA5B4] hover:text-[#F4F6F8] font-medium flex items-center gap-1.5"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>微调目标与音效</span>
        </button>
        <button
          type="button"
          onClick={handleLaunchStandalonePlank}
          className="min-h-[40px] text-[#9AA5B4] hover:text-[#F4F6F8] font-medium flex items-center gap-1.5"
        >
          <Timer className="w-3.5 h-3.5" />
          <span>仅单独练平板</span>
        </button>
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      {/* Clean Daily Header & Yesterday -> Today Coach Rationale */}
      <header className="space-y-2">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F6F8]">
            今日训练
          </h1>
          <div className="flex items-center gap-2 text-xs text-[#9AA5B4] tabular-nums">
            <span>{prescription.todayDisplay}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onJumpToCalendar}
              className="text-[#C8F53B] hover:underline font-medium"
            >
              连续 {streakDays} 天
            </button>
          </div>
        </div>

        <p className="text-sm text-[#A5B0BF] leading-relaxed">
          {prescription.yesterdaySummary}
        </p>

        {/* Quiet 2-slot completion status line (unboxed metadata) */}
        <div className="flex items-center gap-3 text-xs text-[#8E98A8] pt-0.5">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2
              className={`w-3.5 h-3.5 ${
                prescription.todayParkSetsTotal > 0
                  ? 'text-[#C8F53B]'
                  : 'text-[#525D6D]'
              }`}
            />
            午间公园：
            <strong className="text-[#D3DCE6] font-medium tabular-nums">
              {prescription.todayParkSetsTotal > 0
                ? `已填 ${prescription.todayParkSetsTotal} 组`
                : '待完成'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2
              className={`w-3.5 h-3.5 ${
                prescription.eveningHome.allCompletedToday
                  ? 'text-[#C8F53B]'
                  : 'text-[#525D6D]'
              }`}
            />
            晚间居家：
            <strong className="text-[#D3DCE6] font-medium tabular-nums">
              {prescription.eveningHome.allCompletedToday
                ? '三项已入日历'
                : `${prescription.eveningHome.completedModulesCount}/3 项`}
            </strong>
          </span>
        </div>
      </header>

      {/* Two Clear Daily Mission Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {isEveningPriority ? (
          <>
            {eveningCard}
            {parkCard}
          </>
        ) : (
          <>
            {parkCard}
            {eveningCard}
          </>
        )}
      </div>

      {/* Single-Hand Park Set Logger Sheet */}
      <ParkSetLoggerSheet
        exercise={activeLogExercise}
        recommendedSets={activeLogMeta.targetSets}
        recommendedValue={activeLogMeta.targetValue}
        recommendedRestSec={activeLogMeta.restSec}
        todayLog={
          activeLogExercise
            ? todayStrengthById.get(activeLogExercise.id)
            : undefined
        }
        soundEnabled={settings.soundEffectsEnabled}
        onLogSet={onLogStrengthSet}
        onRemoveSet={onRemoveStrengthSet}
        onClose={() => setActiveLogExercise(null)}
      />

      {/* Drawer: Log Other Park / Custom Exercises */}
      {extraExercisesOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="补记其他动作"
          onClick={() => setExtraExercisesOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#14181F] border-t sm:border border-white/12 p-5 pb-safe space-y-4 max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#F4F6F8]">
                  补记其他公园或自定义动作
                </h3>
                <p className="text-xs text-[#8E98A8] mt-0.5">
                  点击任意动作填表，同样自动计入今日日历并影响明天推荐
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtraExercisesOpen(false)}
                className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-center justify-center text-[#9AA5B4]"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {allExercises
                .filter(
                  (ex) => ex.id !== 'pushup' && ex.id !== 'wall-crunch'
                )
                .map((ex) => {
                  const loggedSets = todayStrengthById.get(ex.id)?.sets.length ?? 0;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => {
                        setExtraExercisesOpen(false);
                        setActiveLogExercise(ex);
                        setActiveLogMeta({
                          targetSets: ex.defaultTargetSets,
                          targetValue: ex.defaultTargetValue,
                          restSec: 90,
                        });
                      }}
                      className="min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-[#0D1015] border border-white/8 hover:border-[#C8F53B]/40 text-left transition-colors"
                    >
                      <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                        {ex.shortName}
                      </p>
                      <p className="text-[11px] text-[#8E98A8] mt-0.5 tabular-nums">
                        {loggedSets > 0
                          ? `今日已记 ${loggedSets} 组`
                          : `默认 ${ex.defaultTargetSets}×${ex.defaultTargetValue}${ex.unit}`}
                      </p>
                    </button>
                  );
                })}
            </div>

            {/* Quick Custom Exercise Creator */}
            <div className="pt-3 border-t border-white/8 space-y-2.5">
              <p className="text-xs font-semibold text-[#D3DCE6]">
                新增自定义动作
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="例如：单杠悬垂举腿"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#0D1015] border border-white/10 text-sm text-[#F4F6F8] placeholder:text-[#667182] focus:outline-none focus:border-[#C8F53B]"
                />
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={customTargetVal}
                  onChange={(e) =>
                    setCustomTargetVal(Math.max(1, Number(e.target.value) || 10))
                  }
                  className="w-16 min-h-[44px] px-2 rounded-xl bg-[#0D1015] border border-white/10 text-sm text-center text-[#F4F6F8] tabular-nums focus:outline-none focus:border-[#C8F53B]"
                  aria-label="每组默认次数"
                />
                <button
                  type="button"
                  onClick={handleCreateCustomExercise}
                  disabled={!customName.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-[#C8F53B] disabled:opacity-40 text-[#0B0D10] text-xs font-bold whitespace-nowrap"
                >
                  添加
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drawer: Evening Home Trio Target & Audio Settings */}
      {homeSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="调整晚间三件套目标与音效"
          onClick={() => setHomeSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#14181F] border-t sm:border border-white/12 p-5 pb-safe space-y-5 max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#F4F6F8]">
                今晚目标与音效设置
              </h3>
              <button
                type="button"
                onClick={() => setHomeSettingsOpen(false)}
                className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-center justify-center text-[#9AA5B4]"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Target Steppers */}
            <div className="space-y-3">
              {/* Push-ups */}
              <div className="rounded-2xl bg-[#0D1015] border border-white/8 p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-[#F4F6F8]">
                  1. 标准俯卧撑
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center justify-between bg-white/[0.03] rounded-xl px-2.5 py-1.5">
                    <span className="text-xs text-[#8E98A8]">组数</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCustomPushupSets(Math.max(1, effectivePushupSets - 1))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-sm font-bold tabular-nums w-5 text-center">
                        {effectivePushupSets}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomPushupSets(Math.min(6, effectivePushupSets + 1))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between bg-white/[0.03] rounded-xl px-2.5 py-1.5">
                    <span className="text-xs text-[#8E98A8]">每组</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCustomPushupReps(Math.max(5, effectivePushupReps - 2))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-sm font-bold tabular-nums w-6 text-center">
                        {effectivePushupReps}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomPushupReps(Math.min(60, effectivePushupReps + 2))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Wall Crunches */}
              <div className="rounded-2xl bg-[#0D1015] border border-white/8 p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-[#F4F6F8]">
                  2. 靠墙仰卧摸腿
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center justify-between bg-white/[0.03] rounded-xl px-2.5 py-1.5">
                    <span className="text-xs text-[#8E98A8]">组数</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCustomCrunchSets(Math.max(1, effectiveCrunchSets - 1))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-sm font-bold tabular-nums w-5 text-center">
                        {effectiveCrunchSets}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomCrunchSets(Math.min(6, effectiveCrunchSets + 1))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between bg-white/[0.03] rounded-xl px-2.5 py-1.5">
                    <span className="text-xs text-[#8E98A8]">每组</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCustomCrunchReps(Math.max(8, effectiveCrunchReps - 2))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-sm font-bold tabular-nums w-6 text-center">
                        {effectiveCrunchReps}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomCrunchReps(Math.min(60, effectiveCrunchReps + 2))
                        }
                        className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Plank Target */}
              <div className="rounded-2xl bg-[#0D1015] border border-white/8 p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-[#F4F6F8]">
                    3. 标准平板支撑
                  </p>
                  <p className="text-[11px] text-[#8E98A8] mt-0.5">
                    默认联动 30 天挑战进度
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCustomPlankSec(Math.max(15, effectivePlankSec - 5))
                    }
                    className="w-9 h-9 rounded-xl bg-white/[0.07] flex items-center justify-center"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="font-timer text-lg font-bold text-[#C8F53B] tabular-nums w-14 text-center">
                    {effectivePlankSec}s
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCustomPlankSec(Math.min(300, effectivePlankSec + 5))
                    }
                    className="w-9 h-9 rounded-xl bg-white/[0.07] flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Audio & Voice Switches */}
            <div className="space-y-3 pt-2 border-t border-white/8">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#D3DCE6] flex items-center gap-2 min-w-0">
                  <Mic className="w-4 h-4 text-[#C8F53B] shrink-0" />
                  <span className="truncate">陪练声音：{activeVoicePackName}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setHomeSettingsOpen(false);
                    setVoiceSheetOpen(true);
                  }}
                  className="min-h-[36px] px-3 rounded-xl bg-[#C8F53B]/15 border border-[#C8F53B]/45 text-xs font-semibold text-[#C8F53B] whitespace-nowrap shrink-0"
                >
                  试听 / 导入新声音
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#D3DCE6] flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-[#C8F53B]" />
                  免看屏情感语音陪练
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ voiceEnabled: !settings.voiceEnabled })
                  }
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold ${
                    settings.voiceEnabled
                      ? 'bg-[#C8F53B] text-[#0B0D10]'
                      : 'bg-white/[0.06] text-[#8E98A8]'
                  }`}
                >
                  {settings.voiceEnabled ? '已开启' : '已关闭'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#D3DCE6] flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-sky-400" />
                  节拍音效与呼吸引导
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      soundEffectsEnabled: !settings.soundEffectsEnabled,
                      breathGuideEnabled: !settings.soundEffectsEnabled,
                    })
                  }
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold ${
                    settings.soundEffectsEnabled
                      ? 'bg-[#C8F53B] text-[#0B0D10]'
                      : 'bg-white/[0.06] text-[#8E98A8]'
                  }`}
                >
                  {settings.soundEffectsEnabled ? '已开启' : '已关闭'}
                </button>
              </div>

              {settings.breathGuideEnabled && (
                <div className="grid grid-cols-3 gap-1.5">
                  {BREATH_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ breathSoundStyle: opt.id })
                      }
                      className={`min-h-[38px] rounded-xl text-xs font-medium border ${
                        settings.breathSoundStyle === opt.id
                          ? 'bg-[#C8F53B]/15 border-[#C8F53B]/50 text-[#C8F53B]'
                          : 'bg-[#0D1015] border-white/8 text-[#9AA5B4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setHomeSettingsOpen(false)}
              className="w-full min-h-[48px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-sm font-bold"
            >
              完成设置
            </button>
          </div>
        </div>
      )}

      {/* Companion Voice Resource Pack Manager Sheet */}
      <VoicePackSheet
        open={voiceSheetOpen}
        activePackId={activeVoicePackId}
        voiceEnabled={settings.voiceEnabled}
        onSelectPack={(packId) => {
          voicePackPlayer.setActivePackId(packId);
          onUpdateSettings({ voicePackId: packId, voiceEnabled: true });
        }}
        onToggleVoiceEnabled={(enabled) =>
          onUpdateSettings({ voiceEnabled: enabled })
        }
        onPacksChanged={setCustomVoicePacks}
        onClose={() => setVoiceSheetOpen(false)}
      />
    </div>
  );
}
