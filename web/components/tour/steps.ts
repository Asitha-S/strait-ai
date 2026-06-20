import type { useStore } from "@/lib/store";

/**
 * The store's full state/actions object, as returned by `useStore.getState()`
 * (or read inside a component via the `useStore()` hook with no selector).
 * `apply` only calls setters, so this is the minimal shape it needs.
 */
export type TourStoreActions = ReturnType<typeof useStore.getState>;

export interface TourStep {
  title: string;
  body: string;
  apply: (store: TourStoreActions) => void;
}

/**
 * The five honest narrative beats for the ~3-minute judge demo. Order is
 * fixed and intentional: problem -> validated model -> prescriptive ROI ->
 * severity-mix/confidence -> roadmap. Each beat reconfigures the live
 * dashboard via the store so the map and panels visibly react in step,
 * matching the language of PRODUCT.md (no overclaiming; honesty as a
 * feature, not a footnote).
 */
export const STEPS: TourStep[] = [
  {
    title: "The problem",
    body: "Parking-induced congestion is invisible in most city data. What we have is enforcement tickets — every record here is a citation, not a direct measurement of congestion. We turn 248k Bengaluru BTP violation records into a citywide burden map.",
    apply: (s) => {
      s.setLayer("burden");
    },
  },
  {
    title: "A validated model",
    body: "The hotspot forecast isn't curve-fit to the data it's judged on. Trained on the early period, it forecasts the held-out period's worst hotspots at AUC 0.82, against a 0.77 naive baseline.",
    apply: (s) => {
      s.setLayer("risk");
    },
  },
  {
    title: "Prescriptive ROI",
    body: "The payoff is actionable: deploy K patrol units and read off the share of citywide congestion impact they cover, straight from a precomputed diminishing-returns curve.",
    apply: (s) => {
      s.setLayer("burden");
      s.setK(50);
    },
  },
  {
    title: "Severity mix & data confidence",
    body: "An honest secondary lens: the enforcement severity mix by hotspot, paired with a confidence layer that flags low-observation cells rather than dressing them up as certain.",
    apply: (s) => {
      s.setLayer("confidence");
    },
  },
  {
    title: "Roadmap",
    body: "This is built entirely from enforcement records, so it can only see where citations are issued. Confirming true unmonitored congestion blind spots would need an independent traffic feed — that's the next step, not a claim we make today.",
    apply: (s) => {
      s.setLayer("confidence");
      s.selectCell(null);
    },
  },
];
