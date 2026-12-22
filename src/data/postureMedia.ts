// Real-person multi-angle posture photography & anatomical checkpoint pins
// 100% real-person photos (dark-studio multi-angle shoots + real outdoor park keyframes)

import pullupDualImg from '../assets/images/posture_pullup_dual_1797576386297.jpg';
import pullupSideImg from '../assets/images/posture_pullup_side.jpg';
import pullupBackImg from '../assets/images/posture_pullup_back.jpg';
import parkPullupImg from '../assets/images/park_pullup_real.jpg';

import parkPulloverKickImg from '../assets/images/park_pullover_kick.jpg';
import parkPulloverTopImg from '../assets/images/park_pullover_top.jpg';

import dipsDualImg from '../assets/images/posture_dips_dual_1797576389043.jpg';
import dipsSideImg from '../assets/images/posture_dips_side.jpg';
import dipsFrontImg from '../assets/images/posture_dips_front.jpg';

import parkPbarVaultImg from '../assets/images/park_pbar_vault.jpg';
import parkPbarLsitImg from '../assets/images/park_pbar_lsit.jpg';

import barbellDualImg from '../assets/images/posture_barbell_squat_dual_1797576389173.jpg';
import barbellSideImg from '../assets/images/posture_barbell_side.jpg';
import barbellFrontImg from '../assets/images/posture_barbell_front.jpg';
import parkBarbellLowstartImg from '../assets/images/park_barbell_lowstart.jpg';
import parkBarbellStandImg from '../assets/images/park_barbell_stand.jpg';

import calfFullImg from '../assets/images/posture_calf_full.jpg';
import calfAnklesImg from '../assets/images/posture_calf_ankles.jpg';

import pushupFullImg from '../assets/images/posture_pushup_full.jpg';
import pushupCloseImg from '../assets/images/posture_pushup_close.jpg';

import bwSquatSideImg from '../assets/images/posture_bwsquat_side.jpg';
import bwSquatLowerImg from '../assets/images/posture_bwsquat_lower.jpg';

import jumpFullImg from '../assets/images/posture_jump_full.jpg';
import jumpLegsImg from '../assets/images/posture_jump_legs.jpg';

import parkTumblingPeakImg from '../assets/images/park_tumbling_peak.jpg';
import parkTumblingLandImg from '../assets/images/park_tumbling_land.jpg';

import wallCrunchFullImg from '../assets/images/posture_wall_crunch_full.jpg';
import wallCrunchCloseImg from '../assets/images/posture_wall_crunch_close.jpg';

import legStretchFullImg from '../assets/images/posture_leg_stretch_full.jpg';
import legStretchHipImg from '../assets/images/posture_leg_stretch_hip.jpg';

export interface PostureCheckpoint {
  id: string;
  /** Horizontal position in % (0–100) relative to photo frame */
  xPct: number;
  /** Vertical position in % (0–100) relative to photo frame */
  yPct: number;
  label: string;
  detail: string;
}

export interface PostureAngleSlide {
  id: string;
  angleLabel: string;
  src: string;
  alt: string;
  /** 'cover' for landscape 16:9 / 16:10 shots, 'contain' for full-body portrait crops on dark studio backdrop */
  fit: 'cover' | 'contain';
  caption: string;
  checkpoints: PostureCheckpoint[];
}

