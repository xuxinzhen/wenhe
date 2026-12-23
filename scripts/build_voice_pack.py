#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Build the local synthetic voice pack (Windows SAPI / Microsoft Huihui).

Reads the single source of truth ``src/data/voice_scripts.json`` and
synthesises every clip into ``public/voices/local-sapi/<id>.wav`` (trimmed of
leading/trailing silence + peak normalised), then writes ``manifest.json`` and
the human-readable script ``docs/VOICE_SCRIPT.md``.

Usage (from repo root):
    python scripts/build_voice_pack.py                 # build missing clips
    python scripts/build_voice_pack.py --force         # rebuild all
    python scripts/build_voice_pack.py --only coach_plank_10s,coach_plank_15s
    python scripts/build_voice_pack.py --rate 190      # slower, calmer voice

Later, when a GPU TTS (e.g. CosyVoice / GPT-SoVITS / IndexTTS / Fish Speech)
is available, generate a human-sounding pack from the same JSON: one file per
clip named ``<id>.wav`` (or ``.mp3``), then either replace the files in
``public/voices/local-sapi/`` (keep the ids) or zip/import them through the
app's「导入自定义语音包」.
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import sys
import wave

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from server.tts import _trim_wav  # noqa: E402

SCRIPT_JSON = os.path.join(ROOT, "src", "data", "voice_scripts.json")
OUT_DIR = os.path.join(ROOT, "public", "voices", "local-sapi")
DOC_MD = os.path.join(ROOT, "docs", "VOICE_SCRIPT.md")

PACK_META = {
    "id": "local-sapi",
    "name": "本地合成 · 系统女声（体验版）",
    "shortName": "本地合成",
    "persona": "Windows 本地 SAPI 合成（Microsoft Huihui），覆盖全部台词：开场/报数/视频陪练纠姿打气/平板里程碑/通关",
}


def _synth_raw(text: str, dst: str, rate: int, volume: float) -> tuple[bool, str]:
    """Synthesise one sentence with a fresh SAPI engine (reusing one crashes)."""
    try:
        import pythoncom
        pythoncom.CoInitialize()
    except Exception:
        pass
    try:
        import pyttsx3
        eng = pyttsx3.init("sapi5")
        voice_name = ""
        for v in eng.getProperty("voices"):
            vid = (v.id or "").lower()
            vname = (v.name or "").lower()
            if "zh" in vid or "huihui" in vname or "chinese" in vname:
                eng.setProperty("voice", v.id)
                voice_name = v.name
                break
        eng.setProperty("rate", rate)
        eng.setProperty("volume", 1.0)
        eng.save_to_file(text, dst)
        eng.runAndWait()
        del eng
        return True, voice_name
    except Exception as e:  # pragma: no cover - platform dependent
        return False, str(e)


