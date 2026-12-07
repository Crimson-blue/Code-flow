import React from 'react';
import { ChevronLeft, ChevronRight, X, Compass } from 'lucide-react';

export default function OnboardingTour({ steps, currentIndex, onChangeIndex, onClose }) {
  if (!steps || steps.length === 0) return null;
  const step = steps[currentIndex];
  if (!step) return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-lg rounded-xl bg-[#111827]/95 backdrop-blur-md border border-indigo-500/50 shadow-2xl shadow-indigo-950/60 p-4">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 text-xs font-mono text-indigo-400">
          <Compass className="w-4 h-4" />
          <span>
            GUIDED ONBOARDING QUEST · STEP {currentIndex + 1} OF {steps.length}
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
          title="Close Tour"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <h3 className="text-sm font-semibold text-white font-mono">{step.title}</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-300">{step.description}</p>

      <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-1">
          {steps.map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all ${
                idx === currentIndex ? 'w-5 bg-indigo-500' : 'w-1.5 bg-slate-700'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            disabled={currentIndex === 0}
            onClick={() => onChangeIndex(currentIndex - 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1E293B] hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          {currentIndex < steps.length - 1 ? (
            <button
              onClick={() => onChangeIndex(currentIndex + 1)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
            >
              Next Step
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={onClose}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
            >
              Finish Quest
            </button>
          )}
        </div>
      </div>
    </div>
  );
}