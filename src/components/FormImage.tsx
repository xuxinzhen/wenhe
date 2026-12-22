import { useState } from 'react';
import { Activity } from 'lucide-react';

interface FormImageProps {
  src: string;
  alt: string;
  caption?: string;
  className?: string;
}

export function FormImage({ src, alt, caption, className = '' }: FormImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center bg-gradient-to-br from-[#161C24] to-[#0E1218] text-center p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="w-11 h-11 rounded-full bg-[#1C232E] border border-white/10 flex items-center justify-center mb-3 text-[#C8F53B]">
          <Activity className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-[#F4F6F8]">{caption || alt}</p>
        <p className="text-xs text-[#8E98A8] mt-1">动作示意参考</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

/**
 * Real-person photographic focus callout for neck/shoulder plank mistakes
 * (zero stick-figure illustrations).
 */
export function RealMistakeFocusPhoto({
  src,
  alt,
  focusZone,
}: {
  src: string;
  alt: string;
  focusZone: 'head-up' | 'shrug';
}) {
  const isHead = focusZone === 'head-up';

  return (
    <div className="relative w-full h-full bg-[#0B0D10] overflow-hidden">
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        className={`w-full h-full object-cover transition-transform ${
          isHead ? 'scale-125 object-[26%_40%]' : 'scale-125 object-[35%_45%]'
        }`}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/30" />

      {/* Focused Anatomical Warning Ring on Real Photo */}
      <div
        style={{
          left: isHead ? '28%' : '42%',
          top: isHead ? '38%' : '36%',
        }}
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
      >
        <span className="block w-14 h-14 rounded-full border-2 border-[#F25F5C] bg-[#F25F5C]/15 shadow-[0_0_24px_rgba(242,95,92,0.5)]" />
        <span className="mt-1.5 block whitespace-nowrap -translate-x-1/4 rounded-md bg-black/80 border border-[#F25F5C]/60 px-2 py-0.5 text-[11px] font-bold text-[#F25F5C]">
          {isHead ? '重点盯防：后颈放松不抬头' : '重点盯防：前臂推地不耸肩'}
        </span>
      </div>
    </div>
  );
}