def _normalise(path: str, target_peak: float = 0.89) -> float:
    """Peak-normalise a mono 16-bit wav in place; returns duration in seconds."""
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        ch = w.getnchannels()
        sw = w.getsampwidth()
        raw = w.readframes(w.getnframes())
    if sw != 2:
        return 0.0
    pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
    if ch > 1:
        pcm = pcm.reshape(-1, ch).mean(axis=1)
    peak = float(np.max(np.abs(pcm))) if len(pcm) else 0.0
    if peak > 1.0:
        pcm = pcm * (target_peak * 32767.0 / peak)
    out = np.clip(pcm, -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(out.tobytes())
    return len(out) / float(sr)


def _wav_info(path: str) -> tuple[float, int]:
    with wave.open(path, "rb") as w:
        return w.getnframes() / float(w.getframerate()), w.getframerate()


def build_doc(clips: list[dict], path: str):
    lines = []
    lines.append("# 稳核语音台词清单（VOICE_SCRIPT）\n")
    lines.append(
        "> 本文件由 `scripts/build_voice_pack.py` 根据 `src/data/voice_scripts.json` 自动生成，"
        "是本地合成语音与后续「显卡生成真人语音」共用的唯一台词清单。\n"
    )
    lines.append(f"- 总条数：**{len(clips)}** 条（核心流程 {sum(1 for c in clips if c.get('group') == 'core')} 条 · "
                 f"视频陪练固定提示 {sum(1 for c in clips if c.get('group') == 'coach')} 条 · "
                 f"报数 {sum(1 for c in clips if c.get('group') == 'rep')} 条）")
    lines.append("- 命名规则：音频文件名 = `<id>.wav`（或 `.mp3`），如 `coach_pushup_deep.wav`；导入自定义语音包时按文件名（不含扩展名）自动匹配。")
    lines.append("- 视频陪练中带数字的实时提示（第 N 个、保持 N 秒）已全部拆成固定短句 + 报数 `rep_N`，真人录音无需逐条重录。")
    lines.append("")
    groups = [
        ("core", "一、核心流程台词（语音跟练 / 视频陪练共用）"),
        ("coach", "二、视频陪练固定提示（纠姿 / 打气 / 里程碑 / 完成）"),
        ("rep", "三、报数 1–25"),
    ]
    for gid, title in groups:
        lines.append(f"## {title}\n")
        lines.append("| # | id | 场景 | 建议语气 | 台词 |")
        lines.append("|---|---|---|---|---|")
        for i, c in enumerate([x for x in clips if x.get("group") == gid], 1):
            text = str(c["text"]).replace("|", "\\|")
            lines.append(f"| {i} | `{c['id']}` | {c.get('scene', '')} | {c.get('emotion', '')} | {text} |")
        lines.append("")
    lines.append("## 四、后续用显卡生成真人语音（替换方式）\n")
    lines.append("1. 以上表 `id` 为文件名批量生成（推荐 24kHz 单声道 wav/mp3，短句 1–3 秒，保持语气自然不拖长）。")
    lines.append("2. 方式 A：把同名文件放入 `public/voices/<新包名>/`，在 `src/data/voicePacks.ts` 的 `BUILTIN_VOICE_PACKS` 加一条内置包并设为 `DEFAULT_VOICE_PACK_ID`。")
    lines.append("3. 方式 B：直接把生成的音频文件在 App「语音资源包 → 导入自定义语音包」多选导入，按文件名自动匹配并即时切换（无需重新打包）。")
    lines.append("4. 方式 C：直接覆盖 `public/voices/local-sapi/<id>.wav`（把 `ext` 改为 `mp3` 若用 mp3），重建前端 `npm run build` 即可。")
    lines.append("")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build local SAPI voice pack")
    ap.add_argument("--out", default=OUT_DIR, help="output directory for wav clips")
    ap.add_argument("--rate", type=int, default=205, help="SAPI speech rate (default 205)")
    ap.add_argument("--only", default="", help="comma separated clip ids to (re)build")
    ap.add_argument("--force", action="store_true", help="rebuild clips even if the file exists")
    ap.add_argument("--no-doc", action="store_true", help="skip writing docs/VOICE_SCRIPT.md")
    ap.add_argument("--doc", default=DOC_MD)
    args = ap.parse_args(argv)

    with open(SCRIPT_JSON, encoding="utf-8") as f:
        data = json.load(f)
    clips: list[dict] = data["clips"]
    only = {x.strip() for x in args.only.split(",") if x.strip()}
    os.makedirs(args.out, exist_ok=True)

    t0 = datetime.datetime.now()
    built, skipped, failed = 0, 0, []
    voice_name = ""
    manifest_clips = []
    for idx, c in enumerate(clips, 1):
        cid = c["id"]
        dst = os.path.join(args.out, f"{cid}.wav")
        if only and cid not in only:
            pass
        elif os.path.exists(dst) and os.path.getsize(dst) > 1000 and not args.force:
            skipped += 1
        else:
            tmp = dst + ".tmp.wav"
            ok, vn = _synth_raw(str(c["text"]), tmp, args.rate, 1.0)
            if ok and os.path.exists(tmp) and os.path.getsize(tmp) > 800:
                try:
                    _trim_wav(tmp)
                except Exception:
                    pass
                try:
                    dur = _normalise(tmp)
                except Exception:
                    dur = 0.0
                os.replace(tmp, dst)
                built += 1
                voice_name = voice_name or vn
                print(f"[{idx:02d}/{len(clips)}] {cid}.wav  {dur:.2f}s  «{c['text'][:22]}»", flush=True)
            else:
                failed.append(cid)
                print(f"[{idx:02d}/{len(clips)}] FAILED {cid}: {vn}", flush=True)
                try:
                    if os.path.exists(tmp):
                        os.remove(tmp)
                except Exception:
                    pass
        if os.path.exists(dst) and os.path.getsize(dst) > 1000:
            try:
                dur, sr = _wav_info(dst)
            except Exception:
                dur, sr = 0.0, 0
            manifest_clips.append(dict(id=cid, file=f"{cid}.wav", text=c["text"],
                                       duration=round(dur, 2), sample_rate=sr))

    # only rewrite manifest when the full set is present (or --only was used)
    if len(manifest_clips) == len(clips) or only:
        manifest = dict(PACK_META)
        manifest.update(
            version="1.0",
            generator=f"Windows SAPI5 · {voice_name or 'Microsoft Huihui'} (rate={args.rate}) + silence trim + peak normalize",
            clipCount=len(manifest_clips),
            totalClips=len(clips),
            createdAt=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            files=[m["file"] for m in manifest_clips],
            clips=manifest_clips,
        )
        with open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8") as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
    if not args.no_doc:
        build_doc(clips, args.doc)
        print(f"[doc] {args.doc}")

    elapsed = (datetime.datetime.now() - t0).total_seconds()
    print(f"[done] built={built} skipped={skipped} failed={len(failed)} elapsed={elapsed:.1f}s -> {args.out}")
    if failed:
        print("failed ids:", ",".join(failed))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
