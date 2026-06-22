"use client";

import type { AppData } from "@/lib/types";
import HotspotsToolbar from "@/components/hotspots/HotspotsToolbar";
import MiddlePane from "@/components/panes/MiddlePane";
import MapView from "@/components/map/MapView";
import Dossier from "@/components/dossier/Dossier";

export interface HotspotsPageProps {
  data: AppData;
}

/**
 * Operational console as a page: a top toolbar (My station / Sort / Filters /
 * Map layers) over the working-set pane (worklist tabs) and the map region
 * with the docked Dossier. Patrol-plan mode still takes over the middle pane
 * via MiddlePane's own planMode path; the toolbar hides itself in plan mode.
 */
export default function HotspotsPage({ data }: HotspotsPageProps) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <HotspotsToolbar data={data} />
      <div className="flex flex-1 overflow-hidden">
        <MiddlePane data={data} />
        <main role="region" aria-label="Map" className="relative flex-1 overflow-hidden bg-slate-0">
          <MapView hotspots={data.hotspots} />
          <Dossier hotspots={data.hotspots} />
        </main>
      </div>
    </div>
  );
}
