import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  Maximize,
  Minimize,
  UserRound,
} from 'lucide-react';
import type {
  ActiveTab,
  BodyPhotoEntry,
  ChallengeCalibration,
  ExerciseSpec,
  GuidanceSettings,
  PerceivedEffort,
  StoredAppState,
  StrengthLogEntry,
  StrengthSetEntry,
  WorkoutRecord,
  WorkoutSessionConfig,
} from './types';
import {
  formatDurationShort,
  generateAdaptiveChallengeDays,
} from './data/plankData';
import {
  DEFAULT_STATE,
  computeCurrentStreak,
  computeExercisePBs,
  computeLast7Days,
  computePersonalBest,
  computeTotalSeconds,
  computeTotalStrengthSets,
  getLocalDateKey,
  getNextChallengeDay,
  hydrateStoredState,
  loadStoredState,
  parseImportedState,
  saveStoredState,
} from './utils/storage';
import {
  fetchServerState,
  getAuth,
  putServerState,
  setAuth as saveAuth,
  type AuthInfo,
} from './api/server';
import { LoginView } from './components/LoginView';
import { BUILTIN_EXERCISES } from './data/parkWorkoutData';
import {
  clearAllBodyPhotos,
  compressImageFileToJpeg,
  deleteBodyPhoto,
  loadAllBodyPhotos,
  saveBodyPhoto,
} from './utils/photoStore';
import { TrainView } from './components/TrainView';
import { CalendarHubView } from './components/CalendarHubView';
import { GuideView } from './components/GuideView';
import { ActiveWorkoutOverlay } from './components/ActiveWorkoutOverlay';
import {
  HomeGuidedWorkoutOverlay,
  type HomeGuidedConfig,
  type HomeGuidedWorkoutResult,
} from './components/HomeGuidedWorkoutOverlay';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { DEFAULT_VOICE_PACK_ID } from './data/voicePacks';
import { voicePackPlayer } from './utils/voicePackPlayer';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof CalendarCheck;
}> = [
  { id: 'train', label: '今日', icon: CalendarCheck },
  { id: 'calendar', label: '日历', icon: CalendarDays },
  { id: 'guide', label: '姿势', icon: BookOpen },
];

type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline';

