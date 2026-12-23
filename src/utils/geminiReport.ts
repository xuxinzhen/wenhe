import type {
  BodyPhotoEntry,
  ChallengeCalibration,
  ChallengeDayProgress,
  ChallengeDaySpec,
  DailyWeightEntry,
  StrengthLogEntry,
  WorkoutRecord,
} from '../types';
import {
  formatDurationShort,
  getAbilityTierLabel,
  getEffortLabel,
  getModeLabel,
} from '../data/plankData';
import type { ExercisePB } from './storage';
import {
  addDaysToDateKey,
  computeChallengeDateSchedule,
  formatChineseDate,
  getLocalDateKey,
  parseDateKey,
} from './storage';
import { buildZipBlob, dataUrlToBytes, type ZipInputFile } from './photoStore';

export type GeminiReportRange = 'selected' | '7d' | '30d' | 'all';

export type GeminiAnalysisFocus =
  | 'physique-result'
  | 'balance'
  | 'plank-progress'
  | 'injury-check'
  | 'next-week-plan';

export const GEMINI_FOCUS_OPTIONS: Array<{
  id: GeminiAnalysisFocus;
  label: string;
  promptLine: string;
}> = [
  {
    id: 'physique-result',
    label: '身材照片成效对比',
    promptLine:
      '结合我附带的按日期命名的身材照片（重点对比最早与最新照片），从肩背倒三角/厚度、胸腹线条、核心收紧度、体态挺拔度与体脂观感客观评估这段时间的训练是否产生实质成效，并指出最明显的变化与仍需雕琢的部位。',
  },
  {
    id: 'balance',
    label: '肌群与训练量均衡',
    promptLine:
      '分析本周期上肢拉（引体/卷身上）、上肢推（双杠/俯卧撑）、下肢力量与爆发（100斤竖轨杠铃/深蹲/跳）、核心（平板/靠墙卷腹）的负荷是否均衡，指出薄弱环节。',
  },
  {
    id: 'plank-progress',
    label: '30天平板进阶评估',
    promptLine:
      '结合我的 30 天平板实记进度、实测时长与体感反馈，评估核心耐力进步趋势，并给出突破当前瓶颈的呼吸与发力建议。',
  },
  {
    id: 'injury-check',
    label: '疲劳与防伤排查',
    promptLine:
      '结合我的动作结构排查过度疲劳或防伤隐患（重点关注公园 100 斤低位起杠竖轨深蹲腰椎压力、单双杠肩肘负荷、跳跃落地缓冲与压腿恢复是否充足）。',
  },
  {
    id: 'next-week-plan',
    label: '下周公园+居家课表',
    promptLine:
      '仅基于我现有的公园和居家器材，给我排一份接下来 7 天可直接照着练的具体分化课表（明确每天动作、组数、目标次数/时长与组间休息）。',
  },
];

export interface PackagedPhotoItem {
  photo: BodyPhotoEntry;
  /** Filename inside the ZIP package, e.g. photos/01_2026-12-18.jpg */
  zipPath: string;
  shortFilename: string;
}

export interface BuildGeminiReportParams {
  range: GeminiReportRange;
  selectedDateKey: string;
  records: WorkoutRecord[];
  strengthLogs: StrengthLogEntry[];
  challengeDays: ChallengeDaySpec[];
  challengeProgress: Record<number, ChallengeDayProgress>;
  calibration: ChallengeCalibration;
  exercisePBs: ExercisePB[];
  personalBestSec: number;
  streakDays: number;
  focuses: GeminiAnalysisFocus[];
  includedPhotos: BodyPhotoEntry[];
  dailyWeights?: Record<string, DailyWeightEntry>;
  userNote?: string;
}

export interface GeneratedGeminiReport {
  markdown: string;
  rangeLabel: string;
  activeDaysCount: number;
  plankSessionsCount: number;
  strengthSetsCount: number;
  packagedPhotos: PackagedPhotoItem[];
  structuredJson: string;
}

