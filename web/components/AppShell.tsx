import type { AppData } from "@/lib/types";
import KpiStrip from "@/components/panels/KpiStrip";
import Scorecard from "@/components/panels/Scorecard";
import ValidationPanel from "@/components/panels/ValidationPanel";
import CoveragePanel from "@/components/panels/CoveragePanel";
import IntegrityBadge from "@/components/panels/IntegrityBadge";
import MapView from "@/components/map/MapView";
import LayerSwitcher from "@/components/map/LayerSwitcher";
import GuidedTour from "@/components/tour/GuidedTour";

export interface AppShellProps {
  data: AppData;
}

export default function AppShell({ data }: AppShellProps) {
  return (
    <div className="flex h-screen flex-col bg-slate-0">
      <header className="flex h-16 shrink-0 items-center justify-between gap-8 border-b border-slate-4 bg-slate-1 px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-accent-primary/15 font-mono text-sm font-semibold text-accent-primary">
            SA
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold text-text-primary">
              Strait AI
            </span>
            <span className="text-xs text-text-secondary">
              Bengaluru BTP &middot; Congestion Intelligence
            </span>
          </div>
        </div>

        <KpiStrip kpis={data.kpis} meta={data.meta} />
      </header>

      <div className="flex flex-1 gap-4 overflow-hidden p-4">
        <main
          role="region"
          aria-label="Map"
          className="relative flex-1 overflow-hidden rounded-lg border border-slate-4 bg-slate-1"
        >
          <MapView hotspots={data.hotspots} />
          <LayerSwitcher />
          <GuidedTour />
        </main>

        <aside
          aria-label="Detail panels"
          className="flex w-[380px] shrink-0 flex-col gap-4 overflow-y-auto"
        >
          <Scorecard hotspots={data.hotspots} meta={data.meta} />
          <ValidationPanel validation={data.validation} meta={data.meta} />
          <CoveragePanel coverage={data.coverage} hotspots={data.hotspots} />
          <IntegrityBadge meta={data.meta} />
        </aside>
      </div>
    </div>
  );
}
