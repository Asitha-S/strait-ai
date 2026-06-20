import type { Meta, Validation } from "@/lib/types";

export interface ValidationPanelProps {
  validation: Validation;
  meta: Meta;
}

function formatAuc(v: number): string {
  return v.toFixed(2);
}

function formatHour(h: number): string {
  const period = h < 12 ? "AM" : "PM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:00 ${period}`;
}

interface AucBarProps {
  label: string;
  value: number;
  max: number;
  tone: "model" | "baseline";
}

function AucBar({ label, value, max, tone }: AucBarProps) {
  const widthPct = Math.max((value / max) * 100, 4);
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-xs text-text-secondary">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-3">
        <div
          className={`h-full rounded-full ${
            tone === "model" ? "bg-accent-primary" : "bg-slate-5"
          }`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right font-mono text-xs text-text-primary">
        {formatAuc(value)}
      </span>
    </div>
  );
}

function HourSparkline({ hourCurve, peakHour }: { hourCurve: number[]; peakHour: number }) {
  if (!hourCurve || hourCurve.length === 0) return null;
  const max = Math.max(...hourCurve, 1e-6);
  return (
    <div
      className="flex h-8 items-end gap-[2px]"
      role="img"
      aria-label={`24-hour violation volume curve, peaking near ${formatHour(peakHour)}`}
    >
      {hourCurve.map((v, i) => (
        <div
          key={i}
          className={`flex-1 rounded-[1px] ${
            i === peakHour ? "bg-accent-primary" : "bg-slate-4"
          }`}
          style={{ height: `${Math.max((v / max) * 100, 6)}%` }}
        />
      ))}
    </div>
  );
}

export default function ValidationPanel({ validation, meta }: ValidationPanelProps) {
  const predictive = validation.predictive ?? meta.model;
  const { auc, baseline_auc } = predictive;
  const aucMax = Math.max(auc, baseline_auc, 1e-6);
  const beatsBaseline = auc > baseline_auc;

  return (
    <section
      aria-label="Validation"
      className="flex flex-col gap-4 rounded-lg border border-slate-4 bg-slate-1 p-4"
    >
      <header className="flex flex-col gap-0.5">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
          Validation
        </span>
        <span className="text-xs leading-snug text-text-secondary">
          Forecasts the held-out period&apos;s worst hotspots &mdash; not curve-fit.
        </span>
      </header>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
            Predictive validity
          </span>
          {beatsBaseline && (
            <span className="flex items-center gap-1.5 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2 py-0.5 text-[11px] font-medium text-accent-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-accent-primary" aria-hidden />
              Beats baseline
            </span>
          )}
        </div>
        <AucBar label="Model" value={auc} max={aucMax} tone="model" />
        <AucBar label="Baseline" value={baseline_auc} max={aucMax} tone="baseline" />
        <span className="text-[11px] leading-snug text-text-secondary">
          AUC vs. a persistence (last-period) baseline, on held-out weeks.
        </span>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-slate-4 pt-3">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
            Temporal validity
          </span>
          {validation.temporal.peaks_at_commute && (
            <span className="flex items-center gap-1.5 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2 py-0.5 text-[11px] font-medium text-accent-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-accent-primary" aria-hidden />
              Peaks at commute
            </span>
          )}
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-text-secondary">Peak hour</span>
          <span className="font-mono text-sm text-text-primary">
            {formatHour(validation.temporal.peak_hour)}
          </span>
        </div>
        <HourSparkline
          hourCurve={validation.temporal.hour_curve}
          peakHour={validation.temporal.peak_hour}
        />
      </div>

      <div className="flex flex-col gap-1.5 border-t border-slate-4 pt-3">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
          Rank stability
        </span>
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-text-secondary">
            Week-over-week hotspot rank correlation
          </span>
          <span className="font-mono text-sm text-text-primary">
            {validation.stability.mean_week_over_week_spearman !== null
              ? validation.stability.mean_week_over_week_spearman.toFixed(2)
              : "—"}
          </span>
        </div>
        <span className="text-[11px] leading-snug text-text-secondary">
          Averaged across {validation.stability.n_week_pairs} week pairs &mdash; chronic
          hotspots stay hot.
        </span>
      </div>
    </section>
  );
}
