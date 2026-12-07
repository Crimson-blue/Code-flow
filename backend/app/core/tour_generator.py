from typing import Dict, List
import networkx as nx


def generate_onboarding_tour(nodes: List[Dict], G: nx.DiGraph) -> List[Dict]:
    """
    Identifies the primary entry point and traces a critical execution path (up to 5 steps)
    through core services toward an external boundary sink.
    """
    node_map = {n["id"]: n for n in nodes}
    entry_nodes = [n for n in nodes if n.get("role") == "entry_point"]
    sink_nodes = [n for n in nodes if n.get("node_type") == "external_boundary"]

    if not nodes:
        return []

    # Pick highest out-degree entry point
    start_node = (
        max(entry_nodes, key=lambda n: G.out_degree(n["id"]))
        if entry_nodes
        else max(nodes, key=lambda n: G.out_degree(n["id"]))
    )

    best_path: List[str] = []

    # Try finding a path from primary entry point to an external sink
    for sink in sink_nodes:
        try:
            path = nx.shortest_path(G, source=start_node["id"], target=sink["id"])
            if len(path) > len(best_path):
                best_path = path
        except nx.NetworkXNoPath:
            continue

    # Fallback: longest simple DFS path from start_node
    if len(best_path) < 3:
        visited = []

        def dfs(curr: str):
            visited.append(curr)
            if len(visited) >= 5:
                return
            nbrs = sorted(
                G.successors(curr),
                key=lambda x: G.out_degree(x) + G.in_degree(x),
                reverse=True,
            )
            for nxt in nbrs:
                if nxt not in visited:
                    dfs(nxt)
                    if len(visited) >= 5:
                        return

        dfs(start_node["id"])
        best_path = visited

    # Pad with highest-centrality nodes if graph is very flat
    if len(best_path) < 3:
        ranked = sorted(
            nodes,
            key=lambda n: G.in_degree(n["id"]) + G.out_degree(n["id"]),
            reverse=True,
        )
        for cand in ranked:
            if cand["id"] not in best_path:
                best_path.append(cand["id"])
            if len(best_path) >= 5:
                break

    selected_ids = best_path[:5]
    tour_steps: List[Dict] = []

    step_titles = [
        "1. System Entry Point",
        "2. Core Request Routing",
        "3. Domain Service Layer",
        "4. Shared Logic & Validation",
        "5. External Trust Boundary",
    ]

    for idx, nid in enumerate(selected_ids):
        n = node_map.get(nid)
        if not n:
            continue
        title = (
            "External Trust Boundary"
            if n["node_type"] == "external_boundary"
            else step_titles[idx].split(". ", 1)[1]
        )
        desc = n.get("summaries", {}).get("developer") or f"Inspects {n['label']} ({n['role']})."
        tour_steps.append(
            {
                "step": idx + 1,
                "node_id": nid,
                "title": f"{n['label']} — {title}",
                "description": desc,
            }
        )

    return tour_steps