export function getPhotosForRange(
  allPhotos: BodyPhotoEntry[],
  range: GeminiReportRange,
  selectedDateKey: string,
  includeEarliestBaseline: boolean
): BodyPhotoEntry[] {
  if (allPhotos.length === 0) return [];
  const todayKey = getLocalDateKey();

  let startKey: string | null = null;
  let endKey: string | null = null;

  if (range === 'selected') {
    startKey = selectedDateKey;
    endKey = selectedDateKey;
  } else if (range === '7d') {
    startKey = addDaysToDateKey(todayKey, -6);
    endKey = todayKey;
  } else if (range === '30d') {
    startKey = addDaysToDateKey(todayKey, -29);
    endKey = todayKey;
  }

  const inRange = allPhotos.filter((p) => {
    if (startKey && p.dateKey < startKey) return false;
    if (endKey && p.dateKey > endKey) return false;
    return true;
  });

  // Sort chronologically (oldest first) so Gemini sees Before -> After cleanly
  const sortedAll = [...allPhotos].sort((a, b) =>
    a.dateKey === b.dateKey
      ? a.createdAt - b.createdAt
      : a.dateKey.localeCompare(b.dateKey)
  );

  const selectedMap = new Map<string, BodyPhotoEntry>();
  if (includeEarliestBaseline && sortedAll.length > 0 && inRange.length > 0) {
    selectedMap.set(sortedAll[0].id, sortedAll[0]);
  }
  for (const p of inRange) {
    selectedMap.set(p.id, p);
  }

  return Array.from(selectedMap.values()).sort((a, b) =>
    a.dateKey === b.dateKey
      ? a.createdAt - b.createdAt
      : a.dateKey.localeCompare(b.dateKey)
  );
}

