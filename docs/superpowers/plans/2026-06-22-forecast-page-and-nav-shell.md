# Nav Shell + Forecast Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a nav-rail multi-page shell with client-side view switching, and a fully-built Forecast page that puts the Phase-2a station forecast model on screen (map of the selected station's real member hotspots linked to a ranked 80%-interval list with a history→forecast trajectory).

**Architecture:** Approach A — `AppShell` becomes a frame (Header + NavRail + PageRouter); pages are self-contained components selected by `store.activePage`. The existing three-pane console is extracted verbatim into `HotspotsConsole` (unmounted this build). The pipeline gains one artifact (`station_weekly.json`) from the existing station panel; no coordinate work (the station→hotspot link already carries exact coords).

**Tech Stack:** Next.js 16 (`output: 'export'`), React 19, Zustand 5, Tailwind v4, MapLibre GL + deck.gl (`@deck.gl/mapbox` `MapboxOverlay`), bespoke SVG (no chart lib), Vitest 4 + @testing-library/react (web), pytest + pandas (pipeline).

## Global Constraints

- **Static, offline, no backend.** `output: 'export'`; browser does no ML; all data from precomputed JSON artifacts. (spec §3)
- **Permitted dataset only.** Nov 2023 – Apr 2024 BTP data; state the real range in UI. (spec §3)
- **Honesty stance (LOCKED).** Real data only; label the period; NO "Live Data" badge, NO "AI Accuracy %", NO invented growth/delta theatrics, NO model-quality hero numbers (R²/AUC/coverage) on any page. Those live in `meta.json`/`validation.json`/the pitch. (spec §3)
- **No fabricated geometry.** Station markers are NOT centroids/guessed coords. The map plots the selected station's real member hotspots at exact `lat`/`lng` via `hotspot.police_station === stationName`. (spec §3)
- **No new charting dependency this build.** Bespoke SVG/flex for the forecast visuals, themed to credible-dark tokens. bklit deferred. (spec §11)
- **credible-dark tokens are the source of truth** — `web/app/globals.css` `@theme` + `web/lib/design/tokens.ts`. No re-skin. Use existing Tailwind token classes (`bg-slate-1`, `text-text-secondary`, `text-accent-primary`, `border-slate-4`, etc.). (spec §3)
- **Client-side routing, not Next routes.** One `/` route; nav swaps `store.activePage`; data loads once in `page.tsx` and flows to all pages. (spec §3)
- **Motion:** every animation has a `prefers-reduced-motion: reduce` fallback; reveals enhance an already-visible default. (spec §9)
- **No change to the forecast MODEL.** Phase 2a is frozen; only `train_forecast`'s return is extended to also surface the weekly panel. (spec §15)
- **Base already includes the collaborator "Temperament Atlas" feature** (merged before this plan): `pipeline/temperament.py`, `hot.merge(temperament.temperament(df), ...)` in `run.py`, `Hotspot.temperament?`/`prescription?` optional fields in `types.ts`, a `"temperament"` map Layer, a Dossier badge, and Legend additions. It is ADDITIVE and orthogonal to this work — do not modify or remove it. When editing `run.py`, `types.ts`, or `store.ts`, preserve the temperament lines; the anchors this plan edits (the `train_forecast` unpack in `run.py`, the `AppData` line and pre-`AppData` insert point in `types.ts`, the `StoreState` fields in `store.ts`) all still exist unchanged.

---

### Task 1: Pipeline — emit `station_weekly.json`

**Files:**
- Modify: `pipeline/station_forecast.py` (add `build_weekly_series`, extend `train_forecast` return)
- Modify: `pipeline/export.py:11-34` (`write_artifacts` adds `station_weekly` kwarg)
- Modify: `pipeline/run.py:40-55` (capture + pass `station_weekly`)
- Test: `tests/test_station_forecast.py` (new test), `tests/test_export.py`, `tests/test_run.py`

**Interfaces:**
- Consumes: existing `build_station_panel(df) -> DataFrame` (one row per `(police_station, week)` with `count`, `impact`, `week` columns). `week` is a pandas Timestamp (Monday of the ISO week).
- Produces:
  - `build_weekly_series(df) -> list[dict]`: `[{"name": str, "weeks": [{"week": "YYYY-MM-DD", "count": int, "impact": float}, ...]}, ...]`, one entry per station, weeks ascending. `count` is int, `impact` rounded to 1 decimal, `week` is the ISO date string of the Monday.
  - `train_forecast(df, model_out=None) -> (fc, metrics, weekly)` — now a 3-tuple; `weekly` is `build_weekly_series(df)`. **Both the trained path and the `_base_rate_fallback` path return the 3-tuple.**
  - `write_artifacts(..., station_weekly=None)` writes `station_weekly.json` when provided.

- [ ] **Step 1: Write the failing test for `build_weekly_series`**

Add to `tests/test_station_forecast.py` (reuse the existing `_forecastable_df` fixture in that file — it builds a multi-week multi-station frame):

```python
def test_build_weekly_series_shape_and_ordering():
    import pipeline.station_forecast as sf
    df = _forecastable_df(n_weeks=12, n_stations=4)
    series = sf.build_weekly_series(df)
    # one entry per station, each with a name and an ascending weeks list
    assert isinstance(series, list) and len(series) == 4
    s0 = series[0]
    assert set(s0.keys()) == {"name", "weeks"}
    assert isinstance(s0["name"], str)
    weeks = s0["weeks"]
    assert len(weeks) >= 8
    assert set(weeks[0].keys()) == {"week", "count", "impact"}
    # week is an ISO date string YYYY-MM-DD, ascending
    iso = [w["week"] for w in weeks]
    assert iso == sorted(iso)
    assert all(len(w["week"]) == 10 and w["week"][4] == "-" for w in weeks)
    assert isinstance(weeks[0]["count"], int)
    assert isinstance(weeks[0]["impact"], float)
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_station_forecast.py::test_build_weekly_series_shape_and_ordering -v`
Expected: FAIL — `AttributeError: module 'pipeline.station_forecast' has no attribute 'build_weekly_series'`

- [ ] **Step 3: Implement `build_weekly_series`**

Add to `pipeline/station_forecast.py` (after `build_station_panel`, before `_make_reg`). Note: `build_station_panel` drops the last week of each station (no `next_*` label), so it is NOT the right source for the *display* series — re-aggregate raw, like the panel does, but keep every week:

```python
def build_weekly_series(df: pd.DataFrame) -> list:
    """Per-station weekly count+impact series for the Forecast page trajectory.
    Re-aggregates from raw (keeps EVERY week, unlike build_station_panel which
    drops the last unlabeled week). Weeks ascending, ISO date strings."""
    if len(df) == 0:
        return []
    d = df.copy()
    d["week"] = _week_key(d["date"])
    g = (d.groupby(["police_station", "week"])
         .agg(count=("incident_impact", "size"), impact=("incident_impact", "sum"))
         .reset_index()
         .sort_values(["police_station", "week"]))
    out = []
    for name, grp in g.groupby("police_station", sort=True):
        weeks = [{"week": w.strftime("%Y-%m-%d"),
                  "count": int(c),
                  "impact": round(float(im), 1)}
                 for w, c, im in zip(grp["week"], grp["count"], grp["impact"], strict=False)]
        out.append({"name": str(name), "weeks": weeks})
    return out
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_station_forecast.py::test_build_weekly_series_shape_and_ordering -v`
Expected: PASS

- [ ] **Step 5: Make `train_forecast` return the 3-tuple (write the failing test first)**

Add to `tests/test_station_forecast.py`:

```python
def test_train_forecast_returns_weekly_series_third():
    import pipeline.station_forecast as sf
    df = _forecastable_df(n_weeks=22, n_stations=6)
    result = sf.train_forecast(df)
    assert len(result) == 3
    _fc, _metrics, weekly = result
    assert isinstance(weekly, list) and len(weekly) == 6
    assert "weeks" in weekly[0]

def test_train_forecast_fallback_also_returns_weekly():
    import pipeline.station_forecast as sf
    df = _forecastable_df(n_weeks=5, n_stations=3)  # < STATION_FC_MIN_WEEKS -> fallback
    result = sf.train_forecast(df)
    assert len(result) == 3
    _fc, metrics, weekly = result
    assert metrics["fallback"] is True
    assert isinstance(weekly, list)
```

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_station_forecast.py::test_train_forecast_returns_weekly_series_third tests/test_station_forecast.py::test_train_forecast_fallback_also_returns_weekly -v`
Expected: FAIL — `train_forecast` currently returns a 2-tuple (`ValueError: not enough values to unpack` / length 2).

- [ ] **Step 6: Update `train_forecast` and `_base_rate_fallback` to return 3-tuples**

In `pipeline/station_forecast.py`:

In `_base_rate_fallback`, change the final `return`:
```python
    metrics = {"count": None, "impact": None, "coverage_count": None, "coverage_impact": None,
               "fallback": True, "fallback_reason": reason}
    return fc, metrics, build_weekly_series(df)
