"use client";

import { useStore } from "@/lib/store";
import { SEQUENTIAL_HEX } from "@/lib/design/tokens";

const LAYER_INFO: Record<
  string,
  { label: string; unit: string; desc: string }
> = {
  impact: {
    label: "Congestion impact",
    unit: "0–100",
    desc: "Violation frequency, severity, junction proximity & peak concentration",
  },
  forecast: {
    label: "Forecast risk",
    unit: "0–1",
    desc: "ML probability of recurrence in the next 7 days",
  },
  enforcement: {
    label: "Enforcement load",
    unit: "0–1",
    desc: "Ticket volume vs city max — highlights enforcement gaps",
  },
};

export default function Legend() {
  const activeLayer = useStore((s) => s.activeLayer);
  const info = LAYER_INFO[activeLayer];

  return (
    <div className="absolute bottom-3 left-3 z-10 flex flex-col gap-1.5 rounded-md border border-slate-4 bg-slate-1/90 px-3 py-2.5 backdrop-blur-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-text-primary">
          {info.label}
        </span>
        <span className="text-[11px] leading-none text-text-muted">
          {info.unit}
        </span>
      </div>
      <div className="flex h-2 w-32 overflow-hidden rounded-[3px]">
        {SEQUENTIAL_HEX.map((color, i) => (
          <div key={i} className="flex-1" style={{ backgroundColor: color }} />
        ))}
      </div>
      <div className="flex justify-between">
        <span className="text-[11px] leading-none text-text-muted">Low</span>
        <span className="text-[11px] leading-none text-text-muted">High</span>
      </div>
      <p className="max-w-[200px] text-[11px] leading-snug text-text-muted">
        {info.desc}
      </p>
    </div>
  );
}
