import type { ChallengeDaySpec, PostureMistake, TrainingPlan } from '../types';
import correctFormImg from '../assets/images/plank_correct_form_1797217050554.jpg';
import mistakeSaggingImg from '../assets/images/plank_mistake_sagging_1797217050985.jpg';
import mistakePikedImg from '../assets/images/plank_mistake_piked_1797217054825.jpg';
import sideVariationImg from '../assets/images/plank_side_variation_1797217054015.jpg';

export const PLANK_IMAGES = {
  correctForm: correctFormImg,
  mistakeSagging: mistakeSaggingImg,
  mistakePiked: mistakePikedImg,
  sideVariation: sideVariationImg,
} as const;

export const COUNTDOWN_PRESETS = [30, 45, 60, 90, 120] as const;

export const LIVE_POSTURE_CUES: string[] = [
  '收紧腹部核心，肚脐轻向脊柱方向贴近',
  '臀部夹紧，保持耳、肩、髋、踝呈一条直线',
  '沉肩远离耳朵，肘关节稳稳落在肩部正下方',
  '视线自然看向双手之间，保持颈椎平直放松',
  '不要憋气，保持均匀深长的鼻吸口呼节奏',
  '脚跟微微向后蹬出，大腿前侧保持紧绷发力',
];

export const ALIGNMENT_CHECKLIST = [
  {
    id: 'neck',
    part: '头部与颈椎',
    cue: '眼神看向前臂之间前方约 15 厘米处，下巴微收，切忌抬头看墙或低头看脚。',
  },
  {
    id: 'shoulders',
    part: '肩部与肘关节',
    cue: '双肘垂直于双肩正下方，大臂与地面呈 90°；前臂用力推地，肩胛骨微微展开不塌陷。',
  },
  {
    id: 'core',
    part: '核心与骨盆',
    cue: '主动收紧腹横肌，骨盆微后倾（想象尾骨轻轻卷向脚跟），消除腰椎过度反弓。',
  },
  {
    id: 'glutes',
    part: '臀部与双腿',
    cue: '夹紧臀肌、绷直膝盖并启动股四头肌，让下肢与躯干共同分担重量。',
  },
  {
    id: 'breathing',
    part: '稳定呼吸节律',
    cue: '全程严禁憋气！跟随 4 秒慢吸气、4 秒稳呼气的节拍，呼气时顺势加深腹部收紧。',
  },
] as const;

export const POSTURE_MISTAKES: PostureMistake[] = [
  {
    id: 'sagging-hips',
    title: '塌腰凹背',
    shortTag: '最常见伤腰错误',
    image: PLANK_IMAGES.mistakeSagging,
    symptom: '腹部泄力导致骨盆向下沉坠，下背部明显向内凹陷。',
    risk: '重量完全压在腰椎间盘与竖脊肌上，练完容易腰酸甚至引发下背劳损。',
    fix: '立刻收紧下腹并夹紧臀部，微微将尾骨向内卷（骨盆后倾），直到腰背恢复平直。',
    voiceCue: '检查腰部，收紧腹部夹紧臀部，不要塌腰',
  },
  {
    id: 'piked-hips',
    title: '撅起臀部',
    shortTag: '核心偷懒代偿',
    image: PLANK_IMAGES.mistakePiked,
    symptom: '臀部高高拱起，身体呈倒 V 字帐篷状，重心后移到双脚。',
    risk: '大幅削弱腹直肌与腹横肌的受力，同时把额外压力转移到双肩前束。',
    fix: '将臀部平稳下压至与双肩同高，感受腹部立刻产生紧绷发力感。',
    voiceCue: '压低臀部，让肩膀、髋部和脚踝连成一条直线',
  },
  {
    id: 'head-up',
    title: '抬头看前方',
    shortTag: '颈椎过度反折',
    svgType: 'head-up',
    symptom: '习惯盯着前方屏幕或墙面，导致后颈部肌肉紧绷、颈椎反弓。',
    risk: '持续挤压颈椎后侧，训练结束后常出现肩颈僵硬、头晕酸胀。',
    fix: '把手机平放在瑜伽垫手肘前方，视线自然垂落至垫面，后脑勺与脊柱保持平齐。',
    voiceCue: '放松后颈，视线自然看向垫面双手之间',
  },
  {
    id: 'shrugged-shoulders',
    title: '耸肩塌胸',
    shortTag: '肩胛失稳压颈',
    svgType: 'shrug',
    symptom: '肩膀靠近耳朵，胸廓下沉，左右肩胛骨向中间挤拢（翼状肩）。',
    risk: '上斜方肌过度紧张代偿，手肘与肩峰容易感到刺痛疲劳。',
    fix: '双肘主动用力向下推垫子，将胸口微微顶离地面，同时沉肩远离耳朵。',
    voiceCue: '双肘用力推地，沉肩远离耳朵，稳住上背',
  },
];

