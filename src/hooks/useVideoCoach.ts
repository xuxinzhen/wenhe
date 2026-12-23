import { useCallback, useEffect, useRef, useState } from 'react';
import {
  coachWsUrl,
  isCameraAvailable,
  type CoachEvent,
  type CoachState,
} from '../api/server';

export type CoachSource = 'camera' | 'file';
export type CameraFacing = 'environment' | 'user';
export type CameraStatus = 'idle' | 'starting' | 'ready' | 'error';
export type CoachWsStatus = 'idle' | 'connecting' | 'live' | 'error' | 'ended';
export type VideoCoachStatus = 'idle' | 'starting' | 'live' | 'error' | 'ended';

export interface CameraRange {
  min: number;
  max: number;
  step: number;
}

export interface CameraCaps {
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
  facingMode?: string;
}

export interface CameraControls {
  caps: CameraCaps;
  focusMode: string;
  zoom: number;
  focusDistance: number | null;
  busy: boolean;
  facingMode: CameraFacing;
  mirrored: boolean;
  rotation: number;
  streamInfo: CameraStreamInfo | null;
  devices: CameraDeviceInfo[];
  deviceId: string | null;
  setFocusMode: (mode: string) => void;
  triggerFocus: () => void;
  setZoom: (v: number) => void;
  setFocusDistance: (v: number) => void;
  setFacingMode: (mode: CameraFacing) => void;
  toggleFacingMode: () => void;
  setMirrored: (m: boolean) => void;
  setRotation: (deg: number) => void;
  rotate: () => void;
  setDevice: (id: string | null) => void;
  resetCamera: () => void;
}

export interface UseVideoCoachOptions {
  /** Keep the camera / local video stream warm (true during prep, active, and rest). */
  mediaActive: boolean;
  /** Run WebSocket pose analysis (true only during active set when not paused/leading-in). */
  analysisActive: boolean;
  exercise: 'pushup' | 'crunch' | 'plank';
  target: number;
  source: CoachSource;
  file?: File | null;
  fileStartSec?: number;
  token: string | null;
  onState?: (st: CoachState) => void;
  onEvent?: (ev: CoachEvent, st: CoachState) => void;
  onSummary?: (summary: Record<string, unknown>) => void;
}

export interface UseVideoCoachResult {
  /** Aggregate status for convenience. */
  status: VideoCoachStatus;
  cameraStatus: CameraStatus;
  wsStatus: CoachWsStatus;
  cameraError: string | null;
  wsError: string | null;
  error: string | null;
  state: CoachState | null;
  /** Bind this callback ref to the visible DOM <video autoPlay playsInline muted /> element. */
  bindVideoEl: (el: HTMLVideoElement | null) => void;
  fps: number;
  poseMs: number;
  restartCamera: () => void;
  restartAnalysis: () => void;
  resetSession: () => void;
  restart: () => void;
  finish: () => void;
  camera: CameraControls;
}

const TARGET_FPS = 12;
const SEND_INTERVAL_MS = Math.round(1000 / TARGET_FPS);
const MAX_FRAME_LONG_SIDE = 640;

function detectMobileDefaultFacing(): CameraFacing {
  if (typeof window === 'undefined') return 'environment';
  const isTouchPhone =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
    (window.innerWidth < 900 &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches));
  return isTouchPhone ? 'environment' : 'user';
}

function classifyCameraError(err: unknown): string {
  const name = (err as { name?: string })?.name || '';
  const msg = (err as { message?: string })?.message || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return '摄像头权限被拒绝或被浏览器拦截。请在地址栏 / 系统设置中允许摄像头访问后点击「重试」，或切换为「本地视频模拟」。';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return '摄像头正被其他应用占用或硬件启动异常。请关闭相机/微信视频等占用程序后重试。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '未检测到可用摄像头。你可以先用「本地视频模拟」体验识别，或切回「纯语音陪练」。';
  }
  if (name === 'OverconstrainedError') {
    return '当前镜头参数不兼容，已尝试降级仍无法开启，请切换前后镜头或改用「本地视频模拟」。';
  }
  return msg ? `摄像头启动失败：${msg}` : '摄像头启动失败，请重试或改用语音节奏模式。';
}

