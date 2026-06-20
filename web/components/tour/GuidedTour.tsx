"use client";

import { useStore } from "@/lib/store";
import { STEPS } from "./steps";

/**
 * Minimal store-driven guided tour for the ~3-minute judge demo. Renders as
 * a small floating panel over the bottom-center of the map — never a
 * full-screen modal — so the map and side panels stay visible and visibly
 * react as each beat's `apply` reconfigures the store. Closed by default;
 * the dashboard is fully usable without it.
 */
export default function GuidedTour() {
  const tourStep = useStore((s) => s.tourStep);
  const setTourStep = useStore((s) => s.setTourStep);

  if (tourStep === null) {
    return (
      <button
        type="button"
        onClick={() => {
          setTourStep(0);
          STEPS[0].apply(useStore.getState());
        }}
        className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-md border border-slate-4 bg-slate-1/95 px-4 py-2 text-sm font-medium text-text-primary shadow-[0_4px_16px_rgba(0,0,0,0.4)] backdrop-blur-sm transition-colors duration-100 ease-in-out hover:bg-slate-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
      >
        Play demo
      </button>
    );
  }

  const step = STEPS[tourStep];
  const isFirst = tourStep === 0;
  const isLast = tourStep === STEPS.length - 1;

  function goTo(index: number) {
    setTourStep(index);
    STEPS[index].apply(useStore.getState());
  }

  return (
    <div
      role="region"
      aria-label="Guided tour"
      className="absolute bottom-4 left-1/2 z-10 flex w-[420px] -translate-x-1/2 flex-col gap-3 rounded-lg border border-slate-4 bg-slate-1/95 p-4 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium uppercase tracking-[0.12em] text-text-secondary">
            Guided tour &middot; {tourStep + 1}/{STEPS.length}
          </span>
          <h2 className="text-sm font-semibold text-text-primary">{step.title}</h2>
        </div>
        <button
          type="button"
          aria-label="Exit tour"
          onClick={() => setTourStep(null)}
          className="shrink-0 rounded-md p-1 text-text-secondary transition-colors duration-100 ease-in-out hover:bg-slate-3 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <path
              d="M1 1L13 13M13 1L1 13"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      <p className="text-xs leading-snug text-text-secondary">{step.body}</p>

      <div className="flex items-center justify-between gap-3 border-t border-slate-4 pt-3">
        <div className="flex items-center gap-1.5" aria-hidden>
          {STEPS.map((s, index) => (
            <span
              key={s.title}
              className={`h-1.5 w-1.5 rounded-full transition-colors duration-100 ease-in-out ${
                index === tourStep ? "bg-accent-primary" : "bg-slate-4"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => goTo(tourStep - 1)}
            className="rounded-md border border-slate-4 px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors duration-100 ease-in-out hover:bg-slate-3 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Back
          </button>
          {isLast ? (
            <button
              type="button"
              onClick={() => setTourStep(null)}
              className="rounded-md bg-accent-primary/15 px-3 py-1.5 text-xs font-medium text-accent-primary transition-colors duration-100 ease-in-out hover:bg-accent-primary/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={() => goTo(tourStep + 1)}
              className="rounded-md bg-accent-primary/15 px-3 py-1.5 text-xs font-medium text-accent-primary transition-colors duration-100 ease-in-out hover:bg-accent-primary/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
