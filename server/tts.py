# -*- coding: utf-8 -*-
"""Offline TTS for dynamic coaching sentences (Windows SAPI, Microsoft Huihui).

Why a server-side TTS instead of browser speechSynthesis: Android WebView has
no usable speech synthesis voices, while the PC (the server) does.  Clips are
synthesised once, trimmed and cached under ``server/tts_cache`` and then served
as ordinary WAV files over the LAN, so the phone only needs to play audio.

A fresh pyttsx3 engine is created for every sentence on purpose: reusing one
engine for several save_to_file() calls crashes SAPI on this platform.
"""
from __future__ import annotations

import hashlib
import os
import queue
import sys
import threading
import wave
from typing import Optional

import numpy as np

CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tts_cache")

PREWARM = [
    "俯卧撑开始！", "仰卧起坐开始！", "平板支撑开始，收紧核心！",
    "很标准，漂亮！", "第一个很到位，漂亮！", "姿势很稳，保持住！",
    "5秒了，稳住！", "10秒达成，太棒了！", "15秒了，继续保持！",
    "30秒了，坚持住！", "45秒了，坚持住！", "60秒了，坚持住！",
    "身体往前滑了，收住核心", "臀部在晃，夹紧臀肌",
    "加油，坚持住！", "太棒了，完成这一组！", "再来一个，你可以的！",
    "慢一点，控制节奏", "再低一点，胸口贴地", "推直手臂，顶端锁住",
    "用腹部发力，卷起来", "起身再高一点", "两侧发力不均",
]


def _trim_wav(path: str, thresh_db: float = -38.0, pad: float = 0.04):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        sw = w.getsampwidth()
        raw = w.readframes(w.getnframes())
    if sw != 2:
        return
    pcm = np.frombuffer(raw, dtype=np.int16).copy()
    if ch > 1:
        pcm = pcm.reshape(-1, ch).mean(axis=1).astype(np.int16)
    win = int(sr * 0.02)
    if len(pcm) <= win * 2:
        return
    n = len(pcm) // win
    frames = pcm[:n * win].reshape(n, win).astype(np.float32) / 32768.0
    rms = np.sqrt((frames ** 2).mean(axis=1))
    idx = np.where(rms > 10 ** (thresh_db / 20.0))[0]
    if len(idx) == 0:
        return
    s0 = max(0, idx[0] * win - int(pad * sr))
    s1 = min(len(pcm), (idx[-1] + 1) * win + int(pad * sr))
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm[s0:s1].tobytes())


class TtsService:
    def __init__(self, cache_dir: str = CACHE_DIR):
        self.cache_dir = cache_dir
        os.makedirs(cache_dir, exist_ok=True)
        self.enabled = sys.platform == "win32"
        self._q: "queue.Queue" = queue.Queue()
        self._events: dict = {}
        self._lock = threading.Lock()
        self._thread = threading.Thread(target=self._worker, daemon=True)
        self._thread.start()

    @staticmethod
    def key(text: str) -> str:
        return hashlib.sha1(text.encode("utf-8")).hexdigest()[:16]

    def path_for(self, text: str) -> str:
        return os.path.join(self.cache_dir, f"tts_{self.key(text)}.wav")

    def cached(self, text: str) -> Optional[str]:
        p = self.path_for(text)
        return p if os.path.exists(p) and os.path.getsize(p) > 800 else None

    def _synth_raw(self, text: str, dst: str) -> bool:
        try:
            import pythoncom
            pythoncom.CoInitialize()
        except Exception:
            pass
        try:
            import pyttsx3
            eng = pyttsx3.init("sapi5")
            for v in eng.getProperty("voices"):
                if "zh" in v.id.lower() or "huihui" in v.name.lower() or "chinese" in v.name.lower():
                    eng.setProperty("voice", v.id)
                    break
            eng.setProperty("rate", 210)
            eng.setProperty("volume", 1.0)
            eng.save_to_file(text, dst)
            eng.runAndWait()
            del eng
        except Exception:
            return False
        return os.path.exists(dst) and os.path.getsize(dst) > 1000

    def _worker(self):
        while True:
            text, ev = self._q.get()
            try:
                if not self.enabled:
                    pass
                elif self.cached(text):
                    pass
                else:
                    tmp = self.path_for(text) + ".tmp.wav"
                    if self._synth_raw(text, tmp):
                        try:
                            _trim_wav(tmp)
                        except Exception:
                            pass
                        os.replace(tmp, self.path_for(text))
            except Exception:
                pass
            finally:
                ev.set()

    def ensure(self, text: str, timeout: float = 10.0) -> Optional[str]:
        """Return cached wav path, synthesising on demand (blocking)."""
        p = self.cached(text)
        if p:
            return p
        ev = threading.Event()
        self._q.put((text, ev))
        ev.wait(timeout)
        return self.cached(text)

    def prewarm(self):
        for t in PREWARM:
            if not self.cached(t):
                ev = threading.Event()
                self._q.put((t, ev))
                ev.wait(15)


tts = TtsService()
