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

export type VoiceCueId = CoreVoiceCueId | RepVoiceCueId;

export interface VoiceCueScript {
  id: VoiceCueId;
  filename: string;
  scene: string;
  emotion: string;
  text: string;
}

export interface VoicePackMeta {
  id: string;
  name: string;
  shortName: string;
  persona: string;
  source: 'builtin' | 'custom' | 'system';
  baseUrl?: string;
  clipCount: number;
  createdAt?: number;
}

const ZH_NUMBERS = [
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
  '十一',
  '十二',
  '十三',
  '十四',
  '十五',
  '十六',
  '十七',
  '十八',
  '十九',
  '二十',
  '二十一',
  '二十二',
  '二十三',
  '二十四',
  '二十五',
];

export const CORE_VOICE_SCRIPTS: VoiceCueScript[] = [
  {
    id: 'session_intro',
    filename: 'session_intro.mp3',
    scene: '开场打气',
    emotion: '元气热情、亲切自然',
    text: '哈喽！居家三件套马上开始啦，手机放垫子旁边就行，完全不用看屏，听我口令！第一项，标准俯卧撑！',
  },
  {
    id: 'countdown_321_go',
    filename: 'countdown_321_go.mp3',
    scene: '3-2-1 倒数起跑',
    emotion: '干脆有力、带节奏感',
    text: '三，二，一，开始！',
  },
  {
    id: 'pushup_start',
    filename: 'pushup_start.mp3',
    scene: '俯卧撑动作引导',
    emotion: '清晰明快、专业鼓励',
    text: '来，身体像平板一样绷直，手肘向后斜收四十五度，跟着我节奏走！',
  },
  {
    id: 'pushup_half',
    filename: 'pushup_half.mp3',
    scene: '俯卧撑过半打气',
    emotion: '热情鼓舞、带笑意',
    text: '太稳啦，已经过半！核心继续绷紧，千万别塌腰哦！',
  },
  {
    id: 'pushup_next_set',
    filename: 'pushup_next_set.mp3',
    scene: '俯卧撑下一组开始',
    emotion: '元气提神',
    text: '休息好啦！准备下一组俯卧撑，稳住核心，来吧！',
  },
  {
    id: 'crunch_transition',
    filename: 'crunch_transition.mp3',
    scene: '转场至靠墙仰卧摸腿',
    emotion: '开心夸赞、自然转场',
    text: '俯卧撑全部拿下，太帅了！快翻身仰卧躺好，双腿轻靠墙面，马上进入靠墙仰卧摸腿！',
  },
  {
    id: 'crunch_start',
    filename: 'crunch_start.mp3',
    scene: '靠墙摸腿动作引导',
    emotion: '细心叮嘱、清晰有力',
    text: '下背压实瑜伽垫，千万别拽脖子哦！吐气卷起摸小腿，开始！',
  },
  {
    id: 'crunch_half',
    filename: 'crunch_half.mp3',
    scene: '靠墙摸腿过半互动',
    emotion: '活泼共情、加油打气',
    text: '对，就是这个感觉！肚子开始酸酸的了吧？已经过半，坚持住！',
  },
  {
    id: 'crunch_next_set',
    filename: 'crunch_next_set.mp3',
    scene: '靠墙摸腿下一组开始',
    emotion: '明快提振',
    text: '准备下一组靠墙摸腿！下背贴紧垫子，吐气发力，走起！',
  },
  {
    id: 'plank_transition',
    filename: 'plank_transition.mp3',
    scene: '压轴转场至平板支撑',
    emotion: '高能燃情、仪式感',
    text: '卷腹也全部搞定啦！最后一项压轴，标准平板支撑！翻个身，手肘撑在肩膀正下方，准备冲刺！',
  },
  {
    id: 'plank_start',
    filename: 'plank_start.mp3',
    scene: '平板支撑开始',
    emotion: '沉稳安心、可靠陪伴',
    text: '平板开始！沉肩推地，收紧小腹夹紧臀部。完全不用看时间，跟着我深呼吸，我帮你数！',
  },
  {
    id: 'plank_breath',
    filename: 'plank_breath.mp3',
    scene: '平板呼吸引导',
    emotion: '温柔舒缓、平稳减压',
    text: '慢慢鼻吸气，轻轻口呼气，别憋气哦，你现在特别稳。',
  },
  {
    id: 'plank_posture',
    filename: 'plank_posture.mp3',
    scene: '平板体态巡检',
    emotion: '细心关照、温暖肯定',
    text: '检查一下腰部，收紧肚子夹紧臀部，不要塌腰也不要撅屁股，做得超棒！',
  },
  {
    id: 'plank_half',
    filename: 'plank_half.mp3',
    scene: '平板撑过一半',
    emotion: '振奋鼓励',
    text: '已经撑过一半啦！状态超级稳，核心继续绷紧，你可以的！',
  },
  {
    id: 'plank_last_15',
    filename: 'plank_last_15.mp3',
    scene: '平板最后 15 秒',
    emotion: '热血冲刺',
    text: '只剩最后十五秒啦！咬牙顶住，胜利就在眼前！',
  },
  {
    id: 'plank_last_10',
    filename: 'plank_last_10.mp3',
    scene: '平板最后 10 秒',
    emotion: '高能呐喊、全力打气',
    text: '最后十秒！核心锁死，绝不放弃，加油加油！',
  },
  {
    id: 'plank_final_5',
    filename: 'plank_final_5.mp3',
    scene: '平板最后 5 秒倒数',
    emotion: '清脆激昂、一秒一拍',
    text: '五！四！三！二！一！停！',
  },
  {
    id: 'rest_great',
    filename: 'rest_great.mp3',
    scene: '单组完成休息夸赞',
    emotion: '轻松愉悦、解压表扬',
    text: '呼，这组太棒啦！放下休息喘口气，抖抖手臂放松一下。',
  },
  {
    id: 'rest_almost',
    filename: 'rest_almost.mp3',
    scene: '休息还剩 5 秒提醒',
    emotion: '温和提示、准备起势',
    text: '休息还剩五秒，慢慢就位准备下一组哦！',
  },
  {
    id: 'last_3_reps',
    filename: 'last_3_reps.mp3',
    scene: '最后 3 次冲刺',
    emotion: '激昂加油',
    text: '还剩最后三个！稳住节奏，加油冲！',
  },
  {
    id: 'last_1_rep',
    filename: 'last_1_rep.mp3',
    scene: '最后 1 次收官',
    emotion: '爽快欢呼',
    text: '最后一个，标准完成，漂亮！',
  },
  {
    id: 'session_complete',
    filename: 'session_complete.mp3',
    scene: '三件套全部通关',
    emotion: '超级开心、暖心收尾',
    text: '哇塞！今晚居家三件套全部通关啦！三项记录我都帮你自动存进日历了，快喝口水拉伸一下，明天见呀！',
  },
  {
    id: 'pace_down',
    filename: 'pace_down.mp3',
    scene: '离心下放口令',
    emotion: '轻快短促',
    text: '慢下',
  },
];

