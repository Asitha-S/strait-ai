import type { AppData } from "@/lib/types";
import Header from "@/components/shell/Header";
import Sidebar from "@/components/shell/Sidebar";
import MiddlePane from "@/components/panes/MiddlePane";
import MapView from "@/components/map/MapView";
import Dossier from "@/components/dossier/Dossier";

export interface AppShellProps {
  data: AppData;
}

/**
 * Three-pane operational console: a thin city-pulse header on top, and below
 * it three columns — the control rail (Sidebar), the working-set pane
 * (MiddlePane, carrying the tablist), and the map region (the centerpiece).
 * The map fills the remaining width; later tasks layer the detail / plan
 * surfaces over it.
 */
export default function AppShell({ data }: AppShellProps) {
  return (
    <div className="flex h-screen flex-col bg-slate-0">
      <Header data={data} />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar data={data} />
        <MiddlePane data={data} />

        <main
          role="region"
          aria-label="Map"
          className="relative flex-1 overflow-hidden bg-slate-0"
        >
          <MapView hotspots={data.hotspots} />
          <Dossier hotspots={data.hotspots} />
        </main>
      </div>
    </div>
  );
}
