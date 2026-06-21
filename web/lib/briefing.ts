import type { AppData, Hotspot } from "./types";
import { hourLabel } from "./format";
import { visibleHotspots } from "./select";

/**
 * A deterministic, data-derived operational briefing — the "what do I focus on"
 * an officer wants, generated from the precomputed artifacts (no LLM, no
 * backend, no new claims). Every line restates something already in the data;
 * it deliberately avoids any congestion-reduction or causal language, and the
 * citywide coverage % only appears unscoped (mirroring the patrol plan's rule).
 */
export interface Briefing {
  scope: string;
  /** Last date in the dataset — the briefing summarises the data window, not "today". */
  asOf: string;
  summary: string;
  highlights: string[];
  recommendation: string;
}

function pct(frac: number): number {
  return Math.round(frac * 100);
}

export function buildBriefing(data: AppData, stationFilter: string | null): Briefing {
  const scope = stationFilter ?? "All Bengaluru";
  const asOf = data.kpis?.date_end ?? "";
  const cells: Hotspot[] = visibleHotspots(data.hotspots, {
    stationFilter,
    criticalOnly: false,
    repeatOnly: false,
  });

  if (cells.length === 0) {
    return {
      scope,
      asOf,
      summary: `No hotspots in scope for ${scope}.`,
      highlights: [],
      recommendation: "Widen the station scope to build a plan.",
    };
  }

  const nCritical = cells.filter((c) => c.is_critical).length;
  const station = stationFilter ? data.stations.find((s) => s.name === stationFilter) : null;
  const peak = station ? station.peak_hour : data.kpis.peak_hour;

  const byPriority = [...cells].sort((a, b) => b.priority - a.priority);
  const top = byPriority.slice(0, 3);
  const heating = cells
    .filter((c) => c.anomaly_flag)
    .sort((a, b) => b.anomaly_score - a.anomaly_score)
    .slice(0, 2);

  // Top repeat plate across the scoped cells (enforcement-record counts).
  const plates = new Map<string, { count: number; type: string }>();
  for (const c of cells) {
    for (const o of c.repeat_offenders ?? []) {
      const cur = plates.get(o.vehicle_number);
      if (cur) cur.count += o.count;
      else plates.set(o.vehicle_number, { count: o.count, type: o.vehicle_type });
    }
  }
  const topPlate = [...plates.entries()].sort((a, b) => b[1].count - a[1].count)[0];

  // Highest forecast-risk cell that isn't already a top-priority stop.
  const fc = [...cells].sort((a, b) => b.risk_next_week - a.risk_next_week)[0];

  const summary =
    `${scope}: ${cells.length} hotspot${cells.length === 1 ? "" : "s"}, ` +
    `${nCritical} critical. Enforcement activity is busiest around ${hourLabel(peak)}.`;

  const highlights: string[] = [];
  if (heating.length) {
    highlights.push(
      `Heating up: ${heating.map((c) => c.area).join(", ")} — week-over-week activity rising.`,
    );
  }
  if (top.length) {
    highlights.push(
      `Top stops: ${top.map((c) => `${c.area} (${c.best_window})`).join("; ")}.`,
    );
  }
  if (fc && fc.risk_next_week > 0 && !top.some((t) => t.cell_id === fc.cell_id)) {
    highlights.push(`Watch ${fc.area} — highest forecast recurrence risk into next week.`);
  }
  if (topPlate) {
    highlights.push(
      `Repeat plate ${topPlate[0]} (${topPlate[1].type}) — ${topPlate[1].count} tickets in scope.`,
    );
  }

  const recommendation = stationFilter
    ? `Start at ${top[0].area} (${top[0].best_window}); clear the ${nCritical} critical ` +
      `hotspot${nCritical === 1 ? "" : "s"} first.`
    : `Build a patrol plan — ${data.coverage.headline.k} patrols cover ~` +
      `${pct(data.coverage.headline.coverage)}% of citywide congestion impact.`;

  return { scope, asOf, summary, highlights, recommendation };
}
