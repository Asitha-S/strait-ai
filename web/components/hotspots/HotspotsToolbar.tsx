"use client";

import { useStore, type SortKey, type Layer } from "@/lib/store";
import type { AppData } from "@/lib/types";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "impact", label: "Impact" },
  { value: "volume", label: "Volume" },
  { value: "worsening", label: "Getting worse" },
  { value: "forecast", label: "Forecast" },
];

const LAYER_OPTIONS: { value: Layer; label: string }[] = [
  { value: "impact", label: "Congestion impact" },
  { value: "forecast", label: "Forecast risk" },
  { value: "enforcement", label: "Enforcement load" },
  { value: "temperament", label: "Temperament" },
];

const FIELD =
  "appearance-none rounded-md border border-slate-4 bg-slate-2 px-3 py-1.5 text-sm text-text-primary transition-colors duration-100 ease-in-out hover:border-slate-5 focus-visible:border-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary";

export interface HotspotsToolbarProps { data: AppData; }

export default function HotspotsToolbar({ data }: HotspotsToolbarProps) {
  const stationFilter = useStore((s) => s.stationFilter);
  const setStation = useStore((s) => s.setStation);
  const sort = useStore((s) => s.sort);
  const setSort = useStore((s) => s.setSort);
  const criticalOnly = useStore((s) => s.criticalOnly);
  const setCriticalOnly = useStore((s) => s.setCriticalOnly);
  const repeatOnly = useStore((s) => s.repeatOnly);
  const setRepeatOnly = useStore((s) => s.setRepeatOnly);
  const activeLayer = useStore((s) => s.activeLayer);
  const setLayer = useStore((s) => s.setLayer);
  const planMode = useStore((s) => s.planMode);

  if (planMode) return null;

  const stations = [...data.stations].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-4 bg-slate-1 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-text-secondary">
          <span id="tb-station">My station</span>
          <select aria-labelledby="tb-station" className={FIELD} value={stationFilter ?? ""}
            onChange={(e) => setStation(e.target.value === "" ? null : e.target.value)}>
            <option value="">All Bengaluru</option>
            {stations.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
          </select>
        </label>

        <label className="flex items-center gap-2 text-xs text-text-secondary">
          <span id="tb-sort">Sort</span>
          <select aria-labelledby="tb-sort" className={FIELD} value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}>
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-text-primary">
          <input type="checkbox"
            className="h-4 w-4 shrink-0 cursor-pointer rounded-sm border-slate-4 bg-slate-2 accent-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
            checked={criticalOnly} onChange={(e) => setCriticalOnly(e.target.checked)} />
          Critical only
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-text-primary">
          <input type="checkbox"
            className="h-4 w-4 shrink-0 cursor-pointer rounded-sm border-slate-4 bg-slate-2 accent-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
            checked={repeatOnly} onChange={(e) => setRepeatOnly(e.target.checked)} />
          Repeat offenders only
        </label>
      </div>

      <div role="radiogroup" aria-label="Map layers" className="flex items-center gap-0.5 rounded-md border border-slate-4 bg-slate-2 p-0.5">
        {LAYER_OPTIONS.map((o) => {
          const active = o.value === activeLayer;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={active}
              onClick={() => setLayer(o.value)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                active ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:text-text-primary"
              }`}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
