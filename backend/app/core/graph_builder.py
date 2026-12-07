from collections import deque
from typing import Dict, List, Set, Tuple
import networkx as nx

ENTRY_FILENAME_HINTS = {
    "main.py",
    "app.py",
    "server.py",
    "manage.py",
    "cli.py",
    "index.js",
    "index.ts",
    "index.tsx",
    "app.js",
    "app.ts",
    "app.tsx",
    "server.js",
    "server.ts",
    "main.jsx",
    "main.tsx",
}


def build_architecture_graph(
    parsed_files: List[Dict],
    git_metrics: Dict[str, Dict],
) -> Tuple[nx.DiGraph, List[Dict], List[Dict], List[List[str]]]:
    """
    Constructs the directed dependency & trust-boundary graph, detects circular dependencies,
    computes Ghost Code reachability, and classifies node roles.
    """
    G = nx.DiGraph()
    external_nodes_seen: Dict[str, str] = {}

    # 1. Add internal file nodes
    for f in parsed_files:
        path = f["path"]
        gm = git_metrics.get(path, {"churn": 1, "unique_authors": 1})
        G.add_node(
            path,
            id=path,
            label=f["label"],
            folder=f["folder"],
            node_type="file",
            loc=f["loc"],
            language=f["language"],
            churn=gm["churn"],
            unique_authors=gm["unique_authors"],
            risk_score=f["risk_score"],
            security_flags=f["security_flags"],
            definitions=f["definitions"],
            code=f["code"],
        )
        for sink_id, sink_label in f["external_sinks"].items():
            external_nodes_seen[sink_id] = sink_label

    # 2. Add virtual external trust-boundary nodes
    for sink_id, sink_label in external_nodes_seen.items():
        G.add_node(
            sink_id,
            id=sink_id,
            label=sink_label,
            folder="external",
            node_type="external_boundary",
            role="external_sink",
            loc=0,
            churn=0,
            unique_authors=0,
            bus_factor_risk=False,
            is_ghost=False,
            risk_score=0,
            security_flags=[],
            definitions=[],
            code="",
        )

    # 3. Add directed dependency and external sink edges
    for f in parsed_files:
        src = f["path"]
        for target_file, symbols in f["internal_imports"].items():
            if G.has_node(target_file):
                G.add_edge(src, target_file, imported_symbols=symbols, is_circular=False)
        for sink_id in f["external_sinks"].keys():
            if G.has_node(sink_id):
                G.add_edge(src, sink_id, imported_symbols=["boundary_call"], is_circular=False)

    # 4. Detect Circular Dependencies via simple_cycles (bounded to length <= 8)
    circular_dependencies: List[List[str]] = []
    circular_edges: Set[Tuple[str, str]] = set()
    try:
        for cycle in nx.simple_cycles(G):
            if 2 <= len(cycle) <= 8:
                circular_dependencies.append(cycle)
                for i in range(len(cycle)):
                    u = cycle[i]
                    v = cycle[(i + 1) % len(cycle)]
                    circular_edges.add((u, v))
            if len(circular_dependencies) >= 25:
                break
    except Exception:
        pass

    for u, v in circular_edges:
        if G.has_edge(u, v):
            G.edges[u, v]["is_circular"] = True

    # 5. Identify Entry Points & Classify Roles
    internal_nodes = [n for n, d in G.nodes(data=True) if d.get("node_type") == "file"]
    entry_points: Set[str] = set()

    for n in internal_nodes:
        label = G.nodes[n]["label"].lower()
        in_deg = G.in_degree(n)
        out_deg = G.out_degree(n)
        code_snippet = G.nodes[n].get("code", "")

        is_entry_hint = label in ENTRY_FILENAME_HINTS or "routes" in n.lower() or "api/" in n.lower()
        has_main_guard = "__name__" in code_snippet and "__main__" in code_snippet
        has_app_init = any(tok in code_snippet for tok in ("FastAPI(", "Flask(", "express()", "createRoot(", "ReactDOM."))

        if (in_deg == 0 and out_deg > 0) or is_entry_hint or has_main_guard or has_app_init:
            entry_points.add(n)

    # Ensure at least one entry point exists if repo has internal files
    if not entry_points and internal_nodes:
        top_out = max(internal_nodes, key=lambda x: G.out_degree(x))
        entry_points.add(top_out)

    # 6. Ghost Code Reachability (BFS from all entry points)
    reachable: Set[str] = set(entry_points)
    queue = deque(entry_points)
    while queue:
        curr = queue.popleft()
        for nbr in G.successors(curr):
            if nbr not in reachable:
                reachable.add(nbr)
                queue.append(nbr)

    # 7. Finalize node attributes (role, bus_factor_risk, is_ghost)
    nodes_out: List[Dict] = []
    for node_id, data in G.nodes(data=True):
        if data["node_type"] == "external_boundary":
            nodes_out.append(data)
            continue

        in_deg = G.in_degree(node_id)
        out_deg = G.out_degree(node_id)
        total_deg = in_deg + out_deg
        is_ghost = node_id not in reachable and in_deg == 0 and out_deg == 0

        if node_id in entry_points:
            role = "entry_point"
        elif is_ghost:
            role = "ghost_code"
        elif out_deg == 0 and in_deg > 0:
            role = "core_utility"
        else:
            role = "service"

        bus_factor_risk = total_deg >= 3 and data["unique_authors"] == 1

        node_dict = {
            "id": node_id,
            "label": data["label"],
            "folder": data["folder"],
            "node_type": "file",
            "role": role,
            "language": data["language"],
            "loc": data["loc"],
            "churn": data["churn"],
            "unique_authors": data["unique_authors"],
            "bus_factor_risk": bus_factor_risk,
            "is_ghost": is_ghost,
            "risk_score": data["risk_score"],
            "security_flags": data["security_flags"],
            "definitions": data["definitions"],
            "code": data["code"],
        }
        G.nodes[node_id].update(node_dict)
        nodes_out.append(node_dict)

    edges_out: List[Dict] = []
    for u, v, edata in G.edges(data=True):
        edges_out.append(
            {
                "id": f"{u}->{v}",
                "source": u,
                "target": v,
                "imported_symbols": edata.get("imported_symbols", []),
                "is_circular": edata.get("is_circular", False),
            }
        )

    return G, nodes_out, edges_out, circular_dependencies