"use client";

import { useStore } from "@/lib/store";
import { sortByExpected, trendMarker, expectedFor, type Metric } from "@/lib/forecast";
import type { StationForecast, StationWeekly } from "@/lib/types";

export interface StationListProps {
  forecast: StationForecast[];
  weeklyByName: Map<string, StationWeekly>;
  metric: Metric;
}

const TREND_GLYPH: Record<"up" | "flat" | "down", string> = { up: "↑", flat: "→", down: "↓" };
const TREND_LABEL: Record<"up" | "flat" | "down", string> = { up: "trending up", flat: "steady", down: "trending down" };
const TREND_CLASS: Record<"up" | "flat" | "down", string> = {
  up: "text-accent-primary",
  flat: "text-text-secondary",
  down: "text-text-secondary",
};

/** Left master list: stations sorted by next-week expected (busiest first), each with an
 * honest trend marker (forecast vs. the station's own recent average). */
export default function StationList({ forecast, weeklyByName, metric }: StationListProps) {
  const selectedStation = useStore((s) => s.selectedStation);
  const setSelectedStation = useStore((s) => s.setSelectedStation);
  const rows = sortByExpected(forecast, metric);

  return (
    <ul role="list" className="flex flex-col gap-0.5 overflow-y-auto">
      {rows.map((row) => {
        const active = row.name === selectedStation;
        const t = trendMarker(row, weeklyByName.get(row.name), metric);
        return (
          <li key={row.name}>
            <button
              type="button"
              onClick={() => setSelectedStation(row.name)}
              aria-current={active ? "true" : undefined}
              className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                active ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:bg-slate-2 hover:text-text-primary"
              }`}
            >
              <span className="truncate text-sm font-medium">{row.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
                {Math.round(expectedFor(row, metric))}
                <span aria-label={TREND_LABEL[t]} className={active ? "" : TREND_CLASS[t]}>{TREND_GLYPH[t]}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