async function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 6000): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeEventListener('loadedmetadata', check);
      video.removeEventListener('loadeddata', check);
      video.removeEventListener('canplay', check);
      video.removeEventListener('resize', check);
      video.removeEventListener('error', onErr);
      if (err) reject(err);
      else resolve();
    };
    const check = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        finish();
      }
    };
    const onErr = () => finish(new Error('视频流解码失败'));
    const timer = window.setTimeout(() => {
      if (video.videoWidth > 0 && video.videoHeight > 0) finish();
      else finish(new Error('摄像头画面超时无输出'));
    }, timeoutMs);

    video.addEventListener('loadedmetadata', check);
    video.addEventListener('loadeddata', check);
    video.addEventListener('canplay', check);
    video.addEventListener('resize', check);
    video.addEventListener('error', onErr);
    check();
  });
}

/**
 * Decoupled live video coaching hook.
 *
 * 1. Media pipeline (`mediaActive`): opens camera (4-tier progressive fallback) or local file
 *    directly on a mounted DOM <video> element for tear-free 30-60 FPS preview across sets.
 * 2. Analysis pipeline (`analysisActive`): connects `/ws/coach` independently and streams
 *    12 FPS upright JPEG frames via an offscreen canvas without ever blocking preview rendering.
 */
export function useVideoCoach(opts: UseVideoCoachOptions): UseVideoCoachResult {
  const {
    mediaActive,
    analysisActive,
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

  const defaultFacing = useRef<CameraFacing>(detectMobileDefaultFacing()).current;

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [wsStatus, setWsStatus] = useState<CoachWsStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [wsError, setWsError] = useState<string | null>(null);
  const [state, setState] = useState<CoachState | null>(null);
  const [fps, setFps] = useState(0);
  const [poseMs, setPoseMs] = useState(0);

  const [cameraNonce, setCameraNonce] = useState(0);
  const [wsNonce, setWsNonce] = useState(0);

  const [facingMode, setFacingModeState] = useState<CameraFacing>(defaultFacing);
  const [mirrored, setMirroredState] = useState<boolean>(defaultFacing === 'user');
  const [rotation, setRotationState] = useState(0);
  const [deviceId, setDeviceIdState] = useState<string | null>(null);
  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [streamInfo, setStreamInfo] = useState<CameraStreamInfo | null>(null);

  const [cameraCaps, setCameraCaps] = useState<CameraCaps>({ focusModes: [] });
  const [focusMode, setFocusModeState] = useState('');
  const [zoom, setZoomState] = useState(1);
  const [focusDistance, setFocusDistanceState] = useState<number | null>(null);
  const [cameraBusy, setCameraBusy] = useState(false);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const resetPendingRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);
  const rotationRef = useRef(0);
  const zoomRef = useRef(1);
  const zoomPrefRef = useRef<number | null>(null);

  const cbRef = useRef({ onState, onEvent, onSummary });
  cbRef.current = { onState, onEvent, onSummary };

  // Bind mounted DOM <video> element and immediately attach any already-open stream/objectUrl
  const bindVideoEl = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
    if (!el) return;
    el.muted = true;
    el.playsInline = true;
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');

    if (streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      void el.play().catch(() => {});
    } else if (objectUrlRef.current && el.src !== objectUrlRef.current) {
      el.src = objectUrlRef.current;
      void el.play().catch(() => {});
    }
  }, []);

  const applyTrack = useCallback(
    async (constraint: Record<string, unknown>): Promise<boolean> => {
      const track = trackRef.current;
      if (!track || track.readyState !== 'live') return false;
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

  const setZoom = useCallback(
    (v: number) => {
      zoomPrefRef.current = v;
      zoomRef.current = v;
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

  const setFacingMode = useCallback((mode: CameraFacing) => {
    setDeviceIdState(null);
    setFacingModeState(mode);
    setMirroredState(mode === 'user');
    setRotation(0);
  }, [setRotation]);

  const toggleFacingMode = useCallback(() => {
    setDeviceIdState(null);
    setFacingModeState((prev) => {
      const next: CameraFacing = prev === 'environment' ? 'user' : 'environment';
      setMirroredState(next === 'user');
      return next;
    });
    setRotation(0);
  }, [setRotation]);

  const setMirrored = useCallback((m: boolean) => {
    setMirroredState(m);
  }, []);

  const setDevice = useCallback((id: string | null) => {
    setDeviceIdState(id || null);
  }, []);

  const resetCamera = useCallback(() => {
    setCameraBusy(true);
    void (async () => {
      zoomPrefRef.current = null;
      const widest =
        cameraCaps.zoom && cameraCaps.zoom.min >= 0.45 && cameraCaps.zoom.min < 0.95
          ? cameraCaps.zoom.min
          : 1;
      await applyTrack({ zoom: widest });
      zoomRef.current = widest;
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
  }, [applyTrack, cameraCaps.focusModes, cameraCaps.zoom, sendScale, setRotation]);

  const restartCamera = useCallback(() => setCameraNonce((n) => n + 1), []);
  const restartAnalysis = useCallback(() => setWsNonce((n) => n + 1), []);
  const restart = useCallback(() => {
    setCameraNonce((n) => n + 1);
    setWsNonce((n) => n + 1);
  }, []);

  const resetSession = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      resetPendingRef.current = true;
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        resetPendingRef.current = false;
        resetTimerRef.current = null;
      }, 1500);
      setState(null);
      try {
        ws.send(JSON.stringify({ action: 'reset' }));
      } catch {
        resetPendingRef.current = false;
      }
    }
  }, []);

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

  // =========================================================================
  // 1. MEDIA LIFECYCLE (camera or local video file -> mounted DOM <video>)
  // =========================================================================
  useEffect(() => {
    if (!mediaActive) {
      setCameraStatus('idle');
      setCameraError(null);
      setStreamInfo(null);
      return;
    }

    let cancelled = false;
    let localStream: MediaStream | null = null;
    let localObjectUrl: string | null = null;
    let boundVideo: HTMLVideoElement | null = null;

    setCameraStatus('starting');
    setCameraError(null);
    setCameraCaps({ focusModes: [] });
    setFocusModeState('');
    setFocusDistanceState(null);
    setCameraBusy(false);
    setStreamInfo(null);
    trackRef.current = null;

    const releaseMedia = () => {
      trackRef.current = null;
      if (localStream) {
        localStream.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
        localStream = null;
      }
      if (streamRef.current) {
        streamRef.current = null;
      }
      if (boundVideo) {
        try {
          boundVideo.pause();
          boundVideo.srcObject = null;
          boundVideo.removeAttribute('src');
          boundVideo.load();
        } catch {
          // ignore
        }
        boundVideo = null;
      }
      if (localObjectUrl) {
        URL.revokeObjectURL(localObjectUrl);
        localObjectUrl = null;
      }
      objectUrlRef.current = null;
    };

    const openWithFallback = async (): Promise<MediaStream> => {
      const opposite: CameraFacing = facingMode === 'environment' ? 'user' : 'environment';
      const tiers: MediaTrackConstraints[] = [];

      if (deviceId) {
        tiers.push({
          deviceId: { exact: deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        });
        tiers.push({ deviceId: { exact: deviceId } });
      }
      tiers.push({
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 24, max: 30 },
      });
      tiers.push({ facingMode: { ideal: facingMode } });
      tiers.push({ facingMode: { ideal: opposite } });

      let lastErr: unknown = null;
      for (const videoConstraints of tiers) {
        try {
          return await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: videoConstraints,
          });
        } catch (err) {
          lastErr = err;
          const name = (err as { name?: string })?.name || '';
          // Permission denied or hardware busy won't be fixed by loosening constraints
          if (
            name === 'NotAllowedError' ||
            name === 'PermissionDeniedError' ||
            name === 'SecurityError' ||
            name === 'NotReadableError' ||
            name === 'TrackStartError'
          ) {
            throw err;
          }
        }
      }
      // Final broadest fallback: let browser pick any available camera
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } catch (err) {
        throw lastErr ?? err;
      }
    };

    const startMedia = async () => {
      // Wait briefly if React hasn't attached the <video> ref yet
      let attempts = 0;
      while (!videoElRef.current && attempts < 20 && !cancelled) {
        await new Promise((r) => window.setTimeout(r, 25));
        attempts += 1;
      }
      if (cancelled) return;
      boundVideo = videoElRef.current;
      if (!boundVideo) {
        setCameraError('视频预览容器尚未就绪，请点击重试');
        setCameraStatus('error');
        return;
      }

      if (source === 'file') {
        if (!file) {
          setCameraError('请先在底部或右上角选择一个本地训练视频文件');
          setCameraStatus('error');
          return;
        }
        try {
          localObjectUrl = URL.createObjectURL(file);
          objectUrlRef.current = localObjectUrl;
          boundVideo.srcObject = null;
          boundVideo.src = localObjectUrl;
          boundVideo.loop = true;
          boundVideo.muted = true;
          boundVideo.playsInline = true;
          await waitForVideoReady(boundVideo, 8000);
          if (cancelled) return;
          if (fileStartSec > 0 && Number.isFinite(boundVideo.duration) && boundVideo.duration > 0.2) {
            boundVideo.currentTime = Math.min(fileStartSec, Math.max(0, boundVideo.duration - 0.1));
          }
          await boundVideo.play();
          if (cancelled) return;
          setStreamInfo({
            width: boundVideo.videoWidth,
            height: boundVideo.videoHeight,
          });
          setCameraStatus('ready');
        } catch (e) {
          if (cancelled) return;
          setCameraError(e instanceof Error ? e.message : '无法读取该本地视频文件');
          setCameraStatus('error');
        }
        return;
      }

      // Live Camera Source
      if (!isCameraAvailable()) {
        setCameraError(
          window.isSecureContext
            ? '当前浏览器不支持调用摄像头，可改用「本地视频模拟」或切回「纯语音陪练」。'
            : '当前页面不是 HTTPS 安全连接，浏览器禁止打开摄像头。请使用 https:// 链接访问，或先用「本地视频模拟」。'
        );
        setCameraStatus('error');
        return;
      }

      try {
        localStream = await openWithFallback();
        if (cancelled) {
          localStream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = localStream;

        const vtrack = localStream.getVideoTracks()[0] ?? null;
        trackRef.current = vtrack;

        if (vtrack) {
          vtrack.onended = () => {
            if (!cancelled) {
              setCameraError('摄像头连接意外中断（可能被系统回收），请点击「重新开启」');
              setCameraStatus('error');
            }
          };
        }

        // Bind to DOM <video> FIRST so preview starts immediately without waiting on optional caps
        boundVideo.src = '';
        boundVideo.srcObject = localStream;
        boundVideo.muted = true;
        boundVideo.playsInline = true;
        boundVideo.setAttribute('playsinline', 'true');
        boundVideo.setAttribute('webkit-playsinline', 'true');

        try {
          await boundVideo.play();
        } catch {
          // Some browsers need loadedmetadata before play() resolves
        }
        await waitForVideoReady(boundVideo, 6000);
        if (boundVideo.paused) {
          await boundVideo.play().catch(() => {});
        }
        if (cancelled) return;

        const publishInfo = () => {
          if (!boundVideo || cancelled) return;
          const w = boundVideo.videoWidth;
          const h = boundVideo.videoHeight;
          const s = (vtrack?.getSettings?.() ?? {}) as { facingMode?: string };
          if (w > 0 && h > 0) {
            setStreamInfo({ width: w, height: h, facingMode: s.facingMode });
          }
        };
        publishInfo();
        boundVideo.addEventListener('resize', publishInfo);
        setCameraStatus('ready');

        // Inspect optional hardware capabilities asynchronously AFTER preview is already live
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
            if (!cancelled) {
              setCameraCaps({
                focusModes: modes,
                focusDistance: toRange(rawCaps.focusDistance),
                zoom: zoomCaps,
              });
            }

            // Safely prefer ultra-wide zoom only when hardware explicitly exposes 0.45x..0.95x
            const currentZoom = typeof rawSettings.zoom === 'number' ? rawSettings.zoom : 1;
            const pref = zoomPrefRef.current;
            const targetZoom =
              pref !== null && zoomCaps && pref >= zoomCaps.min - 1e-6 && pref <= zoomCaps.max + 1e-6
                ? pref
                : zoomCaps && zoomCaps.min >= 0.45 && zoomCaps.min < 0.95
                ? zoomCaps.min
                : currentZoom;
            zoomRef.current = targetZoom;
            if (!cancelled) setZoomState(targetZoom);
            sendScale(targetZoom);

            if (zoomCaps && Math.abs(targetZoom - currentZoom) > 1e-3) {
              try {
                await vtrack.applyConstraints({
                  advanced: [{ zoom: targetZoom }],
                } as unknown as MediaTrackConstraints);
              } catch {
                // ignore unsupported zoom
              }
            }

            const startMode = modes.includes('continuous')
              ? 'continuous'
              : typeof rawSettings.focusMode === 'string'
              ? rawSettings.focusMode
              : modes[0] || '';
            if (!cancelled) setFocusModeState(startMode);
            if (modes.includes('continuous')) {
              try {
                await vtrack.applyConstraints({
                  advanced: [{ focusMode: 'continuous' }],
                } as unknown as MediaTrackConstraints);
              } catch {
                // ignore
              }
            }
          } catch {
            // capabilities API unsupported
          }
        }

        // Enumerate devices AFTER permission is granted (labels are now populated)
        try {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) {
            const seen = new Set<string>();
            const list: CameraDeviceInfo[] = [];
            for (const d of all) {
              if (d.kind === 'videoinput' && d.deviceId && !seen.has(d.deviceId)) {
                seen.add(d.deviceId);
                list.push({ id: d.deviceId, label: d.label || '摄像头' });
              }
            }
            setDevices(list);
          }
        } catch {
          // ignore
        }
      } catch (e) {
        if (cancelled) return;
        setCameraError(classifyCameraError(e));
        setCameraStatus('error');
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && boundVideo && boundVideo.paused) {
        void boundVideo.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    void startMedia();

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      releaseMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaActive, source, file, facingMode, deviceId, cameraNonce]);

  // Seek file video cleanly when fileStartSec changes or a new analysis set starts
  useEffect(() => {
    if (source !== 'file' || cameraStatus !== 'ready' || !analysisActive) return;
    const video = videoElRef.current;
    if (!video) return;
    if (fileStartSec > 0 && Number.isFinite(video.duration) && video.duration > 0.2) {
      video.currentTime = Math.min(fileStartSec, Math.max(0, video.duration - 0.1));
    }
    if (video.paused) {
      void video.play().catch(() => {});
    }
  }, [source, cameraStatus, analysisActive, fileStartSec, exercise]);

  // =========================================================================
  // 2. WEBSOCKET POSE ANALYSIS LIFECYCLE (independent of camera preview!)
  // =========================================================================
  useEffect(() => {
    if (!analysisActive) {
      setWsStatus('idle');
      setWsError(null);
      setState(null);
      setFps(0);
      setPoseMs(0);
      return;
    }

    if (!token) {
      setWsStatus('error');
      setWsError('登录态失效，请重新登录以连接视频姿态识别服务');
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;
    let sendTimer: number | null = null;
    let finishTimer: number | null = null;
    let inFlight = false;
    let lastRecvAt = performance.now();

    const captureCanvas = document.createElement('canvas');
    const ctx = captureCanvas.getContext('2d');

    setWsStatus('connecting');
    setWsError(null);
    setState(null);
    setFps(0);
    setPoseMs(0);

    const cleanupWs = () => {
      if (sendTimer !== null) window.clearInterval(sendTimer);
      if (finishTimer !== null) window.clearTimeout(finishTimer);
      sendTimer = null;
      finishTimer = null;
      if (ws) {
        ws.onopen = null;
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
    };

    const pump = () => {
      if (cancelled || !ws || ws.readyState !== WebSocket.OPEN || !ctx) return;
      const video = videoElRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }
      if (inFlight) {
        if (performance.now() - lastRecvAt > 2500) {
          inFlight = false;
        }
        return;
      }

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const scale = Math.min(1, MAX_FRAME_LONG_SIDE / Math.max(vw, vh));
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

      inFlight = true;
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
        0.65
      );
    };

    const wsUrl = coachWsUrl(token, exercise, target);
    ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    const connectTimeout = window.setTimeout(() => {
      if (!cancelled && wsRef.current === ws && wsStatusRef.current === 'connecting') {
        setWsError('姿态识别服务连接超时，可点「重连」或先用手动计数');
        setWsStatus('error');
        cleanupWs();
      }
    }, 9000);

    ws.onmessage = (evt) => {
      if (typeof evt.data !== 'string' || cancelled) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      const type = msg.type;
      if (type === 'ready') {
        window.clearTimeout(connectTimeout);
        setWsStatus('live');
        setWsError(null);
        // Sync current lens zoom multiplier immediately upon ready
        if (Math.abs(zoomRef.current - 1) > 1e-3) {
          sendScale(zoomRef.current);
        }
        sendTimer = window.setInterval(pump, SEND_INTERVAL_MS);
        pump();
        return;
      }
      if (type === 'reset_ok') {
        resetPendingRef.current = false;
        if (resetTimerRef.current !== null) {
          window.clearTimeout(resetTimerRef.current);
          resetTimerRef.current = null;
        }
        return;
      }
      if (type === 'state') {
        inFlight = false;
        lastRecvAt = performance.now();
        if (resetPendingRef.current) {
          return;
        }
        const st = msg as unknown as CoachState;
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
        setWsStatus('ended');
        return;
      }
      if (type === 'error') {
        inFlight = false;
        setWsError(String(msg.message || '姿态识别引擎异常'));
        setWsStatus('error');
      }
    };

    ws.onerror = () => {
      window.clearTimeout(connectTimeout);
      if (!cancelled) {
        setWsError('姿态识别服务暂不可用（摄像头画面不受影响，可点重连或手动计次）');
        setWsStatus('error');
      }
    };

    ws.onclose = () => {
      window.clearTimeout(connectTimeout);
      if (sendTimer !== null) {
        window.clearInterval(sendTimer);
        sendTimer = null;
      }
      if (!cancelled && wsStatusRef.current === 'live') {
        setWsStatus('ended');
      }
    };

    return () => {
      cancelled = true;
      window.clearTimeout(connectTimeout);
      if (sendTimer !== null) {
        window.clearInterval(sendTimer);
        sendTimer = null;
      }
      const sock = ws;
      if (sock && sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(JSON.stringify({ action: 'finish' }));
        } catch {
          // ignore
        }
        finishTimer = window.setTimeout(() => {
          cleanupWs();
        }, 300);
        return;
      }
      cleanupWs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisActive, exercise, target, token, wsNonce]);

  const wsStatusRef = useRef<CoachWsStatus>(wsStatus);
  wsStatusRef.current = wsStatus;

  // Derived aggregate status for backwards-friendly checks
  let status: VideoCoachStatus = 'idle';
  if (cameraStatus === 'error') {
    status = 'error';
  } else if (cameraStatus === 'starting') {
    status = 'starting';
  } else if (cameraStatus === 'ready') {
    if (!analysisActive) {
      status = 'live';
    } else if (wsStatus === 'error') {
      status = 'error';
    } else if (wsStatus === 'ended') {
      status = 'ended';
    } else {
      status = 'live';
    }
  }

  return {
    status,
    cameraStatus,
    wsStatus,
    cameraError,
    wsError,
    error: cameraError || wsError,
    state,
    bindVideoEl,
    fps,
    poseMs,
    restartCamera,
    restartAnalysis,
    resetSession,
    restart,
    finish,
    camera: {
      caps: cameraCaps,
      focusMode,
      zoom,
      focusDistance,
      busy: cameraBusy,
      facingMode,
      mirrored,
      rotation,
      streamInfo,
      devices,
      deviceId,
      setFocusMode,
      triggerFocus,
      setZoom,
      setFocusDistance,
      setFacingMode,
      toggleFacingMode,
      setMirrored,
      setRotation,
      rotate,
      setDevice,
      resetCamera,
    },
  };
}
