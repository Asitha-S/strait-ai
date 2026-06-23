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
    .sort((a, b) => b.cis_100 - a.cis_100)
    .slice(0, TOP_N)
    .map((station) => ({
      name: station.name,
      cis_100: station.cis_100,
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
          Top {Math.min(TOP_N, data.length)} by CIS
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
        <Bar dataKey="cis_100" fill="var(--color-accent-primary)" />
        <BarYAxis />
        <ChartTooltip />
      </BarChart>
    </div>
  );
}
