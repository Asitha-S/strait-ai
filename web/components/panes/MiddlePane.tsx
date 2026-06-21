"use client";

import { useStore, type Tab } from "@/lib/store";
import type { AppData } from "@/lib/types";
import WorklistTab from "./WorklistTab";

const TABS: { value: Tab; label: string }[] = [
  { value: "hotspots", label: "Hotspots" },
  { value: "stations", label: "Stations" },
  { value: "offenders", label: "Offenders" },
];

/**
 * Empty placeholder body for a tab panel. Task 10 replaces these with the
 * station-roll / offender-table bodies. An empty state that names what will
 * live here rather than a bare spinner.
 */
function PanelPlaceholder({ label }: { label: string }) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <p className="text-sm text-text-muted">{label} list loads here.</p>
    </div>
  );
}

export interface MiddlePaneProps {
  data: AppData;
}

/**
 * Working-set pane scaffold. Carries the role="tablist" that switches the
 * three worklist views (Hotspots / Stations / Offenders). The panel bodies
 * are placeholders in this task; later tasks fill them.
 */
export default function MiddlePane({ data }: MiddlePaneProps) {
  const activeTab = useStore((s) => s.activeTab);
  const setTab = useStore((s) => s.setTab);

  return (
    <section
      aria-label="Working set"
      className="flex w-[360px] shrink-0 flex-col overflow-hidden border-r border-slate-4 bg-slate-1"
    >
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
              ) : (
                <PanelPlaceholder label={tab.label} />
              )
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
