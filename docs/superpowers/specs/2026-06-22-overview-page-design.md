# Strait AI — Overview Page Design

**Date:** 2026-06-22
**Status:** Approved design, ready for implementation plan
**Scope:** The Overview page — the first page built in the dashboard redesign, built to
excellence first (before any nav-rail shell is committed). It sets the visual language the
other pages will inherit.

**Context:** The Phase 2b nav-shell + Forecast page was built then parked on branch
`parked/forecast-page-2b` because the Forecast page rendered badly. We are restarting the
frontend redesign one page at a time, beginning with Overview. The nav shell is NOT used;
instead Overview is reached by a toggle in the existing Sidebar.

---

## 1. Problem

The app today is a single three-pane operational console (Header + Sidebar control-rail +
MiddlePane worklist/tabs + Map/Dossier). There is no high-level "front door" — a judge or
operator opening the app lands straight in the operational weeds. We need an **Overview page**:
the 10-second orientation surface (city pulse, what/when/where of congestion) that also makes
the strongest honest first impression, distinct from the over-claiming ParkVision reference.

## 2. Goal

A polished, honest Overview page — city KPIs, the pinned daily briefing, three headline charts,
and the top hotspots — reachable from the existing console without disturbing it. Visual quality
is the top priority (this page templates the rest of the redesign).

## 3. Scope & Constraints (locked)

- **Static, offline, no backend.** Next.js `output: 'export'`; all data from precomputed JSON
  artifacts already loaded once in `page.tsx`.
- **Permitted dataset only.** Nov 2023 – Apr 2024 BTP data; label the real period in the UI.
- **Honesty stance (LOCKED).** Real data only; NO "Live Data" badge, NO "AI Accuracy %", NO
  invented growth/delta %, NO model-quality hero numbers anywhere on the page. Restrained stat
  tiles (no gradient hero-metric template). This is the differentiator vs. ParkVision.
- **Do not disturb the console.** The three-pane console (AppShell → Header / Sidebar /
  MiddlePane / Map+Dossier) stays exactly as-is and remains the default view. Overview is an
  additional view, reached from the Sidebar.
- **Charts: bklit** (bklit.com/docs/components), installed via the shadcn registry
  (`npx shadcn@latest add @bklit/<chart>` — this project uses **npm**, shadcn is already set up:
  `components.json` + `components/ui/`). Themed to credible-dark tokens. recharts is pulled in
  transitively (bklit is recharts-based; recharts is not yet a dependency). **A compat spike is
  the FIRST build task** (see §8): one bklit chart must render, theme to tokens, AND survive
  `npm run build` (Next 16 / React 19 / `output: 'export'`). **If the spike fails static export,
  STOP and bring options to the user — do NOT auto-fall-back.**
- **credible-dark tokens are the source of truth** (`web/app/globals.css` `@theme` +
  `web/lib/design/tokens.ts`). No re-skin.
- **No fabricated geometry/metrics.** All numbers are real artifact values.

## 4. Architecture

A new `view` axis in the store toggles the main area between the existing console and the new
Overview page. `AppShell` renders Header (unchanged) + Sidebar (gains an Overview/Console
toggle) + a body that is EITHER the existing three-pane console OR `<OverviewPage data={data}>`,
chosen by `store.view`. Data already loads once in `page.tsx` and flows in via the existing
`data` prop — no new fetching.

```
AppShell
├── Header                      (unchanged)
└── body row
    ├── Sidebar                 (gains a "view" toggle at the top: Console | Overview)
    └── view === "overview"
        ?  OverviewPage         (NEW)
        :  [MiddlePane + Map/Dossier]   (existing console, unchanged)
```

