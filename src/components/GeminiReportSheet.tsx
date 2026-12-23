import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  FolderArchive,
  Share2,
  Sparkles,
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
} from '../types';
import type { ExercisePB } from '../utils/storage';
import { formatShortDate, getLocalDateKey } from '../utils/storage';
import {
  GEMINI_FOCUS_OPTIONS,
  buildGeminiTrainingReport,
  copyTextReliable,
  createGeminiResourceZipBlob,
  getPhotosForRange,
  type GeminiAnalysisFocus,
  type GeminiReportRange,
} from '../utils/geminiReport';
import { dataUrlToFile } from '../utils/photoStore';

interface GeminiReportSheetProps {
  open: boolean;
  initialRange?: GeminiReportRange;
  selectedDateKey: string;
  records: WorkoutRecord[];
  strengthLogs: StrengthLogEntry[];
  bodyPhotos: BodyPhotoEntry[];
  dailyWeights?: Record<string, DailyWeightEntry>;
  challengeDays: ChallengeDaySpec[];
  challengeProgress: Record<number, ChallengeDayProgress>;
  calibration: ChallengeCalibration;
  exercisePBs: ExercisePB[];
  personalBestSec: number;
  streakDays: number;
  onClose: () => void;
}

const RANGE_OPTIONS: Array<{ key: GeminiReportRange; label: string }> = [
  { key: 'selected', label: '所选当日' },
  { key: '7d', label: '近 7 天' },
  { key: '30d', label: '近 30 天' },
  { key: 'all', label: '全部记录' },
];

