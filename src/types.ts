export type ActiveTab = 'train' | 'calendar' | 'guide';

export type WorkoutMode = 'countdown' | 'free' | 'plan' | 'challenge';

export type TierLevel = 'beginner' | 'intermediate' | 'advanced';

export type PerceivedEffort = 'easy' | 'moderate' | 'hard';

export interface WorkoutStage {
  id: string;
  name: string;
  /** Target duration in seconds. Use 0 for free stopwatch (count-up). */
  durationSec: number;
  /** Rest duration in seconds after this stage (0 if last stage or no rest). */
  restAfterSec: number;
  focusCue: string;
}

export interface WorkoutSessionConfig {
  mode: WorkoutMode;
  title: string;
  subtitle?: string;
  stages: WorkoutStage[];
  planId?: string;
  challengeDay?: number;
  isBaselineTest?: boolean;
}

export interface WorkoutRecord {
  id: string;
  timestamp: number;
  dateKey: string; // YYYY-MM-DD local date
  mode: WorkoutMode;
  title: string;
  totalDurationSec: number;
  completedSets: number;
  effort: PerceivedEffort;
  challengeDay?: number;
  planId?: string;
}

export interface ChallengeDayProgress {
  completedAt: number;
  dateKey: string;
  durationSec: number;
  targetSec?: number;
  effort?: PerceivedEffort;
  note?: string;
}

export type BreathSoundStyle = 'wave' | 'zen' | 'rhythm';

export interface GuidanceSettings {
  voiceEnabled: boolean;
  voicePackId?: string;
  breathGuideEnabled: boolean;
  breathSoundStyle: BreathSoundStyle;
  soundEffectsEnabled: boolean;
  prepSeconds: 3 | 5;
  defaultMinimalMode: boolean;
}

export interface ChallengeCalibration {
  /** User's current standard plank max hold in seconds (15..240) */
  baselineSec: number;
  source: 'default' | 'test' | 'manual' | 'pb';
  /** Dynamic multiplier adjusted from recent perceived effort (0.75..1.35) */
  adaptiveFactor: number;
  lastAdaptationNote?: string;
  calibratedAt?: number;
}

/** Park & Home multi-exercise categories */
export type ExerciseCategory = 'bars' | 'barbell' | 'bodyweight' | 'mat';

export type ExerciseMetricType = 'reps' | 'weight_reps' | 'duration';

export type ExerciseDiagramKey =
  | 'pullup'
  | 'bar-pullover'
  | 'dips'
  | 'pbar-swing'
  | 'barbell-squat'
  | 'barbell-calf'
  | 'barbell-warmup'
  | 'pushup'
  | 'bodyweight-squat'
  | 'jump-squat'
  | 'frog-jump'
  | 'mat-tumbling'
  | 'wall-crunch'
  | 'leg-stretch';

export interface ExerciseSpec {
  id: string;
  name: string;
  shortName: string;
  category: ExerciseCategory;
  equipment: string;
  metricType: ExerciseMetricType;
  defaultWeightLabel?: string;
  defaultTargetSets: number;
  defaultTargetValue: number; // reps or seconds
  step: number;
  unit: string; // '次' | '秒'
  targetMuscles: string;
  breathingCue: string;
  steps: string[];
  commonMistake: string;
  mistakeFix: string;
  voiceCue: string;
  diagramKey?: ExerciseDiagramKey;
  formCue: string;
  safetyNote: string;
  isCustom?: boolean;
}

export interface ParkSplitItem {
  exerciseId: string;
  targetSets: number;
  targetValue: number;
  restSec: number;
  note?: string;
}

export interface ParkSplitPlan {
  id: string;
  title: string;
  tag: string;
  focus: string;
  estimatedMinutes: number;
  recommendedFreq: string;
  summary: string;
  items: ParkSplitItem[];
  includePlank?: boolean;
}

export interface StrengthSetEntry {
  id: string;
  reps?: number;
  durationSec?: number;
  weightLabel?: string;
  completedAt: number;
}

export interface StrengthLogEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD local date
  exerciseId: string;
  exerciseName: string;
  category: ExerciseCategory;
  metricType: ExerciseMetricType;
  sets: StrengthSetEntry[];
  updatedAt: number;
}

export interface DailyWeightEntry {
  dateKey: string; // YYYY-MM-DD local date
  weightKg: number;
  updatedAt: number;
}

export interface StoredAppState {
  version: number;
  records: WorkoutRecord[];
  challengeProgress: Record<number, ChallengeDayProgress>;
  challengeCalibration: ChallengeCalibration;
  completedPlanIds: string[];
  settings: GuidanceSettings;
  strengthLogs: StrengthLogEntry[];
  customExercises: ExerciseSpec[];
  activeSplitId: string | null;
  dailyWeights?: Record<string, DailyWeightEntry>;
}

export interface TrainingPlan {
  id: string;
  tier: TierLevel;
  title: string;
  summary: string;
  estimatedMinutes: number;
  totalWorkSec: number;
  stages: WorkoutStage[];
  tags: string[];
}

export interface ChallengeDaySpec {
  day: number;
  targetSec: number;
  isRestDay: boolean;
  title: string;
  tip: string;
}

export interface PostureMistake {
  id: string;
  title: string;
  shortTag: string;
  image?: string;
  svgType?: 'head-up' | 'shrug';
  symptom: string;
  risk: string;
  fix: string;
  voiceCue: string;
}

export interface BodyPhotoEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD local date
  createdAt: number;
  note?: string;
  /** Compressed JPEG data URL (data:image/jpeg;base64,...) */
  dataUrl: string;
  width: number;
  height: number;
}

