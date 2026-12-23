import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Dumbbell,
  Flame,
  Gauge,
  ImagePlus,
  LayoutGrid,
  Minus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import type {
  BodyPhotoEntry,
  ChallengeCalibration,
  ChallengeDayProgress,
  ChallengeDaySpec,
  DailyWeightEntry,
  StrengthLogEntry,
  WorkoutRecord,
  WorkoutSessionConfig,
} from '../types';
import {
  BASELINE_PRESETS,
  formatClock,
  formatDurationShort,
  getAbilityTierLabel,
  getEffortLabel,
  getModeLabel,
} from '../data/plankData';
import type { DailyChartPoint, ExercisePB } from '../utils/storage';
import {
  computeChallengeDateSchedule,
  formatChineseDate,
  formatShortDate,
  getLocalDateKey,
  getRelativeDateLabel,
  parseDateKey,
} from '../utils/storage';
import { audioCoach } from '../utils/audioCoach';
import { BodyPhotoCameraModal } from './BodyPhotoCameraModal';
import { GeminiReportSheet } from './GeminiReportSheet';
import type { GeminiReportRange } from '../utils/geminiReport';

interface CalendarHubViewProps {
  challengeDays: ChallengeDaySpec[];
  challengeProgress: Record<number, ChallengeDayProgress>;
  calibration: ChallengeCalibration;
  records: WorkoutRecord[];
  strengthLogs: StrengthLogEntry[];
  bodyPhotos: BodyPhotoEntry[];
  dailyWeights: Record<string, DailyWeightEntry>;
  exercisePBs: ExercisePB[];
  personalBestSec: number;
  totalSeconds: number;
  totalStrengthSets: number;
  nextDay: number;
  streakDays: number;
  last7Days: DailyChartPoint[];
  onUpdateCalibration: (patch: Partial<ChallengeCalibration>) => void;
  onUpdateChallengeDate: (day: number, nextDateKey: string) => void;
  onStartSession: (config: WorkoutSessionConfig) => void;
  onCompleteRestDay: (day: number) => void;
  onAddBodyPhotos: (
    dateKey: string,
    files: File[],
    note?: string
  ) => Promise<void>;
  onDeleteBodyPhoto: (photoId: string) => Promise<void>;
  onSaveDailyWeight: (dateKey: string, weightKg: number) => void;
  onDeleteDailyWeight: (dateKey: string) => void;
  onDeleteRecord: (id: string) => void;
  onDeleteStrengthLog: (id: string) => void;
  onResetAllData: () => void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => void;
  onGoTrain: (subMode?: 'plank' | 'strength') => void;
}

type HubSection = 'calendar' | 'roadmap' | 'stats';
type LogFilter = 'all' | 'plank' | 'strength';

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];

