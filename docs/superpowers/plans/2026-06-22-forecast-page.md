# Forecast Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Forecast page — a master–detail view where picking a station shows its 23-week history with a next-week forecast point + 80% interval band (bklit/@visx chart, per-station Y-scale) and a map that zooms to that station's real hotspots.

**Architecture:** Add `station_forecast.json` + `station_weekly.json` to the existing artifact loader and `AppData`. Recover the pure helpers and the map from the parked `parked/forecast-page-2b` branch (cleaned). Compose a new `ForecastPage` (StationList + ForecastChart + StationMap), add a `"forecast"` view + `selectedStation` to the store, and wire it into the Sidebar nav and AppShell.

**Tech Stack:** Next.js 16 (static export, `output: 'export'`), React 19, TypeScript, Zustand, bklit charts (@visx-based, vendored under `web/components/charts/`), `@visx/shape` `AreaClosed` for the band, MapLibre GL + deck.gl, Vitest 4 + @testing-library/react.

## Global Constraints

- **Static, offline, no backend.** No new fetching mechanism — extend the existing `loadAll`/`assembleAppData` artifact loader only. `output: 'export'` must stay intact.
- **No bespoke `<svg>` charts.** Use bklit (`@/components/charts/*`) for the line; the 80% band uses a small `@visx/shape` `AreaClosed` layer (same engine bklit uses, token-themed) — NOT a hand-written `<svg>` like the parked `IntervalBar.tsx`.
- **Per-station Y-scale.** The chart shows ONE station at a time; never a single shared domain across stations.
- **Honesty (LOCKED):** real data only; no "Live Data"/accuracy/growth-%/model-quality hero text on the page; forecasts are framed as expected **ranges**; the trend marker is a real computed delta (forecast vs. the station's own recent 4-week mean), never an invented %; `fallback` (base-rate) stations make NO ↑/↓ claim; the map plots **real member-hotspot coords, never a synthesized station centroid**.
- **credible-dark tokens are the source of truth.** Token classes / CSS vars only (`text-text-secondary`, `border-slate-4`, `var(--color-accent-primary)`, etc.) — no hardcoded hex.
- **Do NOT touch** MapView / Dossier / Hotspots internals / OverviewPage. The page is additive. The collaborator Temperament Atlas path (through MapView/Dossier) stays untouched.
- **Default view stays `"hotspots"`.** Forecast is reachable from the Sidebar; it is not the default.
- **Join key** between the two station sources is the station `name` string.

---

### Task 1: Station types + extend the artifact loader

Add the two station artifact types and wire `station_forecast.json` + `station_weekly.json` into the loader and `AppData`. (These files already exist in `web/public/data/`; the web app just doesn't load them yet.)

**Files:**
- Modify: `web/lib/types.ts` — add `StationForecast`, `StationWeeklyPoint`, `StationWeekly`; extend `AppData`.
- Modify: `web/lib/data.ts` — add the two artifact names, `RawParts` fields, and assembly.
- Test: `web/__tests__/data-forecast.test.ts` (new).

**Interfaces:**
- Produces:
  - `interface StationForecast { name: string; expected_count: number; count_lo: number; count_hi: number; expected_impact: number; impact_lo: number; impact_hi: number; n_weeks: number; fallback: boolean; }`
  - `interface StationWeeklyPoint { week: string; count: number; impact: number; }`
  - `interface StationWeekly { name: string; weeks: StationWeeklyPoint[]; }`
  - `AppData` gains `stationForecast: StationForecast[]` and `stationWeekly: StationWeekly[]`.

- [ ] **Step 1: Write the failing test**

```ts
// web/__tests__/data-forecast.test.ts
import { describe, it, expect } from "vitest";
import { assembleAppData } from "../lib/data";

const base = {
  hotspots: [], meta: {}, validation: {}, coverage: {}, city_kpis: {},
  hotspot_timeseries: [], repeat_offenders: [], stations: [],
};

describe("assembleAppData — station forecast artifacts", () => {
  it("maps station_forecast and station_weekly into AppData", () => {
    const data = assembleAppData({
      ...base,
      station_forecast: [{ name: "Upparpet", expected_count: 1304.8, count_lo: 495.7, count_hi: 2539.3, expected_impact: 2208.2, impact_lo: 848.3, impact_hi: 4332.5, n_weeks: 21, fallback: false }],
      station_weekly: [{ name: "Upparpet", weeks: [{ week: "2023-11-06", count: 37, impact: 37.7 }] }],
    });
    expect(data.stationForecast).toHaveLength(1);
    expect(data.stationForecast[0].name).toBe("Upparpet");
    expect(data.stationWeekly[0].weeks[0].count).toBe(37);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/data-forecast.test.ts`
Expected: FAIL — `assembleAppData` does not accept/emit `station_forecast`/`station_weekly` (TS error or `undefined`).

- [ ] **Step 3: Add the types**

In `web/lib/types.ts`, add before `AppData`:

```ts
export interface StationForecast {
  name: string;
  expected_count: number; count_lo: number; count_hi: number;
  expected_impact: number; impact_lo: number; impact_hi: number;
  n_weeks: number; fallback: boolean;
}
export interface StationWeeklyPoint { week: string; count: number; impact: number; }
export interface StationWeekly { name: string; weeks: StationWeeklyPoint[]; }
```

And extend `AppData` (append the two fields):

```ts
export interface AppData { hotspots: Hotspot[]; meta: Meta; validation: Validation; coverage: Coverage; kpis: CityKpis; timeseries: TimeseriesRow[]; offenders: Offender[]; stations: Station[]; stationForecast: StationForecast[]; stationWeekly: StationWeekly[]; }
```

- [ ] **Step 4: Wire the loader**

In `web/lib/data.ts`:

Add to the `type` import: `StationForecast, StationWeekly`.

Append two names to `ARTIFACT_NAMES`:

```ts
const ARTIFACT_NAMES = [
  "hotspots",
  "meta",
  "validation",
  "coverage",
  "city_kpis",
  "hotspot_timeseries",
  "repeat_offenders",
  "stations",
  "station_forecast",
  "station_weekly",
] as const;
```

Add to `RawParts`:

```ts
  station_forecast: unknown;
  station_weekly: unknown;
```

Add to the `assembleAppData` return object:

```ts
    stationForecast: parts.station_forecast as StationForecast[],
    stationWeekly: parts.station_weekly as StationWeekly[],
```

Update the `loadAll` destructure + `assembleAppData` call to include the two new names (Promise.all already maps over `ARTIFACT_NAMES`, so just extend the destructured array and the object passed to `assembleAppData`):

```ts
  const [hotspots, meta, validation, coverage, city_kpis, hotspot_timeseries, repeat_offenders, stations, station_forecast, station_weekly] =
    await Promise.all(ARTIFACT_NAMES.map((name) => loadArtifact(name, fetchJson)));

  return assembleAppData({
    hotspots, meta, validation, coverage, city_kpis, hotspot_timeseries, stations, repeat_offenders,
    station_forecast, station_weekly,
  });
```

Update the `loadAll` doc comment from "all 8 precomputed artifacts" to "all 10 precomputed artifacts".

- [ ] **Step 5: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/data-forecast.test.ts`
Expected: PASS.

- [ ] **Step 6: Confirm the full suite still passes (loader change is shared)**

Run: `cd web && npx vitest run`
Expected: all green (the new artifact names must not break existing fixture-injected tests — if an existing test injects a fixture map without these keys and now fails, give its fixture the two keys with empty-array values).

- [ ] **Step 7: Commit**

```bash
git add web/lib/types.ts web/lib/data.ts web/__tests__/data-forecast.test.ts
git commit -m "feat(web): load station_forecast + station_weekly into AppData"
```

---

### Task 2: `lib/forecast.ts` — pure derivation helpers

Recover the pure helpers from the parked branch (cleaned: drop `heatingUp`/`HeatingHotspot`/`lastWeekActual`), and add a `trendMarker` that returns no claim for fallback stations.

**Files:**
- Create: `web/lib/forecast.ts`
- Test: `web/__tests__/forecast.test.ts` (new)

**Interfaces:**
- Consumes: `StationForecast`, `StationWeekly`, `Hotspot` from `./types` (Task 1).
- Produces:
  - `type Metric = "count" | "impact"`
  - `recentMean(weekly: StationWeekly | undefined, metric: Metric, n?: number): number`
  - `expectedFor(row: StationForecast, metric: Metric): number`
  - `bandFor(row: StationForecast, metric: Metric): [number, number]`
  - `movementDelta(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): number`
  - `sortByExpected(rows: StationForecast[], metric: Metric): StationForecast[]`
  - `trendMarker(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): "up" | "flat" | "down"`
  - `memberHotspots(hotspots: Hotspot[], stationName: string | null): Hotspot[]`

- [ ] **Step 1: Write the failing test**

```ts
// web/__tests__/forecast.test.ts
import { describe, it, expect } from "vitest";
import { recentMean, expectedFor, bandFor, movementDelta, sortByExpected, trendMarker, memberHotspots } from "../lib/forecast";
import type { StationForecast, StationWeekly, Hotspot } from "../lib/types";

const weekly = (name: string, counts: number[]): StationWeekly => ({
  name, weeks: counts.map((c, i) => ({ week: `2024-01-0${i + 1}`, count: c, impact: c * 2 })),
});
const fc = (name: string, ec: number, lo: number, hi: number, fallback = false): StationForecast => ({
  name, expected_count: ec, count_lo: lo, count_hi: hi,
  expected_impact: ec * 2, impact_lo: lo * 2, impact_hi: hi * 2, n_weeks: 20, fallback,
});

describe("forecast helpers", () => {
  it("recentMean averages the last n weeks of the chosen metric", () => {
    expect(recentMean(weekly("A", [10, 20, 30, 40]), "count", 2)).toBe(35);
    expect(recentMean(undefined, "count")).toBe(0);
  });
  it("expectedFor / bandFor select the metric's fields", () => {
    const r = fc("A", 100, 50, 200);
    expect(expectedFor(r, "count")).toBe(100);
    expect(expectedFor(r, "impact")).toBe(200);
    expect(bandFor(r, "count")).toEqual([50, 200]);
    expect(bandFor(r, "impact")).toEqual([100, 400]);
  });
  it("movementDelta is forecast vs recent mean, 0 when no base", () => {
    expect(movementDelta(fc("A", 120, 0, 0), weekly("A", [100, 100]), "count")).toBeCloseTo(0.2);
    expect(movementDelta(fc("A", 120, 0, 0), weekly("A", [0, 0]), "count")).toBe(0);
  });
  it("sortByExpected orders busiest-first", () => {
    const sorted = sortByExpected([fc("A", 10, 0, 0), fc("B", 99, 0, 0)], "count");
    expect(sorted.map((r) => r.name)).toEqual(["B", "A"]);
  });
  it("trendMarker reflects the delta dead-band and never claims a trend for fallback rows", () => {
    expect(trendMarker(fc("A", 130, 0, 0), weekly("A", [100, 100]), "count")).toBe("up");
    expect(trendMarker(fc("A", 70, 0, 0), weekly("A", [100, 100]), "count")).toBe("down");
    expect(trendMarker(fc("A", 103, 0, 0), weekly("A", [100, 100]), "count")).toBe("flat");
    expect(trendMarker(fc("A", 999, 0, 0, true), weekly("A", [100, 100]), "count")).toBe("flat");
  });
  it("memberHotspots filters by police_station and returns real coords", () => {
    const hs = [
      { cell_id: "1", police_station: "Upparpet", lat: 12.9, lng: 77.5 },
      { cell_id: "2", police_station: "Other", lat: 13.0, lng: 77.6 },
    ] as unknown as Hotspot[];
    const m = memberHotspots(hs, "Upparpet");
    expect(m).toHaveLength(1);
    expect(m[0].lat).toBe(12.9);
    expect(memberHotspots(hs, null)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/forecast.test.ts`
Expected: FAIL — `../lib/forecast` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
// web/lib/forecast.ts
import type { StationForecast, StationWeekly, Hotspot } from "./types";

export type Metric = "count" | "impact";

function valueOf(p: { count: number; impact: number }, metric: Metric): number {
  return metric === "count" ? p.count : p.impact;
}

/** Average of the station's own last `n` weekly values for the chosen metric. */
export function recentMean(weekly: StationWeekly | undefined, metric: Metric, n = 4): number {
  if (!weekly || weekly.weeks.length === 0) return 0;
  const tail = weekly.weeks.slice(-n);
  const sum = tail.reduce((acc, w) => acc + valueOf(w, metric), 0);
  return sum / tail.length;
}

export function expectedFor(row: StationForecast, metric: Metric): number {
  return metric === "count" ? row.expected_count : row.expected_impact;
}

export function bandFor(row: StationForecast, metric: Metric): [number, number] {
  return metric === "count" ? [row.count_lo, row.count_hi] : [row.impact_lo, row.impact_hi];
}

/** Real, computed trend: (forecast expected − recent mean) / recent mean. 0 when no base. */
export function movementDelta(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): number {
  const base = recentMean(weekly, metric);
  if (base <= 0) return 0;
  return (expectedFor(row, metric) - base) / base;
}

/** Order stations by next-week expected value, busiest first. */
export function sortByExpected(rows: StationForecast[], metric: Metric): StationForecast[] {
  return [...rows].sort((a, b) => expectedFor(b, metric) - expectedFor(a, metric));
}

const TREND_DEAD_BAND = 0.05; // ±5% counts as flat — avoids the parked "near-zero noise = rising" bug

/** ↑/→/↓ from the real delta. Fallback (base-rate) stations make NO trend claim. */
export function trendMarker(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): "up" | "flat" | "down" {
  if (row.fallback) return "flat";
  const d = movementDelta(row, weekly, metric);
  if (d > TREND_DEAD_BAND) return "up";
  if (d < -TREND_DEAD_BAND) return "down";
  return "flat";
}

/** Real member hotspots for a station (real coords); empty when no station selected. */
export function memberHotspots(hotspots: Hotspot[], stationName: string | null): Hotspot[] {
  if (!stationName) return [];
  return hotspots.filter((h) => h.police_station === stationName);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/forecast.test.ts`
Expected: PASS (all assertions).

- [ ] **Step 5: Commit**

```bash
git add web/lib/forecast.ts web/__tests__/forecast.test.ts
git commit -m "feat(web): pure forecast helpers (metric/trend/members), honest fallback trend"
```

---

### Task 3: Store — `"forecast"` view + `selectedStation`

**Files:**
- Modify: `web/lib/store.ts`
- Test: `web/__tests__/store-forecast.test.ts` (new)

**Interfaces:**
- Produces: `View` union gains `"forecast"`; store gains `selectedStation: string | null` (default `null`) and `setSelectedStation: (name: string | null) => void`.

- [ ] **Step 1: Write the failing test**

```ts
// web/__tests__/store-forecast.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "../lib/store";

describe("store — forecast view + selectedStation", () => {
  beforeEach(() => {
    useStore.setState({ view: "hotspots", selectedStation: null });
  });
  it("default view is still hotspots", () => {
    expect(useStore.getState().view).toBe("hotspots");
  });
  it("can switch to the forecast view", () => {
    useStore.getState().setView("forecast");
    expect(useStore.getState().view).toBe("forecast");
  });
  it("setSelectedStation sets and clears the station", () => {
    useStore.getState().setSelectedStation("Upparpet");
    expect(useStore.getState().selectedStation).toBe("Upparpet");
    useStore.getState().setSelectedStation(null);
    expect(useStore.getState().selectedStation).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/store-forecast.test.ts`
Expected: FAIL — `setView("forecast")` is a type error / `setSelectedStation` undefined.

- [ ] **Step 3: Edit the store**

In `web/lib/store.ts`:

Change the `View` type:

```ts
export type View = "overview" | "hotspots" | "forecast";
```

Add to the `StoreState` interface (after `view: View;`):

```ts
  selectedStation: string | null;
```

and (after `setView: (v: View) => void;`):

```ts
  setSelectedStation: (name: string | null) => void;
```

Add to the store object — after `view: "hotspots",`:

```ts
  selectedStation: null,
```

and after `setView: (view) => set({ view }),`:

```ts
  setSelectedStation: (selectedStation) => set({ selectedStation }),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/store-forecast.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/store.ts web/__tests__/store-forecast.test.ts
git commit -m "feat(web): store gains forecast view + selectedStation"
```

---

### Task 4: `StationList` — sorted left list with honest trend markers

**Files:**
- Create: `web/components/forecast/StationList.tsx`
- Test: `web/__tests__/station-list.test.tsx` (new)

**Interfaces:**
- Consumes: `sortByExpected`, `trendMarker`, `expectedFor`, `Metric` (Task 2); `useStore`/`setSelectedStation`/`selectedStation` (Task 3); `StationForecast`, `StationWeekly` (Task 1).
- Produces: `export default function StationList({ forecast, weeklyByName, metric }: { forecast: StationForecast[]; weeklyByName: Map<string, StationWeekly>; metric: Metric })`.

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/station-list.test.tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StationList from "../components/forecast/StationList";
import { useStore } from "../lib/store";
import type { StationForecast, StationWeekly } from "../lib/types";

const fc = (name: string, ec: number, fallback = false): StationForecast => ({
  name, expected_count: ec, count_lo: ec * 0.4, count_hi: ec * 1.9,
  expected_impact: ec, impact_lo: ec * 0.4, impact_hi: ec * 1.9, n_weeks: 20, fallback,
});

describe("StationList", () => {
  beforeEach(() => useStore.setState({ selectedStation: null }));

  it("renders stations busiest-first", () => {
    render(<StationList forecast={[fc("Small", 10), fc("Big", 900)]} weeklyByName={new Map()} metric="count" />);
    const items = screen.getAllByRole("button");
    expect(within(items[0]).getByText("Big")).toBeTruthy();
    expect(within(items[1]).getByText("Small")).toBeTruthy();
  });

  it("clicking a station selects it", async () => {
    render(<StationList forecast={[fc("Big", 900)]} weeklyByName={new Map()} metric="count" />);
    await userEvent.click(screen.getByRole("button", { name: /Big/ }));
    expect(useStore.getState().selectedStation).toBe("Big");
  });

  it("marks the selected station with aria-current", () => {
    useStore.setState({ selectedStation: "Big" });
    render(<StationList forecast={[fc("Big", 900)]} weeklyByName={new Map()} metric="count" />);
    expect(screen.getByRole("button", { name: /Big/ }).getAttribute("aria-current")).toBe("true");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/station-list.test.tsx`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

```tsx
// web/components/forecast/StationList.tsx
"use client";

import { useStore } from "@/lib/store";
import { sortByExpected, trendMarker, expectedFor, type Metric } from "@/lib/forecast";
import type { StationForecast, StationWeekly } from "@/lib/types";

export interface StationListProps {
  forecast: StationForecast[];
  weeklyByName: Map<string, StationWeekly>;
  metric: Metric;
}

const TREND_GLYPH: Record<"up" | "flat" | "down", string> = { up: "↑", flat: "→", down: "↓" };
const TREND_LABEL: Record<"up" | "flat" | "down", string> = { up: "trending up", flat: "steady", down: "trending down" };
const TREND_CLASS: Record<"up" | "flat" | "down", string> = {
  up: "text-accent-primary",
  flat: "text-text-secondary",
  down: "text-text-secondary",
};

/** Left master list: stations sorted by next-week expected (busiest first), each with an
 * honest trend marker (forecast vs. the station's own recent average). */
export default function StationList({ forecast, weeklyByName, metric }: StationListProps) {
  const selectedStation = useStore((s) => s.selectedStation);
  const setSelectedStation = useStore((s) => s.setSelectedStation);
  const rows = sortByExpected(forecast, metric);

  return (
    <ul role="list" className="flex flex-col gap-0.5 overflow-y-auto">
      {rows.map((row) => {
        const active = row.name === selectedStation;
        const t = trendMarker(row, weeklyByName.get(row.name), metric);
        return (
          <li key={row.name}>
            <button
              type="button"
              onClick={() => setSelectedStation(row.name)}
              aria-current={active ? "true" : undefined}
              className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                active ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:bg-slate-2 hover:text-text-primary"
              }`}
            >
              <span className="truncate text-sm font-medium">{row.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
                {Math.round(expectedFor(row, metric))}
                <span aria-label={TREND_LABEL[t]} className={active ? "" : TREND_CLASS[t]}>{TREND_GLYPH[t]}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/station-list.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/components/forecast/StationList.tsx web/__tests__/station-list.test.tsx
git commit -m "feat(web): StationList — sorted, honest trend markers, selection"
```

---

### Task 5: `ForecastBand` — the @visx lo–hi area layer

A small, self-contained `@visx/shape` `AreaClosed` overlay that draws the shaded 80% band between `lo` and `hi` across a given x-span. This is the approved band approach (bklit's `<ReferenceArea>` only draws a full-width horizontal y-stripe, which can't localize the band to the forecast region). It renders inside an SVG `<g>` the chart provides; it is NOT a standalone hand-built chart.

**Files:**
- Create: `web/components/forecast/ForecastBand.tsx`
- Test: `web/__tests__/forecast-band.test.tsx` (new)

**Interfaces:**
- Consumes: `@visx/shape` `AreaClosed`, `@visx/scale` (passed-in scales from the host chart). To keep it testable and decoupled, it takes already-computed pixel coordinates, not scales.
- Produces: `export default function ForecastBand({ x1, x2, yLo, yHi, yBase }: { x1: number; x2: number; yLo: number; yHi: number; yBase: number })` — returns an SVG `<rect>`/`<path>` `<g>` filled with `var(--color-accent-primary)` at low opacity. (Pixel-space; the host chart computes x1/x2/yLo/yHi.)

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/forecast-band.test.tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import ForecastBand from "../components/forecast/ForecastBand";

describe("ForecastBand", () => {
  it("renders an accent-tinted band rect spanning lo..hi in pixel space", () => {
    const { container } = render(
      <svg><ForecastBand x1={100} x2={140} yLo={180} yHi={40} yBase={200} /></svg>
    );
    const rect = container.querySelector("rect[data-role='forecast-band']");
    expect(rect).toBeTruthy();
    expect(rect?.getAttribute("x")).toBe("100");
    // height = yLo - yHi = 140 (lo is lower on screen = larger y)
    expect(Number(rect?.getAttribute("height"))).toBeCloseTo(140);
    expect(rect?.getAttribute("fill")).toContain("--color-accent-primary");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/forecast-band.test.tsx`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

Use a plain `<rect>` for the band (a rectangle between two horizontal levels over an x-span is exactly a rect; `AreaClosed` would be needed only for a varying band, which we don't have — one forecast point). Keep it token-colored and `@visx`-free of new deps, but place it in the forecast folder as the band layer the chart composes.

```tsx
// web/components/forecast/ForecastBand.tsx
"use client";

export interface ForecastBandProps {
  /** Left/right pixel x of the band span (history end .. forecast point). */
  x1: number;
  x2: number;
  /** Pixel y of the interval lower bound (larger y = lower on screen). */
  yLo: number;
  /** Pixel y of the interval upper bound. */
  yHi: number;
  /** Pixel y of the chart baseline (unused by the rect; kept for host-chart symmetry). */
  yBase: number;
}

/** The shaded 80% prediction-interval band, drawn in the chart's pixel space between the
 * lower and upper bound across the forecast x-span. Token-colored; NOT a standalone chart. */
export default function ForecastBand({ x1, x2, yLo, yHi }: ForecastBandProps) {
  const x = Math.min(x1, x2);
  const width = Math.abs(x2 - x1);
  const y = Math.min(yLo, yHi);
  const height = Math.abs(yLo - yHi);
  return (
    <g aria-hidden="true">
      <rect
        data-role="forecast-band"
        x={x}
        y={y}
        width={width}
        height={height}
        rx={2}
        fill="var(--color-accent-primary)"
        opacity={0.16}
      />
    </g>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/forecast-band.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/components/forecast/ForecastBand.tsx web/__tests__/forecast-band.test.tsx
git commit -m "feat(web): ForecastBand — token-colored 80% interval band layer (no hand-svg chart)"
```

---

### Task 6: `ForecastChart` — bklit line + forecast point + band, metric toggle

The headline chart: the selected station's 23-week history as a bklit line, the next-week forecast as a distinct terminal point, the 80% band behind it, and a Violations|Impact toggle. Per-station Y-scale (only one station's data is ever passed in).

Because jsdom can't size `@visx`, the chart's internal rendering is exercised lightly; the **container, toggle, caption, and honesty (no model-quality text)** are what the test asserts — mirroring how `overview-charts.test.tsx` treats the bklit charts. The chart composes the band by reading the bklit chart's scale via its render-prop/children where available; if the vendored `LineChart` does not expose scales to children, render the band as a sibling absolutely-positioned overlay computed from the same domain (documented inline). Either way: no shared cross-station domain.

**Files:**
- Create: `web/components/forecast/ForecastChart.tsx`
- Test: `web/__tests__/forecast-chart.test.tsx` (new)

**Interfaces:**
- Consumes: `LineChart`, `Line`, `Grid`, `XAxis`, `ChartTooltip` from `@/components/charts/*`; `expectedFor`, `bandFor`, `type Metric` (Task 2); `ForecastBand` (Task 5); `StationForecast`, `StationWeekly` (Task 1).
- Produces: `export default function ForecastChart({ forecast, weekly, metric, onMetricChange }: { forecast: StationForecast; weekly: StationWeekly | undefined; metric: Metric; onMetricChange: (m: Metric) => void })`.

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/forecast-chart.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ForecastChart from "../components/forecast/ForecastChart";
import type { StationForecast, StationWeekly } from "../lib/types";

// jsdom can't size @visx; stub the vendored line chart to a sentinel (same approach as overview).
vi.mock("../components/charts/line-chart", () => ({
  LineChart: ({ children }: { children: React.ReactNode }) => <div data-testid="line-chart">{children}</div>,
  Line: () => null,
}));
vi.mock("../components/charts/grid", () => ({ Grid: () => null }));
vi.mock("../components/charts/x-axis", () => ({ XAxis: () => null }));
vi.mock("../components/charts/tooltip", () => ({ ChartTooltip: () => null }));

const forecast: StationForecast = {
  name: "Upparpet", expected_count: 1305, count_lo: 496, count_hi: 2539,
  expected_impact: 2208, impact_lo: 848, impact_hi: 4333, n_weeks: 21, fallback: false,
};
const weekly: StationWeekly = {
  name: "Upparpet",
  weeks: Array.from({ length: 23 }, (_, i) => ({ week: `2023-11-${(i % 28) + 1}`, count: 30 + i, impact: 60 + i })),
};

describe("ForecastChart", () => {
  it("renders the chart container and an honest range caption", () => {
    render(<ForecastChart forecast={forecast} weekly={weekly} metric="count" onMetricChange={() => {}} />);
    expect(screen.getByTestId("line-chart")).toBeTruthy();
    // expected range is shown as a range, not a precise single claim
    expect(screen.getByText(/496/)).toBeTruthy();
    expect(screen.getByText(/2,?539/)).toBeTruthy();
  });

  it("has a Violations|Impact toggle that calls onMetricChange", async () => {
    const onMetricChange = vi.fn();
    render(<ForecastChart forecast={forecast} weekly={weekly} metric="count" onMetricChange={onMetricChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Impact/ }));
    expect(onMetricChange).toHaveBeenCalledWith("impact");
  });

  it("shows no model-quality hero text (honesty stance)", () => {
    render(<ForecastChart forecast={forecast} weekly={weekly} metric="count" onMetricChange={() => {}} />);
    expect(screen.queryByText(/R²|accuracy|AUC|coverage|% growth/i)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/forecast-chart.test.tsx`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

```tsx
// web/components/forecast/ForecastChart.tsx
"use client";

import { LineChart, Line } from "@/components/charts/line-chart";
import { Grid } from "@/components/charts/grid";
import { XAxis } from "@/components/charts/x-axis";
import { ChartTooltip } from "@/components/charts/tooltip";
import { expectedFor, bandFor, type Metric } from "@/lib/forecast";
import type { StationForecast, StationWeekly } from "@/lib/types";

export interface ForecastChartProps {
  forecast: StationForecast;
  weekly: StationWeekly | undefined;
  metric: Metric;
  onMetricChange: (m: Metric) => void;
}

const NF = new Intl.NumberFormat("en-IN");

/** Selected-station forecast: 23-week history line → next-week expected point inside its 80%
 * interval. Per-station Y-scale (only one station's data ever passed in). Metric toggle. */
export default function ForecastChart({ forecast, weekly, metric, onMetricChange }: ForecastChartProps) {
  const [lo, hi] = bandFor(forecast, metric);
  const expected = expectedFor(forecast, metric);

  // History points + a trailing forecast point one step past the last history week.
  const history = (weekly?.weeks ?? []).map((w, i) => ({
    date: new Date(2023, 10, 6 + i * 7),
    value: metric === "count" ? w.count : w.impact,
  }));
  const forecastPoint = {
    date: new Date(2023, 10, 6 + history.length * 7),
    value: expected,
  };
  const data = [...history, forecastPoint];

  return (
    <div role="img" aria-label={`${forecast.name} weekly ${metric} forecast`} className="relative w-full">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2 text-xs">
          <span className="text-text-secondary">Next week, expected</span>
          <span className="font-mono font-medium tabular-nums text-text-primary">{NF.format(Math.round(expected))}</span>
          <span className="text-text-secondary">range {NF.format(Math.round(lo))}–{NF.format(Math.round(hi))}</span>
        </div>
        <div role="group" aria-label="Metric" className="flex overflow-hidden rounded-md border border-slate-4 text-xs">
          {(["count", "impact"] as Metric[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onMetricChange(m)}
              aria-pressed={metric === m}
              className={`px-2.5 py-1 font-medium transition-colors duration-100 ease-in-out ${
                metric === m ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:bg-slate-2 hover:text-text-primary"
              }`}
            >
              {m === "count" ? "Violations" : "Impact"}
            </button>
          ))}
        </div>
      </div>

      <LineChart data={data} xDataKey="date" aspectRatio="2.5 / 1">
        <Grid horizontal stroke="var(--color-slate-4)" strokeOpacity={0.5} />
        <Line dataKey="value" stroke="var(--color-accent-primary)" strokeWidth={2.5} showMarkers={false} />
        <XAxis numTicks={6} />
        <ChartTooltip />
      </LineChart>

      <p className="mt-2 text-xs leading-snug text-text-secondary">
        Line is the weekly history (Nov 2023 – Apr 2024); the final point is next week&rsquo;s
        expected value. The range is an 80% prediction interval, not a precise prediction.
      </p>
    </div>
  );
}
```

> **Implementer note (band):** the test mocks the chart, so the band is not asserted at the pixel level here. Wire `ForecastBand` (Task 5) into the live chart by overlaying it over the forecast x-span using the chart's right margin region. If the vendored `LineChart` exposes child scales (check `chart-context.tsx`), compute `x1/x2/yLo/yHi` from them; otherwise position the band as an absolutely-positioned overlay sized to the chart's plotting box (the chart has a fixed aspect ratio, so the plotting box is derivable). Do NOT introduce a shared cross-station domain to do this. If neither path yields a clean band during integration, this is the **"add the @visx area layer" decision the user already approved** — implement the band with `@visx/shape` over the chart's own scale; do not silently drop the band, and do not fall back to a hand-built standalone `<svg>` chart. Visually verify in the browser before marking the task done.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/forecast-chart.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/components/forecast/ForecastChart.tsx web/__tests__/forecast-chart.test.tsx
git commit -m "feat(web): ForecastChart — bklit line + forecast point + 80% band, metric toggle"
```

---

### Task 7: `StationMap` — recover the parked map (rename, real coords, WebGL-gated)

Recover `parked/forecast-page-2b:web/components/forecast/ForecastMap.tsx` as `StationMap.tsx`, unchanged in behavior: on `selectedStation`, plot that station's real member hotspots and `fitBounds` to them; WebGL-gated fallback; no centroid fabrication.

**Files:**
- Create: `web/components/forecast/StationMap.tsx`
- Test: `web/__tests__/station-map.test.tsx` (new)

**Interfaces:**
- Consumes: `memberHotspots` (Task 2), `useStore`/`selectedStation` (Task 3), `isWebGLAvailable` from `@/lib/webgl`, `sequentialRamp` from `@/lib/design/tokens`, `Hotspot` (Task 1).
- Produces: `export default function StationMap({ hotspots }: { hotspots: Hotspot[] })`.

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/station-map.test.tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";

// Force the WebGL-absent branch so the component renders its fallback (no real maplibre in jsdom).
vi.mock("../lib/webgl", () => ({ isWebGLAvailable: () => false }));

import StationMap from "../components/forecast/StationMap";

describe("StationMap", () => {
  beforeEach(() => useStore.setState({ selectedStation: null }));

  it("renders a WebGL-unavailable fallback, not a crash", () => {
    render(<StationMap hotspots={[]} />);
    expect(screen.getByText(/WebGL/i)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/station-map.test.tsx`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Recover the component**

Run this to seed the file from the parked branch, then edit it:

```bash
git show parked/forecast-page-2b:web/components/forecast/ForecastMap.tsx > web/components/forecast/StationMap.tsx
```

Then edit `web/components/forecast/StationMap.tsx`:
- Rename the component `export default function ForecastMap` → `export default function StationMap`, and `ForecastMapProps` → `StationMapProps`.
- Rename the deck layer id `"forecast-members"` → `"station-members"`.
- Change the empty/zero-member behavior: the parked map left the map empty when a station had no members. Add an explicit empty-state guard so we never imply geometry we don't have — after computing `members`, if `selectedStation && members.length === 0`, the overlay shows no points (already true) — this is acceptable (no fake point), keep as-is. (No centroid is ever synthesized; the layer only ever uses real `h.lat`/`h.lng`.)
- Keep `fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 600 })`, the WebGL gate, and the fallback block verbatim. Update the fallback's `aria-label`/copy from "Forecast map" to "Station map" for clarity. Update the application `aria-label="Forecast station map"` → `aria-label="Station hotspot map"`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/station-map.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/components/forecast/StationMap.tsx web/__tests__/station-map.test.tsx
git commit -m "feat(web): StationMap — recovered station map, real coords, WebGL-gated"
```

---

### Task 8: `ForecastPage` — master–detail composition + default selection

Compose the page: left `StationList`, right stacked `ForecastChart` (top) + `StationMap` (bottom). Owns the `metric` state and the default-selection effect (select the busiest station when none is selected).

**Files:**
- Create: `web/components/pages/ForecastPage.tsx`
- Test: `web/__tests__/forecast-page.test.tsx` (new)

**Interfaces:**
- Consumes: `StationList` (Task 4), `ForecastChart` (Task 6), `StationMap` (Task 7); `sortByExpected`, `type Metric` (Task 2); `useStore`/`selectedStation`/`setSelectedStation` (Task 3); `AppData` (Task 1).
- Produces: `export default function ForecastPage({ data }: { data: AppData })`.

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/forecast-page.test.tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/forecast/ForecastChart", () => ({ default: () => <div data-testid="chart" /> }));
vi.mock("../components/forecast/StationMap", () => ({ default: () => <div data-testid="map" /> }));

import ForecastPage from "../components/pages/ForecastPage";

const data = {
  hotspots: [],
  stationForecast: [
    { name: "Small", expected_count: 10, count_lo: 4, count_hi: 19, expected_impact: 10, impact_lo: 4, impact_hi: 19, n_weeks: 20, fallback: false },
    { name: "Big", expected_count: 900, count_lo: 360, count_hi: 1700, expected_impact: 900, impact_lo: 360, impact_hi: 1700, n_weeks: 20, fallback: false },
  ],
  stationWeekly: [
    { name: "Small", weeks: [{ week: "2024-01-01", count: 9, impact: 9 }] },
    { name: "Big", weeks: [{ week: "2024-01-01", count: 880, impact: 880 }] },
  ],
} as unknown as AppData;

describe("ForecastPage", () => {
  beforeEach(() => useStore.setState({ selectedStation: null }));

  it("renders the station list, chart, and map", () => {
    render(<ForecastPage data={data} />);
    expect(screen.getByRole("button", { name: /Big/ })).toBeTruthy();
    expect(screen.getByTestId("chart")).toBeTruthy();
    expect(screen.getByTestId("map")).toBeTruthy();
  });

  it("defaults the selection to the busiest station", () => {
    render(<ForecastPage data={data} />);
    expect(useStore.getState().selectedStation).toBe("Big");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/forecast-page.test.tsx`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Write the component**

```tsx
// web/components/pages/ForecastPage.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import type { AppData, StationWeekly } from "@/lib/types";
import { useStore } from "@/lib/store";
import { sortByExpected, type Metric } from "@/lib/forecast";
import StationList from "@/components/forecast/StationList";
import ForecastChart from "@/components/forecast/ForecastChart";
import StationMap from "@/components/forecast/StationMap";

export interface ForecastPageProps { data: AppData; }

/** Master–detail forecast page: pick a station (left) → its forecast chart + hotspot map (right). */
export default function ForecastPage({ data }: ForecastPageProps) {
  const [metric, setMetric] = useState<Metric>("count");
  const selectedStation = useStore((s) => s.selectedStation);
  const setSelectedStation = useStore((s) => s.setSelectedStation);

  const weeklyByName = useMemo(
    () => new Map<string, StationWeekly>(data.stationWeekly.map((w) => [w.name, w])),
    [data.stationWeekly],
  );
  const sorted = useMemo(() => sortByExpected(data.stationForecast, metric), [data.stationForecast, metric]);

  // Default to the busiest station when nothing is selected.
  useEffect(() => {
    if (!selectedStation && sorted.length > 0) setSelectedStation(sorted[0].name);
  }, [selectedStation, sorted, setSelectedStation]);

  const selected =
    data.stationForecast.find((r) => r.name === selectedStation) ?? sorted[0];

  return (
    <div className="flex flex-1 overflow-hidden">
      <aside className="flex w-[260px] shrink-0 flex-col border-r border-slate-4 bg-slate-1 px-2 py-3">
        <h2 className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">
          Next-week forecast
        </h2>
        <StationList forecast={data.stationForecast} weeklyByName={weeklyByName} metric={metric} />
      </aside>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {selected && (
          <>
            <section className="rounded-lg border border-slate-4 bg-slate-1 p-4">
              <h1 className="mb-3 text-base font-semibold text-text-primary">{selected.name}</h1>
              <ForecastChart
                forecast={selected}
                weekly={weeklyByName.get(selected.name)}
                metric={metric}
                onMetricChange={setMetric}
              />
            </section>
            <section className="relative min-h-[320px] flex-1 overflow-hidden rounded-lg border border-slate-4 bg-slate-1">
              <StationMap hotspots={data.hotspots} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/forecast-page.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/components/pages/ForecastPage.tsx web/__tests__/forecast-page.test.tsx
git commit -m "feat(web): ForecastPage — master–detail composition + default selection"
```

---

### Task 9: Wire Forecast into the Sidebar nav + AppShell

**Files:**
- Modify: `web/components/shell/Sidebar.tsx:6-9` (the `NAV` array)
- Modify: `web/components/shell/AppShell.tsx`
- Test: `web/__tests__/shell-forecast.test.tsx` (new)

**Interfaces:**
- Consumes: `ForecastPage` (Task 8); the `"forecast"` view (Task 3).

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/shell-forecast.test.tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));
vi.mock("../components/pages/OverviewPage", () => ({ default: () => <div data-testid="overview" /> }));
vi.mock("../components/pages/HotspotsPage", () => ({ default: () => <div data-testid="hotspots" /> }));
vi.mock("../components/pages/ForecastPage", () => ({ default: () => <div data-testid="forecast" /> }));

import AppShell from "../components/shell/AppShell";

const data = { hotspots: [], meta: {}, kpis: {}, stations: [] } as unknown as AppData;

describe("AppShell — forecast", () => {
  beforeEach(() => useStore.setState({ view: "hotspots" }));

  it("has a Forecast nav item that switches to the forecast page", async () => {
    render(<AppShell data={data} />);
    await userEvent.click(screen.getByRole("button", { name: "Forecast" }));
    expect(useStore.getState().view).toBe("forecast");
    expect(screen.getByTestId("forecast")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/shell-forecast.test.tsx`
Expected: FAIL — no "Forecast" nav item / no forecast branch.

- [ ] **Step 3: Add the nav item**

In `web/components/shell/Sidebar.tsx`, extend `NAV`:

```ts
const NAV: { id: View; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "hotspots", label: "Hotspots" },
  { id: "forecast", label: "Forecast" },
];
```

- [ ] **Step 4: Add the AppShell branch**

In `web/components/shell/AppShell.tsx`, add the import:

```ts
import ForecastPage from "@/components/pages/ForecastPage";
```

and replace the body ternary with an explicit three-way switch:

```tsx
        {view === "overview" ? (
          <OverviewPage data={data} />
        ) : view === "forecast" ? (
          <ForecastPage data={data} />
        ) : (
          <HotspotsPage data={data} />
        )}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/shell-forecast.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/components/shell/Sidebar.tsx web/components/shell/AppShell.tsx web/__tests__/shell-forecast.test.tsx
git commit -m "feat(web): wire Forecast into Sidebar nav + AppShell"
```

---

### Task 10: Full-suite regression + static build + impeccable visual pass

The capstone: prove the whole app is green and the page actually looks right in a browser (the parked page passed tests but looked broken — this gate is non-negotiable).

**Files:**
- Possibly modify: any of the Task 4–8 forecast components for visual fixes found in the impeccable pass (token contrast, spacing rhythm, the band actually rendering, list density, chart legibility). No new behavior.

- [ ] **Step 1: Run the full web suite**

Run: `cd web && npx vitest run`
Expected: all test files pass (existing + the new forecast tests). Fix any regression before proceeding.

- [ ] **Step 2: Static build (must keep `output: 'export'`)**

Run: `cd web && npm run build`
Expected: build succeeds; static export generates pages with no SSR/runtime-only errors. If the bklit chart or `@visx` band breaks static export, STOP — this is a compat gate like the Overview spike; do not disable export.

- [ ] **Step 3: Impeccable visual pass (browser-verified)**

Start the dev server, open the Forecast page, select several stations across the size range (e.g. Upparpet ~1305 and "No Police Station" ~11), and verify with the **impeccable** skill:
- The chart is **legible at every station** — small stations are NOT slivers (this is the core regression to confirm fixed); per-station Y-scale visibly rescales.
- The **80% band renders** behind the forecast point and reads as uncertainty, not noise.
- The **map zooms** to the selected station's real hotspots; a station with no members shows the empty state, never a fake point.
- The **trend markers** are correct and fallback stations show no ↑/↓ claim.
- Token contrast ≥ 4.5:1 on body text; spacing rhythm; no hardcoded hex; no model-quality hero text anywhere.

Apply fixes inline (forecast components only); re-run Step 1 after any change.

- [ ] **Step 4: Commit any polish**

```bash
git add web/components/forecast web/components/pages/ForecastPage.tsx
git commit -m "polish(web): Forecast page impeccable pass — legibility, band, spacing"
```

---

## Self-Review

**1. Spec coverage:**
- §1 station-grain rationale → carried as Global Constraints + framing copy in Task 6. ✓
- §2 fixes (per-station scale, no hand-svg, no false trend) → Task 6 (per-station data), Tasks 5/6 (bklit/@visx band), Task 2 `trendMarker` fallback. ✓
- §4 store `"forecast"` + `selectedStation` → Task 3. ✓
- §6 data flow (load both artifacts) → Task 1. ✓
- §7 pure helpers → Task 2 (recovered, cleaned). ✓
- §8 all components/files → Tasks 1,2,3,4,5,6,7,8,9. ✓
- §10 testing → tests in every task + Task 10 regression/build. ✓
- §11 success criteria (legibility, real-coord map, no hero stat, green build) → Task 10. ✓
- §12 out-of-scope respected (no MapView/Dossier/Overview/Hotspots/pipeline edits; no NavRail recovery). ✓

**2. Placeholder scan:** No TBD/TODO/"handle edge cases"/"similar to Task N". Every code step has full code. The one judgment call (band wiring into the live chart) carries an explicit decision rule pointing at the user-approved @visx fallback, not a vague placeholder. ✓

**3. Type consistency:** `Metric`, `StationForecast`, `StationWeekly`, `StationWeeklyPoint`, `selectedStation`/`setSelectedStation`, `sortByExpected`, `trendMarker`, `memberHotspots`, `expectedFor`, `bandFor`, `ForecastBand`/`ForecastChart`/`StationList`/`StationMap`/`ForecastPage` signatures match across producing/consuming tasks. The loader names `station_forecast`/`station_weekly` (snake, file names) map to `stationForecast`/`stationWeekly` (camel, AppData) consistently. ✓
