"use client";

import { useStore } from "@/lib/store";
import { placeLine } from "@/lib/format";
import type { Hotspot } from "@/lib/types";

export interface WorklistRowProps {
  hotspot: Hotspot;
  /** 1-based position in the current (filtered + sorted) worklist. */
  rank: number;
}

/**
 * One officer-facing worklist entry. The full row is a single button so the
 * whole place is one target. It reads top-down as a PLACE — area name, then
 * its street address + landmark, then which station owns it and when to be
 * there — never the raw grid cell_id (lat/lng identity is deliberately absent
 * from the visible row; the cell_id only flows through to selectCell on click).
 */
export default function WorklistRow({ hotspot, rank }: WorklistRowProps) {
  const selectCell = useStore((s) => s.selectCell);
  const selectedCellId = useStore((s) => s.selectedCellId);
  const isSelected = hotspot.cell_id === selectedCellId;

  return (
    <button
      type="button"
      aria-current={isSelected ? "true" : undefined}
      onClick={() => selectCell(hotspot.cell_id)}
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

      {/* Place identity + context — the legible core of the row. */}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-sm font-semibold text-text-primary">
            {hotspot.area}
          </h3>
          {hotspot.is_critical && (
            <span className="shrink-0 text-xs font-medium text-accent-alert">
              Critical
            </span>
          )}
        </div>

        {/* Address + nearest-junction landmark. */}
        <p className="truncate text-xs text-text-secondary">{placeLine(hotspot)}</p>

        {/* Who owns it · when to be there · what's happening. */}
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-secondary">
          <span className="text-text-primary">{hotspot.police_station}</span>
          <span aria-hidden className="text-slate-5">
            &middot;
          </span>
          <span>
            peak{" "}
            <span className="font-mono text-text-primary tabular-nums">
              {hotspot.best_window}
            </span>
          </span>
          <span aria-hidden className="text-slate-5">
            &middot;
          </span>
          <span>{hotspot.dominant_pattern}</span>
        </p>

        {hotspot.context_tags.length > 0 && (
          <ul className="mt-0.5 flex flex-wrap gap-1">
            {hotspot.context_tags.map((tag) => (
              <li
                key={tag}
                className="rounded-full border border-slate-4 bg-slate-2 px-2 py-0.5 text-[11px] text-text-secondary group-hover:bg-slate-3"
              >
                {tag}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Right rail: the two numbers an officer ranks by. */}
      <div className="flex shrink-0 flex-col items-end gap-1 pl-1">
        <div className="flex items-baseline gap-1">
          {hotspot.anomaly_flag && (
            <span
              className="font-mono text-xs text-accent-alert"
              aria-label="trending up"
              title="Getting worse vs recent baseline"
            >
              ▲
            </span>
          )}
          <span
            className={`font-mono text-base leading-none tabular-nums ${
              hotspot.is_critical ? "text-accent-alert" : "text-text-primary"
            }`}
          >
            {Math.round(hotspot.cis_100)}
          </span>
        </div>
        <span className="text-[11px] text-text-secondary">impact</span>
        <span className="mt-0.5 font-mono text-xs text-text-secondary tabular-nums">
          {hotspot.volume.toLocaleString("en-US")}
        </span>
        <span className="text-[11px] text-text-secondary">tickets</span>
      </div>
    </button>
  );
}
