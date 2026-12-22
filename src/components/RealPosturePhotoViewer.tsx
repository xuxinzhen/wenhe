import { useEffect, useState } from 'react';
import { Camera, Eye, EyeOff } from 'lucide-react';
import type { PostureAngleSlide } from '../data/postureMedia';
import { EXERCISE_POSTURE_GALLERY } from '../data/postureMedia';

interface RealPosturePhotoViewerProps {
  /** Built-in exercise id (looks up EXERCISE_POSTURE_GALLERY) */
  exerciseId?: string;
  /** Or pass custom slides directly (e.g. Plank multi-angle hero) */
  customSlides?: PostureAngleSlide[];
  /** Compact mode for inside the Quick Log bottom drawer */
  compact?: boolean;
}

export function RealPosturePhotoViewer({
  exerciseId,
  customSlides,
  compact = false,
}: RealPosturePhotoViewerProps) {
  const slides = customSlides ?? (exerciseId ? EXERCISE_POSTURE_GALLERY[exerciseId] : undefined) ?? [];

  const [angleIdx, setAngleIdx] = useState(0);
  const [showPins, setShowPins] = useState(true);
  const [selectedPinIdx, setSelectedPinIdx] = useState(0);

  // Reset slide & selected checkpoint when exercise changes
  useEffect(() => {
    setAngleIdx(0);
    setSelectedPinIdx(0);
  }, [exerciseId]);

  // Reset selected checkpoint when angle tab switches
  const handleSelectAngle = (idx: number) => {
    setAngleIdx(idx);
    setSelectedPinIdx(0);
  };

  if (slides.length === 0) return null;

  const currentSlide = slides[Math.min(angleIdx, slides.length - 1)];
  const activeCheckpoint =
    currentSlide.checkpoints[
      Math.min(selectedPinIdx, Math.max(0, currentSlide.checkpoints.length - 1))
    ];

  return (
    <div className="bg-[#0B0E14] select-none">
      {/* Real-Person Photograph Stage */}
      <div
        className={`relative w-full overflow-hidden bg-[#0B0E14] ${
          compact ? 'aspect-[16/10]' : 'aspect-[4/3] sm:aspect-[16/10]'
        }`}
      >
        <img
          src={currentSlide.src}
          alt={currentSlide.alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          className={`w-full h-full transition-opacity duration-200 ${
            currentSlide.fit === 'contain'
              ? 'object-contain object-center bg-[#0B0E14]'
              : 'object-cover object-center'
          }`}
        />

        {/* Subtle Top & Bottom Gradient Vignette for crisp overlays */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/65 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

        {/* Top-Left Angle Indicator & Top-Right Pin Toggle */}
        <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 z-10">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/65 backdrop-blur-md border border-white/12 px-2.5 py-1 text-[11px] font-semibold text-[#F4F6F8]">
            <Camera className="w-3.5 h-3.5 text-[#C8F53B] shrink-0" />
            <span>{currentSlide.angleLabel}</span>
            {slides.length > 1 && (
              <span className="text-[#8E98A8] tabular-nums">
                {angleIdx + 1}/{slides.length}
              </span>
            )}
          </span>

          {currentSlide.checkpoints.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPins((prev) => !prev)}
              className={`min-h-8 px-2.5 rounded-lg backdrop-blur-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                showPins
                  ? 'bg-[#C8F53B]/20 border-[#C8F53B]/55 text-[#C8F53B]'
                  : 'bg-black/65 border-white/15 text-[#CBD5E1]'
              }`}
            >
              {showPins ? (
                <Eye className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{showPins ? '要点标注开' : '看纯图'}</span>
            </button>
          )}
        </div>

        {/* Interactive Numbered Anatomical Checkpoint Pins */}
        {showPins &&
          currentSlide.checkpoints.map((cp, idx) => {
            const isSelected = idx === selectedPinIdx;
            return (
              <button
                key={cp.id}
                type="button"
                onClick={() => setSelectedPinIdx(idx)}
                aria-label={`姿势要点 ${idx + 1}：${cp.label}`}
                style={{
                  left: `${cp.xPct}%`,
                  top: `${cp.yPct}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 transition-transform ${
                  isSelected ? 'scale-110 z-20' : 'hover:scale-105'
                }`}
              >
                {isSelected && (
                  <span className="absolute inset-0 -m-1.5 rounded-full bg-[#C8F53B]/35 animate-ping" />
                )}
                <span
                  className={`relative w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold tabular-nums shadow-lg border-2 ${
                    isSelected
                      ? 'bg-[#C8F53B] text-[#0B0D10] border-white'
                      : 'bg-[#0B0D10]/85 text-[#C8F53B] border-[#C8F53B]/80'
                  }`}
                >
                  {idx + 1}
                </span>
              </button>
            );
          })}

        {/* Bottom Caption Over Vignette */}
        <div className="pointer-events-none absolute inset-x-3 bottom-2 z-10">
          <p className="text-[11px] leading-snug text-[#E2E8F0] line-clamp-2 drop-shadow">
            {currentSlide.caption}
          </p>
        </div>
      </div>

      {/* Multi-Angle Switcher Strip */}
      {slides.length > 1 && (
        <div className="px-3 pt-2.5 pb-1 flex items-center gap-1.5 overflow-x-auto bg-[#0F1319] border-t border-white/6">
          {slides.map((slide, idx) => {
            const active = idx === angleIdx;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => handleSelectAngle(idx)}
                className={`min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#C8F53B] text-[#0B0D10]'
                    : 'bg-[#171D26] text-[#9AA5B4] hover:text-[#F4F6F8] border border-white/6'
                }`}
              >
                {slide.angleLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Synchronized Highlighted Posture Checkpoint Inspector */}
      {activeCheckpoint && (
        <div className="px-3 py-2.5 bg-[#0F1319] border-t border-white/6 space-y-2">
          {currentSlide.checkpoints.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {currentSlide.checkpoints.map((cp, idx) => {
                const active = idx === selectedPinIdx;
                return (
                  <button
                    key={cp.id}
                    type="button"
                    onClick={() => {
                      setShowPins(true);
                      setSelectedPinIdx(idx);
                    }}
                    className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#C8F53B]/15 text-[#C8F53B] border border-[#C8F53B]/45'
                        : 'bg-[#161C24] text-[#8E98A8] hover:text-[#E2E8F0] border border-white/6'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                        active
                          ? 'bg-[#C8F53B] text-[#0B0D10]'
                          : 'bg-white/10 text-[#CBD5E1]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span>{cp.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-start gap-2 text-xs leading-relaxed">
            <span className="w-5 h-5 rounded-full bg-[#C8F53B] text-[#0B0D10] text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              {selectedPinIdx + 1}
            </span>
            <p className="text-[#E2E8F0]">
              <span className="font-bold text-[#C8F53B] mr-1.5">
                {activeCheckpoint.label}：
              </span>
              {activeCheckpoint.detail}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
