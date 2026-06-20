import { useStore } from "../../lib/store";
import type { Hotspot, Meta } from "../../lib/types";

const DOW_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export interface ScorecardProps {
  hotspots: Hotspot[];
  meta: Meta;
}

function formatPct(t: number): string {
  return `${Math.round(t * 100)}%`;
}

interface ShareBarProps {
  label: string;
  value: number;
}

function ShareBar({ label, value }: ShareBarProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-xs text-text-secondary">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-3">
        <div
          className="h-full rounded-full bg-accent-primary"
          style={{ width: formatPct(value) }}
        />
      </div>
      <span className="w-10 shrink-0 text-right font-mono text-xs text-text-primary">
        {formatPct(value)}
      </span>
    </div>
  );
}

/** Honest severity-mix copy. Never "blind spot" / "ignored" / "hidden congestion". */
function severityMixLabel(tier: Hotspot["gap_tier"], divergenceOk: boolean): string {
  if (!divergenceOk) {
    if (tier === "under") {
      return "severity-mix: high-severity profile, lighter ticketing (divergence not statistically established)";
    }
    if (tier === "over") {
      return "severity-mix: lower-severity profile, heavier ticketing (divergence not statistically established)";
    }
    return "severity-mix: ticketing tracks severity profile (divergence not statistically established)";
  }
  if (tier === "under") return "severity-mix: under-ticketed for severity";
  if (tier === "over") return "severity-mix: over-ticketed for severity";
  return "severity-mix: ticketing tracks severity";
}

function severityMixTone(tier: Hotspot["gap_tier"]): string {
  if (tier === "under") return "text-accent-alert";
  if (tier === "over") return "text-accent-primary";
  return "text-text-secondary";
}

function DowChart({ values, labels }: { values: number[]; labels: readonly string[] }) {
  const max = Math.max(...values, 1e-6);
  return (
    <div className="flex items-end gap-1.5" role="img" aria-label="Weekly forecast profile, Monday through Sunday">
      {values.map((v, i) => (
        <div key={labels[i]} className="flex flex-1 flex-col items-center gap-1">
          <div className="flex h-12 w-full items-end overflow-hidden rounded-sm bg-slate-3">
            <div
              className="w-full rounded-sm bg-accent-primary/70"
              style={{ height: `${Math.max((v / max) * 100, 4)}%` }}
            />
          </div>
          <span className="text-[10px] text-text-muted">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-lg border border-slate-4 bg-slate-1 px-6 py-8 text-center">
      <span className="text-sm font-medium text-text-primary">No hotspot selected</span>
      <p className="text-xs text-text-secondary">
        Click a cell on the map to see its congestion score, severity mix, and forecast.
      </p>
    </div>
  );
}

export default function Scorecard({ hotspots, meta }: ScorecardProps) {
  const selectedCellId = useStore((s) => s.selectedCellId);

  if (!selectedCellId) {
    return <EmptyState />;
  }

  const hotspot = hotspots.find((h) => h.cell_id === selectedCellId);

  if (!hotspot) {
    return <EmptyState />;
  }

  const dowValues = hotspot.dow_profile?.length === 7 ? hotspot.dow_profile : hotspot.forecast_daily;

  return (
    <section
      aria-label="Hotspot scorecard"
      className="flex flex-col gap-4 rounded-lg border border-slate-4 bg-slate-1 p-4"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
            Congestion Impact Score
          </span>
          <span className="font-mono text-2xl leading-none text-text-primary">
            {hotspot.cis_100.toFixed(0)}
            <span className="ml-1 text-sm text-text-secondary">/100</span>
          </span>
        </div>
        {hotspot.anomaly_flag && (
          <span className="flex items-center gap-1.5 rounded-full border border-accent-alert/40 bg-accent-alert/10 px-2.5 py-1 text-xs font-medium text-accent-alert">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-alert" aria-hidden />
            Heating up
          </span>
        )}
      </header>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
          Severity composition
        </span>
        <ShareBar label="Heavy" value={hotspot.heavy_share} />
        <ShareBar label="Junction" value={hotspot.junction_share} />
        <ShareBar label="Peak hours" value={hotspot.peak_share} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
          Top violation types
        </span>
        <ul className="flex flex-wrap gap-1.5">
          {hotspot.top_subtypes.map((subtype) => (
            <li
              key={subtype}
              className="rounded-full border border-slate-4 bg-slate-2 px-2.5 py-1 text-xs text-text-primary"
            >
              {subtype}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
            Forecast
          </span>
          <span className="font-mono text-sm text-text-primary">
            {formatPct(hotspot.risk_next_week)}{" "}
            <span className="text-xs text-text-secondary">risk next week</span>
          </span>
        </div>
        <DowChart values={dowValues} labels={DOW_LABELS} />
      </div>

      <div className="flex items-center justify-between border-t border-slate-4 pt-3">
        <div className="flex flex-col">
          <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
            Enforcement count
          </span>
          <span className="font-mono text-sm text-text-primary">{hotspot.enforcement_count}</span>
        </div>
        <span className={`max-w-[220px] text-right text-xs leading-snug ${severityMixTone(hotspot.gap_tier)}`}>
          {severityMixLabel(hotspot.gap_tier, meta.gap_divergence_ok)}
        </span>
      </div>
    </section>
  );
}
