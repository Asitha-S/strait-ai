import type { CityKpis } from "@/lib/types";

interface Tile { label: string; value: string; accent?: boolean; }

export interface KpiRowProps { kpis: CityKpis; stationCount: number; }

/** Restrained city-pulse stat tiles. One accent reserved for the critical count.
 * No deltas, no gradient, no hero-metric template — honest numbers only. */
export default function KpiRow({ kpis, stationCount }: KpiRowProps) {
  const tiles: Tile[] = [
    { label: "tickets", value: kpis.total_violations.toLocaleString("en-US") },
    { label: "critical hotspots", value: kpis.n_critical_hotspots.toLocaleString("en-US"), accent: true },
    { label: "peak hour", value: `${String(kpis.peak_hour).padStart(2, "0")}:00` },
    { label: "police stations", value: stationCount.toLocaleString("en-US") },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="flex flex-col gap-1.5 rounded-lg border border-slate-4 bg-slate-1 px-4 py-4">
          <span
            className={`truncate font-mono text-2xl font-semibold tabular-nums ${t.accent ? "text-accent-alert" : "text-text-primary"}`}
          >
            {t.value}
          </span>
          <span className="text-xs text-text-secondary">{t.label}</span>
        </div>
      ))}
    </div>
  );
}