export function CalendarHubView({
  challengeDays,
  challengeProgress,
  calibration,
  records,
  strengthLogs,
  bodyPhotos,
  dailyWeights,
  exercisePBs,
  personalBestSec,
  totalSeconds,
  totalStrengthSets,
  nextDay,
  streakDays,
  last7Days,
  onUpdateCalibration,
  onUpdateChallengeDate,
  onStartSession,
  onCompleteRestDay,
  onAddBodyPhotos,
  onDeleteBodyPhoto,
  onSaveDailyWeight,
  onDeleteDailyWeight,
  onDeleteRecord,
  onDeleteStrengthLog,
  onResetAllData,
  onExportBackup,
  onImportBackup,
  onGoTrain,
}: CalendarHubViewProps) {
  const todayKey = getLocalDateKey();

  // Default directly to the monthly Calendar view so daily training content is front and center
  const [activeSection, setActiveSection] = useState<HubSection>('calendar');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // 30-day roadmap states
  const [selectedDay, setSelectedDay] = useState<number>(nextDay);
  const [editingDateDay, setEditingDateDay] = useState<number | null>(null);
  const [showCalibrator, setShowCalibrator] = useState<boolean>(false);

  // Stats & history states
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Body progress photo importer, live camera modal & weight editor states
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoNoteInput, setPhotoNoteInput] = useState('');
  const [importingPhotos, setImportingPhotos] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [editingWeight, setEditingWeight] = useState(false);
  const [weightDraft, setWeightDraft] = useState('');
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);

  // Gemini Pro report export sheet
  const [geminiSheetOpen, setGeminiSheetOpen] = useState(false);
  const [geminiInitialRange, setGeminiInitialRange] =
    useState<GeminiReportRange>('7d');

  const lightboxPhoto = useMemo(
    () => (lightboxPhotoId ? bodyPhotos.find((p) => p.id === lightboxPhotoId) ?? null : null),
    [bodyPhotos, lightboxPhotoId]
  );

  const selectedDateWeight = dailyWeights[selectedDateKey];

  const previousWeightEntry = useMemo(() => {
    const earlier = Object.values(dailyWeights)
      .filter((w) => w.dateKey < selectedDateKey)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    return earlier[0] ?? null;
  }, [dailyWeights, selectedDateKey]);

  const weightDeltaKg =
    selectedDateWeight && previousWeightEntry
      ? Math.round((selectedDateWeight.weightKg - previousWeightEntry.weightKg) * 100) / 100
      : null;

  useEffect(() => {
    setEditingWeight(false);
    setWeightDraft('');
  }, [selectedDateKey]);

  const openGeminiReport = (preferredRange: GeminiReportRange) => {
    setGeminiInitialRange(preferredRange);
    setGeminiSheetOpen(true);
  };

  useEffect(() => {
    setSelectedDay(nextDay);
  }, [nextDay]);

  const scheduledDays = useMemo(
    () => computeChallengeDateSchedule(challengeDays, challengeProgress, todayKey),
    [challengeDays, challengeProgress, todayKey]
  );

  const scheduleByDate = useMemo(() => {
    const map = new Map<string, (typeof scheduledDays)[number][]>();
    for (const item of scheduledDays) {
      const list = map.get(item.dateKey) ?? [];
      list.push(item);
      map.set(item.dateKey, list);
    }
    return map;
  }, [scheduledDays]);

  const recordsByDate = useMemo(() => {
    const map = new Map<string, WorkoutRecord[]>();
    for (const rec of records) {
      const list = map.get(rec.dateKey) ?? [];
      list.push(rec);
      map.set(rec.dateKey, list);
    }
    return map;
  }, [records]);

  const strengthByDate = useMemo(() => {
    const map = new Map<string, StrengthLogEntry[]>();
    for (const log of strengthLogs) {
      if (log.sets.length === 0) continue;
      const list = map.get(log.dateKey) ?? [];
      list.push(log);
      map.set(log.dateKey, list);
    }
    return map;
  }, [strengthLogs]);

  const photosByDate = useMemo(() => {
    const map = new Map<string, BodyPhotoEntry[]>();
    for (const p of bodyPhotos) {
      const list = map.get(p.dateKey) ?? [];
      list.push(p);
      map.set(p.dateKey, list);
    }
    return map;
  }, [bodyPhotos]);

  const chronologicalPhotos = useMemo(
    () =>
      [...bodyPhotos].sort((a, b) =>
        a.dateKey === b.dateKey
          ? a.createdAt - b.createdAt
          : a.dateKey.localeCompare(b.dateKey)
      ),
    [bodyPhotos]
  );

  const processIncomingPhotos = async (files: File[]) => {
    if (files.length === 0) return;
    setImportingPhotos(true);
    try {
      await onAddBodyPhotos(selectedDateKey, files, photoNoteInput);
      setPhotoNoteInput('');
    } finally {
      setImportingPhotos(false);
    }
  };

  const handlePhotoFilesPicked = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    await processIncomingPhotos(files);
  };

  const handleCommitManualWeight = () => {
    const val = Number(weightDraft.trim().replace(',', '.'));
    if (!Number.isFinite(val) || val < 20 || val > 300) return;
    onSaveDailyWeight(selectedDateKey, val);
    setEditingWeight(false);
    setWeightDraft('');
  };

  const completedCount = Object.keys(challengeProgress).length;
  const progressPercent = Math.round((completedCount / 30) * 100);
  const selectedScheduled =
    scheduledDays.find((d) => d.spec.day === selectedDay) ?? scheduledDays[0];
  const selectedSpec = selectedScheduled.spec;
  const isSelectedDone = selectedScheduled.isCompleted;
  const selectedProgress = selectedScheduled.progress;

  const day1Target = challengeDays[0]?.targetSec ?? 20;
  const day30Item = scheduledDays[29];
  const day30Target = day30Item?.spec.targetSec ?? 120;
  const abilityTier = getAbilityTierLabel(calibration.baselineSec);
  const factorDeltaPct = Math.round((calibration.adaptiveFactor - 1) * 100);

  const handleAdjustBaseline = (nextSec: number, source: 'manual' | 'pb' = 'manual') => {
    const clamped = Math.max(15, Math.min(240, Math.round(nextSec / 5) * 5));
    onUpdateCalibration({
      baselineSec: clamped,
      source,
      adaptiveFactor: 1,
      calibratedAt: Date.now(),
      lastAdaptationNote:
        source === 'pb'
          ? `已同步个人最佳纪录（${formatDurationShort(clamped)}）重排 30 天计划`
          : `已按当前极限 ${formatDurationShort(clamped)} 重新生成自适应曲线`,
    });
  };

  const handleStartBaselineTest = () => {
    audioCoach.unlock();
    onStartSession({
      mode: 'challenge',
      title: '能力摸底测试（标准极限）',
      subtitle: '坚持到动作开始变形前点击完成结算即可',
      isBaselineTest: true,
      stages: [
        {
          id: 'baseline-test-1',
          name: '标准平板极限测试',
          durationSec: 0,
          restAfterSec: 0,
          focusCue: '保持五点一线标准体态，感觉腰部将要塌陷前即点击结算',
        },
      ],
    });
  };

  const handleStartDay = (spec: ChallengeDaySpec) => {
    if (spec.isRestDay) {
      onCompleteRestDay(spec.day);
      return;
    }
    audioCoach.unlock();
    onStartSession({
      mode: 'challenge',
      title: `30天挑战 · 第 ${spec.day} 天`,
      subtitle: `自适应目标 ${formatDurationShort(spec.targetSec)}`,
      challengeDay: spec.day,
      stages: [
        {
          id: `ch-${spec.day}`,
          name: `第 ${spec.day} 天标准平板`,
          durationSec: spec.targetSec,
          restAfterSec: 0,
          focusCue: spec.tip,
        },
      ],
    });
  };

  const jumpToDateInCalendar = (dateKey: string) => {
    const dt = parseDateKey(dateKey);
    setSelectedDateKey(dateKey);
    setCalendarMonth({ year: dt.getFullYear(), month: dt.getMonth() });
    setActiveSection('calendar');
  };

  // Monthly calendar grid computation (Monday-first)
  const calendarCells = useMemo(() => {
    const { year, month } = calendarMonth;
    const firstDay = new Date(year, month, 1, 12, 0, 0);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7;

    const cells: Array<{
      dateKey: string | null;
      dayNum: number | null;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d, 12, 0, 0);
      cells.push({ dateKey: getLocalDateKey(dt), dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateKey: null, dayNum: null });
    }
    return cells;
  }, [calendarMonth]);

  const shiftMonth = (delta: number) => {
    setCalendarMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  // Monthly training summary count for current displayed month
  const currentMonthPrefix = `${calendarMonth.year}-${String(
    calendarMonth.month + 1
  ).padStart(2, '0')}`;
  const activeDaysInMonth = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.dateKey.startsWith(currentMonthPrefix)) set.add(r.dateKey);
    }
    for (const l of strengthLogs) {
      if (l.sets.length > 0 && l.dateKey.startsWith(currentMonthPrefix)) {
        set.add(l.dateKey);
      }
    }
    for (const p of Object.values(challengeProgress)) {
      if (p.dateKey.startsWith(currentMonthPrefix)) set.add(p.dateKey);
    }
    return set.size;
  }, [records, strengthLogs, challengeProgress, currentMonthPrefix]);

  // Selected calendar date detail aggregation
  const dateScheduledItems = scheduleByDate.get(selectedDateKey) ?? [];
  const datePlankRecords = recordsByDate.get(selectedDateKey) ?? [];
  const dateStrengthLogs = strengthByDate.get(selectedDateKey) ?? [];
  const datePhotos = photosByDate.get(selectedDateKey) ?? [];
  const dateTotalPlankSec = datePlankRecords.reduce(
    (sum, r) => sum + r.totalDurationSec,
    0
  );
  const dateTotalStrengthSets = dateStrengthLogs.reduce(
    (sum, l) => sum + l.sets.length,
    0
  );

  // Unified chronological feed for Stats & History tab
  const nonEmptyStrengthLogs = strengthLogs.filter((l) => l.sets.length > 0);
  const maxChartSec = Math.max(60, ...last7Days.map((d) => d.totalSec));
  const maxChartSets = Math.max(6, ...last7Days.map((d) => d.strengthSets));

  const unifiedFeed = useMemo(
    () =>
      [
        ...(logFilter === 'strength'
          ? []
          : records.map((rec) => ({
              kind: 'plank' as const,
              sortTime: rec.timestamp,
              rec,
            }))),
        ...(logFilter === 'plank'
          ? []
          : nonEmptyStrengthLogs.map((log) => ({
              kind: 'strength' as const,
              sortTime: log.updatedAt,
              log,
            }))),
      ].sort((a, b) => b.sortTime - a.sortTime),
    [logFilter, records, nonEmptyStrengthLogs]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      {/* Unified Header + Compact 4-Metric OLED Summary Strip */}
      <section className="space-y-3.5">
        <div className="flex items-start sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F6F8] tracking-tight">
              训练日历与记录
            </h1>
            <p className="text-xs sm:text-sm text-[#8E98A8] mt-1">
              点击日历任意日期查看当日平板、30天进阶与公园力量完整训练明细
            </p>
          </div>
          <button
            type="button"
            onClick={() => openGeminiReport('7d')}
            className="min-h-11 px-3.5 rounded-xl bg-[#C8F53B]/15 border border-[#C8F53B]/45 hover:bg-[#C8F53B] text-[#C8F53B] hover:text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Gemini 复盘</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          <div className="rounded-2xl bg-[#14181F] border border-white/8 px-3 py-3 sm:p-4">
            <p className="text-[11px] sm:text-xs text-[#8E98A8] truncate">30天进度</p>
            <p className="font-timer text-2xl sm:text-3xl font-bold text-[#C8F53B] mt-0.5 tabular-nums leading-tight">
              {completedCount}
              <span className="text-xs sm:text-sm font-sans font-normal text-[#8E98A8]">
                /30
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-[#14181F] border border-white/8 px-3 py-3 sm:p-4">
            <p className="text-[11px] sm:text-xs text-[#8E98A8] truncate">平板最长</p>
            <p className="font-timer text-2xl sm:text-3xl font-bold text-[#F4F6F8] mt-0.5 tabular-nums leading-tight">
              {formatClock(personalBestSec)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#14181F] border border-white/8 px-3 py-3 sm:p-4">
            <p className="text-[11px] sm:text-xs text-[#8E98A8] truncate">累计力量</p>
            <p className="font-timer text-2xl sm:text-3xl font-bold text-[#38BDF8] mt-0.5 tabular-nums leading-tight">
              {totalStrengthSets}
              <span className="text-xs font-sans font-normal text-[#8E98A8] ml-0.5">
                组
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-[#14181F] border border-white/8 px-3 py-3 sm:p-4">
            <p className="text-[11px] sm:text-xs text-[#8E98A8] truncate">连续打卡</p>
            <p className="font-timer text-2xl sm:text-3xl font-bold text-[#F4F6F8] mt-0.5 tabular-nums leading-tight flex items-center gap-0.5">
              <Flame className="w-4 h-4 text-[#C8F53B] shrink-0 hidden sm:inline" />
              <span>{streakDays}</span>
              <span className="text-xs font-sans font-normal text-[#8E98A8]">天</span>
            </p>
          </div>
        </div>
      </section>

      {/* Primary 3-Section Switcher: Monthly Calendar (Default) | 30-Day Roadmap | Stats & Backup */}
      <div
        role="tablist"
        aria-label="切换日历明细、30天进阶或统计备份"
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#14181F] border border-white/8"
      >
        {(
          [
            { key: 'calendar', label: '月历明细', icon: CalendarDays },
            { key: 'roadmap', label: '30天进阶', icon: LayoutGrid },
            { key: 'stats', label: '统计/备份', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSection(tab.key)}
              className={`min-h-11 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#C8F53B] text-[#0B0D10]'
                  : 'text-[#8E98A8] hover:text-[#F4F6F8]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: INTERACTIVE MONTHLY CALENDAR + FULL DAILY TRAINING INSPECTOR */}
      {activeSection === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Monthly Calendar Grid */}
          <section className="lg:col-span-7 rounded-3xl bg-[#14181F] border border-white/8 p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="上个月"
                className="min-h-11 min-w-11 rounded-xl bg-[#0F1319] border border-white/8 text-[#D3DCE6] hover:text-white flex items-center justify-center"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="text-center">
                <h2 className="text-base sm:text-lg font-bold text-[#F4F6F8] tabular-nums">
                  {calendarMonth.year}年{calendarMonth.month + 1}月
                  <span className="text-xs font-normal text-[#8E98A8] ml-2">
                    本月已练 {activeDaysInMonth} 天
                  </span>
                </h2>
                <p className="text-[11px] text-[#8E98A8] mt-0.5">
                  绿=平板/30天 · 橙=力量组数 · 紫点=身材照
                </p>
              </div>

              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="下个月"
                className="min-h-11 min-w-11 rounded-xl bg-[#0F1319] border border-white/8 text-[#D3DCE6] hover:text-white flex items-center justify-center"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {WEEKDAY_HEADERS.map((w) => (
                <div
                  key={w}
                  className="text-center text-[11px] font-medium text-[#8E98A8] py-1"
                >
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateKey || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="min-h-[60px]" />;
                }

                const dk = cell.dateKey;
                const isSelected = dk === selectedDateKey;
                const isToday = dk === todayKey;
                const daySched = scheduleByDate.get(dk) ?? [];
                const completedChallenge = daySched.find((s) => s.isCompleted);
                const projectedChallenge = daySched.find((s) => !s.isCompleted);
                const dayPlanks = recordsByDate.get(dk) ?? [];
                const dayStrengths = strengthByDate.get(dk) ?? [];
                const dayPhotosCount = photosByDate.get(dk)?.length ?? 0;
                const dayWeight = dailyWeights[dk];
                const daySetsCount = dayStrengths.reduce(
                  (sum, l) => sum + l.sets.length,
                  0
                );
                const hasPlankRec = dayPlanks.length > 0;
                const hasAnyTraining =
                  Boolean(completedChallenge) ||
                  hasPlankRec ||
                  daySetsCount > 0 ||
                  dayPhotosCount > 0 ||
                  Boolean(dayWeight);

                return (
                  <button
                    key={dk}
                    type="button"
                    onClick={() => {
                      setSelectedDateKey(dk);
                      setEditingDateDay(null);
                    }}
                    className={`relative min-h-[60px] rounded-xl px-1 py-1.5 flex flex-col items-center justify-between border transition-colors ${
                      isSelected
                        ? 'bg-[#1F2733] border-[#C8F53B] text-[#F4F6F8] shadow-[0_0_0_1px_rgba(200,245,59,0.25)]'
                        : hasAnyTraining
                        ? 'bg-[#C8F53B]/10 border-[#C8F53B]/30 text-[#F4F6F8]'
                        : isToday
                        ? 'bg-[#18202B] border-[#38BDF8]/60 text-[#F4F6F8]'
                        : 'bg-[#0F1319] border-white/5 text-[#9AA5B4] hover:bg-[#181D26]'
                    }`}
                  >
                    {(dayPhotosCount > 0 || dayWeight) && (
                      <span className="absolute top-1 right-1 flex items-center gap-0.5">
                        {dayWeight && (
                          <span
                            aria-label={`体重 ${dayWeight.weightKg} kg`}
                            className="w-1.5 h-1.5 rounded-full bg-[#34D399]"
                          />
                        )}
                        {dayPhotosCount > 0 && (
                          <span
                            aria-label={`有 ${dayPhotosCount} 张身材照片`}
                            className="w-1.5 h-1.5 rounded-full bg-[#A78BFA]"
                          />
                        )}
                      </span>
                    )}
                    <span
                      className={`text-xs font-semibold tabular-nums leading-none ${
                        isToday ? 'text-[#38BDF8]' : ''
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    <div className="flex flex-col items-center gap-0.5 w-full">
                      {completedChallenge ? (
                        <span className="text-[10px] font-bold text-[#C8F53B] tabular-nums leading-none">
                          D{completedChallenge.spec.day}✓
                        </span>
                      ) : projectedChallenge ? (
                        <span
                          className={`text-[10px] tabular-nums leading-none ${
                            projectedChallenge.isTodayTarget
                              ? 'text-[#38BDF8] font-semibold'
                              : 'text-[#6F7B8E]'
                          }`}
                        >
                          D{projectedChallenge.spec.day}
                        </span>
                      ) : hasPlankRec ? (
                        <span className="text-[10px] text-[#C8F53B] leading-none">
                          平板
                        </span>
                      ) : (
                        <span className="h-2.5" />
                      )}

                      {daySetsCount > 0 ? (
                        <span className="text-[9px] font-semibold text-[#F59E0B] tabular-nums leading-none">
                          {daySetsCount}组
                        </span>
                      ) : dayWeight ? (
                        <span className="text-[9px] font-semibold text-[#34D399] tabular-nums leading-none">
                          {dayWeight.weightKg.toFixed(1)}k
                        </span>
                      ) : (
                        <span className="h-2" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Selected Date Full Training Detail Panel */}
          <section className="lg:col-span-5 rounded-3xl bg-[#14181F] border border-white/8 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[#8E98A8]">当日完整训练内容</p>
                <h3 className="text-lg font-bold text-[#F4F6F8] mt-0.5 tabular-nums">
                  {formatChineseDate(selectedDateKey)}
                  {selectedDateKey === todayKey && (
                    <span className="text-xs font-semibold text-[#38BDF8] ml-2">
                      今天
                    </span>
                  )}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openGeminiReport('selected')}
                  className="min-h-10 px-2.5 rounded-xl bg-[#C8F53B]/12 border border-[#C8F53B]/35 text-xs font-semibold text-[#C8F53B] hover:bg-[#C8F53B]/20 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>复盘当日</span>
                </button>
                {selectedDateKey !== todayKey && (
                  <button
                    type="button"
                    onClick={() => jumpToDateInCalendar(todayKey)}
                    className="min-h-10 px-3 rounded-xl bg-[#1C222B] text-xs font-medium text-[#D3DCE6] hover:text-white whitespace-nowrap"
                  >
                    今天
                  </button>
                )}
              </div>
            </div>

            {/* Selected Date Summary Strip */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-[#0F1319] border border-white/6 p-3.5">
                <p className="text-[11px] text-[#8E98A8]">当日平板支撑</p>
                <p className="font-timer text-2xl font-bold text-[#C8F53B] mt-0.5 tabular-nums">
                  {dateTotalPlankSec > 0 ? formatDurationShort(dateTotalPlankSec) : '0 秒'}
                </p>
              </div>
              <div className="rounded-2xl bg-[#0F1319] border border-white/6 p-3.5">
                <p className="text-[11px] text-[#8E98A8]">当日公园/徒手力量</p>
                <p className="font-timer text-2xl font-bold text-[#F59E0B] mt-0.5 tabular-nums">
                  {dateTotalStrengthSets}
                  <span className="text-xs font-sans font-normal text-[#8E98A8] ml-1">
                    组 · {dateStrengthLogs.length} 项
                  </span>
                </p>
              </div>
            </div>

            {/* 1) 30-Day Challenge Progress / Target on Selected Date */}
            {dateScheduledItems.length > 0 && (
              <div className="space-y-2">
                {dateScheduledItems.map((item) => (
                  <div
                    key={item.spec.day}
                    className="rounded-2xl bg-[#0F1319] border border-white/8 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#F4F6F8]">
                        30天挑战 · 第 {item.spec.day} 天
                      </span>
                      {item.isCompleted ? (
                        <span className="text-[#C8F53B] font-semibold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          已完成
                          {item.progress?.effort
                            ? ` · ${getEffortLabel(item.progress.effort)}`
                            : ''}
                        </span>
                      ) : (
                        <span className="text-[#38BDF8] font-medium">
                          {item.isTodayTarget ? '今日顺延目标' : '顺延排期'}
                        </span>
                      )}
                    </div>

                    {item.isCompleted && item.progress ? (
                      <div className="space-y-2">
                        <p className="text-xs text-[#A9B4C2] tabular-nums">
                          {item.spec.isRestDay
                            ? '已完成主动拉伸恢复打卡'
                            : `实测坚持 ${formatDurationShort(
                                item.progress.durationSec
                              )}（目标 ${formatDurationShort(
                                item.progress.targetSec ?? item.spec.targetSec
                              )}）`}
                        </p>

                        {editingDateDay === item.spec.day ? (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="date"
                              value={item.progress.dateKey}
                              max={todayKey}
                              onChange={(e) => {
                                if (e.target.value) {
                                  onUpdateChallengeDate(item.spec.day, e.target.value);
                                  setEditingDateDay(null);
                                  jumpToDateInCalendar(e.target.value);
                                }
                              }}
                              className="min-h-10 px-2.5 rounded-xl bg-[#14181F] border border-white/15 text-xs text-[#F4F6F8] flex-1"
                            />
                            <button
                              type="button"
                              onClick={() => setEditingDateDay(null)}
                              className="min-h-10 px-3 rounded-xl bg-[#1C222B] text-xs text-[#D3DCE6]"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/6">
                            <button
                              type="button"
                              onClick={() => setEditingDateDay(item.spec.day)}
                              className="min-h-9 px-2 rounded-lg text-[11px] text-[#38BDF8] hover:bg-[#38BDF8]/10 font-medium inline-flex items-center gap-1"
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              <span>校准实记日期</span>
                            </button>
                            {!item.spec.isRestDay && (
                              <button
                                type="button"
                                onClick={() => handleStartDay(item.spec)}
                                className="min-h-9 px-3 rounded-lg bg-[#1C222B] hover:bg-[#252D39] text-[11px] font-semibold text-[#F4F6F8]"
                              >
                                再练一次
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs text-[#8E98A8] leading-relaxed">
                          {item.spec.tip}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-xs font-semibold text-[#D3DCE6] tabular-nums">
                            {item.spec.isRestDay
                              ? '主动恢复日'
                              : `目标 ${formatDurationShort(item.spec.targetSec)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStartDay(item.spec)}
                            className="min-h-10 px-3.5 rounded-xl bg-[#C8F53B] text-[#0B0D10] font-bold text-xs inline-flex items-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>
                              {item.spec.isRestDay ? '打卡恢复日' : '立即开练'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* 2) Park & Home Strength Training Logs on Selected Date */}
            {dateStrengthLogs.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5">
                  <Dumbbell className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>当日综合力量与拉伸明细</span>
                </p>
                <div className="divide-y divide-white/8 rounded-2xl bg-[#0F1319] border border-white/6 px-3.5">
                  {dateStrengthLogs.map((log) => {
                    const totalVol = log.sets.reduce(
                      (s, st) => s + (st.reps ?? st.durationSec ?? 0),
                      0
                    );
                    const unit = log.metricType === 'duration' ? '秒' : '次';
                    const weightTag = log.sets.find((s) => s.weightLabel)?.weightLabel;
                    return (
                      <div
                        key={log.id}
                        className="py-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#F4F6F8] truncate">
                            {log.exerciseName}
                            {weightTag && (
                              <span className="text-xs font-medium text-[#38BDF8] ml-1.5">
                                {weightTag.split(' ')[0]}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[#8E98A8] tabular-nums mt-0.5 truncate">
                            每组：
                            {log.sets
                              .map((st) =>
                                log.metricType === 'duration'
                                  ? `${st.durationSec}s`
                                  : `${st.reps}`
                              )
                              .join(' / ')}{' '}
                            {unit}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="text-right tabular-nums">
                            <p className="text-xs font-bold text-[#F59E0B]">
                              {log.sets.length} 组
                            </p>
                            <p className="text-[11px] text-[#8E98A8]">
                              共 {totalVol}
                              {unit}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteStrengthLog(log.id)}
                            aria-label={`删除 ${log.exerciseName} 当日记录`}
                            className="min-h-10 min-w-10 rounded-xl text-[#8E98A8] hover:text-[#F25F5C] hover:bg-[#F25F5C]/10 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3) Plank Timing Sessions on Selected Date */}
            {datePlankRecords.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5">
                  <Timer className="w-3.5 h-3.5 text-[#C8F53B]" />
                  <span>当日平板计时记录</span>
                </p>
                <div className="divide-y divide-white/8 rounded-2xl bg-[#0F1319] border border-white/6 px-3.5">
                  {datePlankRecords.map((rec) => {
                    const dt = new Date(rec.timestamp);
                    const clockStr = `${String(dt.getHours()).padStart(2, '0')}:${String(
                      dt.getMinutes()
                    ).padStart(2, '0')}`;
                    return (
                      <div
                        key={rec.id}
                        className="py-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#F4F6F8] truncate">
                            {rec.title}
                          </p>
                          <p className="text-xs text-[#8E98A8] mt-0.5 tabular-nums">
                            {clockStr} · {getModeLabel(rec.mode)} ·{' '}
                            {getEffortLabel(rec.effort)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-timer text-xl font-bold text-[#C8F53B] tabular-nums">
                            {formatClock(rec.totalDurationSec)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec.id)}
                            aria-label={`删除 ${rec.title} 记录`}
                            className="min-h-10 min-w-10 rounded-xl text-[#8E98A8] hover:text-[#F25F5C] hover:bg-[#F25F5C]/10 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4) Body Progress Photos & Manual Daily Weight on Selected Date */}
            <div className="rounded-2xl bg-[#0F1319] border border-white/8 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-[#A78BFA]" />
                  <span>
                    当日身材打卡照
                    {datePhotos.length > 0 ? `（${datePhotos.length} 张）` : ''}
                  </span>
                </p>

                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handlePhotoFilesPicked(e)}
                  className="hidden"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={importingPhotos}
                    onClick={() => setCameraModalOpen(true)}
                    className="min-h-10 px-3 rounded-xl bg-[#C8F53B] hover:bg-[#d6fc59] text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0" />
                    <span>拍照打卡</span>
                  </button>
                  <button
                    type="button"
                    disabled={importingPhotos}
                    onClick={() => photoInputRef.current?.click()}
                    className="min-h-10 px-3 rounded-xl bg-[#A78BFA]/15 border border-[#A78BFA]/45 hover:bg-[#A78BFA] text-[#A78BFA] hover:text-[#0B0D10] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                    <span>{importingPhotos ? '保存中…' : '导入照片'}</span>
                  </button>
                </div>
              </div>

              {/* Manual Daily Body Weight Strip */}
              <div className="rounded-xl bg-[#14181F] border border-white/8 px-3 py-2.5">
                {editingWeight ? (
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-[#34D399] shrink-0" />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.05"
                      min="20"
                      max="300"
                      value={weightDraft}
                      onChange={(e) => setWeightDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitManualWeight();
                      }}
                      placeholder="例如 69.75"
                      className="min-h-9 w-28 px-2.5 rounded-lg bg-[#0B0D10] border border-[#34D399]/50 text-sm font-semibold text-[#F4F6F8] tabular-nums focus:outline-none"
                    />
                    <span className="text-xs text-[#8E98A8]">kg</span>
                    <button
                      type="button"
                      onClick={handleCommitManualWeight}
                      className="min-h-9 px-3 rounded-lg bg-[#34D399] text-[#0B0D10] text-xs font-bold whitespace-nowrap ml-auto"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingWeight(false)}
                      className="min-h-9 px-2.5 rounded-lg bg-[#1C222B] text-xs text-[#D3DCE6] whitespace-nowrap"
                    >
                      取消
                    </button>
                  </div>
                ) : selectedDateWeight ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-[#34D399]/12 text-[#34D399] flex items-center justify-center shrink-0">
                        <Scale className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="font-timer text-xl font-bold text-[#34D399] tabular-nums leading-none">
                            {selectedDateWeight.weightKg.toFixed(2).replace(/\.?0+$/, '')}
                          </span>
                          <span className="text-xs font-semibold text-[#34D399]/80">
                            kg
                          </span>
                          {weightDeltaKg !== null && (
                            <span
                              className={`text-[11px] font-medium tabular-nums ${
                                weightDeltaKg <= 0 ? 'text-[#C8F53B]' : 'text-[#F59E0B]'
                              }`}
                            >
                              {weightDeltaKg > 0 ? `+${weightDeltaKg}` : `${weightDeltaKg}`} kg
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#8E98A8] mt-0.5 truncate">
                          当日体重记录
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setWeightDraft(String(selectedDateWeight.weightKg));
                          setEditingWeight(true);
                        }}
                        aria-label="修改当日体重"
                        className="min-h-9 min-w-9 rounded-lg text-[#9AA5B4] hover:text-[#F4F6F8] hover:bg-white/[0.06] flex items-center justify-center"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDailyWeight(selectedDateKey)}
                        aria-label="清除当日体重"
                        className="min-h-9 min-w-9 rounded-lg text-[#9AA5B4] hover:text-[#F25F5C] hover:bg-[#F25F5C]/10 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Scale className="w-4 h-4 text-[#667182] shrink-0" />
                      <p className="text-[11px] text-[#8E98A8] truncate">
                        当日体重暂未记录
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setWeightDraft(
                          previousWeightEntry ? String(previousWeightEntry.weightKg) : ''
                        );
                        setEditingWeight(true);
                      }}
                      className="min-h-8 px-3 rounded-lg bg-[#34D399]/15 border border-[#34D399]/40 hover:bg-[#34D399] text-[#34D399] hover:text-[#0B0D10] text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      输入体重
                    </button>
                  </div>
                )}
              </div>

              <input
                type="text"
                value={photoNoteInput}
                onChange={(e) => setPhotoNoteInput(e.target.value)}
                placeholder="拍照/导入前可先写备注（如：晨起空腹 / 练后背阔充血）"
                className="w-full min-h-9 px-3 rounded-xl bg-[#14181F] border border-white/8 text-xs text-[#F4F6F8] placeholder:text-[#667182] focus:outline-none focus:border-[#A78BFA]"
              />

              {datePhotos.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {datePhotos.map((photo) => (
                    <div
                      key={photo.id}
                      className="group relative rounded-xl overflow-hidden bg-[#14181F] border border-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxPhotoId(photo.id)}
                        className="block w-full aspect-[3/4] overflow-hidden"
                      >
                        <img
                          src={photo.dataUrl}
                          alt={`${photo.dateKey} 身材打卡照`}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteBodyPhoto(photo.id)}
                        aria-label="删除这张打卡照片"
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-black/75 text-[#E2E8F0] hover:text-[#F25F5C] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      {photo.note && (
                        <div className="px-2 py-1 bg-black/75 text-[10px] text-[#E2E8F0] truncate">
                          {photo.note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[#8E98A8] leading-relaxed">
                  支持直接调起摄像头拍照或从相册批量导入身材照（本地离线压缩存储），导出给 Gemini 时会自动连同体重记录一起打包对比训练成效。
                </p>
              )}
            </div>

            {/* Empty Date State OR Quick Add Actions for Today */}
            {dateScheduledItems.length === 0 &&
            datePlankRecords.length === 0 &&
            dateStrengthLogs.length === 0 &&
            datePhotos.length === 0 &&
            !selectedDateWeight ? (
              <div className="py-7 px-4 text-center rounded-2xl bg-[#0F1319] border border-white/6">
                <p className="text-sm font-medium text-[#D3DCE6]">该日暂无训练记录</p>
                <p className="text-xs text-[#8E98A8] mt-1">
                  休息也是肌肉超量恢复的一部分，下次开练 30 天进度自动衔接
                </p>
                {selectedDateKey === todayKey && (
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onGoTrain('plank')}
                      className="min-h-10 px-3.5 rounded-xl bg-[#C8F53B] text-[#0B0D10] font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>平板计时</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onGoTrain('strength')}
                      className="min-h-10 px-3.5 rounded-xl bg-[#1C222B] text-[#F4F6F8] font-semibold text-xs inline-flex items-center gap-1.5"
                    >
                      <Dumbbell className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>记公园力量</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              selectedDateKey === todayKey && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onGoTrain('plank')}
                    className="min-h-10 rounded-xl bg-[#0F1319] border border-white/8 hover:bg-[#1C222B] text-xs font-semibold text-[#D3DCE6] flex items-center justify-center gap-1.5"
                  >
                    <Timer className="w-3.5 h-3.5 text-[#C8F53B]" />
                    <span>再练一组平板</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onGoTrain('strength')}
                    className="min-h-10 rounded-xl bg-[#0F1319] border border-white/8 hover:bg-[#1C222B] text-xs font-semibold text-[#D3DCE6] flex items-center justify-center gap-1.5"
                  >
                    <Dumbbell className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>追加公园力量</span>
                  </button>
                </div>
              )
            )}
          </section>
        </div>
      )}

      {/* SECTION 2: ADAPTIVE 30-DAY ROADMAP & ABILITY CALIBRATOR */}
      {activeSection === 'roadmap' && (
        <div className="space-y-5">
          {/* Adaptive Ability Match & Progress Card */}
          <section className="rounded-3xl bg-[#14181F] border border-white/8 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#C8F53B] tabular-nums">
                  {abilityTier} · D1 {formatDurationShort(day1Target)} → D30{' '}
                  {formatDurationShort(day30Target)}
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs mt-1.5">
                  <span className="font-semibold text-[#F4F6F8] inline-flex items-center gap-1.5">
                    <Gauge className="w-4 h-4 text-[#C8F53B] shrink-0" />
                    <span>
                      能力基准：{formatDurationShort(calibration.baselineSec)}
                    </span>
                  </span>
                  {factorDeltaPct !== 0 && (
                    <>
                      <span className="text-[#8E98A8]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[#38BDF8] font-medium tabular-nums inline-flex items-center gap-1">
                        <TrendingUp className="w-3.5 h-3.5" />
                        体感调速{' '}
                        {factorDeltaPct > 0
                          ? `+${factorDeltaPct}%`
                          : `${factorDeltaPct}%`}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-[#8E98A8] mt-1 leading-relaxed">
                  {calibration.lastAdaptationNote ||
                    '已完成天数锁存真实日期，未练则后续日程自动顺延。'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleStartBaselineTest}
                  className="min-h-11 px-3.5 rounded-xl bg-[#C8F53B] text-[#0B0D10] hover:bg-[#d6fc59] font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>摸底测试</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCalibrator((prev) => !prev)}
                  className={`min-h-11 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    showCalibrator
                      ? 'bg-[#1C222B] border-[#C8F53B]/50 text-[#C8F53B]'
                      : 'bg-[#0F1319] border-white/10 text-[#D3DCE6] hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{showCalibrator ? '收起校准' : '手动校准'}</span>
                </button>
              </div>
            </div>

            {showCalibrator && (
              <div className="pt-3.5 border-t border-white/8 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#F4F6F8]">
                      你目前标准姿势最多能撑多久？
                    </p>
                    <p className="text-[11px] text-[#8E98A8] mt-0.5">
                      调整后未完成日程立刻按真实水平重排
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAdjustBaseline(calibration.baselineSec - 5)}
                      aria-label="能力基准减少 5 秒"
                      className="min-h-11 min-w-11 rounded-xl bg-[#1C222B] border border-white/8 text-[#F4F6F8] flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="min-w-[74px] text-center font-timer text-2xl font-bold text-[#C8F53B] tabular-nums">
                      {calibration.baselineSec}s
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAdjustBaseline(calibration.baselineSec + 5)}
                      aria-label="能力基准增加 5 秒"
                      className="min-h-11 min-w-11 rounded-xl bg-[#1C222B] border border-white/8 text-[#F4F6F8] flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {BASELINE_PRESETS.map((sec) => {
                    const active = calibration.baselineSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => handleAdjustBaseline(sec)}
                        className={`min-h-10 px-3 rounded-xl text-xs font-semibold tabular-nums whitespace-nowrap ${
                          active
                            ? 'bg-[#C8F53B] text-[#0B0D10]'
                            : 'bg-[#0F1319] border border-white/8 text-[#D3DCE6]'
                        }`}
                      >
                        极限 {sec}秒
                      </button>
                    );
                  })}

                  {personalBestSec >= 15 &&
                    Math.abs(personalBestSec - calibration.baselineSec) >= 5 && (
                      <button
                        type="button"
                        onClick={() => handleAdjustBaseline(personalBestSec, 'pb')}
                        className="min-h-10 px-3 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[#38BDF8] text-xs font-semibold tabular-nums whitespace-nowrap"
                      >
                        同步个人最佳（{personalBestSec}秒）
                      </button>
                    )}

                  {factorDeltaPct !== 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCalibration({
                          adaptiveFactor: 1,
                          lastAdaptationNote: '已重置体感微调，恢复标准渐进曲线',
                        })
                      }
                      className="min-h-10 px-3 rounded-xl bg-[#0F1319] border border-white/8 text-[#9AA5B4] hover:text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>重置微调</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-xs text-[#8E98A8] mb-2 tabular-nums">
                <span>总体完成度 · 实记日期自动顺延</span>
                <span className="text-[#F4F6F8] font-semibold">{progressPercent}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#0B0D10] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#C8F53B] transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </section>

          {/* 30-Day Grid + Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-5 lg:order-2 rounded-3xl bg-[#14181F] border border-white/8 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#8E98A8] tabular-nums">
                  第 {selectedSpec.day} 天 ·{' '}
                  <strong className="text-[#F4F6F8]">
                    {isSelectedDone ? '实记 ' : '预计 '}
                    {formatChineseDate(selectedScheduled.dateKey)}
                  </strong>
                </span>
                {isSelectedDone ? (
                  <span className="text-[#C8F53B] font-semibold flex items-center gap-1 shrink-0">
                    <Check className="w-4 h-4" />
                    已打卡
                  </span>
                ) : selectedScheduled.isTodayTarget ? (
                  <span className="text-[#38BDF8] font-semibold shrink-0">
                    今日顺延目标
                  </span>
                ) : (
                  <span className="text-[#8E98A8] shrink-0">可提前挑战</span>
                )}
              </div>

              <div className="mt-4 flex items-baseline gap-3">
                {selectedSpec.isRestDay ? (
                  <div className="flex items-center gap-2 text-[#38BDF8]">
                    <Sparkles className="w-6 h-6" />
                    <span className="text-2xl font-bold">主动恢复日</span>
                  </div>
                ) : (
                  <>
                    <span className="font-timer text-6xl font-bold text-[#F4F6F8] leading-none">
                      {isSelectedDone && selectedProgress
                        ? selectedProgress.durationSec
                        : selectedSpec.targetSec}
                    </span>
                    <div className="text-xs text-[#8E98A8] space-y-0.5 tabular-nums">
                      <p className="text-base font-medium text-[#D3DCE6]">
                        秒 ·{' '}
                        {formatDurationShort(
                          isSelectedDone && selectedProgress
                            ? selectedProgress.durationSec
                            : selectedSpec.targetSec
                        )}
                      </p>
                      {isSelectedDone && selectedProgress && (
                        <p>
                          原目标 {selectedProgress.targetSec ?? selectedSpec.targetSec} 秒
                          {selectedProgress.effort
                            ? ` · ${getEffortLabel(selectedProgress.effort)}`
                            : ''}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>

              <p className="text-sm text-[#A9B4C2] mt-4 leading-relaxed">
                {selectedSpec.tip}
              </p>

              <div className="mt-4 pt-3.5 border-t border-white/8 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => jumpToDateInCalendar(selectedScheduled.dateKey)}
                  className="min-h-9 px-2.5 rounded-lg text-[#C8F53B] hover:bg-[#C8F53B]/10 font-medium inline-flex items-center gap-1"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>在月历查看当日全部训练</span>
                </button>

                {isSelectedDone && selectedProgress && editingDateDay !== selectedSpec.day && (
                  <button
                    type="button"
                    onClick={() => setEditingDateDay(selectedSpec.day)}
                    className="min-h-9 px-2.5 rounded-lg text-[#38BDF8] hover:bg-[#38BDF8]/10 font-medium inline-flex items-center gap-1"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>校准日期</span>
                  </button>
                )}
              </div>

              {isSelectedDone && selectedProgress && editingDateDay === selectedSpec.day && (
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="date"
                    value={selectedProgress.dateKey}
                    max={todayKey}
                    onChange={(e) => {
                      if (e.target.value) {
                        onUpdateChallengeDate(selectedSpec.day, e.target.value);
                        setEditingDateDay(null);
                      }
                    }}
                    className="min-h-11 px-3 rounded-xl bg-[#0B0D10] border border-white/15 text-xs text-[#F4F6F8] flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => setEditingDateDay(null)}
                    className="min-h-11 px-3 rounded-xl bg-[#1C222B] text-xs text-[#D3DCE6]"
                  >
                    完成
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => handleStartDay(selectedSpec)}
                className={`mt-5 w-full min-h-[52px] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform ${
                  selectedSpec.isRestDay
                    ? isSelectedDone
                      ? 'bg-[#1C222B] text-[#D3DCE6]'
                      : 'bg-[#38BDF8] text-[#0B0D10] hover:bg-[#5ccbfa]'
                    : 'bg-[#C8F53B] text-[#0B0D10] hover:bg-[#d6fc59]'
                }`}
              >
                {selectedSpec.isRestDay ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>
                      {isSelectedDone ? '已完成今日恢复打卡' : '标记已完成拉伸恢复'}
                    </span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {isSelectedDone
                        ? `再次挑战第 ${selectedSpec.day} 天`
                        : `开始第 ${selectedSpec.day} 天挑战`}
                    </span>
                  </>
                )}
              </button>
            </section>

            <section
              aria-label="30天实记日期网格"
              className="lg:col-span-7 lg:order-1 rounded-3xl bg-[#14181F] border border-white/8 p-4 sm:p-6"
            >
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-[#F4F6F8]">
                  专属 30 天实记路线
                </h2>
                <span className="text-xs text-[#8E98A8]">
                  未练自动顺延 · 点选查详情
                </span>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 sm:gap-2.5">
                {scheduledDays.map((item) => {
                  const { spec, dateKey, isCompleted, isTodayTarget, progress } = item;
                  const isSelected = selectedDay === spec.day;
                  const dateBadge = getRelativeDateLabel(dateKey, todayKey);
                  const effortTag =
                    progress?.effort === 'easy'
                      ? '轻松'
                      : progress?.effort === 'hard'
                      ? '吃力'
                      : progress?.effort === 'moderate'
                      ? '适中'
                      : null;

                  return (
                    <button
                      key={spec.day}
                      type="button"
                      onClick={() => {
                        setSelectedDay(spec.day);
                        setEditingDateDay(null);
                      }}
                      className={`min-h-[74px] rounded-2xl px-1.5 py-2 flex flex-col items-center justify-between text-center transition-colors border ${
                        isSelected
                          ? 'bg-[#1F2733] border-[#C8F53B] text-[#F4F6F8]'
                          : isCompleted
                          ? 'bg-[#C8F53B]/10 border-[#C8F53B]/30 text-[#C8F53B]'
                          : isTodayTarget
                          ? 'bg-[#18202B] border-[#38BDF8]/60 text-[#F4F6F8]'
                          : 'bg-[#0F1319] border-white/6 text-[#9AA5B4] hover:bg-[#181D26]'
                      }`}
                    >
                      <span className="text-[10px] font-semibold opacity-80 tabular-nums leading-none">
                        D{spec.day}
                      </span>

                      {isCompleted ? (
                        <div className="flex items-center justify-center gap-0.5 my-0.5">
                          <Check className="w-3.5 h-3.5 text-[#C8F53B] shrink-0" />
                          {!spec.isRestDay && progress && (
                            <span className="font-timer text-sm font-bold text-[#F4F6F8] tabular-nums leading-none">
                              {progress.durationSec}s
                            </span>
                          )}
                        </div>
                      ) : spec.isRestDay ? (
                        <span className="text-xs font-semibold text-[#38BDF8] my-0.5">
                          恢复
                        </span>
                      ) : (
                        <span className="font-timer text-base font-bold leading-none my-0.5 tabular-nums text-[#F4F6F8]">
                          {spec.targetSec}s
                        </span>
                      )}

                      <span
                        className={`text-[10px] tabular-nums leading-none truncate max-w-full ${
                          isTodayTarget
                            ? 'text-[#38BDF8] font-semibold'
                            : isCompleted
                            ? 'text-[#C8F53B]/90'
                            : 'text-[#778294]'
                        }`}
                      >
                        {effortTag
                          ? `${formatShortDate(dateKey)}·${effortTag}`
                          : dateBadge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SECTION 3: STATS, PERSONAL BESTS, ALL-TIME LOG & LOCAL BACKUP */}
      {activeSection === 'stats' && (
        <div className="space-y-5">
          {/* Cumulative Plank Duration Highlight + Personal Bests */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 rounded-3xl bg-[#14181F] border border-white/8 p-5 flex flex-col justify-between">
              <div>
                <p className="text-xs text-[#8E98A8]">累计有效平板支撑</p>
                <p className="font-timer text-4xl font-bold text-[#C8F53B] mt-1">
                  {formatClock(totalSeconds)}
                </p>
                <p className="text-xs text-[#8E98A8] mt-1 tabular-nums">
                  共 {records.length} 次平板计时 · 累计 {formatDurationShort(totalSeconds)}
                </p>
              </div>
              <div className="mt-4 pt-3.5 border-t border-white/8 flex items-center justify-between text-xs text-[#9AA5B4]">
                <span>综合力量覆盖动作</span>
                <span className="font-semibold text-[#38BDF8] tabular-nums">
                  {exercisePBs.length} 项 · {totalStrengthSets} 组
                </span>
              </div>
            </div>

            {/* Last 7 Days Dual Activity Chart */}
            <div className="lg:col-span-8 rounded-3xl bg-[#14181F] border border-white/8 p-5">
              <div className="mb-4">
                <h2 className="text-base font-bold text-[#F4F6F8]">近 7 天综合活跃度</h2>
                <p className="text-xs text-[#8E98A8] mt-0.5">
                  绿柱 = 平板支撑秒数 · 蓝柱 = 公园力量组数（点某天直达日历）
                </p>
              </div>

              <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-36 pt-3">
                {last7Days.map((day) => {
                  const plankPct =
                    day.totalSec > 0
                      ? Math.max(12, Math.round((day.totalSec / maxChartSec) * 100))
                      : 4;
                  const strengthPct =
                    day.strengthSets > 0
                      ? Math.max(12, Math.round((day.strengthSets / maxChartSets) * 100))
                      : 4;

                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      onClick={() => jumpToDateInCalendar(day.dateKey)}
                      className="flex flex-col items-center h-full justify-end group"
                    >
                      <span className="text-[10px] text-[#8E98A8] tabular-nums mb-1 h-4 whitespace-nowrap">
                        {day.totalSec > 0 ? `${day.totalSec}s` : ''}
                        {day.totalSec > 0 && day.strengthSets > 0 ? '/' : ''}
                        {day.strengthSets > 0 ? `${day.strengthSets}组` : ''}
                      </span>
                      <div className="w-full max-w-[36px] flex-1 flex items-end justify-center gap-1">
                        <div
                          className={`flex-1 rounded-t-md transition-all duration-300 ${
                            day.totalSec > 0
                              ? day.isToday
                                ? 'bg-[#C8F53B]'
                                : 'bg-[#C8F53B]/60 group-hover:bg-[#C8F53B]'
                              : 'bg-white/6'
                          }`}
                          style={{ height: `${plankPct}%` }}
                        />
                        <div
                          className={`flex-1 rounded-t-md transition-all duration-300 ${
                            day.strengthSets > 0
                              ? day.isToday
                                ? 'bg-[#38BDF8]'
                                : 'bg-[#38BDF8]/60 group-hover:bg-[#38BDF8]'
                              : 'bg-white/6'
                          }`}
                          style={{ height: `${strengthPct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[11px] mt-1.5 tabular-nums ${
                          day.isToday
                            ? 'text-[#C8F53B] font-semibold'
                            : 'text-[#8E98A8] group-hover:text-white'
                        }`}
                      >
                        {day.isToday ? '今天' : day.weekdayLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Earliest vs Latest Physique Transformation Comparison Wall */}
          {chronologicalPhotos.length >= 2 && (
            <section className="rounded-3xl bg-[#14181F] border border-white/8 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#F4F6F8] flex items-center gap-2">
                    <Camera className="w-4 h-4 text-[#A78BFA]" />
                    <span>身材变化对比（首次 vs 最新）</span>
                  </h2>
                  <p className="text-xs text-[#8E98A8] mt-0.5 tabular-nums">
                    已存档 {chronologicalPhotos.length} 张身材照 · 跨度{' '}
                    {chronologicalPhotos[0].dateKey} →{' '}
                    {chronologicalPhotos[chronologicalPhotos.length - 1].dateKey}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openGeminiReport('all')}
                  className="min-h-10 px-3.5 rounded-xl bg-[#A78BFA]/15 border border-[#A78BFA]/40 text-[#A78BFA] hover:bg-[#A78BFA] hover:text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap self-start sm:self-auto"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>打包照片让 Gemini 评估成效</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    tag: '早期基准',
                    photo: chronologicalPhotos[0],
                  },
                  {
                    tag: '最新状态',
                    photo: chronologicalPhotos[chronologicalPhotos.length - 1],
                  },
                ].map(({ tag, photo }) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setLightboxPhotoId(photo.id)}
                    className="rounded-2xl overflow-hidden bg-[#0F1319] border border-white/10 text-left group"
                  >
                    <div className="aspect-[3/4] bg-[#0B0D10] overflow-hidden">
                      <img
                        src={photo.dataUrl}
                        alt={`${tag}身材照 ${photo.dateKey}`}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                      />
                    </div>
                    <div className="p-2.5">
                      <p className="text-[11px] font-bold text-[#A78BFA]">{tag}</p>
                      <p className="text-xs font-semibold text-[#F4F6F8] tabular-nums mt-0.5">
                        {photo.dateKey}
                        {dailyWeights[photo.dateKey] && (
                          <span className="ml-1.5 text-[#34D399]">
                            {dailyWeights[photo.dateKey].weightKg} kg
                          </span>
                        )}
                      </p>
                      {photo.note && (
                        <p className="text-[11px] text-[#8E98A8] truncate mt-0.5">
                          {photo.note}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Exercise Personal Bests */}
          {exercisePBs.length > 0 && (
            <section className="rounded-3xl bg-[#14181F] border border-white/8 p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#F4F6F8] flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#C8F53B]" />
                  <span>公园与徒手单项个人最佳</span>
                </h2>
                <p className="text-xs text-[#8E98A8] mt-0.5">
                  自动追踪每个动作的单组最高表现与累计组数
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {exercisePBs.slice(0, 8).map((pb) => (
                  <div
                    key={pb.exerciseId}
                    className="rounded-2xl bg-[#0F1319] border border-white/6 p-3.5"
                  >
                    <p className="text-xs font-semibold text-[#D3DCE6] truncate">
                      {pb.exerciseName}
                    </p>
                    <p className="font-timer text-2xl font-bold text-[#C8F53B] mt-1 tabular-nums leading-none">
                      {pb.bestValue}
                      <span className="text-xs font-sans font-normal text-[#8E98A8] ml-1">
                        {pb.unit}/组
                      </span>
                    </p>
                    <p className="text-[11px] text-[#8E98A8] mt-1.5 tabular-nums truncate">
                      {pb.weightLabel ? `${pb.weightLabel.split(' ')[0]} · ` : ''}
                      累计 {pb.totalSets} 组
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Filterable All-Time Workout Feed */}
          <section className="rounded-3xl bg-[#14181F] border border-white/8 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-bold text-[#F4F6F8]">全部历史训练流水</h2>

              <div
                role="tablist"
                aria-label="按训练类型筛选记录"
                className="flex items-center gap-1 p-1 rounded-xl bg-[#0B0D10] border border-white/6 overflow-x-auto"
              >
                {(
                  [
                    { key: 'all', label: '全部记录' },
                    { key: 'plank', label: '平板支撑' },
                    { key: 'strength', label: '公园综合' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={logFilter === tab.key}
                    onClick={() => setLogFilter(tab.key)}
                    className={`min-h-9 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      logFilter === tab.key
                        ? 'bg-[#1C222B] text-[#F4F6F8] font-semibold'
                        : 'text-[#8E98A8] hover:text-[#D3DCE6]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {unifiedFeed.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#D3DCE6]">该分类下暂无训练记录</p>
                <div className="mt-4 flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onGoTrain('plank')}
                    className="min-h-11 px-4 rounded-xl bg-[#C8F53B] text-[#0B0D10] font-bold text-xs inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>平板计时</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onGoTrain('strength')}
                    className="min-h-11 px-4 rounded-xl bg-[#1C222B] text-[#F4F6F8] font-semibold text-xs inline-flex items-center gap-1.5"
                  >
                    <Dumbbell className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>公园快记</span>
                  </button>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-white/8">
                {unifiedFeed.map((entry) => {
                  if (entry.kind === 'plank') {
                    const { rec } = entry;
                    const dt = new Date(rec.timestamp);
                    const timeStr = `${rec.dateKey} ${String(dt.getHours()).padStart(
                      2,
                      '0'
                    )}:${String(dt.getMinutes()).padStart(2, '0')}`;
                    return (
                      <li
                        key={rec.id}
                        className="py-3.5 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => jumpToDateInCalendar(rec.dateKey)}
                          className="flex items-start gap-3 min-w-0 text-left group"
                        >
                          <span className="mt-0.5 w-8 h-8 rounded-xl bg-[#C8F53B]/12 text-[#C8F53B] flex items-center justify-center shrink-0">
                            <Timer className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F4F6F8] group-hover:text-[#C8F53B] transition-colors truncate">
                              {rec.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8E98A8] mt-1 tabular-nums">
                              <span>{getModeLabel(rec.mode)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{getEffortLabel(rec.effort)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{timeStr}</span>
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <p className="font-timer text-2xl font-bold text-[#C8F53B] leading-none">
                              {formatClock(rec.totalDurationSec)}
                            </p>
                            <p className="text-[11px] text-[#8E98A8] mt-0.5 tabular-nums">
                              {rec.totalDurationSec} 秒
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec.id)}
                            aria-label={`删除 ${rec.title} 记录`}
                            className="min-h-11 min-w-11 rounded-xl text-[#8E98A8] hover:text-[#F25F5C] hover:bg-[#F25F5C]/10 flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  }

                  const { log } = entry;
                  const unit = log.metricType === 'duration' ? '秒' : '次';
                  const totalVal = log.sets.reduce(
                    (s, st) => s + (st.reps ?? st.durationSec ?? 0),
                    0
                  );
                  const firstWeight = log.sets.find((s) => s.weightLabel)?.weightLabel;
                  return (
                    <li
                      key={log.id}
                      className="py-3.5 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => jumpToDateInCalendar(log.dateKey)}
                        className="flex items-start gap-3 min-w-0 text-left group"
                      >
                        <span className="mt-0.5 w-8 h-8 rounded-xl bg-[#38BDF8]/12 text-[#38BDF8] flex items-center justify-center shrink-0">
                          <Dumbbell className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#F4F6F8] group-hover:text-[#38BDF8] transition-colors truncate">
                            {log.exerciseName}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8E98A8] mt-1 tabular-nums">
                            <span>{log.dateKey}</span>
                            {firstWeight && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#38BDF8]">
                                  {firstWeight.split(' ')[0]}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>
                              每组：
                              {log.sets
                                .map((s) => `${s.reps ?? s.durationSec}`)
                                .join(' / ')}
                              {unit}
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <p className="font-timer text-2xl font-bold text-[#38BDF8] leading-none tabular-nums">
                            {log.sets.length}
                            <span className="text-xs font-sans font-normal text-[#8E98A8] ml-0.5">
                              组
                            </span>
                          </p>
                          <p className="text-[11px] text-[#8E98A8] mt-0.5 tabular-nums">
                            共 {totalVal}
                            {unit}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onDeleteStrengthLog(log.id)}
                          aria-label={`删除 ${log.exerciseName} 记录`}
                          className="min-h-11 min-w-11 rounded-xl text-[#8E98A8] hover:text-[#F25F5C] hover:bg-[#F25F5C]/10 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Local Data Backup, Restore & Reset Utility */}
          <section className="rounded-2xl bg-[#14181F] border border-white/8 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#F4F6F8]">
                  本地离线数据备份与管理
                </p>
                <p className="text-xs text-[#8E98A8] mt-0.5">
                  导出 JSON 备份文件，换机或重装 APK 时一键无损恢复全部日历与 30 天记录
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="min-h-11 px-3.5 rounded-xl bg-[#1C222B] hover:bg-[#252D39] text-xs font-semibold text-[#F4F6F8] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#C8F53B]" />
                  <span>导出备份</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-11 px-3.5 rounded-xl bg-[#1C222B] hover:bg-[#252D39] text-xs font-semibold text-[#F4F6F8] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>导入恢复</span>
                </button>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="min-h-11 px-3.5 rounded-xl bg-[#0F1319] border border-white/8 text-xs font-medium text-[#F25F5C] hover:bg-[#F25F5C]/10 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>清空数据</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-11 px-3 rounded-xl bg-[#1C222B] text-xs font-medium text-[#D3DCE6]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onResetAllData();
                        setConfirmReset(false);
                      }}
                      className="min-h-11 px-3.5 rounded-xl bg-[#F25F5C] text-white text-xs font-semibold"
                    >
                      确认清空
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
      {/* Offline Gemini Pro Training Report & Physique Photo Resource Pack Sheet */}
      <GeminiReportSheet
        open={geminiSheetOpen}
        initialRange={geminiInitialRange}
        selectedDateKey={selectedDateKey}
        records={records}
        strengthLogs={strengthLogs}
        bodyPhotos={bodyPhotos}
        dailyWeights={dailyWeights}
        challengeDays={challengeDays}
        challengeProgress={challengeProgress}
        calibration={calibration}
        exercisePBs={exercisePBs}
        personalBestSec={personalBestSec}
        streakDays={streakDays}
        onClose={() => setGeminiSheetOpen(false)}
      />

      {/* Live Camera Capture Modal for Body & Weighing Scale Photos */}
      <BodyPhotoCameraModal
        open={cameraModalOpen}
        dateLabel={formatChineseDate(selectedDateKey)}
        onClose={() => setCameraModalOpen(false)}
        onCaptureComplete={(files) => {
          setCameraModalOpen(false);
          void processIncomingPhotos(files);
        }}
      />

      {/* Full-Screen Body Photo Lightbox Preview */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxPhotoId(null)}
        >
          <div
            className="w-full max-w-md space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 text-xs text-[#F4F6F8]">
              <div className="min-w-0 space-y-0.5">
                <p className="font-bold text-sm tabular-nums">
                  {formatChineseDate(lightboxPhoto.dateKey)}（{lightboxPhoto.dateKey}）
                </p>
                {dailyWeights[lightboxPhoto.dateKey] && (
                  <p className="text-[#34D399] font-semibold tabular-nums flex items-center gap-1">
                    <Scale className="w-3.5 h-3.5 shrink-0" />
                    <span>当日体重 {dailyWeights[lightboxPhoto.dateKey].weightKg} kg</span>
                  </p>
                )}
                {lightboxPhoto.note && (
                  <p className="text-[#A78BFA]">{lightboxPhoto.note}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhotoId(null)}
                aria-label="关闭大图"
                className="min-h-11 min-w-11 rounded-xl bg-[#1C222B] text-white flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden bg-[#0B0D10] border border-white/15 max-h-[75dvh] flex items-center justify-center">
              <img
                src={lightboxPhoto.dataUrl}
                alt={`${lightboxPhoto.dateKey} 打卡大图`}
                className="w-full max-h-[75dvh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
