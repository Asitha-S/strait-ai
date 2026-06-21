# Strait AI — Nav Shell + Forecast Page Design (Phase 2b, scoped)

**Date:** 2026-06-22
**Status:** Approved design, ready for implementation plan
**Phase:** 2b (scoped slice). Builds the multi-page shell + the Forecast page only.
The other five pages (Overview / Hotspots / Analytics / Stations / Patrol) are stubbed
this build and ported in a FOLLOW-UP spec.
**Depends on:** Phase 2a station forecast model (merged — `station_forecast.json` served).
**Decisions of record:** `.superpowers/sdd/phase2-dashboard-decisions.md` (the full 6-page IA).

---

## 1. Problem

The app today is a single hardcoded three-pane operational console (`AppShell` →
Header / Sidebar / MiddlePane / Map+Dossier). There is no way to navigate to anything
else, and the Phase-2a station forecast model — a real, backtested, honest forecast with
80% prediction intervals — has no surface in the UI. We need (a) a multi-page shell so the
app stops being map-dependent, and (b) a Forecast page that puts the model on screen
credibly and honestly.

This spec is a deliberately scoped slice of the parked 6-page dashboard: it builds the
shell frame + client-side routing + the one fully-built page (Forecast). The remaining five
pages are reserved nav slots showing a placeholder, ported later.

## 2. Goal

- A **nav-rail shell** with six page slots and client-side view switching (one static `/`
  route, data loaded once), replacing the hardcoded three-pane `AppShell`.
- A **Forecast page** that makes the station forecast model feel real and honest: a
  map-of-member-hotspots linked to a ranked 80%-interval list, a history→forecast
  trajectory on the selected station, a "heating up" anomaly panel, and an honest method
  note — with **no model-quality hero stats** on the page.
- The existing operational console **preserved** (extracted, unmounted) so the follow-up's
  Hotspots page is a one-line swap.

## 3. Scope & Constraints (locked)

- **Static, offline, no backend.** Next.js `output: 'export'`, browser does no ML. All data
  from precomputed JSON artifacts.
- **Permitted dataset only.** Nov 2023 – Apr 2024 BTP data. State the real range in UI.
- **Honesty stance (LOCKED).** Real data only; label the period; NO "Live Data" badge, NO
  "AI Accuracy %", NO invented growth/delta theatrics, NO model-quality hero numbers on the
  dashboard. Model metrics (R²/AUC/coverage) live in `meta.json`/`validation.json`/the
  pitch, not as a page badge. This is the differentiator vs. the ParkVision reference.
- **No fabricated geometry.** Station markers are NOT placed at guessed/centroid
  coordinates. The map plots the selected station's **real member hotspots** at their exact
  `lat`/`lng` (the station→hotspot link already exists via `hotspot.police_station`).
- **No new charting dependency this build.** Bespoke SVG for the forecast visuals. The bklit
  compat spike is deferred to the follow-up Analytics/Overview spec.
- **credible-dark tokens are the source of truth** (`web/app/globals.css` `@theme` +
  `web/lib/design/tokens.ts`). No re-skin.
- **Client-side routing, not Next routes.** One `/` route; nav swaps `store.activePage`;
  data loads once in `page.tsx` and flows to all pages. NOT real Next.js per-page routes.

## 4. Architecture

**Approach A (chosen): page-content components, shell owns the frame.**

`app/page.tsx` keeps its load-once logic unchanged (fetch all artifacts → render
`<AppShell data>`). `AppShell` is rewritten from a hardcoded 3-pane layout into a frame:

```
AppShell
├── Header              (existing — unchanged)
├── NavRail             (NEW — 6 vertical page buttons, left edge)
└── PageRouter          (NEW — switch on store.activePage)
    ├── ForecastPage    (NEW — built this round)
    └── StubPage ×5     (NEW — Overview / Hotspots / Analytics / Stations / Patrol)
```

**Preserving the console:** today's `AppShell` body (Sidebar + MiddlePane + Map + Dossier)
is extracted **verbatim** into `components/hotspots/HotspotsConsole.tsx`. It is NOT mounted
this build — it sits ready so the follow-up's Hotspots page is a one-line swap
(`<StubPage>` → `<HotspotsConsole>`). Nothing operational is deleted, only unhooked from the
default view.

