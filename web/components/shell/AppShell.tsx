"use client";

import type { AppData } from "@/lib/types";
import { useStore } from "@/lib/store";
import Header from "@/components/shell/Header";
import Sidebar from "@/components/shell/Sidebar";
import MiddlePane from "@/components/panes/MiddlePane";
import MapView from "@/components/map/MapView";
import Dossier from "@/components/dossier/Dossier";
import OverviewPage from "@/components/pages/OverviewPage";

export interface AppShellProps {
  data: AppData;
}

/**
 * App frame: Header on top, then the Sidebar control-rail and a body that is
 * EITHER the Overview page OR the Hotspots console body, chosen by store.view
 * (default hotspots, toggled from the Sidebar). The Sidebar stays mounted
 * across both.
 */
export default function AppShell({ data }: AppShellProps) {
  const view = useStore((s) => s.view);
  return (
    <div className="flex h-screen flex-col bg-slate-0">
      <Header data={data} />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar data={data} />
        {view === "overview" ? (
          <OverviewPage data={data} />
        ) : (
          <>
            <MiddlePane data={data} />
            <main role="region" aria-label="Map" className="relative flex-1 overflow-hidden bg-slate-0">
              <MapView hotspots={data.hotspots} />
              <Dossier hotspots={data.hotspots} />
            </main>
          </>
        )}
      </div>
    </div>
  );
}
