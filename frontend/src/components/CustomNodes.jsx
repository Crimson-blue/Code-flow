import React from 'react';
import { Handle, Position } from '@xyflow/react';
import {
  Database,
  Globe,
  Cloud,
  Terminal,
  FileCode2,
  ShieldAlert,
  Ghost,
  Users,
  Play,
  Layers,
  Wrench,
} from 'lucide-react';

export function FileNode({ data }) {
  const {
    label,
    folder,
    role,
    loc,
    churn,
    bus_factor_risk,
    is_ghost,
    risk_score,
    summaries,
    lens,
    visualState,
    activeMode,
    isTourActive,
  } = data;

  const summaryText = summaries?.[lens] || summaries?.developer || '';

  // Compute dynamic border & background styling based on active visualizer mode
  let borderClass = 'border-slate-700/80 bg-[#1E293B]';
  let shadowClass = 'shadow-lg shadow-black/40';
  let opacityClass = 'opacity-100';

  if (visualState?.dimmed) {
    opacityClass = 'opacity-20';
  } else if (is_ghost && activeMode === 'churn') {
    opacityClass = 'opacity-50';
  }

  if (isTourActive) {
    borderClass = 'border-indigo-400 bg-indigo-950/80 ring-2 ring-indigo-500/50';
  } else if (visualState?.selected) {
    borderClass = 'border-sky-400 bg-slate-800 ring-2 ring-sky-400/40';
  } else if (activeMode === 'blast') {
    if (visualState?.blastHop === 1) {
      borderClass = 'border-amber-500 bg-amber-950/40 ring-1 ring-amber-500/40';
    } else if (visualState?.blastHop === 2) {
      borderClass = 'border-red-500 bg-red-950/40 ring-1 ring-red-500/40';
    }
  } else if (activeMode === 'security') {
    if (risk_score >= 2) {
      borderClass = 'border-red-500 bg-red-950/50';
    } else if (risk_score === 1) {
      borderClass = 'border-amber-500 bg-amber-950/40';
    } else {
      borderClass = 'border-emerald-500/60 bg-emerald-950/20';
    }
  } else if (activeMode === 'churn') {
    if (is_ghost) {
      borderClass = 'border-dashed border-slate-500 bg-slate-900/60';
    } else if (churn >= 10) {
      borderClass = 'border-orange-500 bg-orange-950/30';
    } else if (churn >= 5) {
      borderClass = 'border-amber-500/70 bg-[#1E293B]';
    }
  } else if (is_ghost) {
    borderClass = 'border-dashed border-slate-600 bg-[#1E293B]/75';
  }

  const RoleIcon =
    role === 'entry_point'
      ? Play
      : role === 'core_utility'
      ? Wrench
      : role === 'ghost_code'
      ? Ghost
      : Layers;

  return (
    <div
      className={`w-[250px] rounded-lg border px-3 py-2.5 transition-all duration-200 ${borderClass} ${shadowClass} ${opacityClass}`}
    >
      <Handle type="target" position={Position.Left} className="!bg-slate-400 !w-2 !h-2 !border-0" />

      {/* Header Row */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <RoleIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-mono text-xs font-semibold text-slate-100 truncate" title={label}>
            {label}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {risk_score > 0 && (
            <span
              title={`${risk_score} security warning(s)`}
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium ${
                risk_score >= 2
                  ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}
            >
              <ShieldAlert className="w-2.5 h-2.5" />
              {risk_score}
            </span>
          )}
          {bus_factor_risk && (
            <span
              title="Bus Factor = 1 (Single author on high-centrality file)"
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/40"
            >
              <Users className="w-2.5 h-2.5" />
              BF:1
            </span>
          )}
        </div>
      </div>

      {/* Folder & Metrics Subheader */}
      <div className="flex items-center justify-between mt-1 text-[10px] font-mono text-slate-400">
        <span className="truncate max-w-[145px]">{folder === '.' ? '/' : folder}</span>
        <span>
          {loc}L · {churn}c
        </span>
      </div>

      {/* Active Lens Summary */}
      <p className="mt-1.5 text-[11px] leading-snug text-slate-300 line-clamp-2">
        {summaryText}
      </p>

      <Handle type="source" position={Position.Right} className="!bg-sky-400 !w-2 !h-2 !border-0" />
    </div>
  );
}

export function ExternalBoundaryNode({ data }) {
  const { id, label, summaries, lens, visualState, isTourActive } = data;
  const summaryText = summaries?.[lens] || summaries?.developer || '';

  const Icon = id.includes('Database')
    ? Database
    : id.includes('HTTP')
    ? Globe
    : id.includes('Cloud')
    ? Cloud
    : Terminal;

  const opacityClass = visualState?.dimmed ? 'opacity-20' : 'opacity-100';
  const highlightClass = isTourActive
    ? 'border-indigo-400 ring-2 ring-indigo-500/50'
    : visualState?.selected
    ? 'border-cyan-300 ring-2 ring-cyan-400/40'
    : 'border-cyan-500/60';

  return (
    <div
      className={`w-[240px] rounded-xl border-2 bg-slate-900/95 px-3 py-2.5 shadow-lg shadow-cyan-950/30 transition-all duration-200 ${highlightClass} ${opacityClass}`}
    >
      <Handle type="target" position={Position.Left} className="!bg-cyan-400 !w-2.5 !h-2.5 !border-0" />
      <div className="flex items-center gap-2">
        <div className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">
            Trust Boundary
          </div>
          <div className="text-xs font-semibold text-slate-100 truncate">{label}</div>
        </div>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-slate-300 line-clamp-2">{summaryText}</p>
    </div>
  );
}