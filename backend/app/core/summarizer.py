import asyncio
from collections import defaultdict
import json
from typing import Dict, List
import httpx
import networkx as nx
from app.config import settings


def _deterministic_node_summaries(node: Dict, G: nx.DiGraph) -> Dict[str, str]:
    """
    Fast, accurate deterministic fallback when LLM is offline or for low-centrality nodes.
    """
    if node["node_type"] == "external_boundary":
        sinks = {
            "ext:Database": {
                "eli5": "Digital filing cabinet where the application stores and looks up permanent records.",
                "developer": "Persistent database storage boundary receiving SQL/NoSQL queries.",
                "architect": "Critical data persistence sink; enforce parameterized queries, connection pooling, and least-privilege credentials.",
            },
            "ext:External_HTTP": {
                "eli5": "Telephone line used to talk to outside web services and third-party APIs.",
                "developer": "Outbound HTTP/REST client boundary communicating with external APIs.",
                "architect": "Network egress boundary; requires strict timeouts, retry backoff, SSRF validation, and TLS verification.",
            },
            "ext:Cloud_Storage": {
                "eli5": "Remote warehouse where uploaded files and backups are kept.",
                "developer": "Cloud object storage SDK integration (S3/GCS/Azure Blob).",
                "architect": "External blob storage sink; audit IAM bucket policies, signed URLs, and MIME validation.",
            },
            "ext:OS_Shell": {
                "eli5": "Direct control panel to the computer's operating system and local folders.",
                "developer": "Operating system process execution and local filesystem boundary.",
                "architect": "High-privilege execution boundary; sanitize shell arguments and restrict filesystem traversal.",
            },
        }
        return sinks.get(
            node["id"],
            {
                "eli5": "External system outside this codebase.",
                "developer": "External trust boundary dependency.",
                "architect": "External trust boundary; validate all outbound payloads.",
            },
        )

    defs = [d["name"] for d in node.get("definitions", [])[:4]]
    def_str = ", ".join(defs) if defs else "module-level logic"
    in_deg = G.in_degree(node["id"]) if G.has_node(node["id"]) else 0
    out_deg = G.out_degree(node["id"]) if G.has_node(node["id"]) else 0
    role = node.get("role", "service")

    role_analogy = {
        "entry_point": f"Front door of the app ({node['label']}) that greets incoming requests and routes work.",
        "service": f"Middle-office coordinator ({node['label']}) handling {def_str}.",
        "core_utility": f"Shared toolbox ({node['label']}) providing {def_str} to {in_deg} modules.",
        "ghost_code": f"Unconnected room ({node['label']}) containing {def_str} that no active path currently visits.",
    }.get(role, f"Module {node['label']} handling {def_str}.")

    dev_summary = (
        f"{role.replace('_', ' ').title()} module ({node['loc']} LOC) defining {def_str}; "
        f"{in_deg} incoming, {out_deg} outgoing dependencies."
    )

    risk_notes = []
    if node.get("risk_score", 0) > 0:
        risk_notes.append(f"{node['risk_score']} security flag(s) detected")
    if node.get("bus_factor_risk"):
        risk_notes.append("Bus Factor = 1 bottleneck")
    if role == "ghost_code":
        risk_notes.append("unreachable dead-code candidate")
    arch_suffix = "; ".join(risk_notes) if risk_notes else "clean static trust profile"

    arch_summary = f"Fan-in: {in_deg}, Fan-out: {out_deg} ({arch_suffix})."

    return {
        "eli5": role_analogy,
        "developer": dev_summary,
        "architect": arch_summary,
    }


def _strip_json_fences(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text


async def _call_llm(prompt: str) -> str | None:
    provider = settings.LLM_PROVIDER.lower()
    timeout = httpx.Timeout(20.0, connect=4.0)

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            if provider == "ollama":
                resp = await client.post(
                    f"{settings.LLM_BASE_URL.rstrip('/')}/api/generate",
                    json={
                        "model": settings.LLM_MODEL,
                        "prompt": prompt,
                        "stream": False,
                        "format": "json",
                    },
                )
                if resp.status_code == 200:
                    return resp.json().get("response")

            elif provider == "openai":
                headers = {"Authorization": f"Bearer {settings.API_KEY}"}
                resp = await client.post(
                    "[https://api.openai.com/v1/chat/completions](https://api.openai.com/v1/chat/completions)",
                    headers=headers,
                    json={
                        "model": settings.LLM_MODEL or "gpt-4o-mini",
                        "messages": [{"role": "user", "content": prompt}],
                        "response_format": {"type": "json_object"},
                    },
                )
                if resp.status_code == 200:
                    return resp.json()["choices"][0]["message"]["content"]

            elif provider == "gemini":
                model = settings.LLM_MODEL or "gemini-2.0-flash"
                url = (
                    f"[https://generativelanguage.googleapis.com/v1beta/models/](https://generativelanguage.googleapis.com/v1beta/models/)"
                    f"{model}:generateContent?key={settings.API_KEY}"
                )
                resp = await client.post(
                    url,
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json"},
                    },
                )
                if resp.status_code == 200:
                    return resp.json()["candidates"][0]["content"]["parts"][0]["text"]
    except Exception:
        return None
    return None


