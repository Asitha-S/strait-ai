"use client";

import { useStore, type View } from "@/lib/store";
import type { AppData } from "@/lib/types";

const NAV: { id: View; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "hotspots", label: "Hotspots" },
  { id: "patrol", label: "Patrol" },
  { id: "forecast", label: "Forecast" },
];

export interface SidebarProps { data: AppData; }

export default function Sidebar({ data }: SidebarProps) {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const stationFilter = useStore((s) => s.stationFilter);
  const setStation = useStore((s) => s.setStation);

  const stations = [...data.stations].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <nav
      role="navigation"
      aria-label="Pages"
      className="flex w-[200px] shrink-0 flex-col gap-1 border-r border-slate-4 bg-slate-1 px-3 py-4"
    >
      <div className="mb-4 flex flex-col gap-1.5 px-3">
        <label htmlFor="sidebar-station" className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
          My Station
        </label>
        <select 
          id="sidebar-station" 
          className="appearance-none rounded-md border border-slate-4 bg-slate-2 px-2.5 py-1.5 text-sm text-text-primary transition-colors duration-100 ease-in-out hover:border-slate-5 focus-visible:border-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary w-full"
          value={stationFilter ?? ""}
          onChange={(e) => setStation(e.target.value === "" ? null : e.target.value)}
        >
          <option value="">All Bengaluru</option>
          {stations.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
        </select>
      </div>
      {NAV.map(({ id, label }) => {
        const active = id === view;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3 py-2 text-left text-sm font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
              active ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:bg-slate-2 hover:text-text-primary"
            }`}
          >
            {label}
          </button>
        );
      })}
    </nav>
  );
}
