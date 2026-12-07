import React, { useState } from 'react';
import {
  GitBranch,
  Play,
  Compass,
  EyeOff,
  Shield,
  Loader2,
  Sparkles,
  Activity,
  Flame,
  Network,
  Scissors,
} from 'lucide-react';

const DNA_COLORS = {
  Python: 'bg-sky-500',
  TypeScript: 'bg-blue-500',
  JavaScript: 'bg-amber-400',
  Go: 'bg-cyan-400',
  Rust: 'bg-orange-500',
  Java: 'bg-red-500',
  CSS: 'bg-pink-500',
  HTML: 'bg-emerald-500',
};

const MODES = [
  { id: 'architecture', label: 'Architecture & Cycles', icon: Network },
  { id: 'journey', label: 'Request Journey', icon: Activity },
  { id: 'blast', label: 'Blast Radius & What-If', icon: Scissors },
  { id: 'security', label: 'Security Heatmap', icon: Shield },
  { id: 'churn', label: 'Churn & Ghost Radar', icon: Flame },
];

export default function TopBar({
  onAnalyze,
  isAnalyzing,
  progressMessage,
  repoMeta,
  lens,
  setLens,
  activeMode,
  setActiveMode,
  hideUtilities,
  setHideUtilities,
  showExternal,
  setShowExternal,
  onStartTour,
  tourActive,
}) {
  const [urlInput, setUrlInput] = useState('https://github.com/pallets/click');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (urlInput.trim() && !isAnalyzing) {
      onAnalyze(urlInput.trim());
    }
  };

  const dnaEntries = repoMeta?.dna ? Object.entries(repoMeta.dna) : [];

  return (
    <header className="border-b border-slate-800 bg-[#111827] px-4 py-2.5 flex flex-col gap-2.5 z-20">
      {/* Row 1: Brand, Repo URL Input, DNA Bar, Guided Tour */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shadow-md shadow-indigo-600/30">
            <GitBranch className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
              CODE FLOW
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                SANDBOX
              </span>
            </h1>
          </div>
        </div>

        {/* Repo URL Form */}
        <form onSubmit={handleSubmit} className="flex-1 max-w-xl flex items-center gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://github.com/owner/repository"
            className="flex-1 bg-[#0B0F19] border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={isAnalyzing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Analyzing
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Analyze
              </>
            )}
          </button>
        </form>

        {/* Progress Pill or Codebase DNA Bar */}
        <div className="flex items-center gap-3">
          {isAnalyzing ? (
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-950/80 border border-indigo-500/40 text-xs font-mono text-indigo-300">
              <Sparkles className="w-3.5 h-3.5 animate-pulse text-indigo-400" />
              <span>{progressMessage || 'Initializing...'}</span>
            </div>
          ) : dnaEntries.length > 0 ? (
            <div className="hidden xl:flex flex-col gap-1 min-w-[210px]">
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>CODEBASE DNA</span>
                <span>
                  {dnaEntries
                    .slice(0, 2)
                    .map(([k, v]) => `${k} ${v}%`)
                    .join(' · ')}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden flex">
                {dnaEntries.map(([lang, pct]) => (
                  <div
                    key={lang}
                    style={{ width: `${pct}%` }}
                    title={`${lang}: ${pct}%`}
                    className={`${DNA_COLORS[lang] || 'bg-slate-400'} h-full`}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {repoMeta?.tour_steps?.length > 0 && (
            <button
              onClick={onStartTour}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                tourActive
                  ? 'bg-indigo-600 border-indigo-400 text-white'
                  : 'bg-[#1E293B] border-slate-700 hover:border-indigo-500 text-slate-200'
              }`}
            >
              <Compass className="w-3.5 h-3.5 text-indigo-400" />
              Guided Tour
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Visualizer Modes, Abstraction Lens, Canvas Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
        {/* 5 Visualizer Mode Switcher */}
        <div className="flex items-center gap-1 bg-[#0B0F19] p-1 rounded-lg border border-slate-800 overflow-x-auto">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = activeMode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setActiveMode(m.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Right Controls: Lens Switcher + Filter Toggles */}
        <div className="flex items-center gap-2">
          {/* Abstraction Lens */}
          <div className="flex items-center bg-[#0B0F19] p-0.5 rounded-lg border border-slate-800 text-xs">
            <span className="px-2 text-[10px] font-mono text-slate-500 uppercase">Lens</span>
            {['eli5', 'developer', 'architect'].map((l) => (
              <button
                key={l}
                onClick={() => setLens(l)}
                className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors ${
                  lens === l
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {l === 'eli5' ? 'ELI5' : l}
              </button>
            ))}
          </div>

          {/* Hide Utilities Toggle */}
          <button
            onClick={() => setHideUtilities(!hideUtilities)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors ${
              hideUtilities
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#0B0F19] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            Hide Utilities
          </button>

          {/* Show External Boundaries Toggle */}
          <button
            onClick={() => setShowExternal(!showExternal)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors ${
              showExternal
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                : 'bg-[#0B0F19] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            External Boundaries
          </button>
        </div>
      </div>
    </header>
  );
}