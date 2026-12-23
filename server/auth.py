# -*- coding: utf-8 -*-
"""Phone-number identity + stateless HMAC token.

The phone number is only an identity (唯一 ID): no SMS code, no password.
Tokens are signed with a secret persisted in the local SQLite kv table, so
they survive server restarts.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import time

from .store import store

TOKEN_TTL_MS = 30 * 24 * 3600 * 1000  # 30 days


def _secret() -> bytes:
    s = store.get_kv("token_secret")
    if not s:
        s = secrets.token_hex(32)
        store.set_kv("token_secret", s)
    return s.encode("utf-8")


def normalize_phone(raw: str) -> str:
    """Digits only; strip +86 / 86 country prefix; 6-15 digits accepted."""
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 13 and digits.startswith("86"):
        digits = digits[2:]
    if len(digits) == 14 and digits.startswith("086"):
        digits = digits[3:]
    if not (6 <= len(digits) <= 15):
        raise ValueError("手机号格式不正确，请输入 11 位手机号")
    return digits


def mask_phone(phone: str) -> str:
    if len(phone) >= 7:
        return f"{phone[:3]}****{phone[-4:]}"
    return phone


def _b64e(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode("ascii").rstrip("=")


def _b64d(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_token(phone: str, ttl_ms: int = TOKEN_TTL_MS) -> str:
    exp = int(time.time() * 1000) + ttl_ms
    payload = f"{phone}.{exp}"
    sig = hmac.new(_secret(), payload.encode("utf-8"), hashlib.sha256).hexdigest()[:32]
    return _b64e(f"{payload}.{sig}".encode("utf-8"))


def verify_token(token: str) -> str | None:
    """Return the phone encoded in a valid token, else None."""
    try:
        raw = _b64d(token).decode("utf-8")
        phone, exp, sig = raw.rsplit(".", 2)
        if int(exp) < int(time.time() * 1000):
            return None
        payload = f"{phone}.{exp}"
        good = hmac.new(_secret(), payload.encode("utf-8"), hashlib.sha256).hexdigest()[:32]
        if not hmac.compare_digest(good, sig):
            return None
        return phone
    except Exception:
        return None
