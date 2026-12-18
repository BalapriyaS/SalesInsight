"""
db.py
SQLite persistent storage layer for SalesInsight.
Stores workspace configuration/state, upload logs, and data cleaning audit history
using parameterized SQLite queries.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime
from typing import Any, Dict, List, Optional

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "salesinsight.db")

_DB_LOCK = threading.RLock()


def _get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initializes SQLite tables if they do not already exist."""
    with _DB_LOCK:
        conn = _get_connection()
        try:
            with conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS workspace_state (
                        id INTEGER PRIMARY KEY CHECK (id = 1),
                        state_json TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS upload_history (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        filenames_json TEXT NOT NULL,
                        total_rows INTEGER NOT NULL,
                        total_columns INTEGER NOT NULL,
                        is_sample INTEGER NOT NULL DEFAULT 0,
                        uploaded_at TEXT NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS cleaning_history (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        original_rows INTEGER NOT NULL,
                        cleaned_rows INTEGER NOT NULL,
                        missing_detected INTEGER NOT NULL,
                        missing_handled INTEGER NOT NULL,
                        duplicates_removed INTEGER NOT NULL,
                        invalid_excluded INTEGER NOT NULL,
                        strategy_used TEXT NOT NULL,
                        cleaned_at TEXT NOT NULL
                    )
                    """
                )
        finally:
            conn.close()


def load_workspace_state(default_factory: Any, legacy_json_path: Optional[str] = None) -> Dict[str, Any]:
    """Loads persisted workspace state from SQLite (migrating legacy JSON if needed)."""
    init_db()
    with _DB_LOCK:
        conn = _get_connection()
        try:
            row = conn.execute("SELECT state_json FROM workspace_state WHERE id = 1").fetchone()
            if row:
                try:
                    saved = json.loads(row["state_json"])
                    base = default_factory()
                    base.update(saved)
                    return base
                except Exception:
                    pass

            if legacy_json_path and os.path.exists(legacy_json_path):
                try:
                    with open(legacy_json_path, "r", encoding="utf-8") as f:
                        saved = json.load(f)
                    base = default_factory()
                    base.update(saved)
                    save_workspace_state(base)
                    return base
                except Exception:
                    pass

            return default_factory()
        finally:
            conn.close()


def save_workspace_state(state: Dict[str, Any]) -> None:
    """Persists workspace state snapshot into SQLite."""
    init_db()
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")
    payload = json.dumps(state)
    with _DB_LOCK:
        conn = _get_connection()
        try:
            with conn:
                conn.execute(
                    """
                    INSERT INTO workspace_state (id, state_json, updated_at)
                    VALUES (1, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        state_json = excluded.state_json,
                        updated_at = excluded.updated_at
                    """,
                    (payload, now_str),
                )
        finally:
            conn.close()


def record_upload_event(
    filenames: List[str],
    total_rows: int,
    total_columns: int,
    is_sample: bool,
) -> None:
    """Logs a dataset upload event into SQLite upload_history."""
    init_db()
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")
    with _DB_LOCK:
        conn = _get_connection()
        try:
            with conn:
                conn.execute(
                    """
                    INSERT INTO upload_history (filenames_json, total_rows, total_columns, is_sample, uploaded_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (json.dumps(filenames), int(total_rows), int(total_columns), 1 if is_sample else 0, now_str),
                )
        finally:
            conn.close()


def record_cleaning_event(summary: Dict[str, Any]) -> None:
    """Logs a cleaning execution summary into SQLite cleaning_history."""
    init_db()
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")
    with _DB_LOCK:
        conn = _get_connection()
        try:
            with conn:
                conn.execute(
                    """
                    INSERT INTO cleaning_history (
                        original_rows,
                        cleaned_rows,
                        missing_detected,
                        missing_handled,
                        duplicates_removed,
                        invalid_excluded,
                        strategy_used,
                        cleaned_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        int(summary.get("original_rows", 0)),
                        int(summary.get("cleaned_rows", 0)),
                        int(summary.get("missing_values_before", 0)),
                        int(summary.get("missing_values_handled", 0)),
                        int(summary.get("duplicates_removed", 0)),
                        int(summary.get("total_invalid_excluded", 0)),
                        str(summary.get("strategy_used", "drop_rows")),
                        now_str,
                    ),
                )
        finally:
            conn.close()


def get_recent_cleaning_history(limit: int = 5) -> List[Dict[str, Any]]:
    """Returns recent cleaning audit runs from SQLite."""
    init_db()
    with _DB_LOCK:
        conn = _get_connection()
        try:
            rows = conn.execute(
                """
                SELECT original_rows, cleaned_rows, missing_detected, missing_handled,
                       duplicates_removed, invalid_excluded, strategy_used, cleaned_at
                FROM cleaning_history
                ORDER BY id DESC
                LIMIT ?
                """,
                (int(limit),),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()
