"use client";

import type { AppData } from "@/lib/types";
import MapView from "@/components/map/MapView";
import PatrolPlan from "@/components/patrol/PatrolPlan";

export interface PatrolPageProps { data: AppData; }

export default function PatrolPage({ data }: PatrolPageProps) {
  return (
    <div className="flex flex-1 overflow-hidden">
      <aside
        aria-label="Patrol plan"
        className="flex w-[360px] shrink-0 flex-col overflow-hidden border-r border-slate-4 bg-slate-1"
      >
        <PatrolPlan hotspots={data.hotspots} coverage={data.coverage} />
      </aside>
      <main role="region" aria-label="Map" className="relative flex-1 overflow-hidden bg-slate-0">
        <MapView hotspots={data.hotspots} />
      </main>
    </div>
  );
}
