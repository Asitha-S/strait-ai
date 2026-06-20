# Strait AI Web App — Design Spec

**Date:** 2026-06-20
**Status:** Approved (pending written-spec review)
**Area:** new `web/` Next.js app (static), consumes `artifacts/*.json`
**Depends on:** [Winning Angles Arc](2026-06-20-winning-angles-arc-design.md) ·
honest-framing constraint from the `enforcement-data-limitation` project memory

## Purpose

The static frontend for Strait AI — a **hybrid dashboard + guided tour** that turns
the precomputed artifacts into a judge-winning, *honest* demo for the Flipkart
Gridlock theme. A BTP analyst can explore it like a real tool; a "Play demo" tour
walks the narrative in a fixed, unmissable order. UI polish is a top priority.

## Hard constraints (carried from CLAUDE.md + project memory)

- **Static, no backend.** Next.js `output: 'export'` → Vercel. Reads precomputed
  `artifacts/*.json` only; no API/DB/live inference.
- **Tokenless map tiles** (Carto dark-matter / OpenFreeMap) — no API key.
- **Honest narrative (load-bearing).** Lead with validation + ROI + impact-weighted
  hotspots. The gap is presented as **"enforcement severity-mix"**, **never "blind
  spots."** Show `gap_divergence_ok` honestly. Name the limitation as a roadmap
  strength (true blind spots need an independent traffic feed). No claim the
  ticket-only data cannot support. See the `enforcement-data-limitation` memory.
- **State the real date range — Nov 2023–Apr 2024** (despite the filename), per
  CLAUDE.md.
- **What-if runs in-browser TypeScript** (`web/lib/patrol.ts`) — **no ML in the
  browser**; it only re-reads/re-ranks precomputed cells.
- Artifacts stay aggregated/small; deck.gl renders precomputed cells, not raw points.
- **The UI build uses the `design-for-ai` and `impeccable` skills** (foundations
  first, then component polish).

## Aesthetic direction

**Credible-dark ops console.** Dark slate UI, dark basemap, glowing deck.gl data.
Restrained: one–two accent colors (not rainbow neon), strong typography, real
numbers prominent, clear hierarchy — it should feel built for a BTP analyst's desk,
not a game. `design-for-ai` locks the color system, type scale, layout proportions,
and motion before components are built.

### Signature beat — professional coverage/confidence layer

The honesty angle, executed soberly (NOT theatrical). A standard data-confidence /
enforcement-coverage device: well-observed cells render at full confidence; sparse
areas use standard low-confidence cartography (muted/hatched, *"insufficient
observation"*). A quiet **integrity badge** ("data-integrity: divergence not
established — ρ=0.91", read live from `meta.json`) plus a one-line methodology note (detection bias / the dark
figure of crime, stated as a known limitation we account for). This is the beat no
other team will have, and it reads as rigor.

## Architecture & stack

- **Next.js (App Router, `output: 'export'`)** + **Tailwind** + **shadcn/ui**.
- **MapLibre GL** basemap + **deck.gl** overlay layers.
- One lightweight client store (Zustand) holds: `activeLayer`, `selectedCellId`,
  `whatIfK`, `tourStep`. **The guided tour is a function that sets this store** — the
  dashboard is fully usable if the tour is never run (demo-safe).
- Build step copies `artifacts/*.json` → `web/public/data/`; typed in `lib/types.ts`.

## File structure

```
web/
  next.config.mjs            # output: 'export'
  app/layout.tsx, app/page.tsx          # the single dashboard page
  components/
    map/MapView.tsx, map/layers.ts      # deck.gl layers + selection
    panels/KpiStrip.tsx, Scorecard.tsx,
           ValidationPanel.tsx, CoveragePanel.tsx, IntegrityBadge.tsx
    tour/GuidedTour.tsx, tour/steps.ts
    timelapse/TimeLapse.tsx             # STRETCH
  lib/
    types.ts                # artifact types
    data.ts                 # load /public/data/*.json
    store.ts                # Zustand state
    patrol.ts               # in-browser what-if (no ML)
    design/tokens.ts        # from design-for-ai
  public/data/*.json        # copied artifacts
  __tests__/patrol.test.ts, smoke tests
```

## Components (one job each; MVP unless tagged STRETCH)

- **`MapView`** [MVP] — deck.gl layers over the dark basemap; cell click → select.
  Layers: *congestion burden* (`cis_100`), *forecast risk* (`risk_next_week`),
  *enforcement coverage/confidence* (observation density from `volume` +
  `gap_divergence_ok`), *criticality* (`is_critical`).
- **`KpiStrip`** [MVP] — real date range (Nov 2023–Apr 2024), rows, `peak_hour`,
  hotspot & critical counts (from `meta.json` / `city_kpis.json`).
