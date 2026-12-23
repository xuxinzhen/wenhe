import { useRef } from 'react';
import {
  Activity,
  Camera,
  FileVideo,
  Loader2,
  RefreshCw,
  Video,
  Volume2,
  AlertTriangle,
  Plus,
} from 'lucide-react';
import type { CoachState } from '../api/server';
import type { CoachSource, VideoCoachStatus } from '../hooks/useVideoCoach';
import { formatClock } from '../data/plankData';

interface VideoCoachStageProps {
  label: string;
  kind: 'reps' | 'hold';
  target: number;
  source: CoachSource;
  onChangeSource: (s: CoachSource) => void;
  file: File | null;
  onPickFile: (f: File | null) => void;
  fileStartSec: number;
  onFileStartSec: (n: number) => void;
  status: VideoCoachStatus;
  error: string | null;
  coachState: CoachState | null;
  previewRef: React.RefObject<HTMLCanvasElement | null>;
  fps: number;
  poseMs: number;
  reps: number;
  holdSec: number;
  onRestart: () => void;
  onUseVoice: () => void;
  onManualAdd?: () => void;
}

const PHASE_LABEL: Record<string, string> = {
  up: '推起 / 顶端',
  down: '下放 / 底端',
  hold: '保持中',
  w: 'W 字',
  y: 'Y 字',
};

/**
 * Live video-coaching stage shown inside the 居家三件套 overlay.
 * Camera frames (or a local demo video) are streamed to the PC server, which
 * returns pose state; this component renders the preview + telemetry overlays.
 */
