# -*- coding: utf-8 -*-
"""Network helpers: Tailscale first, plain LAN as fallback.

Actual usage: the PC sits on the Tsinghua campus network (behind NAT, not
reachable from a phone on cellular), and both PC and phone run Tailscale.
So the canonical phone address is the PC's Tailscale IP (100.64.0.0/10):

    https://100.x.y.z:8787

Tailscale gives a stable WireGuard mesh address that works from anywhere
(cellular, other Wi-Fi, home) as long as the phone's Tailscale app is on.
"""
from __future__ import annotations

import ipaddress
import os
import shutil
import socket
import subprocess
import threading
import time

_TS_LOCK = threading.Lock()
_TS_CACHE: dict = {"t": 0.0, "data": None}
_TS_TTL = 5.0
_TAILSCALE_NET = ipaddress.ip_network("100.64.0.0/10")


def is_tailscale_ip(ip: str) -> bool:
    try:
        return ipaddress.ip_address(ip) in _TAILSCALE_NET
    except ValueError:
        return False


def _tailscale_exe() -> str | None:
    exe = shutil.which("tailscale")
    if exe:
        return exe
    for cand in (
        r"C:\Program Files\Tailscale\tailscale.exe",
        r"C:\Program Files (x86)\Tailscale\tailscale.exe",
    ):
        if os.path.exists(cand):
            return cand
    return None


def _run_ts(args: list[str], timeout: float = 3.0) -> str | None:
    exe = _tailscale_exe()
    if not exe:
        return None
    try:
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        out = subprocess.run([exe] + args, capture_output=True, text=True, timeout=timeout,
                             creationflags=flags)
        if out.returncode != 0:
            return None
        return out.stdout.strip()
    except Exception:
        return None


def tailscale_info(refresh: bool = False) -> dict:
    """Return {available, ip, dns_name, backend_state}.

    Uses the Tailscale CLI when present and falls back to scanning network
    interfaces for a 100.64.0.0/10 address.
    """
    now = time.time()
    with _TS_LOCK:
        if not refresh and _TS_CACHE["data"] is not None and now - _TS_CACHE["t"] < _TS_TTL:
            return dict(_TS_CACHE["data"])

    info = {"available": False, "ip": None, "dns_name": None, "backend_state": None}
    ip = _run_ts(["ip", "-4"])
    if ip:
        for line in ip.splitlines():
            line = line.strip()
            if is_tailscale_ip(line):
                info["ip"] = line
                break
    dns = None
    status_raw = _run_ts(["status", "--json"], timeout=4.0)
    if status_raw:
        try:
            import json
            st = json.loads(status_raw)
            info["backend_state"] = st.get("BackendState")
            self_node = st.get("Self") or {}
            dn = (self_node.get("DNSName") or "").strip().rstrip(".")
            if dn:
                dns = dn
            if not info["ip"]:
                for tip in self_node.get("TailscaleIPs") or []:
                    if is_tailscale_ip(tip):
                        info["ip"] = tip
                        break
        except Exception:
            pass
    if not info["ip"]:
        # CLI missing / not on PATH: look for a 100.x address on any interface
        try:
            import psutil
            for _name, addrs in psutil.net_if_addrs().items():
                for a in addrs:
                    if a.family == socket.AF_INET and is_tailscale_ip(a.address):
                        info["ip"] = a.address
                        break
                if info["ip"]:
                    break
        except Exception:
            pass
    info["dns_name"] = dns
    info["available"] = bool(info["ip"]) and info.get("backend_state") in (None, "Running", "Starting")
    with _TS_LOCK:
        _TS_CACHE["t"] = time.time()
        _TS_CACHE["data"] = dict(info)
    return info


def other_lan_ips() -> list[str]:
    """Non-Tailscale IPv4 addresses (campus Wi-Fi / Ethernet / virtual NICs)."""
    ips: list[str] = []
    try:
        import psutil
        for _name, addrs in psutil.net_if_addrs().items():
            for a in addrs:
                if a.family == socket.AF_INET:
                    ip = a.address
                    if ip.startswith("127.") or ip.startswith("169.254."):
                        continue
                    if is_tailscale_ip(ip) or ip in ips:
                        continue
                    ips.append(ip)
    except Exception:
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        if ip not in ips and not ip.startswith("127.") and not is_tailscale_ip(ip):
            ips.append(ip)
    except Exception:
        pass

    def rank(ip: str) -> int:
        # physical LAN first, virtual adapters (WSL / VirtualBox) last
        if ip.startswith("172.17.") or ip.startswith("172.22.") or ip.startswith("192.168.56."):
            return 2
        return 0

    return sorted(ips, key=rank)


def all_ips() -> list[str]:
    """Tailscale IP first, then the remaining LAN addresses."""
    ts = tailscale_info().get("ip")
    ips = [ts] if ts else []
    for ip in other_lan_ips():
        if ip not in ips:
            ips.append(ip)
    return ips
