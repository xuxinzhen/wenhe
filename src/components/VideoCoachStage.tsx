import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileVideo,
  FlipHorizontal2,
  Focus,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  SwitchCamera,
  Volume2,
  X,
} from 'lucide-react';
import type { CoachState } from '../api/server';
import type {
  CameraControls,
  CameraStatus,
  CoachSource,
  CoachWsStatus,
} from '../hooks/useVideoCoach';
import { formatClock } from '../data/plankData';
import {
  PostureSilhouetteOverlay,
  type SilhouetteExerciseId,
} from './PostureSilhouetteOverlay';

export type VideoStageMode = 'framing' | 'active' | 'rest';

interface VideoCoachStageProps {
  mode: VideoStageMode;
  exerciseId: SilhouetteExerciseId;
  label: string;
  exerciseCue: string;
  kind: 'reps' | 'hold';
  target: number;
  source: CoachSource;
  onChangeSource: (s: CoachSource) => void;
  file: File | null;
  onPickFile: (f: File | null) => void;
  fileStartSec: number;
  onFileStartSec: (n: number) => void;
  cameraStatus: CameraStatus;
  wsStatus: CoachWsStatus;
  cameraError: string | null;
  wsError: string | null;
  coachState: CoachState | null;
  bindVideoEl: (el: HTMLVideoElement | null) => void;
  fps: number;
  poseMs: number;
  reps: number;
  holdSec: number;
  /** Prep countdown remaining in framing mode (null when waiting for user to tap start). */
  prepCountdown: number | null;
  /** Currently spoken voice caption text (unified across Zhixia & coach form tips). */
  liveCaption: string | null;
  camera: CameraControls;
  onRestartCamera: () => void;
  onRestartAnalysis: () => void;
  onUseVoice: () => void;
  onManualAdd?: () => void;
}

const PHASE_LABEL: Record<string, string> = {
  up: '推起吐气',
  down: '慢放吸气',
  hold: '核心稳定保持',
  w: 'W 字展开',
  y: 'Y 字上举',
};

const FOCUS_LABEL: Record<string, string> = {
  continuous: '连续自动',
  'single-shot': '单次对焦',
  manual: '手动调焦',
};

function shortDeviceLabel(label: string, index: number): string {
  const l = (label || '').toLowerCase();
  const pos =
    l.includes('front') || l.includes('user') || l.includes('前置')
      ? '前置'
      : l.includes('back') || l.includes('rear') || l.includes('environment') || l.includes('后置')
      ? '后置'
      : '镜头';
  const m = /camera2\s*(\d+)/i.exec(label || '') || /(\d+)\s*$/.exec(label || '');
  const n = m ? Number(m[1]) + 1 : index + 1;
  return `${pos} ${n}`;
}

/**
 * Full-bleed live video coaching viewport.
 * - Uses a real DOM <video> element for smooth hardware-accelerated preview across prep/active/rest.
 * - Zero floating telemetry pill clutter; single bottom focal anchor + clean camera settings sheet.
 */