export const TRAINING_PLANS: TrainingPlan[] = [
  {
    id: 'beginner-foundation',
    tier: 'beginner',
    title: '零基础核心唤醒',
    summary: '短时多组、充足间歇，帮助你建立标准骨盆后倾与均匀呼吸记忆。',
    estimatedMinutes: 3,
    totalWorkSec: 75,
    tags: ['3 组训练', '每组 20–30 秒'],
    stages: [
      {
        id: 'bf-1',
        name: '第 1 组 · 标准肘撑',
        durationSec: 20,
        restAfterSec: 20,
        focusCue: '双肘对齐肩部正下方，先找到腹部收紧的感觉',
      },
      {
        id: 'bf-2',
        name: '第 2 组 · 标准肘撑',
        durationSec: 25,
        restAfterSec: 25,
        focusCue: '夹紧臀部，不要憋气，保持 4 秒吸呼节奏',
      },
      {
        id: 'bf-3',
        name: '第 3 组 · 巩固肘撑',
        durationSec: 30,
        restAfterSec: 0,
        focusCue: '脚跟向后蹬实，平稳坚持到最后 1 秒',
      },
    ],
  },
  {
    id: 'beginner-posture',
    tier: 'beginner',
    title: '久坐护腰稳定练',
    summary: '专为办公久坐人群设计，通过温和间歇激活深层腹横肌，缓解腰部代偿。',
    estimatedMinutes: 4,
    totalWorkSec: 100,
    tags: ['4 组训练', '注重护腰'],
    stages: [
      {
        id: 'bp-1',
        name: '第 1 组 · 肘撑激活',
        durationSec: 25,
        restAfterSec: 20,
        focusCue: '骨盆微后倾，重点保护下背部不塌陷',
      },
      {
        id: 'bp-2',
        name: '第 2 组 · 肘撑稳定',
        durationSec: 25,
        restAfterSec: 20,
        focusCue: '前臂主动推地，打开肩胛、放松颈椎',
      },
      {
        id: 'bp-3',
        name: '第 3 组 · 肘撑控制',
        durationSec: 25,
        restAfterSec: 20,
        focusCue: '呼气时主动向内收紧腰腹围度',
      },
      {
        id: 'bp-4',
        name: '第 4 组 · 收官定型',
        durationSec: 25,
        restAfterSec: 0,
        focusCue: '保持全身紧绷如铁板，平稳收尾',
      },
    ],
  },
  {
    id: 'inter-360-core',
    tier: 'intermediate',
    title: '360° 核心与侧腹塑形',
    summary: '标准平板与左右侧平板交替衔接，全面刺激腹横肌与腹内外斜肌。',
    estimatedMinutes: 5,
    totalWorkSec: 170,
    tags: ['4 组组合', '含左右侧撑'],
    stages: [
      {
        id: 'ic-1',
        name: '第 1 组 · 标准平板支撑',
        durationSec: 50,
        restAfterSec: 20,
        focusCue: '稳定中立位，全程保持核心均匀张力',
      },
      {
        id: 'ic-2',
        name: '第 2 组 · 左侧平板支撑',
        durationSec: 35,
        restAfterSec: 15,
        focusCue: '左肘落于左肩正下方，主动将髋部向上顶高',
      },
      {
        id: 'ic-3',
        name: '第 3 组 · 右侧平板支撑',
        durationSec: 35,
        restAfterSec: 20,
        focusCue: '右肘稳固推地，保持双肩垂直叠放不前倾',
      },
      {
        id: 'ic-4',
        name: '第 4 组 · 标准平板收尾',
        durationSec: 50,
        restAfterSec: 0,
        focusCue: '最后一组稳住呼吸，切勿因疲劳而塌腰',
      },
    ],
  },
  {
    id: 'inter-minute-builder',
    tier: 'intermediate',
    title: '一分钟耐力进阶',
    summary: '连续三组高密度核心静力保持，帮你轻松突破 60 秒瓶颈。',
    estimatedMinutes: 4,
    totalWorkSec: 165,
    tags: ['3 组进阶', '单组达 60 秒'],
    stages: [
      {
        id: 'im-1',
        name: '第 1 组 · 节奏建立',
        durationSec: 45,
        restAfterSec: 20,
        focusCue: '前 30 秒用呼吸省力，保持肌肉适度紧张',
      },
      {
        id: 'im-2',
        name: '第 2 组 · 核心强化',
        durationSec: 60,
        restAfterSec: 25,
        focusCue: '过半后大腿与臀部共同发力分担压力',
      },
      {
        id: 'im-3',
        name: '第 3 组 · 耐力突破',
        durationSec: 60,
        restAfterSec: 0,
        focusCue: '专注呼吸节奏，稳步完成最后一分钟',
      },
    ],
  },
  {
    id: 'adv-iron-core',
    tier: 'advanced',
    title: '高阶钢铁核心耐久',
    summary: '长时静力与高强度侧撑串联，面向能稳定完成 90 秒以上标准平板的训练者。',
    estimatedMinutes: 7,
    totalWorkSec: 270,
    tags: ['4 组高强', '总计 4.5 分钟'],
    stages: [
      {
        id: 'ai-1',
        name: '第 1 组 · 长时标准平板',
        durationSec: 90,
        restAfterSec: 25,
        focusCue: '保持极高动作质量，肘推地、腹收紧、腿绷直',
      },
      {
        id: 'ai-2',
        name: '第 2 组 · 左侧平板进阶',
        durationSec: 45,
        restAfterSec: 15,
        focusCue: '双脚叠放，下侧腰腹持续上提远离垫面',
      },
      {
        id: 'ai-3',
        name: '第 3 组 · 右侧平板进阶',
        durationSec: 45,
        restAfterSec: 25,
        focusCue: '保持骨盆朝向正前方，颈部自然延展',
      },
      {
        id: 'ai-4',
        name: '第 4 组 · 极限耐力定型',
        durationSec: 90,
        restAfterSec: 0,
        focusCue: '疲劳期更要警惕塌腰，用深呼吸扛过最后 20 秒',
      },
    ],
  },
  {
    id: 'adv-tabata-burn',
    tier: 'advanced',
    title: '极速间歇核心燃脂',
    summary: '短间歇高频次 5 组冲击，在肌肉微颤状态下磨炼核心抗疲劳能力。',
    estimatedMinutes: 5,
    totalWorkSec: 225,
    tags: ['5 组间歇', '短休 15 秒'],
    stages: [
      {
        id: 'at-1',
        name: '第 1 组 · 快速进入状态',
        durationSec: 45,
        restAfterSec: 15,
        focusCue: '迅速锁定标准五点一线姿态',
      },
      {
        id: 'at-2',
        name: '第 2 组 · 核心加压',
        durationSec: 45,
        restAfterSec: 15,
        focusCue: '想象双肘向脚尖方向轻轻拉近，激活深层腹肌',
      },
      {
        id: 'at-3',
        name: '第 3 组 · 中段稳态',
        durationSec: 45,
        restAfterSec: 15,
        focusCue: '稳住心率与呼吸，切勿耸肩借力',
      },
      {
        id: 'at-4',
        name: '第 4 组 · 抗疲劳保持',
        durationSec: 45,
        restAfterSec: 15,
        focusCue: '抖动代表深层肌纤维正在工作，稳住别塌腰',
      },
      {
        id: 'at-5',
        name: '第 5 组 · 终极冲刺',
        durationSec: 45,
        restAfterSec: 0,
        focusCue: '全力收紧核心与臀腿，漂亮收官',
      },
    ],
  },
];