```

In `train_forecast`, change BOTH early `_base_rate_fallback` returns (they already return whatever `_base_rate_fallback` returns, so those propagate the 3-tuple automatically — no edit needed there), and change the FINAL `return`:
```python
    metrics = {"count": _clean(m_count), "impact": _clean(m_impact),
               "coverage_count": round(cov_c, 3), "coverage_impact": round(cov_i, 3),
               "fallback": False, "fallback_reason": None}
    return fc, metrics, build_weekly_series(df)
```

- [ ] **Step 7: Update the existing `train_forecast` callers in the test file**

Existing tests in `tests/test_station_forecast.py` call `fc, metrics = sf.train_forecast(...)` and will now break on unpack. Find each such call and change to `fc, metrics, _weekly = sf.train_forecast(...)`. Run the whole file:

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_station_forecast.py -v`
Expected: PASS (all, including the two new tests). If any existing test still unpacks 2 values, fix that line to unpack 3.

- [ ] **Step 8: Wire `run.py` and `export.py` (write the run/export failing tests first)**

In `tests/test_export.py`, add (match the existing `write_artifacts` test style in that file):

```python
def test_write_artifacts_includes_station_weekly(tmp_path):
    from pipeline.export import write_artifacts
    import pandas as pd
    hot = pd.DataFrame([{"cell_id": "c1", "volume": 1}])
    weekly = [{"name": "S1", "weeks": [{"week": "2023-11-06", "count": 3, "impact": 4.0}]}]
    written = write_artifacts(str(tmp_path), hot, hot, {}, hot, {}, station_weekly=weekly)
    names = {p.split("/")[-1] for p in written}
    assert "station_weekly.json" in names
    import json
    with open(tmp_path / "station_weekly.json") as f:
        assert json.load(f) == weekly
```

In `tests/test_run.py`, add `"station_weekly.json"` to the expected-artifacts assertion list (the test that asserts the set of written artifact filenames — mirror how `station_forecast.json` was added in commit 8c1acc4).

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_export.py::test_write_artifacts_includes_station_weekly -v`
Expected: FAIL — `write_artifacts() got an unexpected keyword argument 'station_weekly'`.

- [ ] **Step 9: Implement the export + run wiring**

In `pipeline/export.py`, change the signature and add the conditional:
```python
def write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta,
                    validation=None, coverage=None, stations=None, station_forecast=None,
                    station_weekly=None) -> list:
```
and after the `station_forecast` block:
```python
    if station_weekly is not None:
        files["station_weekly.json"] = station_weekly
```

In `pipeline/run.py`, change the `train_forecast` unpack and the `write_artifacts` call:
```python
    station_fc, sf_metrics, station_weekly = station_forecast.train_forecast(df, model_out=sf_model_out)
```
```python
    paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta,
                                   validation=val, coverage=cov, stations=sta,
                                   station_forecast=station_fc, station_weekly=station_weekly)
```

- [ ] **Step 10: Run pipeline tests + regenerate artifacts**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_station_forecast.py tests/test_export.py tests/test_run.py -v`
Expected: PASS.

Then regenerate the real artifact so the web app has it:
Run: `cd /home/ask/strait-ai && python -m pipeline.run && python -c "import json; d=json.load(open('artifacts/station_weekly.json')); print('stations:', len(d), '| weeks[0]:', len(d[0]['weeks']), '| sample:', d[0]['weeks'][0])"`
Expected: prints ~54 stations, ~20 weeks, a `{week,count,impact}` sample.

- [ ] **Step 11: Run the full pipeline suite + commit**

Run: `cd /home/ask/strait-ai && python -m pytest -q`
Expected: all pass.

```bash
git add pipeline/station_forecast.py pipeline/export.py pipeline/run.py tests/test_station_forecast.py tests/test_export.py tests/test_run.py
git commit -m "feat(pipeline): emit station_weekly.json (per-station weekly series for forecast trajectory)"
```

---

### Task 2: Web types + data loader (`station_forecast` + `station_weekly`)

**Files:**
- Modify: `web/lib/types.ts:1-50` (add `StationForecast`, `StationWeeklyPoint`, `StationWeekly`; extend `AppData`)
- Modify: `web/lib/data.ts` (add both artifacts to `ARTIFACT_NAMES`, `RawParts`, `assembleAppData`)
- Test: `web/__tests__/data.test.ts`
- Fixtures: `web/__tests__/fixtures/station_forecast.json`, `web/__tests__/fixtures/station_weekly.json`

**Interfaces:**
- Consumes: existing `loadAll`, `assembleAppData`, `AppData` from Task's own files.
- Produces (later tasks rely on these exact shapes):
  ```ts
  interface StationForecast {
    name: string;
    expected_count: number; count_lo: number; count_hi: number;
    expected_impact: number; impact_lo: number; impact_hi: number;
    n_weeks: number; fallback: boolean;
  }
  interface StationWeeklyPoint { week: string; count: number; impact: number; }
  interface StationWeekly { name: string; weeks: StationWeeklyPoint[]; }
  // AppData gains: stationForecast: StationForecast[]; stationWeekly: StationWeekly[];
  ```

- [ ] **Step 1: Add the failing test**

In `web/__tests__/data.test.ts`, the existing test asserts `Object.keys(data).sort()` equals an 8-key list. Update that assertion to 10 keys and add field checks:

```ts
  it("returns AppData with all 10 keys populated from fixtures", async () => {
    const data = await loadAll({ fetchJson: fixtureFetchJson });

    expect(Object.keys(data).sort()).toEqual(
      ["coverage", "hotspots", "kpis", "meta", "offenders", "stationForecast",
       "stationWeekly", "stations", "timeseries", "validation"].sort()
    );

    expect(Array.isArray(data.stationForecast)).toBe(true);
    expect(data.stationForecast.length).toBeGreaterThan(0);
    expect(typeof data.stationForecast[0].expected_count).toBe("number");
    expect(typeof data.stationForecast[0].fallback).toBe("boolean");

    expect(Array.isArray(data.stationWeekly)).toBe(true);
    expect(Array.isArray(data.stationWeekly[0].weeks)).toBe(true);
    expect(typeof data.stationWeekly[0].weeks[0].count).toBe("number");
  });
```

- [ ] **Step 2: Create the two fixtures**

Create `web/__tests__/fixtures/station_forecast.json`:
```json
[
  {"name":"Banashankari","expected_count":41.2,"count_lo":15.0,"count_hi":81.0,"expected_impact":40.1,"impact_lo":14.8,"impact_hi":79.6,"n_weeks":20,"fallback":false},
  {"name":"Kengeri","expected_count":17.1,"count_lo":5.9,"count_hi":34.2,"expected_impact":23.3,"impact_lo":8.3,"impact_hi":46.7,"n_weeks":20,"fallback":false}
]
```
Create `web/__tests__/fixtures/station_weekly.json`:
```json
[
  {"name":"Banashankari","weeks":[{"week":"2023-11-06","count":30,"impact":29.5},{"week":"2023-11-13","count":35,"impact":34.0},{"week":"2023-11-20","count":38,"impact":37.2}]},
  {"name":"Kengeri","weeks":[{"week":"2023-11-06","count":15,"impact":20.1},{"week":"2023-11-13","count":16,"impact":21.0},{"week":"2023-11-20","count":18,"impact":24.3}]}
]
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/data.test.ts`
Expected: FAIL — keys list is 8, not 10; `data.stationForecast` undefined.

- [ ] **Step 4: Add the types**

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
Extend `AppData`:
```ts
export interface AppData { hotspots: Hotspot[]; meta: Meta; validation: Validation; coverage: Coverage; kpis: CityKpis; timeseries: TimeseriesRow[]; offenders: Offender[]; stations: Station[]; stationForecast: StationForecast[]; stationWeekly: StationWeekly[]; }
```

- [ ] **Step 5: Wire the loader**

In `web/lib/data.ts`:
- Add `"station_forecast"` and `"station_weekly"` to `ARTIFACT_NAMES`.
- Import `StationForecast, StationWeekly` from `./types`.
- Add `station_forecast: unknown; station_weekly: unknown;` to `RawParts`.
- In `assembleAppData` add:
  ```ts
    stationForecast: parts.station_forecast as StationForecast[],
    stationWeekly: parts.station_weekly as StationWeekly[],
  ```
- In `loadAll`, extend the destructured `Promise.all` array and the `assembleAppData({...})` call to include `station_forecast` and `station_weekly` (the `.map` already iterates `ARTIFACT_NAMES`, so add the two names to the destructuring in array order and pass them through).

