# -*- coding: utf-8 -*-
"""Exercise recognition, rep counting and form checking state machines.

The analyzer consumes smoothed :class:`PoseFrame` features frame by frame and
emits coaching events (start of a set, rep counted, form tip, praise,
milestone, end of set).  It is deterministic and rule based: every threshold
lives in ``CFG`` below so it can be tuned per camera / per person.

Four exercises are recognised (matching the 稳核 voice pack):
  pushup   俯卧撑 + 俯卧W字伸展  (high plank -> lower to floor -> W -> push up)
  prone_wy 俯卧 W/Y 字伸展       (prone, hands by ears (W) -> arms overhead (Y))
  situp    仰卧起坐 / 卷腹        (lying supine -> curl up -> back down)
  plank    前臂平板支撑          (forearm hold, timed)

Geometry note: the camera sits at the head end of the mat and looks along the
body, therefore
  * in prone / plank poses the head is NEAR the camera  -> sh_y > hip_y
  * in the supine sit-up pose the head is NEAR the camera -> sh_y > hip_y too,
    while sitting up brings the torso upright -> tl (projected torso length)
    grows and sh_y drops below hip_y
  * in the prone W/Y block the body faces away (feet toward camera)
    -> sh_y < hip_y and ankle y is large.
"""
from __future__ import annotations

import math
from collections import Counter, deque
from dataclasses import dataclass, field
from typing import Optional

from .features import PoseFrame

# --------------------------------------------------------------------------
# Tunable thresholds (calibrated on the 63 s reference clip, 720x1280, 30 fps)
# --------------------------------------------------------------------------
CFG = dict(
    # ---- temporal smoothing / debounce ----------------------------------
    VOTE_WINDOW=5,          # frames used for majority vote of the frame label
    OPEN_FRAMES=6,          # frames a family must persist to open a segment
    SWITCH_FRAMES=6,        # frames a different family must persist to switch
    GAP_FRAMES=22,          # frames without the family to close a segment (~0.7 s transition)
    MIN_PHASE=0.22,         # s, minimum duration of a phase to be trusted
    # ---- frame classification -------------------------------------------
    PLANK=dict(wr_vis=0.72, elb=(88, 152), arm=(1.02, 1.75), tl=(0.145, 0.29), dy=0.06, sh_y=0.40),
    PUSH_UP=dict(wr_vis=0.80, elb=150, arm=1.70, tl=(0.15, 0.28), sh_y=(0.38, 0.57), dy=0.08),
    PUSH_DOWN=dict(wr_vis=0.55, elb=100, tl=(0.19, 0.31), sh_y=0.60, dy=0.15),
    PRONE=dict(sh_y=0.36, hip_y=(0.26, 0.48), an_y=0.75, tl=0.165, dy=-0.01),
    PRONE_Y=dict(tl=0.10, sh_y=0.24),
    PRONE_W=dict(elb=85, tl=0.115, sh_y=0.25),
    # server/live tuning: the original tight thresholds were calibrated at 30 fps
    # on one clip; at 12-15 fps (phone stream) the projected torso length of a
    # supine body sits around 0.18-0.20, so "lying" is gated by dy / sh_y / hip_y
    # instead of a small tl ceiling.
    SITUP_UP=dict(dy=-0.05, tl=(0.085, 0.24), sh_y=0.42),
    SITUP_DOWN=dict(tl=0.26, dy=0.03, sh_y=0.40, hip_y=(0.20, 0.52), wr_vis=0.45),
    # ---- push-up form ----------------------------------------------------
    PUSH_FULL_DEPTH=0.68,     # sh_y reached at the bottom = chest on the floor
    PUSH_LOCK_ELB=150.0,      # elbow angle at the top = arms locked out
    PUSH_SYM=0.045,           # |left-right shoulder y| asymmetry at the bottom
    PUSH_FAST_REP=1.5,        # s, faster than this = rushing
    # ---- sit-up form ------------------------------------------------------
    SITUP_FULL_AMP=0.135,     # hip_y - sh_y peak for a full sit-up
    SITUP_ARM_BORROW=0.45,    # wrist visibility drop = hands left the head
    SITUP_FINALIZE_AFTER=1.1, # s after the top: evaluate form of this rep
    SITUP_REST_CLOSE=3.0,     # s staying "up" without reps -> set is over
    # ---- prone W/Y form ---------------------------------------------------
    WY_FULL_AMP=0.038,        # torso foreshortening W -> Y
    WY_SHORT_Y=0.30,          # s, Y hold shorter than this = rushed
    # ---- plank -------------------------------------------------------------
    PLANK_MILESTONES=(5.0, 10.0, 15.0, 20.0, 30.0, 45.0, 60.0),
    PLANK_CHECK_AT=3.0,       # s, first posture check
    PLANK_SLIDE_RATE=0.006,   # sh_y drift (1/s) = body creeping forward
    PLANK_SWAY=0.022,         # std(hip_x) over 2 s = hips wobbling
)

