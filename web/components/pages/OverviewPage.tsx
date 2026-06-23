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

/* A plain bordered surface for the chart widgets, each of which already
 * carries its own inline label + stat — no second title, no nested-card
 * chrome. DailyBriefing brings its own complete bordered block, so it's
 * rendered bare rather than re-wrapped (avoids a doubled border). */
function Surface({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-4 bg-slate-1 p-4 ${className}`}>
      {children}
    </section>
  );
}

export interface OverviewPageProps { data: AppData; }

export default function OverviewPage({ data }: OverviewPageProps) {
  const { kpis, stations, hotspots, validation } = data;
  return (
    <main aria-label="Overview" className="flex-1 overflow-y-auto bg-slate-0 p-5">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Bengaluru parking congestion</h1>
          <p className="text-sm text-text-secondary">
            Enforcement data · {monthYear(kpis.date_start)} – {monthYear(kpis.date_end)}
          </p>
        </div>

        <KpiRow kpis={kpis} stationCount={stations.length} />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-lg border border-slate-4">
            <DailyBriefing data={data} />
          </div>
          <Surface>
            <HourlyTrendChart weekday={validation.temporal.hour_curve_weekday} weekend={validation.temporal.hour_curve_weekend} />
          </Surface>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Surface><StationsBarChart stations={stations} /></Surface>
          <Surface><VehicleMixDonut mix={kpis.vehicle_mix} /></Surface>
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-text-primary">Top hotspots</h2>
          <HotspotCards hotspots={hotspots} />
        </section>
      </div>
    </main>
  );
}
