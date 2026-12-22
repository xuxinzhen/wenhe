import { useEffect, useState } from 'react';
import { Check, Minus, Plus, Timer, Trash2, X } from 'lucide-react';
import type { ExerciseSpec, StrengthLogEntry } from '../types';
import { audioCoach } from '../utils/audioCoach';

interface ParkSetLoggerSheetProps {
  exercise: ExerciseSpec | null;
  recommendedValue?: number;
  recommendedSets?: number;
  recommendedRestSec?: number;
  todayLog?: StrengthLogEntry;
  soundEnabled: boolean;
  onLogSet: (payload: {
    exercise: ExerciseSpec;
    value: number;
    weightLabel?: string;
  }) => void;
  onRemoveSet: (logId: string, setId: string) => void;
  onClose: () => void;
}

const WEIGHT_QUICK_CHOICES = ['100斤 (50kg)', '40斤 (20kg)', '自重'];

export function ParkSetLoggerSheet({
  exercise,
  recommendedValue,
  recommendedSets,
  recommendedRestSec = 90,
  todayLog,
  soundEnabled,
  onLogSet,
  onRemoveSet,
  onClose,
}: ParkSetLoggerSheetProps) {
  const [value, setValue] = useState(10);
  const [weightLabel, setWeightLabel] = useState<string | undefined>(undefined);
  const [restSecLeft, setRestSecLeft] = useState<number>(0);

  useEffect(() => {
    if (!exercise) return;
    const lastSet = todayLog?.sets[todayLog.sets.length - 1];
    const lastVal =
      exercise.metricType === 'duration'
        ? lastSet?.durationSec
        : lastSet?.reps;
    setValue(lastVal ?? recommendedValue ?? exercise.defaultTargetValue);
    setWeightLabel(lastSet?.weightLabel ?? exercise.defaultWeightLabel);
    setRestSecLeft(0);
  }, [exercise, recommendedValue, todayLog?.exerciseId]);

  useEffect(() => {
    if (restSecLeft <= 0) return;
    const timer = window.setInterval(() => {
      setRestSecLeft((prev) => {
        if (prev <= 1) {
          audioCoach.playStartGo(soundEnabled);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [restSecLeft, soundEnabled]);

  if (!exercise) return null;

  const setsDone = todayLog?.sets.length ?? 0;
  const targetSets = recommendedSets ?? exercise.defaultTargetSets;

  const handleCommitSet = () => {
    audioCoach.unlock();
    onLogSet({
      exercise,
      value: Math.max(1, value),
      weightLabel:
        exercise.metricType === 'weight_reps' ? weightLabel : undefined,
    });
    audioCoach.playCountdownTick(soundEnabled);
    setRestSecLeft(recommendedRestSec);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`填表记录 ${exercise.name}`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#14181F] border-t sm:border border-white/12 p-5 pb-safe space-y-5 max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="w-10 h-1 rounded-full bg-white/15 mx-auto sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-[#F4F6F8] leading-snug">
              {exercise.name}
            </h3>
            <p className="text-xs text-[#8E98A8] mt-1">
              今日目标 {targetSets} 组 · 已记 {setsDone} 组
              {exercise.equipment ? ` · ${exercise.equipment}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-center text-[#9AA5B4] shrink-0"
            aria-label="关闭填表"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form tip */}
        <p className="text-xs text-[#B6C0CE] leading-relaxed bg-white/[0.03] border border-white/6 rounded-2xl px-3.5 py-2.5">
          要点：{exercise.formCue}
        </p>

        {/* Weight selector for barbell exercises */}
        {exercise.metricType === 'weight_reps' && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#8E98A8]">使用重量</p>
            <div className="grid grid-cols-3 gap-2">
              {WEIGHT_QUICK_CHOICES.map((w) => {
                const active = weightLabel === w;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWeightLabel(w)}
                    className={`min-h-[42px] rounded-xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#C8F53B]/15 border-[#C8F53B]/60 text-[#C8F53B]'
                        : 'bg-white/[0.03] border-white/8 text-[#9AA5B4]'
                    }`}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Single-hand big stepper */}
        <div className="rounded-2xl bg-[#0D1015] border border-white/8 p-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setValue((v) => Math.max(1, v - exercise.step))}
            className="w-14 h-14 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] active:scale-95 flex items-center justify-center text-[#F4F6F8] transition-transform"
            aria-label="减少数值"
          >
            <Minus className="w-6 h-6" />
          </button>

          <div className="text-center">
            <div className="font-timer text-5xl font-bold text-[#C8F53B] tabular-nums leading-none">
              {value}
            </div>
            <p className="text-xs text-[#8E98A8] mt-1.5">
              本组实际完成（{exercise.unit}）
            </p>
          </div>

          <button
            type="button"
            onClick={() => setValue((v) => v + exercise.step)}
            className="w-14 h-14 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] active:scale-95 flex items-center justify-center text-[#F4F6F8] transition-transform"
            aria-label="增加数值"
          >
            <Plus className="w-6 h-6" />
          </button>
        </div>

        {/* Commit Set Primary Button */}
        <button
          type="button"
          onClick={handleCommitSet}
          className="w-full min-h-[52px] rounded-2xl bg-[#C8F53B] hover:bg-[#d5ff4d] active:scale-[0.98] text-[#0B0D10] text-sm font-bold flex items-center justify-center gap-2 transition-all"
        >
          <Check className="w-5 h-5" />
          <span>
            记下第 {setsDone + 1} 组（{value}
            {exercise.unit}）并写入日历
          </span>
        </button>

        {/* Built-in Rest Countdown Bar */}
        {restSecLeft > 0 && (
          <div className="rounded-2xl bg-sky-500/12 border border-sky-400/30 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Timer className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="text-xs text-sky-200">
                组间休息中，准备下一组
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-timer text-xl font-bold text-sky-300 tabular-nums">
                {restSecLeft}s
              </span>
              <button
                type="button"
                onClick={() => setRestSecLeft(0)}
                className="text-xs text-sky-300/80 hover:text-sky-200 px-2 py-1 rounded-lg bg-white/[0.06]"
              >
                跳过
              </button>
            </div>
          </div>
        )}

        {/* Today's already-logged sets list */}
        {todayLog && todayLog.sets.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-white/8">
            <p className="text-xs font-medium text-[#8E98A8]">
              今日已填记录（共 {todayLog.sets.length} 组）
            </p>
            <div className="space-y-1.5">
              {todayLog.sets.map((s, idx) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/6 text-xs"
                >
                  <span className="text-[#D3DCE6] tabular-nums">
                    第 {idx + 1} 组 ·{' '}
                    <strong className="text-[#F4F6F8]">
                      {exercise.metricType === 'duration'
                        ? `${s.durationSec ?? 0} 秒`
                        : `${s.reps ?? 0} 次`}
                    </strong>
                    {s.weightLabel ? ` · ${s.weightLabel}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveSet(todayLog.id, s.id)}
                    className="p-1.5 rounded-lg text-[#8E98A8] hover:text-rose-300 hover:bg-rose-500/10"
                    aria-label={`撤销第 ${idx + 1} 组`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
