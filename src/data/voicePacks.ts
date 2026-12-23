import scriptData from './voice_scripts.json';

export type CoreVoiceCueId =
  | 'session_intro'
  | 'countdown_321_go'
  | 'pushup_start'
  | 'pushup_half'
  | 'pushup_next_set'
  | 'crunch_transition'
  | 'crunch_start'
  | 'crunch_half'
  | 'crunch_next_set'
  | 'plank_transition'
  | 'plank_start'
  | 'plank_breath'
  | 'plank_posture'
  | 'plank_half'
  | 'plank_last_15'
  | 'plank_last_10'
  | 'plank_final_5'
  | 'rest_great'
  | 'rest_almost'
  | 'last_3_reps'
  | 'last_1_rep'
  | 'session_complete'
  | 'pace_down';

/** Fixed short lines used by the live video coach (camera rep counting / form tips). */
export type CoachVoiceCueId =
  | 'coach_pushup_start'
  | 'coach_crunch_start'
  | 'coach_plank_start'
  | 'coach_pushup_done'
  | 'coach_crunch_done'
  | 'coach_plank_done'
  | 'coach_session_end'
  | 'coach_camera_ready'
  | 'coach_no_person'
  | 'coach_pushup_deep'
  | 'coach_pushup_deep_more'
  | 'coach_pushup_lock'
  | 'coach_pushup_sym'
  | 'coach_pushup_tempo'
  | 'coach_praise_pushup'
  | 'coach_situp_arm'
  | 'coach_situp_amp'
  | 'coach_situp_fast'
  | 'coach_praise_situp'
  | 'coach_plank_slide'
  | 'coach_plank_sway'
  | 'coach_plank_steady'
  | 'coach_plank_5s'
  | 'coach_plank_10s'
  | 'coach_plank_15s'
  | 'coach_plank_20s'
  | 'coach_plank_30s'
  | 'coach_plank_45s'
  | 'coach_plank_60s';

export type RepVoiceCueId =
  | 'rep_1'
  | 'rep_2'
  | 'rep_3'
  | 'rep_4'
  | 'rep_5'
  | 'rep_6'
  | 'rep_7'
  | 'rep_8'
  | 'rep_9'
  | 'rep_10'
  | 'rep_11'
  | 'rep_12'
  | 'rep_13'
  | 'rep_14'
  | 'rep_15'
  | 'rep_16'
  | 'rep_17'
  | 'rep_18'
  | 'rep_19'
  | 'rep_20'
  | 'rep_21'
  | 'rep_22'
  | 'rep_23'
  | 'rep_24'
  | 'rep_25';

export type VoiceCueId = CoreVoiceCueId | CoachVoiceCueId | RepVoiceCueId;

export interface VoiceCueScript {
  id: VoiceCueId;
  filename: string;
  scene: string;
  emotion: string;
  text: string;
  group?: 'core' | 'coach' | 'rep';
}

export interface VoicePackMeta {
  id: string;
  name: string;
  shortName: string;
  persona: string;
  source: 'builtin' | 'custom' | 'system';
  baseUrl?: string;
  /** Audio container used by this built-in pack (default mp3). */
  ext?: 'mp3' | 'wav';
  /** True when the pack ships every cue (including coach_* video-coach lines). */
  full?: boolean;
  clipCount: number;
  createdAt?: number;
}

/**
 * Single source of truth for every spoken line in the app lives in
 * `voice_scripts.json` (shared with scripts/build_voice_pack.py so local SAPI
 * packs and future GPU-generated human voice packs use identical ids/texts).
 */
export const ALL_VOICE_SCRIPTS: VoiceCueScript[] = scriptData.clips as VoiceCueScript[];

export const CORE_VOICE_SCRIPTS: VoiceCueScript[] = ALL_VOICE_SCRIPTS.filter(
  (s) => s.group === 'core'
);

