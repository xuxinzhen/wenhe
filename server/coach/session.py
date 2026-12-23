# -*- coding: utf-8 -*-
"""One live coaching session = one WebSocket connection = one exercise set.

The phone browser captures camera frames (~10-15 fps), encodes them as JPEG
and streams them over the LAN WebSocket.  The PC server decodes each frame,
runs MediaPipe Pose (BlazePose full, CPU), feeds the smoothed features into the
rule based :class:`Analyzer` and answers with the live state + coaching events
of that frame.

Only the three 居家三件套 exercises are exposed:
  pushup -> analyzer family 'pushup'   (标准俯卧撑)
  crunch -> analyzer family 'situp'    (靠墙仰卧摸腿 / 仰卧起坐)
  plank  -> analyzer family 'plank'    (前臂平板支撑)
"""
from __future__ import annotations

import threading
import time
from typing import Optional

import cv2
import numpy as np

from .analyzer import Analyzer
from .pose_engine import PoseEngine, DEFAULT_MODEL

EXERCISES = {
    "pushup": dict(expected="pushup", label="标准俯卧撑", kind="reps"),
    "crunch": dict(expected="situp", label="靠墙仰卧摸腿", kind="reps"),
    "plank": dict(expected="plank", label="标准平板支撑", kind="hold"),
}


def scaled_cfg(fps: float, expected: Optional[str] = None) -> dict:
    """Scale frame-count constants of the 30 fps reference to the live fps."""
    f = max(6.0, min(30.0, float(fps)))
    k = f / 30.0
    gap = max(8, int(round(22 * k)))
    if expected == "plank":
        # one dropped pose burst must not split a hold into two segments
        gap = max(gap, int(round(1.2 * f)))
    if expected == "situp":
        # lying / curling frames intermittently fall below the classifier
        # thresholds at 10-15 fps, so keep the sit-up set open through ~1.7 s
        # of uncertain frames instead of splitting one set into many.
        gap = max(gap, int(round(1.7 * f)))
    return dict(
        VOTE_WINDOW=max(3, int(round(5 * k))),
        OPEN_FRAMES=max(3, int(round(6 * k))),
        SWITCH_FRAMES=max(3, int(round(6 * k))),
        GAP_FRAMES=gap,
    )