export function VideoCoachStage({
  label,
  kind,
  target,
  source,
  onChangeSource,
  file,
  onPickFile,
  fileStartSec,
  onFileStartSec,
  status,
  error,
  coachState,
  previewRef,
  fps,
  poseMs,
  reps,
  holdSec,
  onRestart,
  onUseVoice,
  onManualAdd,
}: VideoCoachStageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const live = status === 'live';
  const form = coachState?.form;
  const phase = coachState?.phase || '';
  const ready = Boolean(coachState?.ready);
  const formColor =
    form?.level === 'tip'
      ? 'bg-amber-500/15 border-amber-400/45 text-amber-100'
      : 'bg-[#C8F53B]/12 border-[#C8F53B]/40 text-[#E9FFA8]';

  return (
    <div className="space-y-2.5 shrink-0">
      <div className="relative rounded-3xl overflow-hidden bg-[#0D1015] border border-white/10 mx-auto w-full max-w-[300px] aspect-[3/4]">
        <canvas
          ref={previewRef}
          className={`w-full h-full object-cover ${live ? 'opacity-100' : 'opacity-25'}`}
        />

        {/* Top status row */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <span
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-md border ${
              live
                ? 'bg-black/55 border-[#C8F53B]/45 text-[#C8F53B]'
                : status === 'error'
                ? 'bg-rose-950/70 border-rose-500/40 text-rose-200'
                : 'bg-black/55 border-white/15 text-[#D3DCE6]'
            }`}
          >
            {live ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-[#C8F53B] animate-pulse" />
                视频陪练 · 实时识别
              </>
            ) : status === 'error' ? (
              <>
                <AlertTriangle className="w-3 h-3" />
                视频识别异常
              </>
            ) : (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                正在开启摄像头…
              </>
            )}
          </span>
          {live && (
            <span className="px-2 py-1 rounded-lg text-[10px] font-medium bg-black/55 border border-white/12 text-[#B9C4D2] tabular-nums backdrop-blur-md flex items-center gap-1">
              <Activity className="w-3 h-3 text-[#C8F53B]" />
              {Math.round(fps)} FPS · {Math.round(poseMs)}ms
            </span>
          )}
        </div>

        {/* Center hint when not live */}
        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 gap-3">
            {status === 'starting' ? (
              <>
                <Loader2 className="w-7 h-7 text-[#C8F53B] animate-spin" />
                <p className="text-xs text-[#B9C4D2] leading-relaxed">
                  正在连接本机识别服务并打开摄像头…
                </p>
              </>
            ) : status === 'error' ? (
              <>
                <AlertTriangle className="w-7 h-7 text-rose-300" />
                <p className="text-xs text-rose-100 leading-relaxed">{error}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onRestart}
                    className="min-h-9 px-3 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    重试
                  </button>
                  <button
                    type="button"
                    onClick={onUseVoice}
                    className="min-h-9 px-3 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    改用语音节奏
                  </button>
                </div>
              </>
            ) : (
              <>
                <Video className="w-7 h-7 text-[#C8F53B]" />
                <p className="text-xs text-[#B9C4D2] leading-relaxed">
                  把手机放在瑜伽垫头端、镜头沿身体方向俯拍；点「立即开始」后自动开启识别。
                </p>
              </>
            )}
          </div>
        )}

        {/* Live telemetry overlays */}
        {live && (
          <>
            <div className="absolute left-2.5 top-11 flex flex-col gap-1.5 items-start">
              {ready && phase && (
                <span className="px-2 py-1 rounded-lg text-[11px] font-bold bg-[#38BDF8]/20 border border-sky-400/40 text-sky-200 backdrop-blur-md">
                  {PHASE_LABEL[phase] || phase}
                </span>
              )}
              {!ready && (
                <span className="px-2 py-1 rounded-lg text-[11px] font-medium bg-black/55 border border-white/12 text-[#B9C4D2] backdrop-blur-md">
                  对准身体 · 等待识别…
                </span>
              )}
              {kind === 'reps' && coachState?.metrics && (
                <span className="px-2 py-1 rounded-lg text-[10px] bg-black/55 border border-white/10 text-[#B9C4D2] tabular-nums backdrop-blur-md">
                  {typeof coachState.metrics.depth === 'number' &&
                    `下放 ${coachState.metrics.depth.toFixed(2)}`}
                  {typeof coachState.metrics.lock_elb === 'number' &&
                    ` · 肘 ${Math.round(coachState.metrics.lock_elb)}°`}
                  {typeof coachState.metrics.amp === 'number' &&
                    `幅度 ${coachState.metrics.amp.toFixed(2)}`}
                </span>
              )}
              {kind === 'hold' && coachState?.metrics && coachState.metrics.checked && (
                <span className="px-2 py-1 rounded-lg text-[10px] bg-black/55 border border-white/10 text-[#B9C4D2] tabular-nums backdrop-blur-md">
                  {coachState.metrics.steady ? '核心稳定' : '注意前滑 / 晃动'}
                </span>
              )}
            </div>

            {/* Bottom gradient: count + coach bubble */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3.5 pt-8 pb-3 space-y-2">
              <div className="flex items-end justify-between gap-2">
                <div className="text-left">
                  <p className="text-[10px] text-[#C8F53B] font-semibold">{label}</p>
                  {kind === 'reps' ? (
                    <p className="font-timer leading-none text-[#F4F6F8]">
                      <span className="text-4xl font-bold tabular-nums">
                        {String(reps).padStart(2, '0')}
                      </span>
                      <span className="text-lg text-[#8E98A8] tabular-nums">
                        {' '}
                        / {target}
                      </span>
                    </p>
                  ) : (
                    <p className="font-timer text-4xl font-bold leading-none text-[#F4F6F8] tabular-nums">
                      {formatClock(Math.max(0, Math.floor(holdSec)))}
                      <span className="text-lg text-[#8E98A8]"> / {formatClock(target)}</span>
                    </p>
                  )}
                </div>
                {onManualAdd && kind === 'reps' && (
                  <button
                    type="button"
                    onClick={onManualAdd}
                    className="min-h-9 px-2.5 rounded-xl bg-white/[0.1] border border-white/15 text-[11px] font-semibold text-[#F4F6F8] flex items-center gap-1 backdrop-blur-md shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    手动计 1 次
                  </button>
                )}
              </div>
              {form && (
                <div
                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] leading-snug backdrop-blur-md ${formColor}`}
                >
                  {form.text}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Source selector / demo file row */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => onChangeSource('camera')}
          className={`min-h-8 px-2.5 rounded-lg border font-medium flex items-center gap-1 ${
            source === 'camera'
              ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
              : 'bg-white/[0.04] border-white/8 text-[#9AA5B4]'
          }`}
        >
          <Camera className="w-3 h-3" />
          手机/电脑摄像头
        </button>
        <button
          type="button"
          onClick={() => onChangeSource('file')}
          className={`min-h-8 px-2.5 rounded-lg border font-medium flex items-center gap-1 ${
            source === 'file'
              ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
              : 'bg-white/[0.04] border-white/8 text-[#9AA5B4]'
          }`}
        >
          <FileVideo className="w-3 h-3" />
          视频文件模拟
        </button>
        {source === 'file' && (
          <>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-8 px-2.5 rounded-lg border border-white/10 bg-white/[0.06] text-[#E4EAF1] font-medium max-w-[150px] truncate"
            >
              {file ? file.name : '选择本地视频…'}
            </button>
            <label className="flex items-center gap-1 text-[#9AA5B4]">
              起点
              <input
                type="number"
                min={0}
                max={600}
                step={0.5}
                value={fileStartSec}
                onChange={(e) => onFileStartSec(Math.max(0, Number(e.target.value) || 0))}
                className="w-12 h-8 rounded-lg bg-[#0D1015] border border-white/12 text-center text-[#F4F6F8] tabular-nums"
              />
              秒
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
            />
          </>
        )}
      </div>
    </div>
  );
}
