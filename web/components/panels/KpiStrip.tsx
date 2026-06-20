import type { CityKpis, Meta } from "@/lib/types";

const MONTH_ABBR = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** "2023-11-10" -> "Nov 2023" — parsed from the YYYY-MM-DD prefix, no Date()/TZ involved. */
function formatMonthYear(isoDate: string): string {
  const [year, month] = isoDate.split("-");
  const monthIndex = Number(month) - 1;
  const label = MONTH_ABBR[monthIndex] ?? month;
  return `${label} ${year}`;
}

function formatDateRange(start: string, end: string): string {
  return `${formatMonthYear(start)}–${formatMonthYear(end)}`;
}

function formatHour(hour: number): string {
  const period = hour < 12 ? "AM" : "PM";
  const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelveHour} ${period}`;
}

function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

interface KpiCellProps {
  label: string;
  value: string;
  tone?: "default" | "alert";
}

function KpiCell({ label, value, tone = "default" }: KpiCellProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
        {label}
      </span>
      <span
        className={`font-mono text-lg leading-none ${
          tone === "alert" ? "text-accent-alert" : "text-text-primary"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

export interface KpiStripProps {
  kpis: CityKpis;
  meta: Meta;
}

export default function KpiStrip({ kpis, meta }: KpiStripProps) {
  return (
    <div className="flex items-center gap-6" role="group" aria-label="Citywide key metrics">
      <KpiCell
        label="Coverage window"
        value={formatDateRange(kpis.date_start, kpis.date_end)}
      />
      <span className="h-8 w-px bg-slate-4" aria-hidden />
      <KpiCell label="Violations" value={formatCount(kpis.total_violations)} />
      <span className="h-8 w-px bg-slate-4" aria-hidden />
      <KpiCell label="Hotspots" value={formatCount(meta.n_hotspots)} />
      <span className="h-8 w-px bg-slate-4" aria-hidden />
      <KpiCell
        label="Critical hotspots"
        value={formatCount(kpis.n_critical_hotspots)}
        tone="alert"
      />
      <span className="h-8 w-px bg-slate-4" aria-hidden />
      <KpiCell label="Peak hour" value={formatHour(kpis.peak_hour)} />
    </div>
  );
}
