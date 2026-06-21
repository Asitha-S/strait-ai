"use client";

import type { Offender } from "@/lib/types";

export interface OffendersTabProps {
  offenders: Offender[];
}

/** Empty state that teaches what to do, not a bare "0 results". */
function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-6 py-10 text-center">
      <p className="text-sm font-medium text-text-primary">No repeat offenders</p>
      <p className="text-xs text-text-secondary">
        Vehicles cited across multiple hotspots surface here, citywide.
      </p>
    </div>
  );
}

interface OffenderRowProps {
  offender: Offender;
  /** 1-based position in the violation-ranked list. */
  rank: number;
}

/**
 * One repeat-offending vehicle, built on the WorklistRow vocabulary: a quiet
 * rank ordinal, identity reading top-down (plate, then what it is and where it
 * ranges), and the right rail carrying the one number it ranks by. The row is
 * static — an offender is a reference fact, not a place to dispatch a patrol —
 * so it is a list item, not a button (no invented affordance). The plate is
 * already anonymised at source; it is shown verbatim, in mono with the data
 * numbers, not masked here.
 */
function OffenderRow({ offender, rank }: OffenderRowProps) {
  return (
    <div className="flex w-full items-start gap-3 border-b border-slate-4 px-4 py-3 text-left">
      {/* Rank: a quiet ordinal, not a hero number. */}
      <span
        className="mt-0.5 w-7 shrink-0 font-mono text-sm text-text-secondary tabular-nums"
        aria-hidden
      >
        #{rank}
      </span>

      {/* Vehicle identity + how widely it ranges. */}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="truncate font-mono text-sm font-semibold text-text-primary">
          {offender.vehicle_number}
        </h3>
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-secondary">
          <span className="text-text-primary">{offender.vehicle_type}</span>
          <span aria-hidden className="text-slate-5">
            &middot;
          </span>
          <span>{offender.n_hotspots} hotspots</span>
        </p>
      </div>

      {/* Right rail: the count it ranks by. */}
      <div className="flex shrink-0 flex-col items-end gap-1 pl-1">
        <span className="font-mono text-base leading-none text-text-primary tabular-nums">
          {offender.violations.toLocaleString("en-US")}
        </span>
        <span className="text-[11px] text-text-secondary">violations</span>
      </div>
    </div>
  );
}

/**
 * Repeat-offending vehicles citywide, ranked by violation count. Offenders
 * arrive pre-ranked from the pipeline; we sort defensively anyway. Read-only
 * intelligence — who keeps reoffending and across how many hotspots — to back
 * up targeted enforcement.
 */
export default function OffendersTab({ offenders }: OffendersTabProps) {
  if (offenders.length === 0) {
    return <EmptyState />;
  }

  const ranked = offenders.slice().sort((a, b) => b.violations - a.violations);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <p className="shrink-0 border-b border-slate-4 px-4 py-2 text-xs text-text-secondary">
        <span className="font-mono text-text-primary tabular-nums">{ranked.length}</span>{" "}
        repeat {ranked.length === 1 ? "vehicle" : "vehicles"} citywide
      </p>

      <ul className="flex flex-1 flex-col overflow-y-auto" aria-label="Repeat offenders">
        {ranked.map((offender, i) => (
          <li key={offender.vehicle_number}>
            <OffenderRow offender={offender} rank={i + 1} />
          </li>
        ))}
      </ul>
    </div>
  );
}
