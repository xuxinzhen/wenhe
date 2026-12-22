import type {
  ChallengeDaySpec,
  ExerciseSpec,
  StrengthLogEntry,
  WorkoutRecord,
} from '../types';
import {
  BUILTIN_EXERCISES,
  findExerciseById,
} from '../data/parkWorkoutData';
import { formatDurationShort } from '../data/plankData';
import { getLocalDateKey, parseDateKey } from './storage';

export type ParkThemeKey = 'upper_bars' | 'lower_barbell' | 'agility_explosive';

export interface ParkThemeMeta {
  key: ParkThemeKey;
  title: string;
  shortTitle: string;
  focus: string;
  estimatedMinutes: number;
  items: Array<{
    exerciseId: string;
    baseSets: number;
    baseValue: number;
    restSec: number;
  }>;
}

export const PARK_THEMES: Record<ParkThemeKey, ParkThemeMeta> = {
  upper_bars: {
    key: 'upper_bars',
    title: '单双杠上肢推拉日',
    shortTitle: '上肢单双杠',
    focus: '卷身上 · 引体向上 · 双杠摆动/臂屈伸',
    estimatedMinutes: 25,
    items: [
      { exerciseId: 'bar-pullover', baseSets: 3, baseValue: 3, restSec: 90 },
      { exerciseId: 'pullup', baseSets: 4, baseValue: 6, restSec: 90 },
      { exerciseId: 'pbar-swing', baseSets: 3, baseValue: 5, restSec: 60 },
      { exerciseId: 'dips', baseSets: 4, baseValue: 8, restSec: 90 },
    ],
  },
  lower_barbell: {
    key: 'lower_barbell',
    title: '100斤竖轨杠铃下肢日',
    shortTitle: '竖轨杠铃练腿',
    focus: '40斤热身 · 100斤深蹲 · 100斤提踵 · 压腿',
    estimatedMinutes: 28,
    items: [
      { exerciseId: 'barbell-40-warmup', baseSets: 2, baseValue: 12, restSec: 60 },
      { exerciseId: 'barbell-squat-100', baseSets: 4, baseValue: 10, restSec: 120 },
      { exerciseId: 'barbell-calf-100', baseSets: 4, baseValue: 15, restSec: 60 },
      { exerciseId: 'leg-stretch', baseSets: 2, baseValue: 60, restSec: 30 },
    ],
  },
  agility_explosive: {
    key: 'agility_explosive',
    title: '蓝垫技巧与下肢爆发日',
    shortTitle: '蓝垫技巧爆发',
    focus: '侧手翻/滚翻 · 徒手深蹲 · 蹲跳/蛙跳 · 压腿',
    estimatedMinutes: 24,
    items: [
      { exerciseId: 'mat-tumbling', baseSets: 3, baseValue: 5, restSec: 60 },
      { exerciseId: 'bodyweight-squat', baseSets: 3, baseValue: 20, restSec: 45 },
      { exerciseId: 'jump-squat', baseSets: 3, baseValue: 10, restSec: 90 },
      { exerciseId: 'frog-jump', baseSets: 3, baseValue: 8, restSec: 90 },
      { exerciseId: 'leg-stretch', baseSets: 2, baseValue: 60, restSec: 30 },
    ],
  },
};

export const PARK_THEME_ORDER: ParkThemeKey[] = [
  'upper_bars',
  'lower_barbell',
  'agility_explosive',
];

const UPPER_BAR_IDS = new Set(['pullup', 'bar-pullover', 'dips', 'pbar-swing']);
const LOWER_BARBELL_IDS = new Set([
  'barbell-40-warmup',
  'barbell-squat-100',
  'barbell-calf-100',
]);
const AGILITY_IDS = new Set([
  'mat-tumbling',
  'bodyweight-squat',
  'jump-squat',
  'frog-jump',
]);

export const HOME_TRIO_EXERCISE_IDS = new Set(['pushup', 'wall-crunch']);

