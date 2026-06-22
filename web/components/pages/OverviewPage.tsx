import type { AppData } from "@/lib/types";
import KpiRow from "@/components/overview/KpiRow";
import HotspotCards from "@/components/overview/HotspotCards";
import HourlyTrendChart from "@/components/overview/HourlyTrendChart";
import StationsBarChart from "@/components/overview/StationsBarChart";
import VehicleMixDonut from "@/components/overview/VehicleMixDonut";
import DailyBriefing from "@/components/panes/DailyBriefing";

const MONTH = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function monthYear(iso: string): string {
  const [y, m] = iso.split("-");
  return `${MONTH[Number(m) - 1] ?? m} ${y}`;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-4 bg-slate-1 p-4">
      <h2 className="text-xs font-semibold text-text-secondary">{title}</h2>
      {children}
    </section>
  );
}

export interface OverviewPageProps { data: AppData; }

export default function OverviewPage({ data }: OverviewPageProps) {
  const { kpis, stations, hotspots, validation } = data;
  return (
    <main aria-label="Overview" className="flex-1 overflow-y-auto bg-slate-0 p-5">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Bengaluru parking congestion</h1>
          <p className="text-xs text-text-secondary">
            Enforcement data · {monthYear(kpis.date_start)} – {monthYear(kpis.date_end)}
          </p>
        </div>

        <KpiRow kpis={kpis} stationCount={stations.length} />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel title="Today's briefing"><DailyBriefing data={data} /></Panel>
          <Panel title="When congestion peaks">
            <HourlyTrendChart hourCurve={validation.temporal.hour_curve} peakHour={validation.temporal.peak_hour} />
          </Panel>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel title="Busiest stations"><StationsBarChart stations={stations} /></Panel>
          <Panel title="What's being ticketed"><VehicleMixDonut mix={kpis.vehicle_mix} /></Panel>
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold text-text-secondary">Top hotspots</h2>
          <HotspotCards hotspots={hotspots} />
        </section>
      </div>
    </main>
  );
}
