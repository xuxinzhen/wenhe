# -*- coding: utf-8 -*-
"""SQLite persistence for the WenHe local server.

Tables
------
users          one row per phone number (the phone IS the unique user id,
               no password, no SMS verification by design)
user_states    the app's StoredAppState JSON blob per user (last write wins)
coach_sessions  one row per finished video-coaching set (for history / audit)
kv             small key/value store (signing secret, schema version ...)
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from typing import Optional

DATA_DIR = os.environ.get(
    "WENHE_DATA_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"))
DB_PATH = os.path.join(DATA_DIR, "wenhe.db")

_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    phone         TEXT PRIMARY KEY,
    created_at    INTEGER NOT NULL,
    last_login_at INTEGER NOT NULL,
    login_count   INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS user_states (
    phone      TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (phone) REFERENCES users(phone)
);
CREATE TABLE IF NOT EXISTS coach_sessions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    phone        TEXT NOT NULL,
    exercise     TEXT NOT NULL,
    reps         INTEGER NOT NULL DEFAULT 0,
    hold_sec     REAL NOT NULL DEFAULT 0,
    frames       INTEGER NOT NULL DEFAULT 0,
    started_at   INTEGER NOT NULL,
    ended_at     INTEGER NOT NULL,
    summary_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coach_phone ON coach_sessions(phone, ended_at DESC);
CREATE TABLE IF NOT EXISTS kv (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


class Store:
    def __init__(self, db_path: str = DB_PATH):
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
        self.db_path = db_path
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.executescript(_SCHEMA)
            self._conn.commit()

    # ------------------------------------------------------------- kv / secret
    def get_kv(self, key: str) -> Optional[str]:
        with self._lock:
            row = self._conn.execute("SELECT value FROM kv WHERE key=?", (key,)).fetchone()
            return row["value"] if row else None

    def set_kv(self, key: str, value: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO kv(key, value) VALUES(?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))
            self._conn.commit()

    # ------------------------------------------------------------------ users
    def login(self, phone: str) -> dict:
        now = int(time.time() * 1000)
        with self._lock:
            row = self._conn.execute("SELECT * FROM users WHERE phone=?", (phone,)).fetchone()
            is_new = row is None
            if is_new:
                self._conn.execute(
                    "INSERT INTO users(phone, created_at, last_login_at, login_count) VALUES(?,?,?,1)",
                    (phone, now, now))
            else:
                self._conn.execute(
                    "UPDATE users SET last_login_at=?, login_count=login_count+1 WHERE phone=?",
                    (now, phone))
            self._conn.commit()
            row = self._conn.execute("SELECT * FROM users WHERE phone=?", (phone,)).fetchone()
        return dict(phone=row["phone"], created_at=row["created_at"],
                    last_login_at=row["last_login_at"], login_count=row["login_count"],
                    is_new=is_new)

    def get_user(self, phone: str) -> Optional[dict]:
        with self._lock:
            row = self._conn.execute("SELECT * FROM users WHERE phone=?", (phone,)).fetchone()
        if not row:
            return None
        return dict(phone=row["phone"], created_at=row["created_at"],
                    last_login_at=row["last_login_at"], login_count=row["login_count"])

    # ------------------------------------------------------------------ state
    def get_state(self, phone: str) -> Optional[dict]:
        with self._lock:
            row = self._conn.execute(
                "SELECT state_json, updated_at FROM user_states WHERE phone=?", (phone,)).fetchone()
        if not row:
            return None
        try:
            return {"state": json.loads(row["state_json"]), "updated_at": row["updated_at"]}
        except Exception:
            return None

    def put_state(self, phone: str, state: dict) -> int:
        now = int(time.time() * 1000)
        raw = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
        with self._lock:
            self._conn.execute(
                "INSERT INTO user_states(phone, state_json, updated_at) VALUES(?,?,?) "
                "ON CONFLICT(phone) DO UPDATE SET state_json=excluded.state_json, updated_at=excluded.updated_at",
                (phone, raw, now))
            self._conn.commit()
        return now

    # --------------------------------------------------------- coach sessions
    def add_coach_session(self, phone: str, exercise: str, reps: int, hold_sec: float,
                          frames: int, started_at: int, ended_at: int, summary: dict) -> int:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO coach_sessions(phone, exercise, reps, hold_sec, frames, started_at, ended_at, summary_json) "
                "VALUES(?,?,?,?,?,?,?,?)",
                (phone, exercise, int(reps), float(hold_sec), int(frames), int(started_at),
                 int(ended_at), json.dumps(summary, ensure_ascii=False)))
            self._conn.commit()
            return cur.lastrowid

    def list_coach_sessions(self, phone: str, limit: int = 20) -> list:
        with self._lock:
            rows = self._conn.execute(
                "SELECT id, exercise, reps, hold_sec, frames, started_at, ended_at "
                "FROM coach_sessions WHERE phone=? ORDER BY ended_at DESC LIMIT ?",
                (phone, int(limit))).fetchall()
        return [dict(r) for r in rows]

    # ------------------------------------------------------------------ stats
    def stats(self) -> dict:
        with self._lock:
            users = self._conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
            sessions = self._conn.execute("SELECT COUNT(*) AS c FROM coach_sessions").fetchone()["c"]
        return dict(users=users, coach_sessions=sessions)


store = Store()
