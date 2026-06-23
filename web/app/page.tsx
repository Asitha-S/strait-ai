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
      <div className="flex h-screen flex-col items-center justify-center gap-8 bg-slate-0">
        <div className="relative flex h-16 w-16 items-center justify-center">
          <div className="absolute inset-0 animate-ping rounded-full border border-accent-primary/30" style={{ animationDuration: '2s' }} />
          <div className="h-2 w-2 rounded-full bg-accent-primary shadow-[0_0_12px_2px_rgba(61,183,232,0.6)]" />
        </div>
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="font-mono text-xs font-medium tracking-[0.2em] text-accent-primary uppercase">
            Strait AI
          </p>
          <p className="text-[11px] text-text-secondary uppercase tracking-wider">
            Loading congestion models
          </p>
        </div>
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
