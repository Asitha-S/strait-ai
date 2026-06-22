# Strait AI — Forecast Page Design

**Date:** 2026-06-22
**Status:** Approved design, ready for implementation plan
**Scope:** A new **Forecast** page — the operational complement to Hotspots. Master–detail:
a sorted station list on the left; a selected-station detail on the right with a forecast
line+band chart on top and a hotspot map below. Third page of the dashboard redesign (after
Overview and Hotspots, both merged). This is the **parked Forecast page rebuilt from a real
design pass** — not a recovery of the parked frontend, which looked broken.

---

## 1. Why this page, at this grain

Hotspots answers "where is it bad **now**." Forecast answers "which stations are trending up,
where to pre-position **next week**." It is the operational read on the forecast model's output.

**Station grain is deliberate and honest:**

- The forecast model (Phase 2a) was built and benchmarked on a **station-week panel** (54
  stations × ~23 weeks) — the only level where it honestly beats baseline (walk-forward CV:
  count R² ≈ 0.62, impact R² ≈ 0.64, 80% interval coverage ≈ 0.80, recorded in `meta.json`).
- At the **hotspot/cell** grain (~7,400 cells over the same 23 weeks) most cells have a handful
  of violations total — a per-cell weekly forecast would be almost entirely noise. That was
  tried and did **not** beat the base rate, which is why the per-hotspot risk model stayed a
  *classifier*, not a forecaster. Forecasting finer than the data supports is exactly the
  fabricated-confidence move the honesty stance rules out.
- Stations are the operational unit BTP staffs by. "Next week Station X ~ 400 violations (range
  150–770)" is directly actionable; "cell #4821 might see 2" is not.

**Framing (locked):** forecasts are **expected ranges, not precise predictions.** No
model-quality hero stat on the page (no R²/coverage/accuracy). The model does not beat the
base-rate *blend* on point accuracy, so the page never claims precision — it shows the expected
value inside its 80% interval and lets the band carry the uncertainty.

## 2. Problem this fixes (why the parked version looked broken)

The parked page (`parked/forecast-page-2b`) rendered all 54 stations at once as a scrolling
list of tiny bespoke-`<svg>` interval bars, each scaled to a **single shared `domainMax`**.
Station next-week expected ranges from Upparpet (~1305, hi 2539) down to "No Police Station"
(~11, hi 23) — a ~110× range — so small stations rendered as 1px slivers near zero.
Unreadable by construction. The map was huge and near-empty; rows were sparse; the "heating up"
panel labeled near-zero noise as "rising."

**The structural fixes, by design:**

- **One station in focus at a time** (master–detail), so the chart gets a **per-station
  Y-scale** — no shared domainMax, no squish.
- **No bespoke hand-`<svg>`.** Charts use the proven **bklit** (@visx-based) system already
  shipped on Overview. Where a band/area is needed and bklit can't draw it natively, a small
  **@visx `<AreaClosed>` layer** (the same engine bklit uses, token-themed) draws it — an
  approved fallback, explicitly NOT the rejected hand-`<svg>` approach.
- **No false trend claims.** The trend marker is a real computed delta vs. the station's own
  recent average; `fallback` (base-rate) stations make no ↑/↓ claim.

## 3. Scope & Constraints (locked)

- **Static, offline, no backend.** No new data, no new fetching. All three artifacts
  (`station_forecast.json`, `station_weekly.json`, `hotspots.json`) are already loaded into
  `AppData`. Pure UI + pure-function derivation over loaded data.
- **No bespoke SVG charts.** bklit (@visx) for the line; a small @visx `<AreaClosed>` layer
  only if bklit can't draw the band natively. Nothing resembling the parked `IntervalBar.tsx`.
- **Per-station Y-scale** in the chart — never a single shared domain across stations.
- **Honesty (LOCKED).** Real data only; label the **Nov 2023 – Apr 2024** period; NO
  "Live Data"/accuracy/growth-%/model-quality hero text; forecasts framed as expected ranges;
  trend = real computed delta, never an invented %; the map plots **real member-hotspot coords,
  never a synthesized station centroid.**
- **credible-dark tokens are the source of truth.** Reuse existing token classes; no re-skin,
  no hardcoded hex.
- **Do NOT touch** MapView / Dossier / Hotspots internals / the Overview page. This page is
  additive. The collaborator Temperament Atlas path (through MapView/Dossier) is untouched.
