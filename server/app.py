# -*- coding: utf-8 -*-
"""WenHe local server — FastAPI app.

One process on the home PC does everything:
  * serves the built web app (dist/)            -> plain HTML at http(s)://<PC>:8787
  * phone-number identity + per-user state API  -> /api/auth/login, /api/state
  * live video coaching over WebSocket          -> /ws/coach (frames -> pose -> events)
  * offline TTS for dynamic coaching lines      -> /api/tts?text=...
"""
from __future__ import annotations

import asyncio
import json
import os
import threading
import time
from typing import Optional

from fastapi import FastAPI, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import __version__, netinfo
from .auth import make_token, mask_phone, normalize_phone, verify_token
from .certs import CA_CERT
from .coach.session import EXERCISES, CoachSession
from .store import store
from .tts import tts

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST_DIR = os.environ.get("WENHE_DIST_DIR", os.path.join(ROOT, "dist"))
MODEL_PATH = os.path.join(ROOT, "server", "models", "pose_landmarker_full.task")


def _https_urls(port: int) -> list[str]:
    """Phone-reachable HTTPS URLs, Tailscale (IP + MagicDNS) first, then LAN."""
    ts = netinfo.tailscale_info()
    hosts: list[str] = []
    if ts.get("dns_name"):
        hosts.append(ts["dns_name"])
    for ip in netinfo.all_ips():
        if ip not in hosts:
            hosts.append(ip)
    return [f"https://{h}:{port}" for h in hosts]

app = FastAPI(title="WenHe Home Coach Server", version=__version__)
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_credentials=False,
    allow_methods=["*"], allow_headers=["*"],
)


