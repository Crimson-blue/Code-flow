import React, { useEffect, useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  useReactFlow,
  Panel,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Scissors, RotateCcw, AlertTriangle } from 'lucide-react';
import { FileNode, ExternalBoundaryNode } from './CustomNodes.jsx';
import { getLayoutedElements } from '../utils/layout.js';

const nodeTypes = {
  file: FileNode,
  external_boundary: ExternalBoundaryNode,
};

export default function FlowCanvas({
  rawNodes,
  rawEdges,
  lens,
  activeMode,
  selectedNodeId,
  onSelectNode,
  blastRadius,
  journeyData,
  severMode,
  setSeverMode,
  severedEdgeIds,
  onToggleSeverEdge,
  onResetSeveredEdges,
  liveCircularEdgeIds,
  liveCycleCount,
  tourStepNodeId,
  focusTrigger,
}) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const { setCenter, fitView } = useReactFlow();

  // Compute layout whenever base topology changes
  const layoutedBase = useMemo(() => {
    if (!rawNodes.length) return { nodes: [], edges: [] };
    const rfNodes = rawNodes.map((n) => ({
      id: n.id,
      type: n.node_type === 'external_boundary' ? 'external_boundary' : 'file',
      data: { ...n },
      position: { x: 0, y: 0 },
    }));
    const rfEdges = rawEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      data: { ...e },
    }));
    return getLayoutedElements(rfNodes, rfEdges, 'LR');
  }, [rawNodes, rawEdges]);

  // Apply dynamic visual overlays (Lens, Mode highlights, Severed edges, Tour focus)
  useEffect(() => {
    const styledNodes = layoutedBase.nodes.map((node) => {
      const nid = node.id;
      const isSelected = nid === selectedNodeId;
      const isTourActive = nid === tourStepNodeId;

      let dimmed = false;
      let blastHop = 0;

      if (activeMode === 'journey' && journeyData.visitedNodes.size > 0) {
        dimmed = !journeyData.visitedNodes.has(nid);
      } else if (activeMode === 'blast' && selectedNodeId) {
        if (blastRadius.hop1.has(nid)) blastHop = 1;
        else if (blastRadius.hop2Plus.has(nid)) blastHop = 2;
        else if (!isSelected) dimmed = true;
      } else if (activeMode === 'security') {
        const isBoundary = node.data.node_type === 'external_boundary';
        if (!isBoundary && (node.data.risk_score || 0) === 0) {
          dimmed = true;
        }
      }

      return {
        ...node,
        data: {
          ...node.data,
          lens,
          activeMode,
          isTourActive,
          visualState: {
            selected: isSelected,
            dimmed,
            blastHop,
          },
        },
      };
    });

    const styledEdges = layoutedBase.edges.map((edge) => {
      const isSevered = severedEdgeIds.has(edge.id);
      const isCircular = liveCircularEdgeIds.has(edge.id);
      const inJourney = journeyData.visitedEdges.has(edge.id);

      let stroke = '#475569';
      let strokeWidth = 1.5;
      let animated = false;
      let opacity = 0.75;
      let strokeDasharray = undefined;

      if (isSevered) {
        stroke = '#64748B';
        strokeDasharray = '5 5';
        opacity = 0.25;
      } else if (isCircular) {
        stroke = '#EF4444';
        strokeWidth = 2.5;
        opacity = 1;
      } else if (activeMode === 'journey' && journeyData.visitedEdges.size > 0) {
        if (inJourney) {
          stroke = '#38BDF8';
          strokeWidth = 2.5;
          animated = true;
          opacity = 1;
        } else {
          opacity = 0.12;
        }
      } else if (activeMode === 'blast' && selectedNodeId) {
        if (edge.target === selectedNodeId || blastRadius.hop1.has(edge.target)) {
          stroke = '#F59E0B';
          strokeWidth = 2.2;
          opacity = 1;
        } else {
          opacity = 0.15;
        }
      }

      return {
        ...edge,
        animated,
        className: isCircular && !isSevered ? 'circular-edge' : '',
        label: isSevered ? '✂ Severed' : isCircular ? 'Cycle' : undefined,
        labelStyle: { fill: isSevered ? '#94A3B8' : '#FCA5A5', fontSize: 10, fontFamily: 'monospace' },
        labelBgStyle: { fill: '#0B0F19', fillOpacity: 0.85 },
        style: {
          stroke,
          strokeWidth,
          opacity,
          strokeDasharray,
          cursor: severMode ? 'crosshair' : 'pointer',
        },
      };
    });

    setNodes(styledNodes);
    setEdges(styledEdges);
  }, [
    layoutedBase,
    lens,
    activeMode,
    selectedNodeId,
    blastRadius,
    journeyData,
    severedEdgeIds,
    liveCircularEdgeIds,
    tourStepNodeId,
    severMode,
    setNodes,
    setEdges,
  ]);

  // Fit view when a new repository graph loads
  useEffect(() => {
    if (layoutedBase.nodes.length > 0) {
      setTimeout(() => fitView({ padding: 0.2, duration: 500 }), 60);
    }
  }, [layoutedBase, fitView]);

  // Smoothly pan/zoom to targeted node (from Tour or Chat citation click)
  useEffect(() => {
    const targetId = tourStepNodeId || focusTrigger?.nodeId;
    if (!targetId || !nodes.length) return;
    const found = nodes.find((n) => n.id === targetId);
    if (found) {
      setCenter(found.position.x + 125, found.position.y + 48, {
        zoom: 1.15,
        duration: 600,
      });
    }
  }, [tourStepNodeId, focusTrigger, nodes, setCenter]);

  return (
    <div className="flex-1 h-full relative bg-[#0B0F19]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        onNodeClick={(_, node) => onSelectNode(node.id)}
        onEdgeClick={(_, edge) => {
          if (severMode) {
            onToggleSeverEdge(edge.id);
          }
        }}
        minZoom={0.15}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#1E293B" gap={22} size={1} />
        <Controls className="!bg-[#111827] !border-slate-700 !text-slate-200 [&>button]:!bg-[#1E293B] [&>button]:!border-slate-700 [&>button:hover]:!bg-slate-700" />
        <MiniMap
          nodeColor={(n) =>
            n.data?.node_type === 'external_boundary'
              ? '#06B6D4'
              : n.data?.risk_score > 0
              ? '#EF4444'
              : '#4F46E5'
          }
          maskColor="rgba(11, 15, 25, 0.78)"
          className="!bg-[#111827] !border !border-slate-800 rounded-lg"
        />

        {/* Top-Left Contextual Mode Banner & What-If Edge Severing Controls */}
        <Panel position="top-left" className="flex flex-wrap items-center gap-2">
          {liveCycleCount > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-950/90 border border-red-500/50 text-xs font-mono text-red-200 shadow-lg">
              <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
              {liveCycleCount} Circular Cycle(s) Active
            </div>
          )}

          {activeMode === 'blast' && (
            <div className="flex items-center gap-2 bg-[#111827]/95 border border-slate-700 px-3 py-1.5 rounded-lg shadow-lg">
              <button
                onClick={() => setSeverMode(!severMode)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  severMode
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-[#1E293B] text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                {severMode ? 'Click Any Edge to Sever' : 'Simulate Sever Edge'}
              </button>

              {severedEdgeIds.size > 0 && (
                <button
                  onClick={onResetSeveredEdges}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-mono text-slate-300 hover:text-white bg-slate-800"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore ({severedEdgeIds.size})
                </button>
              )}

              <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono pl-2 border-l border-slate-700">
                <span className="text-amber-400">● 1-Hop ({blastRadius.hop1.size})</span>
                <span className="text-red-400">● 2+ Hop ({blastRadius.hop2Plus.size})</span>
              </div>
            </div>
          )}

          {activeMode === 'journey' && (
            <div className="bg-[#111827]/95 border border-sky-500/40 px-3 py-1.5 rounded-lg text-xs text-sky-200 shadow-lg">
              Click any entry point or service node to trace its downstream execution path to external sinks.
            </div>
          )}
        </Panel>
      </ReactFlow>
    </div>
  );
}