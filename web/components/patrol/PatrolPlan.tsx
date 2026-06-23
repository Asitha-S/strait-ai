"use client";

import { useId, useEffect } from "react";
import { useStore } from "@/lib/store";
import { visibleHotspots } from "@/lib/select";
import {
  topKCells,
  coverageAtK,
  teamRoutes,
  deriveTeamCount,
  naiveCells,
  routeCells,
} from "@/lib/patrol";
import { placeLine } from "@/lib/format";
import type { Hotspot, Coverage } from "@/lib/types";
import ExportRoster from "./ExportRoster";

export interface PatrolPlanProps {
  hotspots: Hotspot[];
  coverage: Coverage;
}

/** 0.35 -> "35"; keep one decimal under 10% so small reaches don't round to a flat 0. */
function formatPct(coverage: number): string {
  return (coverage * 100).toFixed(coverage < 0.1 ? 1 : 0);
}

/**
 * One stop on the patrol route. Reuses the WorklistRow vocabulary (whole row is
 * one button, place reads top-down, the impact number sits in a quiet right
 * rail) so the plan stays one system with the worklist. The visit window — the
 * officer's "be there at" — leads the place line in mono so it scans as a time,
 * and is repeated to the screen reader / hover via `title`. Click flies the map
 * + opens the dossier via selectCell.
 */
function StopRow({ cell, stop }: { cell: Hotspot; stop: number }) {
  const selectCell = useStore((s) => s.selectCell);
  const selectedCellId = useStore((s) => s.selectedCellId);
  const isSelected = cell.cell_id === selectedCellId;

  return (
    <button
      type="button"
      aria-current={isSelected ? "true" : undefined}
      onClick={() => selectCell(cell.cell_id)}
      title={`Visit ${cell.area} around ${cell.best_window}`}
      className={`group flex w-full items-start gap-3 border-b border-slate-4 px-4 py-3 text-left transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-primary ${
        isSelected ? "bg-slate-2" : "hover:bg-slate-2"
      }`}
    >
      {/* Stop ordinal — a quiet route position, not a hero number. */}
      <span
        className="mt-0.5 w-7 shrink-0 font-mono text-sm text-text-secondary tabular-nums"
        aria-hidden
      >
        {stop}
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <h4 className="truncate text-sm font-semibold text-text-primary">{cell.area}</h4>
          {cell.is_critical && (
            <span className="shrink-0 text-xs font-medium text-accent-alert">Critical</span>
          )}
        </div>

        <p className="truncate text-xs text-text-secondary">{placeLine(cell)}</p>
      </div>

      {/* Right rail: the one number this stop ranks by. The visit window leads
          the plan header and is on hover here (`title`); keeping it off the row
          text keeps the plan scannable and the impact column clean. */}
      <div className="flex shrink-0 flex-col items-end gap-1 pl-1">
        <span
          className={`font-mono text-base leading-none tabular-nums ${
            cell.is_critical ? "text-accent-alert" : "text-text-primary"
          }`}
        >
          {Math.round(cell.cis_100)}
        </span>
        <span className="text-[11px] text-text-secondary">impact</span>
      </div>
    </button>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
      <p className="text-sm font-medium text-text-primary">Nothing to patrol in this scope</p>
      <p className="text-xs text-text-secondary">
        No hotspots match the current filters — widen the station or clear the
        Critical / Repeat filters to build a plan.
      </p>
    </div>
  );
}

/**
 * Patrol-plan mode — takes over the working-set pane while planMode is on. It
 * turns the currently-scoped hotspots + a patrol count K into a station-grouped,
 * time-windowed stop list an officer could carry, fronted by an HONEST coverage
 * headline.
 *
 * Demo-safe coverage: the headline % comes ONLY from coverageAtK(coverage,
 * planK) — read off the precomputed coverage curve — and is NEVER re-summed
 * from the cells shown in the browser. The cell selection (topKCells) and the
 * coverage claim (coverageAtK) are deliberately separate concerns so a filtered
 * scope can never silently inflate the citywide-impact number.
 */
