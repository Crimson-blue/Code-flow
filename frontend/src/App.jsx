import React, { useState, useMemo, useCallback } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import TopBar from './components/TopBar.jsx';
import FlowCanvas from './components/FlowCanvas.jsx';
import SideDrawer from './components/SideDrawer.jsx';
import OnboardingTour from './components/OnboardingTour.jsx';
import {
  computeBlastRadius,
  computeDownstreamJourney,
  detectLiveCircularEdges,
} from './utils/layout.js';

export default function App() {
  const [repoMeta, setRepoMeta] = useState(null);
  const [allNodes, setAllNodes] = useState([]);
  const [allEdges, setAllEdges] = useState([]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progressMessage, setProgressMessage] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Studio UI Controls
  const [lens, setLens] = useState('developer');
  const [activeMode, setActiveMode] = useState('architecture');
  const [hideUtilities, setHideUtilities] = useState(false);
  const [showExternal, setShowExternal] = useState(true);

  // Interactive Selection, What-If Severing, Tour & Drawer
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [highlightedLine, setHighlightedLine] = useState(null);
  const [activeTab, setActiveTab] = useState('brief');
  const [severMode, setSeverMode] = useState(false);
  const [severedEdgeIds, setSeveredEdgeIds] = useState(new Set());

  const [tourActive, setTourActive] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [focusTrigger, setFocusTrigger] = useState(null);

  // Stream SSE analysis from FastAPI backend
  const handleAnalyze = async (repoUrl) => {
    setIsAnalyzing(true);
    setErrorBanner('');
    setProgressMessage('Connecting to Code Flow engine...');
    setSeveredEdgeIds(new Set());
    setSelectedNodeId(null);
    setTourActive(false);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_url: repoUrl }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}: Failed to start analysis stream.`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          const lines = block.split('\n');
          let eventType = 'message';
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('event: ')) eventType = line.slice(7).trim();
            if (line.startsWith('data: ')) dataStr = line.slice(6).trim();
          }

          if (!dataStr) continue;
          const parsed = JSON.parse(dataStr);

          if (eventType === 'progress') {
            setProgressMessage(parsed.message);
          } else if (eventType === 'error') {
            setErrorBanner(parsed.message);
          } else if (eventType === 'result') {
            setRepoMeta(parsed.repo_meta);
            setAllNodes(parsed.nodes || []);
            setAllEdges(parsed.edges || []);
            setActiveTab('brief');
          }
        }
      }
    } catch (err) {
      setErrorBanner(err.message || 'Analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Apply visibility filters ("Hide Utilities" & "Show External Boundaries")
  const visibleNodes = useMemo(() => {
    return allNodes.filter((n) => {
      if (!showExternal && n.node_type === 'external_boundary') return false;
      if (hideUtilities && n.role === 'core_utility') return false;
      return true;
    });
  }, [allNodes, showExternal, hideUtilities]);

  const visibleEdges = useMemo(() => {
    const visibleIds = new Set(visibleNodes.map((n) => n.id));
    return allEdges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
  }, [allEdges, visibleNodes]);

  // Active edges excluding What-If severed edges
  const effectiveEdges = useMemo(
    () => visibleEdges.filter((e) => !severedEdgeIds.has(e.id)),
    [visibleEdges, severedEdgeIds]
  );

  // Live Blast Radius calculation
  const blastRadius = useMemo(
    () => computeBlastRadius(selectedNodeId, effectiveEdges),
    [selectedNodeId, effectiveEdges]
  );

  // Live Downstream Request Journey calculation
  const journeyData = useMemo(
    () => computeDownstreamJourney(selectedNodeId, effectiveEdges),
    [selectedNodeId, effectiveEdges]
  );

  // Live Circular Dependency recalculation when edges are severed
  const { circularEdgeIds: liveCircularEdgeIds, cycleCount: liveCycleCount } = useMemo(
    () => detectLiveCircularEdges(visibleNodes, effectiveEdges),
    [visibleNodes, effectiveEdges]
  );

  const selectedNode = useMemo(
    () => allNodes.find((n) => n.id === selectedNodeId) || null,
    [allNodes, selectedNodeId]
  );

  const handleSelectNode = useCallback((nodeId) => {
    setSelectedNodeId(nodeId);
    setHighlightedLine(null);
    setActiveTab('inspector');
  }, []);

  const handleToggleSeverEdge = useCallback((edgeId) => {
    setSeveredEdgeIds((prev) => {
      const next = new Set(prev);
      if (next.has(edgeId)) next.delete(edgeId);
      else next.add(edgeId);
      return next;
    });
  }, []);

  const handleCitationClick = useCallback((filePath, line) => {
    setSelectedNodeId(filePath);
    setHighlightedLine(line);
    setActiveTab('inspector');
    setFocusTrigger({ nodeId: filePath, ts: Date.now() });
  }, []);

  const handleStartTour = () => {
    if (!repoMeta?.tour_steps?.length) return;
    setTourIndex(0);
    setTourActive(true);
    const firstStep = repoMeta.tour_steps[0];
    if (firstStep) {
      setSelectedNodeId(firstStep.node_id);
      setActiveTab('inspector');
    }
  };

  const handleTourStepChange = (nextIdx) => {
    setTourIndex(nextIdx);
    const step = repoMeta?.tour_steps?.[nextIdx];
    if (step) {
      setSelectedNodeId(step.node_id);
      setActiveTab('inspector');
    }
  };

  const tourStepNodeId =
    tourActive && repoMeta?.tour_steps?.[tourIndex]
      ? repoMeta.tour_steps[tourIndex].node_id
      : null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0F19] text-slate-100">
      <TopBar
        onAnalyze={handleAnalyze}
        isAnalyzing={isAnalyzing}
        progressMessage={progressMessage}
        repoMeta={repoMeta}
        lens={lens}
        setLens={setLens}
        activeMode={activeMode}
        setActiveMode={setActiveMode}
        hideUtilities={hideUtilities}
        setHideUtilities={setHideUtilities}
        showExternal={showExternal}
        setShowExternal={setShowExternal}
        onStartTour={handleStartTour}
        tourActive={tourActive}
      />

      {errorBanner && (
        <div className="bg-red-950/90 border-b border-red-500/50 px-4 py-2 text-xs font-mono text-red-200 flex items-center justify-between">
          <span>Error: {errorBanner}</span>
          <button
            onClick={() => setErrorBanner('')}
            className="text-red-300 hover:text-white underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1 flex overflow-hidden relative">
        <ReactFlowProvider>
          <FlowCanvas
            rawNodes={visibleNodes}
            rawEdges={visibleEdges}
            lens={lens}
            activeMode={activeMode}
            selectedNodeId={selectedNodeId}
            onSelectNode={handleSelectNode}
            blastRadius={blastRadius}
            journeyData={journeyData}
            severMode={severMode}
            setSeverMode={setSeverMode}
            severedEdgeIds={severedEdgeIds}
            onToggleSeverEdge={handleToggleSeverEdge}
            onResetSeveredEdges={() => setSeveredEdgeIds(new Set())}
            liveCircularEdgeIds={liveCircularEdgeIds}
            liveCycleCount={liveCycleCount}
            tourStepNodeId={tourStepNodeId}
            focusTrigger={focusTrigger}
          />
        </ReactFlowProvider>

        {tourActive && (
          <OnboardingTour
            steps={repoMeta?.tour_steps || []}
            currentIndex={tourIndex}
            onChangeIndex={handleTourStepChange}
            onClose={() => setTourActive(false)}
          />
        )}

        <SideDrawer
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          repoMeta={repoMeta}
          allNodes={allNodes}
          allEdges={allEdges}
          selectedNode={selectedNode}
          lens={lens}
          activeMode={activeMode}
          blastRadius={blastRadius}
          journeyData={journeyData}
          severedEdgeIds={severedEdgeIds}
          highlightedLine={highlightedLine}
          onCitationClick={handleCitationClick}
        />
      </main>
    </div>
  );
}