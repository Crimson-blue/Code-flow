import json
from typing import AsyncGenerator
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.core.cloner import RepoCloneError, clone_or_open_repo, collect_source_files
from app.core.git_metrics import extract_git_metrics
from app.core.graph_builder import build_architecture_graph
from app.core.parser import parse_file_ast
from app.core.rag import rag_engine
from app.core.summarizer import generate_multi_lens_summaries
from app.core.tour_generator import generate_onboarding_tour
from app.db.cache import cache_db

router = APIRouter()


class AnalyzeRequest(BaseModel):
    repo_url: str
    force_refresh: bool = False


def _sse_event(event_type: str, data: dict) -> str:
    return f"event: {event_type}\ndata: {json.dumps(data)}\n\n"


async def _analysis_stream(repo_url: str, force_refresh: bool) -> AsyncGenerator[str, None]:
    try:
        yield _sse_event("progress", {"stage": "cloning", "message": "Cloning repository & checking commit SHA..."})
        local_path, repo_name, commit_sha = clone_or_open_repo(repo_url)

        if not force_refresh:
            cached = cache_db.get(repo_url, commit_sha)
            if cached:
                yield _sse_event("progress", {"stage": "complete", "message": "Loaded cached analysis"})
                yield _sse_event("result", cached)
                return

        yield _sse_event("progress", {"stage": "git_metrics", "message": "Analyzing Git commit churn & Bus Factor..."})
        git_metrics = extract_git_metrics(local_path)

        yield _sse_event("progress", {"stage": "parsing", "message": "Parsing Tree-sitter ASTs & external trust boundaries..."})
        source_files, dna = collect_source_files(local_path)
        all_paths = {f["path"] for f in source_files}

        parsed_files = []
        for f in source_files:
            ast_data = parse_file_ast(f, all_paths)
            parsed_files.append({**f, **ast_data})

        yield _sse_event("progress", {"stage": "graphing", "message": "Building NetworkX DAG, cycles & Ghost Code radar..."})
        G, nodes, edges, circular_deps = build_architecture_graph(parsed_files, git_metrics)

        yield _sse_event("progress", {"stage": "summarizing", "message": "Generating multi-lens AI briefs & onboarding tour..."})
        repo_summary = await generate_multi_lens_summaries(repo_name, nodes, G, dna, circular_deps)
        tour_steps = generate_onboarding_tour(nodes, G)

        yield _sse_event("progress", {"stage": "indexing", "message": "Indexing AST chunks into ChromaDB for RAG chat..."})
        rag_engine.index_repository(repo_url, commit_sha, nodes)

        payload = {
            "repo_meta": {
                "repo_url": repo_url,
                "name": repo_name,
                "commit_sha": commit_sha,
                "dna": dna,
                "summary": repo_summary,
                "circular_dependencies": circular_deps,
                "tour_steps": tour_steps,
            },
            "nodes": nodes,
            "edges": edges,
        }

        cache_db.set(repo_url, commit_sha, payload)
        yield _sse_event("result", payload)

    except RepoCloneError as exc:
        yield _sse_event("error", {"message": str(exc)})
    except Exception as exc:
        yield _sse_event("error", {"message": f"Analysis pipeline error: {str(exc)}"})


@router.post("/analyze")
async def analyze_repository(req: AnalyzeRequest):
    return StreamingResponse(
        _analysis_stream(req.repo_url, req.force_refresh),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )