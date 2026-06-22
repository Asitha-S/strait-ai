"use client";

import { useStore, type View } from "@/lib/store";
import type { AppData } from "@/lib/types";

const NAV: { id: View; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "hotspots", label: "Hotspots" },
  { id: "forecast", label: "Forecast" },
];

export interface SidebarProps { data: AppData; }

export default function Sidebar(_props: SidebarProps) {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const planMode = useStore((s) => s.planMode);
  const enterPlan = useStore((s) => s.enterPlan);
  const exitPlan = useStore((s) => s.exitPlan);

  return (
    <nav
      role="navigation"
      aria-label="Pages"
      className="flex w-[200px] shrink-0 flex-col gap-1 border-r border-slate-4 bg-slate-1 px-3 py-4"
    >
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
