import type {
  ChallengeCalibration,
  ChallengeDayProgress,
  ChallengeDaySpec,
  DailyWeightEntry,
  ExerciseSpec,
  GuidanceSettings,
  StoredAppState,
  StrengthLogEntry,
  WorkoutRecord,
} from '../types';
import { CHALLENGE_DAYS } from '../data/plankData';

const STORAGE_KEY = 'wenhe_plank_state_v1';

/** Per-user local cache key: the phone number is the unique user id. */
export function stateKeyFor(phone: string): string {
  return `wenhe_plank_state_v2:${phone}`;
}

export const DEFAULT_SETTINGS: GuidanceSettings = {
  voiceEnabled: true,
  voicePackId: 'local-sapi',
  breathGuideEnabled: true,
  breathSoundStyle: 'wave',
  soundEffectsEnabled: true,
  prepSeconds: 3,
  defaultMinimalMode: false,
};

export const DEFAULT_CHALLENGE_CALIBRATION: ChallengeCalibration = {
  baselineSec: 30,
  source: 'default',
  adaptiveFactor: 1,
};

export const DEFAULT_STATE: StoredAppState = {
  version: 3,
  records: [],
  challengeProgress: {},
  challengeCalibration: DEFAULT_CHALLENGE_CALIBRATION,
  completedPlanIds: [],
  settings: DEFAULT_SETTINGS,
  strengthLogs: [],
  customExercises: [],
  activeSplitId: 'park-upper-push-pull',
  dailyWeights: {},
};

function sanitizeDailyWeights(
  raw: unknown
): Record<string, DailyWeightEntry> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, DailyWeightEntry> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const item = v as Partial<DailyWeightEntry>;
    const weightKg = Number(item.weightKg);
    if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 300) continue;
    const dateKey = typeof item.dateKey === 'string' && item.dateKey ? item.dateKey : k;
    result[dateKey] = {
      dateKey,
      weightKg: Math.round(weightKg * 100) / 100,
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    };
  }
  return result;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n));
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  return dt;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateKey(dt);
}

export function formatShortDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function formatChineseDate(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  const week = WEEKDAY_CN[dt.getDay()];
  return `${dt.getMonth() + 1}月${dt.getDate()}日 · 周${week}`;
}

export function getRelativeDateLabel(dateKey: string, todayKey: string = getLocalDateKey()): string {
  if (dateKey === todayKey) return '今天';
  if (dateKey === addDaysToDateKey(todayKey, -1)) return '昨天';
  if (dateKey === addDaysToDateKey(todayKey, 1)) return '明天';
  return formatShortDate(dateKey);
}

export function loadStoredState(phone?: string): StoredAppState {
  try {
    const key = phone ? stateKeyFor(phone) : STORAGE_KEY;
    const raw = window.localStorage.getItem(key);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StoredAppState>;
    return hydrateStoredState(parsed);
  } catch {
    return DEFAULT_STATE;
  }
}

/**
 * Normalise any partial / legacy / server-stored state object into a complete
 * StoredAppState (fills defaults, backfills effort, migrates voice pack).
 */