- **Do NOT recover** the parked NavRail / PageRouter / StubPage shell — navigation uses the
  current stacked Sidebar.

## 4. Architecture

The store's `view` axis gains a third value; a new `selectedStation` field drives the detail.

```ts
export type View = "overview" | "hotspots" | "forecast";   // adds "forecast"
view: View;                                                // default stays "hotspots"
selectedStation: string | null;                            // station name, drives detail
setSelectedStation: (name: string | null) => void;
```

`AppShell` swaps its body on `view`; the Sidebar and Header stay mounted across all three views.

```
AppShell ("use client", reads view)
├── Header                       (unchanged)
└── body row
    ├── Sidebar                  (NAV: Overview / Hotspots / Forecast + pinned Build-patrol)
    └── view === "overview"  ? OverviewPage
        view === "hotspots"  ? HotspotsPage
        view === "forecast"  ? ForecastPage   (master list + selected-station detail)
```

```
┌ FORECAST PAGE ────────────────────────────────────────────────┐
│ StationList (left)     │  Selected-station detail (right)       │
│ sorted by next-week    │  ┌─────────────────────────────────┐  │
│ expected, busiest top  │  │ ForecastChart                   │  │
│                        │  │  23-wk history line → next-wk   │  │
│ ▸ Upparpet  1305 ↑     │  │  forecast point + shaded 80%    │  │
│   Shivajinagar 995 →   │  │  band (fan chart), per-station  │  │
│   Malleshwaram 829 ↓   │  │  Y-scale; Violations|Impact     │  │
│   HAL Old…   799 ↑     │  └─────────────────────────────────┘  │
│   …(54 total)          │  ┌─────────────────────────────────┐  │
│                        │  │ StationMap                      │  │
│                        │  │  fitBounds → this station's     │  │
│                        │  │  real member hotspots           │  │
│                        │  └─────────────────────────────────┘  │
└────────────────────────┴───────────────────────────────────────┘
```

## 5. Store change

- Add `"forecast"` to the `View` union; default `view` stays `"hotspots"`.
- Add `selectedStation: string | null` (default `null`) and `setSelectedStation`.
- All existing fields/setters unchanged (`selectCell`, `setView`, `stationFilter`, `sort`,
  `criticalOnly`, `repeatOnly`, `activeLayer`, `planMode`, `planK`, `activeTab`).
- The Hotspots `stationFilter` (worklist filter) is a **separate** concept from `selectedStation`
  (Forecast detail selection); they do not alias.

## 6. Data flow (nothing new fetched)

- `station_forecast.json` → 54 × `{ name, expected_count, count_lo, count_hi, expected_impact,
  impact_lo, impact_hi, n_weeks, fallback }`.
- `station_weekly.json` → 54 × `{ name, weeks: [{ week, count, impact }] }` (~23 weeks,
  2023-11-06 → 2024-04-08).
- `hotspots.json` → member hotspots for the map, filtered by station.
- The two station sources join by station `name`.

## 7. `lib/forecast.ts` — pure derivation (recover + clean from parked branch)

The parked `web/lib/forecast.ts` already implements most of what's needed; **recover and reuse**
these pure functions rather than reinventing them (drop the heating-up/cell-risk pieces — out of
scope here):

- `type Metric = "count" | "impact"`
- `recentMean(weekly, metric, n = 4)` — station's own recent n-week average.
- `expectedFor(row, metric)` — `expected_count` or `expected_impact`.
- `bandFor(row, metric)` — `[lo, hi]` for the chosen metric.
- `movementDelta(row, weekly, metric)` — forecast expected minus `recentMean` (the real,
  computed trend; NOT a growth %).
- `sortForecasts(rows, weekly, metric)` — order by expected, busiest first.
- `memberHotspots(hotspots, stationName)` — real member hotspots for a station (real coords).
- A `trendMarker(row, weekly, metric)` helper deriving `"up" | "flat" | "down"` from
  `movementDelta` with a small dead-band; returns `"flat"` (no claim) when `row.fallback` is
  true. **Drop** `heatingUp` / `HeatingHotspot` / `lastWeekActual` unless a component needs them.

All pure, unit-tested, no React.

## 8. Components & files

- **Modify** `web/lib/store.ts` — add `"forecast"` to `View`; add `selectedStation` +
  `setSelectedStation`.
