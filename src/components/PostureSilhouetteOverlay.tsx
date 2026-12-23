import type { VideoStageMode } from './VideoCoachStage';

export type SilhouetteExerciseId = 'pushup' | 'wall-crunch' | 'plank';

interface PostureSilhouetteOverlayProps {
  exerciseId: SilhouetteExerciseId;
  mode: VideoStageMode;
  /** True when the backend analyzer has locked onto the expected exercise posture. */
  aligned: boolean;
  /** True when MediaPipe sees a human body (even if not yet in expected posture). */
  personVisible: boolean;
}

interface SilhouetteMeta {
  title: string;
  directionHint: string;
}

const META: Record<SilhouetteExerciseId, SilhouetteMeta> = {
  pushup: {
    title: '标准俯卧撑',
    directionHint: '头朝镜头近端 · 双肘向两侧展开',
  },
  'wall-crunch': {
    title: '靠墙仰卧摸腿',
    directionHint: '头朝镜头近端 · 双腿靠远端墙面',
  },
  plank: {
    title: '标准平板支撑',
    directionHint: '头朝镜头近端 · 双肘撑肩下方',
  },
};

/**
 * Full-bleed close-field perspective posture silhouette calibrated to real
 * head-of-mat smartphone wide-angle framing (portrait 9:16, 360x640 canvas).
 *
 * Proportions match actual near-field foreshortening:
 * - Head & broad shoulders fill the lower foreground (y ~ 62%..92%, width ~ 75%..95%).
 * - Torso tapers steeply in 1-point perspective toward hips (y ~ 47%) and feet (y ~ 34%).
 * - Combines a continuous sculpted anatomical silhouette with delicate AR keypoint
 *   alignment guides (shoulder-hip trapezoid & joint rings).
 */