export function VideoCoachStage({
  mode,
  exerciseId,
  label,
  exerciseCue,
  kind,
  target,
  source,
  onChangeSource,
  file,
  onPickFile,
  fileStartSec,
  onFileStartSec,
  cameraStatus,
  wsStatus,
  cameraError,
  wsError,
  coachState,
  bindVideoEl,
  fps,
  poseMs,
  reps,
  holdSec,
  prepCountdown,
  liveCaption,
  camera,
  onRestartCamera,
  onRestartAnalysis,
  onUseVoice,
  onManualAdd,
}: VideoCoachStageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [focusFlash, setFocusFlash] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showSilhouette, setShowSilhouette] = useState(true);

  const cameraReady = cameraStatus === 'ready';
  const cameraLoading = cameraStatus === 'starting' || cameraStatus === 'idle';
  const cameraFailed = cameraStatus === 'error';

  const form = coachState?.form ?? null;
  const phase = coachState?.phase ?? '';
  const bodyReady = Boolean(coachState?.ready);
  const personVisible = Boolean(coachState?.ok);

  // Auto-open settings sheet when user switches to file mode without a file chosen yet
  useEffect(() => {
    if (source === 'file' && !file) {
      setSheetOpen(true);
    }
  }, [source, file]);

  const handleTapPreview = () => {
    if (!cameraReady || source !== 'camera' || mode === 'rest') return;
    if (camera.caps.focusModes.length > 0) {
      camera.triggerFocus();
      setFocusFlash(true);
      window.setTimeout(() => setFocusFlash(false), 850);
    }
  };

  // Compute transform for rotation + front-camera mirroring cleanly on the DOM <video>
  const rot = camera.rotation;
  const rotSwap = rot === 90 || rot === 270;
  const transformParts: string[] = [];
  if (camera.mirrored && source === 'camera') transformParts.push('scaleX(-1)');
  if (rot !== 0) transformParts.push(`rotate(${rot}deg)`);
  // When rotated 90°/270° inside a portrait viewport, scale up subtly so it fills cleanly
  if (rotSwap) transformParts.push('scale(1.34)');
  const videoTransform = transformParts.length > 0 ? transformParts.join(' ') : undefined;

  const progressRatio =
    kind === 'reps'
      ? Math.min(1, reps / Math.max(1, target))
      : Math.min(1, holdSec / Math.max(1, target));

  const wideZoom =
    camera.caps.zoom && camera.caps.zoom.min >= 0.45 && camera.caps.zoom.min < 0.95
      ? camera.caps.zoom
      : null;

  const hasFocusCaps = camera.caps.focusModes.length > 0;

  // Choose single unified coaching message: prioritize active form correction > live voice > praise
  const activeTip =
    mode === 'active' && form && form.level === 'tip'
      ? { tone: 'tip' as const, text: form.text }
      : liveCaption
      ? { tone: 'voice' as const, text: liveCaption }
      : mode === 'active' && form
      ? { tone: 'praise' as const, text: form.text }
      : null;

  return (
    <div className="absolute inset-0 bg-[#07090C] overflow-hidden select-none">
      {/* Hardware-accelerated full-bleed DOM <video> (kept warm across prep / active / rest) */}
      <video
        ref={bindVideoEl}
        autoPlay
        playsInline
        muted
        onClick={handleTapPreview}
        style={{ transform: videoTransform }}
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          cameraReady ? 'opacity-100' : 'opacity-0'
        } ${cameraReady && source === 'camera' && mode !== 'rest' ? 'cursor-pointer' : ''}`}
      />

      {/* Rest mode keeps camera warm underneath a calm dark frosted scrim */}
      {mode === 'rest' && (
        <div className="absolute inset-0 z-10 bg-[#07090C]/78 backdrop-blur-md pointer-events-none" />
      )}

      {/* Expected Posture Silhouette Overlay (framing + active unaligned guidance) */}
      {cameraReady && mode !== 'rest' && showSilhouette && (
        <PostureSilhouetteOverlay
          exerciseId={exerciseId}
          mode={mode}
          aligned={bodyReady}
          personVisible={personVisible}
        />
      )}

      {/* Minimal framing corner brackets when user hides the silhouette */}
      {mode === 'framing' && cameraReady && !showSilhouette && (
        <div className="absolute inset-0 z-10 pointer-events-none">
          <div className="absolute inset-x-6 top-[calc(env(safe-area-inset-top)+78px)] bottom-[calc(env(safe-area-inset-bottom)+176px)]">
            <span className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-[#C8F53B]/75 rounded-tl-md" />
            <span className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-[#C8F53B]/75 rounded-tr-md" />
            <span className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-[#C8F53B]/75 rounded-bl-md" />
            <span className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-[#C8F53B]/75 rounded-br-md" />
          </div>
        </div>
      )}

      {/* 5-second walk-to-mat countdown overlay */}
      {mode === 'framing' && cameraReady && prepCountdown !== null && prepCountdown > 0 && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/45 pointer-events-none">
          <p className="text-xs font-semibold tracking-wide text-[#E4EAF1] mb-2">
            请退到瑜伽垫对齐剪影就位
          </p>
          <div className="font-timer text-[112px] leading-none font-bold text-[#C8F53B] tabular-nums drop-shadow-2xl">
            {prepCountdown}
          </div>
        </div>
      )}

      {/* Quick Right-Side Camera Controls (clean 44px touch targets, hidden during rest) */}
      {mode !== 'rest' && (
        <div className="absolute right-3 top-[calc(env(safe-area-inset-top)+66px)] z-30 flex flex-col gap-2">
          {source === 'camera' && (
            <button
              type="button"
              onClick={camera.toggleFacingMode}
              className="w-11 h-11 rounded-2xl bg-black/55 hover:bg-black/75 border border-white/18 text-[#F4F6F8] backdrop-blur-md flex items-center justify-center active:scale-95 transition-transform"
              aria-label={camera.facingMode === 'environment' ? '切换前置镜头' : '切换后置镜头'}
              title={camera.facingMode === 'environment' ? '切前置' : '切后置'}
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSilhouette((s) => !s)}
            className={`w-11 h-11 rounded-2xl border backdrop-blur-md flex items-center justify-center active:scale-95 transition-colors ${
              showSilhouette
                ? 'bg-[#C8F53B]/20 border-[#C8F53B]/55 text-[#C8F53B]'
                : 'bg-black/55 hover:bg-black/75 border-white/18 text-[#9AA5B4]'
            }`}
            aria-label={showSilhouette ? '隐藏姿势剪影' : '显示姿势剪影'}
            title={showSilhouette ? '隐藏姿势剪影' : '显示姿势剪影'}
          >
            {showSilhouette ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={camera.rotate}
            className="w-11 h-11 rounded-2xl bg-black/55 hover:bg-black/75 border border-white/18 text-[#F4F6F8] backdrop-blur-md flex items-center justify-center active:scale-95 transition-transform"
            aria-label="旋转画面 90 度"
            title="旋转 90°"
          >
            <RotateCw className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setSheetOpen((o) => !o)}
            className={`w-11 h-11 rounded-2xl border backdrop-blur-md flex items-center justify-center active:scale-95 transition-colors ${
              sheetOpen
                ? 'bg-[#C8F53B] border-[#C8F53B] text-[#0B0D10]'
                : 'bg-black/55 hover:bg-black/75 border-white/18 text-[#F4F6F8]'
            }`}
            aria-label="摄像头与画面设置"
            title="画面设置"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Tap-to-focus feedback */}
      {focusFlash && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
          <div className="w-16 h-16 rounded-2xl border-2 border-[#C8F53B]/90 flex items-center justify-center bg-black/25">
            <Focus className="w-5 h-5 text-[#C8F53B]" />
          </div>
        </div>
      )}

      {/* Camera Loading / Error Overlay (only when camera itself isn't ready and not resting) */}
      {mode !== 'rest' && !cameraReady && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center px-6 gap-4 bg-[#07090C]/92">
          {cameraLoading ? (
            <>
              <Loader2 className="w-9 h-9 text-[#C8F53B] animate-spin" />
              <div className="space-y-1 max-w-xs">
                <p className="text-sm font-semibold text-[#F4F6F8]">
                  {source === 'file' ? '正在载入本地视频…' : '正在打开摄像头…'}
                </p>
                <p className="text-xs text-[#9AA5B4] leading-relaxed">
                  首次使用请在浏览器弹窗中点击「允许摄像头访问」
                </p>
              </div>
            </>
          ) : cameraFailed ? (
            <>
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-rose-300" />
              </div>
              <div className="space-y-1.5 max-w-xs">
                <p className="text-sm font-bold text-[#F4F6F8]">摄像头暂时未能开启</p>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">{cameraError}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onRestartCamera}
                  className="min-h-11 px-4 rounded-2xl bg-white/[0.1] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>重试打开</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeSource('file');
                    setSheetOpen(true);
                  }}
                  className="min-h-11 px-4 rounded-2xl bg-white/[0.1] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileVideo className="w-4 h-4" />
                  <span>用本地视频</span>
                </button>
                <button
                  type="button"
                  onClick={onUseVoice}
                  className="min-h-11 px-4 rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>纯语音陪练</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Bottom Focal Anchor: Framing Mode */}
      {mode === 'framing' && (
        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-4 pt-14 pb-[calc(env(safe-area-inset-bottom)+84px)] pointer-events-none">
          <div className="max-w-xl mx-auto space-y-2">
            {liveCaption && (
              <div className="flex items-start gap-2 rounded-2xl bg-black/65 border-l-2 border-[#C8F53B] px-3 py-2 backdrop-blur-md">
                <Mic className="w-3.5 h-3.5 text-[#C8F53B] shrink-0 mt-0.5" />
                <p className="text-xs text-[#F4F6F8] leading-snug">{liveCaption}</p>
              </div>
            )}
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p
                  className={`text-xs font-semibold truncate ${
                    wsStatus === 'live' && bodyReady
                      ? 'text-[#C8F53B]'
                      : wsStatus === 'live'
                      ? 'text-amber-300'
                      : 'text-[#C8F53B]'
                  }`}
                >
                  {!cameraReady
                    ? '正在准备画面'
                    : wsStatus === 'live' && bodyReady
                    ? '动作已准备好 · 姿势已就位'
                    : wsStatus === 'live' && personVisible
                    ? '姿势未就位 · 请按剪影调整'
                    : wsStatus === 'live'
                    ? '未检测到人像 · 请入镜对齐'
                    : '机位预览就绪'}{' '}
                  · {label}
                </p>
                <p className="text-sm font-medium text-[#F4F6F8] mt-0.5 leading-snug">
                  {wsStatus === 'live' && bodyReady
                    ? '姿态识别已锁定，点击「立即开始」或直接开练'
                    : '竖放手机在垫子头端，按屏幕剪影摆好姿势'}
                </p>
                <p className="text-xs text-[#B9C4D2] mt-0.5 truncate">{exerciseCue}</p>
              </div>
              <div className="text-right shrink-0">
                <span className="font-timer text-2xl font-bold text-white tabular-nums">
                  {kind === 'reps' ? `${target} 次` : formatClock(target)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Focal Anchor: Active Workout Mode */}
      {mode === 'active' && (
        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-4 pt-16 pb-[calc(env(safe-area-inset-bottom)+86px)] pointer-events-none">
          <div className="max-w-xl mx-auto space-y-2.5">
            {/* Non-blocking WS disconnect bar (camera stays alive!) */}
            {cameraReady && wsStatus === 'error' && wsError && (
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-rose-950/85 border border-rose-400/40 px-3 py-2 backdrop-blur-md pointer-events-auto">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                  <p className="text-xs text-rose-100 truncate">{wsError}</p>
                </div>
                <button
                  type="button"
                  onClick={onRestartAnalysis}
                  className="min-h-8 px-2.5 rounded-xl bg-rose-500/25 border border-rose-300/40 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  重连
                </button>
              </div>
            )}

            {/* Unified Coaching / Voice Caption Bar */}
            {activeTip && (
              <div
                className={`flex items-start gap-2 rounded-2xl px-3.5 py-2.5 backdrop-blur-md border-l-2 ${
                  activeTip.tone === 'tip'
                    ? 'bg-amber-950/80 border-amber-400 text-amber-50'
                    : activeTip.tone === 'praise'
                    ? 'bg-[#16220B]/85 border-[#C8F53B] text-[#F2FFCC]'
                    : 'bg-black/70 border-[#C8F53B] text-[#F4F6F8]'
                }`}
              >
                {activeTip.tone === 'tip' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                ) : activeTip.tone === 'praise' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#C8F53B] shrink-0 mt-0.5" />
                ) : (
                  <Mic className="w-4 h-4 text-[#C8F53B] shrink-0 mt-0.5" />
                )}
                <p className="text-xs font-medium leading-snug">{activeTip.text}</p>
              </div>
            )}

            {/* Primary Dominant Metric + Action Row */}
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#C8F53B] truncate">{label}</span>
                  <span className="text-white/40">·</span>
                  <span
                    className={`truncate font-medium ${
                      bodyReady
                        ? 'text-[#C8F53B]'
                        : coachState
                        ? 'text-amber-300'
                        : 'text-[#D3DCE6]'
                    }`}
                  >
                    {wsStatus === 'connecting'
                      ? '连接识别引擎…'
                      : !personVisible && coachState
                      ? '未检测到人像 · 请入镜'
                      : !bodyReady && coachState
                      ? '动作未准备好 · 请对齐剪影'
                      : bodyReady && phase
                      ? `姿势已就位 · ${PHASE_LABEL[phase] || phase}`
                      : bodyReady
                      ? '姿势已就位 · 识别中'
                      : '正在捕捉动作'}
                  </span>
                </div>

                {kind === 'reps' ? (
                  <div className="font-timer leading-none text-white mt-1 drop-shadow-lg">
                    <span className="text-[64px] font-bold tabular-nums tracking-tight">
                      {String(reps).padStart(2, '0')}
                    </span>
                    <span className="text-2xl text-white/65 tabular-nums ml-1.5">
                      / {target}
                    </span>
                  </div>
                ) : (
                  <div className="font-timer leading-none text-white mt-1 drop-shadow-lg tabular-nums">
                    <span className="text-[56px] font-bold tracking-tight">
                      {formatClock(Math.max(0, Math.floor(holdSec)))}
                    </span>
                    <span className="text-2xl text-white/65 ml-1.5">
                      / {formatClock(target)}
                    </span>
                  </div>
                )}
              </div>

              {onManualAdd && kind === 'reps' && (
                <button
                  type="button"
                  onClick={onManualAdd}
                  className="min-h-11 px-3.5 rounded-2xl bg-black/65 hover:bg-black/80 border border-white/22 text-xs font-semibold text-white flex items-center gap-1.5 backdrop-blur-md whitespace-nowrap shrink-0 pointer-events-auto active:scale-95 transition-transform"
                >
                  <Plus className="w-4 h-4 text-[#C8F53B]" />
                  <span>手动 +1</span>
                </button>
              )}
            </div>

            {/* Clean Progress Hairline */}
            <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[#C8F53B] transition-all duration-300"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Clean Bottom Sheet: Camera & Video Settings */}
      {sheetOpen && mode !== 'rest' && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-end justify-center"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl bg-[#12161D] border-t border-white/12 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+20px)] space-y-4 max-h-[76dvh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle */}
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" />

            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#F4F6F8]">摄像头与画面设置</h3>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/[0.06] text-[#CBD5E1] flex items-center justify-center"
                aria-label="关闭设置"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Source Switch */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeSource('camera')}
                className={`min-h-11 px-3 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  source === 'camera'
                    ? 'bg-[#C8F53B]/15 border-[#C8F53B]/55 text-[#C8F53B]'
                    : 'bg-white/[0.04] border-white/10 text-[#9AA5B4]'
                }`}
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>实时摄像头</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeSource('file')}
                className={`min-h-11 px-3 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  source === 'file'
                    ? 'bg-[#C8F53B]/15 border-[#C8F53B]/55 text-[#C8F53B]'
                    : 'bg-white/[0.04] border-white/10 text-[#9AA5B4]'
                }`}
              >
                <FileVideo className="w-4 h-4 shrink-0" />
                <span>本地视频模拟</span>
              </button>
            </div>

            {/* File Simulation Picker */}
            {source === 'file' && (
              <div className="rounded-2xl bg-[#0B0E13] border border-white/8 p-3.5 space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 min-h-11 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-[#F4F6F8] truncate"
                  >
                    {file ? file.name : '点击选择本地训练视频…'}
                  </button>
                  <label className="flex items-center gap-1.5 text-xs text-[#9AA5B4] shrink-0">
                    <span>起点</span>
                    <input
                      type="number"
                      min={0}
                      max={600}
                      step={0.5}
                      value={fileStartSec}
                      onChange={(e) =>
                        onFileStartSec(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-14 h-10 rounded-xl bg-[#14181F] border border-white/12 text-center text-[#F4F6F8] tabular-nums"
                    />
                    <span>秒</span>
                  </label>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
                />
              </div>
            )}

            {/* Live Camera Controls */}
            {source === 'camera' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={camera.toggleFacingMode}
                    className="min-h-11 px-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-[#F4F6F8] flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <SwitchCamera className="w-4 h-4 text-[#C8F53B] shrink-0" />
                    <span>{camera.facingMode === 'environment' ? '当前后置' : '当前前置'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => camera.setMirrored(!camera.mirrored)}
                    className={`min-h-11 px-2.5 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      camera.mirrored
                        ? 'bg-[#C8F53B]/15 border-[#C8F53B]/50 text-[#C8F53B]'
                        : 'bg-white/[0.05] border-white/10 text-[#D3DCE6]'
                    }`}
                  >
                    <FlipHorizontal2 className="w-4 h-4 shrink-0" />
                    <span>{camera.mirrored ? '镜像已开' : '镜像已关'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={camera.rotate}
                    className="min-h-11 px-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-[#F4F6F8] flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCw className="w-4 h-4 text-[#C8F53B] shrink-0" />
                    <span>旋转 {camera.rotation}°</span>
                  </button>
                </div>

                {/* Multi-lens picker */}
                {camera.devices.length > 1 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-[#9AA5B4]">切换具体镜头</p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => camera.setDevice(null)}
                        className={`min-h-9 px-3 rounded-xl text-xs font-semibold border ${
                          camera.deviceId === null
                            ? 'bg-[#C8F53B]/15 border-[#C8F53B]/50 text-[#C8F53B]'
                            : 'bg-white/[0.04] border-white/10 text-[#9AA5B4]'
                        }`}
                      >
                        自动
                      </button>
                      {camera.devices.map((d, i) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => camera.setDevice(d.id)}
                          title={d.label}
                          className={`min-h-9 px-3 rounded-xl text-xs font-semibold border ${
                            camera.deviceId === d.id
                              ? 'bg-[#C8F53B]/15 border-[#C8F53B]/50 text-[#C8F53B]'
                              : 'bg-white/[0.04] border-white/10 text-[#9AA5B4]'
                          }`}
                        >
                          {shortDeviceLabel(d.label, i)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Hardware Zoom & Focus (shown only when device supports it) */}
                {(wideZoom || camera.caps.zoom || hasFocusCaps) && (
                  <div className="rounded-2xl bg-[#0B0E13] border border-white/8 p-3.5 space-y-3">
                    {wideZoom && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#9AA5B4]">视角预设</span>
                        <div className="flex items-center gap-1.5">
                          {[
                            { v: wideZoom.min, text: `${wideZoom.min.toFixed(1)}x 广角` },
                            ...(wideZoom.max >= 1 ? [{ v: 1, text: '1.0x 标准' }] : []),
                          ].map((p) => (
                            <button
                              key={p.v}
                              type="button"
                              disabled={!cameraReady}
                              onClick={() => camera.setZoom(p.v)}
                              className={`min-h-9 px-3 rounded-xl text-xs font-semibold border disabled:opacity-40 ${
                                Math.abs(camera.zoom - p.v) < 0.05
                                  ? 'bg-[#C8F53B]/15 border-[#C8F53B]/50 text-[#C8F53B]'
                                  : 'bg-white/[0.04] border-white/10 text-[#9AA5B4]'
                              }`}
                            >
                              {p.text}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {camera.caps.zoom && (
                      <label className="flex items-center gap-3 text-xs text-[#9AA5B4]">
                        <span className="w-10 shrink-0">变焦</span>
                        <input
                          type="range"
                          min={camera.caps.zoom.min}
                          max={camera.caps.zoom.max}
                          step={camera.caps.zoom.step}
                          value={camera.zoom}
                          onChange={(e) => camera.setZoom(Number(e.target.value))}
                          className="flex-1 accent-[#C8F53B]"
                        />
                        <span className="w-10 text-right tabular-nums text-[#F4F6F8]">
                          {camera.zoom.toFixed(1)}x
                        </span>
                      </label>
                    )}

                    {hasFocusCaps && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#9AA5B4]">对焦模式</span>
                        <div className="flex items-center gap-1.5">
                          {camera.caps.focusModes.map((m) => (
                            <button
                              key={m}
                              type="button"
                              disabled={!cameraReady}
                              onClick={() =>
                                m === 'single-shot'
                                  ? camera.triggerFocus()
                                  : camera.setFocusMode(m)
                              }
                              className={`min-h-9 px-2.5 rounded-xl text-xs font-semibold border disabled:opacity-40 ${
                                camera.focusMode === m
                                  ? 'bg-[#C8F53B]/15 border-[#C8F53B]/50 text-[#C8F53B]'
                                  : 'bg-white/[0.04] border-white/10 text-[#9AA5B4]'
                              }`}
                            >
                              {FOCUS_LABEL[m] || m}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {camera.caps.focusDistance && (
                      <label className="flex items-center gap-3 text-xs text-[#9AA5B4]">
                        <span className="w-10 shrink-0">焦距</span>
                        <input
                          type="range"
                          min={camera.caps.focusDistance.min}
                          max={camera.caps.focusDistance.max}
                          step={camera.caps.focusDistance.step}
                          value={camera.focusDistance ?? camera.caps.focusDistance.min}
                          onChange={(e) =>
                            camera.setFocusDistance(Number(e.target.value))
                          }
                          className="flex-1 accent-[#C8F53B]"
                        />
                        <span className="w-10 text-right tabular-nums text-[#F4F6F8]">
                          {(camera.focusDistance ?? camera.caps.focusDistance.min).toFixed(1)}
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {/* Quiet diagnostics row */}
                <div className="flex items-center justify-between text-[11px] text-[#7C8797] tabular-nums px-1">
                  <span>
                    {camera.streamInfo
                      ? `画面 ${camera.streamInfo.width}×${camera.streamInfo.height}`
                      : '等待画面参数'}
                    {wsStatus === 'live' && fps > 0
                      ? ` · ${Math.round(fps)} FPS / ${Math.round(poseMs)}ms`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={camera.resetCamera}
                    className="text-[#CBD5E1] hover:text-white underline underline-offset-2"
                  >
                    重置参数
                  </button>
                </div>
              </div>
            )}

            {/* Clean fallback switch */}
            <div className="pt-1 border-t border-white/8 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onRestartCamera();
                  setSheetOpen(false);
                }}
                className="min-h-11 px-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-[#D3DCE6] flex items-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重启摄像头</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onUseVoice();
                }}
                className="min-h-11 px-3.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-[#C8F53B] flex items-center gap-1.5 whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>切回纯语音陪练</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
