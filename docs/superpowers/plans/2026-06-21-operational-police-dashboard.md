# Operational Police Dashboard Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Strait AI web app as a purely operational, three-pane police ops console where every parking-congestion hotspot reads as a real place (address, landmark, jurisdiction) with the timing, composition, offenders, and forecast an officer needs — plus a station-grouped, time-windowed patrol plan.

**Architecture:** Two coordinated workstreams. (1) **Pipeline enrichment** adds per-cell location/timing/character/offender fields to `hotspots.json` and a new `stations.json` rollup, all derived from the permitted CSV. (2) **Web redesign** replaces the single-strip layout with a three-pane console (control-rail sidebar · tabbed working-set pane · full-size live map with a dismissible detail dossier docked over it). Pipeline ships first because every UI task depends on its fields.

**Tech Stack:** Python (pandas, scikit-learn) · Next.js 16 App Router (`output: 'export'`, static) · Tailwind v4 (CSS-first `@theme`) · MapLibre GL + deck.gl (tokenless Carto basemap) · Zustand · Vitest + jsdom · pytest.

## Global Constraints

- **Operational-only surface.** No validation/AUC/baseline/integrity-benchmark and no severity-mix/confidence "honesty" content on the dashboard. (Parked for a future landing page — do NOT build the landing page in this plan.)
- **Permitted dataset only:** `data/jan to may police violation_anonymized791b166.csv`. No external data, no geocoding API. All location legibility derives from CSV columns already present (`location`, `police_station`, `junction_name`, `vehicle_type`).
- **Static, no backend.** Python pipeline → `artifacts/*.json` → Next.js `output: 'export'`. The browser does NO ML and NO re-summation of coverage.
- **Tokenless map tiles** (Carto dark-matter): `https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json`.
- **IST conversion already done in `load.py`** (`df["hour"]`, `df["dow"]`, `df["created_ist"]` are IST). Use those columns; do not re-convert.
- **Real date range:** Nov 2023 – Apr 2024 (`date_start=2023-11-10`, `date_end=2024-04-08`). State the real range, never the filename's "jan to may".
- **Artifacts stay aggregated & small:** per-cell `repeat_offenders` ≤ 5; `vehicle_mix` top 4 + "Other"; never ship raw 298k points.
- **Coverage is demo-safe:** the displayed coverage % comes only from the precomputed `coverage.json` curve via `coverageAtK` — never re-summed in the browser.
- **Design system is the source of truth:** `web/app/globals.css` `@theme` + `web/lib/design/tokens.ts`. Structural redesign, not a re-skin. Every UI task uses the **impeccable** and **design-for-ai** skills for the visual layer.
- **Plate anonymisation:** `vehicle_number` is already anonymised in the source; display as-is (do not re-mask, do not claim to mask).
- **Branch:** work continues on `feat/web-app`.

---

## File Structure

**Pipeline (Python):**
- `pipeline/locate.py` — **new.** Per-cell location derivation: `address`, `area`, `nearest_junction`, `police_station`, `context_tags`.
- `pipeline/profile.py` — **new.** Per-cell timing + character + composition: `hour_profile`, `day_profile`, `best_window`, `worst_day`, `dominant_pattern`, `vehicle_mix`, `repeat_offenders` (per cell).
- `pipeline/stations.py` — **new.** `stations.json` rollup from enriched hotspots + raw df.
- `pipeline/hotspots.py` — **modify.** Call `locate` + `profile` enrichers; merge their columns onto the hotspot frame.
- `pipeline/export.py` — **modify.** Write `stations.json`.
- `pipeline/run.py` — **modify.** Wire `stations.build_stations` + pass to `export`.
- `tests/test_locate.py`, `tests/test_profile.py`, `tests/test_stations.py` — **new.**

**Web (TypeScript/React):**
- `web/lib/types.ts` — **modify.** Extend `Hotspot`; add `Station`, `VehicleMixEntry`, `CellOffender`; add `stations` to `AppData`.
- `web/lib/data.ts` — **modify.** Load `stations.json`.
- `web/lib/store.ts` — **rewrite.** Operational store: `activeTab`, `stationFilter`, `sort`, `criticalOnly`, `repeatOnly`, `activeLayer` (new values), `selectedCellId`, `planMode`, `planK`.
- `web/lib/format.ts` — **new.** Shared display helpers (address cleanup display, hour label, pattern label).
- `web/lib/select.ts` — **new.** Pure selectors: `visibleHotspots`, `sortHotspots`.
- `web/components/map/layers.ts` — **rewrite.** Operational layers: `impact`, `forecast`, `enforcement` + plan highlight.
- `web/components/map/MapView.tsx` — **modify.** Use new layer set + new store fields; keep WebGL fallback.
- `web/components/shell/AppShell.tsx` — **rewrite** (moved from `web/components/AppShell.tsx`). Three-pane console.
- `web/components/shell/Header.tsx` — **new.** Thin operational city-pulse strip.
- `web/components/shell/Sidebar.tsx` — **new.** Control rail.
- `web/components/panes/WorklistTab.tsx`, `WorklistRow.tsx`, `StationsTab.tsx`, `OffendersTab.tsx`, `MiddlePane.tsx` — **new.**
- `web/components/dossier/Dossier.tsx` + subsections — **new.** Replaces `Scorecard.tsx`.
- `web/components/patrol/PatrolPlan.tsx` — **new.**
- **Delete:** `web/components/panels/Scorecard.tsx`, `ValidationPanel.tsx`, `IntegrityBadge.tsx`, `CoveragePanel.tsx`, `KpiStrip.tsx`, `web/components/tour/*`, `web/components/AppShell.tsx`, and their tests.

---

## TASK GRAPH (dependency order)

1. Pipeline: `locate.py` (location fields)
2. Pipeline: `profile.py` (timing/character/composition fields)
3. Pipeline: wire enrichers into `hotspots.py` + run pipeline
4. Pipeline: `stations.py` + export + run wiring
5. Web: types + data loader + store
6. Web: selectors + format helpers
7. Web: operational map layers
8. Web: three-pane shell (Header + Sidebar + AppShell) — **impeccable**
9. Web: Worklist tab + row — **impeccable**
10. Web: Stations + Offenders tabs — **impeccable**
11. Web: Detail dossier — **impeccable**
12. Web: Patrol-plan mode — **impeccable**
13. Web: impeccable `critique → polish` pass + cleanup of removed components

---

### Task 1: Pipeline — per-cell location derivation (`locate.py`)

**Files:**
- Create: `pipeline/locate.py`
- Test: `tests/test_locate.py`

**Interfaces:**
- Consumes: a working df with columns `cell_id`, `location`, `police_station`, `junction_name` (all present after `load` + `assign_cells`).
- Produces: `locate.cell_locations(df: pd.DataFrame) -> pd.DataFrame` with one row per `cell_id` and columns: `cell_id` (str), `address` (str), `area` (str), `nearest_junction` (str | None), `police_station` (str), `context_tags` (list[str]).

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_locate.py
import pandas as pd
from pipeline import locate


def _df():
    return pd.DataFrame({
        "cell_id": ["a", "a", "a", "b"],
        "location": [
            "18th Main Road, Block 2, Koramangala, Bengaluru, Karnataka. Pin-560068 (India)",
            "18th Main Road, Block 2, Koramangala, Bengaluru, Karnataka. Pin-560068 (India)",
            "5th Cross, Koramangala, Bengaluru, Karnataka, 560034, India",
            "MG Road Metro Station, Bengaluru, Karnataka. Pin-560001 (India)",
        ],
        "police_station": ["Madiwala", "Madiwala", "Madiwala", "Shivajinagar"],
        "junction_name": ["No Junction", "BTP044 - Sagar Theatre Junction",
                          "BTP044 - Sagar Theatre Junction", "No Junction"],
    })


def test_one_row_per_cell():
    out = locate.cell_locations(_df())
    assert set(out["cell_id"]) == {"a", "b"}
    assert len(out) == 2


def test_address_is_most_frequent_cleaned():
    out = locate.cell_locations(_df()).set_index("cell_id")
    # most frequent raw location for cell a, with the trailing
    # "Bengaluru, Karnataka ... Pin/India" boilerplate stripped
    assert out.loc["a", "address"] == "18th Main Road, Block 2, Koramangala"


def test_area_is_locality_token():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert out.loc["a", "area"] == "Koramangala"


def test_nearest_junction_skips_no_junction():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert out.loc["a", "nearest_junction"] == "Sagar Theatre Junction"
    assert out.loc["b", "nearest_junction"] is None


def test_police_station_is_dominant():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert out.loc["a", "police_station"] == "Madiwala"


def test_context_tags_detect_metro():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert "Metro" in out.loc["b", "context_tags"]
    assert out.loc["a", "context_tags"] == []
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_locate.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'pipeline.locate'`.

- [ ] **Step 3: Write the implementation**

```python
# pipeline/locate.py
import re

import pandas as pd

