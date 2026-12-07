from collections import defaultdict
from typing import Dict, Set
from git import Repo


def extract_git_metrics(repo_path: str) -> Dict[str, Dict]:
    """
    Parses git commit history (shallow up to 50 commits) to extract per-file
    commit frequency (churn) and unique author counts.
    """
    metrics: Dict[str, Dict] = {}
    churn_counts: Dict[str, int] = defaultdict(int)
    authors_per_file: Dict[str, Set[str]] = defaultdict(set)

    try:
        repo = Repo(repo_path)
        for commit in repo.iter_commits(max_count=50):
            author = (commit.author.email or commit.author.name or "unknown").lower().strip()
            for file_path in commit.stats.files.keys():
                norm_path = file_path.replace("\\", "/")
                churn_counts[norm_path] += 1
                authors_per_file[norm_path].add(author)
    except Exception:
        # Fallback if repo has no commits or shallow log issue
        return {}

    for path, count in churn_counts.items():
        unique_authors = len(authors_per_file[path])
        metrics[path] = {
            "churn": count,
            "unique_authors": max(unique_authors, 1),
        }

    return metrics