export interface RecommendedParkItem {
  exercise: ExerciseSpec;
  targetSets: number;
  targetValue: number;
  restSec: number;
  progressionHint: string;
  todaySetsDone: number;
  todayLog?: StrengthLogEntry;
}

export interface EveningHomePrescription {
  pushupExercise: ExerciseSpec;
  pushupSets: number;
  pushupReps: number;
  pushupHint: string;
  pushupDoneSets: number;

  crunchExercise: ExerciseSpec;
  crunchSets: number;
  crunchReps: number;
  crunchHint: string;
  crunchDoneSets: number;

  plankDaySpec: ChallengeDaySpec;
  plankTargetSec: number;
  plankDoneSecToday: number;
  plankDoneToday: boolean;

  reason: string;
  allCompletedToday: boolean;
  completedModulesCount: number;
}

export interface DailyPrescription {
  todayKey: string;
  todayDisplay: string;
  weekdayLabel: string;
  isWeekend: boolean;
  yesterdaySummary: string;
  recommendedParkTheme: ParkThemeKey;
  activeParkTheme: ParkThemeKey;
  parkThemeTitle: string;
  parkThemeFocus: string;
  parkReason: string;
  parkItems: RecommendedParkItem[];
  parkCompletedExercisesCount: number;
  parkAllDoneToday: boolean;
  todayParkSetsTotal: number;
  eveningHome: EveningHomePrescription;
}

function getOffsetDateKey(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return getLocalDateKey(d);
}

function classifyDayParkTheme(logs: StrengthLogEntry[]): ParkThemeKey | null {
  let upper = 0;
  let lower = 0;
  let agility = 0;

  for (const log of logs) {
    if (UPPER_BAR_IDS.has(log.exerciseId)) upper += log.sets.length;
    else if (LOWER_BARBELL_IDS.has(log.exerciseId)) lower += log.sets.length;
    else if (AGILITY_IDS.has(log.exerciseId)) agility += log.sets.length;
  }

  const max = Math.max(upper, lower, agility);
  if (max === 0) return null;
  if (upper >= lower && upper >= agility) return 'upper_bars';
  if (lower >= upper && lower >= agility) return 'lower_barbell';
  return 'agility_explosive';
}

function findLastLogBeforeToday(
  strengthLogs: StrengthLogEntry[],
  exerciseId: string,
  todayKey: string
): StrengthLogEntry | undefined {
  let best: StrengthLogEntry | undefined;
  for (const log of strengthLogs) {
    if (log.exerciseId !== exerciseId) continue;
    if (log.dateKey >= todayKey) continue;
    if (!best || log.dateKey > best.dateKey || log.updatedAt > best.updatedAt) {
      best = log;
    }
  }
  return best;
}

function computeAdaptiveTarget(
  exercise: ExerciseSpec,
  baseSets: number,
  baseValue: number,
  lastLog?: StrengthLogEntry
): { targetSets: number; targetValue: number; hint: string } {
  if (!lastLog || lastLog.sets.length === 0) {
    return {
      targetSets: baseSets,
      targetValue: baseValue,
      hint: `基准目标 ${baseSets}组 × ${baseValue}${exercise.unit}`,
    };
  }

  const values = lastLog.sets.map((s) =>
    exercise.metricType === 'duration' ? s.durationSec ?? 0 : s.reps ?? 0
  );
  const avgVal = Math.max(
    1,
    Math.round(values.reduce((acc, v) => acc + v, 0) / values.length)
  );
  const setsDone = lastLog.sets.length;
  const maxBumpCap =
    exercise.metricType === 'duration'
      ? Math.max(baseValue * 2, 120)
      : Math.max(baseValue * 3, 45);

  if (setsDone >= baseSets && avgVal >= baseValue) {
    const increment =
      exercise.metricType === 'duration'
        ? 5
        : exercise.id === 'bar-pullover' ||
          exercise.id === 'pullup' ||
          exercise.id === 'dips' ||
          exercise.id === 'pbar-swing' ||
          exercise.id === 'barbell-squat-100' ||
          exercise.id === 'mat-tumbling'
        ? 1
        : 2;
    const nextVal = Math.min(maxBumpCap, avgVal + increment);
    return {
      targetSets: baseSets,
      targetValue: nextVal,
      hint: `上次完成 ${setsDone}组均${avgVal}${exercise.unit} → 今日微涨至 ${nextVal}${exercise.unit}`,
    };
  }

  if (setsDone >= baseSets && avgVal < baseValue) {
    const nextVal = Math.min(baseValue, avgVal + 1);
    return {
      targetSets: baseSets,
      targetValue: nextVal,
      hint: `上次 ${setsDone}组均${avgVal}${exercise.unit} → 今日稳步冲击 ${nextVal}${exercise.unit}`,
    };
  }

  // Fewer sets logged last time: hold average value and aim for full target sets
  const steadyVal = Math.max(1, avgVal);
  return {
    targetSets: baseSets,
    targetValue: steadyVal,
    hint: `上次练了 ${setsDone}组均${avgVal}${exercise.unit} → 今日补齐 ${baseSets}组`,
  };
}

