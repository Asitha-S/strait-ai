"use client";

import type { Hotspot } from "@/lib/types";
import { useStore } from "@/lib/store";

export interface HotspotCardsProps { hotspots: Hotspot[]; }

function placeName(h: Hotspot): string {
  return h.area || h.address || h.nearest_junction || h.police_station || h.cell_id;
}

/** Top-5 hotspots by CIS as place-named cards. Clicking jumps into the Hotspots page
 * with that cell selected — Overview is a front door, not a dead end. */
export default function HotspotCards({ hotspots }: HotspotCardsProps) {
  const setView = useStore((s) => s.setView);
  const selectCell = useStore((s) => s.selectCell);
  const top = [...hotspots].sort((a, b) => b.cis_100 - a.cis_100).slice(0, 5);

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {top.map((h) => (
        <button
          key={h.cell_id}
          type="button"
          onClick={() => { selectCell(h.cell_id); setView("hotspots"); }}
          className="flex flex-col gap-1.5 rounded-lg border border-slate-4 bg-slate-1 px-3 py-3.5 text-left transition-colors duration-100 ease-in-out hover:border-slate-5 hover:bg-slate-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary motion-reduce:transition-none"
        >
          <span className="truncate text-sm font-medium text-text-primary">{placeName(h)}</span>
          <span className="font-mono text-xs tabular-nums text-text-secondary">CIS {Math.round(h.cis_100)}</span>
        </button>
      ))}
    </div>
  );
}
