import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FolderPlus,
  Mic,
  Play,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  ALL_VOICE_SCRIPTS,
  BUILTIN_VOICE_PACKS,
  COACH_PREVIEW_CUES,
  DEFAULT_VOICE_PACK_ID,
  SAMPLE_PREVIEW_CUES,
  VOICE_SCRIPT_MAP,
  type VoiceCueId,
  type VoicePackMeta,
} from '../data/voicePacks';
import {
  createCustomVoicePackFromFiles,
  customPackToMeta,
  deleteCustomVoicePack,
  downloadVoicePackScriptTemplate,
  type CustomVoicePackRecord,
} from '../utils/voicePackStore';
import { voicePackPlayer } from '../utils/voicePackPlayer';

interface VoicePackSheetProps {
  open: boolean;
  activePackId: string;
  voiceEnabled: boolean;
  onSelectPack: (packId: string) => void;
  onToggleVoiceEnabled: (enabled: boolean) => void;
  onPacksChanged?: (customPacks: CustomVoicePackRecord[]) => void;
  onClose: () => void;
}

export function VoicePackSheet({
  open,
  activePackId,
  voiceEnabled,
  onSelectPack,
  onToggleVoiceEnabled,
  onPacksChanged,
  onClose,
}: VoicePackSheetProps) {
  const [customPacks, setCustomPacks] = useState<CustomVoicePackRecord[]>([]);
  const [speakingCue, setSpeakingCue] = useState<VoiceCueId | null>(null);
  const [previewPackId, setPreviewPackId] = useState<string>(
    activePackId || DEFAULT_VOICE_PACK_ID
  );

  // Import custom voice pack state
  const [newPackName, setNewPackName] = useState('');
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<{
    type: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      voicePackPlayer.stop();
      setSpeakingCue(null);
      return;
    }
    setPreviewPackId(activePackId || DEFAULT_VOICE_PACK_ID);
    void voicePackPlayer.ensureCustomPacksLoaded().then((list) => {
      setCustomPacks(list);
      onPacksChanged?.(list);
    });
    voicePackPlayer.subscribeSpeaking((cueId) => {
      setSpeakingCue(cueId);
    });
    return () => {
      voicePackPlayer.subscribeSpeaking(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const allPacks: VoicePackMeta[] = [
    ...BUILTIN_VOICE_PACKS.filter((p) => p.source === 'builtin'),
    ...customPacks.map(customPackToMeta),
    ...BUILTIN_VOICE_PACKS.filter((p) => p.source === 'system'),
  ];

  const handlePlayPreview = (packId: string, cueId: VoiceCueId) => {
    if (speakingCue === cueId && previewPackId === packId) {
      voicePackPlayer.stop();
      return;
    }
    setPreviewPackId(packId);
    void voicePackPlayer.playCue(cueId, {
      enabled: true,
      packId,
      interrupt: true,
    });
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setImporting(true);
    setImportNotice(null);
    try {
      const files = Array.from(fileList);
      const { pack, matchedCount, skippedNames } =
        await createCustomVoicePackFromFiles({
          name: newPackName.trim() || `自定义陪练 ${customPacks.length + 1}`,
          files,
        });

      if (matchedCount === 0) {
        setImportNotice({
          type: 'warn',
          text: `未识别到匹配台词的文件名（共选 ${files.length} 个）。请先下载台词模板，按 session_intro.mp3、rep_1.mp3 等标准文件名命名后再导入。`,
        });
      } else {
        const refreshed = await voicePackPlayer.ensureCustomPacksLoaded();
        setCustomPacks(refreshed);
        onPacksChanged?.(refreshed);
        onSelectPack(pack.id);
        setPreviewPackId(pack.id);
        setNewPackName('');
        const skippedTip =
          skippedNames.length > 0
            ? `（另有 ${skippedNames.length} 个未匹配文件已跳过）`
            : '';
        setImportNotice({
          type: 'ok',
          text: `已导入「${pack.name}」，成功匹配 ${matchedCount}/${ALL_VOICE_SCRIPTS.length} 条语音并切换生效${skippedTip}。未录制条目会自动用默认女声补齐。`,
        });
      }
    } catch {
      setImportNotice({
        type: 'warn',
        text: '导入语音资源时出现异常，请重试或减少单次选择文件数。',
      });
    } finally {
      setImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDeleteCustomPack = async (packId: string) => {
    voicePackPlayer.stop();
    await deleteCustomVoicePack(packId);
    const refreshed = await voicePackPlayer.ensureCustomPacksLoaded();
    setCustomPacks(refreshed);
    onPacksChanged?.(refreshed);
    if (activePackId === packId) {
      onSelectPack(DEFAULT_VOICE_PACK_ID);
      setPreviewPackId(DEFAULT_VOICE_PACK_ID);
    }
  };

  const currentScriptText = speakingCue
    ? VOICE_SCRIPT_MAP[speakingCue]?.text
    : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="陪练语音资源包管理"
      onClick={() => {
        voicePackPlayer.stop();
        onClose();
      }}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#14181F] border-t sm:border border-white/12 p-5 pb-safe space-y-5 max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#F4F6F8] flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#C8F53B]" />
              <span>居家陪练语音资源包</span>
            </h3>
            <p className="text-xs text-[#8E98A8] mt-1 leading-relaxed">
              内置情绪化真人女声离线资源包，手机放瑜伽垫旁全程免看屏跟练；未来可随时导入新声音。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              voicePackPlayer.stop();
              onClose();
            }}
            className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#9AA5B4] shrink-0"
            aria-label="关闭语音资源管理"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Master Switch */}
        <div className="rounded-2xl bg-[#0D1015] border border-white/8 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#F4F6F8]">
              免看屏语音陪练开关
            </p>
            <p className="text-[11px] text-[#8E98A8] mt-0.5">
              开启后自动播报开场、报数、过半打气、转场提醒与平板倒数
            </p>
          </div>
          <button
            type="button"
            onClick={() => onToggleVoiceEnabled(!voiceEnabled)}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold shrink-0 transition-colors ${
              voiceEnabled
                ? 'bg-[#C8F53B] text-[#0B0D10]'
                : 'bg-white/[0.08] text-[#8E98A8]'
            }`}
          >
            {voiceEnabled ? '已开启' : '已关闭'}
          </button>
        </div>

        {/* Live Playing Subtitle Banner */}
        {currentScriptText && (
          <div className="rounded-2xl bg-[#C8F53B]/10 border border-[#C8F53B]/35 px-4 py-3 flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] font-semibold text-[#C8F53B] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 animate-pulse" />
                <span>正在试听陪练原声</span>
              </p>
              <p className="text-xs text-[#EEF3F8] leading-relaxed">
                “{currentScriptText}”
              </p>
            </div>
            <button
              type="button"
              onClick={() => voicePackPlayer.stop()}
              className="w-8 h-8 rounded-lg bg-[#C8F53B]/20 text-[#C8F53B] flex items-center justify-center shrink-0"
              aria-label="停止试听"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>
        )}

        {/* Voice Pack List */}
        <div className="space-y-3">
          <p className="text-xs font-semibold text-[#9AA5B4]">
            选择当前陪练声音
          </p>

          {allPacks.map((pack) => {
            const isSelected =
              (activePackId || DEFAULT_VOICE_PACK_ID) === pack.id;
            return (
              <div
                key={pack.id}
                className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                  isSelected
                    ? 'bg-[#171E14] border-[#C8F53B]/55'
                    : 'bg-[#0D1015] border-white/8'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPack(pack.id);
                      setPreviewPackId(pack.id);
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-sm font-bold ${
                          isSelected ? 'text-[#C8F53B]' : 'text-[#F4F6F8]'
                        }`}
                      >
                        {pack.name}
                      </span>
                      {pack.source === 'builtin' && (
                        <span
                          className={`text-[11px] font-medium ${
                            pack.id === DEFAULT_VOICE_PACK_ID
                              ? 'text-[#C8F53B]/90'
                              : 'text-[#8E98A8]'
                          }`}
                        >
                          {pack.id === DEFAULT_VOICE_PACK_ID
                            ? '· 默认推荐'
                            : '· 内置备选'}
                        </span>
                      )}
                      {pack.source === 'custom' && (
                        <span className="text-[11px] font-medium text-sky-300">
                          · 已导入 {pack.clipCount}/{ALL_VOICE_SCRIPTS.length} 条
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#8E98A8] mt-1 leading-relaxed">
                      {pack.persona}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {pack.source === 'custom' && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomPack(pack.id)}
                        className="w-9 h-9 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 flex items-center justify-center"
                        aria-label={`删除语音包 ${pack.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPack(pack.id);
                        setPreviewPackId(pack.id);
                      }}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1 ${
                        isSelected
                          ? 'bg-[#C8F53B] text-[#0B0D10]'
                          : 'bg-white/[0.07] text-[#D3DCE6] hover:bg-white/[0.12]'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      <span>{isSelected ? '使用中' : '启用'}</span>
                    </button>
                  </div>
                </div>

                {/* 4 Instant Emotional Preview Clips */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                  {SAMPLE_PREVIEW_CUES.map((sample) => {
                    const isPlayingThis =
                      speakingCue === sample.id && previewPackId === pack.id;
                    return (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => handlePlayPreview(pack.id, sample.id)}
                        className={`min-h-[36px] px-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                          isPlayingThis
                            ? 'bg-[#C8F53B]/20 border-[#C8F53B] text-[#C8F53B]'
                            : 'bg-white/[0.04] border-white/8 text-[#CBD5E1] hover:bg-white/[0.08]'
                        }`}
                      >
                        {isPlayingThis ? (
                          <Square className="w-3 h-3 fill-current shrink-0" />
                        ) : (
                          <Play className="w-3 h-3 fill-current shrink-0" />
                        )}
                        <span className="truncate">{sample.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Live video-coach preview clips (always resolve to the full pack) */}
                <div className="pt-0.5 space-y-1.5">
                  <p className="text-[11px] text-[#7C8797]">
                    视频陪练实时提示试听（纠姿 / 打气 / 里程碑）
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {COACH_PREVIEW_CUES.map((sample) => {
                      const isPlayingThis =
                        speakingCue === sample.id && previewPackId === pack.id;
                      return (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => handlePlayPreview(pack.id, sample.id)}
                          className={`min-h-[32px] px-2 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 border transition-colors ${
                            isPlayingThis
                              ? 'bg-[#C8F53B]/20 border-[#C8F53B] text-[#C8F53B]'
                              : 'bg-white/[0.03] border-white/8 text-[#AEB9C6] hover:bg-white/[0.07]'
                          }`}
                        >
                          {isPlayingThis ? (
                            <Square className="w-2.5 h-2.5 fill-current shrink-0" />
                          ) : (
                            <Play className="w-2.5 h-2.5 fill-current shrink-0" />
                          )}
                          <span className="truncate">{sample.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Future Voice Pack Extension Toolkit */}
        <div className="rounded-2xl bg-[#0D1015] border border-white/10 p-4 space-y-3">
          <div>
            <h4 className="text-xs font-bold text-[#F4F6F8]">
              未来扩展其他声音（标准语音包接口）
            </h4>
            <p className="text-[11px] text-[#8E98A8] mt-1 leading-relaxed">
              所有语音已做成 {ALL_VOICE_SCRIPTS.length} 条标准化音频资源（开场、报数 1-25、过半打气、转场、平板倒数，以及视频陪练的 29 条纠姿/打气/里程碑固定提示）。日后你用任何工具（如显卡跑 CosyVoice / GPT-SoVITS / IndexTTS）生成「男声教练」「温柔御姐」「方言陪练」后，按同名文件多选导入即可切换；缺失条目自动用内置语音补齐。
            </p>
          </div>

          <div className="space-y-2">
            <input
              type="text"
              value={newPackName}
              onChange={(e) => setNewPackName(e.target.value)}
              placeholder="给新声音起个名字（如：热血男教练 / 温柔姐姐）"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#14181F] border border-white/10 text-xs text-[#F4F6F8] placeholder:text-[#667182] focus:outline-none focus:border-[#C8F53B]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={downloadVoicePackScriptTemplate}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-[#D3DCE6] flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>下载 {ALL_VOICE_SCRIPTS.length} 条台词模板 (.json)</span>
              </button>

              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#C8F53B]/15 hover:bg-[#C8F53B]/25 border border-[#C8F53B]/45 text-xs font-bold text-[#C8F53B] flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <FolderPlus className="w-4 h-4 shrink-0" />
                <span>{importing ? '正在导入匹配...' : '导入新声音音频包'}</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/*,.mp3,.wav,.m4a,.ogg"
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
          </div>

          {importNotice && (
            <p
              className={`text-xs leading-relaxed rounded-xl px-3 py-2.5 border ${
                importNotice.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}
            >
              {importNotice.text}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            voicePackPlayer.stop();
            onClose();
          }}
          className="w-full min-h-[48px] rounded-2xl bg-[#C8F53B] text-[#0B0D10] text-sm font-bold"
        >
          完成并返回
        </button>
      </div>
    </div>
  );
}