@app.middleware("http")
async def _no_cache_shell(request: Request, call_next):
    """Never let the phone cache the HTML shell / service worker:
    hashed assets under /assets stay immutable, but index.html + sw.js must
    always be revalidated so a rebuilt frontend reaches the phone right away."""
    resp = await call_next(request)
    p = request.url.path
    if p in ("/", "/index.html", "/sw.js", "/manifest.webmanifest", "/registerSW.js") or p.startswith("/registerSW"):
        resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        resp.headers["Pragma"] = "no-cache"
        resp.headers["Expires"] = "0"
    return resp


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def _phone_from_auth(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    token = authorization[7:].strip() if authorization.lower().startswith("bearer ") else authorization.strip()
    return verify_token(token)


def _require_phone(authorization: Optional[str]) -> str:
    phone = _phone_from_auth(authorization)
    if not phone or not store.get_user(phone):
        raise HTTPException(status_code=401, detail="登录已失效，请重新输入手机号登录")
    return phone


class LoginBody(BaseModel):
    phone: str


class StateBody(BaseModel):
    state: dict


# --------------------------------------------------------------------------
# health / auth
# --------------------------------------------------------------------------
@app.get("/api/health")
def health(request: Request):
    https_port = int(os.environ.get("WENHE_HTTPS_PORT", "8787"))
    http_port = int(os.environ.get("WENHE_HTTP_PORT", "8788"))
    ts = netinfo.tailscale_info()
    urls = _https_urls(https_port)
    ts_urls = [u for u in urls if "ts.net" in u or netinfo.is_tailscale_ip(u.split("//", 1)[1].split(":")[0])]
    return {
        "ok": True, "name": "wenhe-server", "version": __version__,
        "model": "mediapipe/pose_landmarker_full (BlazePose GHUM)",
        "tts": bool(tts.enabled), "time": int(time.time() * 1000),
        "lan_ips": netinfo.all_ips(), "https_urls": urls,
        "primary_url": (ts_urls or urls or [None])[0],
        "tailscale": ts, "tailscale_urls": ts_urls,
        "http_local": f"http://localhost:{http_port}",
        "ca_cert": "/api/certs/wenhe-ca.crt",
        "exercises": {k: dict(label=v["label"], kind=v["kind"]) for k, v in EXERCISES.items()},
        "stats": store.stats(),
        "dist_ready": os.path.exists(os.path.join(DIST_DIR, "index.html")),
    }


@app.get("/api/certs/wenhe-ca.crt")
def ca_cert():
    if not os.path.exists(CA_CERT):
        raise HTTPException(404, "CA not generated yet")
    return FileResponse(CA_CERT, media_type="application/x-x509-ca-cert",
                        filename="wenhe-ca.crt")


@app.post("/api/auth/login")
def login(body: LoginBody):
    try:
        phone = normalize_phone(body.phone)
    except ValueError as e:
        raise HTTPException(400, str(e))
    user = store.login(phone)
    token = make_token(phone)
    return {
        "ok": True, "token": token, "phone": phone, "masked": mask_phone(phone),
        "is_new": user["is_new"], "user": user,
    }


@app.get("/api/me")
def me(authorization: Optional[str] = Header(default=None)):
    phone = _require_phone(authorization)
    user = store.get_user(phone) or {}
    state = store.get_state(phone)
    sessions = store.list_coach_sessions(phone, limit=50)
    return {
        "ok": True, "phone": phone, "masked": mask_phone(phone), "user": user,
        "has_state": state is not None, "state_updated_at": state["updated_at"] if state else None,
        "coach_sessions": sessions,
    }


# --------------------------------------------------------------------------
# per-user app state
# --------------------------------------------------------------------------
@app.get("/api/state")
def get_state(authorization: Optional[str] = Header(default=None)):
    phone = _require_phone(authorization)
    data = store.get_state(phone)
    if data is None:
        return {"ok": True, "state": None, "updated_at": None}
    return {"ok": True, "state": data["state"], "updated_at": data["updated_at"]}


@app.put("/api/state")
def put_state(body: StateBody, authorization: Optional[str] = Header(default=None)):
    phone = _require_phone(authorization)
    raw = json.dumps(body.state, ensure_ascii=False)
    if len(raw.encode("utf-8")) > 4 * 1024 * 1024:
        raise HTTPException(413, "state too large")
    ts = store.put_state(phone, body.state)
    return {"ok": True, "updated_at": ts}


@app.get("/api/coach/sessions")
def coach_sessions(authorization: Optional[str] = Header(default=None)):
    phone = _require_phone(authorization)
    return {"ok": True, "sessions": store.list_coach_sessions(phone, limit=50)}


# --------------------------------------------------------------------------
# TTS (audio element cannot send headers -> no auth, content is just coach lines)
# --------------------------------------------------------------------------
@app.get("/api/tts")
def get_tts(text: str = Query(..., min_length=1, max_length=120)):
    p = tts.ensure(text.strip())
    if not p:
        raise HTTPException(503, "TTS unavailable")
    return FileResponse(p, media_type="audio/wav",
                        headers={"Cache-Control": "public, max-age=604800, immutable"})


# --------------------------------------------------------------------------
# live video coaching websocket
# --------------------------------------------------------------------------
@app.websocket("/ws/coach")
async def ws_coach(ws: WebSocket, token: str = Query(default=""),
                   exercise: str = Query(default="pushup"),
                   target: Optional[int] = Query(default=None),
                   scale: float = Query(default=1.0)):
    phone = verify_token(token)
    if not phone:
        await ws.close(code=4401)
        return
    if exercise not in EXERCISES:
        await ws.close(code=4400)
        return
    await ws.accept()
    started_ms = int(time.time() * 1000)
    try:
        session = await run_in_threadpool(CoachSession, exercise, MODEL_PATH, target, scale)
    except Exception as e:  # model missing / mediapipe failure
        await ws.send_json({"type": "error", "message": f"coach engine init failed: {e}"})
        await ws.close(code=1011)
        return

    await ws.send_json({"type": "ready", "exercise": exercise, "label": session.spec["label"],
                        "kind": session.kind, "fps_hint": 12})

    try:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            data = msg.get("bytes")
            if data is not None:
                if len(data) < 100:
                    continue
                try:
                    state = await run_in_threadpool(session.process, data)
                except Exception as e:
                    state = {"type": "error", "message": str(e)}
                await ws.send_text(json.dumps(state, ensure_ascii=False))
                continue
            text = msg.get("text")
            if text:
                try:
                    cmd = json.loads(text)
                except Exception:
                    continue
                action = cmd.get("action")
                if action == "finish":
                    summary = await run_in_threadpool(session.finish)
                    await ws.send_text(json.dumps(summary, ensure_ascii=False, default=_json_default))
                    try:
                        store.add_coach_session(
                            phone, exercise, summary.get("reps", 0), summary.get("hold", 0.0),
                            summary.get("frames", 0), started_ms, int(time.time() * 1000), summary)
                    except Exception:
                        pass
                    break
                if action == "scale":
                    try:
                        val = float(cmd.get("value", 1.0))
                    except Exception:
                        val = 1.0
                    await run_in_threadpool(session.set_scale, val)
                    continue
                if action == "reset":
                    await run_in_threadpool(session.reset)
                    started_ms = int(time.time() * 1000)
                    await ws.send_json({"type": "reset_ok"})
                    continue
                if action == "ping":
                    await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        try:
            summary = await run_in_threadpool(session.close)
        except Exception:
            pass
        try:
            await ws.close()
        except Exception:
            pass


def _json_default(o):
    try:
        return float(o)
    except Exception:
        return str(o)


# --------------------------------------------------------------------------
# static SPA (built by `npm run build`)
# --------------------------------------------------------------------------
if os.path.isdir(DIST_DIR) and os.path.exists(os.path.join(DIST_DIR, "index.html")):
    app.mount("/", StaticFiles(directory=DIST_DIR, html=True), name="web")
else:
    @app.get("/")
    def _no_dist():
        return JSONResponse({
            "ok": True, "message": "前端尚未构建：请在项目根目录运行 npm run build，然后重启服务。",
        })


@app.on_event("startup")
def _startup():
    def _warm():
        try:
            if os.path.exists(MODEL_PATH):
                from .coach.pose_engine import PoseEngine
                eng = PoseEngine(MODEL_PATH)
                eng.close()
        except Exception:
            pass
        try:
            tts.prewarm()
        except Exception:
            pass
    threading.Thread(target=_warm, daemon=True).start()
