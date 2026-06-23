"use client";

import {
  buildRosterHtml,
  buildRosterText,
  whatsappHref,
  type RosterStation,
} from "@/lib/roster";
import { groupByStation } from "@/lib/patrol";
import type { Hotspot } from "@/lib/types";

export interface ExportRosterProps {
  cells: Hotspot[];
  planK: number;
  stationFilter: string | null;
  /** Pre-formatted citywide coverage % from PatrolPlan (curve-derived). */
  coveragePct: string;
}

function nowStamp(): string {
  return new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Export the current patrol plan as a field-ready roster: a printable PDF (a
 * downloadable report a unit can carry) or a WhatsApp share (how rosters
 * actually reach officers). Browser-only — builds from the in-memory plan, no
 * backend. The pure builders live in lib/roster.ts (unit-tested); this component
 * only handles the click → window side effects.
 */
export default function ExportRoster({
  cells,
  planK,
  stationFilter,
  coveragePct,
}: ExportRosterProps) {
  const groups: RosterStation[] = groupByStation(cells);
  const disabled = groups.length === 0;
  const meta = () => ({ planK, stationFilter, coveragePct, generatedAt: nowStamp() });

  function handlePdf() {
    const win = window.open("", "_blank");
    if (!win) return; // popup blocked — silently no-op, user can retry
    win.document.open();
    win.document.write(buildRosterHtml(groups, meta()));
    win.document.close();
    win.focus();
    // Let the new document lay out before invoking the print dialog.
    setTimeout(() => {
      try {
        win.print();
      } catch {
        /* user can still print manually from the opened report */
      }
    }, 350);
  }

  function handleWhatsApp() {
    const text = buildRosterText(groups, meta());
    window.open(whatsappHref(text), "_blank", "noopener,noreferrer");
  }

  const cls =
    "shrink-0 rounded-md border border-slate-4 bg-slate-2 px-2.5 py-1 text-xs font-medium text-text-primary transition-colors duration-100 ease-in-out hover:border-slate-5 hover:bg-slate-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-4 disabled:hover:bg-slate-2";

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={handlePdf}
        disabled={disabled}
        title="Export the patrol roster as a printable PDF"
        className={cls}
      >
        Export PDF
      </button>
      <button
        type="button"
        onClick={handleWhatsApp}
        disabled={disabled}
        title="Share the roster to WhatsApp"
        className={cls}
      >
        WhatsApp
      </button>
    </div>
  );
}