async def _summarize_single_node(
    node: Dict, G: nx.DiGraph, sem: asyncio.Semaphore
) -> Dict[str, str]:
    fallback = _deterministic_node_summaries(node, G)
    if node["node_type"] == "external_boundary":
        return fallback

    async with sem:
        snippet = node.get("code", "")[:2400]
        prompt = (
            'Analyze this source file and return ONLY a JSON object with keys "eli5", "developer", and "architect".\n'
            "Each value must be 1 crisp sentence (max 22 words).\n"
            '- "eli5": Plain-English real-world analogy of what this file does.\n'
            '- "developer": Technical responsibility of the code.\n'
            '- "architect": Coupling, security surface, or failure-mode insight.\n\n'
            f"File: {node['id']} (Role: {node['role']}, "
            f"In-degree: {G.in_degree(node['id'])}, Out-degree: {G.out_degree(node['id'])}, "
            f"Flags: {node['security_flags']})\n"
            "--- CODE START ---\n"
            f"{snippet}\n"
            "--- CODE END ---"
        )
        raw = await _call_llm(prompt)
        if not raw:
            return fallback
        try:
            parsed = json.loads(_strip_json_fences(raw))
            if all(
                k in parsed and isinstance(parsed[k], str) and parsed[k].strip()
                for k in ("eli5", "developer", "architect")
            ):
                return {
                    "eli5": parsed["eli5"].strip(),
                    "developer": parsed["developer"].strip(),
                    "architect": parsed["architect"].strip(),
                }
        except Exception:
            pass
        return fallback


def _rollup_folder_summaries(file_nodes: List[Dict]) -> Dict[str, str]:
    """
    Rolls up individual file developer summaries into per-folder architectural briefs.
    """
    by_folder: Dict[str, List[Dict]] = defaultdict(list)
    for n in file_nodes:
        folder = n.get("folder") or "."
        by_folder[folder].append(n)

    folder_summaries: Dict[str, str] = {}
    for folder, members in sorted(by_folder.items()):
        roles = sorted({m.get("role", "service") for m in members})
        highlights = "; ".join(
            f"{m['label']} ({m['summaries']['developer']})" for m in members[:3]
        )
        folder_summaries[folder] = (
            f"{len(members)} file(s) [{', '.join(roles)}]: {highlights}"
        )
    return folder_summaries


async def generate_multi_lens_summaries(
    repo_name: str,
    nodes: List[Dict],
    G: nx.DiGraph,
    dna: Dict[str, float],
    circular_deps: List[List[str]],
) -> str:
    """
    1. Summarizes top 30 most connected files concurrently (with deterministic fallback).
    2. Rolls up file summaries into folder-level summaries.
    3. Synthesizes the system-level `repo_meta.summary` bottom-up.
    """
    file_nodes = [n for n in nodes if n["node_type"] == "file"]
    file_nodes.sort(
        key=lambda n: (G.in_degree(n["id"]) + G.out_degree(n["id"]), n["churn"]),
        reverse=True,
    )
    top_ids = {n["id"] for n in file_nodes[:30]}

    sem = asyncio.Semaphore(5)
    tasks = []
    target_nodes = []

    for node in nodes:
        if node["id"] in top_ids:
            target_nodes.append(node)
            tasks.append(_summarize_single_node(node, G, sem))
        else:
            node["summaries"] = _deterministic_node_summaries(node, G)

    if tasks:
        results = await asyncio.gather(*tasks, return_exceptions=True)
        for node, res in zip(target_nodes, results):
            if isinstance(res, dict):
                node["summaries"] = res
            else:
                node["summaries"] = _deterministic_node_summaries(node, G)

    # Bottom-up folder rollup -> repo synthesis
    folder_summaries = _rollup_folder_summaries(file_nodes)
    entries = [n["label"] for n in file_nodes if n["role"] == "entry_point"][:4]
    sinks = [n["label"] for n in nodes if n["node_type"] == "external_boundary"]
    ghost_count = sum(1 for n in file_nodes if n.get("is_ghost"))
    top_langs = ", ".join(f"{k} ({v}%)" for k, v in list(dna.items())[:3])

    folder_briefs = "\n".join(
        f"- [{folder}]: {desc}" for folder, desc in list(folder_summaries.items())[:10]
    )
    repo_prompt = (
        f'Synthesize a concise 2-sentence architectural overview for repository "{repo_name}".\n'
        'Return ONLY valid JSON: {"summary": "..."}\n'
        f"Languages: {top_langs}\n"
        f"Entry points: {entries}\n"
        f"External boundaries: {sinks}\n"
        f"Circular dependencies: {len(circular_deps)}\n"
        "Folder Rollup Summaries:\n"
        f"{folder_briefs}"
    )

    raw_repo = await _call_llm(repo_prompt)
    if raw_repo:
        try:
            parsed = json.loads(_strip_json_fences(raw_repo))
            if parsed.get("summary") and isinstance(parsed["summary"], str):
                return parsed["summary"].strip()
        except Exception:
            pass

    return (
        f"{repo_name} is a {top_langs or 'multi-language'} codebase with {len(file_nodes)} analyzed modules "
        f"across {len(folder_summaries)} folder(s), anchored by {', '.join(entries) or 'core modules'} "
        f"and interfacing with {', '.join(sinks) or 'internal state'}. "
        f"Static analysis detected {len(circular_deps)} circular dependency cycle(s) and {ghost_count} unreachable ghost module(s)."
    )