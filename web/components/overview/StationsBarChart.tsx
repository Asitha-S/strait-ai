"use client";

import { BarChart } from "@/components/charts/bar-chart";
import { Bar } from "@/components/charts/bar";
import { BarYAxis } from "@/components/charts/bar-y-axis";
import { Grid } from "@/components/charts/grid";
import { ChartTooltip } from "@/components/charts/tooltip";
import type { Station } from "@/lib/types";

interface StationsBarChartProps {
  stations: Station[];
}

const TOP_N = 8;

export default function StationsBarChart({ stations }: StationsBarChartProps) {
  const data = [...stations]
    .sort((a, b) => b.total_impact - a.total_impact)
    .slice(0, TOP_N)
    .map((station) => ({
      name: station.name,
      total_impact: station.total_impact,
    }));

  return (
    <div
      role="img"
      aria-label="Busiest stations"
      className="relative w-full"
    >
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="text-(--color-text-secondary)">Busiest stations</span>
        <span className="text-(--color-accent-primary) font-medium">
          Top {Math.min(TOP_N, data.length)} by impact
        </span>
      </div>
      <BarChart
        data={data}
        xDataKey="name"
        orientation="horizontal"
        aspectRatio="1.6 / 1"
        margin={{ top: 8, right: 24, bottom: 8, left: 96 }}
      >
        <Grid vertical stroke="var(--color-slate-4)" strokeOpacity={0.5} />
        <Bar dataKey="total_impact" fill="var(--color-accent-primary)" />
        <BarYAxis />
        <ChartTooltip />
      </BarChart>
    </div>
  );
}