EX_NAMES = {
    "pushup": "俯卧撑 + W字伸展",
    "prone_wy": "俯卧 W/Y 字伸展",
    "situp": "仰卧起坐",
    "plank": "平板支撑",
}
EX_SHORT = {"pushup": "俯卧撑W", "prone_wy": "俯卧W/Y", "situp": "仰卧起坐", "plank": "平板支撑"}
EX_SPEAK = {"pushup": "俯卧撑", "prone_wy": "俯卧伸展", "situp": "仰卧起坐", "plank": "平板支撑"}


@dataclass
class Event:
    t: float
    kind: str            # segment_start | rep | form | praise | milestone | segment_end | session_end
    ex: Optional[str]
    text: str            # full sentence for the HUD bubble / report
    rep: Optional[int] = None
    voice_key: Optional[str] = None    # key inside the 稳核 voice pack (rep_3, ...)
    level: str = "info"                # info | praise | tip
    speak: str = ""                    # short spoken version (TTS); empty -> use text
    data: dict = field(default_factory=dict)

    def as_dict(self):
        return dict(t=round(self.t, 2), kind=self.kind, ex=self.ex, rep=self.rep,
                    text=self.text, speak=self.speak or self.text, voice_key=self.voice_key,
                    level=self.level,
                    data={k: (round(v, 3) if isinstance(v, float) else v) for k, v in self.data.items()})


# --------------------------------------------------------------------------
# Frame level classifier
# --------------------------------------------------------------------------
def classify(f: PoseFrame):
    """Return (family, phase) for one smoothed frame or (None, None)."""
    if not f.ok:
        return None, None
    c = CFG

    # 1) forearm plank
    p = c["PLANK"]
    if (f.wr_vis > p["wr_vis"] and p["elb"][0] <= f.elb <= p["elb"][1]
            and p["arm"][0] <= f.arm <= p["arm"][1]
            and p["tl"][0] <= f.tl <= p["tl"][1]
            and f.dy > p["dy"] and f.sh_y > p["sh_y"]):
        return "plank", "hold"

    # 2) push-up: top (arms locked, high plank)
    p = c["PUSH_UP"]
    if (f.wr_vis > p["wr_vis"] and f.elb > p["elb"] and f.arm > p["arm"]
            and p["tl"][0] <= f.tl <= p["tl"][1]
            and p["sh_y"][0] <= f.sh_y <= p["sh_y"][1] and f.dy > p["dy"]):
        return "pushup", "up"

    # 2b) push-up: bottom (chest on floor, arms opened into a W, head near camera)
    p = c["PUSH_DOWN"]
    if (f.wr_vis > p["wr_vis"] and f.elb < p["elb"]
            and p["tl"][0] <= f.tl <= p["tl"][1]
            and f.sh_y > p["sh_y"] and f.dy > p["dy"]):
        return "pushup", "down"

    # 3) prone W/Y (head far from camera, feet toward camera)
    p = c["PRONE"]
    if (f.dy < p["dy"] and f.sh_y < p["sh_y"]
            and p["hip_y"][0] <= f.hip_y <= p["hip_y"][1]
            and f.an_y > p["an_y"] and f.tl < p["tl"]):
        if f.tl < c["PRONE_Y"]["tl"] and f.sh_y < c["PRONE_Y"]["sh_y"]:
            return "prone_wy", "y"
        if f.elb < c["PRONE_W"]["elb"] and f.tl >= c["PRONE_W"]["tl"] and f.sh_y >= c["PRONE_W"]["sh_y"]:
            return "prone_wy", "w"
        return "prone_wy", "mid"

    # 4) sit-up: curled up / sitting
    p = c["SITUP_UP"]
    if f.dy < p["dy"] and p["tl"][0] < f.tl < p["tl"][1] and f.sh_y < p["sh_y"]:
        return "situp", "up"

    # 4b) sit-up: lying supine
    p = c["SITUP_DOWN"]
    if (f.tl < p["tl"] and f.dy > p["dy"] and f.sh_y > p["sh_y"]
            and p["hip_y"][0] <= f.hip_y <= p["hip_y"][1]
            and f.wr_vis > p["wr_vis"]):
        return "situp", "down"

    return None, None


