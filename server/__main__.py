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

from . import netinfo
from .certs import CA_CERT, ensure_certs


def _banner(https_port: int, http_port: int | None, https_on: bool):
    ts = netinfo.tailscale_info(refresh=True)
    lan = netinfo.other_lan_ips()
    ts_ip = ts.get("ip")
    ts_dns = ts.get("dns_name")
    print("")
    print("=" * 70)
    print("  稳核 · 居家陪练 本机服务 (WenHe Home Server)")
    print("=" * 70)
    if https_on:
        if ts_ip:
            print("  【手机 / APK 访问 · 跨网络可用】")
            print("    1) 手机安装 Tailscale 并登录同一账号、打开连接开关（无需与电脑同一 Wi-Fi）")
            print(f"    2) 手机浏览器 / APK 打开:  https://{ts_ip}:{https_port}")
            if ts_dns:
                print(f"       MagicDNS 域名 (备用):  https://{ts_dns}:{https_port}")
            print(f"    3) 首次使用安装根证书:    {CA_CERT}")
            print(f"       或手机浏览器打开:      https://{ts_ip}:{https_port}/api/certs/wenhe-ca.crt")
            print("")
            print("  【同一局域网兜底】")
        else:
            print("  [提示] 未检测到 Tailscale（未安装/未登录/未启动）。")
            print("         手机不在同一局域网时将无法访问；启动 Tailscale 后重启本服务即可。")
        for ip in lan:
            print(f"    同一 Wi-Fi 访问:  https://{ip}:{https_port}")
    if http_port:
        print(f"  本机浏览器调试 (localhost):  http://localhost:{http_port}")
        if https_on and ts_ip:
            print(f"  手机纯网页兜底 (无摄像头):   http://{ts_ip}:{http_port}")
    print("  按 Ctrl+C 停止服务")
    print("=" * 70)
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

    os.environ["WENHE_HTTPS_PORT"] = str(args.port if not args.no_https else 0)
    os.environ["WENHE_HTTP_PORT"] = str(args.http_port or 0)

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