export const EXERCISE_POSTURE_GALLERY: Record<string, PostureAngleSlide[]> = {
  pullup: [
    {
      id: 'pullup-dual',
      angleLabel: '双视角对比',
      src: pullupDualImg,
      alt: '单杠引体向上侧面与背面双视角真人标准姿势',
      fit: 'cover',
      caption: '左侧看躯干微前倾与下巴过杠，右侧看握距与肩胛下沉发力',
      checkpoints: [
        {
          id: 'pu-d1',
          xPct: 26,
          yPct: 25,
          label: '下巴过杠 · 挺胸找杠',
          detail: '上拉至锁骨/胸口靠近单杠，下巴清晰越过横杠并停顿 0.5 秒。',
        },
        {
          id: 'pu-d2',
          xPct: 74,
          yPct: 33,
          label: '沉肩收背阔 · 握距略宽于肩',
          detail: '双手正握约 1.2 倍肩宽，起拉前先下沉肩胛骨，避免耸肩纯靠手臂硬拉。',
        },
        {
          id: 'pu-d3',
          xPct: 28,
          yPct: 68,
          label: '空心核心 · 双腿并拢控摆',
          detail: '微收腹夹臀，双腿自然并拢微向前收，彻底消除前后晃动借力。',
        },
      ],
    },
    {
      id: 'pullup-side',
      angleLabel: '侧面视角',
      src: pullupSideImg,
      alt: '单杠引体向上侧面真人标准姿势',
      fit: 'contain',
      caption: '侧面重点观察：胸口微挺朝向单杠、手肘斜向下拉、躯干紧绷不弓腰',
      checkpoints: [
        {
          id: 'pu-s1',
          xPct: 50,
          yPct: 24,
          label: '颈部中立不前伸',
          detail: '自然平视或微斜上方，切忌拼命伸长脖子凑下巴过杠。',
        },
        {
          id: 'pu-s2',
          xPct: 54,
          yPct: 44,
          label: '手肘斜前下方收紧',
          detail: '想象把肘尖垂直向下拉进腰侧，背部肌群主导发力。',
        },
        {
          id: 'pu-s3',
          xPct: 52,
          yPct: 72,
          label: '核心抗摆直腿控制',
          detail: '全程收紧腹部，2 秒慢速下放至接近伸直，绝不猛坠伤肩。',
        },
      ],
    },
    {
      id: 'pullup-back',
      angleLabel: '背面视角',
      src: pullupBackImg,
      alt: '单杠引体向上背面真人标准姿势',
      fit: 'contain',
      caption: '背面重点观察：左右对称发力、肩胛下压内收、背阔肌充分展开',
      checkpoints: [
        {
          id: 'pu-b1',
          xPct: 42,
          yPct: 16,
          label: '等距全握锁紧横杠',
          detail: '双手对称握杠略宽于肩，冬季户外铁杠先擦干手掌防滑。',
        },
        {
          id: 'pu-b2',
          xPct: 50,
          yPct: 37,
          label: '肩胛下沉 · 背阔收紧',
          detail: '拉起时双肩远离耳朵，感受中下背部挤压发力而非耸肩。',
        },
        {
          id: 'pu-b3',
          xPct: 50,
          yPct: 58,
          label: '骨盆中立不左右歪斜',
          detail: '避免单侧代偿，左右手臂同步均速拉起与下放。',
        },
      ],
    },
    {
      id: 'pullup-park',
      angleLabel: '公园实景',
      src: parkPullupImg,
      alt: '公园高单杠蓝垫实拍引体向上视角',
      fit: 'cover',
      caption: '你的公园高单杠实拍参考：正下方有蓝色保护垫，下杠轻柔屈膝落地',
      checkpoints: [
        {
          id: 'pu-p1',
          xPct: 26,
          yPct: 26,
          label: '拉胸贴杠控制节奏',
          detail: '利用高杠充裕高度全程完整舒展与顶峰收缩。',
        },
        {
          id: 'pu-p2',
          xPct: 26,
          yPct: 68,
          label: '下杠屈膝缓冲落蓝垫',
          detail: '最后一次慢下放后松手，前脚掌落蓝垫屈膝卸力护膝。',
        },
      ],
    },
  ],

  'bar-pullover': [
    {
      id: 'pullover-kick',
      angleLabel: '步骤一：提腿翻杠',
      src: parkPulloverKickImg,
      alt: '单杠卷身上提腿翻杠实拍真人动作',
      fit: 'cover',
      caption: '公园实拍第一阶段：先屈臂拉近胸口，再收腹爆发将双腿蹬过高杠',
      checkpoints: [
        {
          id: 'po-1a',
          xPct: 52,
          yPct: 33,
          label: '屈臂贴杠不松臂',
          detail: '核心秘诀：双臂始终弯屈拉紧横杠，身体越贴杠越省力。',
        },
        {
          id: 'po-1b',
          xPct: 52,
          yPct: 16,
          label: '收腹爆发提腿过杠',
          detail: '视线顺势向后看，双腿向上后方踢送带动髋部紧贴单杠旋转。',
        },
      ],
    },
    {
      id: 'pullover-top',
      angleLabel: '步骤二：翻腕撑稳',
      src: parkPulloverTopImg,
      alt: '单杠卷身上翻腕上杠支撑实拍真人动作',
      fit: 'cover',
      caption: '公园实拍第二阶段：髋部过杠瞬间果断向前翻腕压杠，推直双臂撑稳',
      checkpoints: [
        {
          id: 'po-2a',
          xPct: 50,
          yPct: 24,
          label: '髋贴单杠果断翻腕',
          detail: '当腹部靠住横杠时迅速向前转腕压杠，避免重心滑回杠下。',
        },
        {
          id: 'po-2b',
          xPct: 52,
          yPct: 74,
          label: '蓝垫区域安全下杠',
          detail: '下杠时控制重心缓慢前翻或顺势落回蓝垫，务必屈膝缓冲。',
        },
      ],
    },
    {
      id: 'pullover-pull-base',
      angleLabel: '上拉基础参考',
      src: pullupSideImg,
      alt: '单杠卷身上起始上拉发力姿势参考',
      fit: 'contain',
      caption: '卷身上起手前提：先具备稳定的屈臂沉肩拉杠控制力',
      checkpoints: [
        {
          id: 'po-3a',
          xPct: 50,
          yPct: 26,
          label: '起手先拉近胸口',
          detail: '拉到下巴近杠高度再提腿，比直臂干甩轻松且保护肩袖。',
        },
        {
          id: 'po-3b',
          xPct: 53,
          yPct: 62,
          label: '核心发力卷髋',
          detail: '平时多练靠墙卷腹与平板支撑可直接增强过杠收腹爆发力。',
        },
      ],
    },
  ],

  dips: [
    {
      id: 'dips-dual',
      angleLabel: '双视角对比',
      src: dipsDualImg,
      alt: '双杠臂屈伸侧面底端与正面顶端双视角真人标准姿势',
      fit: 'cover',
      caption: '左图看下放至大臂平行地面与躯干微前倾，右图看顶部直臂沉肩支撑',
      checkpoints: [
        {
          id: 'dp-d1',
          xPct: 26,
          yPct: 44,
          label: '大臂平行地面（约 90°）',
          detail: '肩与肘齐平即刻发力推起，盲目下放过深易拉伤肩前侧。',
        },
        {
          id: 'dp-d2',
          xPct: 24,
          yPct: 28,
          label: '躯干微前倾约 15°',
          detail: '手肘向身体后侧夹紧，微微前倾可兼顾胸肌下束与肱三头肌。',
        },
        {
          id: 'dp-d3',
          xPct: 75,
          yPct: 30,
          label: '顶部沉肩稳撑不耸肩',
          detail: '掌根垂直下压双杠，双肩主动远离耳朵，肘部微留缓冲不死锁。',
        },
      ],
    },
    {
      id: 'dips-side',
      angleLabel: '侧面底端视角',
      src: dipsSideImg,
      alt: '双杠臂屈伸侧面底端真人标准姿势',
      fit: 'contain',
      caption: '侧面视角检查：小臂接近垂直杠面、大臂平行地面、核心收紧不晃腿',
      checkpoints: [
        {
          id: 'dp-s1',
          xPct: 48,
          yPct: 34,
          label: '沉肩防含胸耸肩',
          detail: '下放到底端仍保持肩胛稳定，切忌把头缩进双肩之间。',
        },
        {
          id: 'dp-s2',
          xPct: 56,
          yPct: 46,
          label: '手肘后夹不外撇',
          detail: '肘尖朝正后方而非左右外翻，保护肩峰并高效刺激三头肌。',
        },
        {
          id: 'dp-s3',
          xPct: 52,
          yPct: 73,
          label: '双腿微屈轻并锁定',
          detail: '避免猛烈蹬腿借力，保持身体上下直轨迹平稳输出。',
        },
      ],
    },
    {
      id: 'dips-front',
      angleLabel: '正面支撑视角',
      src: dipsFrontImg,
      alt: '双杠臂屈伸正面顶端支撑真人标准姿势',
      fit: 'contain',
      caption: '正面视角检查：手腕中立垂直压杠、双肩水平对称、胸廓打开',
      checkpoints: [
        {
          id: 'dp-f1',
          xPct: 50,
          yPct: 32,
          label: '双肩下压远离耳朵',
          detail: '每次推起顶部刻意停顿半秒找稳肩胛下压感。',
        },
        {
          id: 'dp-f2',
          xPct: 35,
          yPct: 53,
          label: '手腕中立掌根压实',
          detail: '握杠时让前臂骨线对准掌根正中，减少手腕向后折压酸痛。',
        },
      ],
    },
  ],

  'pbar-swing': [
    {
      id: 'pbar-vault',
      angleLabel: '摆动与侧腾越',
      src: parkPbarVaultImg,
      alt: '公园竞技双杠摆动与侧腾越实拍真人姿势',
      fit: 'cover',
      caption: '公园双杠实拍：直臂顶肩稳撑，核心收腿摆动越杠朝向左侧蓝垫方向',
      checkpoints: [
        {
          id: 'pb-1a',
          xPct: 56,
          yPct: 40,
          label: '直臂顶肩稳控重心',
          detail: '全程手臂伸直向下顶杠，绝不可塌肩屈肘造成失稳。',
        },
        {
          id: 'pb-1b',
          xPct: 53,
          yPct: 62,
          label: '收腹提膝越杠落蓝垫',
          detail: '等髋腿完全越过杠面再松开支撑手，优先朝左侧蓝垫方向屈膝轻落。',
        },
      ],
    },
    {
      id: 'pbar-lsit',
      angleLabel: '直臂撑杠控体',
      src: parkPbarLsitImg,
      alt: '公园竞技双杠直臂支撑L坐控体实拍真人姿势',
      fit: 'cover',
      caption: '公园双杠实拍：端头直臂撑起接核心抬腿控体，强化肩胛与下腹力量',
      checkpoints: [
        {
          id: 'pb-2a',
          xPct: 44,
          yPct: 48,
          label: '掌根压实 · 沉肩顶高躯干',
          detail: '主动将身体向上推离双杠，肩颈保持舒展不耸肩。',
        },
        {
          id: 'pb-2b',
          xPct: 62,
          yPct: 56,
          label: '下腹发力提腿控稳',
          detail: '屈膝或直腿将双腿抬至杠面高度，稳定停顿 1–2 秒再受控下放。',
        },
      ],
    },
    {
      id: 'pbar-support-std',
      angleLabel: '正面支撑标准',
      src: dipsFrontImg,
      alt: '双杠直臂顶肩支撑正面标准姿势',
      fit: 'contain',
      caption: '正面支撑基准：摆动与腾越前先练稳直臂沉肩顶撑',
      checkpoints: [
        {
          id: 'pb-3a',
          xPct: 50,
          yPct: 33,
          label: '双肩下沉锁稳肩袖',
          detail: '力量从掌根直传肩胛，为摆动提供刚性支点。',
        },
      ],
    },
  ],

  'barbell-squat-100': [
    {
      id: 'bb-dual',
      angleLabel: '双视角对比',
      src: barbellDualImg,
      alt: '竖轨杠铃深蹲侧面与正面双视角真人标准姿势',
      fit: 'cover',
      caption: '左图看上背扛杠、挺胸直背与下蹲深度；右图看站距与膝盖对准脚尖',
      checkpoints: [
        {
          id: 'bb-d1',
          xPct: 26,
          yPct: 28,
          label: '杠铃稳扛上背斜方肌',
          detail: '双手等距握紧拉沉杠铃，将杠杆压在斜方肌肉厚处，避开颈椎骨。',
        },
        {
          id: 'bb-d2',
          xPct: 25,
          yPct: 56,
          label: '脊柱中立 · 大腿近平行',
          detail: '吸气憋紧核心形成腹内压，顺竖轨垂直下蹲，切忌底端塌腰弓背。',
        },
        {
          id: 'bb-d3',
          xPct: 75,
          yPct: 68,
          label: '双膝外撑对准第2–3脚趾',
          detail: '脚尖微外展 15°–30°，全程拒绝膝盖向内夹扣，全脚掌均匀蹬起。',
        },
      ],
    },
    {
      id: 'bb-lowstart',
      angleLabel: '公园实景低位起杠',
      src: parkBarbellLowstartImg,
      alt: '公园100斤竖轨杠铃架低位钻杠起杠实拍动作',
      fit: 'cover',
      caption: '你的公园竖轨架专属要点：第 0 次低位钻杠起杠负荷最大，必须直背蹬起',
      checkpoints: [
        {
          id: 'bb-l1',
          xPct: 50,
          yPct: 54,
          label: '深吸气憋紧腰腹再起杠',
          detail: '钻入低位止挡后先挺胸立背、收紧核心，把起杠当成最标准的一次深蹲来做。',
        },
        {
          id: 'bb-l2',
          xPct: 48,
          yPct: 82,
          label: '双脚站位贴合竖轨重心',
          detail: '脚跟踩实地面不离地，练完放回底位止挡时同样保持直背受控下放。',
        },
      ],
    },
    {
      id: 'bb-side',
      angleLabel: '侧面视角',
      src: barbellSideImg,
      alt: '竖轨杠铃深蹲侧面真人标准姿势',
      fit: 'contain',
      caption: '侧面检查：脚位顺应竖轨可略前移半脚掌，保证躯干更挺拔不前栽',
      checkpoints: [
        {
          id: 'bb-s1',
          xPct: 50,
          yPct: 28,
          label: '收紧肩背夹紧上背肌垫',
          detail: '手肘微向下沉并向后夹，帮杠铃牢牢稳在斜方肌上不打滑。',
        },
        {
          id: 'bb-s2',
          xPct: 46,
          yPct: 56,
          label: '腰背如尺平直',
          detail: '下蹲到底端髋略低于膝或与膝齐平，绝不借惯性弹底。',
        },
      ],
    },
    {
      id: 'bb-front',
      angleLabel: '正面视角',
      src: barbellFrontImg,
      alt: '竖轨杠铃深蹲正面真人标准姿势',
      fit: 'contain',
      caption: '正面检查：左右等距握杠、双脚略宽于肩、上下膝盖轨迹笔直稳定',
      checkpoints: [
        {
          id: 'bb-f1',
          xPct: 50,
          yPct: 27,
          label: '双眼平视正前方',
          detail: '头部与颈椎保持自然中立，避免低头看脚导致上背前弯。',
        },
        {
          id: 'bb-f2',
          xPct: 50,
          yPct: 68,
          label: '膝盖与脚尖同方向',
          detail: '蹬起吃力瞬间主动把双膝微向外顶，坚决防止 X 型内扣。',
        },
      ],
    },
  ],

  'barbell-calf-100': [
    {
      id: 'calf-full',
      angleLabel: '全身后侧视角',
      src: calfFullImg,
      alt: '竖轨杠铃站姿提踵全身真人标准姿势',
      fit: 'contain',
      caption: '扛稳竖轨杠铃直立，核心收紧、膝盖微屈不锁死，垂直踮起至最高点',
      checkpoints: [
        {
          id: 'cf-1a',
          xPct: 52,
          yPct: 24,
          label: '稳扛上背 · 核心抗晃',
          detail: '按低位起杠要领站直后，保持躯干垂直顺轨上下，切忌借膝盖上下颠弹。',
        },
        {
          id: 'cf-1b',
          xPct: 50,
          yPct: 67,
          label: '顶峰停顿 1 秒挤压小腿',
          detail: '感受腓肠肌充分收缩后，用 2 秒慢速下放脚跟轻触地面。',
        },
        {
          id: 'cf-1c',
          xPct: 50,
          yPct: 86,
          label: '大脚趾球主导垂直发力',
          detail: '重心稳压前脚掌内侧（大脚趾与二脚趾下方），防止脚踝向外翻扭。',
        },
      ],
    },
    {
      id: 'calf-ankles',
      angleLabel: '小腿脚踝特写',
      src: calfAnklesImg,
      alt: '杠铃提踵小腿发力与脚跟踮高特写',
      fit: 'cover',
      caption: '细节检查：脚跟充分抬高、跟腱垂直地面不歪斜、节奏「1秒起-1秒停-2秒落」',
      checkpoints: [
        {
          id: 'cf-2a',
          xPct: 50,
          yPct: 45,
          label: '小腿肌群充分拉紧',
          detail: '动作幅度做满，比快速原地小幅颠跳刺激强 3 倍。',
        },
        {
          id: 'cf-2b',
          xPct: 50,
          yPct: 80,
          label: '脚踝中立不外撇',
          detail: '双脚与髋同宽、脚尖朝正前方，保证小腿内外侧均衡受力。',
        },
      ],
    },
    {
      id: 'calf-park',
      angleLabel: '公园竖轨站姿',
      src: parkBarbellStandImg,
      alt: '公园竖轨杠铃站立起始位置实拍',
      fit: 'cover',
      caption: '你的公园竖轨杠铃站姿实拍：站稳后再做 15–20 次慢控提踵，结束直背蹲回底位',
      checkpoints: [
        {
          id: 'cf-3a',
          xPct: 52,
          yPct: 42,
          label: '双手轻扶稳控竖轨',
          detail: '竖轨帮你省去前后平衡消耗，可全神贯注孤立刺激小腿。',
        },
      ],
    },
  ],

  'barbell-40-warmup': [
    {
      id: 'warm-park-low',
      angleLabel: '公园低位热身',
      src: parkBarbellLowstartImg,
      alt: '公园40斤竖轨固定架低位起杠热身实拍',
      fit: 'cover',
      caption: '40斤热身首要任务：用轻重量演练钻杠起杠发力与下蹲轨道重心',
      checkpoints: [
        {
          id: 'wm-1a',
          xPct: 50,
          yPct: 55,
          label: '3 秒慢下蹲润滑膝髋',
          detail: '底部停顿 1 秒感受髋膝舒展，再干脆站起，为 100 斤主训做好预热。',
        },
        {
          id: 'wm-1b',
          xPct: 50,
          yPct: 82,
          label: '提前找准双脚最佳站位',
          detail: '试出膝盖最舒适、腰背最直的站距，换到 100 斤架直接复刻。',
        },
      ],
    },
    {
      id: 'warm-park-stand',
      angleLabel: '站立收紧姿态',
      src: parkBarbellStandImg,
      alt: '公园竖轨杠铃站直核心收紧姿态实拍',
      fit: 'cover',
      caption: '也可直接用 40 斤架做轻重量高次数提踵或站姿推举激活肩背',
      checkpoints: [
        {
          id: 'wm-2a',
          xPct: 52,
          yPct: 36,
          label: '上背挺拔 · 呼吸顺畅',
          detail: '户外寒冷天气肌肉粘滞度高，务必先做 1–2 组 40 斤热身。',
        },
      ],
    },
    {
      id: 'warm-std-dual',
      angleLabel: '标准深蹲对照',
      src: barbellDualImg,
      alt: '竖轨杠铃深蹲双视角标准对照图',
      fit: 'cover',
      caption: '热身阶段就严格按 100 斤标准动作要求自己，动作记忆最扎实',
      checkpoints: [
        {
          id: 'wm-3a',
          xPct: 26,
          yPct: 52,
          label: '挺胸锁腰不弓背',
          detail: '轻重量练准本体感觉，大重量才稳如泰山。',
        },
      ],
    },
  ],

  pushup: [
    {
      id: 'pu-full',
      angleLabel: '全身侧面视角',
      src: pushupFullImg,
      alt: '标准俯卧撑全身侧面真人标准姿势',
      fit: 'contain',
      caption: '全身紧绷如平板支撑：耳肩髋踝呈一条笔直线，胸口下放近地面',
      checkpoints: [
        {
          id: 'ps-1a',
          xPct: 32,
          yPct: 48,
          label: '颈椎自然平直不低头',
          detail: '眼神看向双手前方约 15 厘米地面，别用额头往下点凑幅度。',
        },
        {
          id: 'ps-1b',
          xPct: 44,
          yPct: 56,
          label: '大臂与躯干呈 45° 夹角',
          detail: '手肘向斜后方内收呈箭头形，严禁 90° 向外大撇挤压肩关节。',
        },
        {
          id: 'ps-1c',
          xPct: 68,
          yPct: 60,
          label: '核心与臀部同步夹紧',
          detail: '全程保持骨盆中立，杜绝塌腰波浪式起伏。',
        },
      ],
    },
    {
      id: 'pu-close',
      angleLabel: '上肢肘角特写',
      src: pushupCloseImg,
      alt: '标准俯卧撑肩肘45度夹角与胸口高度特写',
      fit: 'cover',
      caption: '近景聚焦：手掌略宽于肩张开抓地、手肘 45° 斜后收、胸口贴近地面后整体推起',
      checkpoints: [
        {
          id: 'ps-2a',
          xPct: 41,
          yPct: 48,
          label: '沉肩稳住肩胛骨',
          detail: '推起至顶点时肩胛自然微展开，保持胸大肌与三头肌持续张力。',
        },
        {
          id: 'ps-2b',
          xPct: 45,
          yPct: 74,
          label: '胸口距地 2–3 厘米',
          detail: '全程受控下放 2 秒吸气，爆发推起 1 秒呼气。',
        },
      ],
    },
  ],

  'bodyweight-squat': [
    {
      id: 'bws-side',
      angleLabel: '全身侧面视角',
      src: bwSquatSideImg,
      alt: '徒手标准深蹲侧面真人姿势',
      fit: 'contain',
      caption: '侧面核心标准：屈髋向后坐、上身挺直平齐小腿角度、重心稳落全脚掌',
      checkpoints: [
        {
          id: 'bs-1a',
          xPct: 48,
          yPct: 46,
          label: '脊柱中立挺胸不弓背',
          detail: '双手前平举帮助平衡重心，视线平视前方 2 米处保持胸廓打开。',
        },
        {
          id: 'bs-1b',
          xPct: 58,
          yPct: 61,
          label: '屈髋后坐至大腿平行',
          detail: '想象身后有椅子先向后坐髋，避免膝盖先过度前顶承压。',
        },
        {
          id: 'bs-1c',
          xPct: 48,
          yPct: 86,
          label: '全脚掌稳踩不翘脚跟',
          detail: '脚跟与前脚掌均匀发力蹬地站直，顶部轻夹臀部。',
        },
      ],
    },
    {
      id: 'bws-lower',
      angleLabel: '下肢髋膝特写',
      src: bwSquatLowerImg,
      alt: '徒手深蹲底端髋膝踝对齐特写',
      fit: 'cover',
      caption: '底端检查：大腿与地面平行、双膝顺脚尖方向微外撑、绝不向内夹扣',
      checkpoints: [
        {
          id: 'bs-2a',
          xPct: 55,
          yPct: 52,
          label: '髋部发力主导起立',
          detail: '起身时胸口与臀部同步上升，不要屁股先撅起导致腰部代偿。',
        },
        {
          id: 'bs-2b',
          xPct: 40,
          yPct: 62,
          label: '膝盖对准脚尖方向',
          detail: '双脚与肩同宽、脚尖微外展 15°–25°，膝盖自然跟脚尖同向。',
        },
      ],
    },
  ],

  'jump-squat': [
    {
      id: 'js-full',
      angleLabel: '起跳爆发视角',
      src: jumpFullImg,
      alt: '深蹲跳起全身侧面爆发腾空真人姿势',
      fit: 'contain',
      caption: '半蹲蓄力后双臂向上猛摆，髋、膝、踝三关节同步爆发蹬伸离地',
      checkpoints: [
        {
          id: 'js-1a',
          xPct: 42,
          yPct: 26,
          label: '双臂同步向前上方摆动',
          detail: '借摆臂惯性带动全身垂直向上拔高，落地前双臂自然回落准备缓冲。',
        },
        {
          id: 'js-1b',
          xPct: 52,
          yPct: 52,
          label: '核心锁紧脊柱中立',
          detail: '起跳瞬间吐气收紧核心，避免空中后仰甩腰。',
        },
        {
          id: 'js-1c',
          xPct: 54,
          yPct: 82,
          label: '前脚掌先落地静音缓冲',
          detail: '落地瞬间顺势屈膝屈髋卸力，把「落地越安静」当作第一护膝标准。',
        },
      ],
    },
    {
      id: 'js-legs',
      angleLabel: '下肢缓冲特写',
      src: jumpLegsImg,
      alt: '深蹲跳起三关节蹬伸与屈膝落地缓冲特写',
      fit: 'cover',
      caption: '落地护膝要点：落地切忌直腿硬砸或膝盖内扣，优先在蓝色塑胶面完成',
      checkpoints: [
        {
          id: 'js-2a',
          xPct: 52,
          yPct: 46,
          label: '膝盖保持外撑不内扣',
          detail: '落回半蹲缓冲位即流畅衔接下一跳，膝盖酸胀疲劳立即停止。',
        },
      ],
    },
  ],

  'frog-jump': [
    {
      id: 'fj-full',
      angleLabel: '前跃爆发视角',
      src: jumpFullImg,
      alt: '连续蛙跳向前上方蹬伸爆发真人姿势',
      fit: 'contain',
      caption: '半蹲挺背双臂前摆，双腿向斜前上方强力蹬出跃进，空中展髋伸腿',
      checkpoints: [
        {
          id: 'fj-1a',
          xPct: 43,
          yPct: 30,
          label: '摆臂引领向斜前方跃出',
          detail: '上身起跳前倾约 45° 保持平直背部，利用摆臂协调发力。',
        },
        {
          id: 'fj-1b',
          xPct: 53,
          yPct: 78,
          label: '落地前脚掌过渡全脚掌',
          detail: '迅速屈膝屈髋卸掉向前冲力，重心稳住后再发下一跳。',
        },
      ],
    },
    {
      id: 'fj-squat-base',
      angleLabel: '起跳蓄力深度',
      src: bwSquatSideImg,
      alt: '蛙跳半蹲蓄力挺背姿态参考',
      fit: 'contain',
      caption: '关键防伤原则：下蹲至大腿近水平（四分之三蹲）即可起跳，不必深蹲压死膝盖',
      checkpoints: [
        {
          id: 'fj-2a',
          xPct: 52,
          yPct: 54,
          label: '半蹲蓄力 · 护半月板',
          detail: '每组 8–10 跳高质量输出后走回休息，在蓝/紫塑胶场地避开落叶防滑。',
        },
      ],
    },
  ],

  'mat-tumbling': [
    {
      id: 'mt-peak',
      angleLabel: '步骤一：直臂倒立撑垫',
      src: parkTumblingPeakImg,
      alt: '公园蓝体操垫倒立侧手翻峰值实拍真人姿势',
      fit: 'cover',
      caption: '公园蓝垫实拍：双手直臂用力推撑垫面锁稳双肩，双腿绷直向上蹬摆过顶',
      checkpoints: [
        {
          id: 'mt-1a',
          xPct: 34,
          yPct: 80,
          label: '直臂顶肩稳推蓝垫',
          detail: '先充分绕环热身手腕，撑垫时锁直双臂不塌肩，远离单杠蓝色立柱。',
        },
        {
          id: 'mt-1b',
          xPct: 37,
          yPct: 45,
          label: '核心收紧双腿主动展直',
          detail: '收腹控住空中轨迹，衔接前滚翻时务必低头下巴贴胸圆背护颈。',
        },
      ],
    },
    {
      id: 'mt-land',
      angleLabel: '步骤二：受控起身落地',
      src: parkTumblingLandImg,
      alt: '公园蓝体操垫滚翻侧手翻后屈膝稳健落地实拍',
      fit: 'cover',
      caption: '公园蓝垫实拍：落地屈膝收稳重心，保持视线与横向安全距离避开立柱',
      checkpoints: [
        {
          id: 'mt-2a',
          xPct: 46,
          yPct: 62,
          label: '屈膝缓冲稳住重心',
          detail: '技巧项目安排在精力最充沛的训练前半段，疲劳时不再强行翻转。',
        },
      ],
    },
  ],

  'wall-crunch': [
    {
      id: 'wc-full',
      angleLabel: '全身侧面视角',
      src: wallCrunchFullImg,
      alt: '居家瑜伽垫靠墙仰卧起坐摸腿卷腹全身真人姿势',
      fit: 'contain',
      caption: '双腿屈膝 90° 轻撑墙面锁定骨盆，下背紧贴瑜伽垫，吐气卷起肩胛摸向小腿',
      checkpoints: [
        {
          id: 'wc-1a',
          xPct: 74,
          yPct: 44,
          label: '双腿 90° 轻撑墙面',
          detail: '墙面支撑能有效减少大腿髂腰肌代偿，把负荷精准集中到腹直肌并护腰。',
        },
        {
          id: 'wc-1b',
          xPct: 50,
          yPct: 71,
          label: '下背全程压实瑜伽垫',
          detail: '吐气卷腹时想象肋骨向骨盆靠拢，不必完全坐直，肩胛离垫即强烈烧腹。',
        },
        {
          id: 'wc-1c',
          xPct: 30,
          yPct: 58,
          label: '下巴留一拳距不拽脖子',
          detail: '视线斜看向天花板与墙面交界处，双手沿腿背轻触小腿/脚踝不甩臂。',
        },
      ],
    },
    {
      id: 'wc-close',
      angleLabel: '上腹卷起特写',
      src: wallCrunchCloseImg,
      alt: '靠墙卷腹肩胛离垫与颈椎放松特写',
      fit: 'cover',
      caption: '核心细节：吐气顶峰停顿 1 秒挤压上腹，2 秒慢速逐节放回上背',
      checkpoints: [
        {
          id: 'wc-2a',
          xPct: 43,
          yPct: 58,
          label: '主动吐气排空收腹',
          detail: '每次卷起彻底吐气会让腹横肌与腹直肌收缩深度翻倍。',
        },
        {
          id: 'wc-2b',
          xPct: 28,
          yPct: 46,
          label: '颈部放松不前扣',
          detail: '绝不用双手抱头硬拽颈椎，练完肚子酸而脖子完全轻松才标准。',
        },
      ],
    },
  ],

  'leg-stretch': [
    {
      id: 'ls-full',
      angleLabel: '全身侧面视角',
      src: legStretchFullImg,
      alt: '站姿高杆压腿拉伸全身侧面真人标准姿势',
      fit: 'contain',
      caption: '一腿稳搭与髋同高或略低横杆，脚尖回勾、挺直腰背从髋部折叠缓慢前倾',
      checkpoints: [
        {
          id: 'ls-1a',
          xPct: 26,
          yPct: 37,
          label: '脚尖主动回勾拉伸后链',
          detail: '膝盖保持自然微伸直（不猛力锁死反弓），可同步舒展小腿与大腿后侧。',
        },
        {
          id: 'ls-1b',
          xPct: 58,
          yPct: 34,
          label: '脊柱笔直从髋折叠',
          detail: '宁可架低一点把背挺直，也绝不架太高弯腰驼背硬压。',
        },
        {
          id: 'ls-1c',
          xPct: 68,
          yPct: 86,
          label: '支撑脚朝正前方摆正骨盆',
          detail: '保持骨盆水平不歪斜，配合深慢呼气静态保持 45–60 秒再换边。',
        },
      ],
    },
    {
      id: 'ls-hip',
      angleLabel: '髋背对齐特写',
      src: legStretchHipImg,
      alt: '压腿拉伸平直背部与髋部折叠特写',
      fit: 'cover',
      caption: '防伤提醒：练完 100 斤杠铃深蹲或蛙跳后趁肌肉温热静态保持，严禁猛烈弹震',
      checkpoints: [
        {
          id: 'ls-2a',
          xPct: 56,
          yPct: 42,
          label: '呼气时胸口轻贴大腿',
          detail: '每呼气一次顺势向前微进 1 厘米，感受到温和可控拉长感即可。',
        },
      ],
    },
  ],
};
