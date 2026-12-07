import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Code2,
  MessageSquare,
  FileOutput,
  AlertTriangle,
  Ghost,
  Users,
  ShieldAlert,
  Send,
  Copy,
  Check,
  Loader2,
} from 'lucide-react';
import { generateMermaidADR } from '../utils/mermaidExport.js';

const TABS = [
  { id: 'brief', label: 'Architecture Brief', icon: FileText },
  { id: 'inspector', label: 'Code Inspector', icon: Code2 },
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'export', label: 'Export ADR', icon: FileOutput },
];

export default function SideDrawer({
  activeTab,
  setActiveTab,
  repoMeta,
  allNodes,
  allEdges,
  selectedNode,
  lens,
  activeMode,
  blastRadius,
  journeyData,
  severedEdgeIds,
  highlightedLine,
  onCitationClick,
}) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Ask anything about data flows, security boundaries, or specific functions. Click any file:line citation to jump straight to that node.',
      citations: [],
    },
  ]);
  const [question, setQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const lineRefs = useRef({});

  // Scroll highlighted line into view inside Code Inspector
  useEffect(() => {
    if (activeTab === 'inspector' && highlightedLine && lineRefs.current[highlightedLine]) {
      lineRefs.current[highlightedLine].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeTab, highlightedLine, selectedNode]);

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!question.trim() || chatLoading || !repoMeta) return;

    const userQ = question.trim();
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', content: userQ }]);
    setChatLoading(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo_url: repoMeta.repo_url,
          commit_sha: repoMeta.commit_sha,
          question: userQ,
        }),
      });
      const data = await resp.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer || 'No response generated.',
          citations: data.citations || [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Failed to reach AST RAG chat endpoint. Verify the backend server is running.',
          citations: [],
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const adrMarkdown = generateMermaidADR({
    repoMeta,
    selectedNode,
    activeMode,
    blastRadius,
    journeyNodes: journeyData.visitedNodes,
    severedEdgeIds,
    allNodes,
    allEdges,
  });

  const handleCopyADR = () => {
    navigator.clipboard.writeText(adrMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const ghostNodes = allNodes.filter((n) => n.is_ghost);
  const busFactorNodes = allNodes.filter((n) => n.bus_factor_risk);
  const circularDeps = repoMeta?.circular_dependencies || [];

  return (
    <aside className="w-[410px] max-w-full border-l border-slate-800 bg-[#111827] flex flex-col h-full z-10">
      {/* Tab Navigation */}
      <div className="grid grid-cols-4 border-b border-slate-800 bg-[#0B0F19]/60">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 text-[11px] font-medium border-b-2 transition-colors ${
                active
                  ? 'border-indigo-500 text-white bg-[#111827]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate">{t.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {/* 1. ARCHITECTURE BRIEF */}
        {activeTab === 'brief' && (
          <div className="space-y-4">
            {!repoMeta ? (
              <div className="text-xs text-slate-400 leading-relaxed bg-[#1E293B]/60 border border-slate-800 rounded-lg p-4">
                Enter a public GitHub repository URL in the top bar and click <strong>Analyze</strong> to extract Tree-sitter AST dependencies, trust boundaries, and multi-lens summaries.
              </div>
            ) : (
              <>
                <div className="rounded-lg bg-[#1E293B] border border-slate-700/80 p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1.5">
                    <span>SYSTEM ARCHITECTURE</span>
                    <span>@{repoMeta.commit_sha}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-200">{repoMeta.summary}</p>
                </div>

                {/* Circular Dependencies */}
                <div className="rounded-lg bg-[#1E293B] border border-slate-700/80 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-400 mb-2">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Circular Dependencies ({circularDeps.length})
                  </div>
                  {circularDeps.length === 0 ? (
                    <p className="text-xs text-slate-400">Clean DAG — zero import cycles detected.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {circularDeps.slice(0, 8).map((cycle, idx) => (
                        <li
                          key={idx}
                          className="text-[11px] font-mono text-red-200 bg-red-950/40 border border-red-500/30 rounded px-2 py-1 break-all"
                        >
                          {cycle.join(' → ')} → {cycle[0]}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Bus Factor Warnings */}
                <div className="rounded-lg bg-[#1E293B] border border-slate-700/80 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-300 mb-2">
                    <Users className="w-3.5 h-3.5" />
                    Bus Factor = 1 Bottlenecks ({busFactorNodes.length})
                  </div>
                  {busFactorNodes.length === 0 ? (
                    <p className="text-xs text-slate-400">No single-author high-centrality bottlenecks.</p>
                  ) : (
                    <div className="space-y-1">
                      {busFactorNodes.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => onCitationClick(n.id, 1)}
                          className="w-full text-left text-[11px] font-mono text-slate-200 hover:bg-slate-700/60 px-2 py-1 rounded flex justify-between"
                        >
                          <span className="truncate">{n.id}</span>
                          <span className="text-purple-300 shrink-0">{n.churn} commits</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ghost Code Cleanup Candidates */}
                <div className="rounded-lg bg-[#1E293B] border border-slate-700/80 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-2">
                    <Ghost className="w-3.5 h-3.5 text-slate-400" />
                    Ghost Code Candidates ({ghostNodes.length})
                  </div>
                  {ghostNodes.length === 0 ? (
                    <p className="text-xs text-slate-400">All internal modules are reachable from entry points.</p>
                  ) : (
                    <div className="space-y-1">
                      {ghostNodes.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => onCitationClick(n.id, 1)}
                          className="w-full text-left text-[11px] font-mono text-slate-300 hover:bg-slate-700/60 px-2 py-1 rounded truncate"
                        >
                          {n.id}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* 2. CODE INSPECTOR */}
        {activeTab === 'inspector' && (
          <div className="space-y-3">
            {!selectedNode ? (
              <div className="text-xs text-slate-400 bg-[#1E293B]/60 border border-slate-800 rounded-lg p-4">
                Click any node on the canvas to inspect its multi-lens summary, security flags, Git metrics, and source code.
              </div>
            ) : (
              <>
                <div className="rounded-lg bg-[#1E293B] border border-slate-700 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-sky-300 break-all">
                      {selectedNode.id}
                    </span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                      {selectedNode.role}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-slate-200 leading-relaxed">
                    {selectedNode.summaries?.[lens] || selectedNode.summaries?.developer}
                  </p>

                  {selectedNode.node_type === 'file' && (
                    <div className="mt-2.5 pt-2 border-t border-slate-700/80 flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>{selectedNode.loc} LOC</span>
                      <span>{selectedNode.churn} commits</span>
                      <span>{selectedNode.unique_authors} author(s)</span>
                    </div>
                  )}
                </div>

                {/* Security Flags */}
                {selectedNode.security_flags?.length > 0 && (
                  <div className="rounded-lg bg-red-950/40 border border-red-500/40 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-red-300">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Security & Trust Flags
                    </div>
                    {selectedNode.security_flags.map((flag, idx) => (
                      <div key={idx} className="text-[11px] font-mono text-red-200">
                        • {flag}
                      </div>
                    ))}
                  </div>
                )}

                {/* Line-Numbered Source Code */}
                {selectedNode.code ? (
                  <div className="rounded-lg bg-[#0B0F19] border border-slate-800 overflow-x-auto">
                    <pre className="text-[11px] font-mono leading-5 py-2">
                      {selectedNode.code.split('\n').map((line, idx) => {
                        const lineNum = idx + 1;
                        const isHighlighted = lineNum === highlightedLine;
                        return (
                          <div
                            key={lineNum}
                            ref={(el) => (lineRefs.current[lineNum] = el)}
                            className={`flex px-2 ${
                              isHighlighted
                                ? 'bg-indigo-500/30 border-l-2 border-indigo-400'
                                : 'hover:bg-slate-800/40'
                            }`}
                          >
                            <span className="w-9 shrink-0 select-none text-slate-600 text-right pr-3">
                              {lineNum}
                            </span>
                            <span className="text-slate-200 whitespace-pre">{line}</span>
                          </div>
                        );
                      })}
                    </pre>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic p-2">
                    Virtual trust-boundary node (no local source file).
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* 3. AST RAG AI CHAT */}
        {activeTab === 'chat' && (
          <div className="flex flex-col h-full">
            <div className="flex-1 space-y-3 overflow-y-auto pb-3">
              {messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg p-3 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600/25 border border-indigo-500/40 text-slate-100 ml-6'
                      : 'bg-[#1E293B] border border-slate-700/80 text-slate-200 mr-4'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>

                  {msg.citations?.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-700/70 flex flex-wrap gap-1.5">
                      {msg.citations.map((c, cIdx) => (
                        <button
                          key={cIdx}
                          onClick={() => onCitationClick(c.file_path, c.line)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/30 border border-sky-500/40 text-[11px] font-mono text-sky-300 transition-colors"
                        >
                          {c.file_path}:{c.line}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {chatLoading && (
                <div className="flex items-center gap-2 text-xs font-mono text-slate-400 px-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                  Querying AST vector index...
                </div>
              )}
            </div>

            <form onSubmit={handleSendChat} className="pt-2 border-t border-slate-800 flex gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={!repoMeta || chatLoading}
                placeholder={repoMeta ? 'Ask about auth, DB sinks, routing...' : 'Analyze a repo first...'}
                className="flex-1 bg-[#0B0F19] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={!repoMeta || chatLoading || !question.trim()}
                className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        {/* 4. EXPORT ADR / PR DIAGRAM */}
        {activeTab === 'export' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Mermaid.js + Markdown Impact Brief
              </span>
              <button
                onClick={handleCopyADR}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : 'Copy Markdown'}
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-[#0B0F19] border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap leading-relaxed">
              {adrMarkdown}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}