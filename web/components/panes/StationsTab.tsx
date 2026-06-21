"use client";

import { useStore } from "@/lib/store";
import { hourLabel } from "@/lib/format";
import type { Station } from "@/lib/types";

export interface StationsTabProps {
  stations: Station[];
}

/** Empty state that teaches what to do, not a bare "0 results". */
function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-6 py-10 text-center">
      <p className="text-sm font-medium text-text-primary">No stations to rank</p>
      <p className="text-xs text-text-secondary">
        Station rankings appear once hotspots are scored against their owning patch.
      </p>
    </div>
  );
}

interface StationRowProps {
  station: Station;
  /** 1-based position in the impact-ranked roll. */
  rank: number;
  /** Largest total_impact in the list — the bar's full-width reference. */
  maxImpact: number;
}

/**
 * One station in the impact-ranked roll, built on the WorklistRow vocabulary:
 * the whole row is a single button so the patch is one target, identity reads
 * top-down (name, then the load it carries), and the right rail carries the one
 * number it ranks by. The impact bar reuses the panel bar treatment
 * (slate-3 track · accent-primary fill) so the chrome stays one system. Click
 * scopes the worklist to this station (setStation also jumps back to Hotspots).
 */
function StationRow({ station, rank, maxImpact }: StationRowProps) {
  const setStation = useStore((s) => s.setStation);
  const stationFilter = useStore((s) => s.stationFilter);
  const isSelected = station.name === stationFilter;

  // Floor the bar so the lowest-ranked station still reads as a bar, not a gap.
  const widthPct = Math.max((station.total_impact / maxImpact) * 100, 4);

  return (
    <button
      type="button"
      aria-current={isSelected ? "true" : undefined}
      onClick={() => setStation(station.name)}
      className={`group flex w-full items-start gap-3 border-b border-slate-4 px-4 py-3 text-left transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-primary ${
        isSelected ? "bg-slate-2" : "hover:bg-slate-2"
      }`}
    >
      {/* Rank: a quiet ordinal, not a hero number. */}
      <span
        className="mt-0.5 w-7 shrink-0 font-mono text-sm text-text-secondary tabular-nums"
        aria-hidden
      >
        #{rank}
      </span>

      {/* Station identity + the load it carries. */}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-sm font-semibold text-text-primary">
            {station.name}
          </h3>
          {station.n_critical > 0 && (
            <span className="shrink-0 text-xs font-medium text-accent-alert">
              {station.n_critical} critical
            </span>
          )}
        </div>

        {/* Impact bar — the patch's share of citywide congestion load. */}
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-slate-3"
          role="presentation"
        >
          <div
            className="h-full rounded-full bg-accent-primary"
            style={{ width: `${widthPct}%` }}
          />
        </div>

        {/* How much · how concentrated · when it peaks. */}
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-secondary">
          <span className="text-text-primary">{station.n_hotspots} hotspots</span>
          <span aria-hidden className="text-slate-5">
            &middot;
          </span>
          <span>
            {station.total_violations.toLocaleString("en-US")} tickets
          </span>
          <span aria-hidden className="text-slate-5">
            &middot;
          </span>
          <span>
            peak{" "}
            <span className="font-mono text-text-primary tabular-nums">
              {hourLabel(station.peak_hour)}
            </span>
          </span>
        </p>
      </div>

      {/* Right rail: the one number a station ranks by. */}
      <div className="flex shrink-0 flex-col items-end gap-1 pl-1">
        <span className="font-mono text-base leading-none text-text-primary tabular-nums">
          {Math.round(station.total_impact)}
        </span>
        <span className="text-[11px] text-text-secondary">impact</span>
      </div>
    </button>
  );
}

/**
 * Police stations ranked by the congestion impact their patch carries — the
 * "how does my patch compare / is this my problem" view. Stations arrive
 * impact-sorted from the pipeline; we sort defensively anyway. Picking a station
 * scopes the worklist to it and drops back to the Hotspots tab.
 */
export default function StationsTab({ stations }: StationsTabProps) {
  if (stations.length === 0) {
    return <EmptyState />;
  }

  const ranked = stations.slice().sort((a, b) => b.total_impact - a.total_impact);
  const maxImpact = ranked[0].total_impact || 1;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <p className="shrink-0 border-b border-slate-4 px-4 py-2 text-xs text-text-secondary">
        <span className="font-mono text-text-primary tabular-nums">{ranked.length}</span>{" "}
        {ranked.length === 1 ? "station" : "stations"} by impact
      </p>

      <ul className="flex flex-1 flex-col overflow-y-auto" aria-label="Stations by impact">
        {ranked.map((station, i) => (
          <li key={station.name}>
            <StationRow station={station} rank={i + 1} maxImpact={maxImpact} />
          </li>
        ))}
      </ul>
    </div>
  );
}