function daysBetweenDateKeys(earlierKey: string, laterKey: string): number {
  const a = parseDateKey(earlierKey).getTime();
  const b = parseDateKey(laterKey).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function buildGeminiTrainingReport(
  params: BuildGeminiReportParams
): GeneratedGeminiReport {
  const {
    range,
    selectedDateKey,
    records,
    strengthLogs,
    challengeDays,
    challengeProgress,
    calibration,
    exercisePBs,
    personalBestSec,
    streakDays,
    focuses,
    includedPhotos,
    dailyWeights = {},
    userNote,
  } = params;

  const todayKey = getLocalDateKey();

  let startKey: string | null = null;
  let endKey: string | null = null;
  let rangeLabel = '';

  if (range === 'selected') {
    startKey = selectedDateKey;
    endKey = selectedDateKey;
    rangeLabel = `${selectedDateKey}（${formatChineseDate(selectedDateKey)}）单日复盘`;
  } else if (range === '7d') {
    startKey = addDaysToDateKey(todayKey, -6);
    endKey = todayKey;
    rangeLabel = `近 7 天（${startKey} 至 ${endKey}）`;
  } else if (range === '30d') {
    startKey = addDaysToDateKey(todayKey, -29);
    endKey = todayKey;
    rangeLabel = `近 30 天（${startKey} 至 ${endKey}）`;
  } else {
    rangeLabel = `全部历史记录（截至 ${todayKey}）`;
  }

  const inRange = (dk: string): boolean => {
    if (startKey && dk < startKey) return false;
    if (endKey && dk > endKey) return false;
    return true;
  };

  const filteredPlanks = records.filter((r) => inRange(r.dateKey));
  const filteredStrength = strengthLogs.filter(
    (l) => l.sets.length > 0 && inRange(l.dateKey)
  );

  const scheduled = computeChallengeDateSchedule(
    challengeDays,
    challengeProgress,
    todayKey
  );
  const completedInRange = scheduled.filter(
    (item) => item.isCompleted && inRange(item.dateKey)
  );

  // Chronologically ordered photos with clean filenames for ZIP & Gemini prompt reference
  const chronologicalPhotos = [...includedPhotos].sort((a, b) =>
    a.dateKey === b.dateKey
      ? a.createdAt - b.createdAt
      : a.dateKey.localeCompare(b.dateKey)
  );
  const packagedPhotos: PackagedPhotoItem[] = chronologicalPhotos.map((photo, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const shortFilename = `${num}_${photo.dateKey}_body.jpg`;
    return {
      photo,
      shortFilename,
      zipPath: `photos/${shortFilename}`,
    };
  });

  const filteredWeights = Object.values(dailyWeights)
    .filter((w) => inRange(w.dateKey))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  // Collect all active dates in range (newest first)
  const dateSet = new Set<string>();
  for (const r of filteredPlanks) dateSet.add(r.dateKey);
  for (const l of filteredStrength) dateSet.add(l.dateKey);
  for (const c of completedInRange) dateSet.add(c.dateKey);
  for (const w of filteredWeights) dateSet.add(w.dateKey);
  for (const p of chronologicalPhotos) {
    if (inRange(p.dateKey)) dateSet.add(p.dateKey);
  }
  const sortedDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));

  const totalRangePlankSec = filteredPlanks.reduce(
    (sum, r) => sum + r.totalDurationSec,
    0
  );
  const totalRangeStrengthSets = filteredStrength.reduce(
    (sum, l) => sum + l.sets.length,
    0
  );

  const exerciseAgg = new Map<
    string,
    {
      name: string;
      sets: number;
      totalVal: number;
      bestSetVal: number;
      unit: string;
      weight?: string;
    }
  >();

  for (const log of filteredStrength) {
    const unit = log.metricType === 'duration' ? '秒' : '次';
    const existing = exerciseAgg.get(log.exerciseId) ?? {
      name: log.exerciseName,
      sets: 0,
      totalVal: 0,
      bestSetVal: 0,
      unit,
      weight: log.sets.find((s) => s.weightLabel)?.weightLabel,
    };
    for (const st of log.sets) {
      const val = log.metricType === 'duration' ? (st.durationSec ?? 0) : (st.reps ?? 0);
      existing.sets += 1;
      existing.totalVal += val;
      if (val > existing.bestSetVal) existing.bestSetVal = val;
      if (!existing.weight && st.weightLabel) existing.weight = st.weightLabel;
    }
    exerciseAgg.set(log.exerciseId, existing);
  }

  const completedChallengeTotal = Object.keys(challengeProgress).length;
  const nextPendingDay = scheduled.find((s) => !s.isCompleted);
  const day30Projected = scheduled[29];
  const factorPct = Math.round((calibration.adaptiveFactor - 1) * 100);

  const lines: string[] = [];

  lines.push(
    '你是一位经验丰富的徒手街头健身、体态形体评估与力量体能教练。请结合我导出的真实训练日志' +
      (packagedPhotos.length > 0
        ? `以及附带的 ${packagedPhotos.length} 张按日期拍摄的身材打卡照`
        : '') +
      '，为我做一次客观、具体、可直接落地的中文训练成效分析与下阶段建议。'
  );
  lines.push('');
  lines.push('## 一、我的真实场地与器材条件');
  lines.push(
    '- 户外公园：高单杠（下方有蓝色体操垫，可练引体向上、卷身上）、竞技双杠（旁有蓝垫，可练臂屈伸、摆动/侧腾越）、100斤（50kg）低位止挡竖轨固定杠铃架、40斤（20kg）竖轨固定杠铃架、蓝/紫塑胶地面（可练深蹲、蹲跳起、蛙跳、垫上侧手翻/滚翻、压腿）。'
  );
  lines.push(
    '- 居家环境：瑜伽垫 + 靠墙（可练平板支撑、靠墙仰卧起坐摸腿卷腹、俯卧撑、压腿拉伸）。'
  );
  lines.push(
    '- 请不要推荐商业健身房专用器械（如龙门架、腿举机、跑步机），所有建议严格贴合以上现有器材。'
  );
  lines.push('');
  lines.push(`## 二、统计周期与总体概况（${rangeLabel}）`);
  lines.push(
    `- 周期内有效记录天数：${sortedDates.length} 天（当前全局连续打卡：${streakDays} 天）`
  );
  lines.push(
    `- 30 天平板自适应进阶：已完成 ${completedChallengeTotal}/30 天（能力基准 ${formatDurationShort(
      calibration.baselineSec
    )} / ${getAbilityTierLabel(calibration.baselineSec)}${
      factorPct !== 0
        ? `，体感调速 ${factorPct > 0 ? `+${factorPct}%` : `${factorPct}%`}`
        : ''
    }${day30Projected ? `，预计 ${day30Projected.dateKey} 收官` : ''}）`
  );
  if (nextPendingDay) {
    lines.push(
      `- 下一项待完成 30 天目标：第 ${nextPendingDay.spec.day} 天（${
        nextPendingDay.spec.isRestDay
          ? '主动恢复日'
          : formatDurationShort(nextPendingDay.spec.targetSec)
      }，顺延排期 ${nextPendingDay.dateKey}）`
    );
  }
  lines.push(
    `- 平板支撑表现：周期内共 ${filteredPlanks.length} 次、累计 ${formatDurationShort(
      totalRangePlankSec
    )}（历史单次最长 PB：${
      personalBestSec > 0 ? formatDurationShort(personalBestSec) : '暂无'
    }）`
  );
  lines.push(
    `- 公园/居家综合力量：周期内共完成 ${totalRangeStrengthSets} 组（覆盖 ${exerciseAgg.size} 个动作）`
  );
  if (filteredWeights.length > 0) {
    const firstW = filteredWeights[0];
    const lastW = filteredWeights[filteredWeights.length - 1];
    const diff = Math.round((lastW.weightKg - firstW.weightKg) * 100) / 100;
    const diffText =
      filteredWeights.length >= 2
        ? `（${firstW.dateKey} ${firstW.weightKg} kg → ${lastW.dateKey} ${lastW.weightKg} kg，变化 ${
            diff > 0 ? `+${diff}` : `${diff}`
          } kg）`
        : `（${lastW.dateKey}：${lastW.weightKg} kg）`;
    lines.push(`- 体重记录：周期内共 ${filteredWeights.length} 天${diffText}`);
  }
  if (packagedPhotos.length > 0) {
    const first = packagedPhotos[0];
    const last = packagedPhotos[packagedPhotos.length - 1];
    const spanDays = daysBetweenDateKeys(first.photo.dateKey, last.photo.dateKey);
    lines.push(
      `- 附带身材对比照片：共 ${packagedPhotos.length} 张（时间跨度 ${first.photo.dateKey} → ${last.photo.dateKey}，间隔 ${spanDays} 天）`
    );
  }
  if (userNote && userNote.trim()) {
    lines.push(`- 我补充的近期身体状态 / 目标：${userNote.trim()}`);
  }

  // Dedicated Physique Photo Index for Gemini multimodal comparison
  if (packagedPhotos.length > 0) {
    lines.push('');
    lines.push('## 三、附带身材照片时间线索引（请对照附带图片分析变化）');
    packagedPhotos.forEach((item, idx) => {
      const roleTag =
        packagedPhotos.length >= 2 && idx === 0
          ? '【早期基准照】'
          : packagedPhotos.length >= 2 && idx === packagedPhotos.length - 1
          ? '【最新状态照】'
          : '【阶段记录照】';
      lines.push(
        `- 图片 ${idx + 1} ${roleTag}：文件名 \`${item.shortFilename}\` | 拍摄日期：${
          item.photo.dateKey
        }（${formatChineseDate(item.photo.dateKey)}）${
          item.photo.note ? ` | 备注：${item.photo.note}` : ''
        }`
      );
    });
  }

  lines.push('');
  lines.push(
    `## ${packagedPhotos.length > 0 ? '四' : '三'}、周期内按日期训练明细`
  );
  if (sortedDates.length === 0) {
    lines.push(
      '- 该时间范围内暂无已记录的训练数据（请基于我的器材条件与当前 30 天能力基准给我制定启动方案）。'
    );
  } else {
    for (const dk of sortedDates) {
      lines.push(`### ${dk}（${formatChineseDate(dk)}）`);

      const dayChallenges = completedInRange.filter((c) => c.dateKey === dk);
      for (const ch of dayChallenges) {
        if (ch.spec.isRestDay) {
          lines.push(`- [30天挑战] 第 ${ch.spec.day} 天：已完成主动恢复拉伸打卡`);
        } else if (ch.progress) {
          lines.push(
            `- [30天挑战] 第 ${ch.spec.day} 天：实测 ${formatDurationShort(
              ch.progress.durationSec
            )}（目标 ${formatDurationShort(
              ch.progress.targetSec ?? ch.spec.targetSec
            )}，体感：${getEffortLabel(ch.progress.effort ?? 'moderate')}）`
          );
        }
      }

      const dayPlanks = filteredPlanks.filter((r) => r.dateKey === dk);
      for (const rec of dayPlanks) {
        lines.push(
          `- [平板计时] ${rec.title}（${getModeLabel(rec.mode)}）：${formatDurationShort(
            rec.totalDurationSec
          )} · ${rec.completedSets} 组 · 体感：${getEffortLabel(rec.effort)}`
        );
      }

      const dayStrength = filteredStrength.filter((l) => l.dateKey === dk);
      for (const log of dayStrength) {
        const unit = log.metricType === 'duration' ? '秒' : '次';
        const weight = log.sets.find((s) => s.weightLabel)?.weightLabel;
        const setList = log.sets
          .map((s) => `${s.reps ?? s.durationSec}`)
          .join(' / ');
        const total = log.sets.reduce(
          (acc, s) => acc + (s.reps ?? s.durationSec ?? 0),
          0
        );
        lines.push(
          `- [综合力量] ${log.exerciseName}${
            weight ? `（${weight}）` : ''
          }：${log.sets.length} 组 [${setList} ${unit}]，累计 ${total}${unit}`
        );
      }

      const dayWeight = dailyWeights[dk];
      if (dayWeight) {
        lines.push(`- [体重记录] ${dayWeight.weightKg} kg`);
      }

      const dayPhotos = packagedPhotos.filter((p) => p.photo.dateKey === dk);
      for (const ph of dayPhotos) {
        lines.push(
          `- [身材照] 已附带 \`${ph.shortFilename}\`${
            ph.photo.note ? `（${ph.photo.note}）` : ''
          }`
        );
      }
    }
  }

  if (exerciseAgg.size > 0) {
    lines.push('');
    lines.push(
      `## ${packagedPhotos.length > 0 ? '五' : '四'}、本周期各动作训练量汇总`
    );
    const sortedAgg = Array.from(exerciseAgg.values()).sort(
      (a, b) => b.sets - a.sets
    );
    for (const item of sortedAgg) {
      lines.push(
        `- ${item.name}${item.weight ? `（${item.weight}）` : ''}：共 ${
          item.sets
        } 组，累计 ${item.totalVal}${item.unit}，本周期单组最高 ${item.bestSetVal}${
          item.unit
        }`
      );
    }
  }

  if (exercisePBs.length > 0) {
    lines.push('');
    lines.push('## 历史个人最佳参考（PB）');
    for (const pb of exercisePBs.slice(0, 10)) {
      lines.push(
        `- ${pb.exerciseName}${
          pb.weightLabel ? `（${pb.weightLabel.split(' ')[0]}）` : ''
        }：单组最高 ${pb.bestValue}${pb.unit}（历史累计 ${pb.totalSets} 组）`
      );
    }
  }

  const chosenFocuses =
    focuses.length > 0
      ? GEMINI_FOCUS_OPTIONS.filter((opt) => focuses.includes(opt.id))
      : GEMINI_FOCUS_OPTIONS;

  lines.push('');
  lines.push('## 请你重点帮我分析并输出');
  chosenFocuses.forEach((opt, idx) => {
    lines.push(`${idx + 1}. **${opt.label}**：${opt.promptLine}`);
  });
  lines.push(
    '请使用清晰简洁的中文分点回答，结论诚实直接、动作数量明确，方便我下次去公园直接照着练。'
  );

  const structuredPayload = {
    exportedAt: new Date().toISOString(),
    rangeLabel,
    summary: {
      activeDays: sortedDates.length,
      streakDays,
      challengeCompletedDays: completedChallengeTotal,
      challengeBaselineSec: calibration.baselineSec,
      plankPersonalBestSec: personalBestSec,
      rangePlankSessions: filteredPlanks.length,
      rangePlankTotalSec: totalRangePlankSec,
      rangeStrengthSets: totalRangeStrengthSets,
      attachedPhotosCount: packagedPhotos.length,
    },
    photos: packagedPhotos.map((p) => ({
      filename: p.shortFilename,
      zipPath: p.zipPath,
      dateKey: p.photo.dateKey,
      note: p.photo.note ?? '',
    })),
    dailyWeights: filteredWeights,
    plankRecords: filteredPlanks,
    strengthLogs: filteredStrength,
    exercisePBs,
  };

  return {
    markdown: lines.join('\n'),
    rangeLabel,
    activeDaysCount: sortedDates.length,
    plankSessionsCount: filteredPlanks.length,
    strengthSetsCount: totalRangeStrengthSets,
    packagedPhotos,
    structuredJson: JSON.stringify(structuredPayload, null, 2),
  };
}

/**
 * Bundles the Gemini prompt Markdown, raw structured JSON, and all selected
 * physique photos into a single standard UTF-8 .zip archive.
 */
export function createGeminiResourceZipBlob(report: GeneratedGeminiReport): Blob {
  const files: ZipInputFile[] = [
    {
      path: '00_发给Gemini的训练与身材复盘提示词.md',
      data: report.markdown,
    },
    {
      path: 'raw_data/training_summary.json',
      data: report.structuredJson,
    },
  ];

  for (const item of report.packagedPhotos) {
    files.push({
      path: item.zipPath,
      data: dataUrlToBytes(item.photo.dataUrl),
    });
  }

  return buildZipBlob(files);
}

/**
 * Reliable copy helper that works on both modern browsers and Android WebView / Capacitor.
 */
export async function copyTextReliable(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
