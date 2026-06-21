"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { AppData } from "@/lib/types";
import { buildBriefing } from "@/lib/briefing";

/**
 * Pinned operational briefing at the top of the working-set pane. It answers the
 * officer's first question — "what do I focus on?" — by narrating the precomputed
 * data for the current station scope: criticals, what's heating up, the top stops
 * with visit windows, the worst repeat plate, and a concrete recommendation. All
 * deterministic and data-derived (no LLM, no new claims); collapsible so it never
 * fights the worklist for space.
 */
export default function DailyBriefing({ data }: { data: AppData }) {
  const stationFilter = useStore((s) => s.stationFilter);
  const [open, setOpen] = useState(true);
  const b = buildBriefing(data, stationFilter);

  return (
    <section
      aria-label="Operational briefing"
      className="shrink-0 border-b border-slate-4 bg-slate-1 px-4 py-3"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold text-text-primary">
          Briefing <span className="font-normal text-text-secondary">· {b.scope}</span>
        </h2>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="-mr-1 shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-text-secondary transition-colors duration-100 ease-in-out hover:bg-slate-2 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
        >
          {open ? "Hide" : "Show"}
        </button>
      </div>

      {open && (
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-sm leading-snug text-text-primary">{b.summary}</p>

          {b.highlights.length > 0 && (
            <ul className="flex flex-col gap-1">
              {b.highlights.map((h, i) => (
                <li
                  key={i}
                  className="flex gap-2 text-xs leading-snug text-text-secondary"
                >
                  <span
                    aria-hidden
                    className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent-primary/70"
                  />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          )}

          <p className="rounded-md bg-slate-2 px-2.5 py-1.5 text-xs leading-snug text-text-primary">
            <span className="font-medium text-accent-primary">Recommend</span> · {b.recommendation}
          </p>

          {b.asOf && (
            <p className="text-[11px] text-text-muted">
              From enforcement data through {b.asOf}.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