# --------------------------------------------------------------------------
# Segment bookkeeping
# --------------------------------------------------------------------------
@dataclass
class Segment:
    family: str
    start_t: float
    end_t: float
    reps: int = 0
    phase: Optional[str] = None
    phase_t0: float = 0.0
    last_seen: float = 0.0
    rep_log: list = field(default_factory=list)
    metrics: dict = field(default_factory=dict)
    scratch: dict = field(default_factory=dict)   # per-family scratch state

    def as_dict(self):
        return dict(family=self.family, name=EX_NAMES[self.family],
                    start=round(self.start_t, 2), end=round(self.end_t, 2),
                    duration=round(self.end_t - self.start_t, 2),
                    reps=self.reps, reps_detail=self.rep_log,
                    metrics={k: (round(v, 3) if isinstance(v, float) else v) for k, v in self.metrics.items()})


class Analyzer:
    def __init__(self, cfg=None, fps: float = 30.0, expected: Optional[str] = None,
                 scale: float = 1.0):
        self.cfg = dict(CFG)
        if cfg:
            self.cfg.update(cfg)
        self.fps = fps
        # Camera focal multiplier reported by the client (1.0 = main lens as in
        # the reference clip, 0.6 = ultra-wide, 2.0 = 2x digital zoom).  Features
        # are rescaled about the image centre so thresholds stay valid.
        self.scale = float(scale or 1.0)
        self._inv = self._inv_scale(self.scale)
        # When serving a single-exercise set (居家三件套), frames that belong to
        # another exercise family are ignored instead of opening extra segments.
        self.expected = expected
        self.label_hist = deque(maxlen=self.cfg["VOTE_WINDOW"])
        self.cur: Optional[Segment] = None
        self.segments: list[Segment] = []
        self.events: list[Event] = []
        self.pending_fam = None
        self.pending_n = 0
        self.pending_t0 = 0.0
        self.miss_n = 0
        self.switch_fam = None
        self.switch_n = 0
        self.switch_t0 = 0.0
        self.plank_hist = deque(maxlen=int(fps * 2.0))
        self.timeline: list = []      # (t, family|None, raw_fam, raw_phase)
        self.frame_labels: list = []

    # ---- public API -------------------------------------------------------
    @staticmethod
    def _inv_scale(scale: float) -> float:
        s = max(0.25, min(4.0, float(scale or 1.0)))
        return 1.0 / s

    def set_scale(self, scale: float):
        """Update the camera focal multiplier (0.6 = ultra-wide, 1.0 = main)."""
        self.scale = float(scale or 1.0)
        self._inv = self._inv_scale(self.scale)

    def _rescale(self, f: PoseFrame) -> PoseFrame:
        """Map features from the current lens back to the 1x reference space."""
        k = self._inv
        if not f.ok or abs(k - 1.0) < 0.03:
            return f
        import copy
        g = copy.copy(f)
        for attr in ("sh_x", "hip_x", "sh_y", "hip_y", "kn_y", "an_y", "sh_y_l", "sh_y_r"):
            setattr(g, attr, 0.5 + (getattr(f, attr) - 0.5) * k)
        g.tl = f.tl * k
        g.dy = f.dy * k
        g.sh_dy_lr = f.sh_dy_lr * k
        return g

    def update(self, t: float, f: PoseFrame):
        f = self._rescale(f)
        fam, phase = classify(f)
        if self.expected and fam is not None and fam != self.expected:
            fam, phase = None, None
        self.label_hist.append((fam, phase))
        fam_v, phase_v = self._vote()
        self.frame_labels.append((t, fam_v, phase_v))
        ev: list[Event] = []

        if self.cur is None:
            ev += self._try_open(t, fam_v, phase_v)
        else:
            if fam_v == self.cur.family:
                self.miss_n = 0
                self.switch_n = 0
                self.switch_fam = None
                self.cur.last_seen = t
                self.cur.end_t = t
                ev += self._on_frame(t, f, phase_v)
            elif fam_v is None:
                self.miss_n += 1
                self.switch_n = 0
                self.switch_fam = None
                if self.miss_n >= self.cfg["GAP_FRAMES"]:
                    ev += self._close(self.cur.last_seen)
                    self.pending_fam, self.pending_n = None, 0
            else:
                if self.switch_fam == fam_v:
                    self.switch_n += 1
                else:
                    self.switch_fam = fam_v
                    self.switch_n = 1
                    self.switch_t0 = t
                if self.switch_n >= self.cfg["SWITCH_FRAMES"]:
                    ev += self._close(self.switch_t0)
                    self.pending_fam, self.pending_n = None, 0
                    ev += self._try_open(t, fam_v, phase_v)
        self.timeline.append((t, self.cur.family if self.cur else None))
        self.events += ev
        return ev

    def finish(self, t_end: float):
        ev = []
        if self.cur is not None:
            ev += self._close(self.cur.last_seen)
        ev.append(self._session_end_event(t_end))
        self.events += ev
        return ev

    # ---- internals --------------------------------------------------------
    def _vote(self):
        if not self.label_hist:
            return None, None
        fams = Counter(f for f, _ in self.label_hist)
        fam, _ = fams.most_common(1)[0]
        if fam is None:
            return None, None
        for f, p in reversed(self.label_hist):
            if f == fam and p is not None:
                return fam, p
        return fam, None

    def _try_open(self, t, fam_v, phase_v):
        ev = []
        # the sit-up set may only start from the lying pose (avoids false
        # triggers while kneeling / sitting on the mat)
        if fam_v == "situp" and phase_v != "down":
            self.pending_fam, self.pending_n = None, 0
            return ev
        if fam_v is None:
            self.pending_fam, self.pending_n = None, 0
            return ev
        if self.pending_fam == fam_v:
            self.pending_n += 1
        else:
            self.pending_fam, self.pending_n, self.pending_t0 = fam_v, 1, t
        if self.pending_n >= self.cfg["OPEN_FRAMES"]:
            self.cur = Segment(family=fam_v, start_t=self.pending_t0, end_t=t,
                               last_seen=t, phase=None, phase_t0=self.pending_t0)
            self.miss_n = self.switch_n = 0
            self.plank_hist.clear()
            ev += self._on_segment_start(t)
            self.pending_fam, self.pending_n = None, 0
        return ev

    def _close(self, t):
        ev = []
        if self.cur is None:
            return ev
        ev += self._on_segment_end(t)
        self.cur.end_t = t
        self.segments.append(self.cur)
        self.cur = None
        return ev

    # ---- segment lifecycle --------------------------------------------------
    def _on_segment_start(self, t):
        ev = []
        fam = self.cur.family
        s = self.cur.scratch
        if fam == "pushup":
            ev.append(Event(t, "segment_start", fam,
                            "俯卧撑开始！下放时胸口贴地，手臂打开成 W 字，再推起来。",
                            speak="俯卧撑开始！", voice_key="coach_pushup_start"))
        elif fam == "prone_wy":
            ev.append(Event(t, "segment_start", fam,
                            "俯卧 W 到 Y 字伸展，收紧背部，手臂贴耳向前伸。",
                            speak="俯卧伸展，开始！"))
        elif fam == "situp":
            ev.append(Event(t, "segment_start", fam,
                            "仰卧起坐开始！用腹部发力起身，下落慢慢控制住。",
                            speak="仰卧起坐开始！", voice_key="coach_crunch_start"))
        elif fam == "plank":
            ev.append(Event(t, "segment_start", fam,
                            "平板支撑开始！大臂垂直地面，收紧核心，坚持住。",
                            speak="平板支撑开始，收紧核心！", voice_key="coach_plank_start"))
            s.update(hold_t0=t, next_milestone=0, check_done=False, sh_hist=[],
                     last_tip=-10.0, drift=0.0, sway=0.0)
        return ev

    def _on_frame(self, t, f: PoseFrame, phase_v):
        seg = self.cur
        fam, s = seg.family, seg.scratch
        ev = []
        if not f.ok:
            return ev

        # ---- phase change detection --------------------------------------
        if phase_v is not None and phase_v != "mid" and phase_v != seg.phase:
            old = seg.phase
            old_dur = t - seg.phase_t0 if old is not None else 0.0
            seg.phase = phase_v
            seg.phase_t0 = t
            ev += self._on_phase_start(t, phase_v, old, old_dur, f)
        elif seg.phase is None and phase_v is not None:
            seg.phase = phase_v
            seg.phase_t0 = t
            ev += self._on_phase_start(t, phase_v, None, 0.0, f)

        # ---- family specific per-frame tracking ---------------------------
        if fam == "pushup" and seg.phase == "down":
            s["depth"] = max(s.get("depth", 0.0), f.sh_y)
            s["min_elb"] = min(s.get("min_elb", 180.0), f.elb)
            s["sym"] = max(s.get("sym", 0.0), f.sh_dy_lr)
        elif fam == "prone_wy" and seg.phase == "w":
            s["w_tl"] = max(s.get("w_tl", 0.0), f.tl)
        elif fam == "prone_wy" and seg.phase == "y" and s.get("rep_active"):
            s["tl_min"] = min(s.get("tl_min", 1.0), f.tl)
        elif fam == "situp" and seg.phase == "up":
            if s.get("rep_active"):
                s["peak_amp"] = max(s.get("peak_amp", 0.0), -f.dy)
                s["vwr_min"] = min(s.get("vwr_min", 1.0), f.wr_vis)
                if not s.get("form_done") and t - s["up_t0"] >= self.cfg["SITUP_FINALIZE_AFTER"]:
                    s["form_done"] = True
                    ev += self._situp_form(t, t - s["up_t0"])
            if s.get("up_t0") is not None and t - s["up_t0"] > self.cfg["SITUP_REST_CLOSE"]:
                # athlete stays seated / turns around -> the set is over
                ev += self._close(seg.last_seen)
        elif fam == "plank":
            ev += self._plank_frame(t, f)
        return ev

    def _on_phase_start(self, t, phase, old, old_dur, f):
        ev = []
        seg = self.cur
        fam, s = seg.family, seg.scratch
        min_ph = self.cfg["MIN_PHASE"]

        if fam == "pushup":
            if phase == "down":
                s.update(down_t0=t, depth=f.sh_y, min_elb=f.elb, sym=f.sh_dy_lr,
                         prev_up_dur=old_dur if old == "up" else 0.0)
            elif phase == "up" and old == "down":
                if old_dur >= min_ph and s.get("prev_up_dur", 0.0) >= min_ph:
                    ev += self._pushup_rep(t, f, old_dur)

        elif fam == "situp":
            if phase == "up" and old == "down" and old_dur >= 0.30:
                seg.reps += 1
                s.update(rep_active=True, rep_idx=seg.reps, up_t0=t, peak_amp=0.0,
                         vwr_min=1.0, form_done=False)
                ev.append(Event(t, "rep", fam, self._rep_text(fam, seg.reps), rep=seg.reps,
                                voice_key=f"rep_{seg.reps}" if seg.reps <= 25 else None))
            elif phase == "down" and old == "up":
                if s.get("rep_active") and not s.get("form_done"):
                    ev += self._situp_form(t, old_dur)
                s["rep_active"] = False
                s["form_done"] = False

        elif fam == "prone_wy":
            if phase == "y" and old == "w" and old_dur >= 0.25:
                s.update(rep_active=True, y_t0=t, tl_min=f.tl)
            elif phase == "w" and old in ("y", "mid") and s.get("rep_active"):
                y_dur = t - s["y_t0"]
                if y_dur >= 0.25:
                    seg.reps += 1
                    amp = s.get("w_tl", 0.0) - s.get("tl_min", 0.0)
                    ev.append(Event(t, "rep", fam, self._rep_text(fam, seg.reps), rep=seg.reps,
                                    voice_key=f"rep_{seg.reps}" if seg.reps <= 25 else None,
                                    data=dict(y_hold=round(y_dur, 2), amp=round(amp, 3))))
                    ev += self._wy_form(t, seg.reps, y_dur, amp)
                s["rep_active"] = False
        return ev

    # ---- push-up ------------------------------------------------------------
    def _pushup_rep(self, t, f, down_dur):
        seg = self.cur
        s = seg.scratch
        seg.reps += 1
        n = seg.reps
        depth = s.get("depth", 0.0)
        lock_elb = f.elb
        sym = s.get("sym", 0.0)
        tempo = t - s.get("prev_up_t0", seg.start_t)
        ev = [Event(t, "rep", "pushup", self._rep_text("pushup", n), rep=n,
                    voice_key=f"rep_{n}" if n <= 25 else None,
                    data=dict(depth=round(depth, 3), lock_elb=round(lock_elb, 1),
                              sym=round(sym, 3), tempo=round(tempo, 2)))]
        tips = []
        c = self.cfg
        if depth < c["PUSH_FULL_DEPTH"] - 0.06:
            tips.append((f"第{n}个下放不够深，胸口再贴近地面一点", "depth",
                         "下放不够深，胸口再贴近地面一点", "coach_pushup_deep"))
        elif depth < c["PUSH_FULL_DEPTH"]:
            tips.append((f"第{n}个下放差一点点，再低一点就更标准了", "depth",
                         "下放差一点点，再低一点就更标准了", "coach_pushup_deep_more"))
        if lock_elb < c["PUSH_LOCK_ELB"] - 10:
            tips.append((f"第{n}个推起时手臂没完全伸直，顶端锁住", "lock",
                         "推起时手臂没完全伸直，顶端锁住", "coach_pushup_lock"))
        if sym > c["PUSH_SYM"]:
            tips.append((f"第{n}个两侧肩膀不太平，注意两手均匀发力", "sym",
                         "两侧肩膀不太平，注意两手均匀发力", "coach_pushup_sym"))
        if tempo < c["PUSH_FAST_REP"]:
            tips.append((f"第{n}个有点快，慢下慢上，控制节奏", "tempo",
                         "有点快，慢下慢上，控制节奏", "coach_pushup_tempo"))
        if tips:
            text, rule, spk, vkey = tips[0]
            ev.append(Event(t, "form", "pushup", text, rep=n, level="tip", speak=spk,
                            voice_key=vkey, data=dict(rule=rule)))
        elif n == 1:
            ev.append(Event(t, "praise", "pushup",
                            "第一个很标准，胸口贴地、手臂完全推直，漂亮！", rep=n, level="praise",
                            speak="很标准，漂亮！", voice_key="coach_praise_pushup"))
        seg.rep_log.append(dict(rep=n, t=round(t, 2), depth=round(depth, 3), lock_elb=round(lock_elb, 1),
                                sym=round(sym, 3), tempo=round(tempo, 2), tips=[x[1] for x in tips]))
        s["prev_up_t0"] = t
        s["depth"], s["min_elb"], s["sym"] = 0.0, 180.0, 0.0
        return ev

    # ---- sit-up -------------------------------------------------------------
    def _situp_form(self, t, up_dur):
        seg = self.cur
        s = seg.scratch
        n = s.get("rep_idx", seg.reps)
        amp = s.get("peak_amp", 0.0)
        vwr_min = s.get("vwr_min", 1.0)
        c = self.cfg
        tips = []
        if vwr_min < c["SITUP_ARM_BORROW"]:
            tips.append((f"第{n}个手离开头后、靠摆臂借力了，腹部发力卷起来", "arm_swing",
                         "手离开头后、靠摆臂借力了，腹部发力卷起来", "coach_situp_arm"))
        elif amp < c["SITUP_FULL_AMP"]:
            tips.append((f"第{n}个起身幅度偏低，再卷高一点，呼气发力", "amplitude",
                         "起身幅度偏低，再卷高一点，呼气发力", "coach_situp_amp"))
        if up_dur < 0.45:
            tips.append((f"第{n}个起得太急，慢一点感受腹肌收缩", "fast_up",
                         "起得太急，慢一点感受腹肌收缩", "coach_situp_fast"))
        ev = []
        if tips:
            text, rule, spk, vkey = tips[0]
            ev.append(Event(t, "form", "situp", text, rep=n, level="tip", speak=spk,
                            voice_key=vkey, data=dict(rule=rule)))
        elif n == 1:
            ev.append(Event(t, "praise", "situp", "第一个很到位，起身幅度够，下落也稳，漂亮！", rep=n,
                            level="praise", speak="第一个很到位，漂亮！", voice_key="coach_praise_situp"))
        seg.rep_log.append(dict(rep=n, t=round(t, 2), amp=round(amp, 3), up_dur=round(up_dur, 2),
                                wrist_vis_min=round(vwr_min, 2), tips=[x[1] for x in tips]))
        return ev

    # ---- prone W/Y ----------------------------------------------------------
    def _wy_form(self, t, n, y_dur, amp):
        seg = self.cur
        c = self.cfg
        tips = []
        if y_dur < c["WY_SHORT_Y"]:
            tips.append((f"第{n}个顶端没停住，手臂前伸后停一下，感受背部收紧", "short_y",
                         f"第{n}个顶端停一下，感受背部"))
        elif amp < c["WY_FULL_AMP"]:
            tips.append((f"第{n}个手臂再往前伸远一点，像要够到墙", "amp", f"第{n}个手臂再伸远一点"))
        ev = []
        if tips:
            text, key, spk = tips[0]
            ev.append(Event(t, "form", "prone_wy", text, rep=n, level="tip", speak=spk, data=dict(rule=key)))
        elif n == 1:
            ev.append(Event(t, "praise", "prone_wy", "第一个很舒展，手臂伸直、背部收紧，漂亮！", rep=n,
                            level="praise", speak="很舒展，漂亮！"))
        seg.rep_log.append(dict(rep=n, t=round(t, 2), y_hold=round(y_dur, 2), amp=round(amp, 3),
                                tips=[x[1] for x in tips]))
        return ev

    # ---- plank --------------------------------------------------------------
    def _plank_frame(self, t, f):
        seg = self.cur
        s = seg.scratch
        ev = []
        hold = t - s["hold_t0"]
        s["sh_hist"].append((t, f.sh_y))
        while s["sh_hist"] and t - s["sh_hist"][0][0] > 2.0:
            s["sh_hist"].pop(0)
        self.plank_hist.append(f.hip_x)

        h = s["sh_hist"]
        if len(h) >= 10:
            n = len(h)
            mt = sum(p[0] for p in h) / n
            my = sum(p[1] for p in h) / n
            den = sum((p[0] - mt) ** 2 for p in h)
            s["drift"] = sum((p[0] - mt) * (p[1] - my) for p in h) / den if den > 1e-9 else 0.0
        if len(self.plank_hist) >= 15:
            xs = list(self.plank_hist)
            mx = sum(xs) / len(xs)
            s["sway"] = math.sqrt(sum((x - mx) ** 2 for x in xs) / len(xs))

        if not s["check_done"] and hold >= self.cfg["PLANK_CHECK_AT"]:
            s["check_done"] = True
            s["drift_check"] = s.get("drift", 0.0)
            s["sway_check"] = s.get("sway", 0.0)
            if s.get("drift", 0.0) > self.cfg["PLANK_SLIDE_RATE"]:
                ev.append(Event(t, "form", "plank", "身体在慢慢往前滑，收住核心，别往前蹭", level="tip",
                                speak="身体在慢慢往前滑，收住核心，别往前蹭", voice_key="coach_plank_slide",
                                data=dict(rule="slide", drift=round(s.get("drift", 0.0), 4))))
                s["last_tip"] = t
            elif s.get("sway", 0.0) > self.cfg["PLANK_SWAY"]:
                ev.append(Event(t, "form", "plank", "臀部在晃，夹紧臀肌，把身体绷成一条线", level="tip",
                                speak="臀部在晃，夹紧臀肌，把身体绷成一条线", voice_key="coach_plank_sway",
                                data=dict(rule="sway", sway=round(s.get("sway", 0.0), 4))))
                s["last_tip"] = t
            else:
                ev.append(Event(t, "praise", "plank", "姿势很稳，保持住！", level="praise",
                                speak="姿势很稳，保持住！", voice_key="coach_plank_steady"))
                s["last_tip"] = t

        ms = self.cfg["PLANK_MILESTONES"]
        while s["next_milestone"] < len(ms) and hold >= ms[s["next_milestone"]]:
            m = ms[s["next_milestone"]]
            s["next_milestone"] += 1
            sec = int(m)
            if m == 5.0:
                text, spk = "已经 5 秒了，稳住，呼吸别憋着！", "已经5秒了，稳住，呼吸别憋着！"
            elif m == 10.0:
                text, spk = "10 秒达成，太棒了！再坚持一下！", "10秒达成，太棒了！再坚持一下！"
            elif m == 15.0:
                text, spk = "15 秒了，核心真稳，继续保持！", "15秒了，核心真稳，继续保持！"
            else:
                text, spk = f"{sec} 秒了，非常棒，坚持住！", f"{sec}秒了，非常棒，坚持住！"
            ev.append(Event(t, "milestone", "plank", text, level="praise", speak=spk,
                            voice_key=f"coach_plank_{sec}s", data=dict(hold=m)))
        return ev

    # ---- helpers --------------------------------------------------------------
    def _rep_text(self, fam, n):
        return f"第 {n} 个，漂亮！" if n > 1 else "第 1 个，好样的！"

    def _on_segment_end(self, t):
        seg = self.cur
        fam, s = seg.family, seg.scratch
        ev = []
        if fam == "plank":
            hold = t - s.get("hold_t0", seg.start_t)
            seg.metrics.update(hold=round(hold, 2), drift=round(s.get("drift_check", 0.0), 4),
                               sway=round(s.get("sway_check", 0.0), 4))
            ev.append(Event(t, "segment_end", fam, f"平板支撑保持 {hold:.1f} 秒，太棒了！", level="praise",
                            speak="平板支撑完成，太棒了！", voice_key="coach_plank_done",
                            data=dict(hold=round(hold, 2))))
        elif fam == "prone_wy":
            if s.get("rep_active") and seg.phase == "y":
                y_dur = t - s["y_t0"]
                if y_dur >= 0.25:
                    seg.reps += 1
                    amp = s.get("w_tl", 0.0) - s.get("tl_min", 0.0)
                    ev.append(Event(t, "rep", fam, self._rep_text(fam, seg.reps), rep=seg.reps,
                                    voice_key=f"rep_{seg.reps}" if seg.reps <= 25 else None,
                                    data=dict(y_hold=round(y_dur, 2), amp=round(amp, 3))))
                    ev += self._wy_form(t, seg.reps, y_dur, amp)
        elif fam == "situp":
            if s.get("rep_active") and not s.get("form_done"):
                ev += self._situp_form(t, t - s.get("up_t0", t))
        elif fam == "pushup" and seg.rep_log:
            seg.metrics.update(avg_tempo=round(sum(r["tempo"] for r in seg.rep_log) / len(seg.rep_log), 2))
        if fam in ("pushup", "situp", "prone_wy") and seg.reps > 0:
            done_map = {
                "pushup": ("俯卧撑完成，干得漂亮！", "coach_pushup_done"),
                "situp": ("仰卧起坐完成，干得漂亮！", "coach_crunch_done"),
            }
            spk, vkey = done_map.get(fam, (f"{EX_SPEAK[fam]}完成，{seg.reps}个！", None))
            ev.append(Event(t, "segment_end", fam, f"{EX_NAMES[fam]}完成，共 {seg.reps} 个！", level="praise",
                            speak=spk, voice_key=vkey, data=dict(reps=seg.reps)))
        return ev

    def _session_end_event(self, t_end):
        parts = []
        for sg in self.segments:
            if sg.family == "plank":
                parts.append(f"平板支撑 {sg.metrics.get('hold', 0):.1f} 秒")
            elif sg.reps > 0:
                parts.append(f"{EX_SHORT[sg.family]} {sg.reps} 个")
        if parts:
            txt = "训练结束！本次完成：" + "，".join(parts) + "。干得漂亮，记得拉伸放松！"
        else:
            txt = "训练结束！"
        return Event(t_end, "session_end", None, txt, speak="训练结束，干得漂亮！",
                     voice_key="coach_session_end", data=dict(summary=self.summary()))

    def summary(self):
        out = []
        for sg in self.segments:
            out.append(dict(family=sg.family, name=EX_NAMES[sg.family], start=round(sg.start_t, 2),
                            end=round(sg.end_t, 2), reps=sg.reps, metrics=sg.metrics, rep_log=sg.rep_log))
        return out