export function computeDailyPrescription(params: {
  records: WorkoutRecord[];
  strengthLogs: StrengthLogEntry[];
  customExercises: ExerciseSpec[];
  nextChallengeDaySpec: ChallengeDaySpec;
  overrideParkTheme?: ParkThemeKey | null;
}): DailyPrescription {
  const {
    records,
    strengthLogs,
    customExercises,
    nextChallengeDaySpec,
    overrideParkTheme,
  } = params;

  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const yesterdayKey = getOffsetDateKey(-1);
  const dayOfWeek = now.getDay(); // 0 Sun .. 6 Sat
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const weekdayLabel = weekdayNames[dayOfWeek];
  const todayDisplay = `${now.getMonth() + 1}月${now.getDate()}日 · ${weekdayLabel}`;

  // 1. Inspect yesterday's actual logs
  const yesterdayStrength = strengthLogs.filter((l) => l.dateKey === yesterdayKey);
  const yesterdayPlanks = records.filter((r) => r.dateKey === yesterdayKey);
  const yesterdayPlankSec = yesterdayPlanks.reduce(
    (sum, r) => sum + r.totalDurationSec,
    0
  );
  const yesterdayTotalSets = yesterdayStrength.reduce(
    (sum, l) => sum + l.sets.length,
    0
  );
  const yesterdayParkTheme = classifyDayParkTheme(yesterdayStrength);

  let yesterdaySummary = '昨天暂无记录，今天体能饱满，按推荐节奏轻松起步。';
  if (yesterdayTotalSets > 0 || yesterdayPlankSec > 0) {
    const parts: string[] = [];
    if (yesterdayStrength.length > 0) {
      const topNames = yesterdayStrength
        .slice(0, 2)
        .map((l) => `${l.exerciseName.replace(/（.*?）/g, '')} ${l.sets.length}组`);
      parts.push(
        yesterdayStrength.length > 2
          ? `${topNames.join('、')}等共 ${yesterdayTotalSets} 组`
          : topNames.join('、')
      );
    }
    if (yesterdayPlankSec > 0) {
      parts.push(`平板 ${formatDurationShort(yesterdayPlankSec)}`);
    }
    yesterdaySummary = `昨天已完成：${parts.join(' + ')}。`;
  }

  // 2. Decide recommended park theme based on yesterday & recent 7-day history
  let recommendedParkTheme: ParkThemeKey = 'upper_bars';
  let parkReason = '';

  if (yesterdayParkTheme === 'upper_bars') {
    recommendedParkTheme = 'lower_barbell';
    parkReason =
      '昨天刚练过上肢单双杠，今天切换「100斤竖轨杠铃下肢」，让肩背充分恢复同时高效强腿。';
  } else if (yesterdayParkTheme === 'lower_barbell') {
    recommendedParkTheme = 'upper_bars';
    parkReason =
      '昨天刚练完竖轨杠铃下肢，今天轮换「上肢单双杠推拉」，上下肢错峰发力不撞车。';
  } else if (yesterdayParkTheme === 'agility_explosive') {
    recommendedParkTheme = 'upper_bars';
    parkReason =
      '昨天完成了蓝垫技巧与下肢爆发，今天主攻「上肢单双杠推拉」巩固上肢力量。';
  } else {
    // Yesterday had no park training; look back up to 7 days for the last park theme
    let lastRecentTheme: ParkThemeKey | null = null;
    let lastRecentDaysAgo = 0;
    for (let offset = -2; offset >= -7; offset--) {
      const k = getOffsetDateKey(offset);
      const dayLogs = strengthLogs.filter((l) => l.dateKey === k);
      const t = classifyDayParkTheme(dayLogs);
      if (t) {
        lastRecentTheme = t;
        lastRecentDaysAgo = Math.abs(offset);
        break;
      }
    }

    if (lastRecentTheme === 'upper_bars') {
      recommendedParkTheme = 'lower_barbell';
      parkReason = `${lastRecentDaysAgo} 天前练的是上肢单双杠，今天轮到「100斤竖轨杠铃下肢」保持均衡。`;
    } else if (lastRecentTheme === 'lower_barbell') {
      recommendedParkTheme = 'agility_explosive';
      parkReason = `${lastRecentDaysAgo} 天前练过竖轨杠铃腿部，今天安排「蓝垫技巧与下肢爆发」激活灵活与弹跳。`;
    } else if (lastRecentTheme === 'agility_explosive') {
      recommendedParkTheme = 'upper_bars';
      parkReason = `${lastRecentDaysAgo} 天前练的是蓝垫爆发，今天轮换「单双杠上肢推拉」强化核心与肩背。`;
    } else {
      // Fresh start: weekday-smart default
      if (dayOfWeek === 2 || dayOfWeek === 5) {
        recommendedParkTheme = 'lower_barbell';
      } else if (dayOfWeek === 3) {
        recommendedParkTheme = 'agility_explosive';
      } else {
        recommendedParkTheme = 'upper_bars';
      }
      parkReason =
        '工作日午间公园 25 分钟高效分化：今天先打好这组基础，明天起我会按你实际填表成绩自动轮换。';
    }
  }

  if (isWeekend) {
    parkReason =
      '周末不在单位也可安心休息，直接做晚间居家三件套；若去公园加练，已为你备好推荐清单。';
  }

  const activeParkTheme = overrideParkTheme ?? recommendedParkTheme;
  const themeMeta = PARK_THEMES[activeParkTheme];

  // Today's logs indexed by exerciseId
  const todayStrengthById = new Map<string, StrengthLogEntry>();
  for (const log of strengthLogs) {
    if (log.dateKey === todayKey) {
      todayStrengthById.set(log.exerciseId, log);
    }
  }

  const parkItems: RecommendedParkItem[] = themeMeta.items
    .map((item): RecommendedParkItem | null => {
      const ex = findExerciseById(item.exerciseId, customExercises);
      if (!ex) return null;
      const lastLog = findLastLogBeforeToday(strengthLogs, ex.id, todayKey);
      const adapted = computeAdaptiveTarget(
        ex,
        item.baseSets,
        item.baseValue,
        lastLog
      );
      const todayLog = todayStrengthById.get(ex.id);
      return {
        exercise: ex,
        targetSets: adapted.targetSets,
        targetValue: adapted.targetValue,
        restSec: item.restSec,
        progressionHint: adapted.hint,
        todaySetsDone: todayLog?.sets.length ?? 0,
        todayLog,
      };
    })
    .filter((v): v is RecommendedParkItem => v !== null);

  const parkCompletedExercisesCount = parkItems.filter(
    (i) => i.todaySetsDone >= i.targetSets
  ).length;
  const parkAllDoneToday =
    parkItems.length > 0 && parkCompletedExercisesCount === parkItems.length;

  const todayParkSetsTotal = strengthLogs
    .filter(
      (l) => l.dateKey === todayKey && !HOME_TRIO_EXERCISE_IDS.has(l.exerciseId)
    )
    .reduce((sum, l) => sum + l.sets.length, 0);

  // 3. Build Evening Home Yoga Mat Trio prescription
  const pushupExercise =
    findExerciseById('pushup', customExercises) ?? BUILTIN_EXERCISES[7];
  const crunchExercise =
    findExerciseById('wall-crunch', customExercises) ?? BUILTIN_EXERCISES[12];

  const lastPushup = findLastLogBeforeToday(strengthLogs, 'pushup', todayKey);
  const lastCrunch = findLastLogBeforeToday(
    strengthLogs,
    'wall-crunch',
    todayKey
  );

  // If today's park theme is upper_bars AND user already logged heavy bar dips/pullups today, keep evening pushups moderate
  const didHeavyUpperToday = strengthLogs.some(
    (l) => l.dateKey === todayKey && UPPER_BAR_IDS.has(l.exerciseId)
  );
  const basePushupSets = didHeavyUpperToday ? 2 : 3;
  const pushupAdapted = computeAdaptiveTarget(
    pushupExercise,
    basePushupSets,
    15,
    lastPushup
  );
  const crunchAdapted = computeAdaptiveTarget(
    crunchExercise,
    3,
    20,
    lastCrunch
  );

  const todayPushupLog = todayStrengthById.get('pushup');
  const todayCrunchLog = todayStrengthById.get('wall-crunch');
  const plankDoneSecToday = records
    .filter((r) => r.dateKey === todayKey)
    .reduce((sum, r) => sum + r.totalDurationSec, 0);

  const plankTargetSec = nextChallengeDaySpec.isRestDay
    ? 30
    : nextChallengeDaySpec.targetSec;
  const pushupDoneSets = todayPushupLog?.sets.length ?? 0;
  const crunchDoneSets = todayCrunchLog?.sets.length ?? 0;
  const plankDoneToday = plankDoneSecToday > 0;

  const completedModulesCount =
    (pushupDoneSets > 0 ? 1 : 0) +
    (crunchDoneSets > 0 ? 1 : 0) +
    (plankDoneToday ? 1 : 0);

  const eveningReason = didHeavyUpperToday
    ? '中午已练过上肢单双杠，今晚俯卧撑自动减为 2 组防过劳，卷腹与平板保持标准进阶。'
    : nextChallengeDaySpec.isRestDay
    ? '30 天平板今日为主动恢复日，晚间配合轻柔 30 秒平板激活与俯卧撑、靠墙摸腿。'
    : `手机放瑜伽垫旁一键跟练，音效节拍带节奏，练完 3 项自动写入 ${
        parseDateKey(todayKey).getMonth() + 1
      }月${parseDateKey(todayKey).getDate()}日日历。`;

  return {
    todayKey,
    todayDisplay,
    weekdayLabel,
    isWeekend,
    yesterdaySummary,
    recommendedParkTheme,
    activeParkTheme,
    parkThemeTitle: themeMeta.title,
    parkThemeFocus: themeMeta.focus,
    parkReason,
    parkItems,
    parkCompletedExercisesCount,
    parkAllDoneToday,
    todayParkSetsTotal,
    eveningHome: {
      pushupExercise,
      pushupSets: pushupAdapted.targetSets,
      pushupReps: pushupAdapted.targetValue,
      pushupHint: pushupAdapted.hint,
      pushupDoneSets,
      crunchExercise,
      crunchSets: crunchAdapted.targetSets,
      crunchReps: crunchAdapted.targetValue,
      crunchHint: crunchAdapted.hint,
      crunchDoneSets,
      plankDaySpec: nextChallengeDaySpec,
      plankTargetSec,
      plankDoneSecToday,
      plankDoneToday,
      reason: eveningReason,
      allCompletedToday: completedModulesCount === 3,
      completedModulesCount,
    },
  };
}
