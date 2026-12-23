# -*- coding: utf-8 -*-
"""MediaPipe Pose Landmarker wrapper (CPU, VIDEO running mode).

Uses the BlazePose GHUM "full" model (9.4 MB, ~18 ms/frame on a Ryzen 7
6800H CPU -> 50+ fps).  The same class drives video files and webcams; the
only difference is the timestamp source.
"""
from __future__ import annotations

import os
import time
from typing import Optional

import numpy as np
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

from .features import PoseFrame, raw_features, FeatureSmoother

DEFAULT_MODEL = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                             "models", "pose_landmarker_full.task")


class PoseEngine:
    def __init__(self, model_path: str = DEFAULT_MODEL, smooth_alpha: float = 0.45,
                 min_det: float = 0.30, min_pres: float = 0.30, min_track: float = 0.30):
        if not os.path.exists(model_path):
            raise FileNotFoundError(
                f"找不到姿态模型: {model_path}\n"
                "请下载 pose_landmarker_full.task 放到 models/ 目录，或检查 --model 参数。")
        opts = vision.PoseLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=model_path),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=1,
            min_pose_detection_confidence=min_det,
            min_pose_presence_confidence=min_pres,
            min_tracking_confidence=min_track,
            output_segmentation_masks=False,
        )
        self.landmarker = vision.PoseLandmarker.create_from_options(opts)
        self.smoother = FeatureSmoother(smooth_alpha)

    def detect(self, bgr: np.ndarray, t: float) -> PoseFrame:
        """Run one frame. ``t`` is the stream timestamp in seconds (monotonic)."""
        rgb = np.ascontiguousarray(bgr[:, :, ::-1])
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        res = self.landmarker.detect_for_video(mp_img, int(t * 1000))
        f = PoseFrame(t=t)
        if res.pose_landmarks:
            lms = res.pose_landmarks[0]
            pts = [(float(p.x), float(p.y), float(p.visibility)) for p in lms]
            raw = raw_features(pts, aspect=(bgr.shape[1] / max(1, bgr.shape[0])))
            sm = self.smoother.update(raw)
            f.ok = True
            f.pts = pts
            for k, v in sm.items():
                setattr(f, k, v)
        return f

    def close(self):
        try:
            self.landmarker.close()
        except Exception:
            pass