export const REP_VOICE_SCRIPTS: VoiceCueScript[] = ZH_NUMBERS.map((zh, idx) => {
  const num = idx + 1;
  const id = `rep_${num}` as RepVoiceCueId;
  return {
    id,
    filename: `${id}.mp3`,
    scene: `第 ${num} 次报数`,
    emotion: num % 5 === 0 ? '清脆上扬、带肯定感' : '利落有节奏',
    text: `${zh}！`,
  };
});

export const ALL_VOICE_SCRIPTS: VoiceCueScript[] = [
  ...CORE_VOICE_SCRIPTS,
  ...REP_VOICE_SCRIPTS,
];

export const VOICE_SCRIPT_MAP: Record<VoiceCueId, VoiceCueScript> =
  Object.fromEntries(ALL_VOICE_SCRIPTS.map((s) => [s.id, s])) as Record<
    VoiceCueId,
    VoiceCueScript
  >;

export const DEFAULT_VOICE_PACK_ID = 'zhixia-gentle';

export const BUILTIN_VOICE_PACKS: VoicePackMeta[] = [
  {
    id: 'zhixia-gentle',
    name: '知夏 · 温柔私教女声',
    shortName: '知夏女声',
    persona: '近麦真实呼吸感、温柔贴心又带冲刺感染力的居家女陪练（48 条完整离线语音）',
    source: 'builtin',
    baseUrl: '/voices/zhixia-gentle',
    clipCount: ALL_VOICE_SCRIPTS.length,
  },
  {
    id: 'female-energetic',
    name: '小核 · 元气真人女声',
    shortName: '小核女声',
    persona: '清亮活泼、带笑意与节奏感的居家女陪练备选包（48 条离线语音资源）',
    source: 'builtin',
    baseUrl: '/voices/female-energetic',
    clipCount: ALL_VOICE_SCRIPTS.length,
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
