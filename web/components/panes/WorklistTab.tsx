"use client";

import { useStore } from "@/lib/store";
import { visibleHotspots, sortHotspots } from "@/lib/select";
import type { Hotspot } from "@/lib/types";
import WorklistRow from "./WorklistRow";

export interface WorklistTabProps {
  hotspots: Hotspot[];
}

/** Empty state that teaches what to do, not a bare "0 results". */
function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-6 py-10 text-center">
      <p className="text-sm font-medium text-text-primary">
        No hotspots match these filters
      </p>
      <p className="text-xs text-text-secondary">
        Widen the station or clear the Critical / Repeat filters to see more places.
      </p>
    </div>
  );
}

/**
 * The officer's ranked daily worklist. Reads the live filters + sort off the
 * store, applies them through the shared selectors, and lists each surviving
 * hotspot as a place-legible row in priority order. Scrolls within the pane;
 * the row count headline keeps the list's scope honest at a glance.
 */
export default function WorklistTab({ hotspots }: WorklistTabProps) {
  const stationFilter = useStore((s) => s.stationFilter);
  const criticalOnly = useStore((s) => s.criticalOnly);
  const repeatOnly = useStore((s) => s.repeatOnly);
  const sort = useStore((s) => s.sort);

  const rows = sortHotspots(
    visibleHotspots(hotspots, { stationFilter, criticalOnly, repeatOnly }),
    sort,
  );

  if (rows.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <p className="shrink-0 border-b border-slate-4 px-4 py-2 text-xs text-text-secondary">
        <span className="font-mono text-text-primary tabular-nums">{rows.length}</span>{" "}
        {rows.length === 1 ? "place" : "places"}
        {stationFilter ? (
          <>
            {" "}
            in <span className="text-text-primary">{stationFilter}</span>
          </>
        ) : null}
      </p>

      <ul className="flex flex-1 flex-col overflow-y-auto" aria-label="Hotspot worklist">
        {rows.map((hotspot, i) => (
          <li key={hotspot.cell_id}>
            <WorklistRow hotspot={hotspot} rank={i + 1} />
          </li>
        ))}
      </ul>
    </div>
  );
}