Rejected alternatives: (B) nav as an overlay inside AppShell → AppShell becomes a
god-component, mess pushed downstream; (C) real Next.js routes per page → contradicts the
load-once / client-switch decision, re-mounts per nav.

## 5. File structure

**New files:**
- `web/components/shell/NavRail.tsx` — 6-slot vertical rail; calls `setPage`; active item
  gets the credible-dark active treatment.
- `web/components/shell/PageRouter.tsx` — plain switch on `activePage` → page component;
  unknown pages fall through to `StubPage`. No lazy-load / Suspense (data already in memory).
- `web/components/pages/ForecastPage.tsx` — the Forecast page (composes the map + list +
  panels below).
- `web/components/pages/StubPage.tsx` — reusable inert "coming in next phase" placeholder;
  takes a page title prop.
- `web/components/forecast/ForecastMap.tsx` — own MapLibre+deck.gl + OSM-tile map; plots the
  selected station's member hotspots.
- `web/components/forecast/ForecastList.tsx` — ranked, selectable rows.
- `web/components/forecast/IntervalBar.tsx` — bespoke SVG 80%-band bar (point marker inside
  low–high band + last-week tick).
- `web/components/forecast/HeatingUpPanel.tsx` — Layer-2 anomaly side panel.
- `web/components/hotspots/HotspotsConsole.tsx` — extracted existing console (moved, not
  rewritten).
- `web/lib/forecast.ts` — pure helpers (sort, heating-up derivation, movement delta, member
  filter).

**Modified:**
- `web/lib/store.ts` — `+activePage`/`setPage`, `+selectedStation`, `+forecastSort`,
  `+forecastMetric`.
- `web/lib/data.ts` — `+station_forecast` and `+station_weekly` artifacts.
- `web/lib/types.ts` — `+StationForecast`, `+StationWeekly` types; `AppData` gains both.
- `web/components/shell/AppShell.tsx` — becomes the frame (Header + NavRail + PageRouter).
- `pipeline/*` + `web/public/data/` — new `station_weekly.json` artifact.

## 6. Store

One navigation axis + the page's own interaction state; everything existing is untouched
(the existing `activeTab`/`stationFilter`/`selectedCellId`/`planMode` belong to the console,
which the Hotspots page owns later).

```ts
export type Page =
  "overview" | "hotspots" | "analytics" | "forecast" | "stations" | "patrol";

// added to StoreState:
activePage: Page;                       // default "forecast" (the only live page this build)
setPage: (p: Page) => void;

selectedStation: string | null;         // forecast page: which station is selected
forecastSort: "movement" | "volume";    // default "movement"
forecastMetric: "count" | "impact";     // default "count"
// + their setters
```

`activePage` defaults to `"forecast"` so the app opens on the one built page; the follow-up
flips the default to `"overview"`.

## 7. Data & types

`station_forecast.json` is already served but NOT yet in `data.ts`'s `ARTIFACT_NAMES`. This
build adds it plus the new `station_weekly.json`. The loader already `Promise.all`s the list,
so both are purely additive parallel fetches.

```ts
export interface StationForecast {
  name: string;
  expected_count: number; count_lo: number; count_hi: number;
  expected_impact: number; impact_lo: number; impact_hi: number;
  n_weeks: number; fallback: boolean;
}
export interface StationWeeklyPoint { week: string; count: number; impact: number; }
export interface StationWeekly { name: string; weeks: StationWeeklyPoint[]; }

// AppData gains: stationForecast: StationForecast[]; stationWeekly: StationWeekly[];
```

`data.ts`: add `"station_forecast"` and `"station_weekly"` to `ARTIFACT_NAMES`, add fields to
`RawParts`/`AppData`, add the casts in `assembleAppData`. A missing/unreadable file throws the
existing per-artifact message; `page.tsx`'s existing error card covers it — no new error UI.

## 8. `lib/forecast.ts` (pure, unit-tested)

Deterministic transforms of already-loaded data — no fetching, no ML:

- `sortForecasts(rows, sort, metric, weekly) -> StationForecast[]` — `"volume"` ranks by
  `expected_count`/`expected_impact` desc; `"movement"` ranks by the forecast-vs-recent
  delta (expected vs. the station's recent weekly mean from `weekly`), rising first.
- `movementDelta(row, weekly, metric) -> number` — signed fractional change of the expected
  value vs. the station's recent weekly mean.
- `lastWeekActual(row, weekly, metric) -> number | null` — the most recent observed weekly
  value (drives the last-week tick).
- `heatingUp(hotspots) -> HeatingHotspot[]` — hotspots with `anomaly_flag === true`, sorted
  by `anomaly_score` desc, capped (top ~8); each carries `cell_id`, `address`/`area`,
  `risk_next_week`. **Place-named, never raw cell id** (location-legibility principle).
- `memberHotspots(hotspots, stationName) -> Hotspot[]` — `hotspots.filter(h =>
  h.police_station === stationName)`; the exact member cluster the map plots.

## 9. Forecast page

**Frame:** map-left / list-right, list drives the map, inside the page region (nav rail left,
header top).

```
┌──────────────────────────────────────────────────────────────────┐
│ Next-week forecast    Nov 2023–Apr 2024 · 54 stations  [count|impact]│
│ Expected violations per station, with 80% band       [movement|volume]│
├───────────────────────────────┬──────────────────────────────────┤
│  🗺️ <selected station>         │ RANKED LIST (selectable)         │
│     real member hotspots       │▸Banashankari ▁▃▅▇→15├─●─┤81 ~41  │
│     at exact coords            │   ▲ last wk 38     +18% ↑        │
│     (defaults to top station)  │ Indiranagar  12├──●──┤58   ~34   │
│                               │ Kengeri       6├●┤34       ~17   │
│                               ├──────────────────────────────────┤
│                               │ HEATING UP ↑  N hotspots rising  │
│                               │ • Koramangala  risk 0.71         │
├───────────────────────────────┴──────────────────────────────────┤
│ ⓘ Walk-forward backtest · 80% band from held-out residuals ·      │
│   station-level (per-hotspot week-ahead is noise)                 │
└──────────────────────────────────────────────────────────────────┘
```

**`ForecastMap`** — own MapLibre+deck.gl component (NOT the coupled console `MapView`, which
reads `activeLayer`/`planMode`/`planK`/`selectCell` and would drag console state in). Same
MapLibre + OSM-tile base (tokenless OpenFreeMap/Carto). Plots `memberHotspots(hotspots,
selectedStation)` at their exact `lat`/`lng`, marker size by each hotspot's own `cis_100`
(a hotspot property) — **independent of the count|impact toggle**, which is a station-list
concept (hotspots have no count/impact forecast; that is the Layer-1 station vs. Layer-2
hotspot distinction). Defaults to the top-ranked station so the map is never empty. Selecting a list row refilters/flies;
clicking a member marker is read-only context (no console coupling). If a station somehow has
no member hotspots, renders a valid empty city view rather than crashing.

**`ForecastList` + `IntervalBar`** — ranked rows in the current sort/metric. Each row is an
80% interval bar: a horizontal track over a shared value domain (shared max across visible
rows so bars are comparable), the `[lo, hi]` band as a filled segment, the `expected` point
as a marker (●) inside it, and a faint last-week-actual tick (`▲`). `lo`/`hi`/`expected`
labels. The marker is clamped within the band. Themed to credible-dark tokens (band = muted
accent fill, marker = strong ink). Selecting a row expands it inline to the recent weekly
trajectory (small bars from `stationWeekly`) flowing into the forecast point — the
history→forecast continuity that proves the number is grounded.

**Toggles** — two segmented controls (shadcn-style, themed): `count|impact` (which value
triple drives the list and map sizing) and `movement|volume` (sort order; movement default).

**`HeatingUpPanel`** — the `heatingUp(hotspots)` list under the ranked list: place-named
Layer-2 anomalies with `risk_next_week`. Honestly labeled "hotspots flagged rising," not a
fabricated count.

**Method note (footer)** — one honest sentence: real walk-forward backtest, 80% bands from
held-out residuals, station-level because per-hotspot week-ahead is noise. **No AUC/R²/
model-quality stat on the page.**

**Fallback rows** (`fallback: true`) — muted wide-band "base-rate" treatment + a small tag,
honest about which rows are model vs. base-rate. (None on the current real run; handled.)

**Motion** — bars get a subtle width-in on mount; row-expand is an eased height/opacity
transition. Every animation has a `prefers-reduced-motion: reduce` fallback (crossfade /
instant). Reveals enhance an already-visible default (no content gated on a class-triggered
transition).

## 10. Stub pages & nav

`StubPage` is inert: a titled, tastefully-designed "coming in the next phase" placeholder, no
data dependency, can't error. `NavRail` renders all six slots; the five not-built ones route
to `StubPage` with their title. `activePage` default `"forecast"`.

## 11. Charts (deferred)

No bklit / chart-library dependency this build. Forecast visuals are bespoke SVG/flex themed
to the credible-dark tokens — static-export-safe, full control over the point-in-band shape
no stock chart provides. The bklit React19/Next16/`output:'export'` compat spike moves to the
follow-up Analytics/Overview spec, where stock chart types (bars, donut, line, day-of-week)
actually fit. Recorded here as an explicit deferral.

## 12. Pipeline add

The ONLY pipeline change: emit `station_weekly.json`. `pipeline/station_forecast.py`'s
`build_station_panel(df)` already produces one row per `(police_station, week)` with `count`
and `impact`. `train_forecast` builds that panel; group it into
`[{name, weeks: [{week, count, impact}, ...]}, ...]` and return it alongside the per-station
forecasts; wire through `run.py`/`export.py` to `station_weekly.json`
(~20 weeks × 54 stations, a few KB). **No coordinate/centroid work** — the station→hotspot
link already carries exact coords via `hotspot.police_station`.

## 13. Testing

Matches the project's existing Vitest (web) + pytest (pipeline) setup.

**Pure (`lib/forecast.ts`):** `sortForecasts` movement vs. volume ordering for both metrics;
`movementDelta` sign/magnitude vs. a known weekly series; `lastWeekActual` returns the most
recent observed value; `heatingUp` filters `anomaly_flag`, sorts by score, caps, and is
place-named; `memberHotspots` returns the right cells for a station.

**Store:** `setPage`/`activePage`; `selectedStation`, `forecastSort`, `forecastMetric`
reducers; existing console state untouched.

**Data:** `loadAll` includes `station_forecast` + `station_weekly`; `assembleAppData` maps
both; fixture-injected `fetchJson` asserts the new artifacts flow through.

**Components:** `IntervalBar` renders lo/point/hi in order and clamps the marker within the
band; `ForecastList` renders ranked order and expands the selected row; `NavRail`/
`PageRouter` switch pages; `StubPage` renders its title.

**Pipeline:** assert `station_weekly.json` is written with the right shape (one entry per
station, weekly count+impact), existing artifacts unaffected.

## 14. Success criteria

- Nav-rail shell with six slots; client-side switching; data loaded once; existing console
  preserved as `HotspotsConsole` (extracted, unmounted, ready for the follow-up).
- Forecast page: map of the selected station's real member hotspots (exact coords) linked to
  a ranked 80%-interval list; selected-row history→forecast trajectory; last-week tick;
  movement/volume + count/impact toggles; place-named heating-up panel; honest method note;
  no model-quality hero stats.
- `station_weekly.json` emitted (the only pipeline add); existing artifacts unaffected.
- Honest framing holds: no fake live/accuracy/growth content; real period labeled; no
  fabricated geometry.
- credible-dark tokens preserved; static export builds clean.

## 15. Out of scope (this spec → follow-up)

- The other five pages (Overview / Hotspots / Analytics / Stations / Patrol) — stubbed now,
  ported in a follow-up spec. The follow-up swaps `<StubPage>` for real pages, mounts
  `HotspotsConsole`, and preserves the collaborator features (DailyBriefing → Overview,
  ExportRoster → Patrol).
- The bklit charting compat spike (deferred to the follow-up Analytics/Overview work).
- "My station" as a global header control (a follow-up concern when multiple pages honor it).
- Any change to the forecast MODEL (Phase 2a is merged and frozen here).