export default function PatrolPlan({ hotspots, coverage }: PatrolPlanProps) {
  const sliderId = useId();
  const stationFilter = useStore((s) => s.stationFilter);
  const criticalOnly = useStore((s) => s.criticalOnly);
  const repeatOnly = useStore((s) => s.repeatOnly);
  const planK = useStore((s) => s.planK);
  const setPlanK = useStore((s) => s.setPlanK);

  // Honour the live sidebar scope, then pick the top-K cells by priority.
  const scoped = visibleHotspots(hotspots, { stationFilter, criticalOnly, repeatOnly });
  const chosen = topKCells(scoped, planK);
  const baselineMode = useStore((s) => s.baselineMode);
  const setBaselineMode = useStore((s) => s.setBaselineMode);
  const setTeamRoutes = useStore((s) => s.setTeamRoutes);

  // The slider can never out-run the data: cap K at whatever the precomputed
  // curve supports (its max_k) or the number of scoped hotspots, whichever is
  // smaller — so every K maps to a real coverage point and a real stop.
  const sliderMax = Math.max(1, Math.min(coverage.curve_max_k || scoped.length, scoped.length));

  // The ONLY source of the displayed coverage %. Read from the curve, never
  // re-summed from `chosen`.
  const pct = formatPct(coverageAtK(coverage, planK));

  // The lead stop — highest-priority cell in scope — and its recommended visit
  // window. Surfaced once in the header as the plan's "be on site by" cue; each
  // stop carries its own window on hover (StopRow `title`).
  const lead = chosen[0];

  // Compute routes: baseline uses volume-sorted naive, AI uses priority-sorted chosen
  const nTeams = deriveTeamCount(planK);
  const routes = baselineMode
    ? teamRoutes(routeCells(naiveCells(scoped, planK)), Math.min(deriveTeamCount(naiveCells(scoped, planK).length), 4))
    : teamRoutes(chosen, nTeams);

  useEffect(() => { setTeamRoutes(routes); }, [routes, setTeamRoutes]);
  useEffect(() => { return () => setTeamRoutes([]); }, [setTeamRoutes]);

  const totalStops = routes.reduce((s, r) => s + r.stops.length, 0);
  const allCells = routes.flatMap((r) => r.stops);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Headline + control — the honest ROI line and the K dial that drives it. */}
      <header className="flex shrink-0 flex-col gap-3 border-b border-slate-4 px-4 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="truncate text-sm font-semibold text-text-primary">Patrol plan</h2>
            <p className="truncate text-xs text-text-secondary">
              {stationFilter ? (
                <>
                  Scoped to <span className="text-text-primary">{stationFilter}</span>
                </>
              ) : (
                "All Bengaluru"
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ExportRoster
              cells={allCells}
              planK={planK}
              stationFilter={stationFilter}
              coveragePct={pct}
            />
          </div>
        </div>

        {/* The claim. Coverage % is an inline labelled stat (accent-primary),
            not a hero number — the sentence carries it. The citywide coverage
            curve only describes the citywide top-K, so we show the % ROI line
            ONLY for the unscoped (All Bengaluru) plan. When a station is scoped,
            the stops below are that station's top-K — a different set the
            citywide curve doesn't describe — so we state the deployment plainly
            instead of attaching a mismatched citywide %. */}
        {stationFilter ? (
          <p className="text-sm leading-snug text-text-primary">
            <span className="font-mono text-base font-semibold tabular-nums text-accent-primary">
              {planK}
            </span>{" "}
            {planK === 1 ? "patrol" : "patrols"} across{" "}
            <span className="text-text-primary">{stationFilter}</span>&rsquo;s top hotspots.
          </p>
        ) : (
          <p className="text-sm leading-snug text-text-primary">
            <span className="font-mono text-base font-semibold tabular-nums text-accent-primary">
              {planK}
            </span>{" "}
            {planK === 1 ? "patrol" : "patrols"} &rarr; cover{" "}
            <span className="font-mono text-base font-semibold tabular-nums text-accent-primary">
              {pct}%
            </span>{" "}
            of citywide congestion impact.
          </p>
        )}

        {lead && (
          <p className="text-xs text-text-secondary">
            Start at <span className="text-text-primary">{lead.area}</span>, visit{" "}
            <span className="font-mono tabular-nums text-text-primary">{lead.best_window}</span>
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor={sliderId} className="text-xs font-medium text-text-secondary">
              Patrol units
            </label>
            <span className="font-mono text-xs text-text-primary tabular-nums">{planK}</span>
          </div>
          <input
            id={sliderId}
            type="range"
            min={1}
            max={sliderMax}
            step={1}
            value={Math.min(planK, sliderMax)}
            onChange={(e) => setPlanK(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-3 accent-accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
            aria-valuetext={
              stationFilter
                ? `${planK} patrols across ${stationFilter}'s top hotspots`
                : `${planK} patrols, ${pct} percent of citywide congestion impact`
            }
          />
          <div className="flex justify-between text-[11px] text-text-secondary">
            <span>1</span>
            <span>{sliderMax}</span>
          </div>
        </div>

        {/* Baseline / AI priority toggle */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-4 px-4 py-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBaselineMode(!baselineMode)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                baselineMode
                  ? "bg-slate-3 text-text-secondary"
                  : "bg-accent-primary/15 text-accent-primary"
              }`}
            >
              {baselineMode ? "Naive (by volume)" : "AI priority"}
            </button>
            <span className="text-[11px] text-text-secondary">
              {baselineMode
                ? `${totalStops} stops by raw count`
                : `${totalStops} stops by CIS priority`}
            </span>
          </div>
        </div>
      </header>

      {/* The carried plan: team-grouped routes. */}
      {routes.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="flex flex-1 flex-col overflow-y-auto" aria-label="Patrol route by teams">
          {routes.map((r) => (
            <section key={r.team} aria-label={`Team ${r.team + 1}`}>
              <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-4 bg-slate-1 px-4 py-2">
                <span
                  className="inline-block h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: `rgba(${r.color[0]}, ${r.color[1]}, ${r.color[2]}, 0.8)` }}
                  aria-hidden
                />
                <h3 className="truncate text-xs font-semibold text-text-primary">
                  Team {r.team + 1}
                </h3>
                <span className="ml-auto font-mono text-[11px] text-text-secondary tabular-nums">
                  {r.stops.length} {r.stops.length === 1 ? "stop" : "stops"}
                </span>
              </div>
              <ul className="flex flex-col">
                {r.stops.map((cell, i) => (
                  <li key={cell.cell_id}>
                    <StopRow cell={cell} stop={i + 1} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
