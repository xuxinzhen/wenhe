import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  X,
} from 'lucide-react';
import { isCameraAvailable } from '../api/server';

interface BodyPhotoCameraModalProps {
  open: boolean;
  dateLabel: string;
  onClose: () => void;
  onCaptureComplete: (files: File[]) => void;
}

interface CapturedShot {
  id: string;
  file: File;
  previewUrl: string;
}

async function openCameraStream(
  facing: 'environment' | 'user'
): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { exact: facing },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    },
    {
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1440 },
        height: { ideal: 1080 },
      },
      audio: false,
    },
    {
      video: { facingMode: facing },
      audio: false,
    },
    { video: true, audio: false },
  ];

  let lastErr: unknown = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw err;
      }
    }
  }
  throw lastErr ?? new Error('无法开启摄像头');
}

function describeCameraError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
      return '浏览器未授权摄像头权限，请在地址栏允许访问，或改用下方系统拍照。';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return '当前设备未检测到可用摄像头，可直接改用系统拍照或导入相册照片。';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return '摄像头正被其他应用占用，关闭占用程序后点击重试。';
    }
  }
  return err instanceof Error && err.message
    ? err.message
    : '摄像头启动失败，请重试或改用系统拍照。';
}

export function BodyPhotoCameraModal({
  open,
  dateLabel,
  onClose,
  onCaptureComplete,
}: BodyPhotoCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [status, setStatus] = useState<'starting' | 'ready' | 'error'>('starting');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [pendingShot, setPendingShot] = useState<CapturedShot | null>(null);
  const [queuedShots, setQueuedShots] = useState<CapturedShot[]>([]);
  const [flashActive, setFlashActive] = useState(false);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
  }, []);

  const clearShots = useCallback((shots: CapturedShot[], current: CapturedShot | null) => {
    for (const s of shots) {
      URL.revokeObjectURL(s.previewUrl);
    }
    if (current) {
      URL.revokeObjectURL(current.previewUrl);
    }
  }, []);

  const startCamera = useCallback(
    async (targetFacing: 'environment' | 'user') => {
      stopStream();
      setErrorText(null);
      if (!isCameraAvailable()) {
        setStatus('error');
        setErrorText('当前环境不支持网页直接调用摄像头（需要 HTTPS 安全上下文），可使用下方系统拍照或相册导入。');
        return;
      }

      setStatus('starting');
      try {
        const stream = await openCameraStream(targetFacing);
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.muted = true;
          video.playsInline = true;
          try {
            await video.play();
          } catch {
            // Some WebViews resolve play() on loadedmetadata
          }
        }
        setStatus('ready');
      } catch (err) {
        setStatus('error');
        setErrorText(describeCameraError(err));
      }
    },
    [stopStream]
  );

  // Auto-open camera when modal opens; clean up on close
  useEffect(() => {
    if (!open) {
      stopStream();
      setPendingShot((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
      setQueuedShots((prev) => {
        for (const s of prev) URL.revokeObjectURL(s.previewUrl);
        return [];
      });
      return;
    }

    let cancelled = false;
    void (async () => {
      if (!cancelled) {
        await startCamera(facing);
      }
    })();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open, facing, startCamera, stopStream]);

  // Re-attach live stream to video element when returning from shot preview
  useEffect(() => {
    if (!open || pendingShot) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      void video.play().catch(() => {});
    }
  }, [open, pendingShot]);

  if (!open) return null;

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facing === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 140);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!blob) return;

    const now = Date.now();
    const file = new File([blob], `checkin_${now}.jpg`, { type: 'image/jpeg' });
    const previewUrl = URL.createObjectURL(blob);
    setPendingShot({
      id: `shot_${now}`,
      file,
      previewUrl,
    });
  };

  const handleRetake = () => {
    if (pendingShot) {
      URL.revokeObjectURL(pendingShot.previewUrl);
      setPendingShot(null);
    }
  };

  const handleKeepAndShootMore = () => {
    if (!pendingShot) return;
    setQueuedShots((prev) => [...prev, pendingShot]);
    setPendingShot(null);
  };

  const handleFinishAndAnalyze = () => {
    const allShots = pendingShot ? [...queuedShots, pendingShot] : [...queuedShots];
    if (allShots.length === 0) {
      onClose();
      return;
    }
    const files = allShots.map((s) => s.file);
    clearShots(queuedShots, pendingShot);
    setQueuedShots([]);
    setPendingShot(null);
    stopStream();
    onCaptureComplete(files);
  };

  const handleNativeFallbackPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    clearShots(queuedShots, pendingShot);
    setQueuedShots([]);
    setPendingShot(null);
    stopStream();
    onCaptureComplete(files);
  };

  const handleClose = () => {
    clearShots(queuedShots, pendingShot);
    setQueuedShots([]);
    setPendingShot(null);
    stopStream();
    onClose();
  };

  const totalReadyCount = queuedShots.length + (pendingShot ? 1 : 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#05070A] text-[#F4F6F8] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="身材与称重拍照打卡"
    >
      {/* Hidden system camera capture fallback input */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleNativeFallbackPicked}
        className="hidden"
      />

      {/* Top Overlay Header */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 pt-safe-header py-3 bg-gradient-to-b from-black/80 via-black/45 to-transparent">
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#F4F6F8] truncate">
            拍照打卡 · {dateLabel}
          </p>
          <p className="text-[11px] text-[#A9B4C2] truncate">
            支持连拍正面、背面等身材打卡照，保存后离线压缩存储
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="关闭拍照"
          className="min-h-11 min-w-11 rounded-xl bg-black/55 border border-white/15 text-white flex items-center justify-center shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Main Viewfinder / Preview Stage */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black">
        {pendingShot ? (
          <img
            src={pendingShot.previewUrl}
            alt="刚拍摄的打卡照片预览"
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${
                facing === 'user' ? '-scale-x-100' : ''
              } ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
            />

            {/* Subtle framing corners when camera is active */}
            {status === 'ready' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-6 sm:inset-10"
              >
                <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-[#C8F53B]/75 rounded-tl-lg" />
                <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-[#C8F53B]/75 rounded-tr-lg" />
                <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-[#C8F53B]/75 rounded-bl-lg" />
                <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-[#C8F53B]/75 rounded-br-lg" />
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg bg-black/60 text-[11px] text-[#E2E8F0] whitespace-nowrap">
                  点击下方快门拍照，支持连续拍摄多张
                </div>
              </div>
            )}

            {/* Shutter flash feedback */}
            {flashActive && (
              <div className="pointer-events-none absolute inset-0 bg-white/75" />
            )}

            {status === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#14181F] border border-white/10 flex items-center justify-center">
                  <Camera className="w-6 h-6 text-[#C8F53B] animate-pulse" />
                </div>
                <p className="text-sm font-semibold text-[#F4F6F8]">
                  正在启动摄像头…
                </p>
                <p className="text-xs text-[#8E98A8]">
                  若浏览器弹出权限提示，请点击“允许”
                </p>
              </div>
            )}

            {status === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center max-w-sm mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-[#F25F5C]/15 border border-[#F25F5C]/35 flex items-center justify-center">
                  <Camera className="w-6 h-6 text-[#F25F5C]" />
                </div>
                <div className="space-y-1.5">
                  <p className="text-sm font-bold text-[#F4F6F8]">
                    无法直接打开网页摄像头
                  </p>
                  <p className="text-xs text-[#9AA5B4] leading-relaxed">
                    {errorText}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
                  <button
                    type="button"
                    onClick={() => void startCamera(facing)}
                    className="min-h-11 px-4 rounded-xl bg-[#1C222B] border border-white/12 text-xs font-semibold text-[#F4F6F8] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>重试摄像头</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="min-h-11 px-4 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>调用系统相机 / 相册</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <footer className="relative z-20 bg-[#0B0D10]/95 border-t border-white/10 px-4 pt-3 pb-safe">
        {/* Queued shot strip when user shoots multiple photos */}
        {queuedShots.length > 0 && (
          <div className="flex items-center gap-2 mb-3 overflow-x-auto pb-1">
            <span className="text-[11px] text-[#9AA5B4] shrink-0">
              已拍 {queuedShots.length} 张：
            </span>
            {queuedShots.map((shot, idx) => (
              <div
                key={shot.id}
                className="relative w-10 h-12 rounded-lg overflow-hidden border border-white/15 shrink-0"
              >
                <img
                  src={shot.previewUrl}
                  alt={`已拍照片 ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        )}

        {pendingShot ? (
          <div className="grid grid-cols-3 gap-2.5 pb-3">
            <button
              type="button"
              onClick={handleRetake}
              className="min-h-12 rounded-xl bg-[#181D26] border border-white/10 text-xs font-semibold text-[#D3DCE6] flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              <span>重拍</span>
            </button>
            <button
              type="button"
              onClick={handleKeepAndShootMore}
              className="min-h-12 rounded-xl bg-[#181D26] border border-white/15 text-xs font-semibold text-[#F4F6F8] flex items-center justify-center gap-1.5"
            >
              <Camera className="w-4 h-4 text-[#A78BFA]" />
              <span>再拍一张</span>
            </button>
            <button
              type="button"
              onClick={handleFinishAndAnalyze}
              className="min-h-12 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>保存照片{totalReadyCount > 1 ? `(${totalReadyCount})` : ''}</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 pb-3">
            <button
              type="button"
              onClick={() =>
                setFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              className="min-h-12 px-3.5 rounded-xl bg-[#14181F] border border-white/10 text-xs font-semibold text-[#D3DCE6] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <SwitchCamera className="w-4 h-4 text-[#38BDF8]" />
              <span>{facing === 'environment' ? '切前置' : '切后置'}</span>
            </button>

            <button
              type="button"
              disabled={status !== 'ready'}
              onClick={() => void handleCapture()}
              aria-label="拍照"
              className="w-[68px] h-[68px] rounded-full border-[3px] border-white/90 p-1.5 flex items-center justify-center disabled:opacity-40 active:scale-95 transition-transform"
            >
              <span className="w-full h-full rounded-full bg-[#C8F53B]" />
            </button>

            {queuedShots.length > 0 ? (
              <button
                type="button"
                onClick={handleFinishAndAnalyze}
                className="min-h-12 px-3.5 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>完成({queuedShots.length})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="min-h-12 px-3.5 rounded-xl bg-[#14181F] border border-white/10 text-xs font-semibold text-[#D3DCE6] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4 text-[#A78BFA]" />
                <span>系统相机</span>
              </button>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}
