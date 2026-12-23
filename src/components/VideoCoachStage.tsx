import { useRef, useState } from 'react';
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
  camera,
  onRestart,
  onUseVoice,
  onManualAdd,
}: VideoCoachStageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [focusHint, setFocusHint] = useState(false);
  // 默认收起，只保留一行对焦模式按钮，把高度让给摄像头预览；点「对焦 / 画面」展开滑块
  const [panelOpen, setPanelOpen] = useState(false);
  const live = status === 'live';
  const form = coachState?.form;
  const phase = coachState?.phase || '';
  const ready = Boolean(coachState?.ready);
  const formColor =
    form?.level === 'tip'
      ? 'bg-amber-500/15 border-amber-400/45 text-amber-100'
      : 'bg-[#C8F53B]/12 border-[#C8F53B]/40 text-[#E9FFA8]';

  const handleFocusTap = () => {
    if (!live || source !== 'camera') return;
    camera.triggerFocus();
    setFocusHint(true);
    window.setTimeout(() => setFocusHint(false), 900);
  };

  const hasFocusCaps = camera.caps.focusModes.length > 0;
  const hasAnyCameraCap =
    hasFocusCaps || Boolean(camera.caps.zoom) || Boolean(camera.caps.focusDistance);
  const landscape = Boolean(
    camera.streamInfo && camera.streamInfo.width > camera.streamInfo.height
  );
  // 横屏提示只对手机（触屏）有意义；电脑摄像头本来就是横屏
  const phoneLayout =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const landscapeWarn = live && source === 'camera' && landscape && phoneLayout;
  const wideZoom =
    camera.caps.zoom && camera.caps.zoom.min < 0.999 ? camera.caps.zoom : null;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      <div className="relative flex-1 min-h-0 w-full rounded-3xl overflow-hidden bg-black border border-white/10">
        <canvas
          ref={previewRef}
          onClick={handleFocusTap}
          className={`w-full h-full object-contain ${
            live ? 'opacity-100' : 'opacity-25'
          } ${live && source === 'camera' ? 'cursor-pointer' : ''}`}
        />

        {/* Top status row */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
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

        {/* Landscape stream warning (portrait placement gives the tall system-camera-like FOV) */}
        {landscapeWarn && (
          <div className="absolute top-11 left-2.5 right-2.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-100 text-[11px] leading-snug px-2.5 py-1.5 backdrop-blur-md pointer-events-none">
            画面是横屏（{camera.streamInfo?.width}×{camera.streamInfo?.height}），纵向拍不全全身：
            请把手机<strong className="font-bold">竖起来竖放</strong>；仍横屏可在「对焦 / 画面」里换镜头或旋转 90°。
          </div>
        )}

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
            <div
              className={`absolute left-2.5 ${
                landscapeWarn ? 'top-[76px]' : 'top-11'
              } flex flex-col gap-1.5 items-start pointer-events-none`}
            >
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

            {focusHint && (
              <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center pointer-events-none">
                <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-black/70 border border-[#C8F53B]/50 text-[#C8F53B] backdrop-blur-md">
                  正在对焦…
                </span>
              </div>
            )}

            {/* Bottom gradient: count + coach bubble */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3.5 pt-8 pb-3 space-y-2 pointer-events-none">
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
                    className="min-h-9 px-2.5 rounded-xl bg-white/[0.1] border border-white/15 text-[11px] font-semibold text-[#F4F6F8] flex items-center gap-1 backdrop-blur-md shrink-0 pointer-events-auto"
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

      {/* Camera focus / zoom controls (camera source only) */}
      {source === 'camera' && (
        <div className="rounded-2xl bg-[#12161D] border border-white/8 px-3 py-2 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              className="text-[11px] font-semibold text-[#9AA5B4] flex items-center gap-1 min-h-7"
            >
              <Focus className="w-3.5 h-3.5 text-[#C8F53B]" />
              对焦 / 画面
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  panelOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            <div className="flex items-center gap-1.5">
              {!panelOpen && !hasFocusCaps && (
                <span className="text-[10px] text-[#7C8797]">点此查看对焦说明</span>
              )}
              {hasFocusCaps && (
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
                            : 'bg-white/[0.04] border-white/8 text-[#9AA5B4]'
                        }`}
                      >
                        {FOCUS_LABEL[mode] || mode}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          {panelOpen && (
            <>
              {/* stream info + lens switch + rotation */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-[#7C8797]">
                  <span className="tabular-nums">
                    {camera.streamInfo
                      ? `画面 ${camera.streamInfo.width}×${camera.streamInfo.height} · ${
                          landscape ? '横屏（请竖放手机）' : '竖屏'
                        }`
                      : '正在读取画面尺寸…'}
                  </span>
                  <button
                    type="button"
                    disabled={!live}
                    onClick={camera.rotate}
                    className="min-h-7 px-2 rounded-lg text-[11px] text-[#9AA5B4] bg-white/[0.04] border border-white/8 disabled:opacity-40"
                  >
                    旋转 90°（当前 {camera.rotation}°）
                  </button>
                </div>
                {camera.devices.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] text-[#9AA5B4] mr-1">镜头</span>
                    <button
                      type="button"
                      disabled={!live}
                      onClick={() => camera.setDevice(null)}
                      className={`min-h-7 px-2 rounded-lg text-[11px] font-semibold border disabled:opacity-40 ${
                        camera.deviceId === null
                          ? 'bg-[#C8F53B]/15 border-[#C8F53B]/45 text-[#C8F53B]'
                          : 'bg-white/[0.04] border-white/8 text-[#9AA5B4]'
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
                            : 'bg-white/[0.04] border-white/8 text-[#9AA5B4]'
                        }`}
                      >
                        {shortDeviceLabel(d.label, i)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {!hasAnyCameraCap ? (
                <p className="text-[11px] leading-relaxed text-[#7C8797]">
                  当前镜头未开放网页调焦 / 变焦（电脑摄像头常见）。
                  {camera.devices.length > 1
                    ? '可以先点上面的「镜头」逐个试，找到视角最广的后置镜头；'
                    : ''}
                  近距离看不全时请把手机竖放并放远一点，让全身进入画面；手机后置摄像头通常支持自动 / 单次 / 手动对焦。
                </p>
              ) : (
                <>
                  {hasFocusCaps && (
                    <p className="text-[11px] leading-relaxed text-[#7C8797]">
                      近距离对不上焦时点「单次」或轻点画面重新对焦，切「手动」可拖焦距滑块调清晰；画面装不下全身时把手机再放远一点，或用「视野」拉广角。
                    </p>
                  )}
                  {camera.caps.zoom && (
                    <div className="space-y-1">
                      {wideZoom && (
                        <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#9AA5B4]">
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
                                  : 'bg-white/[0.04] border-white/8 text-[#9AA5B4]'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      )}
                      <label className="flex items-center gap-2 text-[11px] text-[#9AA5B4]">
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
                        <span className="shrink-0 w-12 text-right tabular-nums text-[#E4EAF1]">
                          {camera.zoom.toFixed(1)}x
                        </span>
                      </label>
                    </div>
                  )}
                  {camera.caps.focusDistance && (
                    <label className="flex items-center gap-2 text-[11px] text-[#9AA5B4]">
                      <span className="shrink-0 w-10">焦距</span>
                      <input
                        type="range"
                        min={camera.caps.focusDistance.min}
                        max={camera.caps.focusDistance.max}
                        step={camera.caps.focusDistance.step}
                        value={
                          camera.focusDistance ?? camera.caps.focusDistance.min
                        }
                        onChange={(e) =>
                          camera.setFocusDistance(Number(e.target.value))
                        }
                        className="flex-1 accent-[#C8F53B]"
                      />
                      <span className="shrink-0 w-12 text-right tabular-nums text-[#E4EAF1]">
                        {(camera.focusDistance ?? camera.caps.focusDistance.min).toFixed(1)}
                      </span>
                    </label>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!live}
                      onClick={camera.resetCamera}
                      className="min-h-7 px-2 rounded-lg text-[11px] text-[#9AA5B4] bg-white/[0.04] border border-white/8 disabled:opacity-40"
                    >
                      重置对焦 / 视野 / 旋转
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Source selector / demo file row */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] shrink-0">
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