- **Create** `web/lib/forecast.ts` — recovered/cleaned pure helpers (§7).
- **Create** `web/components/pages/ForecastPage.tsx` — master–detail composition; default-selects
  the top-sorted station when `selectedStation` is null; passes the selected row/weekly to the
  detail panels.
- **Create** `web/components/forecast/StationList.tsx` — left list, sorted by next-week expected
  (busiest first), each row: name + expected + trend marker (↑/→/↓); click → `setSelectedStation`;
  active row styled with the established accent treatment + `aria-current`.
- **Create** `web/components/forecast/ForecastChart.tsx` — bklit line of 23-week history → a
  distinct next-week forecast point (dashed connector) + shaded 80% band (`lo`–`hi`),
  **per-station Y-scale**; a Violations|Impact metric toggle; honest caption (the band is the
  80% prediction interval; forecast is an expected range). If bklit can't draw the band natively,
  a small @visx `<AreaClosed>` layer draws it (token-themed). `role="img"` + aria-label like the
  Overview charts; mocked in tests (jsdom can't size @visx).
- **Create** `web/components/forecast/StationMap.tsx` — recovered `ForecastMap`: on
  `selectedStation`, plots that station's real member hotspots (CIS-ramped, real `lat`/`lng`) and
  `fitBounds` zooms to them (`padding: 60, maxZoom: 14, ~600ms`). WebGL-gated via
  `isWebGLAvailable` → quiet "map unavailable" fallback. **No centroid fabrication:** if a station
  has zero member hotspots, show an empty-state note, never a synthesized point.
- **Modify** `web/components/shell/Sidebar.tsx` — add a third nav item **Forecast**, stacked
  under Hotspots (Overview / Hotspots / Forecast); Build-patrol stays pinned at `mt-auto`.
- **Modify** `web/components/shell/AppShell.tsx` — add the `view === "forecast"` branch →
  `<ForecastPage data={data} />`.

## 9. Error handling

No new data paths. If a station has no weekly history, the chart shows an empty-state; if it has
no member hotspots, the map shows an empty-state (no fake point). WebGL-absent → map fallback.
Existing `page.tsx` load/error states are untouched.

## 10. Testing

Vitest + @testing-library/react:

- **Store:** `view` default still `"hotspots"`; the union now includes `"forecast"`;
  `setSelectedStation` sets/clears `selectedStation`.
- **`lib/forecast.ts`:** `expectedFor`/`bandFor` pick the right metric fields; `recentMean` over
  a known series; `movementDelta` sign; `trendMarker` returns `"flat"` (no claim) when
  `fallback` is true and otherwise reflects the delta dead-band; `sortForecasts` orders by
  expected busiest-first; `memberHotspots` filters by station and returns real coords.
- **StationList:** renders sorted busiest-first; shows the trend marker; clicking a row calls
  `setSelectedStation` with that name; active row has `aria-current`.
- **ForecastChart:** renders the history line + forecast point + band; the Violations|Impact
  toggle switches the plotted metric; no model-quality text present (honesty absence asserted);
  per-station scale (two different stations don't share a hardcoded domain). Chart internals
  mocked as on Overview.
- **StationMap:** WebGL-absent → fallback rendered, no throw; a zero-member station → empty-state,
  not a fabricated point.
- **AppShell:** `view === "forecast"` renders ForecastPage; `"overview"`/`"hotspots"` unchanged.

## 11. Success criteria

- Forecast is a first-class page, reachable from the stacked Sidebar nav (Overview / Hotspots /
  Forecast), Build-patrol still pinned bottom; default view stays Hotspots.
- Selecting a station shows a **legible, per-station-scaled** forecast chart (history → forecast
  point + 80% band) on top and a map that zooms to that station's **real** hotspots below.
- No bespoke `<svg>` chart anywhere; charts are bklit/@visx, token-themed.
- Honesty intact: no model-quality hero stat, period labeled, forecasts are ranges, trend is a
  real delta with no claim on fallback stations, map plots real coords only.
- Tests + static build green (`output: 'export'` intact); credible-dark tokens preserved;
  MapView/Dossier/Hotspots/Overview untouched; Temperament path intact.

## 12. Out of scope

- Hotspot/cell-grain forecasting (noise — deliberately not done).
- Any pipeline/artifact change.
- Recovering the parked NavRail / PageRouter / StubPage shell (we use the stacked Sidebar).
- Changes to MapView / Dossier / the Hotspots worklist internals / PatrolPlan.
- The remaining pages (Stations, Analytics, Patrol-as-page) — separate specs.
