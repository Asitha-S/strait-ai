"use client";

import { useStore, type Layer } from "@/lib/store";

interface LayerOption {
  value: Layer;
  label: string;
}

const LAYER_OPTIONS: LayerOption[] = [
  { value: "burden", label: "Burden" },
  { value: "risk", label: "Risk" },
  { value: "criticality", label: "Criticality" },
  { value: "confidence", label: "Confidence" },
];

/**
 * Floating segmented control for the map's layer mode. Sits top-left over
 * the map, matching the credible-dark ops console: a quiet, standard
 * affordance (no invented control), restrained to slate surface + the
 * single cool accent for the active state.
 */
export default function LayerSwitcher() {
  const activeLayer = useStore((s) => s.activeLayer);
  const setLayer = useStore((s) => s.setLayer);
  const activeIndex = LAYER_OPTIONS.findIndex((o) => o.value === activeLayer);

  return (
    <div
      role="radiogroup"
      aria-label="Map layer"
      className="absolute left-4 top-4 z-10 inline-flex items-center gap-0.5 rounded-md border border-slate-4 bg-slate-1/95 p-1 text-sm shadow-[0_4px_16px_rgba(0,0,0,0.4)] backdrop-blur-sm"
    >
      {LAYER_OPTIONS.map((option, index) => {
        const isActive = index === activeIndex;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => setLayer(option.value)}
            className={`rounded-[5px] px-3 py-1.5 font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary ${
              isActive
                ? "bg-accent-primary/15 text-accent-primary"
                : "text-text-secondary hover:bg-slate-3 hover:text-text-primary"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
