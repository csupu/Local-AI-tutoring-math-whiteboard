"""SQLite storage shared by the local edition and the optional hosted accounts."""

import json
import sqlite3
import threading
import time

from .config import data_dir

_local = threading.local()

SCHEMA = """
CREATE TABLE IF NOT EXISTS records(
  owner TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
  updated INTEGER NOT NULL, stored INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL,
  PRIMARY KEY(owner, kind, id));
CREATE INDEX IF NOT EXISTS records_stored ON records(owner, stored);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, salt BLOB NOT NULL, hash BLOB NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS logins(token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
"""


def connect() -> sqlite3.Connection:
    path = str(data_dir() / "mathtutor.db")
    if getattr(_local, "path", None) != path:
        db = sqlite3.connect(path, timeout=10, isolation_level=None)
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(SCHEMA)
        _local.db, _local.path = db, path
    return _local.db


def now() -> int:
    return int(time.time() * 1000)


def get_setting(key, default=None):
    row = connect().execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return json.loads(row[0]) if row else default


def set_setting(key, value):
    connect().execute("INSERT OR REPLACE INTO settings VALUES(?,?)", (key, json.dumps(value)))
