"use client";

import { useEffect, useMemo, useState } from "react";
import type { AppData, StationWeekly } from "@/lib/types";
import { useStore } from "@/lib/store";
import { sortByExpected, type Metric } from "@/lib/forecast";
import StationList from "@/components/forecast/StationList";
import ForecastChart from "@/components/forecast/ForecastChart";
import StationMap from "@/components/forecast/StationMap";

export interface ForecastPageProps { data: AppData; }

/** Master–detail forecast page: pick a station (left) → its forecast chart + hotspot map (right). */
export default function ForecastPage({ data }: ForecastPageProps) {
  const [metric, setMetric] = useState<Metric>("count");
  const selectedStation = useStore((s) => s.selectedStation);
  const setSelectedStation = useStore((s) => s.setSelectedStation);

  const weeklyByName = useMemo(
    () => new Map<string, StationWeekly>(data.stationWeekly.map((w) => [w.name, w])),
    [data.stationWeekly],
  );
  const sorted = useMemo(() => sortByExpected(data.stationForecast, metric), [data.stationForecast, metric]);

  // Default to the busiest station when nothing is selected.
  useEffect(() => {
    if (!selectedStation && sorted.length > 0) setSelectedStation(sorted[0].name);
  }, [selectedStation, sorted, setSelectedStation]);

  const selected =
    data.stationForecast.find((r) => r.name === selectedStation) ?? sorted[0];

  return (
    <div className="flex flex-1 overflow-hidden">
      <aside className="flex w-[260px] shrink-0 flex-col border-r border-slate-4 bg-slate-1 px-2 py-3">
        <h2 className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">
          Next-week forecast
        </h2>
        <StationList forecast={data.stationForecast} weeklyByName={weeklyByName} metric={metric} />
      </aside>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {selected && (
          <>
            <section className="rounded-lg border border-slate-4 bg-slate-1 p-4">
              <h1 className="mb-3 text-base font-semibold text-text-primary">{selected.name}</h1>
              <ForecastChart
                forecast={selected}
                weekly={weeklyByName.get(selected.name)}
                metric={metric}
                onMetricChange={setMetric}
              />
            </section>
            <section className="relative min-h-[320px] flex-1 overflow-hidden rounded-lg border border-slate-4 bg-slate-1">
              <StationMap hotspots={data.hotspots} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
