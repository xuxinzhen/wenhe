# -*- coding: utf-8 -*-
"""Entry point:  python -m server  (from the repo root)

Starts the WenHe home server:
  * HTTPS on 0.0.0.0:8787  (self-signed local CA, required for phone camera)
  * HTTP  on 0.0.0.0:8788  (localhost desktop browser / quick check)
"""
from __future__ import annotations

import argparse
import os
import sys
import threading
import time

import uvicorn

from .certs import CA_CERT, ensure_certs, lan_ips


def _banner(https_port: int, http_port: int | None, https_on: bool):
    ips = lan_ips()
    print("")
    print("=" * 66)
    print("  稳核 · 居家陪练 本机服务 (WenHe Home Server)")
    print("=" * 66)
    if https_on:
        for ip in ips:
            print(f"  手机 / APK 访问 (摄像头可用):  https://{ip}:{https_port}")
    if http_port:
        print(f"  本机浏览器调试 (localhost):     http://localhost:{http_port}")
        if https_on:
            print(f"  手机纯网页 (无摄像头兜底):      http://{ips[0] if ips else 'localhost'}:{http_port}")
    if https_on:
        print(f"  手机首次使用请安装根证书:       {CA_CERT}")
        print(f"  (手机浏览器也可直接打开 /api/certs/wenhe-ca.crt 下载)")
    print("  按 Ctrl+C 停止服务")
    print("=" * 66)
    print("")


def main(argv=None):
    ap = argparse.ArgumentParser(description="WenHe home server")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8787, help="HTTPS port (default 8787)")
    ap.add_argument("--http-port", type=int, default=8788, help="extra HTTP port (0 to disable)")
    ap.add_argument("--no-https", action="store_true", help="serve plain HTTP on --port only")
    ap.add_argument("--no-tts", action="store_true", help="disable server side TTS")
    ap.add_argument("--reset-certs", action="store_true", help="regenerate local CA + server cert")
    args = ap.parse_args(argv)

    if args.no_tts:
        from .tts import tts
        tts.enabled = False

    https_on = not args.no_https
    if https_on:
        cert, key, ca = ensure_certs(force=args.reset_certs)
        os.environ["WENHE_CA_CERT"] = ca
        print(f"[certs] server cert: {cert}")
        print(f"[certs] CA cert    : {ca}  (装到手机上以信任本机)")

    if args.no_https:
        _banner(args.port, None, False)
        uvicorn.run("server.app:app", host=args.host, port=args.port, log_level="warning")
        return

    _banner(args.port, args.http_port or None, True)

    # secondary plain HTTP server for localhost / devices without the CA
    http_server = None
    if args.http_port:
        cfg = uvicorn.Config("server.app:app", host=args.host, port=args.http_port,
                             log_level="warning", lifespan="off")
        http_server = uvicorn.Server(cfg)
        threading.Thread(target=http_server.run, daemon=True).start()

    uvicorn.run("server.app:app", host=args.host, port=args.port,
                ssl_certfile=cert, ssl_keyfile=key, log_level="warning")


if __name__ == "__main__":
    main()
