import type { Meta } from "@/lib/types";

export interface IntegrityBadgeProps {
  meta: Meta;
}

function formatRho(v: number | null): string {
  return v === null ? "—" : v.toFixed(2);
}

export default function IntegrityBadge({ meta }: IntegrityBadgeProps) {
  const rho = formatRho(meta.gap_rank_correlation);
  const established = meta.gap_divergence_ok;

  return (
    <section
      aria-label="Data integrity"
      className="flex flex-col gap-2 rounded-lg border border-slate-4 bg-slate-1 p-4"
    >
      <header className="flex flex-col gap-0.5">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
          Data integrity
        </span>
      </header>

      <div
        data-testid="integrity-status"
        className="flex items-center gap-2 rounded-md border border-confidence-muted bg-confidence-muted/40 px-3 py-2"
      >
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-confidence-muted-fg"
          aria-hidden
        />
        <span className="text-xs leading-snug text-confidence-muted-fg">
          {established ? (
            <>
              Enforcement-gap divergence established (
              <span className="font-mono tabular-nums">ρ = {rho}</span>)
            </>
          ) : (
            <>
              Enforcement-gap divergence not established (
              <span className="font-mono tabular-nums">ρ = {rho}</span>)
            </>
          )}
        </span>
      </div>

      <p className="text-[11px] leading-snug text-text-muted">
        Built from enforcement records only: hotspots track where citations are
        issued, not independently where congestion truly originates. This
        detection bias is a known, accounted-for limitation &mdash; confirming
        unmonitored locations would require an independent traffic feed
        (roadmap).
      </p>
    </section>
  );
}
