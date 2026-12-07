import json
import sqlite3
from typing import Optional
from app.config import settings


class AnalysisCache:
    def __init__(self, db_path: str = settings.CACHE_DB_PATH):
        self.db_path = db_path
        self._init_db()

    def _init_db(self):
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS repo_analyses (
                    repo_url TEXT NOT NULL,
                    commit_sha TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (repo_url, commit_sha)
                )
                """
            )
            conn.commit()

    def get(self, repo_url: str, commit_sha: str) -> Optional[dict]:
        normalized_url = repo_url.rstrip("/").removesuffix(".git").lower()
        with sqlite3.connect(self.db_path) as conn:
            cur = conn.execute(
                "SELECT payload_json FROM repo_analyses WHERE repo_url = ? AND commit_sha = ?",
                (normalized_url, commit_sha),
            )
            row = cur.fetchone()
            if row:
                return json.loads(row[0])
        return None

    def set(self, repo_url: str, commit_sha: str, payload: dict) -> None:
        normalized_url = repo_url.rstrip("/").removesuffix(".git").lower()
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO repo_analyses (repo_url, commit_sha, payload_json)
                VALUES (?, ?, ?)
                """,
                (normalized_url, commit_sha, json.dumps(payload)),
            )
            conn.commit()


cache_db = AnalysisCache()