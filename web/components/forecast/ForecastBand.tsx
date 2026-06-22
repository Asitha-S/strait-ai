"use client";

export interface ForecastBandProps {
  /** Left/right pixel x of the band span (history end .. forecast point). */
  x1: number;
  x2: number;
  /** Pixel y of the interval lower bound (larger y = lower on screen). */
  yLo: number;
  /** Pixel y of the interval upper bound. */
  yHi: number;
  /** Pixel y of the chart baseline (unused by the rect; kept for host-chart symmetry). */
  yBase: number;
}

/** The shaded 80% prediction-interval band, drawn in the chart's pixel space between the
 * lower and upper bound across the forecast x-span. Token-colored; NOT a standalone chart. */
export default function ForecastBand({ x1, x2, yLo, yHi }: ForecastBandProps) {
  const x = Math.min(x1, x2);
  const width = Math.abs(x2 - x1);
  const y = Math.min(yLo, yHi);
  const height = Math.abs(yLo - yHi);
  return (
    <g aria-hidden="true">
      <rect
        data-role="forecast-band"
        x={x}
        y={y}
        width={width}
        height={height}
        rx={2}
        fill="var(--color-accent-primary)"
        opacity={0.16}
      />
    </g>
  );
}
