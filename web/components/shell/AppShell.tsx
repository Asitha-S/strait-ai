"use client";

import type { AppData } from "@/lib/types";
import { useStore } from "@/lib/store";
import Header from "@/components/shell/Header";
import Sidebar from "@/components/shell/Sidebar";
import OverviewPage from "@/components/pages/OverviewPage";
import HotspotsPage from "@/components/pages/HotspotsPage";
import ForecastPage from "@/components/pages/ForecastPage";
import PatrolPage from "@/components/pages/PatrolPage";

export interface AppShellProps {
  data: AppData;
}

/**
 * App frame: Header on top, then the nav Sidebar and a body that is the
 * Overview page or the Hotspots page (the operational console), chosen by
 * store.view (default "hotspots"). The Sidebar stays mounted across both.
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
        ) : view === "forecast" ? (
          <ForecastPage data={data} />
        ) : view === "patrol" ? (
          <PatrolPage data={data} />
        ) : (
          <HotspotsPage data={data} />
        )}
      </div>
    </div>
  );
}
