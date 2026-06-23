import type { AppData } from "@/lib/types";

const MONTH_ABBR = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/**
 * "2023-11-10" -> "Nov 2023". Parsed off the YYYY-MM-DD prefix by string
 * split — no `Date()` / UTC parsing, so the printed month never shifts a day
 * across timezones. The frozen dataset is Nov 2023 – Apr 2024.
 */
function formatMonthYear(isoDate: string): string {
  const [year, month] = isoDate.split("-");
  const label = MONTH_ABBR[Number(month) - 1] ?? month;
  return `${label} ${year}`;
}

/** Spaced en-dash range, e.g. "Nov 2023 – Apr 2024". */
function formatDateRange(start: string, end: string): string {
  return `${formatMonthYear(start)} – ${formatMonthYear(end)}`;
}

export interface HeaderProps {
  data: AppData;
}

/**
 * Thin operational pulse strip. App mark + identity on the left, a single
 * inline city-pulse line on the right. Restrained to the slate surface and
 * mono numerals — no validation / AUC / integrity content lives here (that
 * belongs to the evidence panels, not the chrome).
 */
export default function Header({ data }: HeaderProps) {
  const { date_start, date_end } = data.kpis;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-4 bg-slate-1 px-5">
      <div className="flex items-center gap-3">
        <div className="flex items-baseline gap-2 leading-none">
          <span className="font-mono text-sm font-medium tracking-[0.2em] text-accent-primary uppercase">Strait AI</span>
          <span className="hidden text-xs text-text-secondary sm:inline">
            Bengaluru BTP &middot; Congestion Intelligence
          </span>
        </div>
      </div>

      <p
        className="flex items-center gap-2 text-xs text-text-secondary"
        aria-label="Dataset timeline"
      >
        <span className="font-mono text-text-primary">
          {formatDateRange(date_start, date_end)}
        </span>
      </p>
    </header>
  );
}
