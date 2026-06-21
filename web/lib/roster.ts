import type { Hotspot } from "./types";
import { placeLine } from "./format";

/** A station block of the patrol plan — same shape PatrolPlan groups into. */
export interface RosterStation {
  station: string;
  cells: Hotspot[];
}

export interface RosterMeta {
  planK: number;
  stationFilter: string | null;
  /** Pre-formatted citywide coverage %, e.g. "38" (only meaningful unscoped). */
  coveragePct: string;
  /** Human-readable generation timestamp. */
  generatedAt: string;
}

/**
 * The scope/claim line. Mirrors PatrolPlan's honesty rule: the citywide coverage
 * % only describes the unscoped (All Bengaluru) top-K, so a station-scoped roster
 * states the deployment plainly and never attaches the mismatched citywide %.
 */
function scopeLine(meta: RosterMeta): string {
  const units = `${meta.planK} ${meta.planK === 1 ? "patrol" : "patrols"}`;
  if (meta.stationFilter) {
    return `${meta.stationFilter} · ${units} across its top hotspots`;
  }
  return `All Bengaluru · ${units} → ${meta.coveragePct}% of citywide congestion impact`;
}

/** Plain-text roster — used for the WhatsApp share (WhatsApp *bold* markdown). */
export function buildRosterText(groups: RosterStation[], meta: RosterMeta): string {
  const lines: string[] = [
    "*Strait AI — Weekly Patrol Roster*",
    "Bengaluru Traffic Police · parking-induced congestion",
    `Generated: ${meta.generatedAt}`,
    `Scope: ${scopeLine(meta)}`,
    "",
  ];
  for (const g of groups) {
    lines.push(`*${g.station}* (${g.cells.length} ${g.cells.length === 1 ? "stop" : "stops"})`);
    g.cells.forEach((c, i) => {
      const crit = c.is_critical ? " — CRITICAL" : "";
      lines.push(
        `${i + 1}. ${c.area} · visit ${c.best_window} · impact ${Math.round(c.cis_100)}${crit}`,
      );
    });
    lines.push("");
  }
  lines.push("Windows are recommended visit times · stops ranked by congestion impact.");
  return lines.join("\n").trim();
}

/** Share link that opens WhatsApp (web/app) with the roster pre-filled. */
export function whatsappHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Self-contained printable HTML document for the roster. Opened in a new window
 * and printed (Save as PDF) — a downloadable report a field unit can carry. No
 * external assets so it prints identically offline.
 */
export function buildRosterHtml(groups: RosterStation[], meta: RosterMeta): string {
  const totalStops = groups.reduce((n, g) => n + g.cells.length, 0);

  const sections = groups
    .map((g) => {
      const rows = g.cells
        .map(
          (c, i) => `
        <tr>
          <td class="num">${i + 1}</td>
          <td>${esc(c.area)}${c.is_critical ? ' <span class="crit">CRITICAL</span>' : ""}</td>
          <td class="place">${esc(placeLine(c))}</td>
          <td class="win">${esc(c.best_window)}</td>
          <td class="num impact">${Math.round(c.cis_100)}</td>
        </tr>`,
        )
        .join("");
      return `
      <section>
        <h2>${esc(g.station)} <span class="count">${g.cells.length} ${g.cells.length === 1 ? "stop" : "stops"}</span></h2>
        <table>
          <thead><tr><th>#</th><th>Area</th><th>Place</th><th>Visit window</th><th class="r">Impact</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>`;
    })
    .join("");

  const body =
    sections ||
    '<p style="font-size:12px;color:#5b6470">No stops in the current scope.</p>';

  return `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<title>Strait AI — Weekly Patrol Roster</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #14181f; margin: 32px; }
  .head { border-bottom: 2px solid #14181f; padding-bottom: 12px; margin-bottom: 14px; }
  .head h1 { font-size: 18px; margin: 0 0 2px; letter-spacing: -0.01em; }
  .head .sub { font-size: 12px; color: #5b6470; }
  .meta { font-size: 12px; color: #2b313b; margin: 0 0 20px; line-height: 1.55; }
  .meta b { color: #14181f; }
  section { margin-bottom: 18px; page-break-inside: avoid; }
  h2 { font-size: 13px; margin: 0 0 6px; display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #c9ced6; padding-bottom: 4px; }
  h2 .count { font-size: 11px; font-weight: 500; color: #5b6470; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  th { text-align: left; color: #5b6470; font-weight: 600; padding: 4px 8px; border-bottom: 1px solid #e2e6eb; }
  th.r, td.impact { text-align: right; }
  td { padding: 5px 8px; border-bottom: 1px solid #eef1f4; vertical-align: top; }
  td.num { font-variant-numeric: tabular-nums; color: #5b6470; width: 30px; }
  td.impact { color: #14181f; font-weight: 600; }
  td.win { font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.place { color: #5b6470; }
  .crit { color: #c0392b; font-weight: 700; font-size: 10px; }
  .foot { margin-top: 22px; padding-top: 10px; border-top: 1px solid #c9ced6; font-size: 10.5px; color: #5b6470; line-height: 1.55; }
  @page { size: A4; margin: 14mm; }
  @media print { body { margin: 0; } }
</style></head>
<body>
  <div class="head">
    <h1>Strait AI — Weekly Patrol Roster</h1>
    <div class="sub">Bengaluru Traffic Police · parking-induced congestion intelligence</div>
  </div>
  <div class="meta">
    <b>Generated:</b> ${esc(meta.generatedAt)}<br />
    <b>Scope:</b> ${esc(scopeLine(meta))}<br />
    <b>Roster:</b> ${groups.length} ${groups.length === 1 ? "station" : "stations"}, ${totalStops} ${totalStops === 1 ? "stop" : "stops"}
  </div>
  ${body}
  <div class="foot">
    Stops are ranked by congestion-impact score; visit windows are recommended times derived from each location’s peak activity.
    Generated by Strait AI from Bengaluru parking-violation enforcement data &mdash; an operational prioritisation aid, not a legal record.
  </div>
</body></html>`;
}
