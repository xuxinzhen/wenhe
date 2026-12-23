# -*- coding: utf-8 -*-
"""Pose feature extraction for the WenHe real-time coach.

Converts MediaPipe 33-point landmarks into a small set of viewpoint-robust
features used by the exercise state machines:

  * shoulder / hip centres and torso image length (tl)
  * dy = sh_y - hip_y  (sign tells whether head is nearer or farther than hips)
  * elbow angles, arm extension (shoulder->wrist / tl)
  * wrist visibility (hands are the first thing to get occluded in a top view)

All coordinates are normalised image coordinates (0..1, y grows downward).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Optional

# ---- MediaPipe Pose landmark indices -------------------------------------
NOSE = 0
L_EAR, R_EAR = 7, 8
L_SH, R_SH = 11, 12
L_EL, R_EL = 13, 14
L_WR, R_WR = 15, 16
L_HIP, R_HIP = 23, 24
L_KN, R_KN = 25, 26
L_AN, R_AN = 27, 28

# Skeleton connections used for drawing (subset of the 33-point topology)
SKELETON_EDGES = [
    (L_SH, R_SH), (L_SH, L_EL), (L_EL, L_WR), (R_SH, R_EL), (R_EL, R_WR),
    (L_SH, L_HIP), (R_SH, R_HIP), (L_HIP, R_HIP),
    (L_HIP, L_KN), (L_KN, L_AN), (R_HIP, R_KN), (R_KN, R_AN),
]


@dataclass
class PoseFrame:
    """Smoothed, derived features of one video frame."""
    t: float = 0.0
    ok: bool = False                 # a pose was detected in this frame
    # raw landmarks kept for drawing: list[(x, y, visibility)] * 33
    pts: Optional[list] = None
    # smoothed features -----------------------------------------------------
    sh_x: float = 0.5
    sh_y: float = 0.5
    hip_x: float = 0.5
    hip_y: float = 0.5
    kn_y: float = 0.0
    an_y: float = 0.0
    tl: float = 0.0                  # torso image length
    dy: float = 0.0                  # sh_y - hip_y
    elb: float = 0.0                 # mean elbow angle (deg)
    elb_l: float = 0.0
    elb_r: float = 0.0
    arm: float = 0.0                 # mean (shoulder->wrist) / tl
    arm_l: float = 0.0
    arm_r: float = 0.0
    wr_vis: float = 0.0              # min visibility of the two wrists
    sh_vis: float = 0.0
    hip_vis: float = 0.0
    an_vis: float = 0.0
    sh_y_l: float = 0.0
    sh_y_r: float = 0.0
    sh_dy_lr: float = 0.0            # |left - right shoulder y| (symmetry)
    sh_w: float = 0.0                # shoulder width in height units (body-scale proxy)
    vis: float = 0.0                 # overall mean visibility


def _angle(a, b, c) -> float:
    """Angle at b (degrees) for points a-b-c."""
    v1 = (a[0] - b[0], a[1] - b[1])
    v2 = (c[0] - b[0], c[1] - b[1])
    n1 = math.hypot(*v1)
    n2 = math.hypot(*v2)
    if n1 < 1e-6 or n2 < 1e-6:
        return 0.0
    c_ = (v1[0] * v2[0] + v1[1] * v2[1]) / (n1 * n2)
    return math.degrees(math.acos(max(-1.0, min(1.0, c_))))


def raw_features(pts, aspect: float = 0.5625) -> dict:
    """Compute unsmoothed features from 33 landmarks [(x, y, vis)].

    ``aspect`` = frame width / height; used to put x distances into the same
    (height-normalised) units as y so body-scale estimates are isotropic.
    """
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    vis = [p[2] for p in pts]

    sh_x = (xs[L_SH] + xs[R_SH]) / 2.0
    sh_y = (ys[L_SH] + ys[R_SH]) / 2.0
    hip_x = (xs[L_HIP] + xs[R_HIP]) / 2.0
    hip_y = (ys[L_HIP] + ys[R_HIP]) / 2.0
    tl = max(math.hypot(sh_x - hip_x, sh_y - hip_y), 1e-3)

    elb_l = _angle((xs[L_SH], ys[L_SH]), (xs[L_EL], ys[L_EL]), (xs[L_WR], ys[L_WR]))
    elb_r = _angle((xs[R_SH], ys[R_SH]), (xs[R_EL], ys[R_EL]), (xs[R_WR], ys[R_WR]))
    arm_l = math.hypot(xs[L_SH] - xs[L_WR], ys[L_SH] - ys[L_WR]) / tl
    arm_r = math.hypot(xs[R_SH] - xs[R_WR], ys[R_SH] - ys[R_WR]) / tl

    return dict(
        sh_x=sh_x, sh_y=sh_y, hip_x=hip_x, hip_y=hip_y,
        kn_y=(ys[L_KN] + ys[R_KN]) / 2.0,
        an_y=(ys[L_AN] + ys[R_AN]) / 2.0,
        tl=tl, dy=sh_y - hip_y,
        elb=(elb_l + elb_r) / 2.0, elb_l=elb_l, elb_r=elb_r,
        arm=(arm_l + arm_r) / 2.0, arm_l=arm_l, arm_r=arm_r,
        wr_vis=min(vis[L_WR], vis[R_WR]),
        sh_vis=min(vis[L_SH], vis[R_SH]),
        hip_vis=min(vis[L_HIP], vis[R_HIP]),
        an_vis=min(vis[L_AN], vis[R_AN]),
        sh_y_l=ys[L_SH], sh_y_r=ys[R_SH],
        sh_dy_lr=abs(ys[L_SH] - ys[R_SH]),
        sh_w=math.hypot((xs[L_SH] - xs[R_SH]) * aspect, ys[L_SH] - ys[R_SH]),
        vis=sum(vis) / len(vis),
    )


class FeatureSmoother:
    """Exponential moving average over the derived features.

    Landmark jitter from a single model pass is the main source of false
    rep triggers, a light EMA (alpha~0.4) removes it without adding visible
    lag (about 1-2 frames at 30 fps).
    """

    KEYS = ("sh_x", "sh_y", "hip_x", "hip_y", "kn_y", "an_y", "tl", "dy",
            "elb", "elb_l", "elb_r", "arm", "arm_l", "arm_r",
            "wr_vis", "sh_vis", "hip_vis", "an_vis", "sh_y_l", "sh_y_r",
            "sh_dy_lr", "sh_w", "vis")

    def __init__(self, alpha: float = 0.45):
        self.alpha = alpha
        self.state: dict = {}

    def reset(self):
        self.state = {}

    def update(self, raw: dict) -> dict:
        a = self.alpha
        out = {}
        for k in self.KEYS:
            v = raw[k]
            if k in self.state:
                out[k] = a * v + (1 - a) * self.state[k]
            else:
                out[k] = v
            self.state[k] = out[k]
        return out