# Trailing administrative boilerplate to strip from a raw `location` string.
# We keep road + locality and drop everything from the city/state/pin tail on.
_CITY_TAIL = re.compile(
    r",?\s*(Bengaluru|Bangalore)\b.*$",
    flags=re.IGNORECASE,
)
# Junction names look like "BTP044 - Sagar Theatre Junction"; keep the label.
_JUNCTION_CODE = re.compile(r"^\s*BTP\d+\s*-\s*", flags=re.IGNORECASE)

# Coarse cause tags matched against location/junction text. Tie hotspots to the
# causes named in the problem statement (commercial, transit, events).
_CONTEXT_PATTERNS = {
    "Metro": r"\bmetro\b",
    "Market": r"\bmarket\b",
    "Mall": r"\bmall\b",
    "Hospital": r"\bhospital\b",
    "Tech Park": r"\b(tech\s*park|itpl|electronic\s*city)\b",
    "Bus Stand": r"\b(bus\s*stand|bus\s*stop|bmtc|depot)\b",
    "School": r"\b(school|college|institute)\b",
    "Temple": r"\b(temple|mosque|church)\b",
}

NO_JUNCTION = "No Junction"


def clean_address(raw: str) -> str:
    """Drop the city/state/pin/India tail, keep road + locality."""
    if not isinstance(raw, str) or not raw.strip():
        return ""
    return _CITY_TAIL.sub("", raw).strip().rstrip(",").strip()


def locality_token(cleaned: str) -> str:
    """Last comma-separated token of a cleaned address = the locality."""
    if not cleaned:
        return ""
    parts = [p.strip() for p in cleaned.split(",") if p.strip()]
    return parts[-1] if parts else ""


def clean_junction(raw: str) -> str:
    return _JUNCTION_CODE.sub("", str(raw)).strip()


def _context_tags(text: str) -> list:
    low = text.lower()
    return [tag for tag, pat in _CONTEXT_PATTERNS.items() if re.search(pat, low)]


def _mode_str(series: pd.Series) -> str:
    s = series.dropna().astype(str)
    s = s[s.str.strip() != ""]
    if s.empty:
        return ""
    return s.value_counts().idxmax()


