"use client";

import { useContext } from "react";
import { LineChart, Line } from "@/components/charts/line-chart";
import ChartStableContext from "@/components/charts/chart-context";
import { Grid } from "@/components/charts/grid";
import { XAxis } from "@/components/charts/x-axis";
import { ChartTooltip } from "@/components/charts/tooltip";
import { expectedFor, bandFor, type Metric } from "@/lib/forecast";
import type { StationForecast, StationWeekly } from "@/lib/types";
import ForecastBand from "@/components/forecast/ForecastBand";

export interface ForecastChartProps {
  forecast: StationForecast;
  weekly: StationWeekly | undefined;
  metric: Metric;
  onMetricChange: (m: Metric) => void;
}

const NF = new Intl.NumberFormat("en-IN");

interface ChartPoint {
  date: Date;
  value: number;
  [key: string]: unknown;
}

/** Renders the 80% interval band in the chart's own pixel space, as a child of `<LineChart>`.
 * `useChartStable()` (from chart-context.tsx) exposes the live `xScale`/`yScale` to any child
 * rendered inside the chart — the same mechanism `Grid` and `ProjectionLine` use to draw raw SVG
 * in sync with the chart's coordinate system. This avoids a second standalone chart/overlay and
 * automatically tracks the chart's own (per-station) y-domain; no shared cross-station domain is
 * introduced. The band spans from the last history point to the forecast point.
 *
 * Reads the context directly (rather than the throwing `useChartStable()` hook) so this layer
 * degrades to rendering nothing — instead of crashing — when a test stubs out `LineChart` with a
 * plain `<div>` that provides no chart context (see `forecast-chart.test.tsx`). In the real,
 * unmocked chart this always resolves, exactly like `Grid`/`ProjectionLine`. */
function ForecastBandLayer({
  historyEnd,
  forecastPoint,
  lo,
  hi,
}: {
  historyEnd: ChartPoint | undefined;
  forecastPoint: ChartPoint;
  lo: number;
  hi: number;
}) {
  const stable = useContext(ChartStableContext);
  if (!stable || !historyEnd) return null;
  const { xScale, yScale } = stable;

  const x1 = xScale(historyEnd.date);
  const x2 = xScale(forecastPoint.date);
  const yLo = yScale(lo);
  const yHi = yScale(hi);
  const yBase = yScale(historyEnd.value);
  if ([x1, x2, yLo, yHi, yBase].some((v) => v == null || !Number.isFinite(v))) {
    return null;
  }

  return <ForecastBand x1={x1} x2={x2} yLo={yLo} yHi={yHi} yBase={yBase} />;
}

/** Selected-station forecast: 23-week history line → next-week expected point inside its 80%
 * interval. Per-station Y-scale (only one station's data ever passed in). Metric toggle. */
export default function ForecastChart({ forecast, weekly, metric, onMetricChange }: ForecastChartProps) {
  const [lo, hi] = bandFor(forecast, metric);
  const expected = expectedFor(forecast, metric);

  // History points + a trailing forecast point one step past the last history week.
  const history: ChartPoint[] = (weekly?.weeks ?? []).map((w, i) => ({
    date: new Date(2023, 10, 6 + i * 7),
    value: metric === "count" ? w.count : w.impact,
  }));
  const forecastPoint: ChartPoint = {
    date: new Date(2023, 10, 6 + history.length * 7),
    value: expected,
  };
  const data = [...history, forecastPoint];
  const historyEnd = history.at(-1);

  return (
    <div role="img" aria-label={`${forecast.name} weekly ${metric} forecast`} className="relative w-full">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2 text-xs">
          <span className="text-text-secondary">Next week, expected</span>
          <span className="font-mono font-medium tabular-nums text-text-primary">{NF.format(Math.round(expected))}</span>
          <span className="text-text-secondary">range {NF.format(Math.round(lo))}–{NF.format(Math.round(hi))}</span>
        </div>
        <div role="group" aria-label="Metric" className="flex overflow-hidden rounded-md border border-slate-4 text-xs">
          {(["count", "impact"] as Metric[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onMetricChange(m)}
              aria-pressed={metric === m}
              className={`px-2.5 py-1 font-medium transition-colors duration-100 ease-in-out ${
                metric === m ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:bg-slate-2 hover:text-text-primary"
              }`}
            >
              {m === "count" ? "Violations" : "Impact"}
            </button>
          ))}
        </div>
      </div>

      <LineChart data={data} xDataKey="date" aspectRatio="2.5 / 1">
        <Grid horizontal stroke="var(--color-slate-4)" strokeOpacity={0.5} />
        <ForecastBandLayer historyEnd={historyEnd} forecastPoint={forecastPoint} lo={lo} hi={hi} />
        <Line dataKey="value" stroke="var(--color-accent-primary)" strokeWidth={2.5} showMarkers={false} />
        <XAxis numTicks={6} />
        <ChartTooltip />
      </LineChart>

      <p className="mt-2 text-xs leading-snug text-text-secondary">
        Line is the weekly history (Nov 2023 – Apr 2024); the final point is next week&rsquo;s
        expected value. The range is an 80% prediction interval, not a precise prediction.
      </p>
    </div>
  );
}
