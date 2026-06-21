"use client";

import { useEffect, useState } from "react";
import { loadAll } from "@/lib/data";
import type { AppData } from "@/lib/types";
import AppShell from "@/components/shell/AppShell";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: AppData };

export default function Home() {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    loadAll()
      .then((data) => {
        if (!cancelled) setState({ status: "ready", data });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : String(err);
          setState({ status: "error", message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-0">
        <p className="text-sm text-text-secondary">Loading congestion data&hellip;</p>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-0">
        <div className="flex max-w-md flex-col gap-2 rounded-lg border border-accent-alert/40 bg-slate-1 p-6">
          <p className="text-sm font-medium text-accent-alert">
            Couldn&apos;t load the dashboard data
          </p>
          <p className="text-xs text-text-secondary">{state.message}</p>
        </div>
      </div>
    );
  }

  return <AppShell data={state.data} />;
}
