import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Gauge,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type { WorkoutSessionConfig } from '../types';
import {
  TUTORIAL_CATEGORIES,
  VIDEO_TUTORIALS,
  type TutorialCategory,
  type VideoChapter,
  type VideoTutorialItem,
} from '../data/videoTutorials';
import { audioCoach } from '../utils/audioCoach';

interface GuideViewProps {
  onStartSession: (config: WorkoutSessionConfig) => void;
  onJumpToLogExercise: (exerciseId: string) => void;
}

function getActiveChapter(
  item: VideoTutorialItem,
  currentSec: number
): { chapter: VideoChapter; index: number } {
  for (let i = 0; i < item.chapters.length; i++) {
    const ch = item.chapters[i];
    if (currentSec >= ch.startSec && currentSec < ch.endSec) {
      return { chapter: ch, index: i };
    }
  }
  const lastIdx = item.chapters.length - 1;
  return { chapter: item.chapters[lastIdx], index: lastIdx };
}

export function GuideView({
  onStartSession,
  onJumpToLogExercise,
}: GuideViewProps) {
  const [category, setCategory] = useState<TutorialCategory>('all');
  const [selectedId, setSelectedId] = useState<string>(VIDEO_TUTORIALS[0].id);
  const [isPlaying, setIsPlaying] = useState(true);
  const [slowMo, setSlowMo] = useState(false);
  const [voiceGuideOn, setVoiceGuideOn] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(9);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  const inlineVideoRef = useRef<HTMLVideoElement | null>(null);
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastSpokenChapterKeyRef = useRef<string>('');
  const touchStartYRef = useRef<number | null>(null);

  const filteredVideos = useMemo(
    () =>
      category === 'all'
        ? VIDEO_TUTORIALS
        : VIDEO_TUTORIALS.filter((v) => v.category === category),
    [category]
  );

  const activeIndex = useMemo(() => {
    const idx = filteredVideos.findIndex((v) => v.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [filteredVideos, selectedId]);

  const activeVideo = filteredVideos[activeIndex] ?? VIDEO_TUTORIALS[0];

  // Keep selectedId synced when switching category
  useEffect(() => {
    if (!filteredVideos.some((v) => v.id === selectedId) && filteredVideos[0]) {
      setSelectedId(filteredVideos[0].id);
    }
  }, [filteredVideos, selectedId]);

  // Reset playback state when active video changes
  useEffect(() => {
    setCurrentTime(0);
    setDuration(activeVideo.durationSec);
    setIsPlaying(true);
    lastSpokenChapterKeyRef.current = '';
    audioCoach.cancelSpeech();
  }, [activeVideo.id, activeVideo.durationSec]);

  // Sync playbackRate (0.5x slow-mo vs 1.0x)
  useEffect(() => {
    const rate = slowMo ? 0.55 : 1.0;
    if (inlineVideoRef.current) inlineVideoRef.current.playbackRate = rate;
    if (modalVideoRef.current) modalVideoRef.current.playbackRate = rate;
  }, [slowMo, activeVideo.id, fullscreenOpen]);

  // Pause inline video while fullscreen reels modal is open
  useEffect(() => {
    const inlineEl = inlineVideoRef.current;
    if (!inlineEl) return;
    if (fullscreenOpen) {
      inlineEl.pause();
    } else if (isPlaying) {
      void inlineEl.play().catch(() => {});
    }
  }, [fullscreenOpen, isPlaying]);

  // Stop voiceover on unmount
  useEffect(() => {
    return () => {
      audioCoach.cancelSpeech();
    };
  }, []);

  const { chapter: activeChapter, index: activeChapterIdx } = useMemo(
    () => getActiveChapter(activeVideo, currentTime),
    [activeVideo, currentTime]
  );

  // Synchronized live Chinese voice narration per chapter when voiceGuideOn is active
  useEffect(() => {
    if (!voiceGuideOn || !isPlaying) {
      if (!voiceGuideOn) audioCoach.cancelSpeech();
      return;
    }
    const key = `${activeVideo.id}:${activeChapter.id}`;
    if (lastSpokenChapterKeyRef.current !== key) {
      lastSpokenChapterKeyRef.current = key;
      audioCoach.speak(activeChapter.voiceText, true, true);
    }
  }, [voiceGuideOn, isPlaying, activeVideo.id, activeChapter]);

  const getCurrentVideoEl = () =>
    fullscreenOpen ? modalVideoRef.current : inlineVideoRef.current;

  const togglePlayPause = () => {
    const el = getCurrentVideoEl();
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
      audioCoach.cancelSpeech();
    }
  };

  const seekToChapter = (ch: VideoChapter) => {
    const el = getCurrentVideoEl();
    if (el) {
      el.currentTime = ch.startSec + 0.05;
      if (el.paused) {
        void el.play().catch(() => {});
        setIsPlaying(true);
      }
    }
    setCurrentTime(ch.startSec + 0.05);
    if (voiceGuideOn) {
      lastSpokenChapterKeyRef.current = `${activeVideo.id}:${ch.id}`;
      audioCoach.speak(ch.voiceText, true, true);
    }
  };

  const toggleVoiceGuide = () => {
    audioCoach.unlock();
    setVoiceGuideOn((prev) => {
      const next = !prev;
      if (next) {
        lastSpokenChapterKeyRef.current = `${activeVideo.id}:${activeChapter.id}`;
        audioCoach.speak(activeChapter.voiceText, true, true);
      } else {
        audioCoach.cancelSpeech();
      }
      return next;
    });
  };

  const stepVideo = (delta: number) => {
    if (filteredVideos.length <= 1) return;
    const nextIdx =
      (activeIndex + delta + filteredVideos.length) % filteredVideos.length;
    setSelectedId(filteredVideos[nextIdx].id);
  };

  const handleActionTrigger = (item: VideoTutorialItem) => {
    audioCoach.cancelSpeech();
    setFullscreenOpen(false);
    audioCoach.unlock();

    if (item.actionMode === 'plank') {
      onStartSession({
        mode: 'countdown',
        title: '标准姿势巩固 · 60 秒',
        subtitle: '按教程五点一线标准执行',
        stages: [
          {
            id: 'guide-std-1',
            name: '标准肘撑平板',
            durationSec: 60,
            restAfterSec: 0,
            focusCue: '沉肩推地、收紧腹部、夹紧臀部、保持均匀呼吸',
          },
        ],
      });
      return;
    }

    if (item.actionMode === 'side-plank') {
      onStartSession({
        mode: 'plan',
        title: '左右侧平板专项练习',
        subtitle: '左右各 30 秒 · 强化侧腹肌群',
        stages: [
          {
            id: 'side-l',
            name: '左侧平板支撑',
            durationSec: 30,
            restAfterSec: 15,
            focusCue: '左肘垂直于左肩下方，主动把髋部向上顶离垫面',
          },
          {
            id: 'side-r',
            name: '右侧平板支撑',
            durationSec: 30,
            restAfterSec: 0,
            focusCue: '右肘稳固推地，保持头、躯干与双脚呈斜直线',
          },
        ],
      });
      return;
    }

    onJumpToLogExercise(item.exerciseId);
  };

  const renderVideoStage = (isModal: boolean) => {
    const videoRef = isModal ? modalVideoRef : inlineVideoRef;
    const totalDur = Math.max(duration, activeVideo.durationSec, 1);

    return (
      <div
        className={`relative bg-[#080A0D] overflow-hidden select-none ${
          isModal
            ? 'w-full h-full max-w-[480px] mx-auto sm:rounded-3xl'
            : 'w-full aspect-[9/14] sm:aspect-[9/13] max-h-[68dvh] rounded-3xl border border-white/10'
        }`}
        onTouchStart={
          isModal
            ? (e) => {
                touchStartYRef.current = e.touches[0]?.clientY ?? null;
              }
            : undefined
        }
        onTouchEnd={
          isModal
            ? (e) => {
                const startY = touchStartYRef.current;
                const endY = e.changedTouches[0]?.clientY ?? null;
                touchStartYRef.current = null;
                if (startY === null || endY === null) return;
                const dy = startY - endY;
                if (Math.abs(dy) > 55) {
                  stepVideo(dy > 0 ? 1 : -1);
                }
              }
            : undefined
        }
      >
        {/* Main Real MP4 Looping Tutorial Video */}
        <video
          key={`${activeVideo.id}-${isModal ? 'modal' : 'inline'}`}
          ref={videoRef}
          src={activeVideo.videoUrl}
          poster={activeVideo.posterSrc}
          autoPlay={!isModal ? !fullscreenOpen : true}
          loop
          muted
          playsInline
          preload="auto"
          onClick={togglePlayPause}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            v.playbackRate = slowMo ? 0.55 : 1.0;
            if (v.duration && Number.isFinite(v.duration)) {
              setDuration(v.duration);
            }
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          className="w-full h-full object-cover cursor-pointer"
        />

        {/* Top Scrim Bar */}
        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/75 via-black/30 to-transparent px-4 pt-3.5 pb-8 flex items-center justify-between gap-2 pointer-events-none">
          <div className="min-w-0 pointer-events-auto">
            <p className="text-[11px] font-semibold text-[#C8F53B] tracking-wide">
              {activeVideo.categoryLabel} · {activeVideo.equipment}
            </p>
            <h2 className="text-base sm:text-lg font-bold text-white leading-tight truncate mt-0.5">
              {activeVideo.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
            {isModal ? (
              <button
                type="button"
                onClick={() => setFullscreenOpen(false)}
                className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white"
                aria-label="退出全屏刷视频"
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setFullscreenOpen(true)}
                className="min-h-9 px-3 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 hover:bg-black/75 transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#C8F53B]" />
                <span>全屏刷</span>
              </button>
            )}
          </div>
        </div>

        {/* Center Pause Indicator */}
        {!isPlaying && (
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label="继续播放教程视频"
            className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center text-[#C8F53B] shadow-xl"
          >
            <Play className="w-7 h-7 fill-current ml-0.5" />
          </button>
        )}

        {/* Right-Side Short-Video Floating Action Rail */}
        <div className="absolute right-3 bottom-32 flex flex-col items-center gap-2.5 z-10">
          <button
            type="button"
            onClick={toggleVoiceGuide}
            className={`w-12 h-12 rounded-2xl backdrop-blur-md border flex flex-col items-center justify-center gap-0.5 transition-colors ${
              voiceGuideOn
                ? 'bg-[#C8F53B] border-[#C8F53B] text-[#0B0D10]'
                : 'bg-black/55 border-white/15 text-white hover:bg-black/75'
            }`}
            aria-label={voiceGuideOn ? '关闭语音解说' : '开启语音解说'}
          >
            {voiceGuideOn ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span className="text-[10px] font-bold leading-none">
              {voiceGuideOn ? '解说开' : '解说'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSlowMo((s) => !s)}
            className={`w-12 h-12 rounded-2xl backdrop-blur-md border flex flex-col items-center justify-center gap-0.5 transition-colors ${
              slowMo
                ? 'bg-sky-400 border-sky-300 text-[#0B0D10]'
                : 'bg-black/55 border-white/15 text-white hover:bg-black/75'
            }`}
            aria-label={slowMo ? '恢复原速' : '切换慢放'}
          >
            <Gauge className="w-4 h-4" />
            <span className="text-[10px] font-bold leading-none tabular-nums">
              {slowMo ? '0.5x' : '1.0x'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleActionTrigger(activeVideo)}
            className="w-12 h-12 rounded-2xl bg-[#C8F53B]/90 hover:bg-[#C8F53B] text-[#0B0D10] flex flex-col items-center justify-center gap-0.5 shadow-lg"
            aria-label="直接去练这个动作"
          >
            {activeVideo.actionMode === 'log' ? (
              <Dumbbell className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 fill-current" />
            )}
            <span className="text-[10px] font-bold leading-none">去练</span>
          </button>

          {filteredVideos.length > 1 && (
            <div className="flex flex-col gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => stepVideo(-1)}
                className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:bg-black/75"
                aria-label="上一个视频"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => stepVideo(1)}
                className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:bg-black/75"
                aria-label="下一个视频"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>

        {/* Bottom Scrim: Live Synced Video Subtitle + Chapter Scrubber */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-4 pt-12 pb-3.5 space-y-2.5">
          {/* Live Synced Action Caption */}
          <div className="pr-14 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              {activeChapter.isWarning ? (
                <AlertTriangle className="w-3.5 h-3.5 text-[#F25F5C] shrink-0" />
              ) : null}
              <span
                className={
                  activeChapter.isWarning ? 'text-[#F25F5C]' : 'text-[#C8F53B]'
                }
              >
                {activeChapter.shortLabel}
              </span>
              <span className="text-white/40" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] font-normal text-white/75 inline-flex items-center gap-1 truncate">
                <Wind className="w-3 h-3 text-sky-400 shrink-0" />
                {activeVideo.breathingTip}
              </span>
            </div>

            <p className="text-sm sm:text-base font-bold text-white leading-snug drop-shadow">
              {activeChapter.caption}
            </p>
          </div>

          {/* Clickable Synchronized Chapter Timeline */}
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${activeVideo.chapters.length}, minmax(0, 1fr))` }}>
            {activeVideo.chapters.map((ch, idx) => {
              const segLen = Math.max(0.1, ch.endSec - ch.startSec);
              const fillPct =
                idx < activeChapterIdx
                  ? 100
                  : idx === activeChapterIdx
                  ? Math.max(
                      0,
                      Math.min(100, ((currentTime - ch.startSec) / segLen) * 100)
                    )
                  : 0;

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => seekToChapter(ch)}
                  className="text-left group py-1"
                >
                  <div className="h-1.5 rounded-full bg-white/20 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        ch.isWarning ? 'bg-[#F25F5C]' : 'bg-[#C8F53B]'
                      }`}
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                  <span
                    className={`block text-[10px] mt-1 truncate font-medium ${
                      idx === activeChapterIdx
                        ? ch.isWarning
                          ? 'text-[#F25F5C]'
                          : 'text-[#C8F53B]'
                        : 'text-white/60 group-hover:text-white/90'
                    }`}
                  >
                    {ch.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Subtle playback telemetry line */}
          <div className="flex items-center justify-between text-[11px] text-white/55 tabular-nums">
            <button
              type="button"
              onClick={togglePlayPause}
              className="inline-flex items-center gap-1 text-white/80 hover:text-white"
            >
              {isPlaying ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3 fill-current" />
              )}
              <span>
                0:{String(Math.floor(currentTime)).padStart(2, '0')} / 0:
                {String(Math.round(totalDur)).padStart(2, '0')}
              </span>
            </button>
            <span>
              {isModal
                ? `上下滑动切换 · ${activeIndex + 1}/${filteredVideos.length}`
                : `${activeIndex + 1} / ${filteredVideos.length} · 点击分段可跳转`}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <header className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F6F8] tracking-tight">
            姿势短视频教程
          </h1>
          <p className="text-xs sm:text-sm text-[#8E98A8] mt-1">
            10 秒看懂动作要领 · 支持 0.5 倍慢放、分段跳转与同步语音解说
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFullscreenOpen(true)}
          className="min-h-[40px] px-4 rounded-xl bg-[#C8F53B] text-[#0B0D10] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#d6fc59] transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>全屏刷教程</span>
        </button>
      </header>

      {/* Clean Category Filter Strip */}
      <div
        role="tablist"
        aria-label="按部位筛选短视频教程"
        className="flex items-center gap-1 p-1 rounded-2xl bg-[#14181F] border border-white/8 overflow-x-auto"
      >
        {TUTORIAL_CATEGORIES.map((tab) => {
          const active = category === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(tab.key)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#C8F53B] text-[#0B0D10]'
                  : 'text-[#8E98A8] hover:text-[#F4F6F8]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main Layout: Featured Short-Video Player + Quick Visual Playlist Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Top: Active Short-Video Player */}
        <div className="lg:col-span-5">{renderVideoStage(false)}</div>

        {/* Right/Bottom: Visual Video Cover Grid (Tap to Play Immediately) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between text-xs text-[#8E98A8]">
            <span>全部动作短视频（点击即播）</span>
            <span className="tabular-nums">共 {filteredVideos.length} 条</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredVideos.map((item) => {
              const isCurrent = item.id === activeVideo.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.id);
                    if (window.innerWidth < 1024) {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={`group relative rounded-2xl overflow-hidden bg-[#14181F] border text-left transition-all ${
                    isCurrent
                      ? 'border-[#C8F53B] ring-1 ring-[#C8F53B]/40'
                      : 'border-white/8 hover:border-white/25'
                  }`}
                >
                  <div className="relative aspect-[3/4] bg-[#0B0D10] overflow-hidden">
                    <img
                      src={item.posterSrc}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />

                    {/* Top duration & playing state */}
                    <div className="absolute top-2 left-2 right-2 flex items-center justify-between text-[10px] font-semibold">
                      <span className="px-2 py-0.5 rounded-md bg-black/65 text-white/90 tabular-nums">
                        {item.durationLabel}
                      </span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded-md bg-[#C8F53B] text-[#0B0D10] font-bold">
                          播放中
                        </span>
                      )}
                    </div>

                    {/* Center subtle play badge on hover/inactive */}
                    {!isCurrent && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white group-hover:bg-[#C8F53B] group-hover:text-[#0B0D10] transition-colors">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                      </div>
                    )}

                    {/* Bottom concise 1-line title */}
                    <div className="absolute inset-x-0 bottom-0 p-2.5">
                      <p className="text-xs font-bold text-white leading-snug truncate">
                        {item.shortTitle}
                      </p>
                      <p className="text-[10px] text-white/70 truncate mt-0.5">
                        {item.categoryLabel}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Full-Screen Vertical Swipe Short-Video Reels Overlay */}
      {fullscreenOpen && (
        <div
          className="fixed inset-0 z-50 bg-black flex items-center justify-center pt-safe-header pb-safe sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="全屏短视频教程"
        >
          {renderVideoStage(true)}
        </div>
      )}
    </div>
  );
}
