"use client";

import { useStore, type SortKey, type Layer } from "@/lib/store";
import type { AppData } from "@/lib/types";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "impact", label: "Impact" },
  { value: "volume", label: "Volume" },
  { value: "worsening", label: "Getting worse" },
  { value: "forecast", label: "Forecast" },
];

const LAYER_OPTIONS: { value: Layer; label: string; desc: string }[] = [
  { value: "impact", label: "Congestion impact", desc: "Frequency × severity × junction × peak" },
  { value: "forecast", label: "Forecast risk", desc: "ML-predicted recurrence (next 7 days)" },
  { value: "enforcement", label: "Enforcement load", desc: "Ticket volume — finds enforcement gaps" },
  { value: "temperament", label: "Temperament", desc: "Chronic / flare / emerging — the time-shape, not the height" },
];

/** Section label — quiet group heading, not a tracked-uppercase eyebrow. */
function GroupLabel({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <span id={id} className="text-xs font-medium text-text-secondary">
      {children}
    </span>
  );
}

const FIELD_CLASS =
  "w-full appearance-none rounded-md border border-slate-4 bg-slate-2 px-3 py-2 text-sm text-text-primary transition-colors duration-100 ease-in-out hover:border-slate-5 focus-visible:border-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary";

export interface SidebarProps {
  data: AppData;
}

/**
 * Persistent control rail. role="complementary" — it scopes and sorts the
 * worklist and switches map layers, but it is not the primary task surface
 * (that is the middle pane). Quiet labelled groups, standard form controls,
 * the single cool accent reserved for the active/selected state.
 */
export default function Sidebar({ data }: SidebarProps) {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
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
  const enterPlan = useStore((s) => s.enterPlan);
  const exitPlan = useStore((s) => s.exitPlan);

  const stations = [...data.stations].sort((a, b) => a.name.localeCompare(b.name));

  // Roving-tabindex keyboard nav for the map-layers radiogroup (ARIA-APG radio
  // pattern): the group is one tab stop, and arrow keys move selection to the
  // adjacent radio, check it, and focus it — so a keyboard-only operator can
  // switch map layers without a mouse.
  function onLayerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    const current = LAYER_OPTIONS.findIndex((o) => o.value === activeLayer);
    let next = current;
    if (e.key === "ArrowDown" || e.key === "ArrowRight")
      next = (current + 1) % LAYER_OPTIONS.length;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft")
      next = (current - 1 + LAYER_OPTIONS.length) % LAYER_OPTIONS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = LAYER_OPTIONS.length - 1;
    else return;
    e.preventDefault();
    const target = LAYER_OPTIONS[next];
    setLayer(target.value);
    document.getElementById(`layer-${target.value}`)?.focus();
  }

  return (
    <nav
      role="complementary"
      aria-label="Controls"
      className="flex w-[260px] shrink-0 flex-col gap-6 overflow-y-auto border-r border-slate-4 bg-slate-1 px-4 py-5"
    >
      {/* View */}
      <div className="flex flex-col gap-2">
        <GroupLabel id="view-label">View</GroupLabel>
        <div role="group" aria-labelledby="view-label" className="flex rounded-md border border-slate-4 bg-slate-2 p-0.5">
          {([["hotspots", "Hotspots"], ["overview", "Overview"]] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`flex-1 rounded px-2 py-1.5 text-sm font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                view === v ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* My station */}
      <div className="flex flex-col gap-2">
        <GroupLabel id="station-label">My station</GroupLabel>
        <select
          aria-labelledby="station-label"
          className={FIELD_CLASS}
          value={stationFilter ?? ""}
          onChange={(e) => setStation(e.target.value === "" ? null : e.target.value)}
        >
          <option value="">All Bengaluru</option>
          {stations.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Sort */}
      <div className="flex flex-col gap-2">
        <GroupLabel id="sort-label">Sort</GroupLabel>
        <select
          aria-labelledby="sort-label"
          className={FIELD_CLASS}
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {/* Filters */}
      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-0.5 text-xs font-medium text-text-secondary">
          Filters
        </legend>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-text-primary">
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 cursor-pointer rounded-sm border-slate-4 bg-slate-2 accent-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
            checked={criticalOnly}
            onChange={(e) => setCriticalOnly(e.target.checked)}
          />
          Critical only
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-text-primary">
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 cursor-pointer rounded-sm border-slate-4 bg-slate-2 accent-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
            checked={repeatOnly}
            onChange={(e) => setRepeatOnly(e.target.checked)}
          />
          Repeat offenders only
        </label>
      </fieldset>

      {/* Map layers */}
      <div className="flex flex-col gap-2">
        <GroupLabel id="layers-label">Map layers</GroupLabel>
        <div
          role="radiogroup"
          aria-labelledby="layers-label"
          className="flex flex-col gap-1"
        >
          {LAYER_OPTIONS.map((option) => {
            const isActive = option.value === activeLayer;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                id={`layer-${option.value}`}
                aria-checked={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setLayer(option.value)}
                onKeyDown={onLayerKeyDown}
                className={`flex items-start gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                  isActive
                    ? "bg-accent-primary/15 text-accent-primary"
                    : "text-text-secondary hover:bg-slate-2 hover:text-text-primary"
                }`}
              >
                <span
                  aria-hidden
                  className={`mt-[5px] h-2 w-2 shrink-0 rounded-full ${
                    isActive ? "bg-accent-primary" : "bg-slate-5"
                  }`}
                />
                <div className="flex flex-col">
                  <span>{option.label}</span>
                  <span className="text-[11px] leading-snug text-text-muted">
                    {option.desc}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Patrol plan */}
      <div className="mt-auto pt-2">
        {planMode ? (
          <button
            type="button"
            onClick={exitPlan}
            className="w-full rounded-md border border-slate-4 bg-slate-2 px-3 py-2 text-sm font-medium text-text-primary transition-colors duration-100 ease-in-out hover:border-slate-5 hover:bg-slate-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
          >
            Back to worklist
          </button>
        ) : (
          <button
            type="button"
            onClick={enterPlan}
            className="w-full rounded-md bg-accent-primary px-3 py-2 text-sm font-semibold text-slate-0 transition-colors duration-100 ease-in-out hover:bg-accent-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
          >
            Build patrol plan
          </button>
        )}
      </div>
    </nav>
  );
}