- **`Scorecard`** [MVP] — on cell select, explainable breakdown from the
  `hotspots.json` cell: CIS (`cis_100`), severity composition (`heavy_share`,
  `junction_share`, `peak_share`), `top_subtypes`, forecast (`risk_next_week`,
  `dow_profile`/`forecast_daily`), `anomaly_flag`, `enforcement_count`, severity-mix
  tier (`gap_tier`, badged honestly when divergence not established).
- **`ValidationPanel`** [MVP] — predictive AUC (0.82) vs baseline (0.77),
  peaks-at-commute, rank stability, from `validation.json` + `meta.json`. The
  credibility beat.
- **`CoveragePanel` + what-if** [MVP] — coverage curve + headline ("deploy K patrols
  → Y% of citywide impact") from `coverage.json`; a `K` slider recomputed by
  `lib/patrol.ts`. All numbers trace to the precomputed curve.
- **`IntegrityBadge` + confidence layer** [MVP] — the signature (above), from
  `meta.json` (`gap_rank_correlation`, `gap_divergence_ok`) + per-cell `volume`.
- **`GuidedTour`** [MVP-minimal] — ordered beats that set store state (layer +
  selected cell + open panel + highlight). Thin orchestrator; never required.
- **`TimeLapse`** [STRETCH] — hour-of-day animation from `hotspot_timeseries.json`;
  **fallback: a static hour-slider.**

## The honest narrative (guided-tour order)

1. **The problem** — invisible congestion; the data is *enforcement tickets* (state
   scope honestly).
2. **Validated impact model** — forecasts the held-out period's worst hotspots
   (AUC 0.82 vs 0.77 baseline); peaks at commute. "Not curve-fit — it forecasts."
3. **Prescriptive ROI** — deploy K patrols → cover Y% of citywide congestion impact
   (coverage curve + what-if).
4. **Enforcement severity-mix + data confidence** — honest: among *patrolled* cells,
   effort skews volume-vs-severity; integrity badge + coverage/confidence layer show
   exactly what the data can and cannot support.
5. **Roadmap** — true unmonitored blind spots would need an independent traffic feed
   (probe speeds / loop counts); that's the path forward.

## MVP scope (must work for the demo)

Dark `MapView` (burden + forecast + coverage/confidence + criticality layers) ·
`KpiStrip` · `Scorecard` · `ValidationPanel` · `CoveragePanel` with what-if ·
`IntegrityBadge`/confidence · a minimal `GuidedTour`. This is a **complete, honest,
self-standing demo** with zero stretch items.

## STRETCH BACKLOG — explicitly tracked, do NOT forget

Each is additive and demo-safe (MVP works without it). Build only after MVP is green:

1. **Time-lapse animation** ("watch the city breathe" by hour) — fallback: hour-slider.
2. **Richer coverage/confidence cartography** (hatching, smooth confidence gradient,
   animated legend).
3. **Severity-mix lens upgrade** — only if the lens feels thin in the UI: implement
   the deferred per-incident **intensity** metric in the pipeline (see the parked
   `2026-06-20-intensity-lens-enforcement-gap-design.md`, reframed honestly as
   severity-mix), then add an intensity layer here.
4. **Micro-interaction polish** — hover tooltips, layer cross-fades, panel
   transitions, cinematic camera moves on tour steps.
5. **Anomaly "heating up" callouts** — surface `anomaly_flag` cells as live alerts.
6. **`design-for-ai:hone` final quality pass** before recording the demo.
7. **Repeat-offender view** from `repeat_offenders.json` (secondary intelligence).

## Error handling / demo-safe fallbacks

- Missing/empty artifact → graceful empty state, never a crash.
- Tokenless basemap; if tiles fail, a flat dark background still renders the deck.gl
  cells.
- What-if reads only precomputed numbers — never depends on in-browser compute being
  correct under pressure.
- `gap_divergence_ok: false` renders as the honest integrity badge, not an error.

## Testing

- **`patrol.ts`** what-if math (unit tests against fixture `coverage.json` /
  `hotspots.json`): K → coverage%, monotonic, headline matches.
- **Type/data-binding guards** for artifact shapes (`lib/types.ts`).
- **Render smoke tests** for each panel with a fixture artifact (renders, no crash,
  shows key numbers). The pipeline is already fully tested; UI tests stay lightweight.

## Non-goals / out of scope

- No backend, auth, or live data.
- No new pipeline work in MVP (the deferred intensity metric stays deferred — Stretch #3).
- No external data anywhere (honest narrative depends on this).

## Decomposition note

One subproject → one MVP-first implementation plan. The plan sequences:
scaffold → `design-for-ai` foundations → MVP components (TDD) → guided tour → then
the Stretch backlog, in order, as time allows. `impeccable` drives component build
and polish throughout.