export function hydrateStoredState(
  parsed: Partial<StoredAppState> | null | undefined
): StoredAppState {
  try {
    if (!parsed || typeof parsed !== 'object') return DEFAULT_STATE;

    const records = Array.isArray(parsed.records) ? parsed.records : [];
    const pb = computePersonalBest(records);

    let challengeCalibration: ChallengeCalibration = DEFAULT_CHALLENGE_CALIBRATION;
    if (
      parsed.challengeCalibration &&
      typeof parsed.challengeCalibration === 'object' &&
      typeof parsed.challengeCalibration.baselineSec === 'number'
    ) {
      challengeCalibration = {
        ...DEFAULT_CHALLENGE_CALIBRATION,
        ...parsed.challengeCalibration,
      };
    } else if (pb >= 15) {
      challengeCalibration = {
        baselineSec: Math.min(240, pb),
        source: 'pb',
        adaptiveFactor: 1,
        lastAdaptationNote: '已自动匹配你的历史个人最佳纪录',
      };
    }

    // Backfill effort onto existing challengeProgress entries from matching records if missing
    const rawProgress =
      parsed.challengeProgress && typeof parsed.challengeProgress === 'object'
        ? (parsed.challengeProgress as Record<number, ChallengeDayProgress>)
        : {};
    const challengeProgress: Record<number, ChallengeDayProgress> = {};
    for (const [k, entry] of Object.entries(rawProgress)) {
      const dayNum = Number(k);
      if (!entry || Number.isNaN(dayNum)) continue;
      let effort = entry.effort;
      if (!effort) {
        const matchRec = records.find(
          (r) => r.challengeDay === dayNum && r.dateKey === entry.dateKey
        );
        if (matchRec) effort = matchRec.effort;
      }
      challengeProgress[dayNum] = {
        ...entry,
        effort,
      };
    }

    const strengthLogs: StrengthLogEntry[] = Array.isArray(parsed.strengthLogs)
      ? parsed.strengthLogs
      : [];
    const customExercises: ExerciseSpec[] = Array.isArray(parsed.customExercises)
      ? parsed.customExercises
      : [];

    const mergedSettings: GuidanceSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings && typeof parsed.settings === 'object'
        ? parsed.settings
        : {}),
    };
    if (
      (parsed.version ?? 1) < 3 &&
      (!mergedSettings.voicePackId ||
        mergedSettings.voicePackId === 'female-energetic')
    ) {
      mergedSettings.voicePackId = 'local-sapi';
    }
    // One-time migration: previously everyone was on the old default
    // 'zhixia-gentle' (48 clips, no live-coach lines).  Switch to the complete
    // local-SAPI pack once so the whole video-coach flow uses one voice.
    if (mergedSettings.voicePackId === 'zhixia-gentle') {
      try {
        const MIGRATION_KEY = 'wenhe_voice_pack_local_sapi_v1';
        if (window.localStorage.getItem(MIGRATION_KEY) !== '1') {
          mergedSettings.voicePackId = 'local-sapi';
          window.localStorage.setItem(MIGRATION_KEY, '1');
        }
      } catch {
        // ignore storage errors
      }
    }

    return {
      version: 3,
      records,
      challengeProgress,
      challengeCalibration,
      completedPlanIds: Array.isArray(parsed.completedPlanIds)
        ? parsed.completedPlanIds
        : [],
      settings: mergedSettings,
      strengthLogs,
      customExercises,
      activeSplitId:
        typeof parsed.activeSplitId === 'string' || parsed.activeSplitId === null
          ? parsed.activeSplitId
          : DEFAULT_STATE.activeSplitId,
      dailyWeights: sanitizeDailyWeights(parsed.dailyWeights),
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function saveStoredState(state: StoredAppState, phone?: string): void {
  try {
    const key = phone ? stateKeyFor(phone) : STORAGE_KEY;
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Gracefully ignore storage quota / private mode errors
  }
}

export function parseImportedState(rawJson: string): StoredAppState | null {
  try {
    const parsed = JSON.parse(rawJson) as Partial<StoredAppState>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.records) && !Array.isArray(parsed.strengthLogs)) {
      return null;
    }
    return {
      version: 2,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      challengeProgress:
        parsed.challengeProgress && typeof parsed.challengeProgress === 'object'
          ? (parsed.challengeProgress as Record<number, ChallengeDayProgress>)
          : {},
      challengeCalibration: {
        ...DEFAULT_CHALLENGE_CALIBRATION,
        ...(parsed.challengeCalibration ?? {}),
      },
      completedPlanIds: Array.isArray(parsed.completedPlanIds)
        ? parsed.completedPlanIds
        : [],
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
      },
      strengthLogs: Array.isArray(parsed.strengthLogs) ? parsed.strengthLogs : [],
      customExercises: Array.isArray(parsed.customExercises)
        ? parsed.customExercises
        : [],
      activeSplitId:
        typeof parsed.activeSplitId === 'string' || parsed.activeSplitId === null
          ? parsed.activeSplitId
          : DEFAULT_STATE.activeSplitId,
      dailyWeights: sanitizeDailyWeights(parsed.dailyWeights),
    };
  } catch {
    return null;
  }
}

export function computePersonalBest(records: WorkoutRecord[]): number {
  return records.reduce((max, rec) => Math.max(max, rec.totalDurationSec), 0);
}

export function computeTotalSeconds(records: WorkoutRecord[]): number {
  return records.reduce((sum, rec) => sum + rec.totalDurationSec, 0);
}

export function computeTodaySeconds(records: WorkoutRecord[]): number {
  const today = getLocalDateKey();
  return records
    .filter((rec) => rec.dateKey === today)
    .reduce((sum, rec) => sum + rec.totalDurationSec, 0);
}

export function computeTodayStrengthSets(strengthLogs: StrengthLogEntry[]): number {
  const today = getLocalDateKey();
  return strengthLogs
    .filter((log) => log.dateKey === today)
    .reduce((sum, log) => sum + log.sets.length, 0);
}

export function computeTotalStrengthSets(strengthLogs: StrengthLogEntry[]): number {
  return strengthLogs.reduce((sum, log) => sum + log.sets.length, 0);
}

