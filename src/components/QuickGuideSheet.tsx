import { CheckCircle2, X } from 'lucide-react';
import { ALIGNMENT_CHECKLIST, PLANK_IMAGES } from '../data/plankData';
import { FormImage } from './FormImage';

interface QuickGuideSheetProps {
  open: boolean;
  onClose: () => void;
  onStartQuickPlank: () => void;
}

export function QuickGuideSheet({
  open,
  onClose,
  onStartQuickPlank,
}: QuickGuideSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#14181F] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl max-h-[88dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle on mobile */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-white/15" />
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-[#F4F6F8]">练前 10 秒姿势速查</h3>
            <p className="text-xs text-[#8E98A8] mt-0.5">确保耳、肩、髋、膝、踝保持一条直线</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭速查"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1C222B] text-[#D3DCE6] hover:text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-[#0B0D10] border border-white/8 relative">
            <FormImage
              src={PLANK_IMAGES.correctForm}
              alt="标准肘撑平板支撑侧面体态图解"
              caption="标准肘撑平板支撑"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4">
              <p className="text-xs font-semibold text-[#C8F53B]">正确示范 · 五点一线</p>
              <p className="text-xs text-[#E2E8F0] mt-0.5">
                双肘垂直落于肩部正下方，收腹夹臀，视线自然垂落垫面
              </p>
            </div>
          </div>

          <ul className="divide-y divide-white/8">
            {ALIGNMENT_CHECKLIST.map((item) => (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#C8F53B] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#F4F6F8]">{item.part}</p>
                  <p className="text-xs text-[#9AA5B4] mt-1 leading-relaxed">{item.cue}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="p-4 border-t border-white/8 bg-[#14181F] pb-safe shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartQuickPlank();
            }}
            className="w-full min-h-[50px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] font-bold text-sm hover:bg-[#d6fc59] active:scale-[0.98] transition-transform"
          >
            已核对姿势，立即开始训练
          </button>
        </div>
      </div>
    </div>
  );
}
