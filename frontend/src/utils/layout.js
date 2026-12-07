import dagre from 'dagre';

const NODE_WIDTH = 250;
const NODE_HEIGHT = 96;

/**
 * Applies Dagre auto-layout (TB or LR) to React Flow nodes and edges.
 */
export function getLayoutedElements(nodes, edges, direction = 'LR') {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: direction,
    nodesep: 55,
    ranksep: 110,
    edgesep: 25,
  });

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  const layoutedNodes = nodes.map((node) => {
    const pos = dagreGraph.node(node.id);
    return {
      ...node,
      targetPosition: direction === 'LR' ? 'left' : 'top',
      sourcePosition: direction === 'LR' ? 'right' : 'bottom',
      position: {
        x: pos.x - NODE_WIDTH / 2,
        y: pos.y - NODE_HEIGHT / 2,
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

/**
 * Computes upstream Blast Radius via reverse BFS:
 * - hop1: direct dependents importing targetNodeId (Amber)
 * - hop2Plus: cascading transitive dependents (Red)
 */
export function computeBlastRadius(targetNodeId, edges) {
  const hop1 = new Set();
  const hop2Plus = new Set();

  if (!targetNodeId) return { hop1, hop2Plus };

  // Reverse adjacency: target -> [sources that depend on target]
  const reverseAdj = new Map();
  edges.forEach((e) => {
    if (!reverseAdj.has(e.target)) reverseAdj.set(e.target, []);
    reverseAdj.get(e.target).push(e.source);
  });

  const visited = new Set([targetNodeId]);
  const queue = [{ id: targetNodeId, depth: 0 }];

  while (queue.length > 0) {
    const { id, depth } = queue.shift();
    const callers = reverseAdj.get(id) || [];
    for (const caller of callers) {
      if (!visited.has(caller)) {
        visited.add(caller);
        const nextDepth = depth + 1;
        if (nextDepth === 1) {
          hop1.add(caller);
        } else {
          hop2Plus.add(caller);
        }
        queue.push({ id: caller, depth: nextDepth });
      }
    }
  }

  return { hop1, hop2Plus };
}

/**
 * Computes downstream Request Journey from an entry point to all reachable sinks.
 */
export function computeDownstreamJourney(startNodeId, edges) {
  const visitedNodes = new Set();
  const visitedEdges = new Set();

  if (!startNodeId) return { visitedNodes, visitedEdges };

  const adj = new Map();
  edges.forEach((e) => {
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source).push(e);
  });

  visitedNodes.add(startNodeId);
  const queue = [startNodeId];

  while (queue.length > 0) {
    const curr = queue.shift();
    const outEdges = adj.get(curr) || [];
    for (const edge of outEdges) {
      visitedEdges.add(edge.id);
      if (!visitedNodes.has(edge.target)) {
        visitedNodes.add(edge.target);
        queue.push(edge.target);
      }
    }
  }

  return { visitedNodes, visitedEdges };
}

/**
 * Live client-side cycle detection (used when user severs edges in What-If Simulator).
 */
export function detectLiveCircularEdges(nodes, edges) {
  const adj = new Map();
  nodes.forEach((n) => adj.set(n.id, []));
  edges.forEach((e) => {
    if (adj.has(e.source)) {
      adj.get(e.source).push({ target: e.target, edgeId: e.id });
    }
  });

  const circularEdgeIds = new Set();
  const cycles = [];

  for (const startNode of nodes) {
    const stack = [{ node: startNode.id, path: [startNode.id], edgePath: [] }];
    while (stack.length > 0) {
      const { node, path, edgePath } = stack.pop();
      if (path.length > 7) continue;
      for (const { target, edgeId } of adj.get(node) || []) {
        if (target === startNode.id && path.length >= 2) {
          edgePath.forEach((eid) => circularEdgeIds.add(eid));
          circularEdgeIds.add(edgeId);
          cycles.push([...path]);
        } else if (!path.includes(target)) {
          stack.push({
            node: target,
            path: [...path, target],
            edgePath: [...edgePath, edgeId],
          });
        }
      }
    }
  }

  return { circularEdgeIds, cycleCount: Math.floor(cycles.length / 2) };
}