export function GeminiReportSheet({
  open,
  initialRange = '7d',
  selectedDateKey,
  records,
  strengthLogs,
  bodyPhotos,
  dailyWeights,
  challengeDays,
  challengeProgress,
  calibration,
  exercisePBs,
  personalBestSec,
  streakDays,
  onClose,
}: GeminiReportSheetProps) {
  const [range, setRange] = useState<GeminiReportRange>(initialRange);
  const [includeEarliestBaseline, setIncludeEarliestBaseline] = useState(true);
  const [excludedPhotoIds, setExcludedPhotoIds] = useState<string[]>([]);
  const [focuses, setFocuses] = useState<GeminiAnalysisFocus[]>([
    'physique-result',
    'balance',
    'plank-progress',
    'injury-check',
    'next-week-plan',
  ]);
  const [userNote, setUserNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [zipped, setZipped] = useState(false);
  const [shareHint, setShareHint] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setRange(initialRange);
      setExcludedPhotoIds([]);
      setCopied(false);
      setZipped(false);
      setShareHint(null);
    }
  }, [open, initialRange]);

  const candidatePhotos = useMemo(
    () =>
      getPhotosForRange(
        bodyPhotos,
        range,
        selectedDateKey,
        includeEarliestBaseline
      ),
    [bodyPhotos, range, selectedDateKey, includeEarliestBaseline]
  );

  const includedPhotos = useMemo(
    () => candidatePhotos.filter((p) => !excludedPhotoIds.includes(p.id)),
    [candidatePhotos, excludedPhotoIds]
  );

  const report = useMemo(
    () =>
      buildGeminiTrainingReport({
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
        dailyWeights,
        userNote,
      }),
    [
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
      dailyWeights,
      userNote,
    ]
  );

  if (!open) return null;

  const canWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const toggleFocus = (id: GeminiAnalysisFocus) => {
    setFocuses((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const togglePhotoInclude = (id: string) => {
    setExcludedPhotoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCopyPrompt = async () => {
    const ok = await copyTextReliable(report.markdown);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    }
  };

  const handleDownloadZipBundle = () => {
    try {
      const zipBlob = createGeminiResourceZipBlob(report);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      const suffix =
        range === 'selected' ? selectedDateKey : `${range}-${getLocalDateKey()}`;
      a.download = `wenhe-gemini-pack-${suffix}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setZipped(true);
      window.setTimeout(() => setZipped(false), 3200);
    } catch {
      // Fallback gracefully
    }
  };

  const handleNativeShare = async () => {
    if (!canWebShare) {
      await handleCopyPrompt();
      return;
    }
    try {
      const photoFiles = report.packagedPhotos.map((item) =>
        dataUrlToFile(item.photo.dataUrl, item.shortFilename)
      );

      // Copy prompt first so even if target app only reads files, text is right in clipboard!
      await copyTextReliable(report.markdown);

      if (
        photoFiles.length > 0 &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: photoFiles })
      ) {
        await navigator.share({
          title: `稳核训练与身材复盘 · ${report.rangeLabel}`,
          text: report.markdown,
          files: photoFiles,
        });
        setShareHint('已唤起系统分享（提示词也已同步复制到剪贴板）');
      } else {
        await navigator.share({
          title: `稳核训练复盘 · ${report.rangeLabel}`,
          text: report.markdown,
        });
      }
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#14181F] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-3 pb-1 flex justify-center sm:hidden">
          <div className="w-10 h-1.5 rounded-full bg-white/15" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-white/8">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#C8F53B] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>训练数据 + 身材对比照一键打包</span>
            </p>
            <h2 className="text-lg font-bold text-[#F4F6F8] mt-0.5">
              导出资源包给 Gemini Pro
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出面板"
            className="min-h-11 min-w-11 rounded-xl bg-[#1C222B] text-[#D3DCE6] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4 overflow-y-auto pb-safe">
          {/* Range Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F4F6F8]">选择复盘时间范围</span>
              <span className="text-[#8E98A8] tabular-nums">
                {report.activeDaysCount} 天 · {report.strengthSetsCount} 组 ·{' '}
                {report.packagedPhotos.length} 张身材照
              </span>
            </div>
            <div
              role="tablist"
              aria-label="选择导出时间范围"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0B0D10] border border-white/8"
            >
              {RANGE_OPTIONS.map((opt) => {
                const active = range === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRange(opt.key)}
                    className={`min-h-10 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#C8F53B] text-[#0B0D10]'
                        : 'text-[#8E98A8] hover:text-[#F4F6F8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Physique Progress Photos Included in Package */}
          <div className="rounded-2xl bg-[#0F1319] border border-white/8 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F4F6F8] inline-flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-[#A78BFA] shrink-0" />
                <span>
                  打包身材对比照片（已选 {includedPhotos.length}/{candidatePhotos.length} 张）
                </span>
              </span>

              {bodyPhotos.length >= 2 && range !== 'all' && (
                <button
                  type="button"
                  onClick={() => setIncludeEarliestBaseline((prev) => !prev)}
                  className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    includeEarliestBaseline
                      ? 'bg-[#A78BFA]/20 text-[#A78BFA] border border-[#A78BFA]/45'
                      : 'bg-[#171D26] text-[#8E98A8] border border-white/8'
                  }`}
                >
                  {includeEarliestBaseline ? '✓ 附最早首照对比' : '+ 附最早首照对比'}
                </button>
              )}
            </div>

            {candidatePhotos.length === 0 ? (
              <p className="text-xs text-[#8E98A8] leading-relaxed">
                当前时间范围内暂无身材打卡照；你可以在日历里点选任意日期点击「导入身材照片」，后续导出就会自动打包进去让 Gemini 对比成效。
              </p>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {candidatePhotos.map((photo, idx) => {
                  const selected = !excludedPhotoIds.includes(photo.id);
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => togglePhotoInclude(photo.id)}
                      className={`relative w-20 shrink-0 rounded-xl overflow-hidden border-2 transition-all text-left ${
                        selected
                          ? 'border-[#A78BFA] opacity-100'
                          : 'border-white/10 opacity-45'
                      }`}
                    >
                      <div className="aspect-[3/4] bg-[#0B0D10]">
                        <img
                          src={photo.dataUrl}
                          alt={`${photo.dateKey} 身材照`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span
                        className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center ${
                          selected
                            ? 'bg-[#A78BFA] text-[#0B0D10]'
                            : 'bg-black/70 text-transparent border border-white/30'
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                      <div className="bg-black/80 px-1.5 py-1 text-[10px] text-[#E2E8F0] tabular-nums truncate">
                        {idx === 0 && candidatePhotos.length >= 2
                          ? `首 ${formatShortDate(photo.dateKey)}`
                          : formatShortDate(photo.dateKey)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Focus Selection */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#F4F6F8]">
              想让 Gemini 重点分析什么？
            </p>
            <div className="grid grid-cols-2 gap-2">
              {GEMINI_FOCUS_OPTIONS.map((opt) => {
                const checked = focuses.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleFocus(opt.id)}
                    className={`min-h-10 px-3 rounded-xl border text-xs font-medium flex items-center gap-2 text-left transition-colors ${
                      checked
                        ? 'bg-[#C8F53B]/12 border-[#C8F53B]/45 text-[#F4F6F8]'
                        : 'bg-[#0F1319] border-white/8 text-[#8E98A8]'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-[#C8F53B] text-[#0B0D10]'
                          : 'bg-white/8 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Personal Body Feel / Goal Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="gemini-user-note"
              className="block text-xs font-semibold text-[#F4F6F8]"
            >
              补充近期体感或小目标（选填）
            </label>
            <input
              id="gemini-user-note"
              type="text"
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="例如：体重从72降到70kg、想冲单组10个引体、感觉背阔变宽了"
              className="w-full min-h-11 px-3.5 rounded-xl bg-[#0B0D10] border border-white/12 text-xs text-[#F4F6F8] placeholder:text-[#667182] focus:outline-none focus:border-[#C8F53B]"
            />
          </div>

          {/* Live Generated Prompt Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F4F6F8]">提示词内容预览</span>
              <span className="text-[11px] text-[#8E98A8] tabular-nums">
                {report.markdown.length} 字 · 含照片日期索引
              </span>
            </div>
            <pre className="max-h-36 overflow-y-auto rounded-2xl bg-[#0B0D10] border border-white/8 p-3 text-[11px] leading-relaxed text-[#CBD5E1] whitespace-pre-wrap break-words font-sans">
              {report.markdown}
            </pre>
          </div>

          {/* Primary & Secondary Export Actions */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadZipBundle}
              className={`w-full min-h-14 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-lg ${
                zipped
                  ? 'bg-[#22C55E] text-[#0B0D10] shadow-[#22C55E]/20'
                  : 'bg-[#C8F53B] hover:bg-[#d6fc59] text-[#0B0D10] shadow-[#C8F53B]/15'
              }`}
            >
              {zipped ? (
                <>
                  <Check className="w-5 h-5" />
                  <span>
                    已打包下载 .zip（含报告 + {report.packagedPhotos.length} 张身材照）
                  </span>
                </>
              ) : (
                <>
                  <FolderArchive className="w-5 h-5" />
                  <span>
                    一键打包下载资源包（报告
                    {report.packagedPhotos.length > 0
                      ? ` + ${report.packagedPhotos.length}张身材照`
                      : ''}
                    ）
                  </span>
                </>
              )}
            </button>

            <div className={`grid gap-2 ${canWebShare ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className="min-h-11 px-3 rounded-xl bg-[#1C222B] hover:bg-[#252D39] text-xs font-semibold text-[#F4F6F8] flex items-center justify-center gap-1.5"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-[#C8F53B]" />
                    <span>已复制提示词</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-[#C8F53B]" />
                    <span>仅复制提示词</span>
                  </>
                )}
              </button>

              {canWebShare && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="min-h-11 px-3 rounded-xl bg-[#1C222B] hover:bg-[#252D39] text-xs font-semibold text-[#F4F6F8] flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-4 h-4 text-[#A78BFA]" />
                  <span>
                    系统直发
                    {report.packagedPhotos.length > 0 ? '照片+文本' : '文本'}
                  </span>
                </button>
              )}
            </div>

            {shareHint && (
              <p className="text-[11px] text-center text-[#C8F53B]">{shareHint}</p>
            )}
            <p className="text-[11px] text-[#8E98A8] text-center leading-relaxed">
              下载的 .zip 解压后（或直接用「系统直发」）把图片和提示词一起发给 Gemini Pro，即可对照分析身材变化成效
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