This keeps the console 100% intact (the Sidebar's existing controls still apply to it) and adds
Overview as a sibling view. No nav-rail shell, no client-routing rewrite.

## 5. Store

One additive field; nothing existing changes:

```ts
export type View = "console" | "overview";
// StoreState gains:
view: View;              // default "console" (app opens on the existing console)
setView: (v: View) => void;
```

## 6. Sidebar change

At the TOP of the existing Sidebar (`components/shell/Sidebar.tsx`), above "My station", add a
small 2-option view switch (Console | Overview) styled like the existing layer radios
(active = `bg-accent-primary/15 text-accent-primary`). It calls `setView`. The rest of the
Sidebar's controls (My station / Sort / Filters / Map layers / Patrol) remain — they govern the
console; on the Overview view they are simply inert context (acceptable for this step; a later
step may hide console-only controls when `view === "overview"`).

## 7. OverviewPage layout

A single scrollable column on `bg-slate-0`, five bands top-to-bottom:

```
┌──────────────────────────────────────────────────────────────┐
│  Bengaluru parking congestion · Nov 2023 – Apr 2024           │  title + real period
├──────────────────────────────────────────────────────────────┤
│  [ 248,371 ] [ 1,480 ] [ 10:00 ] [ 54 ]                        │  KPI ROW — 4 stat tiles
│   tickets    critical   peak     stations                     │  (accent only on critical)
├──────────────────────────────────────────────────────────────┤
│  ┌ TODAY'S BRIEFING ─────┐  ┌ WHEN congestion peaks ───────┐  │  DailyBriefing (left)
│  │ (DailyBriefing, ported)│  │  24h hourly curve, peak 10:00 │  │  + hourly-trend chart (right)
│  └───────────────────────┘  └───────────────────────────────┘  │
├──────────────────────────────────────────────────────────────┤
│  ┌ BUSIEST STATIONS ─────┐  ┌ WHAT'S being ticketed ───────┐  │  top-stations bars (left)
│  │  horizontal bars,      │  │  vehicle-mix DONUT            │  │  + vehicle-mix donut (right)
│  │  top 8 by impact       │  │  SCOOTER/CAR/MOTOR CYCLE/...  │  │
│  └───────────────────────┘  └───────────────────────────────┘  │
├──────────────────────────────────────────────────────────────┤
│  TOP HOTSPOTS                                                  │  top-5 hotspot place-cards
│  [Koramangala] [HSR] [Indiranagar] [Whitefield] [BTM]         │  place+area+CIS; click →
│   CIS 98        CIS 95  CIS 93       CIS 91       CIS 90       │  console with cell selected
└──────────────────────────────────────────────────────────────┘
```

Responsive: the two 2-column bands (briefing+hourly, stations+vehicle) stack on narrow widths;
the KPI row and hotspot cards wrap. Bands are sized to their content (no forced equal heights);
spacing rhythm and hierarchy are driven by the **impeccable** skill at build time.

## 8. Components & data

All from already-loaded `AppData`:

- **`OverviewPage`** (`components/pages/OverviewPage.tsx`) — composes the bands; receives `data`.
- **KPI tiles** — `city_kpis`: `total_violations`, `n_critical_hotspots`, `peak_hour`
  (format `HH:00`), and station count (`stations.length`). Restrained tile: big mono number +
  label; the single cool accent reserved for the critical tile only. No deltas, no gradient.
- **DailyBriefing** — the EXISTING `components/panes/DailyBriefing.tsx` + `lib/briefing.ts`
  (`buildBriefing`), ported onto the page as-is (pure builder + render). Already on main.
- **Hourly-trend chart** — bklit chart over `validation.temporal.hour_curve` (24 values),
  x = hour 0–23, peak hour (`validation.temporal.peak_hour` = 10) marked/annotated.
- **Busiest-stations chart** — bklit horizontal bar chart over the top 8 `stations` by
  `total_impact` (name + value).
- **Vehicle-mix chart** — bklit **donut** over `city_kpis.vehicle_mix` (real types: SCOOTER,
  CAR, MOTOR CYCLE, PASSENGER AUTO, …), shown as shares.
- **Top-hotspot cards** — top 5 `hotspots` by `cis_100`: place name (`area`/`address`/
  `nearest_junction`, never a raw cell id), and CIS. Clicking a card sets `view: "console"` +
  `selectCell(cell_id)` so Overview is a front door into the operational view, not a dead end.

**bklit compat spike (FIRST build task, blocking):** add ONE bklit chart (the hourly trend),
verify it (a) renders in dev, (b) themes to credible-dark token CSS vars, and (c) survives
`npm run build` (static export). Only if all three pass do the other two charts get built on
bklit. **If static export fails, STOP and present options to the user** (try to fix, switch
approach, or hand-built SVG) — do not silently fall back.

## 9. Charts — theming & honesty

- All charts themed to credible-dark tokens (the sequential ramp / accent / slate vars), not
  bklit defaults. No rainbow palettes; the restrained one-accent discipline holds.
- Every chart labels its real basis (the page's Nov 2023–Apr 2024 period applies). No "Live"
  framing, no projected/grown values — these are observed historical aggregates.
- Charts degrade gracefully if a series is empty (render an empty-but-valid chart, no crash).

## 10. Error handling

- Data already loads once in `page.tsx`; the existing load/error states cover failure. Overview
  adds no new fetching, so no new error UI.
- A chart with a missing/empty series renders an empty state, never throws.
- The view toggle is pure store state; it cannot error.

## 11. Testing

Vitest + @testing-library/react (web), matching the existing suite:
- **Store:** `view` defaults to `"console"`; `setView` switches it; existing fields untouched.
- **Sidebar:** the view toggle renders and calls `setView`; existing controls still render.
- **AppShell:** renders the console when `view === "console"`, the OverviewPage when
  `view === "overview"` (mock the chart-bearing pieces / OverviewPage internals as needed).
- **OverviewPage:** renders the real period label and the real KPI numbers from `data`; asserts
  the ABSENCE of model-quality / "Live Data" / accuracy / growth-% text (honesty gate); a
  hotspot card click sets `view: "console"` + selects the cell.
- **Charts:** the bklit compat spike's chart renders without throwing under jsdom (or is
  mocked); the static-export survival is verified by `npm run build` in the final task.
- **bklit spike task:** explicitly runs `npm run build` and asserts it succeeds.

## 12. Success criteria

- Overview reachable via the Sidebar toggle; the console is untouched and still default.
- City KPIs, ported DailyBriefing, three bklit charts (hourly trend, busiest-stations bars,
  vehicle-mix donut), and top-5 hotspot cards — all from real artifacts, honestly labelled.
- bklit renders + themes + survives static export (or the build paused for a user decision).
- Honesty stance holds: no Live/accuracy/growth/model-quality content; real period labelled.
- credible-dark tokens preserved; the page is visually excellent (impeccable-driven craft).

## 13. Out of scope (this spec)

- The nav-rail shell and the other pages (Analytics, Stations, Patrol, Hotspots-as-page,
  Forecast) — separate specs; this page is built standalone first.
- Recovering the parked Forecast page (`parked/forecast-page-2b`) — deferred; redo with a design
  pass later.
- Hiding console-only Sidebar controls on the Overview view — a later refinement; acceptable to
  leave them inert this step.
- Any change to the pipeline or artifacts (Overview consumes existing ones unchanged).