const CHALLENGE_DAY_BLUEPRINT: Array<{
  progress: number;
  rest?: boolean;
  tip: string;
}> = [
  { progress: 0.0, tip: '第 1 天以当前能力的约 70% 稳步起跑，重点把耳、肩、髋、踝摆成一条直线。' },
  { progress: 0.03, tip: '体会骨盆微微后倾的感觉，消除下背部悬空压力。' },
  { progress: 0.07, tip: '配合 4 秒吸气、4 秒呼气的节奏音效，切忌全程憋气。' },
  { progress: 0.1, tip: '双肘用力推离垫面，让肩胛骨保持平展稳定。' },
  { progress: 0.15, tip: '首周进阶发力，记得夹紧臀部和大腿前侧一起分担重量。' },
  { progress: 0.15, rest: true, tip: '主动恢复日：做几组猫牛式伸展或婴儿式放松核心与下背。' },
  { progress: 0.2, tip: '休息后体能超量回升，稳稳进入第二周节奏！' },
  { progress: 0.23, tip: '视线自然落于双手前方，防止抬头导致颈部酸胀。' },
  { progress: 0.28, tip: '阶段里程碑！前半程放缓呼吸保存体力，后半程锁定核心。' },
  { progress: 0.31, tip: '巩固当前平台期，后 20 秒警惕腰部下沉代偿。' },
  { progress: 0.35, tip: '用高质量标准动作替代盲目硬撑，感受深层腹横肌发力。' },
  { progress: 0.4, tip: '负荷进一步提升，试着把注意力集中在均匀的长呼气上。' },
  { progress: 0.4, rest: true, tip: '主动恢复日：给腹部筋膜与肩关节留出修复与巩固时间。' },
  { progress: 0.45, tip: '第 2 周收官冲刺，脚跟微微向后蹬实增加全身张力。' },
  { progress: 0.5, tip: '半程达成！已稳步跨入进阶耐力区间，保持心流专注。' },
  { progress: 0.54, tip: '肌肉轻微抖动属于深层肌纤维激活的正常现象，稳住臀部高度不撅起。' },
  { progress: 0.59, tip: '前半段保持最省力的沉肩状态，避免过早耗尽上肢力量。' },
  { progress: 0.63, tip: '每一次长呼气都主动向内收紧腰腹围度，躯干会更稳固。' },
  { progress: 0.63, rest: true, tip: '主动恢复日：轻度拉伸胸肌、髋屈肌与下背部。' },
  { progress: 0.69, tip: '把目标拆成若干个 20–30 秒小段，配合呼吸引导逐段稳步推进。' },
  { progress: 0.73, tip: '再次巩固高阶时长，你的核心稳定力已显著超越起点。' },
  { progress: 0.77, tip: '第 22 天：保持前臂抓地感，避免重心全压在肘尖。' },
  { progress: 0.81, tip: '最后 20 秒听从语音口令坚持到底，别让骨盆泄力。' },
  { progress: 0.85, tip: '深长呼吸是扛过乳酸堆积的最佳武器，稳住 4 拍节奏。' },
  { progress: 0.88, tip: '稳定输出高耐久表现，确保动作全程无明显塌腰变形。' },
  { progress: 0.88, rest: true, tip: '终极冲刺前最后一次休息日，充分放松肩颈与腰腹。' },
  { progress: 0.91, tip: '最后四天冲刺开启，专注当下每一个呼吸周期。' },
  { progress: 0.94, tip: '接近终点线，保持耳肩髋踝如尺般笔直。' },
  { progress: 0.97, tip: '倒数第二天，为明天的 30 天终极目标做好最后蓄力。' },
  { progress: 1.0, tip: '第 30 天终极挑战：刷新专属个人极限，见证更强的核心力量！' },
];

