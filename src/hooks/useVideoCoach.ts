import { useCallback, useEffect, useRef, useState } from 'react';
import {
  coachWsUrl,
  isCameraAvailable,
  type CoachEvent,
  type CoachState,
} from '../api/server';

export type CoachSource = 'camera' | 'file';
export type VideoCoachStatus = 'idle' | 'starting' | 'live' | 'error' | 'ended';

export interface CameraRange {
  min: number;
  max: number;
  step: number;
}

export interface CameraCaps {
  /** Focus modes reported by the video track (e.g. continuous / single-shot / manual). */
  focusModes: string[];
  focusDistance?: CameraRange;
  zoom?: CameraRange;
}

export interface CameraDeviceInfo {
  id: string;
  label: string;
}

export interface CameraStreamInfo {
  width: number;
  height: number;
}

export interface CameraControls {
  caps: CameraCaps;
  focusMode: string;
  zoom: number;
  focusDistance: number | null;
  busy: boolean;
  /** Extra frame rotation in degrees (0 / 90 / 180 / 270) applied to preview + analysis. */
  rotation: number;
  /** Actual resolution of the camera stream (from the <video> element). */
  streamInfo: CameraStreamInfo | null;
  /** All video input devices exposed by the browser (some phones expose several rear lenses). */
  devices: CameraDeviceInfo[];
  /** null = auto (facingMode: environment). */
  deviceId: string | null;
  setFocusMode: (mode: string) => void;
  /** One-shot autofocus (also triggered by tapping the preview). */
  triggerFocus: () => void;
  setZoom: (v: number) => void;
  setFocusDistance: (v: number) => void;
  setRotation: (deg: number) => void;
  rotate: () => void;
  setDevice: (id: string | null) => void;
  resetCamera: () => void;
}

export interface UseVideoCoachOptions {
  /** Whether a live session should be running. */
  active: boolean;
  exercise: 'pushup' | 'crunch' | 'plank';
  target: number;
  source: CoachSource;
  file?: File | null;
  /** For file simulation: jump to this second before streaming. */
  fileStartSec?: number;
  token: string | null;
  onState?: (st: CoachState) => void;
  onEvent?: (ev: CoachEvent, st: CoachState) => void;
  onSummary?: (summary: Record<string, unknown>) => void;
}

export interface UseVideoCoachResult {
  status: VideoCoachStatus;
  error: string | null;
  state: CoachState | null;
  /** Attach to a <canvas> to show the live camera preview / file frames. */
  previewRef: React.RefObject<HTMLCanvasElement | null>;
  fps: number;
  poseMs: number;
  restart: () => void;
  /** Ask the server to finish the set and return its summary (resolves when done or 600ms). */
  finish: () => void;
  /** Focus / zoom controls for the live camera track (degrade gracefully when unsupported). */
  camera: CameraControls;
}

const TARGET_FPS = 12;
const SEND_INTERVAL_MS = Math.round(1000 / TARGET_FPS);
const MAX_FRAME_H = 640;

/**
 * Live video coaching client.
 *
 * Captures frames (phone/PC camera via getUserMedia, or a local video file for
 * demos/tests without a camera), streams them as JPEG over the LAN WebSocket to
 * the PC server, and surfaces the server's live state + coaching events.
 */
