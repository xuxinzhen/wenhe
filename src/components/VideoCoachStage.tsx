import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  FileVideo,
  Focus,
  ChevronDown,
  Loader2,
  RefreshCw,
  Video,
  Volume2,
  AlertTriangle,
  Plus,
  RotateCw,
} from 'lucide-react';
import type { CoachState } from '../api/server';
import type {
  CameraControls,
  CoachSource,
  VideoCoachStatus,
} from '../hooks/useVideoCoach';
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
  camera: CameraControls;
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

const FOCUS_LABEL: Record<string, string> = {
  continuous: '自动',
  'single-shot': '单次',
  manual: '手动',
};

function shortDeviceLabel(label: string, index: number): string {
  const l = (label || '').toLowerCase();
  const pos =
    l.includes('front') || l.includes('user')
      ? '前置'
      : l.includes('back') || l.includes('rear') || l.includes('environment')
      ? '后置'
      : '镜头';
  const m = /camera2\s*(\d+)/i.exec(label || '') || /(\d+)\s*$/.exec(label || '');
  const n = m ? Number(m[1]) + 1 : index + 1;
  return `${pos}${n}`;
}

/**
 * Full-screen live video-coaching stage.
 * The camera preview covers the entire viewport (object-cover, so the full
 * vertical field of view stays visible), with telemetry, focus/zoom controls
 * and the source picker floating on top as overlays.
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
  camera,
  onRestart,
  onUseVoice,
  onManualAdd,
}: VideoCoachStageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [focusHint, setFocusHint] = useState(false);
  // 默认收起，只保留右上角「对焦 / 画面」按钮，把整屏让给摄像头
  const [panelOpen, setPanelOpen] = useState(false);
  // 手机竖屏页面却收到横屏画面时：先自动转成竖屏，再给一张可调整方向的小卡片
  const [hintDismissed, setHintDismissed] = useState(false);
  const [autoRotated, setAutoRotated] = useState(false);
  const autoRotatedRef = useRef(false);
  const live = status === 'live';
  const form = coachState?.form;
  const phase = coachState?.phase || '';
  const ready = Boolean(coachState?.ready);
  const formColor =
    form?.level === 'tip'
      ? 'bg-amber-500/20 border-amber-400/50 text-amber-50'
      : 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#E9FFA8]';

  // 摄像头打不开时自动展开面板，方便直接切「视频文件模拟」或重试
  useEffect(() => {
    if (status === 'error') setPanelOpen(true);
  }, [status]);

  const handleFocusTap = () => {
    if (!live || source !== 'camera') return;
    camera.triggerFocus();
    setFocusHint(true);
    window.setTimeout(() => setFocusHint(false), 900);
  };

  const hasFocusCaps = camera.caps.focusModes.length > 0;
  const hasAnyCameraCap =
    hasFocusCaps || Boolean(camera.caps.zoom) || Boolean(camera.caps.focusDistance);
  const rawLandscape = Boolean(
    camera.streamInfo && camera.streamInfo.width > camera.streamInfo.height
  );
  // 画面经过 canvas 旋转后的实际朝向（旋转 90/270 会交换宽高）
  const rotSwap = camera.rotation % 180 !== 0;
  const landscape = rawLandscape !== rotSwap;
  // 只对手机/平板等窄屏触屏设备自动纠正；电脑浏览器摄像头本来就是横屏
  const isPhone =
    typeof window !== 'undefined' &&
    window.innerWidth < 900 &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      Boolean(window.matchMedia?.('(pointer: coarse)').matches));
  const liveCam = live && source === 'camera';
  const landscapeWarn = liveCam && landscape && isPhone;
  const showBigHint = landscapeWarn && !hintDismissed;
  const showAutoHint = liveCam && autoRotated && !landscape && !hintDismissed;

  // 手机竖屏页面收到横屏流（浏览器没按竖屏出图）→ 自动转 90° 让它竖起来铺满
  useEffect(() => {
    if (!liveCam) {
      autoRotatedRef.current = false;
      setAutoRotated(false);
      return;
    }
    if (!isPhone || !rawLandscape || autoRotatedRef.current) return;
    if (camera.rotation !== 0) return;
    autoRotatedRef.current = true;
    camera.setRotation(90);
    setAutoRotated(true);
    setHintDismissed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveCam, isPhone, rawLandscape, camera.rotation]);

  useEffect(() => {
    if (!landscape) setHintDismissed(false);
  }, [landscape]);
  const wideZoom =
    camera.caps.zoom && camera.caps.zoom.min < 0.999 ? camera.caps.zoom : null;
  // 实际为竖屏时用 object-cover 铺满整屏（保留完整纵向视野，只裁掉左右两侧）；横屏时先完整显示
  const cover = !camera.streamInfo || !landscape;

  return (
    <div className="absolute inset-0 bg-black overflow-hidden">
      {/* Full-screen camera preview */}
      <canvas
        ref={previewRef}
        onClick={handleFocusTap}
        className={`absolute inset-0 w-full h-full ${
          cover ? 'object-cover' : 'object-contain'
        } ${live ? 'opacity-100' : 'opacity-25'} ${
          live && source === 'camera' ? 'cursor-pointer' : ''
        }`}
      />

      {/* Top-left telemetry chips */}
      <div
        className={`absolute left-3 z-20 flex flex-col gap-1.5 items-start pointer-events-none ${
          showAutoHint
            ? 'top-[calc(env(safe-area-inset-top)+270px)]'
            : landscapeWarn
            ? 'top-[calc(env(safe-area-inset-top)+118px)]'
            : 'top-[calc(env(safe-area-inset-top)+66px)]'
        }`}
      >
        {live && ready && phase && (
          <span className="px-2 py-1 rounded-lg text-[11px] font-bold bg-black/55 border border-sky-400/50 text-sky-200 backdrop-blur-md">
            {PHASE_LABEL[phase] || phase}
          </span>
        )}
        {live && !ready && (
          <span className="px-2 py-1 rounded-lg text-[11px] font-medium bg-black/55 border border-white/15 text-[#E4EAF1] backdrop-blur-md">
            对准身体 · 等待识别…
          </span>
        )}
        {live && kind === 'reps' && coachState?.metrics && (
          <span className="px-2 py-1 rounded-lg text-[10px] bg-black/55 border border-white/12 text-[#E4EAF1] tabular-nums backdrop-blur-md">
            {typeof coachState.metrics.depth === 'number' &&
              `下放 ${coachState.metrics.depth.toFixed(2)}`}
            {typeof coachState.metrics.lock_elb === 'number' &&
              ` · 肘 ${Math.round(coachState.metrics.lock_elb)}°`}
            {typeof coachState.metrics.amp === 'number' &&
              `幅度 ${coachState.metrics.amp.toFixed(2)}`}
          </span>
        )}
        {live && kind === 'hold' && coachState?.metrics && coachState.metrics.checked && (
          <span className="px-2 py-1 rounded-lg text-[10px] bg-black/55 border border-white/12 text-[#E4EAF1] tabular-nums backdrop-blur-md">
            {coachState.metrics.steady ? '核心稳定' : '注意前滑 / 晃动'}
          </span>
        )}
      </div>

      {/* Top-right: FPS chip + focus/settings toggle */}
      <div className="absolute right-3 top-[calc(env(safe-area-inset-top)+66px)] z-30 flex flex-col items-end gap-1.5">
        {live && (
          <span className="px-2 py-1 rounded-lg text-[10px] font-medium bg-black/55 border border-white/15 text-[#D3DCE6] tabular-nums backdrop-blur-md flex items-center gap-1 pointer-events-none">
            <Activity className="w-3 h-3 text-[#C8F53B]" />
            {Math.round(fps)} FPS · {Math.round(poseMs)}ms
          </span>
        )}
        <button
          type="button"
          onClick={() => setPanelOpen((o) => !o)}
          className="min-h-8 px-2.5 rounded-xl bg-black/60 border border-white/20 text-[11px] font-semibold text-[#F4F6F8] backdrop-blur-md flex items-center gap-1"
        >
          <Focus className="w-3.5 h-3.5 text-[#C8F53B]" />
          对焦 / 画面
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              panelOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {/* Landscape stream warning */}
      {landscapeWarn && (
        <div className="absolute top-[calc(env(safe-area-inset-top)+66px)] left-3 right-24 z-20 rounded-xl bg-amber-500/25 border border-amber-400/55 text-amber-50 text-[11px] leading-snug px-2.5 py-1.5 backdrop-blur-md pointer-events-none">
          画面是横屏（{camera.streamInfo?.width}×{camera.streamInfo?.height}），纵向拍不全全身：
          请把手机<strong className="font-bold">竖起来竖放</strong>；仍横屏可在「对焦 / 画面」里换镜头或旋转 90°。
        </div>
      )}

      {/* Prominent guidance when a phone page receives a landscape stream */}
      {showBigHint && (
        <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 z-30 rounded-2xl bg-black/85 backdrop-blur-xl border border-amber-400/50 p-4 text-center space-y-3 shadow-2xl">
          <RotateCw className="w-8 h-8 text-amber-300 mx-auto" />
          <p className="text-sm font-bold text-white">画面是横屏，纵向拍不全全身</p>
          <p className="text-xs text-[#D3DCE6] leading-relaxed">
            当前画面 {camera.streamInfo?.width}×{camera.streamInfo?.height}（横屏）。
            请把手机<strong className="text-amber-200">竖起来竖放</strong>，视角才会像系统相机一样又高又广；
            如果手机已经竖放但画面仍是横的，点下面「旋转 90°」。
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                camera.rotate();
                setHintDismissed(true);
              }}
              className="min-h-10 px-3.5 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold flex items-center gap-1.5"
            >
              <RotateCw className="w-3.5 h-3.5" />
              旋转 90°
            </button>
            <button
              type="button"
              onClick={() => setHintDismissed(true)}
              className="min-h-10 px-3.5 rounded-xl bg-white/[0.1] border border-white/20 text-xs font-semibold text-white"
            >
              知道了
            </button>
          </div>
        </div>
      )}

      {/* Auto-rotation notice: landscape phone stream was turned upright */}
      {showAutoHint && (
        <div className="absolute inset-x-3 top-[calc(env(safe-area-inset-top)+142px)] z-30 rounded-2xl bg-black/80 backdrop-blur-xl border border-[#C8F53B]/45 px-3.5 py-2.5 space-y-2 shadow-2xl">
          <div className="flex items-start gap-2">
            <RotateCw className="w-4 h-4 text-[#C8F53B] shrink-0 mt-0.5" />
            <p className="text-[12px] leading-snug text-[#E4EAF1]">
              <strong className="text-white">已自动把横屏画面转成竖屏</strong>
              （原画面 {camera.streamInfo?.width}×{camera.streamInfo?.height}）。
              方向不对可换另一边，直到人像方向正常。
            </p>
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => camera.setRotation(camera.rotation === 90 ? 270 : 90)}
              className="min-h-9 px-3 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-[11px] font-bold flex items-center gap-1"
            >
              <RotateCw className="w-3.5 h-3.5" />
              换另一边
            </button>
            <button
              type="button"
              onClick={() => {
                camera.setRotation(0);
                setAutoRotated(false);
                setHintDismissed(true);
              }}
              className="min-h-9 px-3 rounded-xl bg-white/[0.08] border border-white/20 text-[11px] font-semibold text-white"
            >
              还原横屏
            </button>
            <button
              type="button"
              onClick={() => setHintDismissed(true)}
              className="min-h-9 px-3 rounded-xl bg-white/[0.08] border border-white/20 text-[11px] font-semibold text-white"
            >
              就这样
            </button>
          </div>
        </div>
      )}

      {/* Focus flash */}
      {focusHint && (
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 z-20 flex justify-center pointer-events-none">
          <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-black/70 border border-[#C8F53B]/50 text-[#C8F53B] backdrop-blur-md">
            正在对焦…
          </span>
        </div>
      )}

      {/* Not-live states */}
      {!live && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center px-6 gap-3">
          {status === 'starting' ? (
            <>
              <Loader2 className="w-8 h-8 text-[#C8F53B] animate-spin" />
              <p className="text-xs text-[#D3DCE6] leading-relaxed">
                正在连接本机识别服务并打开摄像头…
              </p>
            </>
          ) : status === 'error' ? (
            <>
              <AlertTriangle className="w-8 h-8 text-rose-300" />
              <p className="text-xs text-rose-100 leading-relaxed max-w-xs">{error}</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRestart}
                  className="min-h-10 px-3.5 rounded-xl bg-white/[0.1] border border-white/20 text-xs font-semibold text-[#F4F6F8] flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  重试
                </button>
                <button
                  type="button"
                  onClick={onUseVoice}
                  className="min-h-10 px-3.5 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  改用语音节奏
                </button>
              </div>
            </>
          ) : (
            <>
              <Video className="w-8 h-8 text-[#C8F53B]" />
              <p className="text-xs text-[#D3DCE6] leading-relaxed max-w-xs">
                把手机竖放在瑜伽垫头端、镜头沿身体方向俯拍；点「立即开始」后自动开启识别。
              </p>
            </>
          )}
        </div>
      )}

      {/* Live bottom info: label + count + form bubble (floats above bottom controls) */}
      {live && (
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pt-16 pb-[calc(env(safe-area-inset-bottom)+86px)] space-y-2 pointer-events-none">
          <div className="flex items-end justify-between gap-3">
            <div className="text-left">
              <p className="text-[11px] text-[#C8F53B] font-semibold drop-shadow">{label}</p>
              {kind === 'reps' ? (
                <p className="font-timer leading-none text-white drop-shadow-lg">
                  <span className="text-5xl font-bold tabular-nums">
                    {String(reps).padStart(2, '0')}
                  </span>
                  <span className="text-xl text-white/70 tabular-nums"> / {target}</span>
                </p>
              ) : (
                <p className="font-timer text-5xl font-bold leading-none text-white drop-shadow-lg tabular-nums">
                  {formatClock(Math.max(0, Math.floor(holdSec)))}
                  <span className="text-xl text-white/70"> / {formatClock(target)}</span>
                </p>
              )}
            </div>
            {onManualAdd && kind === 'reps' && (
              <button
                type="button"
                onClick={onManualAdd}
                className="min-h-10 px-3 rounded-xl bg-black/55 border border-white/25 text-xs font-semibold text-white flex items-center gap-1 backdrop-blur-md shrink-0 pointer-events-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                手动计 1 次
              </button>
            )}
          </div>
          {form && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs leading-snug backdrop-blur-md ${formColor}`}
            >
              {form.text}
            </div>
          )}
        </div>
      )}

      {/* Floating settings sheet: source picker + focus / zoom / lens / rotation */}
      {panelOpen && (
        <div className="absolute left-3 right-3 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 rounded-2xl bg-black/80 backdrop-blur-xl border border-white/15 px-3 py-2.5 space-y-2.5 max-h-[56vh] overflow-y-auto">
          {/* Source selector / demo file row */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onChangeSource('camera')}
              className={`min-h-8 px-2.5 rounded-lg border font-medium flex items-center gap-1 ${
                source === 'camera'
                  ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
                  : 'bg-white/[0.06] border-white/10 text-[#9AA5B4]'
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
                  : 'bg-white/[0.06] border-white/10 text-[#9AA5B4]'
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
                  className="min-h-8 px-2.5 rounded-lg border border-white/10 bg-white/[0.06] text-[#E4EAF1] font-medium max-w-[140px] truncate"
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
                    onChange={(e) =>
                      onFileStartSec(Math.max(0, Number(e.target.value) || 0))
                    }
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

          {source === 'camera' && (
            <div className="space-y-2">
              {/* Focus mode buttons */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#D3DCE6] flex items-center gap-1">
                  <Focus className="w-3.5 h-3.5 text-[#C8F53B]" />
                  对焦
                </span>
                {hasFocusCaps ? (
                  <div className="flex items-center gap-1">
                    {camera.caps.focusModes.map((mode) => {
                      const active =
                        mode === 'single-shot'
                          ? camera.focusMode === 'single-shot'
                          : camera.focusMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          disabled={!live}
                          onClick={() =>
                            mode === 'single-shot'
                              ? handleFocusTap()
                              : camera.setFocusMode(mode)
                          }
                          className={`min-h-7 px-2 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-40 ${
                            active
                              ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
                              : 'bg-white/[0.06] border-white/10 text-[#9AA5B4]'
                          }`}
                        >
                          {FOCUS_LABEL[mode] || mode}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-[10px] text-[#9AA5B4]">当前镜头不支持网页调焦</span>
                )}
              </div>

              {/* Stream info + rotation */}
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-[#B9C4D2]">
                <span className="tabular-nums">
                  {camera.streamInfo
                    ? `画面 ${camera.streamInfo.width}×${camera.streamInfo.height} · ${
                        landscape ? '横屏（请竖放手机）' : '竖屏'
                      }${camera.rotation ? ` · 旋转 ${camera.rotation}°` : ''}`
                    : '正在读取画面尺寸…'}
                </span>
                <button
                  type="button"
                  disabled={!live}
                  onClick={camera.rotate}
                  className="min-h-7 px-2 rounded-lg text-[11px] text-[#D3DCE6] bg-white/[0.06] border border-white/10 disabled:opacity-40"
                >
                  旋转 90°（当前 {camera.rotation}°）
                </button>
              </div>

              {/* Lens selector */}
              {camera.devices.length > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[11px] text-[#B9C4D2] mr-1">镜头</span>
                  <button
                    type="button"
                    disabled={!live}
                    onClick={() => camera.setDevice(null)}
                    className={`min-h-7 px-2 rounded-lg text-[11px] font-semibold border disabled:opacity-40 ${
                      camera.deviceId === null
                        ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
                        : 'bg-white/[0.06] border-white/10 text-[#9AA5B4]'
                    }`}
                  >
                    自动
                  </button>
                  {camera.devices.map((d, i) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={!live}
                      onClick={() => camera.setDevice(d.id)}
                      title={d.label}
                      className={`min-h-7 px-2 rounded-lg text-[11px] font-semibold border disabled:opacity-40 ${
                        camera.deviceId === d.id
                          ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
                          : 'bg-white/[0.06] border-white/10 text-[#9AA5B4]'
                      }`}
                    >
                      {shortDeviceLabel(d.label, i)}
                    </button>
                  ))}
                </div>
              )}

              {hasAnyCameraCap ? (
                <>
                  {wideZoom && (
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#B9C4D2]">
                      <span className="w-10 shrink-0">倍率</span>
                      {[
                        { v: wideZoom.min, label: `${wideZoom.min.toFixed(1)}x 广角` },
                        ...(wideZoom.max >= 1 ? [{ v: 1, label: '1x' }] : []),
                      ].map((p) => (
                        <button
                          key={p.v}
                          type="button"
                          disabled={!live}
                          onClick={() => camera.setZoom(p.v)}
                          className={`min-h-7 px-2 rounded-lg text-[11px] font-semibold border disabled:opacity-40 ${
                            Math.abs(camera.zoom - p.v) < 0.05
                              ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
                              : 'bg-white/[0.06] border-white/10 text-[#9AA5B4]'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {camera.caps.zoom && (
                    <label className="flex items-center gap-2 text-[11px] text-[#B9C4D2]">
                      <span className="shrink-0 w-10">视野</span>
                      <input
                        type="range"
                        min={camera.caps.zoom.min}
                        max={camera.caps.zoom.max}
                        step={camera.caps.zoom.step}
                        value={camera.zoom}
                        onChange={(e) => camera.setZoom(Number(e.target.value))}
                        className="flex-1 accent-[#C8F53B]"
                      />
                      <span className="shrink-0 w-12 text-right tabular-nums text-white">
                        {camera.zoom.toFixed(1)}x
                      </span>
                    </label>
                  )}
                  {camera.caps.focusDistance && (
                    <label className="flex items-center gap-2 text-[11px] text-[#B9C4D2]">
                      <span className="shrink-0 w-10">焦距</span>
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
                      <span className="shrink-0 w-12 text-right tabular-nums text-white">
                        {(camera.focusDistance ?? camera.caps.focusDistance.min).toFixed(1)}
                      </span>
                    </label>
                  )}
                </>
              ) : (
                <p className="text-[11px] leading-relaxed text-[#9AA5B4]">
                  当前镜头未开放网页调焦 / 变焦（电脑摄像头常见）。
                  {camera.devices.length > 1
                    ? '可以先点上面的「镜头」逐个试，找到视角最广的后置镜头；'
                    : ''}
                  近距离看不全时请把手机竖放并放远一点，让全身进入画面。
                </p>
              )}

              {hasFocusCaps && (
                <p className="text-[11px] leading-relaxed text-[#9AA5B4]">
                  近距离对不上焦时点「单次」或轻点画面重新对焦，切「手动」可拖焦距滑块调清晰。
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!live}
                  onClick={camera.resetCamera}
                  className="min-h-7 px-2 rounded-lg text-[11px] text-[#D3DCE6] bg-white/[0.06] border border-white/10 disabled:opacity-40"
                >
                  重置对焦 / 视野 / 旋转
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