export default function App() {
  const [auth, setAuth] = useState<AuthInfo | null>(() => getAuth());
  const [appState, setAppState] = useState<StoredAppState>(() => {
    const a = getAuth();
    return a ? loadStoredState(a.phone) : DEFAULT_STATE;
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const hydratedRef = useRef(false);
  const appStateRef = useRef(appState);
  appStateRef.current = appState;
  const saveTimerRef = useRef<number | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('train');
  const [focusExerciseId, setFocusExerciseId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<WorkoutSessionConfig | null>(null);
  const [activeHomeGuided, setActiveHomeGuided] = useState<HomeGuidedConfig | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bodyPhotos, setBodyPhotos] = useState<BodyPhotoEntry[]>([]);

  useEffect(() => {
    void loadAllBodyPhotos().then(setBodyPhotos);
    void voicePackPlayer.ensureCustomPacksLoaded();
  }, []);

  useEffect(() => {
    voicePackPlayer.setActivePackId(
      appState.settings.voicePackId || DEFAULT_VOICE_PACK_ID
    );
  }, [appState.settings.voicePackId]);

  const isNativeApp = Capacitor.isNativePlatform();
  const canFullscreen =
    !isNativeApp &&
    typeof document !== 'undefined' &&
    Boolean(document.documentElement?.requestFullscreen);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen
    }
  };

  // ---- Per-user state: server is the source of truth, localStorage is cache --
  useEffect(() => {
    if (!auth) {
      hydratedRef.current = false;
      return;
    }
    let cancelled = false;
    hydratedRef.current = false;
    setSyncStatus('syncing');
    (async () => {
      try {
        const res = await fetchServerState(auth);
        if (cancelled) return;
        if (res.state) {
          setAppState(hydrateStoredState(res.state as Partial<StoredAppState>));
          setSyncStatus('synced');
        } else {
          // First login for this phone on this server: seed with local cache
          const local = loadStoredState(auth.phone);
          setAppState(local);
          try {
            await putServerState(auth, local);
            if (!cancelled) setSyncStatus('synced');
          } catch {
            if (!cancelled) setSyncStatus('offline');
          }
        }
      } catch {
        if (cancelled) return;
        setAppState(loadStoredState(auth.phone));
        setSyncStatus('offline');
      } finally {
        if (!cancelled) hydratedRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth]);

  // Persist every change locally right away + debounce-push to the server
  useEffect(() => {
    if (!auth) return;
    saveStoredState(appState, auth.phone);
    if (!hydratedRef.current) return;
    setSyncStatus('syncing');
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null;
      try {
        await putServerState(auth, appStateRef.current);
        setSyncStatus('synced');
      } catch {
        setSyncStatus('offline');
      }
    }, 650);
  }, [appState, auth]);

  // Best-effort flush when the app is sent to background / closed
  useEffect(() => {
    if (!auth) return;
    const flush = () => {
      if (!hydratedRef.current) return;
      try {
        void putServerState(auth, appStateRef.current, true);
      } catch {
        // ignore
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [auth]);

  const handleLoggedIn = (a: AuthInfo) => {
    saveAuth(a);
    hydratedRef.current = false;
    setAppState(loadStoredState(a.phone));
    setSyncStatus('syncing');
    setAuth(a);
  };

  const handleLogout = () => {
    if (auth && hydratedRef.current) {
      try {
        void putServerState(auth, appStateRef.current, true);
      } catch {
        // ignore
      }
    }
    saveAuth(null);
    hydratedRef.current = false;
    setAuth(null);
    setAppState(DEFAULT_STATE);
    setActiveTab('train');
  };

  // Auto-dismiss transient toast feedback
  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const personalBestSec = useMemo(
    () => computePersonalBest(appState.records),
    [appState.records]
  );
  const totalSeconds = useMemo(
    () => computeTotalSeconds(appState.records),
    [appState.records]
  );
  const totalStrengthSets = useMemo(
    () => computeTotalStrengthSets(appState.strengthLogs),
    [appState.strengthLogs]
  );
  const streakDays = useMemo(
    () =>
      computeCurrentStreak(
        appState.records,
        appState.challengeProgress,
        appState.strengthLogs
      ),
    [appState.records, appState.challengeProgress, appState.strengthLogs]
  );
  const last7Days = useMemo(
    () => computeLast7Days(appState.records, appState.strengthLogs),
    [appState.records, appState.strengthLogs]
  );
  const exercisePBs = useMemo(
    () => computeExercisePBs(appState.strengthLogs),
    [appState.strengthLogs]
  );
  const adaptiveChallengeDays = useMemo(
    () =>
      generateAdaptiveChallengeDays(
        appState.challengeCalibration.baselineSec,
        appState.challengeCalibration.adaptiveFactor
      ),
    [
      appState.challengeCalibration.baselineSec,
      appState.challengeCalibration.adaptiveFactor,
    ]
  );
  const nextChallengeDay = useMemo(
    () => getNextChallengeDay(appState.challengeProgress, adaptiveChallengeDays),
    [appState.challengeProgress, adaptiveChallengeDays]
  );
  const nextChallengeDaySpec = useMemo(
    () =>
      adaptiveChallengeDays.find((d) => d.day === nextChallengeDay) ??
      adaptiveChallengeDays[0],
    [adaptiveChallengeDays, nextChallengeDay]
  );

  const handleUpdateSettings = (patch: Partial<GuidanceSettings>) => {
    setAppState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  };

  const handleUpdateCalibration = (patch: Partial<ChallengeCalibration>) => {
    setAppState((prev) => ({
      ...prev,
      challengeCalibration: {
        ...prev.challengeCalibration,
        ...patch,
      },
    }));
  };

  const handleUpdateChallengeDate = (day: number, nextDateKey: string) => {
    setAppState((prev) => {
      const existing = prev.challengeProgress[day];
      if (!existing) return prev;
      return {
        ...prev,
        challengeProgress: {
          ...prev.challengeProgress,
          [day]: {
            ...existing,
            dateKey: nextDateKey,
          },
        },
      };
    });
    setToastMessage(`已将第 ${day} 天实记日期校准为 ${nextDateKey}`);
  };

  const handleCompleteWorkout = (result: {
    totalDurationSec: number;
    completedSets: number;
    effort: PerceivedEffort;
  }) => {
    if (!activeSession) return;

    const now = Date.now();
    const dateKey = getLocalDateKey(new Date(now));
    const newRecord: WorkoutRecord = {
      id: `rec_${now}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      dateKey,
      mode: activeSession.mode,
      title: activeSession.title,
      totalDurationSec: result.totalDurationSec,
      completedSets: result.completedSets,
      effort: result.effort,
      challengeDay: activeSession.challengeDay,
      planId: activeSession.planId,
    };

    const challengeDay = activeSession.challengeDay;
    const planId = activeSession.planId;
    const isBaselineTest = Boolean(activeSession.isBaselineTest);
    const targetSec = activeSession.stages[0]?.durationSec ?? 0;

    let toastText = `已保存训练记录（${formatDurationShort(
      result.totalDurationSec
    )}）`;

    setAppState((prev) => {
      const nextChallengeProgress = { ...prev.challengeProgress };
      let nextCalibration: ChallengeCalibration = { ...prev.challengeCalibration };

      if (isBaselineTest) {
        const measuredBaseline = Math.max(
          15,
          Math.min(240, Math.round(result.totalDurationSec / 5) * 5)
        );
        nextCalibration = {
          baselineSec: measuredBaseline,
          source: 'test',
          adaptiveFactor: 1,
          calibratedAt: now,
          lastAdaptationNote: `已根据摸底测试（${formatDurationShort(
            result.totalDurationSec
          )}）生成你的专属 30 天计划`,
        };
      } else if (typeof challengeDay === 'number') {
        nextChallengeProgress[challengeDay] = {
          completedAt: now,
          dateKey,
          durationSec: result.totalDurationSec,
          targetSec,
          effort: result.effort,
        };

        const completionRatio =
          targetSec > 0 ? result.totalDurationSec / targetSec : 1;
        if (result.effort === 'easy' && completionRatio >= 0.95) {
          const bumped = Math.min(
            1.35,
            Number((prev.challengeCalibration.adaptiveFactor + 0.08).toFixed(2))
          );
          nextCalibration = {
            ...prev.challengeCalibration,
            adaptiveFactor: bumped,
            lastAdaptationNote:
              '上次挑战体感轻松，后续天数目标已自动小幅提升',
          };
        } else if (result.effort === 'hard' || completionRatio < 0.8) {
          const eased = Math.max(
            0.75,
            Number((prev.challengeCalibration.adaptiveFactor - 0.08).toFixed(2))
          );
          nextCalibration = {
            ...prev.challengeCalibration,
            adaptiveFactor: eased,
            lastAdaptationNote:
              '上次挑战较吃力，已为你柔和微调后续节奏，避免动作变形',
          };
        } else {
          nextCalibration = {
            ...prev.challengeCalibration,
            lastAdaptationNote:
              '上次发力适中，当前 30 天进阶斜率与你的能力高度契合',
          };
        }
      } else if (
        prev.challengeCalibration.source === 'default' &&
        result.totalDurationSec >= 20
      ) {
        const autoBase = Math.max(
          15,
          Math.min(240, Math.round(result.totalDurationSec / 5) * 5)
        );
        nextCalibration = {
          baselineSec: autoBase,
          source: 'pb',
          adaptiveFactor: 1,
          calibratedAt: now,
          lastAdaptationNote: `已根据你的训练成绩（${formatDurationShort(
            result.totalDurationSec
          )}）自动匹配 30 天挑战起点`,
        };
      }

      const nextCompletedPlans =
        planId && !prev.completedPlanIds.includes(planId)
          ? [...prev.completedPlanIds, planId]
          : prev.completedPlanIds;

      return {
        ...prev,
        records: [newRecord, ...prev.records],
        challengeProgress: nextChallengeProgress,
        challengeCalibration: nextCalibration,
        completedPlanIds: nextCompletedPlans,
      };
    });

    if (isBaselineTest) {
      toastText = `摸底完成（${formatDurationShort(
        result.totalDurationSec
      )}），已为你生成专属 30 天计划`;
    } else if (typeof challengeDay === 'number') {
      const adaptationHint =
        result.effort === 'easy'
          ? '，后续强度已自动微调提升'
          : result.effort === 'hard'
          ? '，后续节奏已柔和微调'
          : '';
      toastText = `已打卡第 ${challengeDay} 天（${formatDurationShort(
        result.totalDurationSec
      )}）${adaptationHint}`;
    }

    setActiveSession(null);
    setToastMessage(toastText);
  };

  const handleCompleteHomeGuided = (result: HomeGuidedWorkoutResult) => {
    const now = Date.now();
    const dateKey = getLocalDateKey(new Date(now));

    const pushupSpec =
      BUILTIN_EXERCISES.find((e) => e.id === 'pushup') ?? BUILTIN_EXERCISES[7];
    const crunchSpec =
      BUILTIN_EXERCISES.find((e) => e.id === 'wall-crunch') ??
      BUILTIN_EXERCISES[12];

    setAppState((prev) => {
      let nextStrengthLogs = [...prev.strengthLogs];

      const appendExerciseSets = (spec: ExerciseSpec, setReps: number[]) => {
        if (setReps.length === 0) return;
        const newSets: StrengthSetEntry[] = setReps.map((reps, i) => ({
          id: `hset_${now}_${spec.id}_${i}_${Math.random().toString(36).slice(2, 5)}`,
          reps,
          completedAt: now + i,
        }));
        const idx = nextStrengthLogs.findIndex(
          (l) => l.dateKey === dateKey && l.exerciseId === spec.id
        );
        if (idx >= 0) {
          const existing = nextStrengthLogs[idx];
          const updated: StrengthLogEntry = {
            ...existing,
            sets: [...existing.sets, ...newSets],
            updatedAt: now,
          };
          nextStrengthLogs = [
            updated,
            ...nextStrengthLogs.slice(0, idx),
            ...nextStrengthLogs.slice(idx + 1),
          ];
        } else {
          const created: StrengthLogEntry = {
            id: `hslog_${now}_${spec.id}_${Math.random().toString(36).slice(2, 5)}`,
            dateKey,
            exerciseId: spec.id,
            exerciseName: spec.name,
            category: spec.category,
            metricType: spec.metricType,
            sets: newSets,
            updatedAt: now,
          };
          nextStrengthLogs = [created, ...nextStrengthLogs];
        }
      };

      appendExerciseSets(pushupSpec, result.pushupSetReps);
      appendExerciseSets(crunchSpec, result.crunchSetReps);

      let nextRecords = prev.records;
      const nextChallengeProgress = { ...prev.challengeProgress };
      let nextCalibration: ChallengeCalibration = {
        ...prev.challengeCalibration,
      };

      if (result.plankDurationSec > 0) {
        const challengeDay = result.plankChallengeDay;
        const plankRecord: WorkoutRecord = {
          id: `hrec_${now}_${Math.random().toString(36).slice(2, 7)}`,
          timestamp: now,
          dateKey,
          mode: typeof challengeDay === 'number' ? 'challenge' : 'countdown',
          title:
            typeof challengeDay === 'number'
              ? `居家三件套 · 第 ${challengeDay} 天平板`
              : '居家三件套 · 标准平板支撑',
          totalDurationSec: result.plankDurationSec,
          completedSets: 1,
          effort: result.effort,
          challengeDay,
        };
        nextRecords = [plankRecord, ...prev.records];

        if (typeof challengeDay === 'number') {
          nextChallengeProgress[challengeDay] = {
            completedAt: now,
            dateKey,
            durationSec: result.plankDurationSec,
            targetSec: result.plankTargetSec,
            effort: result.effort,
          };

          const completionRatio =
            result.plankTargetSec > 0
              ? result.plankDurationSec / result.plankTargetSec
              : 1;
          if (result.effort === 'easy' && completionRatio >= 0.95) {
            const bumped = Math.min(
              1.35,
              Number(
                (prev.challengeCalibration.adaptiveFactor + 0.08).toFixed(2)
              )
            );
            nextCalibration = {
              ...prev.challengeCalibration,
              adaptiveFactor: bumped,
              lastAdaptationNote:
                '昨晚居家跟练轻松完成，后续平板目标已自动小幅提升',
            };
          } else if (result.effort === 'hard' || completionRatio < 0.8) {
            const eased = Math.max(
              0.75,
              Number(
                (prev.challengeCalibration.adaptiveFactor - 0.08).toFixed(2)
              )
            );
            nextCalibration = {
              ...prev.challengeCalibration,
              adaptiveFactor: eased,
              lastAdaptationNote:
                '昨晚居家跟练偏吃力，已为你柔和微调后续节奏',
            };
          }
        }
      }

      return {
        ...prev,
        records: nextRecords,
        strengthLogs: nextStrengthLogs,
        challengeProgress: nextChallengeProgress,
        challengeCalibration: nextCalibration,
      };
    });

    const totalPushups = result.pushupSetReps.reduce((a, b) => a + b, 0);
    const totalCrunches = result.crunchSetReps.reduce((a, b) => a + b, 0);
    const summaryParts: string[] = [];
    if (totalPushups > 0) summaryParts.push(`俯卧撑 ${totalPushups}次`);
    if (totalCrunches > 0) summaryParts.push(`摸腿卷腹 ${totalCrunches}次`);
    if (result.plankDurationSec > 0) {
      summaryParts.push(`平板 ${formatDurationShort(result.plankDurationSec)}`);
    }

    setActiveHomeGuided(null);
    setToastMessage(`已自动写入今日日历：${summaryParts.join(' · ')}`);
  };

  const handleCompleteRestDay = (day: number) => {
    const now = Date.now();
    const dateKey = getLocalDateKey(new Date(now));
    setAppState((prev) => ({
      ...prev,
      challengeProgress: {
        ...prev.challengeProgress,
        [day]: {
          completedAt: now,
          dateKey,
          durationSec: 0,
          targetSec: 0,
          effort: 'easy',
        },
      },
    }));
    setToastMessage(`第 ${day} 天主动恢复日已实记打卡`);
  };

  // Park & Home Strength logging handlers
  const handleLogStrengthSet = ({
    exercise,
    value,
    weightLabel,
  }: {
    exercise: ExerciseSpec;
    value: number;
    weightLabel?: string;
  }) => {
    const now = Date.now();
    const dateKey = getLocalDateKey(new Date(now));
    const newSet: StrengthSetEntry = {
      id: `set_${now}_${Math.random().toString(36).slice(2, 6)}`,
      reps: exercise.metricType === 'duration' ? undefined : value,
      durationSec: exercise.metricType === 'duration' ? value : undefined,
      weightLabel,
      completedAt: now,
    };

    setAppState((prev) => {
      const idx = prev.strengthLogs.findIndex(
        (l) => l.dateKey === dateKey && l.exerciseId === exercise.id
      );

      let nextLogs: StrengthLogEntry[];
      if (idx >= 0) {
        const target = prev.strengthLogs[idx];
        const updated: StrengthLogEntry = {
          ...target,
          sets: [...target.sets, newSet],
          updatedAt: now,
        };
        nextLogs = [
          updated,
          ...prev.strengthLogs.slice(0, idx),
          ...prev.strengthLogs.slice(idx + 1),
        ];
      } else {
        const created: StrengthLogEntry = {
          id: `slog_${now}_${Math.random().toString(36).slice(2, 6)}`,
          dateKey,
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          category: exercise.category,
          metricType: exercise.metricType,
          sets: [newSet],
          updatedAt: now,
        };
        nextLogs = [created, ...prev.strengthLogs];
      }

      return {
        ...prev,
        strengthLogs: nextLogs,
      };
    });

    setToastMessage(`已记 1 组 ${exercise.shortName}（${value}${exercise.unit}）`);
  };

  const handleRemoveStrengthSet = (logId: string, setId: string) => {
    setAppState((prev) => {
      const nextLogs = prev.strengthLogs
        .map((log) =>
          log.id === logId
            ? { ...log, sets: log.sets.filter((s) => s.id !== setId) }
            : log
        )
        .filter((log) => log.sets.length > 0);
      return { ...prev, strengthLogs: nextLogs };
    });
    setToastMessage('已撤销该组记录');
  };

  const handleDeleteStrengthLog = (logId: string) => {
    setAppState((prev) => ({
      ...prev,
      strengthLogs: prev.strengthLogs.filter((l) => l.id !== logId),
    }));
    setToastMessage('已删除该条综合训练记录');
  };

  const handleAddCustomExercise = (exercise: ExerciseSpec) => {
    setAppState((prev) => ({
      ...prev,
      customExercises: [...prev.customExercises, exercise],
    }));
    setToastMessage(`已添加自定义动作：${exercise.name}`);
  };

  const handleDeleteRecord = (id: string) => {
    setAppState((prev) => ({
      ...prev,
      records: prev.records.filter((r) => r.id !== id),
    }));
    setToastMessage('已删除该条平板记录');
  };

  const handleSaveDailyWeight = (dateKey: string, weightKg: number) => {
    const rounded = Math.round(weightKg * 100) / 100;
    if (!Number.isFinite(rounded) || rounded < 20 || rounded > 300) {
      setToastMessage('体重数值需在 20 ~ 300 kg 之间');
      return;
    }
    setAppState((prev) => ({
      ...prev,
      dailyWeights: {
        ...(prev.dailyWeights ?? {}),
        [dateKey]: {
          dateKey,
          weightKg: rounded,
          updatedAt: Date.now(),
        },
      },
    }));
    setToastMessage(`已记录 ${dateKey} 体重：${rounded} kg`);
  };

  const handleDeleteDailyWeight = (dateKey: string) => {
    setAppState((prev) => {
      const nextWeights = { ...(prev.dailyWeights ?? {}) };
      delete nextWeights[dateKey];
      return {
        ...prev,
        dailyWeights: nextWeights,
      };
    });
    setToastMessage(`已清除 ${dateKey} 体重记录`);
  };

  const handleAddBodyPhotos = async (
    dateKey: string,
    files: File[],
    note?: string
  ) => {
    if (files.length === 0) return;
    const added: BodyPhotoEntry[] = [];
    for (const file of files) {
      try {
        const { dataUrl, width, height } = await compressImageFileToJpeg(file);
        const now = Date.now() + added.length;
        const entry: BodyPhotoEntry = {
          id: `photo_${now}_${Math.random().toString(36).slice(2, 6)}`,
          dateKey,
          createdAt: now,
          note: note?.trim() || undefined,
          dataUrl,
          width,
          height,
        };
        await saveBodyPhoto(entry);
        added.push(entry);
      } catch {
        // Skip unreadable files
      }
    }

    if (added.length > 0) {
      setBodyPhotos((prev) =>
        [...added, ...prev].sort((a, b) => b.createdAt - a.createdAt)
      );
      setToastMessage(`已为 ${dateKey} 保存 ${added.length} 张身材打卡照`);
    } else {
      setToastMessage('图片读取失败，请尝试重新拍照或选择照片');
    }
  };

  const handleDeleteBodyPhoto = async (photoId: string) => {
    await deleteBodyPhoto(photoId);
    setBodyPhotos((prev) => prev.filter((p) => p.id !== photoId));
    setToastMessage('已删除该张身材照片');
  };

  const handleResetAllData = () => {
    setAppState((prev) => ({
      ...DEFAULT_STATE,
      settings: prev.settings,
    }));
    void clearAllBodyPhotos().then(() => setBodyPhotos([]));
    setToastMessage('已清空全部本地训练、挑战与身材照片记录');
  };

  const handleExportBackup = () => {
    try {
      const json = JSON.stringify(appState, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wenhe-plank-backup-${getLocalDateKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      setToastMessage('已导出本地训练备份文件');
    } catch {
      setToastMessage('导出失败，请稍后重试');
    }
  };

  const handleImportBackup = (rawJson: string) => {
    const parsed = parseImportedState(rawJson);
    if (!parsed) {
      setToastMessage('备份文件格式无效，未改动当前数据');
      return;
    }
    setAppState(parsed);
    setToastMessage('已成功恢复本地训练备份数据');
  };

  if (!auth) {
    return <LoginView onLogin={handleLoggedIn} />;
  }

  const syncMeta: Record<SyncStatus, { label: string; cls: string }> = {
    idle: { label: '本机同步', cls: 'text-[#8E98A8]' },
    syncing: { label: '同步中…', cls: 'text-sky-300' },
    synced: { label: '已同步到本机', cls: 'text-emerald-300' },
    offline: { label: '离线 · 仅本机缓存', cls: 'text-amber-300' },
  };
  const syncInfo = syncMeta[syncStatus];

  return (
    <div className="min-h-dvh bg-[#0B0D10] text-[#F4F6F8] flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail (lg+) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-white/8 bg-[#0E1116] sticky top-0 h-dvh p-5 justify-between">
        <div>
          <div className="px-3 py-2 mb-6">
            <span className="font-timer text-2xl font-bold tracking-wide text-[#F4F6F8] whitespace-nowrap">
              稳核 <span className="text-[#C8F53B]">PLANK</span>
            </span>
          </div>

          <nav aria-label="主导航" className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#C8F53B] text-[#0B0D10]'
                      : 'text-[#9AA5B4] hover:text-[#F4F6F8] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl bg-[#14181F] border border-white/8 p-4 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#C8F53B]/12 text-[#C8F53B] flex items-center justify-center shrink-0">
                <UserRound className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F4F6F8] tabular-nums">
                  {auth.masked}
                </p>
                <p className={`text-[11px] flex items-center gap-1 ${syncInfo.cls}`}>
                  {syncStatus === 'syncing' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : syncStatus === 'offline' ? (
                    <CloudOff className="w-3 h-3" />
                  ) : (
                    <Cloud className="w-3 h-3" />
                  )}
                  {syncInfo.label}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full min-h-[36px] rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-xs font-medium text-[#B9C4D2] flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              切换用户 / 退出
            </button>
          </div>

          <div className="rounded-2xl bg-[#14181F] border border-white/8 p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-[#F4F6F8]">本机服务架构</p>
            <p className="text-xs text-[#8E98A8] mt-1 leading-relaxed">
              手机浏览器、APK 套壳都访问这台电脑上的服务；训练记录按手机号保存在本机。
            </p>
          </div>
          <PWAInstallButton variant="card" />
          </div>
        </div>
      </aside>

      {/* Mobile Compact Sticky Top Bar (<lg) with safe-area support */}
      <header className="lg:hidden sticky top-0 z-30 pt-safe-header bg-[#0B0D10]/95 backdrop-blur-md border-b border-white/8">
        <div className="h-14 px-4 flex items-center justify-between gap-2">
          <span className="font-timer text-2xl font-bold tracking-wide text-[#F4F6F8] whitespace-nowrap shrink-0">
            稳核 <span className="text-[#C8F53B]">PLANK</span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (window.confirm('退出当前账号并切换用户？')) handleLogout();
              }}
              aria-label={`当前用户 ${auth.masked}，点击退出`}
              className="min-h-10 px-2 rounded-xl text-[11px] font-semibold border bg-[#14181F] border-white/10 text-[#B9C4D2] flex items-center gap-1 tabular-nums whitespace-nowrap shrink-0"
            >
              <UserRound className="w-3.5 h-3.5 text-[#C8F53B]" />
              <span>{auth.masked}</span>
            </button>
            {canFullscreen && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? '退出全屏' : '沉浸全屏'}
                className={`min-h-10 px-2.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  isFullscreen
                    ? 'bg-[#C8F53B]/15 border-[#C8F53B]/40 text-[#C8F53B]'
                    : 'bg-[#14181F] border-white/10 text-[#D3DCE6]'
                }`}
              >
                {isFullscreen ? (
                  <Minimize className="w-3.5 h-3.5" />
                ) : (
                  <Maximize className="w-3.5 h-3.5" />
                )}
                <span>{isFullscreen ? '退出' : '全屏'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Responsive Content Canvas */}
      <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-10 lg:py-8 pb-28 lg:pb-12">
        <div className="max-w-5xl mx-auto">
          {activeTab === 'train' && (
            <TrainView
              records={appState.records}
              strengthLogs={appState.strengthLogs}
              customExercises={appState.customExercises}
              streakDays={streakDays}
              settings={appState.settings}
              nextChallengeDaySpec={nextChallengeDaySpec}
              focusExerciseId={focusExerciseId}
              onClearFocusExercise={() => setFocusExerciseId(null)}
              onUpdateSettings={handleUpdateSettings}
              onStartHomeGuided={setActiveHomeGuided}
              onStartSession={setActiveSession}
              onLogStrengthSet={handleLogStrengthSet}
              onRemoveStrengthSet={handleRemoveStrengthSet}
              onAddCustomExercise={handleAddCustomExercise}
              onJumpToGuide={() => setActiveTab('guide')}
              onJumpToCalendar={() => setActiveTab('calendar')}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarHubView
              challengeDays={adaptiveChallengeDays}
              challengeProgress={appState.challengeProgress}
              calibration={appState.challengeCalibration}
              records={appState.records}
              strengthLogs={appState.strengthLogs}
              bodyPhotos={bodyPhotos}
              dailyWeights={appState.dailyWeights ?? {}}
              exercisePBs={exercisePBs}
              personalBestSec={personalBestSec}
              totalSeconds={totalSeconds}
              totalStrengthSets={totalStrengthSets}
              nextDay={nextChallengeDay}
              streakDays={streakDays}
              last7Days={last7Days}
              onUpdateCalibration={handleUpdateCalibration}
              onUpdateChallengeDate={handleUpdateChallengeDate}
              onStartSession={setActiveSession}
              onCompleteRestDay={handleCompleteRestDay}
              onAddBodyPhotos={handleAddBodyPhotos}
              onDeleteBodyPhoto={handleDeleteBodyPhoto}
              onSaveDailyWeight={handleSaveDailyWeight}
              onDeleteDailyWeight={handleDeleteDailyWeight}
              onDeleteRecord={handleDeleteRecord}
              onDeleteStrengthLog={handleDeleteStrengthLog}
              onResetAllData={handleResetAllData}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onGoTrain={() => setActiveTab('train')}
            />
          )}

          {activeTab === 'guide' && (
            <GuideView
              onStartSession={setActiveSession}
              onJumpToLogExercise={(exerciseId) => {
                setFocusExerciseId(exerciseId);
                setActiveTab('train');
              }}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Thumb Navigation Bar (<lg) - 3 ultra-clean tabs */}
      <nav
        aria-label="底部导航栏"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0E1116]/95 backdrop-blur-xl border-t border-white/10 pb-safe"
      >
        <div className="grid grid-cols-3 items-center h-16 px-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-12 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                  isActive ? 'text-[#C8F53B]' : 'text-[#8E98A8] hover:text-[#D3DCE6]'
                }`}
              >
                <span
                  className={`w-12 h-7 rounded-full flex items-center justify-center transition-colors ${
                    isActive ? 'bg-[#C8F53B]/15' : 'bg-transparent'
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.9} />
                </span>
                <span className="text-xs font-medium leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Full-Screen Evening Home Trio Audio-Guided Workout */}
      {activeHomeGuided && (
        <HomeGuidedWorkoutOverlay
          config={activeHomeGuided}
          settings={appState.settings}
          onComplete={handleCompleteHomeGuided}
          onDiscard={() => setActiveHomeGuided(null)}
        />
      )}

      {/* Full-Screen Standalone Plank / Challenge Timer Engine */}
      {activeSession && (
        <ActiveWorkoutOverlay
          session={activeSession}
          settings={appState.settings}
          previousBestSec={personalBestSec}
          onUpdateBreathStyle={(breathSoundStyle) =>
            handleUpdateSettings({ breathSoundStyle })
          }
          onComplete={handleCompleteWorkout}
          onDiscard={() => setActiveSession(null)}
        />
      )}

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Transient Completion Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-3 rounded-2xl bg-[#1C222B] border border-[#C8F53B]/35 text-[#F4F6F8] text-xs sm:text-sm font-medium shadow-xl flex items-center gap-2 whitespace-nowrap max-w-[92vw] truncate"
        >
          <CheckCircle2 className="w-4 h-4 text-[#C8F53B] shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
