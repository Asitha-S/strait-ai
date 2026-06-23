"use client";

import { LineChart, Line } from "@/components/charts/line-chart";
import { Grid } from "@/components/charts/grid";
import { ChartTooltip } from "@/components/charts/tooltip";
import { TooltipContent } from "@/components/charts/tooltip/tooltip-content";

interface HourlyTrendChartProps {
  /** Avg violations per hour on a typical WEEKDAY (index = hour of day, 0-23). */
  weekday: number[];
  /** Avg violations per hour on a typical WEEKEND day (index = hour of day, 0-23). */
  weekend: number[];
}

/** A fixed reference day used only to satisfy the chart's Date-based x-scale. */
const REFERENCE_DAY = new Date(2024, 0, 1);

/** Hours labelled under the chart (the x-axis reads hour-of-day, not a date). */
const AXIS_HOURS = [0, 4, 8, 12, 16, 20, 23];

function toHourLabel(hour: number): string {
  return hour.toString().padStart(2, "0");
}

/** Hour (0-23) of the largest value in a 24-point curve. */
function peakHourOf(curve: number[]): number {
  let peak = 0;
  for (let h = 1; h < curve.length; h++) if ((curve[h] ?? 0) > (curve[peak] ?? 0)) peak = h;
  return peak;
}

/**
 * Average violations per hour, weekday vs weekend. Counts (not the impact score) so the
 * axis reads as "violations in a typical hour". The shape reflects when enforcement
 * patrols operate (morning-to-midday), not a 24h congestion cycle — labelled honestly.
 */
export default function HourlyTrendChart({ weekday, weekend }: HourlyTrendChartProps) {
  const data = weekday.map((wd, hour) => ({
    date: new Date(
      REFERENCE_DAY.getFullYear(), REFERENCE_DAY.getMonth(), REFERENCE_DAY.getDate(), hour,
    ),
    hour: toHourLabel(hour),
    weekday: Math.round(wd),
    weekend: Math.round(weekend[hour] ?? 0),
  }));

  const wdPeak = peakHourOf(weekday);

  return (
    <div role="img" aria-label="Average violations by hour, weekday versus weekend" className="relative w-full">
      <div className="mb-2 flex items-baseline justify-between gap-3 text-xs">
        <span className="text-(--color-text-secondary)">Violations by hour &middot; typical day</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-(--color-text-secondary)">
            <span className="inline-block h-0.5 w-3 rounded-full bg-(--color-accent-primary)" />
            Weekday
          </span>
          <span className="flex items-center gap-1.5 text-(--color-text-secondary)">
            <span className="inline-block h-0.5 w-3 rounded-full bg-(--color-slate-5)" />
            Weekend
          </span>
        </span>
      </div>
      <LineChart data={data} xDataKey="date" aspectRatio="2.5 / 1" margin={{ top: 16, right: 16, bottom: 8, left: 16 }}>
        <Grid horizontal stroke="var(--color-slate-4)" strokeOpacity={0.5} />
        <Line dataKey="weekend" stroke="var(--color-slate-5)" strokeWidth={2} showMarkers={false} />
        <Line dataKey="weekday" stroke="var(--color-accent-primary)" strokeWidth={2.5} showMarkers={false} />
        <ChartTooltip
          showDatePill={false}
          content={({ point }) => (
            <TooltipContent
              title={`${point.hour as string}:00`}
              rows={[
                { color: "var(--color-accent-primary)", label: "Weekday", value: point.weekday as number },
                { color: "var(--color-slate-5)", label: "Weekend", value: point.weekend as number },
              ]}
            />
          )}
        />
      </LineChart>
      {/* Hour-of-day axis (the chart's time-scale spans 00:00–23:00 on one reference day,
          so we label hours, not the date the scale is built on). */}
      <div className="mt-1 flex justify-between px-4 font-mono text-[10px] tabular-nums text-(--color-text-secondary)">
        {AXIS_HOURS.map((h) => (
          <span key={h}>{toHourLabel(h)}</span>
        ))}
      </div>
      <p className="mt-2 text-xs leading-snug text-(--color-text-secondary)">
        Recorded violations cluster in the morning &mdash; peaking around {toHourLabel(wdPeak)}:00 &mdash;
        and taper off after midday, reflecting when enforcement patrols operate.
      </p>
    </div>
  );
}
