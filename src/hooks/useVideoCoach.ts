import { useCallback, useEffect, useRef, useState } from 'react';
import {
  coachWsUrl,
  isCameraAvailable,
  type CoachEvent,
  type CoachState,
} from '../api/server';

export type CoachSource = 'camera' | 'file';
export type VideoCoachStatus = 'idle' | 'starting' | 'live' | 'error' | 'ended';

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

  // keep latest callbacks without re-opening the socket
  const cbRef = useRef({ onState, onEvent, onSummary });
  cbRef.current = { onState, onEvent, onSummary };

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
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 720 },
              height: { ideal: 1280 },
              frameRate: { ideal: 15, max: 20 },
            },
          });
          video.srcObject = stream;
          await video.play();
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
        const scale = Math.min(1, MAX_FRAME_H / vh);
        const cw = Math.max(2, Math.round((vw * scale) / 2) * 2);
        const ch = Math.max(2, Math.round((vh * scale) / 2) * 2);
        if (captureCanvas.width !== cw || captureCanvas.height !== ch) {
          captureCanvas.width = cw;
          captureCanvas.height = ch;
        }
        ctx.drawImage(video, 0, 0, cw, ch);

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
  }, [active, exercise, target, source, file, fileStartSec, token, nonce]);

  // track current status for the onclose handler
  const statusRef = useRef<VideoCoachStatus>(status);
  statusRef.current = status;

  return { status, error, state, previewRef, fps, poseMs, restart, finish };
}
