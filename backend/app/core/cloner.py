import hashlib
import os
import re
import shutil
from pathlib import Path
from typing import Dict, List, Tuple
from git import Repo, GitCommandError
from app.config import settings

IGNORED_DIRS = {
    ".git",
    "node_modules",
    "venv",
    ".venv",
    "env",
    "__pycache__",
    "dist",
    "build",
    ".next",
    ".nuxt",
    "coverage",
    ".pytest_cache",
    ".mypy_cache",
    "vendor",
    "target",
}

IGNORED_FILES = {
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "Pipfile.lock",
    "Cargo.lock",
    ".DS_Store",
}

SUPPORTED_EXTENSIONS = {
    ".py": "Python",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
}

DNA_EXTENSIONS = {
    **SUPPORTED_EXTENSIONS,
    ".go": "Go",
    ".rs": "Rust",
    ".java": "Java",
    ".rb": "Ruby",
    ".php": "PHP",
    ".css": "CSS",
    ".html": "HTML",
    ".sql": "SQL",
    ".sh": "Shell",
}


class RepoCloneError(Exception):
    pass


def normalize_repo_url(url: str) -> str:
    cleaned = url.strip().rstrip("/")
    if os.path.exists(cleaned):
        return os.path.abspath(cleaned)
    pattern = r"^https?://(www\.)?github\.com/[\w.-]+/[\w.-]+(\.git)?$"
    if not re.match(pattern, cleaned):
        raise RepoCloneError(
            "Invalid repository URL. Provide a valid public GitHub URL (e.g., https://github.com/owner/repo) or local path."
        )
    if not cleaned.endswith(".git"):
        cleaned = f"{cleaned}.git"
    return cleaned


def clone_or_open_repo(repo_url: str) -> Tuple[str, str, str]:
    """
    Clones a public GitHub repository with --depth 50 or opens a local path.
    Returns (local_repo_path, repo_name, commit_sha).
    """
    target = normalize_repo_url(repo_url)

    if os.path.exists(target) and os.path.isdir(target):
        try:
            repo = Repo(target)
            sha = repo.head.commit.hexsha[:12]
            name = Path(target).name
            return target, name, sha
        except Exception as exc:
            raise RepoCloneError(f"Local directory is not a valid Git repository: {exc}")

    repo_hash = hashlib.sha256(target.encode()).hexdigest()[:12]
    repo_name = target.rstrip("/").removesuffix(".git").split("/")[-1]
    dest_dir = os.path.join(settings.CLONE_BASE_DIR, f"{repo_name}_{repo_hash}")

    if os.path.exists(dest_dir):
        try:
            repo = Repo(dest_dir)
            repo.remotes.origin.fetch(depth=50)
            repo.git.reset("--hard", "origin/HEAD")
            sha = repo.head.commit.hexsha[:12]
            return dest_dir, repo_name, sha
        except Exception:
            shutil.rmtree(dest_dir, ignore_errors=True)

    try:
        env = os.environ.copy()
        env["GIT_TERMINAL_PROMPT"] = "0"
        repo = Repo.clone_from(target, dest_dir, depth=50, env=env)
        sha = repo.head.commit.hexsha[:12]
        return dest_dir, repo_name, sha
    except GitCommandError as exc:
        shutil.rmtree(dest_dir, ignore_errors=True)
        stderr = str(exc)
        if "Authentication failed" in stderr or "Repository not found" in stderr or "could not read Username" in stderr:
            raise RepoCloneError(
                "Repository not found or is private. Only public GitHub repositories are supported."
            )
        raise RepoCloneError(f"Git clone failed: {stderr}")


def collect_source_files(repo_path: str) -> Tuple[List[Dict], Dict[str, float]]:
    """
    Walks repo_path, filters noise, computes Codebase DNA by LOC,
    and returns supported AST files up to MAX_FILES_TO_PARSE.
    """
    source_files: List[Dict] = []
    loc_by_lang: Dict[str, int] = {}

    for root, dirs, files in os.walk(repo_path):
        dirs[:] = [d for d in dirs if d not in IGNORED_DIRS and not d.startswith(".")]
        for fname in sorted(files):
            if fname in IGNORED_FILES or fname.endswith((".min.js", ".bundle.js", ".map")):
                continue
            ext = Path(fname).suffix.lower()
            if ext not in DNA_EXTENSIONS:
                continue

            abs_path = os.path.join(root, fname)
            rel_path = os.path.relpath(abs_path, repo_path).replace("\\", "/")

            try:
                if os.path.getsize(abs_path) > 512 * 1024:  # skip >512KB files
                    continue
                with open(abs_path, "r", encoding="utf-8", errors="ignore") as f:
                    content = f.read()
            except OSError:
                continue

            lines = content.splitlines()
            loc = len([line for line in lines if line.strip()])
            lang = DNA_EXTENSIONS[ext]
            loc_by_lang[lang] = loc_by_lang.get(lang, 0) + loc

            if ext in SUPPORTED_EXTENSIONS:
                source_files.append(
                    {
                        "path": rel_path,
                        "abs_path": abs_path,
                        "label": fname,
                        "folder": str(Path(rel_path).parent).replace("\\", "/"),
                        "language": lang,
                        "ext": ext,
                        "loc": max(loc, 1),
                        "code": content,
                    }
                )

    total_loc = sum(loc_by_lang.values()) or 1
    dna = {
        lang: round((count / total_loc) * 100.0, 1)
        for lang, count in sorted(loc_by_lang.items(), key=lambda x: x[1], reverse=True)
    }

    # Prioritize core non-test files if repo exceeds cap
    source_files.sort(key=lambda f: ("test" in f["path"].lower(), len(f["path"])))
    return source_files[: settings.MAX_FILES_TO_PARSE], dna