export const BASELINE_PRESETS = [20, 35, 50, 75, 100, 140] as const;

function roundToNearest5(sec: number): number {
  return Math.max(15, Math.round(sec / 5) * 5);
}

export function getAbilityTierLabel(baselineSec: number): string {
  if (baselineSec < 35) return '新手夯实期';
  if (baselineSec < 70) return '核心稳步期';
  if (baselineSec < 120) return '进阶耐力期';
  return '高阶精英期';
}

/**
 * Generates a personalized 30-day plank schedule matched to the user's current
 * max hold ability (`baselineSec`) and dynamically tuned by `adaptiveFactor`.
 */
export function generateAdaptiveChallengeDays(
  baselineSec: number,
  adaptiveFactor = 1
): ChallengeDaySpec[] {
  const safeBase = Math.max(15, Math.min(240, Math.round(baselineSec || 30)));
  const safeFactor = Math.max(0.75, Math.min(1.35, adaptiveFactor || 1));

  // Start around 68% of current max hold so Day 1 is challenging yet crisp in form
  const startSec = roundToNearest5(safeBase * 0.68 * safeFactor);

  // Realistic 30-day growth multiplier (beginners scale faster proportionally than elites)
  const growthMultiplier =
    safeBase <= 35 ? 2.75 : safeBase <= 75 ? 2.4 : safeBase <= 120 ? 2.15 : 1.95;
  const endSec = roundToNearest5(
    Math.max(startSec + 40, safeBase * growthMultiplier * safeFactor)
  );

  let prevWorkSec = 0;

  return CHALLENGE_DAY_BLUEPRINT.map((item, idx) => {
    const day = idx + 1;
    if (item.rest) {
      return {
        day,
        targetSec: 0,
        isRestDay: true,
        title: `第 ${day} 天 · 主动恢复`,
        tip: item.tip,
      };
    }

    // Smooth non-linear curve (gentle early ramp, steady middle climb)
    const curved = Math.pow(item.progress, 1.08);
    let targetSec = roundToNearest5(startSec + (endSec - startSec) * curved);
    // Keep progression monotonically non-decreasing across training days
    if (targetSec < prevWorkSec) {
      targetSec = prevWorkSec;
    }
    prevWorkSec = targetSec;

    return {
      day,
      targetSec,
      isRestDay: false,
      title: `第 ${day} 天 · ${formatDurationShort(targetSec)}`,
      tip: item.tip,
    };
  });
}

export const CHALLENGE_DAYS: ChallengeDaySpec[] = generateAdaptiveChallengeDays(30, 1);

export function formatDurationShort(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec < 60) return `${sec} 秒`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem === 0 ? `${mins} 分钟` : `${mins} 分 ${rem} 秒`;
}

export function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function getModeLabel(mode: string): string {
  switch (mode) {
    case 'countdown':
      return '目标倒计时';
    case 'free':
      return '自由正计时';
    case 'plan':
      return '分级计划';
    case 'challenge':
      return '30天挑战';
    default:
      return '平板训练';
  }
}

export function getTierLabel(tier: string): string {
  switch (tier) {
    case 'beginner':
      return '新手入门';
    case 'intermediate':
      return '核心进阶';
    case 'advanced':
      return '高阶耐力';
    default:
      return tier;
  }
}

export function getEffortLabel(effort: string): string {
  switch (effort) {
    case 'easy':
      return '轻松完成';
    case 'moderate':
      return '发力适中';
    case 'hard':
      return '很有挑战';
    default:
      return '已完成';
  }
}