def cell_locations(df: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for cell_id, g in df.groupby("cell_id"):
        raw_addr = _mode_str(g["location"])
        cleaned = clean_address(raw_addr)
        named = g["junction_name"].astype(str)
        named = named[named.str.strip() != NO_JUNCTION]
        nearest = clean_junction(_mode_str(named)) if not named.empty else None
        nearest = nearest or None
        tag_source = " ".join([raw_addr, *g["junction_name"].dropna().astype(str).tolist()])
        rows.append({
            "cell_id": cell_id,
            "address": cleaned,
            "area": locality_token(cleaned),
            "nearest_junction": nearest,
            "police_station": _mode_str(g["police_station"]),
            "context_tags": _context_tags(tag_source),
        })
    return pd.DataFrame(rows)
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_locate.py -v`
Expected: PASS (6 passed).

- [ ] **Step 5: Commit**

```bash
git add pipeline/locate.py tests/test_locate.py
git commit -m "feat(pipeline): per-cell location derivation (address, area, junction, station, tags)"
```

---

### Task 2: Pipeline — per-cell timing / character / composition (`profile.py`)

**Files:**
- Create: `pipeline/profile.py`
- Test: `tests/test_profile.py`

**Interfaces:**
- Consumes: a working df with columns `cell_id`, `hour` (IST int 0–23), `is_weekend` (bool), `vehicle_type` (str), `vehicle_number` (str), `sev_vehicle` (float), `incident_impact` (float). All present after `load` + `enrich` + `assign_cells`.
- Produces: `profile.cell_profiles(df: pd.DataFrame) -> pd.DataFrame` with one row per `cell_id` and columns: `hour_profile` (list[int] length 24), `day_profile` (dict `{"weekday": int, "weekend": int}`), `best_window` (str e.g. `"09:00–11:00"`), `worst_day` (str), `dominant_pattern` (str), `vehicle_mix` (list of `{"type": str, "count": int}`, top 4 + "Other"), `repeat_offenders` (list of `{"vehicle_number": str, "vehicle_type": str, "count": int}`, top 5).

**Constants used:** `config.REPEAT_OFFENDER_MIN` (3), `config.HEAVY_VEHICLE_THRESHOLD` (2.0).

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_profile.py
import pandas as pd
from pipeline import profile


def _df():
    # cell "a": busy at 9-10am on weekdays, mostly scooters, one repeat plate
    rows = []
    for h in (9, 9, 9, 10, 10):
        rows.append({"cell_id": "a", "hour": h, "is_weekend": False,
                     "vehicle_type": "SCOOTER", "vehicle_number": "P1",
                     "sev_vehicle": 1.0, "incident_impact": 1.0})
    rows.append({"cell_id": "a", "hour": 9, "is_weekend": False,
                 "vehicle_type": "CAR", "vehicle_number": "P1",
                 "sev_vehicle": 1.5, "incident_impact": 1.5})
    rows.append({"cell_id": "a", "hour": 9, "is_weekend": False,
                 "vehicle_type": "CAR", "vehicle_number": "P1",
                 "sev_vehicle": 1.5, "incident_impact": 1.5})
    # one heavy-vehicle cell "b" with low volume
    rows.append({"cell_id": "b", "hour": 18, "is_weekend": True,
                 "vehicle_type": "LGV", "vehicle_number": "Q9",
                 "sev_vehicle": 3.0, "incident_impact": 6.0})
    return pd.DataFrame(rows)


def test_one_row_per_cell():
    out = profile.cell_profiles(_df())
    assert set(out["cell_id"]) == {"a", "b"}


def test_hour_profile_length_and_counts():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    hp = out.loc["a", "hour_profile"]
    assert len(hp) == 24
    assert hp[9] == 5  # five rows at hour 9 in cell a
    assert hp[10] == 2


def test_best_window_covers_peak():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    assert out.loc["a", "best_window"] == "09:00–11:00"


def test_day_profile_split():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    assert out.loc["a", "day_profile"] == {"weekday": 7, "weekend": 0}
    assert out.loc["b", "day_profile"] == {"weekday": 0, "weekend": 1}


def test_vehicle_mix_top_with_other():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    mix = out.loc["a", "vehicle_mix"]
    types = [m["type"] for m in mix]
    assert types[0] == "SCOOTER"  # 5 scooters > 2 cars
    assert {"type": "CAR", "count": 2} in mix


def test_repeat_offenders_per_cell():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    ro = out.loc["a", "repeat_offenders"]
    assert ro[0]["vehicle_number"] == "P1"
    assert ro[0]["count"] == 7
    # cell b has no plate seen >= REPEAT_OFFENDER_MIN times
    assert out.loc["b", "repeat_offenders"] == []


def test_dominant_pattern_heavy_vs_volume():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    assert out.loc["b", "dominant_pattern"] == "lower-volume, heavy-vehicle severity"
    assert out.loc["a", "dominant_pattern"] in (
        "high-volume, lighter severity", "balanced")
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_profile.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'pipeline.profile'`.

- [ ] **Step 3: Write the implementation**

```python
# pipeline/profile.py
import pandas as pd

from pipeline import config

_DAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday",
               "Friday", "Saturday", "Sunday"]
_WINDOW_HOURS = 2  # width of the recommended patrol window


def _hour_profile(hours: pd.Series) -> list:
    counts = [0] * 24
    for h, c in hours.value_counts().items():
        hi = int(h)
        if 0 <= hi < 24:
            counts[hi] = int(c)
    return counts


def _best_window(hour_profile: list) -> str:
    """Busiest contiguous _WINDOW_HOURS-wide band, as 'HH:00–HH:00'."""
    if not any(hour_profile):
        return ""
    best_start, best_sum = 0, -1
    for start in range(24):
        total = sum(hour_profile[(start + i) % 24] for i in range(_WINDOW_HOURS))
        if total > best_sum:
            best_sum, best_start = total, start
    end = (best_start + _WINDOW_HOURS) % 24
    return f"{best_start:02d}:00–{end:02d}:00"


def _vehicle_mix(types: pd.Series, top: int = 4) -> list:
    vc = types.astype(str).str.upper().value_counts()
    head = vc.head(top)
    mix = [{"type": t, "count": int(c)} for t, c in head.items()]
    other = int(vc.iloc[top:].sum())
    if other > 0:
        mix.append({"type": "Other", "count": other})
    return mix


def _repeat_offenders(g: pd.DataFrame, top: int = 5) -> list:
    counts = g.groupby("vehicle_number").size()
    counts = counts[counts >= config.REPEAT_OFFENDER_MIN].sort_values(ascending=False)
    vtype = g.groupby("vehicle_number")["vehicle_type"].first()
    out = []
    for plate, c in counts.head(top).items():
        out.append({"vehicle_number": str(plate),
                    "vehicle_type": str(vtype.get(plate, "")).upper(),
                    "count": int(c)})
    return out


def _dominant_pattern(volume: int, heavy_share: float, median_volume: float) -> str:
    heavy = heavy_share >= 0.5
    high_vol = volume >= median_volume
    if heavy and not high_vol:
        return "lower-volume, heavy-vehicle severity"
    if high_vol and not heavy:
        return "high-volume, lighter severity"
    if heavy and high_vol:
        return "high-volume, heavy-vehicle severity"
    return "balanced"


def cell_profiles(df: pd.DataFrame) -> pd.DataFrame:
    # per-cell volume (row count) for the high/low-volume split
    cell_volume = df.groupby("cell_id").size()
    median_volume = float(cell_volume.median()) if len(cell_volume) else 0.0
    rows = []
    for cell_id, g in df.groupby("cell_id"):
        hp = _hour_profile(g["hour"])
        weekday = int((~g["is_weekend"]).sum())
        weekend = int(g["is_weekend"].sum())
        dow_counts = g["created_ist"].dt.dayofweek.value_counts() \
            if "created_ist" in g.columns else g["hour"].value_counts()
        # worst day-of-week from is_weekend-aware dow if present, else fallback
        if "created_ist" in g.columns:
            worst_idx = int(g["created_ist"].dt.dayofweek.value_counts().idxmax())
            worst_day = _DAY_LABELS[worst_idx]
        else:
            worst_day = "Weekend" if weekend > weekday else "Weekday"
        heavy_share = float((g["sev_vehicle"] >= config.HEAVY_VEHICLE_THRESHOLD).mean())
        rows.append({
            "cell_id": cell_id,
            "hour_profile": hp,
            "day_profile": {"weekday": weekday, "weekend": weekend},
            "best_window": _best_window(hp),
            "worst_day": worst_day,
            "dominant_pattern": _dominant_pattern(
                int(cell_volume.loc[cell_id]), heavy_share, median_volume),
            "vehicle_mix": _vehicle_mix(g["vehicle_type"]),
            "repeat_offenders": _repeat_offenders(g),
        })
    return pd.DataFrame(rows)
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_profile.py -v`
Expected: PASS (7 passed).

> NOTE: the test fixture has no `created_ist` column, so `worst_day` uses the fallback branch — the tests don't assert `worst_day`, which is correct (real runs have `created_ist`). The `dominant_pattern` test asserts cell "b" is heavy/low-volume and cell "a" is non-heavy.

- [ ] **Step 5: Commit**

```bash
git add pipeline/profile.py tests/test_profile.py
git commit -m "feat(pipeline): per-cell timing/character/composition profiles"
```

---

### Task 3: Pipeline — wire location + profile enrichers into hotspots

**Files:**
- Modify: `pipeline/hotspots.py` (add merge of `locate.cell_locations` + `profile.cell_profiles`)
- Test: `tests/test_hotspots.py` (add assertions for the new columns)

**Interfaces:**
- Consumes: `locate.cell_locations(df)`, `profile.cell_profiles(df)` from Tasks 1–2.
- Produces: `hotspots.aggregate_hotspots(df)` now also returns columns `address, area, nearest_junction, police_station, context_tags, hour_profile, day_profile, best_window, worst_day, dominant_pattern, vehicle_mix, repeat_offenders`.

- [ ] **Step 1: Write the failing test**

```python
# add to tests/test_hotspots.py
def test_aggregate_includes_location_and_profile(sample_enriched_df):
    out = hotspots.aggregate_hotspots(sample_enriched_df)
    for col in ["address", "area", "nearest_junction", "police_station",
                "context_tags", "hour_profile", "day_profile", "best_window",
                "worst_day", "dominant_pattern", "vehicle_mix", "repeat_offenders"]:
        assert col in out.columns
```

> If `sample_enriched_df` does not exist in `tests/test_hotspots.py`, build it inline by calling `load`/`enrich`/`assign_cells` on a tiny DataFrame, or reuse the existing fixture the file already uses for `aggregate_hotspots` tests — check the top of `tests/test_hotspots.py` for the fixture name and use it.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_hotspots.py::test_aggregate_includes_location_and_profile -v`
Expected: FAIL — the new columns are absent.

- [ ] **Step 3: Modify `aggregate_hotspots` to merge the enrichers**

In `pipeline/hotspots.py`, add the imports and merge. Change the import line and the end of `aggregate_hotspots`:

```python
# at top of pipeline/hotspots.py, alongside existing imports
from pipeline import config, locate, profile
```

Replace the final `return` of `aggregate_hotspots`:

```python
    out["top_subtypes"] = out["cell_id"].map(subt).apply(lambda x: x if isinstance(x, list) else [])
    out = out.drop(columns=["_peak", "_junc", "_heavy", "_repeat"])
    out = out.merge(locate.cell_locations(df), on="cell_id", how="left")
    out = out.merge(profile.cell_profiles(df), on="cell_id", how="left")
    return out
```

> Note: keep the existing `from pipeline import config` usage — just extend it to `from pipeline import config, locate, profile` and delete the old single-import line.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_hotspots.py -v`
Expected: PASS (all hotspot tests, including the new one).

- [ ] **Step 5: Run the full pipeline to regenerate artifacts**

Run: `cd /home/ask/strait-ai && python -m pipeline.run`
Expected: prints `rows=... hotspots=...`; `artifacts/hotspots.json` now contains the new fields. Verify:

Run: `cd /home/ask/strait-ai && python -c "import json;h=json.load(open('artifacts/hotspots.json'))[0];print([k for k in ('address','area','police_station','hour_profile','best_window','dominant_pattern','vehicle_mix','repeat_offenders') if k in h])"`
Expected: prints the full list of keys.

- [ ] **Step 6: Commit**

```bash
git add pipeline/hotspots.py tests/test_hotspots.py
git commit -m "feat(pipeline): merge location + profile fields onto hotspots"
```

---

### Task 4: Pipeline — `stations.json` rollup

**Files:**
- Create: `pipeline/stations.py`
- Modify: `pipeline/export.py` (write `stations.json`), `pipeline/run.py` (build + pass stations)
- Test: `tests/test_stations.py`

**Interfaces:**
- Consumes: the enriched hotspot frame from Task 3 (has `police_station`, `cis_raw`, `is_critical`, `volume`, `cell_id`).
- Produces: `stations.build_stations(hot: pd.DataFrame) -> list[dict]`, each `{name, total_impact, n_hotspots, n_critical, total_violations, peak_hour, top_hotspot_cell_ids}`. `export.write_artifacts(...)` gains a `stations=None` kwarg writing `stations.json`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_stations.py
import pandas as pd
from pipeline import stations


def _hot():
    return pd.DataFrame({
        "cell_id": ["a", "b", "c"],
        "police_station": ["Madiwala", "Madiwala", "Shivajinagar"],
        "cis_raw": [100.0, 50.0, 30.0],
        "cis_100": [99.0, 80.0, 60.0],
        "volume": [200, 100, 40],
        "is_critical": [True, False, True],
        "hour_profile": [[0]*9 + [5] + [0]*14, [0]*9 + [3] + [0]*14, [0]*18 + [2] + [0]*5],
    })


def test_one_row_per_station():
    out = stations.build_stations(_hot())
    names = {s["name"] for s in out}
    assert names == {"Madiwala", "Shivajinagar"}


def test_rollup_sums_and_counts():
    out = {s["name"]: s for s in stations.build_stations(_hot())}
    m = out["Madiwala"]
    assert m["n_hotspots"] == 2
    assert m["n_critical"] == 1
    assert m["total_violations"] == 300
    assert round(m["total_impact"], 1) == 150.0


def test_sorted_by_impact_desc():
    out = stations.build_stations(_hot())
    impacts = [s["total_impact"] for s in out]
    assert impacts == sorted(impacts, reverse=True)


def test_top_hotspot_cell_ids_ranked():
    out = {s["name"]: s for s in stations.build_stations(_hot())}
    assert out["Madiwala"]["top_hotspot_cell_ids"][0] == "a"  # higher cis_100


def test_peak_hour_from_aggregated_profile():
    out = {s["name"]: s for s in stations.build_stations(_hot())}
    assert out["Madiwala"]["peak_hour"] == 9  # both cells peak at hour 9
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_stations.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'pipeline.stations'`.

- [ ] **Step 3: Write the implementation**

```python
# pipeline/stations.py
import pandas as pd

_TOP_CELLS = 10


def build_stations(hot: pd.DataFrame) -> list:
    rows = []
    for name, g in hot.groupby("police_station"):
        if not isinstance(name, str) or not name.strip():
            continue
        agg_hours = [0] * 24
        for hp in g["hour_profile"]:
            if isinstance(hp, list) and len(hp) == 24:
                for i in range(24):
                    agg_hours[i] += int(hp[i])
        peak_hour = int(max(range(24), key=lambda i: agg_hours[i])) if any(agg_hours) else 0
        ranked = g.sort_values("cis_100", ascending=False)["cell_id"].head(_TOP_CELLS).tolist()
        rows.append({
            "name": name,
            "total_impact": float(g["cis_raw"].sum()),
            "n_hotspots": int(len(g)),
            "n_critical": int(g["is_critical"].sum()),
            "total_violations": int(g["volume"].sum()),
            "peak_hour": peak_hour,
            "top_hotspot_cell_ids": ranked,
        })
    rows.sort(key=lambda s: s["total_impact"], reverse=True)
    return rows
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_stations.py -v`
Expected: PASS (5 passed).

- [ ] **Step 5: Wire into export + run**

In `pipeline/export.py`, change the signature and add the file:

```python
def write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta,
                    validation=None, coverage=None, stations=None) -> list:
```

Inside, after the `files = {...}` dict and the existing `if coverage is not None:` block, add:

```python
    if stations is not None:
        files["stations.json"] = stations
```

In `pipeline/run.py`, add `stations` to the import tuple and build + pass it. Change the import block to include `stations` (alphabetical: after `priority`), then after `cov = coverage.coverage_curve(hot)`:

```python
    sta = stations.build_stations(hot)
```

and update the export call:

```python
    paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta,
                                   validation=val, coverage=cov, stations=sta)
```

- [ ] **Step 6: Run the pipeline + the run smoke test**

Run: `cd /home/ask/strait-ai && python -m pipeline.run && python -m pytest tests/test_run.py tests/test_export.py -v`
Expected: pipeline prints summary; `artifacts/stations.json` exists; tests pass.

Run: `cd /home/ask/strait-ai && python -c "import json;s=json.load(open('artifacts/stations.json'));print(len(s),'stations',s[0]['name'],s[0]['n_hotspots'])"`
Expected: prints station count and the top station.

- [ ] **Step 7: Commit**

```bash
git add pipeline/stations.py pipeline/export.py pipeline/run.py tests/test_stations.py
git commit -m "feat(pipeline): per-station rollup artifact (stations.json)"
```

---

### Task 5: Web — types, data loader, store

**Files:**
- Modify: `web/lib/types.ts`, `web/lib/data.ts`
- Rewrite: `web/lib/store.ts`
- Test: `web/__tests__/store.test.ts` (rewrite), `web/__tests__/types-data.test.ts` (new, optional smoke)

**Interfaces:**
- Produces (types): extended `Hotspot`, new `Station`, `VehicleMixEntry`, `CellOffender`, `DayProfile`; `AppData.stations: Station[]`.
- Produces (store): `useStore` with `activeTab`, `stationFilter`, `sort`, `criticalOnly`, `repeatOnly`, `activeLayer`, `selectedCellId`, `planMode`, `planK` + setters.

- [ ] **Step 1: Write the failing store test**

```typescript
// web/__tests__/store.test.ts  (replace file)
import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "../lib/store";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("store", () => {
  it("has operational defaults", () => {
    const s = useStore.getState();
    expect(s.activeTab).toBe("hotspots");
    expect(s.stationFilter).toBeNull();
    expect(s.sort).toBe("impact");
    expect(s.activeLayer).toBe("impact");
    expect(s.planMode).toBe(false);
    expect(s.planK).toBe(20);
    expect(s.selectedCellId).toBeNull();
  });

  it("setStation also switches the active tab back to hotspots", () => {
    useStore.getState().setTab("stations");
    useStore.getState().setStation("Madiwala");
    expect(useStore.getState().stationFilter).toBe("Madiwala");
    expect(useStore.getState().activeTab).toBe("hotspots");
  });

  it("enterPlan sets planMode true and selectCell clears on null", () => {
    useStore.getState().enterPlan();
    expect(useStore.getState().planMode).toBe(true);
    useStore.getState().selectCell("a");
    expect(useStore.getState().selectedCellId).toBe("a");
    useStore.getState().selectCell(null);
    expect(useStore.getState().selectedCellId).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts`
Expected: FAIL (new fields/actions don't exist).

- [ ] **Step 3: Rewrite the store**

```typescript
// web/lib/store.ts
import { create } from "zustand";

export type Tab = "hotspots" | "stations" | "offenders";
export type SortKey = "impact" | "volume" | "worsening" | "forecast";
export type Layer = "impact" | "forecast" | "enforcement";

interface StoreState {
  activeTab: Tab;
  stationFilter: string | null;
  sort: SortKey;
  criticalOnly: boolean;
  repeatOnly: boolean;
  activeLayer: Layer;
  selectedCellId: string | null;
  planMode: boolean;
  planK: number;
  setTab: (tab: Tab) => void;
  setStation: (name: string | null) => void;
  setSort: (sort: SortKey) => void;
  setCriticalOnly: (v: boolean) => void;
  setRepeatOnly: (v: boolean) => void;
  setLayer: (layer: Layer) => void;
  selectCell: (id: string | null) => void;
  enterPlan: () => void;
  exitPlan: () => void;
  setPlanK: (k: number) => void;
}

export const useStore = create<StoreState>((set) => ({
  activeTab: "hotspots",
  stationFilter: null,
  sort: "impact",
  criticalOnly: false,
  repeatOnly: false,
  activeLayer: "impact",
  selectedCellId: null,
  planMode: false,
  planK: 20,
  setTab: (activeTab) => set({ activeTab }),
  // selecting a station scopes the worklist, so jump back to the worklist tab
  setStation: (stationFilter) => set({ stationFilter, activeTab: "hotspots" }),
  setSort: (sort) => set({ sort }),
  setCriticalOnly: (criticalOnly) => set({ criticalOnly }),
  setRepeatOnly: (repeatOnly) => set({ repeatOnly }),
  setLayer: (activeLayer) => set({ activeLayer }),
  selectCell: (selectedCellId) => set({ selectedCellId }),
  enterPlan: () => set({ planMode: true }),
  exitPlan: () => set({ planMode: false }),
  setPlanK: (planK) => set({ planK }),
}));
```

- [ ] **Step 4: Extend types**

In `web/lib/types.ts`, add these and extend `Hotspot` + `AppData`:

```typescript
export interface VehicleMixEntry { type: string; count: number; }
export interface CellOffender { vehicle_number: string; vehicle_type: string; count: number; }
export interface DayProfile { weekday: number; weekend: number; }

export interface Station {
  name: string; total_impact: number; n_hotspots: number; n_critical: number;
  total_violations: number; peak_hour: number; top_hotspot_cell_ids: string[];
}
```

Add to the `Hotspot` interface (append fields):

```typescript
  address: string; area: string; nearest_junction: string | null; police_station: string;
  context_tags: string[];
  hour_profile: number[]; day_profile: DayProfile; best_window: string; worst_day: string;
  dominant_pattern: string; vehicle_mix: VehicleMixEntry[]; repeat_offenders: CellOffender[];
```

Add to `AppData`:

```typescript
  stations: Station[];
```

- [ ] **Step 5: Load stations in the data loader**

In `web/lib/data.ts`, find where the other artifacts are fetched and add `stations.json`. Read the file first to match its exact pattern, then add a `stations` fetch alongside `hotspots`/`coverage`/etc. and include `stations` in the returned `AppData`. (The loader is injectable/network-free per the existing tests — follow that shape.)

- [ ] **Step 6: Run store + existing data tests**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add web/lib/types.ts web/lib/data.ts web/lib/store.ts web/__tests__/store.test.ts
git commit -m "feat(web): operational store + station/profile types + stations loader"
```

---

### Task 6: Web — selectors + format helpers

**Files:**
- Create: `web/lib/select.ts`, `web/lib/format.ts`
- Test: `web/__tests__/select.test.ts`

**Interfaces:**
- Produces: `visibleHotspots(hotspots, { stationFilter, criticalOnly, repeatOnly }): Hotspot[]`; `sortHotspots(hotspots, sort: SortKey): Hotspot[]` (non-mutating); `hourLabel(h: number): string`; `placeLine(h: Hotspot): string`.

- [ ] **Step 1: Write the failing tests**

```typescript
// web/__tests__/select.test.ts
import { describe, it, expect } from "vitest";
import { visibleHotspots, sortHotspots } from "../lib/select";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "x", lat: 0, lng: 0, volume: 0, cis_raw: 0, cis_100: 0,
    is_critical: false, priority: 0, peak_share: 0, junction_share: 0,
    heavy_share: 0, repeat_share: 0, top_subtypes: [], risk_next_week: 0,
    weekly_forecast: 0, dow_profile: [], forecast_daily: [], anomaly_flag: false,
    anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "", area: "", nearest_junction: null, police_station: "PS",
    context_tags: [], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "", worst_day: "", dominant_pattern: "", vehicle_mix: [],
    repeat_offenders: [], ...p,
  };
}

describe("visibleHotspots", () => {
  it("filters by station, critical, and repeat offenders", () => {
    const data = [
      h({ cell_id: "a", police_station: "Madiwala", is_critical: true, repeat_offenders: [{ vehicle_number: "P", vehicle_type: "CAR", count: 3 }] }),
      h({ cell_id: "b", police_station: "Madiwala", is_critical: false }),
      h({ cell_id: "c", police_station: "Other", is_critical: true }),
    ];
    expect(visibleHotspots(data, { stationFilter: "Madiwala", criticalOnly: false, repeatOnly: false }).map((x) => x.cell_id)).toEqual(["a", "b"]);
    expect(visibleHotspots(data, { stationFilter: null, criticalOnly: true, repeatOnly: false }).map((x) => x.cell_id)).toEqual(["a", "c"]);
    expect(visibleHotspots(data, { stationFilter: null, criticalOnly: false, repeatOnly: true }).map((x) => x.cell_id)).toEqual(["a"]);
  });
});

describe("sortHotspots", () => {
  const data = [
    h({ cell_id: "a", cis_100: 10, volume: 5, risk_next_week: 0.1, anomaly_score: 0.9 }),
    h({ cell_id: "b", cis_100: 90, volume: 1, risk_next_week: 0.9, anomaly_score: 0.1 }),
  ];
  it("does not mutate and sorts by key", () => {
    const copy = [...data];
    expect(sortHotspots(data, "impact").map((x) => x.cell_id)).toEqual(["b", "a"]);
    expect(sortHotspots(data, "volume").map((x) => x.cell_id)).toEqual(["a", "b"]);
    expect(sortHotspots(data, "worsening").map((x) => x.cell_id)).toEqual(["a", "b"]);
    expect(sortHotspots(data, "forecast").map((x) => x.cell_id)).toEqual(["b", "a"]);
    expect(data).toEqual(copy);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/select.test.ts`
Expected: FAIL (`select.ts` missing).

- [ ] **Step 3: Implement the selectors + format helpers**

```typescript
// web/lib/select.ts
import type { Hotspot } from "./types";
import type { SortKey } from "./store";

export interface VisibleFilters {
  stationFilter: string | null;
  criticalOnly: boolean;
  repeatOnly: boolean;
}

export function visibleHotspots(hotspots: Hotspot[], f: VisibleFilters): Hotspot[] {
  return hotspots.filter((h) => {
    if (f.stationFilter && h.police_station !== f.stationFilter) return false;
    if (f.criticalOnly && !h.is_critical) return false;
    if (f.repeatOnly && h.repeat_offenders.length === 0) return false;
    return true;
  });
}

const KEY: Record<SortKey, (h: Hotspot) => number> = {
  impact: (h) => h.cis_100,
  volume: (h) => h.volume,
  worsening: (h) => h.anomaly_score,
  forecast: (h) => h.risk_next_week,
};

export function sortHotspots(hotspots: Hotspot[], sort: SortKey): Hotspot[] {
  const f = KEY[sort];
  return hotspots.slice().sort((a, b) => f(b) - f(a));
}
```

```typescript
// web/lib/format.ts
import type { Hotspot } from "./types";

/** "09:00" for hour 9. */
export function hourLabel(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

/** The address + nearest-junction one-liner for a worklist row. */
export function placeLine(h: Hotspot): string {
  const parts = [h.address || h.area || `Near ${h.lat},${h.lng}`];
  if (h.nearest_junction) parts.push(`near ${h.nearest_junction}`);
  return parts.join(" · ");
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/select.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/select.ts web/lib/format.ts web/__tests__/select.test.ts
git commit -m "feat(web): hotspot filter/sort selectors + display formatters"
```

---

### Task 7: Web — operational map layers

**Files:**
- Rewrite: `web/components/map/layers.ts`
- Modify: `web/components/map/MapView.tsx` (use new store fields)
- Test: `web/__tests__/layers.test.ts` (rewrite)

**Interfaces:**
- Consumes: `Layer` type from store (`"impact" | "forecast" | "enforcement"`), `Hotspot[]`, `planMode`/`planK`.
- Produces: `buildLayers(hotspots: Hotspot[], activeLayer: Layer, plan?: { active: boolean; k: number }): DeckLayer[]`.

- [ ] **Step 1: Write the failing test**

```typescript
// web/__tests__/layers.test.ts (replace)
import { describe, it, expect } from "vitest";
import { buildLayers } from "../components/map/layers";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return { cell_id: "x", lat: 12.9, lng: 77.6, volume: 10, cis_raw: 1, cis_100: 50,
    is_critical: false, priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0,
    repeat_share: 0, top_subtypes: [], risk_next_week: 0.5, weekly_forecast: 0,
    dow_profile: [], forecast_daily: [], anomaly_flag: false, anomaly_score: 0,
    enforcement_count: 5, enforcement_gap: 0, gap_tier: "served", address: "", area: "",
    nearest_junction: null, police_station: "PS", context_tags: [], hour_profile: [],
    day_profile: { weekday: 0, weekend: 0 }, best_window: "", worst_day: "",
    dominant_pattern: "", vehicle_mix: [], repeat_offenders: [], ...p };
}

describe("buildLayers", () => {
  const data = [h({ cell_id: "a" }), h({ cell_id: "b", cis_100: 90 })];
  it("returns empty for no hotspots", () => {
    expect(buildLayers([], "impact")).toEqual([]);
  });
  it("returns one base layer per mode", () => {
    expect(buildLayers(data, "impact")).toHaveLength(1);
    expect(buildLayers(data, "forecast")).toHaveLength(1);
    expect(buildLayers(data, "enforcement")).toHaveLength(1);
  });
  it("adds a plan highlight layer when plan is active", () => {
    expect(buildLayers(data, "impact", { active: true, k: 1 })).toHaveLength(2);
    expect(buildLayers(data, "impact", { active: false, k: 1 })).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/layers.test.ts`
Expected: FAIL (signature/modes changed).

- [ ] **Step 3: Rewrite `layers.ts`** — three operational base layers + plan highlight. Reuse the existing `ScatterplotLayer` grammar and tokens (`sequentialRamp`, `ACCENT`, `hexToRgba`) from the current file. Keep `topKCells` for the highlight.

```typescript
// web/components/map/layers.ts
import { ScatterplotLayer } from "@deck.gl/layers";
import type { Layer as DeckLayer } from "@deck.gl/core";
import type { Layer } from "../../lib/store";
import type { Hotspot } from "../../lib/types";
import { topKCells } from "../../lib/patrol";
import { sequentialRamp, ACCENT, hexToRgba, type RGBA } from "../../lib/design/tokens";

const MIN_RADIUS_M = 40;
const MAX_RADIUS_M = 160;
const OUTLINE: RGBA = [231, 236, 242, 60]; // faint text-primary outline

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

/** Per-layer scalar in [0,1] that drives both color and radius. */
function metric(layer: Layer, d: Hotspot, maxEnforcement: number): number {
  switch (layer) {
    case "impact":
      return clamp01(d.cis_100 / 100);
    case "forecast":
      return clamp01(d.risk_next_week);
    case "enforcement":
      return maxEnforcement > 0 ? clamp01(d.enforcement_count / maxEnforcement) : 0;
  }
}

function buildBaseLayer(layer: Layer, hotspots: Hotspot[]): DeckLayer {
  const maxEnforcement = hotspots.reduce((m, d) => Math.max(m, d.enforcement_count), 0);
  return new ScatterplotLayer<Hotspot>({
    id: `${layer}-layer`,
    data: hotspots,
    pickable: true,
    stroked: true,
    filled: true,
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 40,
    lineWidthMinPixels: 1,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: (d) => {
      const t = metric(layer, d, maxEnforcement);
      return MIN_RADIUS_M + t * (MAX_RADIUS_M - MIN_RADIUS_M);
    },
    getFillColor: (d) => {
      const t = metric(layer, d, maxEnforcement);
      const [r, g, b] = sequentialRamp(t);
      return [r, g, b, 230];
    },
    getLineColor: OUTLINE,
    getLineWidth: 1,
    updateTriggers: { getRadius: layer, getFillColor: layer },
  });
}

const HIGHLIGHT_RING_RADIUS_M = 180;

function buildPlanHighlightLayer(hotspots: Hotspot[], k: number): DeckLayer {
  return new ScatterplotLayer<Hotspot>({
    id: "plan-highlight-layer",
    data: topKCells(hotspots, k),
    pickable: false,
    stroked: true,
    filled: false,
    radiusUnits: "meters",
    radiusMinPixels: 6,
    radiusMaxPixels: 48,
    lineWidthMinPixels: 2,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: HIGHLIGHT_RING_RADIUS_M,
    getLineColor: hexToRgba(ACCENT.primary, 255),
    getLineWidth: 2,
  });
}

export function buildLayers(
  hotspots: Hotspot[],
  activeLayer: Layer,
  plan?: { active: boolean; k: number },
): DeckLayer[] {
  if (hotspots.length === 0) return [];
  const layers: DeckLayer[] = [buildBaseLayer(activeLayer, hotspots)];
  if (plan?.active && plan.k > 0) {
    layers.push(buildPlanHighlightLayer(hotspots, plan.k));
  }
  return layers;
}
```

- [ ] **Step 4: Update `MapView.tsx`** — read `activeLayer`, `planMode`, `planK`, `selectedCellId` from the store, and pass them to `buildLayers`. Keep the WebGL fallback exactly. Change the layer-update effect:

```typescript
  const activeLayer = useStore((s) => s.activeLayer);
  const planMode = useStore((s) => s.planMode);
  const planK = useStore((s) => s.planK);
  const selectCell = useStore((s) => s.selectCell);
  // ...
  useEffect(() => {
    overlayRef.current?.setProps({
      layers: buildLayers(hotspots, activeLayer, { active: planMode, k: planK }),
    });
  }, [hotspots, activeLayer, planMode, planK]);
```

- [ ] **Step 5: Run layer + map tests**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/layers.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/components/map/layers.ts web/components/map/MapView.tsx web/__tests__/layers.test.ts
git commit -m "feat(web): operational map layers (impact/forecast/enforcement) + plan highlight"
```

---

### Task 8: Web — three-pane shell (Header + Sidebar + AppShell) · USE IMPECCABLE

**USE THE `impeccable` AND `design-for-ai` SKILLS for all visual work in this task.** Run `node .claude/skills/impeccable/scripts/context.mjs` first (reads `web/PRODUCT.md` + `web/DESIGN.md`); honor the credible-dark token system; no benchmark content anywhere.

**Files:**
- Create: `web/components/shell/Header.tsx`, `web/components/shell/Sidebar.tsx`, `web/components/shell/AppShell.tsx`
- Modify: `web/app/page.tsx` (import `AppShell` from `shell/`)
- Test: `web/__tests__/shell.test.tsx`

**Interfaces:**
- Consumes: `AppData` (with `stations`), the store.
- Produces: `<AppShell data={AppData} />` rendering header + three columns. `<Sidebar data={AppData} />`, `<Header data={AppData} />`.

- [ ] **Step 1: Write the failing test (jsdom; mock MapView — no WebGL)**

```tsx
// web/__tests__/shell.test.tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { useStore } from "../lib/store";
import AppShell from "../components/shell/AppShell";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));

const data = {
  hotspots: [], meta: { gap_divergence_ok: false, gap_rank_correlation: 0.9 },
  validation: {}, coverage: { curve: [] },
  kpis: { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10,
    date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} },
  timeseries: [], offenders: [],
  stations: [{ name: "Madiwala", total_impact: 9, n_hotspots: 2, n_critical: 1,
    total_violations: 300, peak_hour: 9, top_hotspot_cell_ids: [] }],
} as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("AppShell", () => {
  it("renders header pulse with the real date range and no benchmark text", () => {
    render(<AppShell data={data} />);
    expect(screen.getByText(/Nov 2023/i)).toBeTruthy();
    expect(screen.queryByText(/AUC/i)).toBeNull();
    expect(screen.queryByText(/baseline/i)).toBeNull();
  });

  it("renders the three regions: sidebar, working set, map", () => {
    render(<AppShell data={data} />);
    expect(screen.getByTestId("map")).toBeTruthy();
    expect(screen.getByRole("complementary")).toBeTruthy(); // sidebar
    expect(screen.getByRole("tablist")).toBeTruthy(); // middle-pane tabs
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/shell.test.tsx`
Expected: FAIL (components missing).

- [ ] **Step 3: Implement `Header.tsx`** — thin operational pulse strip. Render: app mark + "Bengaluru BTP · Congestion Intelligence"; and an inline pulse: `{total_violations} tickets · {n_critical_hotspots} critical · peak {peak_hour}:00 · {Mon YYYY–Mon YYYY}`. Derive the date range with a TZ-safe formatter (parse `date_start`/`date_end` and print `"Nov 2023 – Apr 2024"`). NO AUC/validation/integrity. Use the existing token classes (`text-text-secondary`, `font-mono`, `bg-slate-1`, `border-slate-4`).

- [ ] **Step 4: Implement `Sidebar.tsx`** — control rail with `role="complementary"`, containing (each a labelled group):
  - **My station** `<select>` bound to `stationFilter` (option "All Bengaluru" = null + one option per `data.stations` name).
  - **Sort** `<select>` bound to `sort` (Impact / Volume / Getting worse / Forecast).
  - **Filters**: two checkboxes → `criticalOnly`, `repeatOnly`.
  - **Map layers**: an accessible radiogroup → `activeLayer` (Congestion impact / Forecast risk / Enforcement load).
  - **Build patrol plan** button → `enterPlan()` (when `planMode`, render "Back to worklist" → `exitPlan()`).

- [ ] **Step 5: Implement `AppShell.tsx`** — three-column flex layout: `<Header/>` on top; below it `<Sidebar/>` (fixed width ~260px), `<MiddlePane/>` (flex-1, has the `role="tablist"`), and the map region (flex-1). Import `MiddlePane` lazily as a placeholder for now if Task 9 isn't built — but since tasks run in order, create a minimal `MiddlePane` shell here that renders a `role="tablist"` with three `role="tab"` buttons bound to `activeTab`; the tab *bodies* are filled in Tasks 9–10. The map region renders `<MapView hotspots={data.hotspots} />`.

> To keep Task 8 self-contained and testable, include a minimal `web/components/panes/MiddlePane.tsx` here that renders the tablist + empty tab panels (placeholders). Tasks 9–10 replace the panel bodies.

- [ ] **Step 6: Point `page.tsx` at the new shell**

In `web/app/page.tsx`, change `import AppShell from "@/components/AppShell";` to `import AppShell from "@/components/shell/AppShell";`.

- [ ] **Step 7: Run the shell test + visual check**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/shell.test.tsx`
Expected: PASS.
Then use **impeccable** for a browser visual pass (`npm run dev`) — verify the three-pane structure reads correctly and matches the credible-dark system.

- [ ] **Step 8: Commit**

```bash
git add web/components/shell web/components/panes/MiddlePane.tsx web/app/page.tsx web/__tests__/shell.test.tsx
git commit -m "feat(web): three-pane operational shell (header pulse, control rail, tab scaffold)"
```

---

### Task 9: Web — Worklist tab + row · USE IMPECCABLE

**USE THE `impeccable` AND `design-for-ai` SKILLS.** Every row must read as a place, not a coordinate.

**Files:**
- Create: `web/components/panes/WorklistTab.tsx`, `web/components/panes/WorklistRow.tsx`
- Modify: `web/components/panes/MiddlePane.tsx` (render `WorklistTab` in the hotspots panel)
- Test: `web/__tests__/worklist.test.tsx`

**Interfaces:**
- Consumes: `Hotspot[]`, store (`stationFilter`, `criticalOnly`, `repeatOnly`, `sort`, `selectCell`), `visibleHotspots`, `sortHotspots`, `placeLine`.
- Produces: `<WorklistTab hotspots={Hotspot[]} />`, `<WorklistRow hotspot={Hotspot} rank={number} />`.

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/worklist.test.tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "../lib/store";
import WorklistTab from "../components/panes/WorklistTab";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return { cell_id: "a", lat: 12.9, lng: 77.6, volume: 908, cis_raw: 1, cis_100: 99,
    is_critical: true, priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0,
    repeat_share: 0, top_subtypes: [], risk_next_week: 0.5, weekly_forecast: 0,
    dow_profile: [], forecast_daily: [], anomaly_flag: false, anomaly_score: 0,
    enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "18th Main Road, Koramangala", area: "Koramangala",
    nearest_junction: "Sagar Theatre Junction", police_station: "Madiwala",
    context_tags: ["Market"], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "09:00–11:00", worst_day: "Friday", dominant_pattern: "high-volume, lighter severity",
    vehicle_mix: [], repeat_offenders: [], ...p };
}

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("WorklistTab", () => {
  it("renders rows as places (area, address+landmark, station, window) not raw cell_id", () => {
    render(<WorklistTab hotspots={[h({})]} />);
    expect(screen.getByText("Koramangala")).toBeTruthy();
    expect(screen.getByText(/18th Main Road/)).toBeTruthy();
    expect(screen.getByText(/Sagar Theatre Junction/)).toBeTruthy();
    expect(screen.getByText(/Madiwala/)).toBeTruthy();
    expect(screen.getByText(/09:00–11:00/)).toBeTruthy();
    expect(screen.queryByText("12.9_77.6")).toBeNull(); // never the bare cell id
  });

  it("clicking a row selects the cell", async () => {
    render(<WorklistTab hotspots={[h({ cell_id: "zz" })]} />);
    await userEvent.click(screen.getByRole("button", { name: /Koramangala/ }));
    expect(useStore.getState().selectedCellId).toBe("zz");
  });

  it("shows an empty state when nothing matches the filters", () => {
    useStore.setState({ stationFilter: "Nowhere" });
    render(<WorklistTab hotspots={[h({})]} />);
    expect(screen.getByText(/no hotspots/i)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/worklist.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `WorklistRow.tsx`** — a `<button>` (full-width, role button) showing: rank `#{n}` · area (heading) · `placeLine(hotspot)` (address + landmark) · `police_station` · `best_window` · `dominant_pattern` · `context_tags` chips · `cis_100` (impact) + `volume` tickets · trend arrow (▲ when `anomaly_flag`). On click → `selectCell(hotspot.cell_id)`. Token classes only.

- [ ] **Step 4: Implement `WorklistTab.tsx`** — read store filters/sort, compute `sortHotspots(visibleHotspots(hotspots, {...}), sort)`, render a scrollable list of `WorklistRow` with 1-based rank. Empty state ("No hotspots match these filters") when the list is empty.

- [ ] **Step 5: Wire into `MiddlePane.tsx`** — render `<WorklistTab hotspots={hotspots} />` inside the hotspots tab panel.

- [ ] **Step 6: Run worklist test + impeccable visual pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/worklist.test.tsx`
Expected: PASS. Then visually verify rows read as places (impeccable, `npm run dev`).

- [ ] **Step 7: Commit**

```bash
git add web/components/panes/WorklistTab.tsx web/components/panes/WorklistRow.tsx web/components/panes/MiddlePane.tsx web/__tests__/worklist.test.tsx
git commit -m "feat(web): hotspot worklist tab + place-legible rows"
```

---

### Task 10: Web — Stations + Offenders tabs · USE IMPECCABLE

**USE THE `impeccable` AND `design-for-ai` SKILLS.**

**Files:**
- Create: `web/components/panes/StationsTab.tsx`, `web/components/panes/OffendersTab.tsx`
- Modify: `web/components/panes/MiddlePane.tsx`
- Test: `web/__tests__/stations-tab.test.tsx`, `web/__tests__/offenders-tab.test.tsx`

**Interfaces:**
- Consumes: `Station[]` + `setStation`; `Offender[]` + `selectCell`/map locate.
- Produces: `<StationsTab stations={Station[]} />`, `<OffendersTab offenders={Offender[]} />`.

- [ ] **Step 1: Write the failing tests**

```tsx
// web/__tests__/stations-tab.test.tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "../lib/store";
import StationsTab from "../components/panes/StationsTab";

const stations = [
  { name: "Madiwala", total_impact: 412, n_hotspots: 30, n_critical: 8, total_violations: 9000, peak_hour: 10, top_hotspot_cell_ids: ["a"] },
  { name: "Shivajinagar", total_impact: 388, n_hotspots: 22, n_critical: 6, total_violations: 7000, peak_hour: 18, top_hotspot_cell_ids: ["b"] },
];

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("StationsTab", () => {
  it("ranks stations by impact and shows counts", () => {
    render(<StationsTab stations={stations} />);
    const rows = screen.getAllByRole("button");
    expect(rows[0]).toHaveTextContent("Madiwala");
    expect(screen.getByText(/30 hotspots/i)).toBeTruthy();
  });
  it("clicking a station scopes the worklist to it", async () => {
    render(<StationsTab stations={stations} />);
    await userEvent.click(screen.getByRole("button", { name: /Shivajinagar/ }));
    expect(useStore.getState().stationFilter).toBe("Shivajinagar");
    expect(useStore.getState().activeTab).toBe("hotspots");
  });
});
```

```tsx
// web/__tests__/offenders-tab.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import OffendersTab from "../components/panes/OffendersTab";

const offenders = [
  { vehicle_number: "FKN00GL4424", violations: 47, n_hotspots: 4, vehicle_type: "SCOOTER", lat: 13.07, lng: 77.58 },
];

describe("OffendersTab", () => {
  it("lists repeat vehicles with counts and spread", () => {
    render(<OffendersTab offenders={offenders} />);
    expect(screen.getByText("FKN00GL4424")).toBeTruthy();
    expect(screen.getByText(/47/)).toBeTruthy();
    expect(screen.getByText(/4 hotspots/i)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/stations-tab.test.tsx __tests__/offenders-tab.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `StationsTab.tsx`** — render `stations` (already impact-sorted from the pipeline; sort defensively anyway) as a list of buttons: name · impact bar (width = `total_impact / maxImpact`) · `{n_hotspots} hotspots` · `{n_critical} critical` · peak `{peak_hour}:00`. Click → `setStation(name)`.

- [ ] **Step 4: Implement `OffendersTab.tsx`** — render `offenders` (citywide top list) as rows: `vehicle_number` (mono) · `vehicle_type` · `{violations}` violations · `{n_hotspots} hotspots`. (A "locate on map" affordance is optional polish; not required for the test.)

- [ ] **Step 5: Wire both into `MiddlePane.tsx`** tab panels (stations panel → `StationsTab`, offenders panel → `OffendersTab`).

- [ ] **Step 6: Run tests + impeccable visual pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/stations-tab.test.tsx __tests__/offenders-tab.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add web/components/panes/StationsTab.tsx web/components/panes/OffendersTab.tsx web/components/panes/MiddlePane.tsx web/__tests__/stations-tab.test.tsx web/__tests__/offenders-tab.test.tsx
git commit -m "feat(web): stations + offenders tabs"
```

---

### Task 11: Web — detail dossier (docked panel) · USE IMPECCABLE

**USE THE `impeccable` AND `design-for-ai` SKILLS.** This replaces the old Scorecard. NO validation/AUC/benchmark content.

**Files:**
- Create: `web/components/dossier/Dossier.tsx`
- Modify: `web/components/shell/AppShell.tsx` (dock `<Dossier/>` over the map when `selectedCellId` is set)
- Delete: `web/components/panels/Scorecard.tsx`, `web/__tests__/scorecard.test.tsx`
- Test: `web/__tests__/dossier.test.tsx`

**Interfaces:**
- Consumes: `Hotspot[]`, store (`selectedCellId`, `selectCell`).
- Produces: `<Dossier hotspots={Hotspot[]} />` — renders nothing when no selection; otherwise the docked panel with all six blocks.

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/dossier.test.tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import Dossier from "../components/dossier/Dossier";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return { cell_id: "a", lat: 12.981, lng: 77.61, volume: 908, cis_raw: 1, cis_100: 99,
    is_critical: true, priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0,
    repeat_share: 0, top_subtypes: ["NO PARKING", "WRONG PARKING"], risk_next_week: 0.91,
    weekly_forecast: 0, dow_profile: [], forecast_daily: [1, 2, 3, 4, 5, 6, 7],
    anomaly_flag: true, anomaly_score: 0.8, enforcement_count: 908, enforcement_gap: 0,
    gap_tier: "served", address: "18th Main Road, Koramangala", area: "Koramangala",
    nearest_junction: "Sagar Theatre Junction", police_station: "Madiwala",
    context_tags: ["Market", "Metro"], hour_profile: Array(24).fill(0).map((_, i) => (i === 9 ? 50 : 1)),
    day_profile: { weekday: 800, weekend: 108 }, best_window: "09:00–11:00", worst_day: "Friday",
    dominant_pattern: "high-volume, lighter severity",
    vehicle_mix: [{ type: "SCOOTER", count: 500 }, { type: "CAR", count: 408 }],
    repeat_offenders: [{ vehicle_number: "FKN1", vehicle_type: "SCOOTER", count: 12 }], ...p };
}

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("Dossier", () => {
  it("renders nothing when no cell is selected", () => {
    const { container } = render(<Dossier hotspots={[h({})]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders all six blocks for the selected cell, no benchmark text", () => {
    useStore.setState({ selectedCellId: "a" });
    render(<Dossier hotspots={[h({})]} />);
    // 1 where
    expect(screen.getByText("Koramangala")).toBeTruthy();
    expect(screen.getByText(/18th Main Road/)).toBeTruthy();
    expect(screen.getByText(/Sagar Theatre Junction/)).toBeTruthy();
    expect(screen.getByText(/Madiwala/)).toBeTruthy();
    expect(screen.getByText(/12\.981/)).toBeTruthy(); // coordinates shown
    // 2 how bad / kind
    expect(screen.getByText(/99/)).toBeTruthy();
    expect(screen.getByText(/high-volume, lighter severity/)).toBeTruthy();
    // 3 when
    expect(screen.getByText(/09:00–11:00/)).toBeTruthy();
    expect(screen.getByText(/Friday/)).toBeTruthy();
    // 4 what / vehicles
    expect(screen.getByText(/SCOOTER/)).toBeTruthy();
    // 5 who
    expect(screen.getByText("FKN1")).toBeTruthy();
    // 6 forecast
    expect(screen.getByText(/next week/i)).toBeTruthy();
    // no benchmark
    expect(screen.queryByText(/AUC/i)).toBeNull();
    expect(screen.queryByText(/baseline/i)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/dossier.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `Dossier.tsx`** — `selectedCellId` → find the hotspot; return `null` if none. Otherwise a panel (absolutely positioned to dock over one side of the map; `role="region"`, `aria-label="Hotspot detail"`, a ✕ button → `selectCell(null)`). Six blocks in order:
  1. **Where:** `area` heading · `address` · `nearest_junction` · `police_station` · coordinates `lat, lng` with a copy button · `context_tags` chips.
  2. **How bad / kind:** `cis_100`/100 + impact label · `volume` tickets · `dominant_pattern`.
  3. **When:** an inline 24-bar hour-profile strip (reuse the existing bar pattern from old Scorecard's `DowChart`, adapted to 24 values) + `day_profile` weekday/weekend + a plain sentence "Busiest {best_window}, worst on {worst_day}".
  4. **What:** `top_subtypes` chips + `vehicle_mix` small bars (top 4 + Other).
  5. **Who:** `repeat_offenders` list (plate mono · type · count); empty → "No repeat offenders recorded here."
  6. **Forecast:** `risk_next_week` as "{pct} risk next week" + a `forecast_daily` sparkline + "heating up" badge when `anomaly_flag`.

- [ ] **Step 4: Dock it in `AppShell.tsx`** — inside the map region, render `<Dossier hotspots={data.hotspots} />` after `<MapView/>` so it overlays. Delete the old Scorecard import/usage.

- [ ] **Step 5: Delete the old Scorecard + its test**

```bash
git rm web/components/panels/Scorecard.tsx web/__tests__/scorecard.test.tsx
```

- [ ] **Step 6: Run dossier test + full web suite + impeccable visual pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/dossier.test.tsx`
Expected: PASS. Then `npx vitest run` to confirm no dangling imports; impeccable browser pass for the docked overlay.

- [ ] **Step 7: Commit**

```bash
git add web/components/dossier web/components/shell/AppShell.tsx web/__tests__/dossier.test.tsx
git commit -m "feat(web): detail dossier docked over the map (replaces Scorecard)"
```

---

### Task 12: Web — patrol-plan mode · USE IMPECCABLE

**USE THE `impeccable` AND `design-for-ai` SKILLS.** Demo-safe: coverage % from `coverageAtK` only.

**Files:**
- Create: `web/components/patrol/PatrolPlan.tsx`
- Modify: `web/components/panes/MiddlePane.tsx` (render `PatrolPlan` over the tabs when `planMode`)
- Delete: `web/components/panels/CoveragePanel.tsx`, `web/__tests__/` coverage test if present
- Test: `web/__tests__/patrol-plan.test.tsx`

**Interfaces:**
- Consumes: `Hotspot[]`, `Coverage`, store (`planMode`, `planK`, `setPlanK`, `stationFilter`, `exitPlan`, `selectCell`), `topKCells`, `coverageAtK`, `visibleHotspots`.
- Produces: `<PatrolPlan hotspots={Hotspot[]} coverage={Coverage} />`.

- [ ] **Step 1: Write the failing test**

```tsx
// web/__tests__/patrol-plan.test.tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import PatrolPlan from "../components/patrol/PatrolPlan";
import type { Hotspot, Coverage } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return { cell_id: "a", lat: 0, lng: 0, volume: 1, cis_raw: 1, cis_100: 99, is_critical: true,
    priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0, repeat_share: 0, top_subtypes: [],
    risk_next_week: 0, weekly_forecast: 0, dow_profile: [], forecast_daily: [], anomaly_flag: false,
    anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "A Rd", area: "Area", nearest_junction: null, police_station: "Madiwala",
    context_tags: [], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "09:00–11:00", worst_day: "", dominant_pattern: "", vehicle_mix: [],
    repeat_offenders: [], ...p };
}
const coverage = { curve: [{ k: 1, coverage: 0.2 }, { k: 2, coverage: 0.35 }], total_impact: 1,
  n_cells: 2, curve_max_k: 2, curve_max_coverage: 0.35, curve_truncated: false,
  headline: { k: 2, coverage: 0.35, target: 0.5, k_for_target: 3 } } as Coverage;

const initial = useStore.getState();
beforeEach(() => useStore.setState({ ...initial, planMode: true, planK: 2 }, true));

describe("PatrolPlan", () => {
  it("groups chosen cells by station with time windows and an honest coverage headline", () => {
    render(<PatrolPlan hotspots={[h({ cell_id: "a", priority: 9 }), h({ cell_id: "b", priority: 1, police_station: "Shivajinagar" })]} coverage={coverage} />);
    expect(screen.getByText(/Madiwala/)).toBeTruthy();
    expect(screen.getByText(/09:00–11:00/)).toBeTruthy();
    // coverage from coverageAtK(curve, 2) = 0.35 -> 35%
    expect(screen.getByText(/35%/)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/patrol-plan.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `PatrolPlan.tsx`** — when `planMode`:
  - Apply the active `stationFilter` via `visibleHotspots`, then `topKCells(filtered, planK)`.
  - Group the chosen cells by `police_station`; under each station header list cells (area · address · `best_window`), ordered by `cis_100` desc.
  - Headline: `coverageAtK(coverage, planK)` → "{K} patrols → cover {pct}% of citywide congestion impact." **Never re-sum.**
  - A `planK` slider (`min=1`, `max` = `coverage.curve_max_k` or hotspot count) → `setPlanK`.
  - Clicking a plan cell → `selectCell(cell_id)`. A "Back to worklist" → `exitPlan()`.

- [ ] **Step 4: Render in `MiddlePane.tsx`** — when `planMode`, render `<PatrolPlan .../>` instead of the tabs.

- [ ] **Step 5: Delete the old CoveragePanel**

```bash
git rm web/components/panels/CoveragePanel.tsx
```
(If a coverage-panel test exists, remove it too. `web/__tests__/patrol.test.ts` for `coverageAtK` stays — that's the lib test.)

- [ ] **Step 6: Run patrol-plan test + impeccable visual pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/patrol-plan.test.tsx __tests__/patrol.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add web/components/patrol web/components/panes/MiddlePane.tsx web/__tests__/patrol-plan.test.tsx
git commit -m "feat(web): patrol-plan mode (station-grouped, time-windowed, demo-safe coverage)"
```

---

### Task 13: Web — remove parked components, impeccable critique→polish, final green build

**USE THE `impeccable` SKILL: run `critique` then `polish` over the dashboard surface.**

**Files:**
- Delete: `web/components/panels/ValidationPanel.tsx`, `web/components/panels/IntegrityBadge.tsx`, `web/components/panels/KpiStrip.tsx`, `web/components/tour/GuidedTour.tsx`, `web/components/tour/steps.ts`, `web/components/AppShell.tsx`, and their tests (`validation.test.tsx`, `integrity.test.tsx`, `kpistrip.test.tsx`).
- Modify: any remaining imports referencing deleted files.

- [ ] **Step 1: Remove the parked (non-operational) components + tests**

```bash
cd /home/ask/strait-ai
git rm web/components/panels/ValidationPanel.tsx web/components/panels/IntegrityBadge.tsx \
       web/components/panels/KpiStrip.tsx web/components/tour/GuidedTour.tsx \
       web/components/tour/steps.ts web/components/AppShell.tsx \
       web/__tests__/validation.test.tsx web/__tests__/integrity.test.tsx \
       web/__tests__/kpistrip.test.tsx
```

> These are parked for the future landing page — the spec keeps them in git history; they are removed from the operational app. If any are still imported anywhere, grep and remove the import.

- [ ] **Step 2: Verify no dangling references**

Run: `cd /home/ask/strait-ai/web && grep -rn "ValidationPanel\|IntegrityBadge\|KpiStrip\|GuidedTour\|components/AppShell\|panels/Scorecard\|panels/CoveragePanel" --include="*.ts" --include="*.tsx" . | grep -v __tests__`
Expected: no output (all references gone).

- [ ] **Step 3: Run the full test suite + lint + static build**

Run: `cd /home/ask/strait-ai/web && npx vitest run && npm run lint && npm run build`
Expected: all tests pass; lint clean; `output: 'export'` build succeeds (static `out/`).

- [ ] **Step 4: impeccable critique → polish pass**

Use the **impeccable** skill: `critique` the dashboard (heuristic review of the three-pane console — hierarchy, the dossier, worklist legibility, the patrol plan), then `polish` to resolve the P0/P1 findings. Keep within the credible-dark token system (identity preservation). Re-run `npx vitest run` after polish to confirm still green.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore(web): remove parked benchmark/tour components; impeccable critique+polish pass"
```

---

## Self-Review

**1. Spec coverage:**
- §6.1 location fields → Task 1 ✅ · timing/character/composition → Task 2 ✅ · merged onto hotspots → Task 3 ✅
- §6.2 stations.json → Task 4 ✅ · §6.3 kept/dropped artifacts → Task 4 (kept) + Task 13 (dropped from surface) ✅
- §7 three-pane shell → Task 8 ✅ · §8 tabs (worklist/stations/offenders) → Tasks 9–10 ✅
- §9 dossier (six blocks) → Task 11 ✅ · §10 patrol-plan + layers → Tasks 7 (layers) + 12 (plan) ✅
- §11 design system / keep-replace-remove → Tasks 7–13 ✅ · testing → every task ✅
- §12 success criteria (place-legible, my-station, patrol plan, no benchmark, every field mapped) → covered across Tasks 8–13 ✅
- §6.4 out-of-scope (live dosage) → not built ✅ · §13 landing page → not built ✅

**2. Placeholder scan:** Tasks 8–12 reference impeccable for *styling* (legitimately — the visual layer is skill-driven per project convention), but each carries concrete component contracts, exact props, and TDD tests with real assertions, so no behavioral placeholders. Pipeline tasks have full code. Task 5 step 5 (data loader) says "read the file and follow its pattern" rather than pasting code — acceptable because `data.ts`'s exact shape must be matched in-place; the contract (load `stations.json`, add to `AppData`) is explicit.

**3. Type consistency:** `Layer` is `"impact"|"forecast"|"enforcement"` consistently (store Task 5 → layers Task 7 → sidebar Task 8). `buildLayers(hotspots, activeLayer, plan?)` signature matches between Task 7 and MapView. `Hotspot` new fields defined in Task 5 are used identically in Tasks 9/11/12. `Station` shape matches between pipeline Task 4 output and types Task 5. `coverageAtK`/`topKCells` reused unchanged. Store actions (`setStation`, `enterPlan`, `exitPlan`, `setPlanK`, `selectCell`) consistent across Tasks 5/8/12.

No gaps found.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-21-operational-police-dashboard.md`. Execution is via **subagent-driven-development** (already chosen): a fresh implementer per task, per-task review (spec + quality), then a final whole-branch review, with impeccable + design-for-ai driving the UI tasks.