class CoachSession:
    """Thread-safe single-exercise live analyzer."""

    def __init__(self, exercise: str = "pushup", model_path: str = DEFAULT_MODEL,
                 target: Optional[int] = None, scale: float = 1.0):
        if exercise not in EXERCISES:
            raise ValueError(f"unsupported exercise: {exercise}")
        self.exercise = exercise
        self.spec = EXERCISES[exercise]
        self.expected = self.spec["expected"]
        self.kind = self.spec["kind"]
        self.target = target
        self.scale = float(scale or 1.0)
        self.engine = PoseEngine(model_path)
        self._lock = threading.Lock()
        self.t0: Optional[float] = None
        self.last_t: Optional[float] = None
        self.frames = 0
        self.fps_ema = 12.0
        self.an: Optional[Analyzer] = None
        self.total_reps = 0
        self.hold_total = 0.0
        self.last_form: Optional[dict] = None
        self.last_state: dict = {}
        self.events_all: list = []
        self.closed = False
        self.pose_ms = 0.0
        self.ready = False
        self.finished = False
        # 打气：连续无事件时定期给一句鼓励（由客户端按 target 进度触发即可）

    # ------------------------------------------------------------------ core
    def set_scale(self, scale: float):
        """Camera focal multiplier from the client (0.6 = ultra-wide)."""
        with self._lock:
            self.scale = float(scale or 1.0)
            if self.an is not None:
                self.an.set_scale(self.scale)

    def reset(self):
        """Reset analyzer counters & segments (e.g., framing -> active) while keeping MediaPipe warm."""
        with self._lock:
            self.t0 = None
            self.last_t = None
            self.an = None
            self.total_reps = 0
            self.hold_total = 0.0
            self.last_form = None
            self.last_state = {}
            self.events_all = []
            self.ready = False
            self.finished = False

    def _ensure_analyzer(self):
        if self.an is None:
            self.an = Analyzer(cfg=scaled_cfg(self.fps_ema, self.expected), fps=self.fps_ema,
                               expected=self.expected, scale=self.scale)
        else:
            self.an.cfg.update(scaled_cfg(self.fps_ema, self.expected))
            self.an.fps = self.fps_ema
            self.an.set_scale(self.scale)

    def process(self, data: bytes) -> dict:
        with self._lock:
            if self.closed:
                return {"type": "error", "message": "session closed"}
            bgr = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
            now = time.monotonic()
            if self.t0 is None:
                self.t0 = now
            if bgr is None:
                return {"type": "error", "message": "bad frame"}
            if self.last_t is not None:
                dt = now - self.last_t
                if 0.008 <= dt <= 1.0:
                    inst = 1.0 / dt
                    self.fps_ema = self.fps_ema * 0.9 + inst * 0.1
            self.last_t = now
            self.frames += 1
            t = now - self.t0
            self._ensure_analyzer()
            p0 = time.perf_counter()
            pose = self.engine.detect(bgr, t)
            self.pose_ms = self.pose_ms * 0.85 + (time.perf_counter() - p0) * 1000 * 0.15
            ev = self.an.update(t, pose)
            return self._build_state(t, pose, ev)

    def _build_state(self, t: float, pose, ev) -> dict:
        out_events = []
        for e in ev:
            d = e.as_dict()
            if e.kind == "rep":
                self.total_reps += 1
                d["rep_total"] = self.total_reps
            if e.kind == "segment_end" and e.ex is not None and "hold" in (e.data or {}):
                self.hold_total += float(e.data.get("hold", 0.0))
            if e.kind in ("form", "praise", "milestone"):
                self.last_form = dict(text=e.text, speak=e.speak or e.text,
                                      level=e.level, kind=e.kind, t=round(t, 2))
            out_events.append(d)
        self.events_all.extend(out_events)

        seg = self.an.cur if self.an else None
        phase = seg.phase if seg else None
        if seg is not None and seg.family == "plank":
            hold = self.hold_total + max(0.0, t - seg.scratch.get("hold_t0", t))
        else:
            hold = self.hold_total
        self.ready = seg is not None
        state = dict(
            type="state",
            t=round(t, 2),
            exercise=self.exercise,
            kind=self.kind,
            ok=bool(pose.ok),
            ready=bool(seg is not None),
            phase=phase,
            reps=self.total_reps,
            hold=round(hold, 2),
            target=self.target,
            form=self.last_form,
            metrics=self._metrics(t, seg),
            events=out_events,
            fps=round(self.fps_ema, 1),
            pose_ms=round(self.pose_ms, 1),
            frames=self.frames,
        )
        self.last_state = state
        return state

    def _metrics(self, t: float, seg) -> dict:
        if seg is None:
            return {}
        fam, s = seg.family, seg.scratch
        if fam == "pushup":
            if seg.phase == "down":
                return dict(depth=round(s.get("depth", 0.0), 3),
                            tempo=round(t - s.get("prev_up_t0", t), 1))
            last = seg.rep_log[-1] if seg.rep_log else None
            return dict(depth=last["depth"], lock_elb=last["lock_elb"],
                        sym=last["sym"], tempo=last["tempo"]) if last else {}
        if fam == "situp":
            if s.get("rep_active"):
                return dict(amp=round(s.get("peak_amp", 0.0), 3),
                            up_dur=round(t - s.get("up_t0", t), 1))
            last = seg.rep_log[-1] if seg.rep_log else None
            return dict(amp=last["amp"], up_dur=last["up_dur"]) if last else {}
        if fam == "plank":
            drift = s.get("drift", 0.0)
            sway = s.get("sway", 0.0)
            steady = (drift <= self.an.cfg["PLANK_SLIDE_RATE"]
                      and sway <= self.an.cfg["PLANK_SWAY"])
            return dict(drift=round(drift, 4), sway=round(sway, 3),
                        steady=bool(steady), checked=bool(s.get("check_done")))
        return {}

    def finish(self) -> dict:
        """Flush open segment and return the set summary."""
        with self._lock:
            if self.closed:
                return {"type": "summary", **self.summary()}
            t = 0.0 if self.t0 is None else time.monotonic() - self.t0
            ev = []
            if self.an is not None:
                ev = self.an.finish(t)
                for e in ev:
                    d = e.as_dict()
                    if e.kind == "rep":
                        self.total_reps += 1
                        d["rep_total"] = self.total_reps
                    if e.kind == "segment_end" and e.ex is not None and "hold" in (e.data or {}):
                        self.hold_total += float(e.data.get("hold", 0.0))
                    self.events_all.append(d)
            self.closed = True
            self.engine.close()
            return {"type": "summary", "events": ev and [e.as_dict() for e in ev],
                    **self.summary()}

    def summary(self) -> dict:
        hold = self.hold_total
        if not self.closed and self.an is not None and self.an.cur is not None \
                and self.an.cur.family == "plank" and self.t0 is not None:
            hold += max(0.0, (time.monotonic() - self.t0) - self.an.cur.scratch.get("hold_t0", 0.0))
        return dict(
            exercise=self.exercise,
            kind=self.kind,
            reps=self.total_reps,
            hold=round(hold, 2),
            frames=self.frames,
            duration=round(self.last_state.get("t", 0.0), 2),
            events=self.events_all,
            segments=[sg.as_dict() for sg in (self.an.segments if self.an else [])],
        )

    def close(self):
        with self._lock:
            if not self.closed:
                self.closed = True
                try:
                    self.engine.close()
                except Exception:
                    pass