export function PostureSilhouetteOverlay({
  exerciseId,
  mode,
  aligned,
  personVisible,
}: PostureSilhouetteOverlayProps) {
  if (mode === 'rest') return null;

  const meta = META[exerciseId];
  const isFraming = mode === 'framing';
  const needsAlign = mode === 'active' && !aligned;

  // Lime when framing or locked; warm amber when active & waiting for user to align
  const accent = needsAlign ? '#FBBF24' : '#C8F53B';
  const accentSoft = needsAlign ? 'rgba(251, 191, 36, 0.24)' : 'rgba(200, 245, 59, 0.22)';
  const accentMid = needsAlign ? 'rgba(251, 191, 36, 0.10)' : 'rgba(200, 245, 59, 0.09)';
  const accentFade = needsAlign ? 'rgba(251, 191, 36, 0.02)' : 'rgba(200, 245, 59, 0.02)';
  const matStroke = needsAlign ? 'rgba(251, 191, 36, 0.38)' : 'rgba(200, 245, 59, 0.34)';
  const guideStroke = needsAlign ? 'rgba(251, 191, 36, 0.72)' : 'rgba(200, 245, 59, 0.68)';

  const svgOpacity = isFraming
    ? 'opacity-90'
    : needsAlign
    ? 'opacity-85'
    : 'opacity-15';

  const gradId = `sil-fill-${exerciseId}-${needsAlign ? 'warn' : 'ok'}`;
  const headGradId = `sil-head-${exerciseId}-${needsAlign ? 'warn' : 'ok'}`;
  const glowId = `sil-glow-${exerciseId}`;

  return (
    <div
      className="absolute inset-0 z-10 pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Top Floating Alignment Status (kept clear of top safe bar & right camera buttons) */}
      {(isFraming || needsAlign) && (
        <div className="absolute inset-x-14 top-[calc(env(safe-area-inset-top)+62px)] z-20 flex justify-center">
          <div className="px-3.5 py-1.5 rounded-xl bg-black/55 backdrop-blur-md border border-white/10 text-center">
            <p
              className={`text-xs font-semibold tracking-wide leading-snug ${
                needsAlign ? 'text-amber-300' : 'text-[#C8F53B]'
              }`}
            >
              {isFraming
                ? `${meta.title} · ${meta.directionHint}`
                : personVisible
                ? `未识别到预期姿势 · 请贴合剪影对齐`
                : `未检测到人像 · 请入镜对齐剪影`}
            </p>
          </div>
        </div>
      )}

      {/* Full-Viewport Close-Field Perspective Silhouette SVG (360 x 640 portrait ratio) */}
      <svg
        viewBox="0 0 360 640"
        preserveAspectRatio="xMidYMax meet"
        className={`w-full h-full transition-opacity duration-500 ${svgOpacity}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={gradId} x1="180" y1="200" x2="180" y2="610" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={accentFade} />
            <stop offset="45%" stopColor={accentMid} />
            <stop offset="100%" stopColor={accentSoft} />
          </linearGradient>
          <radialGradient id={headGradId} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor={accentSoft} />
            <stop offset="100%" stopColor={accentMid} />
          </radialGradient>
          <filter id={glowId} x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor={accent} floodOpacity="0.45" />
          </filter>
        </defs>

        {/* Close-Field Perspective Yoga Mat Guide (matches real camera floor trapezoid) */}
        <path
          d="M 106 232 L 254 232 L 344 636 L 16 636 Z"
          stroke={matStroke}
          strokeWidth="1.5"
          strokeDasharray="8 8"
          fill="rgba(0, 0, 0, 0.08)"
        />
        {/* Subtle centerline axis */}
        <line
          x1="180"
          y1="238"
          x2="180"
          y2="624"
          stroke={matStroke}
          strokeWidth="1"
          strokeDasharray="4 10"
          opacity="0.7"
        />

        {/* ============================================================
            1. PUSHUP — Close-Field Foreshortened Anatomical Silhouette
            Directly calibrated to head-of-mat wide-angle perspective:
            - Feet foreshortened at y~205..265
            - Hips at y~285..325 (width ~118px)
            - Broad shoulders at y~400..445 (width ~228px)
            - Wide elbows reaching near frame edges (x~10 / x~350)
            - Forearms angling down to hands planted near bottom edges
            - Large foreground head dome centered at (180, 514)
           ============================================================ */}
        {exerciseId === 'pushup' && (
          <g filter={`url(#${glowId})`}>
            {/* Far Foreshortened Feet & Calves (tapering cleanly into glutes) */}
            <path
              d="
                M 136 276
                C 134 252, 138 228, 146 210
                C 150 202, 160 202, 164 210
                C 168 226, 170 248, 171 268
                L 189 268
                C 190 248, 192 226, 196 210
                C 200 202, 210 202, 214 210
                C 222 228, 226 252, 224 276
              "
              fill={`url(#${gradId})`}
              stroke={accent}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Shoe/Foot Anchor Outlines */}
            <ellipse cx="155" cy="207" rx="10" ry="6" fill={accentMid} stroke={accent} strokeWidth="1.6" />
            <ellipse cx="205" cy="207" rx="10" ry="6" fill={accentMid} stroke={accent} strokeWidth="1.6" />

            {/* Continuous Sculpted Upper Body Silhouette:
                Hips -> Waist -> Lats -> Broad Deltoids -> Wide Elbows -> Forearms -> Planted Hands */}
            <path
              d="
                M 134 274
                C 118 282, 114 298, 120 318
                C 114 342, 102 368, 86 388
                C 66 396, 44 408, 24 428
                C 10 442, 6 462, 10 486
                L 24 562
                C 26 576, 46 578, 52 564
                L 56 502
                C 60 478, 72 468, 92 464
                C 108 462, 122 456, 134 446
                C 148 438, 212 438, 226 446
                C 238 456, 252 462, 268 464
                C 288 468, 300 478, 304 502
                L 308 564
                C 314 578, 334 576, 336 562
                L 350 486
                C 354 462, 350 442, 336 428
                C 316 408, 294 396, 274 388
                C 258 368, 246 342, 240 318
                C 246 298, 242 282, 226 274
                C 212 266, 148 266, 134 274 Z
              "
              fill={`url(#${gradId})`}
              stroke={accent}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />

            {/* Sculpted Shoulder-Blade & Spine Depth Contour (gives real anatomical form) */}
            <path
              d="M 180 302 L 180 420"
              stroke={accent}
              strokeWidth="1.2"
              strokeDasharray="4 6"
              opacity="0.45"
            />
            <path
              d="M 122 396 C 142 380, 158 378, 174 386 M 238 396 C 218 380, 202 378, 186 386"
              stroke={accent}
              strokeWidth="1.3"
              strokeLinecap="round"
              opacity="0.38"
            />

            {/* BlazePose-Style Alignment Trapezoid (Hips <-> Shoulders <-> Elbows <-> Wrists) */}
            <path
              d="M 136 306 L 224 306 L 274 420 L 86 420 Z"
              stroke={guideStroke}
              strokeWidth="1.8"
              strokeDasharray="6 5"
              strokeLinejoin="round"
            />
            <path
              d="M 86 420 L 22 458 L 38 560 M 274 420 L 338 458 L 322 560"
              stroke={guideStroke}
              strokeWidth="1.8"
              strokeDasharray="6 5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Joint Target Rings (Hips, Shoulders, Elbows, Hands) */}
            {[
              [136, 306, 4.5],
              [224, 306, 4.5],
              [86, 420, 6],
              [274, 420, 6],
              [22, 458, 5.5],
              [338, 458, 5.5],
            ].map(([cx, cy, r], i) => (
              <g key={i}>
                <circle cx={cx} cy={cy} r={r} fill="rgba(7,9,12,0.55)" stroke={accent} strokeWidth="2" />
                <circle cx={cx} cy={cy} r={2} fill={accent} />
              </g>
            ))}

            {/* Palm Contact Targets (Bottom Left & Right) */}
            <circle cx="38" cy="564" r="14" fill={accentMid} stroke={accent} strokeWidth="2" strokeDasharray="4 3" />
            <circle cx="322" cy="564" r="14" fill={accentMid} stroke={accent} strokeWidth="2" strokeDasharray="4 3" />

            {/* Large Foreground Head Dome + Neck Transition (close-field realistic scale!) */}
            <path
              d="
                M 150 436
                C 146 446, 142 454, 134 464
                C 120 482, 118 518, 128 544
                C 138 570, 158 584, 180 584
                C 202 584, 222 570, 232 544
                C 242 518, 240 482, 226 464
                C 218 454, 214 446, 210 436
              "
              fill={`url(#${headGradId})`}
              stroke={accent}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Subtle crown arc on head for immediate front/top readability */}
            <path
              d="M 148 552 C 164 564, 196 564, 212 552"
              stroke={accent}
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.45"
            />
          </g>
        )}

        {/* ============================================================
            2. PLANK — Close-Field Foreshortened Forearm Plank Silhouette
            Same close-field scale, with elbows planted directly under
            shoulders and forearms angled inward to clasped hands in front.
           ============================================================ */}
        {exerciseId === 'plank' && (
          <g filter={`url(#${glowId})`}>
            {/* Far Foreshortened Feet & Calves */}
            <path
              d="
                M 138 278
                C 136 254, 140 230, 148 212
                C 152 204, 162 204, 166 212
                C 170 228, 171 250, 172 270
                L 188 270
                C 189 250, 190 228, 194 212
                C 198 204, 208 204, 212 212
                C 220 230, 224 254, 222 278
              "
              fill={`url(#${gradId})`}
              stroke={accent}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <ellipse cx="157" cy="209" rx="10" ry="6" fill={accentMid} stroke={accent} strokeWidth="1.6" />
            <ellipse cx="203" cy="209" rx="10" ry="6" fill={accentMid} stroke={accent} strokeWidth="1.6" />

            {/* Continuous Sculpted Back, Shoulders & Forearms Triangle */}
            <path
              d="
                M 136 276
                C 122 284, 118 300, 124 320
                C 116 346, 102 374, 86 398
                C 66 416, 52 442, 46 472
                C 42 490, 48 506, 62 522
                L 124 584
                C 138 596, 160 598, 174 590
                L 180 584
                L 186 590
                C 200 598, 222 596, 236 584
                L 298 522
                C 312 506, 318 490, 314 472
                C 308 442, 294 416, 274 398
                C 258 374, 244 346, 236 320
                C 242 300, 238 284, 224 276
                C 210 268, 150 268, 136 276 Z
              "
              fill={`url(#${gradId})`}
              stroke={accent}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />

            {/* Inner Forearm Separation Cutout (shows elbow-to-hand forearm bridge clearly) */}
            <path
              d="M 96 476 L 146 544 C 164 558, 196 558, 214 544 L 264 476"
              stroke={accent}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.72"
            />

            {/* BlazePose-Style Alignment Trapezoid (Hips <-> Shoulders <-> Elbows) */}
            <path
              d="M 138 308 L 222 308 L 268 416 L 92 416 Z"
              stroke={guideStroke}
              strokeWidth="1.8"
              strokeDasharray="6 5"
              strokeLinejoin="round"
            />
            <path
              d="M 92 416 L 68 488 L 154 576 M 268 416 L 292 488 L 206 576"
              stroke={guideStroke}
              strokeWidth="1.8"
              strokeDasharray="6 5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Elbow Support Target Pads */}
            <circle cx="68" cy="488" r="15" fill={accentMid} stroke={accent} strokeWidth="2" strokeDasharray="4 3" />
            <circle cx="292" cy="488" r="15" fill={accentMid} stroke={accent} strokeWidth="2" strokeDasharray="4 3" />

            {/* Joint Target Rings */}
            {[
              [138, 308, 4.5],
              [222, 308, 4.5],
              [92, 416, 6],
              [268, 416, 6],
              [68, 488, 5.5],
              [292, 488, 5.5],
            ].map(([cx, cy, r], i) => (
              <g key={i}>
                <circle cx={cx} cy={cy} r={r} fill="rgba(7,9,12,0.55)" stroke={accent} strokeWidth="2" />
                <circle cx={cx} cy={cy} r={2} fill={accent} />
              </g>
            ))}

            {/* Large Foreground Head Looking Down Between Forearms */}
            <path
              d="
                M 152 426
                C 146 438, 138 448, 132 460
                C 120 482, 122 514, 132 536
                C 142 556, 160 568, 180 568
                C 200 568, 218 556, 228 536
                C 238 514, 240 482, 228 460
                C 222 448, 214 438, 208 426
              "
              fill={`url(#${headGradId})`}
              stroke={accent}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* ============================================================
            3. WALL CRUNCH — Close-Field Supine Silhouette (Head Near Camera,
               Legs Elevated Against Far Wall, Arms Reaching Toward Shins)
           ============================================================ */}
        {exerciseId === 'wall-crunch' && (
          <g filter={`url(#${glowId})`}>
            {/* Far Wall Reference Bar */}
            <line
              x1="88"
              y1="208"
              x2="272"
              y2="208"
              stroke={accent}
              strokeWidth="2.6"
              strokeLinecap="round"
              opacity="0.78"
            />
            <text
              x="180"
              y="196"
              textAnchor="middle"
              fill={accent}
              fontSize="12"
              fontWeight="700"
              opacity="0.92"
            >
              远端墙面（双脚轻靠）
            </text>

            {/* Elevated Bent Legs Resting Against Far Wall */}
            <path
              d="
                M 128 336
                C 118 308, 114 276, 122 252
                L 132 216
                C 136 206, 152 206, 154 218
                L 152 256
                C 150 282, 158 312, 166 334
              "
              fill={`url(#${gradId})`}
              stroke={accent}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="
                M 232 336
                C 242 308, 246 276, 238 252
                L 228 216
                C 224 206, 208 206, 206 218
                L 208 256
                C 210 282, 202 312, 194 334
              "
              fill={`url(#${gradId})`}
              stroke={accent}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Feet against wall */}
            <ellipse cx="142" cy="212" rx="12" ry="6" fill={accentMid} stroke={accent} strokeWidth="1.8" />
            <ellipse cx="218" cy="212" rx="12" ry="6" fill={accentMid} stroke={accent} strokeWidth="1.8" />

            {/* Supine Sculpted Torso, Chest & Broad Near-Field Shoulders */}
            <path
              d="
                M 126 334
                C 116 356, 108 386, 98 416
                C 82 430, 74 448, 76 468
                C 78 486, 96 498, 124 502
                L 236 502
                C 264 498, 282 486, 284 468
                C 286 448, 278 430, 262 416
                C 252 386, 244 356, 234 334
                C 216 326, 144 326, 126 334 Z
              "
              fill={`url(#${gradId})`}
              stroke={accent}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />

            {/* Arms Reaching Forward Along Sides Toward Shins (Curl-Up Path) */}
            <path
              d="M 86 456 C 64 426, 68 380, 96 340 L 122 300"
              stroke={accent}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="7 5"
            />
            <path
              d="M 274 456 C 296 426, 292 380, 264 340 L 238 300"
              stroke={accent}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="7 5"
            />
            <circle cx="122" cy="298" r="9" fill={accentMid} stroke={accent} strokeWidth="2" />
            <circle cx="238" cy="298" r="9" fill={accentMid} stroke={accent} strokeWidth="2" />

            {/* BlazePose-Style Alignment Trapezoid */}
            <path
              d="M 134 344 L 226 344 L 266 456 L 94 456 Z"
              stroke={guideStroke}
              strokeWidth="1.8"
              strokeDasharray="6 5"
              strokeLinejoin="round"
            />

            {/* Curl-Up Direction Vector Arrows (Chest -> Knees) */}
            <path
              d="M 180 444 L 180 356 M 168 370 L 180 354 L 192 370"
              stroke={accent}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.92"
            />

            {/* Joint Target Rings */}
            {[
              [134, 344, 4.5],
              [226, 344, 4.5],
              [94, 456, 6],
              [266, 456, 6],
            ].map(([cx, cy, r], i) => (
              <g key={i}>
                <circle cx={cx} cy={cy} r={r} fill="rgba(7,9,12,0.55)" stroke={accent} strokeWidth="2" />
                <circle cx={cx} cy={cy} r={2} fill={accent} />
              </g>
            ))}

            {/* Large Foreground Head Resting on Mat Near Camera */}
            <path
              d="
                M 152 496
                C 138 504, 128 522, 128 544
                C 128 574, 150 596, 180 596
                C 210 596, 232 574, 232 544
                C 232 522, 222 504, 208 496
              "
              fill={`url(#${headGradId})`}
              stroke={accent}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
