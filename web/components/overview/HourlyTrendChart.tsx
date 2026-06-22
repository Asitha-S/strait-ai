"use client";

import { LineChart, Line } from "@/components/charts/line-chart";
import { Grid } from "@/components/charts/grid";
import { XAxis } from "@/components/charts/x-axis";
import { ChartTooltip } from "@/components/charts/tooltip";

interface HourlyTrendChartProps {
  /** 24 hourly values (index = hour of day, 0-23). */
  hourCurve: number[];
  /** Hour of day (0-23) with the highest value, emphasized in the chart. */
  peakHour: number;
}

/** A fixed reference day used only to satisfy the chart's Date-based x-scale. */
const REFERENCE_DAY = new Date(2024, 0, 1);

function toHourLabel(hour: number): string {
  return hour.toString().padStart(2, "0");
}

export default function HourlyTrendChart({
  hourCurve,
  peakHour,
}: HourlyTrendChartProps) {
  const data = hourCurve.map((value, hour) => ({
    date: new Date(REFERENCE_DAY.getFullYear(), REFERENCE_DAY.getMonth(), REFERENCE_DAY.getDate(), hour),
    hour: toHourLabel(hour),
    value,
  }));

  const peakValue = hourCurve[peakHour] ?? 0;

  return (
    <div
      role="img"
      aria-label="Hourly congestion trend"
      className="relative w-full"
    >
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="text-(--color-text-secondary)">Hourly trend</span>
        <span className="text-(--color-accent-primary) font-medium">
          Peak {toHourLabel(peakHour)}:00 &middot; {peakValue}
        </span>
      </div>
      <LineChart data={data} xDataKey="date" aspectRatio="2.5 / 1">
        <Grid
          horizontal
          stroke="var(--color-slate-4)"
          strokeOpacity={0.5}
        />
        <Line
          dataKey="value"
          stroke="var(--color-accent-primary)"
          strokeWidth={2.5}
          showMarkers={false}
        />
        <XAxis numTicks={6} />
        <ChartTooltip />
      </LineChart>
    </div>
  );
}
