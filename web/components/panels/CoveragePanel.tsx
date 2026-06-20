"use client";

import { useId } from "react";
import type { Coverage, Hotspot } from "../../lib/types";
import { coverageAtK } from "../../lib/patrol";
import { useStore } from "../../lib/store";

export interface CoveragePanelProps {
  coverage: Coverage;
  hotspots: Hotspot[];
}

const CHART_WIDTH = 280;
const CHART_HEIGHT = 90;
const CHART_PAD_TOP = 6;
const CHART_PAD_BOTTOM = 4;

function formatPct(coverage: number): string {
  return (coverage * 100).toFixed(coverage < 0.1 ? 1 : 0);
}

/** Build the SVG path strings (line + area) for the coverage curve, scaled to the viewBox. */
function buildCurvePaths(
  curve: { k: number; coverage: number }[],
  maxK: number,
  maxCoverage: number,
): { line: string; area: string } {
  if (curve.length === 0) return { line: "", area: "" };

  const innerHeight = CHART_HEIGHT - CHART_PAD_TOP - CHART_PAD_BOTTOM;
  const toX = (k: number) => (maxK > 0 ? (k / maxK) * CHART_WIDTH : 0);
  const toY = (coverage: number) =>
    CHART_PAD_TOP + innerHeight - (maxCoverage > 0 ? (coverage / maxCoverage) * innerHeight : 0);

  const points = curve.map((p) => [toX(p.k), toY(p.coverage)] as const);
  const line = points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");

  const lastX = points[points.length - 1]?.[0] ?? 0;
  const firstX = points[0]?.[0] ?? 0;
  const baseline = CHART_PAD_TOP + innerHeight;
  const area = `${line} L${lastX.toFixed(2)},${baseline.toFixed(2)} L${firstX.toFixed(2)},${baseline.toFixed(2)} Z`;

  return { line, area };
}

// `hotspots` isn't read directly here — the map highlight (top-K cells) is
// driven by MapView reading `whatIfK` from the store and calling
// `topKCells` itself, so the highlight always reflects live K without this
// panel re-deriving anything. The prop is kept on the contract so callers
// that want this panel to "own" the highlighted set (e.g. tests asserting
// prop shape) have it, and so future affordances (hover-to-preview) have
// the data on hand without a prop change.
export default function CoveragePanel({ coverage }: CoveragePanelProps) {
  const sliderId = useId();
  const whatIfK = useStore((s) => s.whatIfK);
  const setK = useStore((s) => s.setK);

  const hasCurve = coverage.curve.length > 0 && coverage.curve_max_k > 0;
  // Single source of truth for every displayed percentage — read from the
  // precomputed curve, never re-summed from raw cells (demo-safe guarantee).
  const liveCoverage = hasCurve ? coverageAtK(coverage, whatIfK) : 0;

  const { line, area } = hasCurve
    ? buildCurvePaths(coverage.curve, coverage.curve_max_k, coverage.curve_max_coverage)
    : { line: "", area: "" };

  const innerHeight = CHART_HEIGHT - CHART_PAD_TOP - CHART_PAD_BOTTOM;
  const markerX = hasCurve ? (whatIfK / coverage.curve_max_k) * CHART_WIDTH : 0;
  const markerY = hasCurve
    ? CHART_PAD_TOP +
      innerHeight -
      (coverage.curve_max_coverage > 0
        ? (liveCoverage / coverage.curve_max_coverage) * innerHeight
        : 0)
    : 0;

  return (
    <section
      aria-label="Coverage"
      className="flex flex-col gap-4 rounded-lg border border-slate-4 bg-slate-1 p-4"
    >
      <header className="flex flex-col gap-0.5">
        <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
          Patrol coverage
        </span>
        <span className="text-xs leading-snug text-text-secondary">
          Diminishing returns on enforcement reach &mdash; what K patrols buy you.
        </span>
      </header>

      {!hasCurve ? (
        <p className="text-xs leading-snug text-text-muted">
          Coverage curve unavailable for this dataset.
        </p>
      ) : (
        <>
          <p className="text-sm leading-snug text-text-primary">
            Deploy{" "}
            <strong className="font-mono text-base font-semibold text-accent-primary tabular-nums">
              {whatIfK}
            </strong>{" "}
            patrols &rarr; cover{" "}
            <strong
              data-testid="coverage-pct"
              className="font-mono text-base font-semibold text-accent-primary tabular-nums"
            >
              {formatPct(liveCoverage)}%
            </strong>{" "}
            of citywide congestion impact.
          </p>

          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-[90px] w-full"
            role="img"
            aria-label={`Coverage curve, diminishing returns from 1 to ${coverage.curve_max_k} patrols`}
          >
            <defs>
              <linearGradient id="coverage-area-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.18" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#coverage-area-fill)" stroke="none" />
            <path d={line} fill="none" stroke="var(--accent-primary)" strokeWidth="1.5" />
            <line
              x1={markerX}
              y1={CHART_PAD_TOP}
              x2={markerX}
              y2={CHART_HEIGHT - CHART_PAD_BOTTOM}
              stroke="var(--slate-5)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            <circle
              cx={markerX}
              cy={markerY}
              r="3"
              fill="var(--accent-primary)"
              className="transition-[cx,cy] duration-100 motion-reduce:transition-none"
            />
          </svg>

          <div className="flex flex-col gap-1.5 border-t border-slate-4 pt-3">
            <div className="flex items-baseline justify-between">
              <label
                htmlFor={sliderId}
                className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary"
              >
                Patrol units (K)
              </label>
              <span className="font-mono text-xs text-text-primary tabular-nums">{whatIfK}</span>
            </div>
            <input
              id={sliderId}
              type="range"
              min={1}
              max={coverage.curve_max_k}
              step={1}
              value={whatIfK}
              onChange={(e) => setK(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-3 accent-accent-primary"
              aria-valuetext={`${whatIfK} patrols, ${formatPct(liveCoverage)} percent coverage`}
            />
            <div className="flex justify-between text-[11px] text-text-muted">
              <span>1</span>
              <span>{coverage.curve_max_k}</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