export function computeCurrentStreak(
  records: WorkoutRecord[],
  challengeProgress: Record<number, ChallengeDayProgress>,
  strengthLogs: StrengthLogEntry[] = []
): number {
  const activeDates = new Set<string>();
  for (const rec of records) {
    if (rec.dateKey) activeDates.add(rec.dateKey);
  }
  for (const entry of Object.values(challengeProgress)) {
    if (entry?.dateKey) activeDates.add(entry.dateKey);
  }
  for (const log of strengthLogs) {
    if (log.dateKey && log.sets.length > 0) activeDates.add(log.dateKey);
  }
  if (activeDates.size === 0) return 0;

  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  const todayKey = getLocalDateKey(cursor);

  // If not yet trained today, allow streak counting from yesterday
  if (!activeDates.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDates.has(getLocalDateKey(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (activeDates.has(getLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export interface DailyChartPoint {
  dateKey: string;
  weekdayLabel: string;
  dayNum: string;
  totalSec: number;
  strengthSets: number;
  isToday: boolean;
}

const WEEKDAY_CN = ['日', '一', '二', '三', '四', '五', '六'];

export function computeLast7Days(
  records: WorkoutRecord[],
  strengthLogs: StrengthLogEntry[] = []
): DailyChartPoint[] {
  const todayKey = getLocalDateKey();
  const secByDate = new Map<string, number>();
  for (const rec of records) {
    secByDate.set(rec.dateKey, (secByDate.get(rec.dateKey) ?? 0) + rec.totalDurationSec);
  }
  const setsByDate = new Map<string, number>();
  for (const log of strengthLogs) {
    setsByDate.set(log.dateKey, (setsByDate.get(log.dateKey) ?? 0) + log.sets.length);
  }

  const points: DailyChartPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = getLocalDateKey(d);
    points.push({
      dateKey: key,
      weekdayLabel: `周${WEEKDAY_CN[d.getDay()]}`,
      dayNum: String(d.getDate()),
      totalSec: secByDate.get(key) ?? 0,
      strengthSets: setsByDate.get(key) ?? 0,
      isToday: key === todayKey,
    });
  }
  return points;
}

export function getNextChallengeDay(
  challengeProgress: Record<number, ChallengeDayProgress>,
  days: ChallengeDaySpec[] = CHALLENGE_DAYS
): number {
  for (const spec of days) {
    if (!challengeProgress[spec.day]) {
      return spec.day;
    }
  }
  return 30;
}

export interface ScheduledChallengeDay {
  spec: ChallengeDaySpec;
  dateKey: string;
  isCompleted: boolean;
  isProjected: boolean;
  isTodayTarget: boolean;
  progress?: ChallengeDayProgress;
}

/**
 * Maps each of the 30 days to a real calendar date:
 * - Completed days display their actual recorded completion dateKey.
 * - Incomplete days auto-shift smoothly from today (or tomorrow if a challenge day
 *   was already completed today) so missed days never mark the user as "failed".
 */
export function computeChallengeDateSchedule(
  days: ChallengeDaySpec[],
  challengeProgress: Record<number, ChallengeDayProgress>,
  todayKey: string = getLocalDateKey()
): ScheduledChallengeDay[] {
  const completedToday = Object.values(challengeProgress).some(
    (p) => p?.dateKey === todayKey
  );
  let pendingOffset = completedToday ? 1 : 0;

  return days.map((spec) => {
    const progress = challengeProgress[spec.day];
    if (progress && progress.dateKey) {
      return {
        spec,
        dateKey: progress.dateKey,
        isCompleted: true,
        isProjected: false,
        isTodayTarget: false,
        progress,
      };
    }

    const projectedDate = addDaysToDateKey(todayKey, pendingOffset);
    const isTodayTarget = pendingOffset === 0;
    pendingOffset += 1;

    return {
      spec,
      dateKey: projectedDate,
      isCompleted: false,
      isProjected: true,
      isTodayTarget,
    };
  });
}

export interface ExercisePB {
  exerciseId: string;
  exerciseName: string;
  unit: string;
  bestValue: number;
  weightLabel?: string;
  totalSets: number;
  lastDateKey: string;
}

export function computeExercisePBs(strengthLogs: StrengthLogEntry[]): ExercisePB[] {
  const map = new Map<string, ExercisePB>();
  for (const log of strengthLogs) {
    for (const s of log.sets) {
      const val = log.metricType === 'duration' ? (s.durationSec ?? 0) : (s.reps ?? 0);
      const unit = log.metricType === 'duration' ? '秒' : '次';
      const existing = map.get(log.exerciseId);
      if (!existing) {
        map.set(log.exerciseId, {
          exerciseId: log.exerciseId,
          exerciseName: log.exerciseName,
          unit,
          bestValue: val,
          weightLabel: s.weightLabel,
          totalSets: 1,
          lastDateKey: log.dateKey,
        });
      } else {
        existing.totalSets += 1;
        if (val > existing.bestValue) {
          existing.bestValue = val;
          existing.weightLabel = s.weightLabel ?? existing.weightLabel;
        }
        if (log.dateKey > existing.lastDateKey) {
          existing.lastDateKey = log.dateKey;
        }
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalSets - a.totalSets);
}