export const COACH_VOICE_SCRIPTS: VoiceCueScript[] = ALL_VOICE_SCRIPTS.filter(
  (s) => s.group === 'coach'
);

export const REP_VOICE_SCRIPTS: VoiceCueScript[] = ALL_VOICE_SCRIPTS.filter(
  (s) => s.group === 'rep'
);

export const VOICE_SCRIPT_MAP: Record<VoiceCueId, VoiceCueScript> =
  Object.fromEntries(ALL_VOICE_SCRIPTS.map((s) => [s.id, s])) as Record<
    VoiceCueId,
    VoiceCueScript
  >;

/**
 * Default pack = the complete local-SAPI synthesis pack, so the whole flow
 * (intro, rep counts, live-coach tips, milestones, finish) can be experienced
 * with one consistent voice.  Swap in a GPU-generated human pack later by
 * replacing files under public/voices/local-sapi or importing a custom pack.
 */
export const DEFAULT_VOICE_PACK_ID = 'local-sapi';

export const BUILTIN_VOICE_PACKS: VoicePackMeta[] = [
  {
    id: 'local-sapi',
    name: '本地合成 · 系统女声（体验版）',
    shortName: '本地合成',
    persona: 'Windows 本地 SAPI 合成，覆盖全部 77 条台词（开场/报数/视频陪练纠姿打气/里程碑/通关），用于先体验内容与节奏；确定台词后可用显卡生成真人语音按同名文件替换',
    source: 'builtin',
    baseUrl: '/voices/local-sapi',
    ext: 'wav',
    full: true,
    clipCount: ALL_VOICE_SCRIPTS.length,
  },
  {
    id: 'zhixia-gentle',
    name: '知夏 · 温柔私教女声',
    shortName: '知夏女声',
    persona: '近麦真实呼吸感、温柔贴心又带冲刺感染力的居家女陪练（48 条离线语音；视频陪练的实时纠姿/里程碑自动使用本地合成语音包补齐）',
    source: 'builtin',
    baseUrl: '/voices/zhixia-gentle',
    ext: 'mp3',
    full: false,
    clipCount: CORE_VOICE_SCRIPTS.length + REP_VOICE_SCRIPTS.length,
  },
  {
    id: 'female-energetic',
    name: '小核 · 元气真人女声',
    shortName: '小核女声',
    persona: '清亮活泼、带笑意与节奏感的居家女陪练备选包（48 条离线语音资源；视频陪练的实时纠姿/里程碑自动使用本地合成语音包补齐）',
    source: 'builtin',
    baseUrl: '/voices/female-energetic',
    ext: 'mp3',
    full: false,
    clipCount: CORE_VOICE_SCRIPTS.length + REP_VOICE_SCRIPTS.length,
  },
  {
    id: 'system-tts',
    name: '手机系统语音（备用）',
    shortName: '系统语音',
    persona: '调用手机自带中文朗读引擎，不占语音包空间',
    source: 'system',
    clipCount: 0,
  },
];

export const SAMPLE_PREVIEW_CUES: Array<{
  id: CoreVoiceCueId;
  label: string;
}> = [
  { id: 'session_intro', label: '试听开场' },
  { id: 'crunch_half', label: '试听鼓励' },
  { id: 'plank_last_10', label: '试听冲刺' },
  { id: 'session_complete', label: '试听通关' },
];

/** Preview lines for the live video coach voice (shown in VoicePackSheet). */
export const COACH_PREVIEW_CUES: Array<{
  id: CoachVoiceCueId;
  label: string;
}> = [
  { id: 'coach_pushup_start', label: '俯卧撑开始' },
  { id: 'coach_pushup_deep', label: '纠姿·下放不够' },
  { id: 'coach_plank_10s', label: '平板 10 秒' },
  { id: 'coach_plank_slide', label: '纠姿·身体前滑' },
  { id: 'coach_praise_pushup', label: '表扬' },
  { id: 'coach_session_end', label: '结束' },
];
