"use client";

import { PieChart } from "@/components/charts/pie-chart";
import { PieSlice } from "@/components/charts/pie-slice";
import { PieCenter } from "@/components/charts/pie-center";

interface VehicleMixDonutProps {
  /** Vehicle type -> share (count or percent). */
  mix: Record<string, number>;
}

/** Restrained sequential ramp (credible-dark accent, darkening per slice) —
 * not a rainbow palette. Repeats if there are more slices than colors. */
const SEQUENTIAL_RAMP = [
  "var(--color-accent-primary)",
  "color-mix(in srgb, var(--color-accent-primary) 75%, var(--color-slate-5))",
  "var(--color-accent-primary-dim)",
  "color-mix(in srgb, var(--color-accent-primary-dim) 70%, var(--color-slate-5))",
  "var(--color-slate-5)",
  "var(--color-slate-4)",
];

export default function VehicleMixDonut({ mix }: VehicleMixDonutProps) {
  const data = Object.entries(mix)
    .sort((a, b) => b[1] - a[1])
    .map(([label, value], index) => ({
      label,
      value,
      color: SEQUENTIAL_RAMP[index % SEQUENTIAL_RAMP.length],
    }));

  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <div role="img" aria-label="Vehicle mix" className="relative w-full">
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="text-(--color-text-secondary)">Vehicle mix</span>
        <span className="text-(--color-accent-primary) font-medium">
          {data.length} types
        </span>
      </div>
      <PieChart data={data} innerRadius={70} padAngle={0.02} cornerRadius={2}>
        {data.map((_, index) => (
          <PieSlice key={data[index]?.label ?? index} index={index} />
        ))}
        <PieCenter defaultLabel="Total" formatOptions={{ notation: "standard" }} />
      </PieChart>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-(--color-text-secondary)">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: d.color }}
            />
            {d.label} &middot; {total > 0 ? Math.round((d.value / total) * 100) : 0}%
          </li>
        ))}
      </ul>
    </div>
  );
}
