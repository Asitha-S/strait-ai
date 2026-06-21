"use client";

import { useStore, type Tab } from "@/lib/store";
import type { AppData } from "@/lib/types";
import WorklistTab from "./WorklistTab";
import StationsTab from "./StationsTab";
import OffendersTab from "./OffendersTab";
import DailyBriefing from "./DailyBriefing";
import PatrolPlan from "@/components/patrol/PatrolPlan";

const TABS: { value: Tab; label: string }[] = [
  { value: "hotspots", label: "Hotspots" },
  { value: "stations", label: "Stations" },
  { value: "offenders", label: "Offenders" },
];

export interface MiddlePaneProps {
  data: AppData;
}

/**
 * Working-set pane scaffold. Carries the role="tablist" that switches the
 * three worklist views (Hotspots / Stations / Offenders), each rendered only
 * while active so the inactive panels stay cheap. When planMode is on, the
 * patrol plan takes over the whole pane in place of the tabs (the map stays
 * live on the right).
 */
export default function MiddlePane({ data }: MiddlePaneProps) {
  const activeTab = useStore((s) => s.activeTab);
  const setTab = useStore((s) => s.setTab);
  const planMode = useStore((s) => s.planMode);

  // Roving-tabindex keyboard nav for the tablist (ARIA-APG, automatic
  // activation): Left/Right (and Home/End) move selection to the adjacent tab
  // and focus it, so a keyboard-only operator can drive the views without a
  // mouse. The tab strip is one tab stop; Tab then moves into the panel.
  function onTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    const current = TABS.findIndex((t) => t.value === activeTab);
    let next = current;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (current + 1) % TABS.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      next = (current - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    const target = TABS[next];
    setTab(target.value);
    document.getElementById(`tab-${target.value}`)?.focus();
  }

  if (planMode) {
    return (
      <section
        aria-label="Patrol plan"
        className="flex w-[360px] shrink-0 flex-col overflow-hidden border-r border-slate-4 bg-slate-1"
      >
        <PatrolPlan hotspots={data.hotspots} coverage={data.coverage} />
      </section>
    );
  }

  return (
    <section
      aria-label="Working set"
      className="flex w-[360px] shrink-0 flex-col overflow-hidden border-r border-slate-4 bg-slate-1"
    >
      <DailyBriefing data={data} />
      <div
        role="tablist"
        aria-label="Worklist views"
        className="flex shrink-0 items-stretch gap-1 border-b border-slate-4 px-2 pt-2"
      >
        {TABS.map((tab) => {
          const isActive = tab.value === activeTab;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              id={`tab-${tab.value}`}
              aria-selected={isActive}
              aria-controls={`panel-${tab.value}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setTab(tab.value)}
              onKeyDown={onTabKeyDown}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                isActive
                  ? "border-accent-primary text-text-primary"
                  : "border-transparent text-text-secondary hover:text-text-primary"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-1 flex-col overflow-y-auto">
        {TABS.map((tab) => (
          <div
            key={tab.value}
            role="tabpanel"
            id={`panel-${tab.value}`}
            aria-labelledby={`tab-${tab.value}`}
            hidden={tab.value !== activeTab}
            className="flex flex-1 flex-col"
          >
            {tab.value === activeTab ? (
              tab.value === "hotspots" ? (
                <WorklistTab hotspots={data.hotspots} />
              ) : tab.value === "stations" ? (
                <StationsTab stations={data.stations} />
              ) : (
                <OffendersTab offenders={data.offenders} />
              )
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