- [ ] **Step 6: Run the test to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/data.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
cd /home/ask/strait-ai
git add web/lib/types.ts web/lib/data.ts web/__tests__/data.test.ts web/__tests__/fixtures/station_forecast.json web/__tests__/fixtures/station_weekly.json
git commit -m "feat(web): load station_forecast + station_weekly artifacts into AppData"
```

---

### Task 3: Store — `activePage` + forecast interaction state

**Files:**
- Modify: `web/lib/store.ts`
- Test: `web/__tests__/store.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type Page = "overview"|"hotspots"|"analytics"|"forecast"|"stations"|"patrol";
  // StoreState gains:
  activePage: Page; setPage: (p: Page) => void;          // default "forecast"
  selectedStation: string | null; selectStation: (name: string | null) => void;
  forecastSort: "movement"|"volume"; setForecastSort: (s: "movement"|"volume") => void;
  forecastMetric: "count"|"impact"; setForecastMetric: (m: "count"|"impact") => void;
  ```

- [ ] **Step 1: Write the failing test**

Add to `web/__tests__/store.test.ts` (match existing style — it imports `useStore` and calls `getState()`):

```ts
  it("navigates pages, defaulting to forecast", () => {
    expect(useStore.getState().activePage).toBe("forecast");
    useStore.getState().setPage("analytics");
    expect(useStore.getState().activePage).toBe("analytics");
  });

  it("holds forecast interaction state", () => {
    const s = useStore.getState();
    expect(s.selectedStation).toBeNull();
    expect(s.forecastSort).toBe("movement");
    expect(s.forecastMetric).toBe("count");
    s.selectStation("Banashankari");
    s.setForecastSort("volume");
    s.setForecastMetric("impact");
    const t = useStore.getState();
    expect(t.selectedStation).toBe("Banashankari");
    expect(t.forecastSort).toBe("volume");
    expect(t.forecastMetric).toBe("impact");
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts`
Expected: FAIL — `activePage` / `selectStation` undefined.

- [ ] **Step 3: Implement the store additions**

In `web/lib/store.ts`, add the `Page` type export at top:
```ts
export type Page = "overview" | "hotspots" | "analytics" | "forecast" | "stations" | "patrol";
```
Add to the `StoreState` interface:
```ts
  activePage: Page;
  selectedStation: string | null;
  forecastSort: "movement" | "volume";
  forecastMetric: "count" | "impact";
  setPage: (p: Page) => void;
  selectStation: (name: string | null) => void;
  setForecastSort: (s: "movement" | "volume") => void;
  setForecastMetric: (m: "count" | "impact") => void;
```
Add to the `create` initial state + actions:
```ts
  activePage: "forecast",
  selectedStation: null,
  forecastSort: "movement",
  forecastMetric: "count",
  setPage: (activePage) => set({ activePage }),
  selectStation: (selectedStation) => set({ selectedStation }),
  setForecastSort: (forecastSort) => set({ forecastSort }),
  setForecastMetric: (forecastMetric) => set({ forecastMetric }),
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/lib/store.ts web/__tests__/store.test.ts
git commit -m "feat(web): store gains activePage routing + forecast interaction state"
```

---

### Task 4: `lib/forecast.ts` — pure forecast helpers

**Files:**
- Create: `web/lib/forecast.ts`
- Test: `web/__tests__/forecast.test.ts`

**Interfaces:**
- Consumes: `StationForecast`, `StationWeekly`, `Hotspot` from `./types`.
- Produces:
  ```ts
  type Metric = "count" | "impact";
  function recentMean(weekly: StationWeekly | undefined, metric: Metric, n?: number): number;
  function lastWeekActual(weekly: StationWeekly | undefined, metric: Metric): number | null;
  function movementDelta(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): number; // signed fraction
  function sortForecasts(rows: StationForecast[], sort: "movement"|"volume", metric: Metric, weeklyByName: Map<string, StationWeekly>): StationForecast[];
  interface HeatingHotspot { cell_id: string; label: string; risk: number; }
  function heatingUp(hotspots: Hotspot[], cap?: number): HeatingHotspot[];
  function memberHotspots(hotspots: Hotspot[], stationName: string | null): Hotspot[];
  function expectedFor(row: StationForecast, metric: Metric): number;       // expected_count|expected_impact
  function bandFor(row: StationForecast, metric: Metric): [number, number];  // [lo, hi]
  ```

- [ ] **Step 1: Write the failing tests**

Create `web/__tests__/forecast.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  recentMean, lastWeekActual, movementDelta, sortForecasts,
  heatingUp, memberHotspots, expectedFor, bandFor,
} from "../lib/forecast";
import type { StationForecast, StationWeekly, Hotspot } from "../lib/types";

const fc = (name: string, ec: number, ei: number): StationForecast => ({
  name, expected_count: ec, count_lo: ec * 0.5, count_hi: ec * 1.5,
  expected_impact: ei, impact_lo: ei * 0.5, impact_hi: ei * 1.5,
  n_weeks: 20, fallback: false,
});
const wk = (name: string, counts: number[]): StationWeekly => ({
  name, weeks: counts.map((c, i) => ({ week: `2023-11-${String(6 + i * 7).padStart(2, "0")}`, count: c, impact: c * 1.0 })),
});

describe("recentMean / lastWeekActual", () => {
  it("averages the last n weeks and reads the last actual", () => {
    const w = wk("A", [10, 20, 30, 40]); // last 3 -> (20+30+40)/3 = 30
    expect(recentMean(w, "count", 3)).toBe(30);
    expect(lastWeekActual(w, "count")).toBe(40);
  });
  it("handles missing series", () => {
    expect(recentMean(undefined, "count")).toBe(0);
    expect(lastWeekActual(undefined, "count")).toBeNull();
  });
});

describe("movementDelta", () => {
  it("is positive when the forecast exceeds the recent mean", () => {
    const row = fc("A", 40, 40);
    const w = wk("A", [10, 20, 30]); // mean 20 -> (40-20)/20 = +1.0
    expect(movementDelta(row, w, "count")).toBeCloseTo(1.0, 5);
  });
  it("is zero when there is no history", () => {
    expect(movementDelta(fc("A", 40, 40), undefined, "count")).toBe(0);
  });
});

describe("sortForecasts", () => {
  const rows = [fc("A", 10, 10), fc("B", 50, 50), fc("C", 30, 30)];
  const weekly = new Map<string, StationWeekly>([
    ["A", wk("A", [5, 5])],   // delta (10-5)/5 = +1.0  (biggest mover)
    ["B", wk("B", [49, 49])], // delta ~+0.02
    ["C", wk("C", [30, 30])], // delta 0
  ]);
  it("volume ranks by expected value desc", () => {
    expect(sortForecasts(rows, "volume", "count", weekly).map(r => r.name)).toEqual(["B", "C", "A"]);
  });
  it("movement ranks by signed delta desc", () => {
    expect(sortForecasts(rows, "movement", "count", weekly).map(r => r.name)).toEqual(["A", "B", "C"]);
  });
});

describe("heatingUp", () => {
  const hs = (id: string, flag: boolean, score: number, area: string): Hotspot =>
    ({ cell_id: id, anomaly_flag: flag, anomaly_score: score, risk_next_week: score,
       area, address: `${area} road`, police_station: "X" } as unknown as Hotspot);
  it("keeps only flagged, sorts by score desc, caps, and labels by place", () => {
    const out = heatingUp([hs("a", true, 0.6, "Koramangala"), hs("b", false, 0.9, "Z"), hs("c", true, 0.8, "HSR")], 5);
    expect(out.map(h => h.cell_id)).toEqual(["c", "a"]);
    expect(out[0].label).toMatch(/HSR/);
    expect(out[0].label).not.toBe("c"); // never the raw cell id
  });
});

describe("memberHotspots", () => {
  const hs = (id: string, st: string): Hotspot => ({ cell_id: id, police_station: st } as unknown as Hotspot);
  it("filters by police_station; empty for null", () => {
    const all = [hs("a", "Banashankari"), hs("b", "Kengeri"), hs("c", "Banashankari")];
    expect(memberHotspots(all, "Banashankari").map(h => h.cell_id)).toEqual(["a", "c"]);
    expect(memberHotspots(all, null)).toEqual([]);
  });
});

describe("expectedFor / bandFor", () => {
  it("selects the right metric triple", () => {
    const row = fc("A", 12, 99);
    expect(expectedFor(row, "count")).toBe(12);
    expect(expectedFor(row, "impact")).toBe(99);
    expect(bandFor(row, "count")).toEqual([6, 18]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast.test.ts`
Expected: FAIL — module `../lib/forecast` not found.

- [ ] **Step 3: Implement `lib/forecast.ts`**

Create `web/lib/forecast.ts`:

```ts
import type { StationForecast, StationWeekly, Hotspot } from "./types";

export type Metric = "count" | "impact";
export interface HeatingHotspot { cell_id: string; label: string; risk: number; }

function valueOf(p: { count: number; impact: number }, metric: Metric): number {
  return metric === "count" ? p.count : p.impact;
}

export function recentMean(weekly: StationWeekly | undefined, metric: Metric, n = 4): number {
  if (!weekly || weekly.weeks.length === 0) return 0;
  const tail = weekly.weeks.slice(-n);
  const sum = tail.reduce((acc, w) => acc + valueOf(w, metric), 0);
  return sum / tail.length;
}

export function lastWeekActual(weekly: StationWeekly | undefined, metric: Metric): number | null {
  if (!weekly || weekly.weeks.length === 0) return null;
  return valueOf(weekly.weeks[weekly.weeks.length - 1], metric);
}

export function expectedFor(row: StationForecast, metric: Metric): number {
  return metric === "count" ? row.expected_count : row.expected_impact;
}

export function bandFor(row: StationForecast, metric: Metric): [number, number] {
  return metric === "count" ? [row.count_lo, row.count_hi] : [row.impact_lo, row.impact_hi];
}

export function movementDelta(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): number {
  const base = recentMean(weekly, metric);
  if (base <= 0) return 0;
  return (expectedFor(row, metric) - base) / base;
}

export function sortForecasts(
  rows: StationForecast[], sort: "movement" | "volume", metric: Metric,
  weeklyByName: Map<string, StationWeekly>,
): StationForecast[] {
  const copy = [...rows];
  if (sort === "volume") {
    copy.sort((a, b) => expectedFor(b, metric) - expectedFor(a, metric));
  } else {
    copy.sort((a, b) =>
      movementDelta(b, weeklyByName.get(b.name), metric) -
      movementDelta(a, weeklyByName.get(a.name), metric));
  }
  return copy;
}

export function heatingUp(hotspots: Hotspot[], cap = 8): HeatingHotspot[] {
  return hotspots
    .filter((h) => h.anomaly_flag)
    .sort((a, b) => b.anomaly_score - a.anomaly_score)
    .slice(0, cap)
    .map((h) => ({
      cell_id: h.cell_id,
      // place-named, never the raw cell id (location-legibility principle)
      label: h.area || h.address || h.nearest_junction || h.police_station || h.cell_id,
      risk: h.risk_next_week,
    }));
}

export function memberHotspots(hotspots: Hotspot[], stationName: string | null): Hotspot[] {
  if (!stationName) return [];
  return hotspots.filter((h) => h.police_station === stationName);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/lib/forecast.ts web/__tests__/forecast.test.ts
git commit -m "feat(web): pure forecast helpers (sort, movement, heating-up, member filter)"
```

---

### Task 5: Extract `HotspotsConsole` from `AppShell`

**Files:**
- Create: `web/components/hotspots/HotspotsConsole.tsx`
- Modify: `web/components/shell/AppShell.tsx` (temporarily delegates to `HotspotsConsole` to keep the app working; Task 7 replaces this with the frame)
- Test: `web/__tests__/shell.test.tsx` (the three-region assertions move to a new console test)
- Create: `web/__tests__/hotspots-console.test.tsx`

**Interfaces:**
- Consumes: `AppData`, and the existing `Sidebar`, `MiddlePane`, `MapView`, `Dossier`.
- Produces: `HotspotsConsole({ data }: { data: AppData })` — renders the exact three-pane body (Sidebar + MiddlePane + Map+Dossier) that lives in `AppShell` today, WITHOUT the `Header` (the frame owns Header).

This task is a pure extraction: move the three-pane body out so it survives, with `AppShell` still rendering Header + console so the app is unchanged at runtime until Task 7.

- [ ] **Step 1: Create `HotspotsConsole` with the extracted body**

Create `web/components/hotspots/HotspotsConsole.tsx`:

```tsx
import type { AppData } from "@/lib/types";
import Sidebar from "@/components/shell/Sidebar";
import MiddlePane from "@/components/panes/MiddlePane";
import MapView from "@/components/map/MapView";
import Dossier from "@/components/dossier/Dossier";

export interface HotspotsConsoleProps {
  data: AppData;
}

/**
 * The operational three-pane console: control rail (Sidebar), working-set pane
 * (MiddlePane, carrying the tablist), and the map region with the docked
 * Dossier. Extracted verbatim from the original AppShell body so it survives
 * the nav-shell refactor; mounted by the Hotspots page (follow-up). Does NOT
 * render the Header — the shell frame owns that.
 */
export default function HotspotsConsole({ data }: HotspotsConsoleProps) {
  return (
    <div className="flex h-full flex-1 overflow-hidden">
      <Sidebar data={data} />
      <MiddlePane data={data} />
      <main
        role="region"
        aria-label="Map"
        className="relative flex-1 overflow-hidden bg-slate-0"
      >
        <MapView hotspots={data.hotspots} />
        <Dossier hotspots={data.hotspots} />
      </main>
    </div>
  );
}
```

- [ ] **Step 2: Point `AppShell` at the extracted console (interim)**

Edit `web/components/shell/AppShell.tsx` to:
```tsx
import type { AppData } from "@/lib/types";
import Header from "@/components/shell/Header";
import HotspotsConsole from "@/components/hotspots/HotspotsConsole";

export interface AppShellProps {
  data: AppData;
}

export default function AppShell({ data }: AppShellProps) {
  return (
    <div className="flex h-screen flex-col bg-slate-0">
      <Header data={data} />
      <HotspotsConsole data={data} />
    </div>
  );
}
```

- [ ] **Step 3: Move the three-region assertions into a console test**

Create `web/__tests__/hotspots-console.test.tsx` (copy the three-region test from `shell.test.tsx`, retarget to `HotspotsConsole`):

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import HotspotsConsole from "../components/hotspots/HotspotsConsole";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));

const data = {
  hotspots: [],
  stations: [{ name: "Madiwala", total_impact: 9, n_hotspots: 2, n_critical: 1,
    total_violations: 300, peak_hour: 9, top_hotspot_cell_ids: [] }],
} as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("HotspotsConsole", () => {
  it("renders the three regions: sidebar, working set, map", () => {
    render(<HotspotsConsole data={data} />);
    expect(screen.getByTestId("map")).toBeTruthy();
    expect(screen.getByRole("complementary")).toBeTruthy(); // sidebar
    expect(screen.getByRole("tablist")).toBeTruthy(); // middle-pane tabs
  });
});
```

In `web/__tests__/shell.test.tsx`, REMOVE the "renders the three regions" test (it now lives in the console test). Keep the "renders header pulse with the real date range and no benchmark text" test — it still passes (AppShell still renders Header). Task 7 will replace this file's expectations again.

- [ ] **Step 4: Run the affected tests**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/shell.test.tsx __tests__/hotspots-console.test.tsx`
Expected: PASS (header test + three-region test, now in the console file).

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/hotspots/HotspotsConsole.tsx web/components/shell/AppShell.tsx web/__tests__/shell.test.tsx web/__tests__/hotspots-console.test.tsx
git commit -m "refactor(web): extract HotspotsConsole from AppShell body (preserves the console)"
```

---

### Task 6: `StubPage` + `NavRail` + `PageRouter`

**Files:**
- Create: `web/components/pages/StubPage.tsx`
- Create: `web/components/shell/NavRail.tsx`
- Create: `web/components/shell/PageRouter.tsx`
- Test: `web/__tests__/nav.test.tsx`

**Interfaces:**
- Consumes: `useStore` (`activePage`, `setPage`, `Page`), `AppData`.
- Produces:
  - `StubPage({ title }: { title: string })` — inert placeholder.
  - `NavRail()` — 6 buttons; each calls `setPage(page)`; the active one has `aria-current="page"`.
  - `PageRouter({ data }: { data: AppData })` — switches on `activePage`; renders `ForecastPage` for `"forecast"` (Task 8) and `StubPage` for the other five. Until Task 8 exists, `"forecast"` also renders a `StubPage` titled "Forecast" — Task 8 swaps that one line.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/nav.test.tsx`:

```tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import NavRail from "../components/shell/NavRail";
import PageRouter from "../components/shell/PageRouter";
import StubPage from "../components/pages/StubPage";
import type { AppData } from "../lib/types";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const data = { hotspots: [], stationForecast: [], stationWeekly: [] } as unknown as AppData;

describe("StubPage", () => {
  it("renders its title", () => {
    render(<StubPage title="Analytics" />);
    expect(screen.getByText(/Analytics/)).toBeTruthy();
  });
});

describe("NavRail", () => {
  it("shows six pages and switches activePage on click", () => {
    render(<NavRail />);
    const overview = screen.getByRole("button", { name: /overview/i });
    fireEvent.click(overview);
    expect(useStore.getState().activePage).toBe("overview");
  });

  it("marks the active page with aria-current", () => {
    useStore.getState().setPage("patrol");
    render(<NavRail />);
    expect(screen.getByRole("button", { name: /patrol/i }).getAttribute("aria-current")).toBe("page");
  });
});

describe("PageRouter", () => {
  it("renders a stub for a not-built page", () => {
    useStore.getState().setPage("analytics");
    render(<PageRouter data={data} />);
    expect(screen.getByText(/Analytics/)).toBeTruthy();
    expect(screen.getByText(/next phase/i)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/nav.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `StubPage`**

Create `web/components/pages/StubPage.tsx`:
```tsx
export interface StubPageProps {
  title: string;
}

/** Inert placeholder for pages reserved in the nav but built in a later phase. */
export default function StubPage({ title }: StubPageProps) {
  return (
    <section
      aria-label={title}
      className="flex h-full flex-1 flex-col items-center justify-center gap-2 bg-slate-0 p-8 text-center"
    >
      <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
      <p className="max-w-sm text-sm text-text-secondary">
        This view arrives in the next phase.
      </p>
    </section>
  );
}
```

- [ ] **Step 4: Implement `NavRail`**

Create `web/components/shell/NavRail.tsx`:
```tsx
"use client";

import { useStore, type Page } from "@/lib/store";

const PAGES: { id: Page; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "hotspots", label: "Hotspots" },
  { id: "analytics", label: "Analytics" },
  { id: "forecast", label: "Forecast" },
  { id: "stations", label: "Stations" },
  { id: "patrol", label: "Patrol" },
];

export default function NavRail() {
  const activePage = useStore((s) => s.activePage);
  const setPage = useStore((s) => s.setPage);

  return (
    <nav
      aria-label="Pages"
      className="flex w-16 shrink-0 flex-col gap-1 border-r border-slate-4 bg-slate-1 py-3"
    >
      {PAGES.map(({ id, label }) => {
        const active = id === activePage;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setPage(id)}
            aria-current={active ? "page" : undefined}
            className={[
              "mx-2 rounded-md px-1 py-2 text-[11px] font-medium transition-colors",
              "motion-reduce:transition-none",
              active
                ? "bg-accent-primary/15 text-accent-primary"
                : "text-text-secondary hover:bg-slate-2 hover:text-text-primary",
            ].join(" ")}
          >
            {label}
          </button>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 5: Implement `PageRouter`**

Create `web/components/shell/PageRouter.tsx`. (Until Task 8, `"forecast"` renders a stub; Task 8 swaps the single import + case.)
```tsx
"use client";

import type { AppData } from "@/lib/types";
import { useStore } from "@/lib/store";
import StubPage from "@/components/pages/StubPage";

export interface PageRouterProps {
  data: AppData;
}

export default function PageRouter({ data }: PageRouterProps) {
  const activePage = useStore((s) => s.activePage);
  void data; // pages consume data once built

  switch (activePage) {
    case "forecast":
      return <StubPage title="Forecast" />;
    case "overview":
      return <StubPage title="Overview" />;
    case "hotspots":
      return <StubPage title="Hotspots" />;
    case "analytics":
      return <StubPage title="Analytics" />;
    case "stations":
      return <StubPage title="Stations" />;
    case "patrol":
      return <StubPage title="Patrol" />;
    default:
      return <StubPage title="Strait AI" />;
  }
}
```

- [ ] **Step 6: Run it to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/nav.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/pages/StubPage.tsx web/components/shell/NavRail.tsx web/components/shell/PageRouter.tsx web/__tests__/nav.test.tsx
git commit -m "feat(web): nav rail + page router + stub pages (6 slots, client-side switching)"
```

---

### Task 7: `AppShell` becomes the frame

**Files:**
- Modify: `web/components/shell/AppShell.tsx`
- Test: `web/__tests__/shell.test.tsx`

**Interfaces:**
- Consumes: `Header`, `NavRail`, `PageRouter`, `AppData`.
- Produces: `AppShell({ data })` renders Header (top) + a row of NavRail (left) + PageRouter (fills). Default `activePage` is `"forecast"`, so the app opens on the Forecast stub (real page after Task 8).

- [ ] **Step 1: Rewrite the shell test for the frame**

Replace `web/__tests__/shell.test.tsx` with:
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import AppShell from "../components/shell/AppShell";
import type { AppData } from "../lib/types";

// PageRouter pulls in the map-bearing pages; stub it to keep this a frame test.
vi.mock("../components/shell/PageRouter", () => ({ default: () => <div data-testid="page" /> }));

const data = {
  hotspots: [], stationForecast: [], stationWeekly: [],
  meta: { gap_divergence_ok: false, gap_rank_correlation: 0.9 },
  kpis: { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10,
    date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} },
} as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("AppShell frame", () => {
  it("renders header pulse with the real date range and no benchmark text", () => {
    render(<AppShell data={data} />);
    expect(screen.getByText(/Nov 2023/i)).toBeTruthy();
    expect(screen.queryByText(/AUC/i)).toBeNull();
    expect(screen.queryByText(/baseline/i)).toBeNull();
  });

  it("renders the nav rail and a page region", () => {
    render(<AppShell data={data} />);
    expect(screen.getByRole("navigation", { name: /pages/i })).toBeTruthy();
    expect(screen.getByTestId("page")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/shell.test.tsx`
Expected: FAIL — no `navigation` role named "pages" (AppShell still renders HotspotsConsole).

- [ ] **Step 3: Rewrite `AppShell` as the frame**

```tsx
import type { AppData } from "@/lib/types";
import Header from "@/components/shell/Header";
import NavRail from "@/components/shell/NavRail";
import PageRouter from "@/components/shell/PageRouter";

export interface AppShellProps {
  data: AppData;
}

/**
 * App frame: a thin city-pulse Header on top, then a row of the NavRail (page
 * switcher) and the PageRouter (renders the active page). Pages switch
 * client-side via store.activePage — one static route, data loaded once.
 */
export default function AppShell({ data }: AppShellProps) {
  return (
    <div className="flex h-screen flex-col bg-slate-0">
      <Header data={data} />
      <div className="flex flex-1 overflow-hidden">
        <NavRail />
        <PageRouter data={data} />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/shell.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the full web suite (regression check)**

Run: `cd /home/ask/strait-ai/web && npx vitest run`
Expected: all pass. (The `keyboard-nav`/`worklist`/`dossier` tests render their own components directly, not through AppShell, so they're unaffected by the frame swap.)

- [ ] **Step 6: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/shell/AppShell.tsx web/__tests__/shell.test.tsx
git commit -m "feat(web): AppShell becomes the nav-shell frame (Header + NavRail + PageRouter)"
```

---

### Task 8: `IntervalBar` — bespoke SVG 80% band

**Files:**
- Create: `web/components/forecast/IntervalBar.tsx`
- Test: `web/__tests__/interval-bar.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  interface IntervalBarProps {
    lo: number; expected: number; hi: number;
    lastWeek: number | null;  // faint reference tick; null hides it
    domainMax: number;        // shared max across visible rows, for comparable bars
    fallback?: boolean;       // muted "base-rate" treatment
  }
  ```
  Renders an SVG track (width 100% via viewBox 0..100): a band rect from `lo`→`hi`, a point marker at `expected` (clamped within [lo,hi]), and a last-week tick. Positions are `x = clamp(v / domainMax, 0, 1) * 100`.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/interval-bar.test.tsx`:
```tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import IntervalBar from "../components/forecast/IntervalBar";

describe("IntervalBar", () => {
  it("places the band between lo and hi and the marker at expected", () => {
    const { container } = render(
      <IntervalBar lo={20} expected={40} hi={80} lastWeek={38} domainMax={100} />
    );
    const band = container.querySelector('[data-role="band"]') as SVGRectElement;
    const marker = container.querySelector('[data-role="point"]') as SVGElement;
    // band x = 20% of 100, width = (80-20)% = 60
    expect(Number(band.getAttribute("x"))).toBeCloseTo(20, 1);
    expect(Number(band.getAttribute("width"))).toBeCloseTo(60, 1);
    // marker centered at 40%
    expect(Number(marker.getAttribute("cx"))).toBeCloseTo(40, 1);
  });

  it("clamps the marker inside the band and hides the tick when lastWeek is null", () => {
    const { container } = render(
      <IntervalBar lo={10} expected={5} hi={30} lastWeek={null} domainMax={100} />
    );
    const marker = container.querySelector('[data-role="point"]') as SVGElement;
    expect(Number(marker.getAttribute("cx"))).toBeGreaterThanOrEqual(10); // clamped up to lo
    expect(container.querySelector('[data-role="lastweek"]')).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/interval-bar.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `IntervalBar`**

Create `web/components/forecast/IntervalBar.tsx`:
```tsx
export interface IntervalBarProps {
  lo: number;
  expected: number;
  hi: number;
  lastWeek: number | null;
  domainMax: number;
  fallback?: boolean;
}

function pct(v: number, domainMax: number): number {
  if (domainMax <= 0) return 0;
  return Math.max(0, Math.min(1, v / domainMax)) * 100;
}

/**
 * Horizontal 80% prediction-interval bar (bespoke SVG, static-export-safe).
 * Band = [lo, hi]; point marker = expected (clamped within the band);
 * faint tick = last week's actual. viewBox 0..100 so x is a percentage of
 * the shared domain max (bars across rows are directly comparable).
 */
export default function IntervalBar({ lo, expected, hi, lastWeek, domainMax, fallback = false }: IntervalBarProps) {
  const xLo = pct(lo, domainMax);
  const xHi = pct(hi, domainMax);
  const clampedExpected = Math.max(lo, Math.min(hi, expected));
  const xPoint = pct(clampedExpected, domainMax);
  const xLast = lastWeek == null ? null : pct(lastWeek, domainMax);

  const bandFill = fallback ? "var(--color-slate-5)" : "var(--color-accent-primary-dim)";
  const pointFill = fallback ? "var(--color-text-secondary)" : "var(--color-accent-primary)";

  return (
    <svg
      viewBox="0 0 100 12"
      preserveAspectRatio="none"
      className="h-3 w-full overflow-visible"
      role="img"
      aria-label={`Expected ${Math.round(expected)}, 80% interval ${Math.round(lo)} to ${Math.round(hi)}`}
    >
      <line x1="0" y1="6" x2="100" y2="6" stroke="var(--color-slate-4)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <rect data-role="band" x={xLo} y="3.5" width={Math.max(0, xHi - xLo)} height="5" rx="1.5" fill={bandFill} opacity={0.55} />
      {xLast != null && (
        <line data-role="lastweek" x1={xLast} y1="1.5" x2={xLast} y2="10.5"
          stroke="var(--color-text-secondary)" strokeWidth="1" vectorEffect="non-scaling-stroke" opacity={0.7} />
      )}
      <circle data-role="point" cx={xPoint} cy="6" r="2.5" fill={pointFill} />
    </svg>
  );
}
```

(Token CSS vars come from the `@theme` block in `globals.css`; `--color-accent-primary` etc. are the Tailwind v4 generated custom properties. If a referenced var name does not exist, read `web/app/globals.css` and use the actual generated name.)

- [ ] **Step 4: Run it to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/interval-bar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/forecast/IntervalBar.tsx web/__tests__/interval-bar.test.tsx
git commit -m "feat(web): IntervalBar — bespoke SVG 80% prediction-interval bar"
```

---

### Task 9: `ForecastList` + `HeatingUpPanel`

**Files:**
- Create: `web/components/forecast/ForecastList.tsx`
- Create: `web/components/forecast/HeatingUpPanel.tsx`
- Test: `web/__tests__/forecast-list.test.tsx`

**Interfaces:**
- Consumes: `lib/forecast.ts` helpers, `IntervalBar`, `useStore` (`selectedStation`, `selectStation`, `forecastSort`, `forecastMetric`), `StationForecast`, `StationWeekly`, `Hotspot`.
- Produces:
  - `ForecastList({ forecasts, weekly, hotspots }: { forecasts: StationForecast[]; weekly: StationWeekly[]; hotspots: Hotspot[] })` — ranked, selectable rows (each: station name, movement delta, `IntervalBar`, last-week tick). Clicking a row calls `selectStation(name)`. The selected row expands to a small inline weekly trajectory (bespoke SVG bars from that station's `weekly`).
  - `HeatingUpPanel({ hotspots }: { hotspots: Hotspot[] })` — renders `heatingUp(hotspots)`; place-named rows + risk.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/forecast-list.test.tsx`:
```tsx
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { useStore } from "../lib/store";
import ForecastList from "../components/forecast/ForecastList";
import HeatingUpPanel from "../components/forecast/HeatingUpPanel";
import type { StationForecast, StationWeekly, Hotspot } from "../lib/types";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const forecasts: StationForecast[] = [
  { name: "Banashankari", expected_count: 41, count_lo: 15, count_hi: 81, expected_impact: 40, impact_lo: 14, impact_hi: 79, n_weeks: 20, fallback: false },
  { name: "Kengeri", expected_count: 17, count_lo: 6, count_hi: 34, expected_impact: 23, impact_lo: 8, impact_hi: 46, n_weeks: 20, fallback: false },
];
const weekly: StationWeekly[] = [
  { name: "Banashankari", weeks: [{ week: "2023-11-06", count: 30, impact: 29 }, { week: "2023-11-13", count: 38, impact: 37 }] },
  { name: "Kengeri", weeks: [{ week: "2023-11-06", count: 15, impact: 20 }, { week: "2023-11-13", count: 16, impact: 21 }] },
];

describe("ForecastList", () => {
  it("renders a row per station and selects on click", () => {
    render(<ForecastList forecasts={forecasts} weekly={weekly} hotspots={[]} />);
    const row = screen.getByRole("button", { name: /Banashankari/ });
    fireEvent.click(row);
    expect(useStore.getState().selectedStation).toBe("Banashankari");
  });

  it("expands the selected row with a trajectory", () => {
    useStore.getState().selectStation("Banashankari");
    render(<ForecastList forecasts={forecasts} weekly={weekly} hotspots={[]} />);
    const row = screen.getByRole("button", { name: /Banashankari/ });
    expect(within(row).getByTestId("trajectory")).toBeTruthy();
  });
});

describe("HeatingUpPanel", () => {
  const hs = (id: string, area: string, score: number): Hotspot =>
    ({ cell_id: id, anomaly_flag: true, anomaly_score: score, risk_next_week: score, area, address: "", police_station: "X" } as unknown as Hotspot);
  it("lists flagged hotspots by place name", () => {
    render(<HeatingUpPanel hotspots={[hs("a", "Koramangala", 0.7)]} />);
    expect(screen.getByText(/Koramangala/)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast-list.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `HeatingUpPanel`**

Create `web/components/forecast/HeatingUpPanel.tsx`:
```tsx
import type { Hotspot } from "@/lib/types";
import { heatingUp } from "@/lib/forecast";

export interface HeatingUpPanelProps {
  hotspots: Hotspot[];
}

/** Layer-2 anomaly side panel: hotspots flagged rising, place-named. Honest
 * label — a ranking of flagged places, NOT a fabricated per-hotspot count. */
export default function HeatingUpPanel({ hotspots }: HeatingUpPanelProps) {
  const rows = heatingUp(hotspots);
  return (
    <section aria-label="Heating up" className="flex flex-col gap-1 border-t border-slate-4 p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
        Heating up <span aria-hidden>↑</span>{" "}
        <span className="font-mono text-accent-alert">{rows.length}</span> rising
      </h3>
      {rows.length === 0 ? (
        <p className="text-xs text-text-muted">No hotspots flagged rising.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((r) => (
            <li key={r.cell_id} className="flex items-center justify-between text-xs">
              <span className="truncate text-text-primary">{r.label}</span>
              <span className="ml-2 font-mono text-text-secondary">risk {r.risk.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

- [ ] **Step 4: Implement `ForecastList` (with inline trajectory)**

Create `web/components/forecast/ForecastList.tsx`:
```tsx
"use client";

import type { StationForecast, StationWeekly, Hotspot } from "@/lib/types";
import { useStore } from "@/lib/store";
import {
  sortForecasts, movementDelta, lastWeekActual, expectedFor, bandFor,
} from "@/lib/forecast";
import IntervalBar from "./IntervalBar";

export interface ForecastListProps {
  forecasts: StationForecast[];
  weekly: StationWeekly[];
  hotspots: Hotspot[];
}

function Trajectory({ weekly, metric }: { weekly: StationWeekly | undefined; metric: "count" | "impact" }) {
  if (!weekly || weekly.weeks.length === 0) return null;
  const vals = weekly.weeks.map((w) => (metric === "count" ? w.count : w.impact));
  const max = Math.max(...vals, 1);
  return (
    <svg data-testid="trajectory" viewBox={`0 0 ${vals.length * 6} 24`} preserveAspectRatio="none"
      className="mt-2 h-6 w-full" role="img" aria-label="Recent weekly history">
      {vals.map((v, i) => {
        const h = (v / max) * 22;
        return <rect key={i} x={i * 6} y={24 - h} width={4} height={h} rx={0.5} fill="var(--color-accent-primary-dim)" />;
      })}
    </svg>
  );
}

export default function ForecastList({ forecasts, weekly, hotspots }: ForecastListProps) {
  void hotspots; // map consumes member hotspots; list does not
  const selectedStation = useStore((s) => s.selectedStation);
  const selectStation = useStore((s) => s.selectStation);
  const sort = useStore((s) => s.forecastSort);
  const metric = useStore((s) => s.forecastMetric);

  const weeklyByName = new Map(weekly.map((w) => [w.name, w]));
  const ranked = sortForecasts(forecasts, sort, metric, weeklyByName);
  const domainMax = Math.max(1, ...ranked.map((r) => bandFor(r, metric)[1]));

  return (
    <ul className="flex flex-col divide-y divide-slate-4 overflow-y-auto">
      {ranked.map((r) => {
        const w = weeklyByName.get(r.name);
        const delta = movementDelta(r, w, metric);
        const [lo, hi] = bandFor(r, metric);
        const expected = expectedFor(r, metric);
        const selected = r.name === selectedStation;
        const deltaPct = Math.round(delta * 100);
        return (
          <li key={r.name}>
            <button
              type="button"
              onClick={() => selectStation(r.name)}
              aria-pressed={selected}
              className={[
                "flex w-full flex-col gap-1 px-3 py-2 text-left transition-colors motion-reduce:transition-none",
                selected ? "bg-slate-2" : "hover:bg-slate-1",
              ].join(" ")}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm text-text-primary">{r.name}</span>
                <span className="flex items-center gap-2 font-mono text-xs">
                  <span className={deltaPct > 0 ? "text-accent-alert" : "text-text-secondary"}>
                    {deltaPct > 0 ? "+" : ""}{deltaPct}%
                  </span>
                  <span className="text-text-primary">~{Math.round(expected)}</span>
                </span>
              </div>
              <IntervalBar lo={lo} expected={expected} hi={hi}
                lastWeek={lastWeekActual(w, metric)} domainMax={domainMax} fallback={r.fallback} />
              {selected && <Trajectory weekly={w} metric={metric} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
```

- [ ] **Step 5: Run it to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast-list.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/forecast/ForecastList.tsx web/components/forecast/HeatingUpPanel.tsx web/__tests__/forecast-list.test.tsx
git commit -m "feat(web): ForecastList (selectable rows + trajectory) + HeatingUpPanel"
```

---

### Task 10: `ForecastMap` — member hotspots at exact coords

**Files:**
- Create: `web/components/forecast/ForecastMap.tsx`
- Test: `web/__tests__/forecast-map.test.tsx`

**Interfaces:**
- Consumes: `maplibre-gl`, `@deck.gl/mapbox` `MapboxOverlay`, `@deck.gl/layers` `ScatterplotLayer`, `lib/webgl` `isWebGLAvailable`, `lib/forecast` `memberHotspots`, `useStore` (`selectedStation`), `sequentialRamp`/tokens, `Hotspot`.
- Produces: `ForecastMap({ hotspots }: { hotspots: Hotspot[] })` — own MapLibre+deck.gl instance (NOT the console `MapView`). Plots `memberHotspots(hotspots, selectedStation)` at exact `lat`/`lng`, radius scaled by `cis_100`. WebGL fallback panel like `MapView`. When `selectedStation` is null or has no members, shows the city view (no markers), never crashes.

Mirror `MapView`'s mount/fallback structure exactly (WebGL check, try/catch map init, overlay, cleanup). The DIFFERENCES: no store layer/plan coupling; the layer is a single `ScatterplotLayer` of member hotspots; an effect re-sets layers when `selectedStation` or `hotspots` change.

- [ ] **Step 1: Write the failing test**

Because jsdom has no WebGL, the test exercises the fallback path (like the repo's `webgl.test.ts` does) — assert the component renders without throwing and shows the fallback when WebGL is unavailable.

Create `web/__tests__/forecast-map.test.tsx`:
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { Hotspot } from "../lib/types";

vi.mock("../lib/webgl", () => ({ isWebGLAvailable: () => false }));

import ForecastMap from "../components/forecast/ForecastMap";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const hotspots = [
  { cell_id: "a", lat: 12.97, lng: 77.59, cis_100: 80, police_station: "Banashankari" },
] as unknown as Hotspot[];

describe("ForecastMap", () => {
  it("renders the WebGL fallback without throwing when WebGL is unavailable", () => {
    render(<ForecastMap hotspots={hotspots} />);
    expect(screen.getByText(/WebGL/i)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast-map.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `ForecastMap`**

Create `web/components/forecast/ForecastMap.tsx` (model on `MapView`; the implementer should open `web/components/map/MapView.tsx` for the exact mount/fallback idiom and reuse it):
```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MaplibreMap } from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ScatterplotLayer } from "@deck.gl/layers";
import "maplibre-gl/dist/maplibre-gl.css";

import { useStore } from "@/lib/store";
import type { Hotspot } from "@/lib/types";
import { isWebGLAvailable } from "@/lib/webgl";
import { memberHotspots } from "@/lib/forecast";
import { sequentialRamp } from "@/lib/design/tokens";

export interface ForecastMapProps {
  hotspots: Hotspot[];
}

const BASEMAP_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const BENGALURU_CENTER: [number, number] = [77.59, 12.97];
const INITIAL_ZOOM = 11;

function memberLayer(members: Hotspot[]) {
  return new ScatterplotLayer<Hotspot>({
    id: "forecast-members",
    data: members,
    getPosition: (h) => [h.lng, h.lat],
    getRadius: (h) => 40 + (h.cis_100 / 100) * 160,
    radiusUnits: "meters",
    getFillColor: (h) => [...sequentialRamp(h.cis_100 / 100), 200] as [number, number, number, number],
    getLineColor: [10, 14, 20, 255],
    lineWidthMinPixels: 1,
    stroked: true,
    pickable: false,
  });
}

export default function ForecastMap({ hotspots }: ForecastMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);

  const [webglSupported] = useState(isWebGLAvailable);
  const [mapAvailable, setMapAvailable] = useState(webglSupported);

  const selectedStation = useStore((s) => s.selectedStation);

  useEffect(() => {
    if (!webglSupported || !containerRef.current || mapRef.current) return;
    let map: MaplibreMap;
    try {
      map = new maplibregl.Map({
        container: containerRef.current, style: BASEMAP_STYLE,
        center: BENGALURU_CENTER, zoom: INITIAL_ZOOM, attributionControl: false,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "CARTO &middot; OSM" }), "bottom-right");
      const overlay = new MapboxOverlay({ interleaved: true, layers: [] });
      map.addControl(overlay);
      mapRef.current = map; overlayRef.current = overlay;
    } catch {
      mapRef.current?.remove(); mapRef.current = null; overlayRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMapAvailable(false);
      return;
    }
    return () => { map.remove(); mapRef.current = null; overlayRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-plot the selected station's member hotspots; fly to fit them.
  useEffect(() => {
    const members = memberHotspots(hotspots, selectedStation);
    overlayRef.current?.setProps({ layers: [memberLayer(members)] });
    if (mapRef.current && members.length > 0) {
      const lats = members.map((m) => m.lat), lngs = members.map((m) => m.lng);
      const bounds: [[number, number], [number, number]] = [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ];
      mapRef.current.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 600 });
    }
  }, [hotspots, selectedStation]);

  if (mapAvailable === false) {
    return (
      <div role="region" aria-label="Forecast map unavailable"
        className="absolute inset-0 flex size-full flex-col items-center justify-center gap-2 rounded-lg border border-slate-4 bg-slate-1 p-8 text-center">
        <span className="text-sm font-medium text-text-primary">This map needs WebGL.</span>
        <p className="max-w-sm text-xs leading-snug text-text-secondary">
          Enable hardware acceleration to view it. The rest of the dashboard is unaffected.
        </p>
      </div>
    );
  }

  return (
    <div className="relative size-full">
      <div ref={containerRef} role="application" aria-label="Forecast station map"
        className="absolute inset-0 size-full rounded-lg" />
    </div>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast-map.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/forecast/ForecastMap.tsx web/__tests__/forecast-map.test.tsx
git commit -m "feat(web): ForecastMap — selected station's real member hotspots (exact coords)"
```

---

### Task 11: `ForecastPage` + wire it into `PageRouter`

**Files:**
- Create: `web/components/pages/ForecastPage.tsx`
- Modify: `web/components/shell/PageRouter.tsx` (swap the `"forecast"` stub for `ForecastPage`)
- Test: `web/__tests__/forecast-page.test.tsx`

**Interfaces:**
- Consumes: `ForecastMap`, `ForecastList`, `HeatingUpPanel`, `useStore` (`forecastSort`, `setForecastSort`, `forecastMetric`, `setForecastMetric`, `selectedStation`, `selectStation`), `AppData`, `sortForecasts`.
- Produces: `ForecastPage({ data }: { data: AppData })` — the full page: header band (title + real date range + station count + count|impact + movement|volume toggles), map-left / list-right body, method-note footer. On mount, if `selectedStation` is null, default-select the top-ranked station so the map is never empty.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/forecast-page.test.tsx`:
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/forecast/ForecastMap", () => ({ default: () => <div data-testid="forecast-map" /> }));

import ForecastPage from "../components/pages/ForecastPage";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const data = {
  hotspots: [],
  stationForecast: [
    { name: "Banashankari", expected_count: 41, count_lo: 15, count_hi: 81, expected_impact: 40, impact_lo: 14, impact_hi: 79, n_weeks: 20, fallback: false },
    { name: "Kengeri", expected_count: 17, count_lo: 6, count_hi: 34, expected_impact: 23, impact_lo: 8, impact_hi: 46, n_weeks: 20, fallback: false },
  ],
  stationWeekly: [
    { name: "Banashankari", weeks: [{ week: "2023-11-06", count: 30, impact: 29 }] },
    { name: "Kengeri", weeks: [{ week: "2023-11-06", count: 15, impact: 20 }] },
  ],
  kpis: { date_start: "2023-11-10", date_end: "2024-04-08" },
} as unknown as AppData;

describe("ForecastPage", () => {
  it("shows the real date range and the honest method note, no model-quality stats", () => {
    render(<ForecastPage data={data} />);
    expect(screen.getByText(/Nov 2023/i)).toBeTruthy();
    expect(screen.getByText(/walk-forward/i)).toBeTruthy();
    expect(screen.queryByText(/R²|AUC|accuracy/i)).toBeNull();
  });

  it("default-selects the top-ranked station so the map is never empty", () => {
    render(<ForecastPage data={data} />);
    expect(useStore.getState().selectedStation).not.toBeNull();
  });

  it("toggles the metric", () => {
    render(<ForecastPage data={data} />);
    fireEvent.click(screen.getByRole("button", { name: /impact/i }));
    expect(useStore.getState().forecastMetric).toBe("impact");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast-page.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `ForecastPage`**

Create `web/components/pages/ForecastPage.tsx`:
```tsx
"use client";

import { useEffect } from "react";
import type { AppData } from "@/lib/types";
import { useStore } from "@/lib/store";
import { sortForecasts } from "@/lib/forecast";
import ForecastMap from "@/components/forecast/ForecastMap";
import ForecastList from "@/components/forecast/ForecastList";
import HeatingUpPanel from "@/components/forecast/HeatingUpPanel";

const MONTH = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function monthYear(iso: string): string {
  const [y, m] = iso.split("-");
  return `${MONTH[Number(m) - 1] ?? m} ${y}`;
}

function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md border border-slate-4 bg-slate-1 p-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} aria-pressed={o.id === value}
          className={[
            "rounded px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none",
            o.id === value ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:text-text-primary",
          ].join(" ")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export interface ForecastPageProps {
  data: AppData;
}

export default function ForecastPage({ data }: ForecastPageProps) {
  const metric = useStore((s) => s.forecastMetric);
  const setMetric = useStore((s) => s.setForecastMetric);
  const sort = useStore((s) => s.forecastSort);
  const setSort = useStore((s) => s.setForecastSort);
  const selectedStation = useStore((s) => s.selectedStation);
  const selectStation = useStore((s) => s.selectStation);

  const { stationForecast, stationWeekly, hotspots, kpis } = data;

  // Default-select the top-ranked station so the map is never empty.
  useEffect(() => {
    if (selectedStation == null && stationForecast.length > 0) {
      const weeklyByName = new Map(stationWeekly.map((w) => [w.name, w]));
      const ranked = sortForecasts(stationForecast, sort, metric, weeklyByName);
      selectStation(ranked[0].name);
    }
  }, [selectedStation, stationForecast, stationWeekly, sort, metric, selectStation]);

  return (
    <section aria-label="Forecast" className="flex h-full flex-1 flex-col overflow-hidden bg-slate-0">
      <div className="flex shrink-0 flex-col gap-2 border-b border-slate-4 px-5 py-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-base font-semibold text-text-primary">Next-week forecast</h1>
            <p className="text-xs text-text-secondary">
              Expected violations per station, with 80% prediction band ·{" "}
              {monthYear(kpis.date_start)} – {monthYear(kpis.date_end)} ·{" "}
              <span className="font-mono">{stationForecast.length}</span> stations
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Segmented label="Metric" value={metric} onChange={setMetric}
              options={[{ id: "count", label: "Count" }, { id: "impact", label: "Impact" }]} />
            <Segmented label="Sort" value={sort} onChange={setSort}
              options={[{ id: "movement", label: "Movement" }, { id: "volume", label: "Volume" }]} />
          </div>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="relative flex-1 overflow-hidden p-3">
          <ForecastMap hotspots={hotspots} />
        </div>
        <div className="flex w-[26rem] shrink-0 flex-col overflow-hidden border-l border-slate-4">
          <div className="flex-1 overflow-y-auto">
            <ForecastList forecasts={stationForecast} weekly={stationWeekly} hotspots={hotspots} />
          </div>
          <HeatingUpPanel hotspots={hotspots} />
        </div>
      </div>

      <p className="shrink-0 border-t border-slate-4 px-5 py-2 text-[11px] leading-snug text-text-muted">
        Walk-forward backtest · 80% band from held-out residuals · forecast at station
        level (per-hotspot week-ahead is noise).
      </p>
    </section>
  );
}
```

- [ ] **Step 4: Wire `PageRouter`**

In `web/components/shell/PageRouter.tsx`, add the import and replace the `"forecast"` case:
```tsx
import ForecastPage from "@/components/pages/ForecastPage";
```
```tsx
    case "forecast":
      return <ForecastPage data={data} />;
```
Remove the now-unused `void data;` line (data is consumed).

- [ ] **Step 5: Run the page + router tests**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/forecast-page.test.tsx __tests__/nav.test.tsx`
Expected: PASS. (The nav test's "renders a stub for a not-built page" uses `analytics`, still a stub — unaffected.)

- [ ] **Step 6: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/pages/ForecastPage.tsx web/components/shell/PageRouter.tsx web/__tests__/forecast-page.test.tsx
git commit -m "feat(web): ForecastPage (map + ranked interval list + heating-up) wired into router"
```

---

### Task 12: Full-suite regression + static build verification

**Files:**
- No source changes expected. Fix any fallout surfaced here.

- [ ] **Step 1: Run the entire web test suite**

Run: `cd /home/ask/strait-ai/web && npx vitest run`
Expected: all pass. If `smoke.test.tsx` (renders the whole app) fails because it asserts old three-pane structure, update it to the new frame (it should still mount; the default page is the Forecast stub→page). Investigate and fix any failure before continuing.

- [ ] **Step 2: Run the entire pipeline test suite**

Run: `cd /home/ask/strait-ai && python -m pytest -q`
Expected: all pass.

- [ ] **Step 3: Verify the static export builds**

Run: `cd /home/ask/strait-ai/web && npm run build`
Expected: build succeeds (Next static export). `npm run prebuild` runs `copy-artifacts.mjs` first, which auto-copies `station_weekly.json` and `station_forecast.json` into `public/data`. If the build fails on a type error or a missing token CSS var, fix it (read `web/app/globals.css` for the real var names) and re-run.

- [ ] **Step 4: Commit any fixes**

```bash
cd /home/ask/strait-ai
git add -A
git commit -m "test(web): regression fixes + static build verification for nav shell + forecast page"
```
(If no fixes were needed, skip the commit.)

---

## Self-Review

**1. Spec coverage:**
- §4 Architecture (Approach A frame) → Tasks 5, 6, 7. ✓
- §5 file structure → all files mapped across Tasks 1–11. ✓
- §6 Store → Task 3. ✓
- §7 Data & types → Task 2. ✓
- §8 `lib/forecast.ts` → Task 4. ✓
- §9 Forecast page (map, list, IntervalBar, trajectory, toggles, heating-up, method note, fallback) → Tasks 8, 9, 10, 11. ✓
- §10 stub pages & nav → Task 6. ✓
- §11 charts deferred (bespoke SVG) → IntervalBar/Trajectory are SVG, no bklit dep. ✓
- §12 pipeline add (`station_weekly.json`, no coord work) → Task 1. ✓
- §13 testing (pure, store, data, components, pipeline) → every task is TDD. ✓
- §3 honesty (no hero stats, real range, no fabricated geometry) → asserted in forecast-page test (no R²/AUC), AppShell test (no AUC/baseline), member-hotspot real coords. ✓

**2. Placeholder scan:** No TBD/TODO; every code step shows complete code. The one explicit deferral (`PageRouter` forecast stub in Task 6 → real page in Task 11) is intentional and sequenced, not a placeholder.

**3. Type consistency:** `StationForecast`/`StationWeekly`/`StationWeeklyPoint` defined in Task 2 and used identically in Tasks 4, 9, 11. `Page` defined in Task 3, used in Task 6. `Metric = "count"|"impact"` consistent. `sortForecasts(rows, sort, metric, weeklyByName: Map)` signature identical in Tasks 4, 9, 11. `IntervalBarProps` (Task 8) consumed exactly by ForecastList (Task 9). `heatingUp` returns `{cell_id,label,risk}` in Task 4, consumed in Task 9. `train_forecast` 3-tuple (Task 1) consumed in `run.py` (Task 1 same task). ✓

---

## Execution Handoff

Built via **superpowers:subagent-driven-development** — fresh implementer subagent per task, task review (spec + quality) after each, broad whole-branch review at the end. Branch off `main`.