export function useVideoCoach(opts: UseVideoCoachOptions): UseVideoCoachResult {
  const {
    active,
    exercise,
    target,
    source,
    file,
    fileStartSec = 0,
    token,
    onState,
    onEvent,
    onSummary,
  } = opts;

  const [status, setStatus] = useState<VideoCoachStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<CoachState | null>(null);
  const [fps, setFps] = useState(0);
  const [poseMs, setPoseMs] = useState(0);
  const [nonce, setNonce] = useState(0);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [cameraCaps, setCameraCaps] = useState<CameraCaps>({ focusModes: [] });
  const [focusMode, setFocusModeState] = useState('');
  const [zoom, setZoomState] = useState(1);
  const [focusDistance, setFocusDistanceState] = useState<number | null>(null);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [rotation, setRotationState] = useState(0);
  const rotationRef = useRef(0);
  const [streamInfo, setStreamInfo] = useState<CameraStreamInfo | null>(null);
  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [deviceId, setDeviceIdState] = useState<string | null>(null);
  /** User-picked zoom (null = auto: use the widest the lens supports, e.g. 0.6x ultra-wide). */
  const zoomPrefRef = useRef<number | null>(null);

  // keep latest callbacks without re-opening the socket
  const cbRef = useRef({ onState, onEvent, onSummary });
  cbRef.current = { onState, onEvent, onSummary };

  /** Apply a camera constraint on the active video track (advanced first, then flat). */
  const applyTrack = useCallback(
    async (constraint: Record<string, unknown>): Promise<boolean> => {
      const track = trackRef.current;
      if (!track) return false;
      try {
        await track.applyConstraints({
          advanced: [constraint],
        } as unknown as MediaTrackConstraints);
        return true;
      } catch {
        try {
          await track.applyConstraints(constraint as unknown as MediaTrackConstraints);
          return true;
        } catch {
          return false;
        }
      }
    },
    []
  );

  const setFocusMode = useCallback(
    (mode: string) => {
      setCameraBusy(true);
      void (async () => {
        const ok = await applyTrack({ focusMode: mode });
        if (ok) setFocusModeState(mode);
        setCameraBusy(false);
      })();
    },
    [applyTrack]
  );

  const triggerFocus = useCallback(() => {
    setCameraBusy(true);
    void (async () => {
      const ok = await applyTrack({ focusMode: 'single-shot' });
      if (ok) setFocusModeState('single-shot');
      setCameraBusy(false);
    })();
  }, [applyTrack]);

  /** Tell the server the current lens multiplier so it can rescale pose thresholds. */
  const sendScale = useCallback((v: number) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ action: 'scale', value: v }));
      } catch {
        // ignore
      }
    }
  }, []);

  const setZoom = useCallback(
    (v: number) => {
      zoomPrefRef.current = v;
      setZoomState(v);
      void applyTrack({ zoom: v });
      sendScale(v);
    },
    [applyTrack, sendScale]
  );

  const setFocusDistance = useCallback(
    (v: number) => {
      setFocusDistanceState(v);
      setFocusModeState('manual');
      void applyTrack({ focusMode: 'manual', focusDistance: v });
    },
    [applyTrack]
  );

  const setRotation = useCallback((deg: number) => {
    const d = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
    rotationRef.current = d;
    setRotationState(d);
  }, []);

  const rotate = useCallback(() => {
    setRotation(rotationRef.current + 90);
  }, [setRotation]);

  const setDevice = useCallback((id: string | null) => {
    setDeviceIdState(id || null);
  }, []);

  const resetCamera = useCallback(() => {
    setCameraBusy(true);
    void (async () => {
      zoomPrefRef.current = null;
      const widest =
        cameraCaps.zoom && cameraCaps.zoom.min < 0.999 ? cameraCaps.zoom.min : 1;
      await applyTrack({ zoom: widest });
      setZoomState(widest);
      sendScale(widest);
      setFocusDistanceState(null);
      setRotation(0);
      if (cameraCaps.focusModes.includes('continuous')) {
        const ok = await applyTrack({ focusMode: 'continuous' });
        if (ok) setFocusModeState('continuous');
      }
      setCameraBusy(false);
    })();
  }, [applyTrack, cameraCaps.focusModes, cameraCaps.zoom, setRotation, sendScale]);

  const restart = useCallback(() => setNonce((n) => n + 1), []);

  const finish = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ action: 'finish' }));
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    if (!active) {
      setStatus('idle');
      return;
    }
    if (!token) {
      setStatus('error');
      setError('未登录，无法连接视频识别服务');
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;
    let stream: MediaStream | null = null;
    let video: HTMLVideoElement | null = null;
    let objectUrl: string | null = null;
    let sendTimer: number | null = null;
    let finishTimer: number | null = null;
    let inFlight = false;
    let lastSentAt = 0;
    let lastRecvAt = 0;

    setStatus('starting');
    setError(null);
    setState(null);
    setFps(0);
    setPoseMs(0);
    setCameraCaps({ focusModes: [] });
    setFocusModeState('');
    setZoomState(1);
    setFocusDistanceState(null);
    setCameraBusy(false);
    setStreamInfo(null);
    trackRef.current = null;

    const cleanup = () => {
      if (sendTimer !== null) window.clearInterval(sendTimer);
      if (finishTimer !== null) window.clearTimeout(finishTimer);
      sendTimer = null;
      finishTimer = null;
      if (ws) {
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
        ws = null;
      }
      wsRef.current = null;
      trackRef.current = null;
      setStreamInfo(null);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      if (video) {
        try {
          video.pause();
          video.srcObject = null;
          video.removeAttribute('src');
        } catch {
          // ignore
        }
        video = null;
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };

    const fail = (msg: string) => {
      if (cancelled) return;
      setError(msg);
      setStatus('error');
    };

    const start = async () => {
      // ---- 1. open the coaching WebSocket --------------------------------
      const wsUrl = coachWsUrl(token, exercise, target);
      ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      const ready = new Promise<void>((resolve, reject) => {
        const to = window.setTimeout(() => reject(new Error('连接识别服务超时')), 8000);
        ws!.onopen = () => {
          window.clearTimeout(to);
          resolve();
        };
        ws!.onerror = () => {
          window.clearTimeout(to);
          reject(new Error('无法连接本机识别服务，请确认服务已启动'));
        };
      });

      ws.onmessage = (evt) => {
        if (typeof evt.data !== 'string') return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        const type = msg.type;
        if (type === 'ready') {
          if (!cancelled) setStatus('live');
          return;
        }
        if (type === 'state') {
          inFlight = false;
          lastRecvAt = performance.now();
          const st = msg as unknown as CoachState;
          if (cancelled) return;
          setState(st);
          setFps(st.fps || 0);
          setPoseMs(st.pose_ms || 0);
          cbRef.current.onState?.(st);
          if (Array.isArray(st.events)) {
            for (const e of st.events) cbRef.current.onEvent?.(e, st);
          }
          return;
        }
        if (type === 'summary') {
          inFlight = false;
          cbRef.current.onSummary?.(msg);
          if (!cancelled) setStatus('ended');
          return;
        }
        if (type === 'error') {
          inFlight = false;
          fail(String(msg.message || '识别服务出错'));
        }
      };
      ws.onclose = () => {
        if (!cancelled && statusRef.current === 'live') {
          // server closed (e.g. finish) — treat as ended
          setStatus('ended');
        }
      };

      try {
        await ready;
      } catch (e) {
        fail(e instanceof Error ? e.message : '连接识别服务失败');
        return;
      }
      if (cancelled) return;

      // ---- 2. video source: camera or local file -------------------------
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', 'true');

      try {
        if (source === 'file') {
          if (!file) {
            fail('请选择一个本地视频文件用于模拟摄像头');
            return;
          }
          objectUrl = URL.createObjectURL(file);
          video.src = objectUrl;
          await new Promise<void>((resolve, reject) => {
            const to = window.setTimeout(() => reject(new Error('视频加载超时')), 8000);
            video!.onloadeddata = () => {
              window.clearTimeout(to);
              resolve();
            };
            video!.onerror = () => {
              window.clearTimeout(to);
              reject(new Error('无法读取该视频文件'));
            };
          });
          if (fileStartSec > 0) {
            await new Promise<void>((resolve) => {
              const to = window.setTimeout(resolve, 1200);
              video!.onseeked = () => {
                window.clearTimeout(to);
                resolve();
              };
              video!.currentTime = Math.min(fileStartSec, (video!.duration || 0) - 0.1);
            });
          }
          await video.play();
        } else {
          if (!isCameraAvailable()) {
            fail(
              window.isSecureContext
                ? '当前浏览器不支持摄像头，请改用「视频文件模拟」或语音节奏'
                : '当前页面不是 HTTPS 安全连接，手机浏览器禁止打开摄像头。请改用 https://电脑IP:8787 访问（或安装根证书），也可以先用「视频文件模拟」。'
            );
            return;
          }
          // 竖屏 3:4（960×1280）：和系统相机拍照模式一样用满传感器纵向视野，
          // 比 9:16 的窄裁切看得更全；部分机型/浏览器忽略竖屏请求时下方会再尝试纠正。
          const baseConstraints = (): MediaTrackConstraints => {
            const v: MediaTrackConstraints = {
              width: { ideal: 960 },
              height: { ideal: 1280 },
              aspectRatio: { ideal: 0.75 },
              frameRate: { ideal: 15, max: 20 },
            };
            if (deviceId) v.deviceId = { exact: deviceId };
            else v.facingMode = { ideal: 'environment' };
            return v;
          };
          const openCamera = async (): Promise<MediaStream> => {
            try {
              return await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: baseConstraints(),
              });
            } catch (err) {
              const name = (err as { name?: string })?.name || '';
              if (deviceId && (name === 'OverconstrainedError' || name === 'NotFoundError')) {
                // 之前选的镜头不在了 -> 退回自动后置
                const v = baseConstraints();
                delete (v as { deviceId?: unknown }).deviceId;
                v.facingMode = { ideal: 'environment' };
                return await navigator.mediaDevices.getUserMedia({ audio: false, video: v });
              }
              if (name === 'OverconstrainedError' || name === 'TypeError') {
                const v = baseConstraints();
                delete (v as { aspectRatio?: unknown }).aspectRatio;
                return await navigator.mediaDevices.getUserMedia({ audio: false, video: v });
              }
              throw err;
            }
          };
          stream = await openCamera();

          // list video inputs (some phones expose multiple rear lenses: main / ultra-wide)
          try {
            const all = await navigator.mediaDevices.enumerateDevices();
            setDevices(
              all
                .filter((d) => d.kind === 'videoinput' && d.deviceId)
                .map((d) => ({ id: d.deviceId, label: d.label || '摄像头' }))
            );
          } catch {
            // ignore
          }

          // Inspect focus / zoom capabilities and start in continuous AF when available.
          const vtrack = stream.getVideoTracks()[0] ?? null;
          trackRef.current = vtrack;
          if (vtrack) {
            try {
              const rawCaps = (vtrack.getCapabilities?.() ?? {}) as Record<string, unknown>;
              const rawSettings = (vtrack.getSettings?.() ?? {}) as Record<string, unknown>;
              const toRange = (r: unknown): CameraRange | undefined => {
                if (!r || typeof r !== 'object') return undefined;
                const o = r as { min?: unknown; max?: unknown; step?: unknown };
                if (typeof o.max !== 'number' || o.max <= 0) return undefined;
                const min = typeof o.min === 'number' ? o.min : 0;
                const step = typeof o.step === 'number' && o.step > 0 ? o.step : 0.1;
                return { min, max: o.max, step };
              };
              const modes = Array.isArray(rawCaps.focusMode)
                ? (rawCaps.focusMode as unknown[]).filter(
                    (m): m is string => typeof m === 'string'
                  )
                : [];
              const zoomCaps = toRange(rawCaps.zoom);
              const caps: CameraCaps = {
                focusModes: modes,
                focusDistance: toRange(rawCaps.focusDistance),
                zoom: zoomCaps,
              };
              setCameraCaps(caps);

              // 优先用最广视角：支持 0.6x 超广角时默认拉到最小倍率（等同系统相机 0.6x）
              const widest = zoomCaps && zoomCaps.min < 0.999 ? zoomCaps.min : 1;
              const pref = zoomPrefRef.current;
              const startZoom =
                pref !== null && zoomCaps && pref >= zoomCaps.min - 1e-6 && pref <= zoomCaps.max + 1e-6
                  ? pref
                  : zoomCaps && zoomCaps.min < 0.999
                  ? widest
                  : typeof rawSettings.zoom === 'number'
                  ? rawSettings.zoom
                  : 1;
              setZoomState(startZoom);
              sendScale(startZoom);
              if (zoomCaps && Math.abs(startZoom - (typeof rawSettings.zoom === 'number' ? rawSettings.zoom : 1)) > 1e-3) {
                try {
                  await vtrack.applyConstraints({
                    advanced: [{ zoom: startZoom }],
                  } as unknown as MediaTrackConstraints);
                } catch {
                  // ignore
                }
              }

              // 若浏览器仍给了横屏流，尝试强制回竖屏 3:4（不改设备时）
              const s = (vtrack.getSettings?.() ?? {}) as { width?: number; height?: number };
              if (s.width && s.height && s.width > s.height) {
                try {
                  await vtrack.applyConstraints({
                    width: { ideal: 960 },
                    height: { ideal: 1280 },
                    aspectRatio: { ideal: 0.75 },
                  } as MediaTrackConstraints);
                } catch {
                  // ignore — keep landscape stream, UI will show a hint
                }
              }

              const startMode = modes.includes('continuous')
                ? 'continuous'
                : typeof rawSettings.focusMode === 'string'
                ? rawSettings.focusMode
                : modes[0] || '';
              setFocusModeState(startMode);
              if (modes.includes('continuous')) {
                try {
                  await vtrack.applyConstraints({
                    advanced: [{ focusMode: 'continuous' }],
                  } as unknown as MediaTrackConstraints);
                } catch {
                  // ignore — device may reject focusMode in advanced mode
                }
              }
            } catch {
              // capabilities API unsupported — controls stay hidden
            }
          }
          video.srcObject = stream;
          await video.play();
          const publishInfo = () => {
            if (!video) return;
            const w = video.videoWidth;
            const h = video.videoHeight;
            if (w > 0 && h > 0) setStreamInfo({ width: w, height: h });
          };
          publishInfo();
          video.addEventListener('resize', publishInfo);
        }
      } catch (e) {
        if (cancelled) return;
        const name = (e as { name?: string })?.name || '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          fail('摄像头权限被拒绝，请在浏览器/系统设置中允许摄像头后重试，或改用「视频文件模拟」。');
        } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
          fail('没有检测到可用摄像头，可改用「视频文件模拟」或语音节奏。');
        } else {
          fail(e instanceof Error ? e.message : '摄像头启动失败');
        }
        return;
      }
      if (cancelled) return;

      // ---- 3. frame pump: video -> preview canvas -> JPEG -> WebSocket ---
      const preview = previewRef.current;
      const captureCanvas = document.createElement('canvas');
      const ctx = captureCanvas.getContext('2d');
      if (!ctx) {
        fail('当前浏览器不支持 Canvas 编码');
        return;
      }

      const pump = () => {
        if (cancelled || !ws || ws.readyState !== WebSocket.OPEN || !video) return;
        if (inFlight) {
          // drop frames if the server falls >2.5 s behind
          if (performance.now() - lastRecvAt > 2500) inFlight = false;
          return;
        }
        if (video.readyState < 2 || video.videoWidth === 0) return;
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        // 按长边缩到 ≤640（竖屏 960×1280 → 480×640；横屏 1280×720 → 640×360）
        const scale = Math.min(1, MAX_FRAME_H / Math.max(vw, vh));
        const bw = Math.max(2, Math.round((vw * scale) / 2) * 2);
        const bh = Math.max(2, Math.round((vh * scale) / 2) * 2);
        const rot = rotationRef.current;
        const swap = rot === 90 || rot === 270;
        const cw = swap ? bh : bw;
        const ch = swap ? bw : bh;
        if (captureCanvas.width !== cw || captureCanvas.height !== ch) {
          captureCanvas.width = cw;
          captureCanvas.height = ch;
        }
        ctx.save();
        if (rot === 90) {
          ctx.translate(cw, 0);
          ctx.rotate(Math.PI / 2);
        } else if (rot === 180) {
          ctx.translate(cw, ch);
          ctx.rotate(Math.PI);
        } else if (rot === 270) {
          ctx.translate(0, ch);
          ctx.rotate(-Math.PI / 2);
        }
        ctx.drawImage(video, 0, 0, bw, bh);
        ctx.restore();

        // mirror the frame into the visible preview canvas
        const pv = previewRef.current;
        if (pv) {
          if (pv.width !== cw || pv.height !== ch) {
            pv.width = cw;
            pv.height = ch;
          }
          const pctx = pv.getContext('2d');
          pctx?.drawImage(captureCanvas, 0, 0);
        }

        inFlight = true;
        lastSentAt = performance.now();
        captureCanvas.toBlob(
          (blob) => {
            if (cancelled || !blob || !ws || ws.readyState !== WebSocket.OPEN) {
              inFlight = false;
              return;
            }
            try {
              ws.send(blob);
            } catch {
              inFlight = false;
            }
          },
          'image/jpeg',
          0.62
        );
      };

      sendTimer = window.setInterval(pump, SEND_INTERVAL_MS);
      // first frame right away
      pump();
      void lastSentAt;
    };

    void start();

    return () => {
      cancelled = true;
      const sock = ws as WebSocket | null;
      if (sock && sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(JSON.stringify({ action: 'finish' }));
        } catch {
          // ignore
        }
        finishTimer = window.setTimeout(() => {
          cleanup();
        }, 350);
        // stop local media immediately
        if (stream) {
          stream.getTracks().forEach((t) => t.stop());
          stream = null;
        }
        if (sendTimer !== null) {
          window.clearInterval(sendTimer);
          sendTimer = null;
        }
        return;
      }
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, exercise, target, source, file, fileStartSec, token, nonce, deviceId]);

  // track current status for the onclose handler
  const statusRef = useRef<VideoCoachStatus>(status);
  statusRef.current = status;

  return {
    status,
    error,
    state,
    previewRef,
    fps,
    poseMs,
    restart,
    finish,
    camera: {
      caps: cameraCaps,
      focusMode,
      zoom,
      focusDistance,
      busy: cameraBusy,
      rotation,
      streamInfo,
      devices,
      deviceId,
      setFocusMode,
      triggerFocus,
      setZoom,
      setFocusDistance,
      setRotation,
      rotate,
      setDevice,
      resetCamera,
    },
  };
}
