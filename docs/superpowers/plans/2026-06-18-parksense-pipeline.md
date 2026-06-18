# ParkSense Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the offline Python pipeline that turns the frozen Bengaluru parking-violation CSV into small, aggregated `artifacts/*.json` the Next.js app consumes.

**Architecture:** A sequence of single-responsibility modules under `pipeline/` (load → enrich → hotspots → timeseries → offenders → forecast → priority → export), orchestrated by `run.py`. Each transformation is a pure function (DataFrame in, DataFrame/dict out) with a pytest unit test on synthetic rows. The full CSV is only touched by `run.py`.

**Tech Stack:** Python 3.12, pandas, scikit-learn (HistGradientBoosting), pytest. No new installs required (all present). Grid-binning for cells (no `h3`), JSON output (no `pyarrow`).

## Global Constraints

- Only permitted dataset: `data/jan to may police violation_anonymized791b166.csv`. It is gitignored and never shipped.
- Real date range is **Nov 2023 – Apr 2024** (filename says "jan to may" — ignore the filename).
- Dead columns (100% null): `closed_datetime`, `action_taken_timestamp`, `description`. **No clearance duration.** Impact = `frequency/density × severity × junction × peak`.
- Timestamps are `+00` but represent **IST**; convert (+5:30) for all temporal features.
- `violation_type` is a JSON-array string (multi-tag).
- All weights/thresholds live in `pipeline/config.py`. No magic numbers elsewhere.
- Artifacts stay aggregated and small (no raw 298k-point file).
- ML must have a formula-only fallback (`predicted_risk = 0`, `w4 = 0`).

---

## File Structure

```
pipeline/
  __init__.py
  config.py        # all weights, thresholds, paths, constants
  load.py          # load_violations(path) -> DataFrame  (clean + IST)
  enrich.py        # add subtypes, severities, factors, incident_impact
  hotspots.py      # assign_cells + aggregate_hotspots (CIS, shares)
  timeseries.py    # hotspot_timeseries + city_kpis
  offenders.py     # repeat_offenders
  forecast.py      # build_panel + train_predict (HistGB, fallback-safe)
  priority.py      # priority_score
  export.py        # write_artifacts -> artifacts/*.json
  run.py           # orchestrates everything on the real CSV
tests/
  conftest.py      # synthetic-rows fixtures
  test_load.py  test_enrich.py  test_hotspots.py
  test_timeseries.py  test_offenders.py  test_forecast.py
  test_priority.py  test_export.py
requirements.txt
.gitignore
```

**Canonical column contract** (so tasks stay consistent):
- After `load`: original cols + `created_ist` (datetime), `hour` (int), `dow` (int), `is_weekend` (bool), `date` (date).
- After `enrich`: + `subtypes` (list[str]), `sev_violation` (float), `sev_vehicle` (float), `is_named_junction` (bool), `junction_factor` (float), `peak_factor` (float), `incident_impact` (float).
- After `assign_cells`: + `cell_id` (str), `cell_lat` (float), `cell_lng` (float).

---

### Task 1: Scaffold — repo, config, requirements, gitignore

**Files:**
- Create: `.gitignore`, `requirements.txt`, `pipeline/__init__.py`, `pipeline/config.py`, `tests/__init__.py`
- Test: `tests/test_config.py`

**Interfaces:**
- Produces: `pipeline.config` module exposing `RAW_CSV` (str), `ARTIFACTS_DIR` (str), `VIOLATION_SEVERITY` (dict[str,float]), `VEHICLE_SEVERITY` (dict[str,float]), `DEFAULT_VEHICLE_SEVERITY` (float), `JUNCTION_FACTOR` (float), `PEAK_FACTOR` (dict[str,float]), `PEAK_HOURS` (set[int]), `SHOULDER_HOURS` (set[int]), `CELL_PRECISION` (int), `REPEAT_OFFENDER_MIN` (int), `CRITICAL_PERCENTILE` (float), `PRIORITY_WEIGHTS` (dict[str,float]).

- [ ] **Step 1: Initialize git and write `.gitignore`**

```bash
cd /home/ask/Parksense && git init
```

`.gitignore`:
```
data/
__pycache__/
*.pyc
.pytest_cache/
web/node_modules/
web/.next/
web/out/
.DS_Store
```

- [ ] **Step 2: Move the CSV into `data/` so it's gitignored**

```bash
mkdir -p /home/ask/Parksense/data && mv "/home/ask/Parksense/jan to may police violation_anonymized791b166.csv" /home/ask/Parksense/data/
```

- [ ] **Step 3: Write `requirements.txt`**

```
pandas>=2.2
scikit-learn>=1.4
pytest>=8.0
```

- [ ] **Step 4: Write the failing test `tests/test_config.py`**

```python
from pipeline import config

def test_severity_tables_present():
    assert config.VIOLATION_SEVERITY["PARKING IN A MAIN ROAD"] == 3.0
    assert config.VIOLATION_SEVERITY["NO PARKING"] == 1.0
    assert config.VEHICLE_SEVERITY["HGV"] == 2.5
    assert config.DEFAULT_VEHICLE_SEVERITY == 1.0

def test_weights_sum_to_one():
    assert abs(sum(config.PRIORITY_WEIGHTS.values()) - 1.0) < 1e-9

def test_paths_and_constants():
    assert config.RAW_CSV.endswith(".csv")
    assert config.CELL_PRECISION >= 2
    assert 0 < config.CRITICAL_PERCENTILE < 1
```

- [ ] **Step 5: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_config.py -v`
Expected: FAIL (ModuleNotFoundError: pipeline.config)

- [ ] **Step 6: Write `pipeline/__init__.py` (empty) and `pipeline/config.py`**

```python
# pipeline/config.py
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_CSV = os.path.join(ROOT, "data", "jan to may police violation_anonymized791b166.csv")
ARTIFACTS_DIR = os.path.join(ROOT, "artifacts")

# IST offset applied to the +00 timestamps
IST_OFFSET_HOURS = 5.5

# --- Severity: how much a violation subtype blocks the carriageway ---
VIOLATION_SEVERITY = {
    "PARKING IN A MAIN ROAD": 3.0,
    "PARKING ON FOOTPATH": 2.0,
    "WRONG PARKING": 1.5,
    "NO PARKING": 1.0,
}
DEFAULT_VIOLATION_SEVERITY = 1.0  # for unmapped/metadata-only tags

# --- Severity: road footprint by vehicle class ---
VEHICLE_SEVERITY = {
    "HGV": 2.5, "BUS (BMTC/KSRTC)": 2.5, "PRIVATE BUS": 2.5,
    "LGV": 2.0, "LORRY/GOODS VEHICLE": 2.0, "TEMPO": 2.0,
    "CAR": 1.0, "MAXI-CAB": 1.0, "VAN": 1.0, "JEEP": 1.0,
    "PASSENGER AUTO": 0.7, "GOODS AUTO": 0.7,
    "SCOOTER": 0.4, "MOTOR CYCLE": 0.4, "MOPED": 0.4,
}
DEFAULT_VEHICLE_SEVERITY = 1.0

# --- Junction proximity ---
JUNCTION_FACTOR = 1.8          # when junction_name is a real named junction
NO_JUNCTION_LABEL = "No Junction"

# --- Peak hour multipliers (IST hour-of-day) ---
PEAK_HOURS = {8, 9, 10, 18, 19, 20, 21}     # provisional; calibrated in run.py
SHOULDER_HOURS = {7, 11, 17, 22}
PEAK_FACTOR = {"peak": 1.5, "shoulder": 1.0, "offpeak": 0.6}

# --- Spatial cell (grid binning ~200m) ---
CELL_PRECISION = 3             # round lat/lng to 3 decimals (~110m)

# --- Repeat offenders ---
REPEAT_OFFENDER_MIN = 3        # >= this many violations = repeat offender
REPEAT_OFFENDER_TOP_N = 50

# --- Hotspot criticality ---
CRITICAL_PERCENTILE = 0.8      # top 20% CIS = critical
HEAVY_VEHICLE_THRESHOLD = 2.0  # sev_vehicle >= this counts as heavy

# --- Priority weights (must sum to 1.0) ---
PRIORITY_WEIGHTS = {"cis": 0.4, "repeat": 0.2, "criticality": 0.2, "risk": 0.2}
```

- [ ] **Step 7: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_config.py -v`
Expected: PASS (3 passed)

- [ ] **Step 8: Commit**

```bash
cd /home/ask/Parksense && git add .gitignore requirements.txt pipeline/ tests/ CLAUDE.md docs/ overview.MD && git commit -m "feat: scaffold pipeline config and project skeleton"
```

---

### Task 2: `load.py` — load, clean, IST conversion

**Files:**
- Create: `pipeline/load.py`, `tests/conftest.py`
- Test: `tests/test_load.py`

**Interfaces:**
- Produces: `load_violations(path: str) -> pd.DataFrame` adding `created_ist` (datetime64), `hour` (int 0-23, IST), `dow` (int 0-6), `is_weekend` (bool), `date` (object/date). Drops rows with null/invalid `created_datetime` or out-of-Bengaluru coords.

- [ ] **Step 1: Write the synthetic fixture in `tests/conftest.py`**

```python
import pandas as pd
import pytest

@pytest.fixture
def raw_rows():
    # minimal rows mirroring the real schema's relevant columns
    return pd.DataFrame({
        "id": [1, 2, 3],
        "latitude": [12.977, 12.978, 99.0],       # 3rd row invalid coord
        "longitude": [77.584, 77.585, 77.585],
        "vehicle_number": ["KA01AB1111", "KA01AB1111", "KA02CD2222"],
        "vehicle_type": ["CAR", "HGV", "SCOOTER"],
        "violation_type": ['["WRONG PARKING"]',
                            '["PARKING IN A MAIN ROAD","NO PARKING"]',
                            '["NO PARKING"]'],
        "offence_code": ["A", "B", "C"],
        # 2024-01-15 03:00 UTC -> 08:30 IST (Monday)
        "created_datetime": ["2024-01-15 03:00:00+00",
                             "2024-01-15 13:30:00+00",   # 19:00 IST
                             "bad-timestamp"],            # dropped
        "junction_name": ["BTP051 - Safina Plaza Junction", "No Junction", "No Junction"],
        "validation_status": ["approved", "approved", "rejected"],
    })

@pytest.fixture
def raw_csv(tmp_path, raw_rows):
    p = tmp_path / "raw.csv"
    raw_rows.to_csv(p, index=False)
    return str(p)
```

- [ ] **Step 2: Write the failing test `tests/test_load.py`**

```python
import pandas as pd
from pipeline.load import load_violations

def test_drops_invalid_rows(raw_csv):
    df = load_violations(raw_csv)
    assert len(df) == 2          # bad timestamp + bad coord removed

def test_ist_conversion(raw_csv):
    df = load_violations(raw_csv).sort_values("id").reset_index(drop=True)
    assert df.loc[0, "hour"] == 8        # 03:00 UTC -> 08:30 IST
    assert df.loc[1, "hour"] == 19       # 13:30 UTC -> 19:00 IST
    assert df.loc[0, "dow"] == 0         # Monday
    assert bool(df.loc[0, "is_weekend"]) is False
```

- [ ] **Step 3: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_load.py -v`
Expected: FAIL (ModuleNotFoundError: pipeline.load)

- [ ] **Step 4: Write `pipeline/load.py`**

```python
import pandas as pd
from pipeline import config

def load_violations(path: str) -> pd.DataFrame:
    df = pd.read_csv(path, low_memory=False)
    # parse timestamps as UTC, drop unparseable
    dt = pd.to_datetime(df["created_datetime"], utc=True, errors="coerce")
    df = df[dt.notna()].copy()
    dt = dt[dt.notna()]
    # convert +00 -> IST
    ist = dt + pd.Timedelta(hours=config.IST_OFFSET_HOURS)
    ist = ist.dt.tz_localize(None)
    df["created_ist"] = ist.values
    # valid Bengaluru bounding box
    df = df[df["latitude"].between(12.6, 13.4) & df["longitude"].between(77.3, 77.9)].copy()
    s = pd.to_datetime(df["created_ist"])
    df["hour"] = s.dt.hour.astype(int)
    df["dow"] = s.dt.dayofweek.astype(int)
    df["is_weekend"] = df["dow"] >= 5
    df["date"] = s.dt.date
    return df.reset_index(drop=True)
```

- [ ] **Step 5: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_load.py -v`
Expected: PASS (2 passed)

- [ ] **Step 6: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/load.py tests/ && git commit -m "feat: load + clean + IST conversion"
```

---

### Task 3: `enrich.py` — subtypes, severities, factors, incident_impact

**Files:**
- Create: `pipeline/enrich.py`
- Test: `tests/test_enrich.py`

**Interfaces:**
- Consumes: DataFrame from `load_violations` (needs `violation_type`, `vehicle_type`, `junction_name`, `hour`).
- Produces: `enrich(df) -> pd.DataFrame` adding `subtypes` (list[str]), `sev_violation` (float = max over subtypes), `sev_vehicle` (float), `is_named_junction` (bool), `junction_factor` (float), `peak_factor` (float), `incident_impact` (float = product of the four).
- Also: `parse_subtypes(raw: str) -> list[str]`, `peak_bucket(hour: int) -> str`.

- [ ] **Step 1: Write the failing test `tests/test_enrich.py`**

```python
import pandas as pd
from pipeline.enrich import enrich, parse_subtypes, peak_bucket
from pipeline import config

def test_parse_subtypes():
    assert parse_subtypes('["PARKING IN A MAIN ROAD","NO PARKING"]') == \
        ["PARKING IN A MAIN ROAD", "NO PARKING"]
    assert parse_subtypes("") == []

def test_peak_bucket():
    assert peak_bucket(9) == "peak"
    assert peak_bucket(7) == "shoulder"
    assert peak_bucket(2) == "offpeak"

def test_incident_impact():
    df = pd.DataFrame({
        "violation_type": ['["PARKING IN A MAIN ROAD","NO PARKING"]'],
        "vehicle_type": ["HGV"],
        "junction_name": ["BTP051 - Safina Plaza Junction"],
        "hour": [9],
    })
    out = enrich(df)
    # sev_violation = max(3.0, 1.0)=3.0 ; sev_vehicle=2.5 ; junction=1.8 ; peak=1.5
    assert out.loc[0, "sev_violation"] == 3.0
    assert out.loc[0, "sev_vehicle"] == 2.5
    assert out.loc[0, "junction_factor"] == config.JUNCTION_FACTOR
    assert out.loc[0, "peak_factor"] == 1.5
    assert abs(out.loc[0, "incident_impact"] - (3.0 * 2.5 * 1.8 * 1.5)) < 1e-9

def test_unknown_vehicle_defaults(): 
    df = pd.DataFrame({"violation_type": ['["NO PARKING"]'],
                       "vehicle_type": ["UNKNOWN-X"], "junction_name": ["No Junction"],
                       "hour": [3]})
    out = enrich(df)
    assert out.loc[0, "sev_vehicle"] == config.DEFAULT_VEHICLE_SEVERITY
    assert out.loc[0, "junction_factor"] == 1.0
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_enrich.py -v`
Expected: FAIL (ModuleNotFoundError: pipeline.enrich)

- [ ] **Step 3: Write `pipeline/enrich.py`**

```python
import json
import pandas as pd
from pipeline import config

def parse_subtypes(raw) -> list:
    if not isinstance(raw, str) or not raw.strip():
        return []
    try:
        val = json.loads(raw)
        return [str(x).strip().upper() for x in val] if isinstance(val, list) else [str(val).upper()]
    except (json.JSONDecodeError, TypeError):
        return [raw.strip().upper()]

def peak_bucket(hour: int) -> str:
    if hour in config.PEAK_HOURS:
        return "peak"
    if hour in config.SHOULDER_HOURS:
        return "shoulder"
    return "offpeak"

def _sev_violation(subtypes: list) -> float:
    if not subtypes:
        return config.DEFAULT_VIOLATION_SEVERITY
    return max(config.VIOLATION_SEVERITY.get(s, config.DEFAULT_VIOLATION_SEVERITY) for s in subtypes)

def enrich(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["subtypes"] = df["violation_type"].apply(parse_subtypes)
    df["sev_violation"] = df["subtypes"].apply(_sev_violation)
    df["sev_vehicle"] = (df["vehicle_type"].astype(str).str.upper()
                         .map(config.VEHICLE_SEVERITY).fillna(config.DEFAULT_VEHICLE_SEVERITY))
    df["is_named_junction"] = df["junction_name"].astype(str).str.strip() != config.NO_JUNCTION_LABEL
    df["junction_factor"] = df["is_named_junction"].map({True: config.JUNCTION_FACTOR, False: 1.0})
    df["peak_factor"] = df["hour"].astype(int).apply(lambda h: config.PEAK_FACTOR[peak_bucket(h)])
    df["incident_impact"] = (df["sev_violation"] * df["sev_vehicle"]
                             * df["junction_factor"] * df["peak_factor"])
    return df
```

- [ ] **Step 4: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_enrich.py -v`
Expected: PASS (4 passed)

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/enrich.py tests/test_enrich.py && git commit -m "feat: enrich with severity, factors, incident impact"
```

---

### Task 4: `hotspots.py` — cell assignment + aggregation + CIS + shares

**Files:**
- Create: `pipeline/hotspots.py`
- Test: `tests/test_hotspots.py`

**Interfaces:**
- Consumes: enriched DataFrame (needs `latitude`, `longitude`, `incident_impact`, `peak_factor`, `is_named_junction`, `sev_vehicle`, `vehicle_number`, `subtypes`).
- Produces:
  - `assign_cells(df) -> df` adding `cell_id` (str `"{rlat}_{rlng}"`), `cell_lat`, `cell_lng`.
  - `aggregate_hotspots(df) -> pd.DataFrame` indexed per `cell_id` with columns: `cell_id`, `lat`, `lng`, `volume` (int), `cis_raw` (float), `cis_100` (float 0-100 percentile rank), `is_critical` (bool), `peak_share`, `junction_share`, `heavy_share`, `repeat_share` (floats 0-1), `top_subtypes` (list[str]).

- [ ] **Step 1: Write the failing test `tests/test_hotspots.py`**

```python
import pandas as pd
from pipeline.hotspots import assign_cells, aggregate_hotspots

def _df():
    return pd.DataFrame({
        "latitude":  [12.9771, 12.9772, 12.9000],
        "longitude": [77.5841, 77.5842, 77.6000],
        "incident_impact": [10.0, 5.0, 1.0],
        "peak_factor": [1.5, 0.6, 0.6],
        "is_named_junction": [True, True, False],
        "sev_vehicle": [2.5, 0.4, 0.4],
        "vehicle_number": ["KA01", "KA01", "KA09"],
        "subtypes": [["WRONG PARKING"], ["NO PARKING"], ["NO PARKING"]],
    })

def test_assign_cells_groups_nearby_points():
    df = assign_cells(_df())
    # first two points round to the same 3-decimal cell, third differs
    assert df.loc[0, "cell_id"] == df.loc[1, "cell_id"]
    assert df.loc[0, "cell_id"] != df.loc[2, "cell_id"]

def test_aggregate_cis_and_shares():
    h = aggregate_hotspots(assign_cells(_df())).set_index("cell_id")
    big = h.sort_values("cis_raw", ascending=False).iloc[0]
    assert big["volume"] == 2
    assert abs(big["cis_raw"] - 15.0) < 1e-9      # 10 + 5
    assert big["cis_100"] == 100.0                 # top cell -> percentile 100
    # peak_share = impact in peak rows / total = 10/15
    assert abs(big["peak_share"] - (10.0/15.0)) < 1e-9
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_hotspots.py -v`
Expected: FAIL (ModuleNotFoundError: pipeline.hotspots)

- [ ] **Step 3: Write `pipeline/hotspots.py`**

```python
import pandas as pd
from pipeline import config

def assign_cells(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    p = config.CELL_PRECISION
    rlat = df["latitude"].round(p)
    rlng = df["longitude"].round(p)
    df["cell_lat"] = rlat
    df["cell_lng"] = rlng
    df["cell_id"] = rlat.astype(str) + "_" + rlng.astype(str)
    return df

def aggregate_hotspots(df: pd.DataFrame) -> pd.DataFrame:
    heavy = df["sev_vehicle"] >= config.HEAVY_VEHICLE_THRESHOLD
    peak = df["peak_factor"] >= config.PEAK_FACTOR["peak"]
    vc = df["vehicle_number"].value_counts()
    repeat_vehicle = df["vehicle_number"].map(vc) >= config.REPEAT_OFFENDER_MIN
    w = df.assign(_heavy=heavy * df["incident_impact"],
                  _peak=peak * df["incident_impact"],
                  _junc=df["is_named_junction"] * df["incident_impact"],
                  _repeat=repeat_vehicle * df["incident_impact"])
    g = w.groupby("cell_id")
    out = g.agg(
        lat=("cell_lat", "first"), lng=("cell_lng", "first"),
        volume=("incident_impact", "size"),
        cis_raw=("incident_impact", "sum"),
        _peak=("_peak", "sum"), _junc=("_junc", "sum"),
        _heavy=("_heavy", "sum"), _repeat=("_repeat", "sum"),
    ).reset_index()
    denom = out["cis_raw"].replace(0, pd.NA)
    out["peak_share"] = (out["_peak"] / denom).fillna(0.0)
    out["junction_share"] = (out["_junc"] / denom).fillna(0.0)
    out["heavy_share"] = (out["_heavy"] / denom).fillna(0.0)
    out["repeat_share"] = (out["_repeat"] / denom).fillna(0.0)
    out["cis_100"] = out["cis_raw"].rank(pct=True) * 100.0
    out["is_critical"] = out["cis_raw"].rank(pct=True) >= config.CRITICAL_PERCENTILE
    # top subtypes per cell
    subt = (df.explode("subtypes").groupby("cell_id")["subtypes"]
            .agg(lambda s: list(s.dropna().value_counts().head(3).index)))
    out["top_subtypes"] = out["cell_id"].map(subt).apply(lambda x: x if isinstance(x, list) else [])
    return out.drop(columns=["_peak", "_junc", "_heavy", "_repeat"])
```

- [ ] **Step 4: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_hotspots.py -v`
Expected: PASS (2 passed)

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/hotspots.py tests/test_hotspots.py && git commit -m "feat: hotspot cells, CIS and explainability shares"
```

---

### Task 5: `timeseries.py` — 24×7 profiles + city KPIs

**Files:**
- Create: `pipeline/timeseries.py`
- Test: `tests/test_timeseries.py`

**Interfaces:**
- Consumes: enriched + cell-assigned DataFrame (needs `cell_id`, `hour`, `is_weekend`, `incident_impact`, `vehicle_type`, `date`).
- Produces:
  - `hotspot_timeseries(df) -> pd.DataFrame` with `cell_id`, `hour` (0-23), `day_type` ("weekday"/"weekend"), `count` (int), `impact` (float).
  - `city_kpis(df, hotspots) -> dict` with `total_violations`, `n_critical_hotspots`, `peak_hour` (int IST), `date_start`, `date_end`, `vehicle_mix` (dict top-6 type->count).

- [ ] **Step 1: Write the failing test `tests/test_timeseries.py`**

```python
import pandas as pd
from pipeline.timeseries import hotspot_timeseries, city_kpis

def _df():
    return pd.DataFrame({
        "cell_id": ["a", "a", "b"],
        "hour": [9, 9, 19],
        "is_weekend": [False, False, True],
        "incident_impact": [4.0, 2.0, 1.0],
        "vehicle_type": ["CAR", "CAR", "SCOOTER"],
        "date": [pd.Timestamp("2024-01-15").date()]*3,
    })

def test_timeseries_groups():
    ts = hotspot_timeseries(_df())
    row = ts[(ts.cell_id == "a") & (ts.hour == 9)].iloc[0]
    assert row["count"] == 2
    assert abs(row["impact"] - 6.0) < 1e-9
    assert row["day_type"] == "weekday"

def test_city_kpis():
    df = _df()
    hot = pd.DataFrame({"cell_id": ["a", "b"], "is_critical": [True, False]})
    k = city_kpis(df, hot)
    assert k["total_violations"] == 3
    assert k["n_critical_hotspots"] == 1
    assert k["peak_hour"] == 9          # hour with most impact
    assert k["vehicle_mix"]["CAR"] == 2
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_timeseries.py -v`
Expected: FAIL (ModuleNotFoundError)

- [ ] **Step 3: Write `pipeline/timeseries.py`**

```python
import pandas as pd

def hotspot_timeseries(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["day_type"] = d["is_weekend"].map({True: "weekend", False: "weekday"})
    out = (d.groupby(["cell_id", "hour", "day_type"])
           .agg(count=("incident_impact", "size"), impact=("incident_impact", "sum"))
           .reset_index())
    return out

def city_kpis(df: pd.DataFrame, hotspots: pd.DataFrame) -> dict:
    by_hour = df.groupby("hour")["incident_impact"].sum()
    dates = pd.to_datetime(pd.Series(list(df["date"])))
    return {
        "total_violations": int(len(df)),
        "n_critical_hotspots": int(hotspots["is_critical"].sum()),
        "peak_hour": int(by_hour.idxmax()),
        "date_start": str(dates.min().date()),
        "date_end": str(dates.max().date()),
        "vehicle_mix": df["vehicle_type"].astype(str).str.upper()
                        .value_counts().head(6).astype(int).to_dict(),
    }
```

- [ ] **Step 4: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_timeseries.py -v`
Expected: PASS (2 passed)

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/timeseries.py tests/test_timeseries.py && git commit -m "feat: hotspot timeseries and city KPIs"
```

---

### Task 6: `offenders.py` — repeat-offender intelligence

**Files:**
- Create: `pipeline/offenders.py`
- Test: `tests/test_offenders.py`

**Interfaces:**
- Consumes: enriched + cell-assigned DataFrame (needs `vehicle_number`, `vehicle_type`, `cell_id`, `cell_lat`, `cell_lng`).
- Produces: `repeat_offenders(df) -> pd.DataFrame` (top N by count) with `vehicle_number`, `violations` (int), `n_hotspots` (int distinct cells), `vehicle_type` (mode), `lat`, `lng` (most frequent cell centroid). Only vehicles with `violations >= REPEAT_OFFENDER_MIN`.

- [ ] **Step 1: Write the failing test `tests/test_offenders.py`**

```python
import pandas as pd
from pipeline.offenders import repeat_offenders

def test_repeat_offenders_filtered_and_counted():
    df = pd.DataFrame({
        "vehicle_number": ["X"]*4 + ["Y"]*1,
        "vehicle_type": ["CAR"]*4 + ["SCOOTER"],
        "cell_id": ["a", "a", "b", "b", "c"],
        "cell_lat": [12.9, 12.9, 12.91, 12.91, 12.92],
        "cell_lng": [77.5, 77.5, 77.51, 77.51, 77.52],
    })
    out = repeat_offenders(df)
    assert list(out["vehicle_number"]) == ["X"]      # Y has only 1 (< min 3)
    assert out.iloc[0]["violations"] == 4
    assert out.iloc[0]["n_hotspots"] == 2
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_offenders.py -v`
Expected: FAIL (ModuleNotFoundError)

- [ ] **Step 3: Write `pipeline/offenders.py`**

```python
import pandas as pd
from pipeline import config

def repeat_offenders(df: pd.DataFrame) -> pd.DataFrame:
    g = df.groupby("vehicle_number")
    agg = g.agg(
        violations=("cell_id", "size"),
        n_hotspots=("cell_id", "nunique"),
        vehicle_type=("vehicle_type", lambda s: s.astype(str).str.upper().mode().iloc[0]),
        lat=("cell_lat", lambda s: s.mode().iloc[0]),
        lng=("cell_lng", lambda s: s.mode().iloc[0]),
    ).reset_index()
    agg = agg[agg["violations"] >= config.REPEAT_OFFENDER_MIN]
    return agg.sort_values("violations", ascending=False).head(config.REPEAT_OFFENDER_TOP_N).reset_index(drop=True)
```

- [ ] **Step 4: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_offenders.py -v`
Expected: PASS (1 passed)

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/offenders.py tests/test_offenders.py && git commit -m "feat: repeat-offender intelligence"
```

---

### Task 7: `forecast.py` — risk model (HistGB) with formula-only fallback

**Files:**
- Create: `pipeline/forecast.py`
- Test: `tests/test_forecast.py`

**Interfaces:**
- Consumes: enriched + cell-assigned DataFrame (needs `cell_id`, `date`, `hour`, `dow`, `is_weekend`, `is_named_junction`, `incident_impact`).
- Produces:
  - `build_panel(df) -> pd.DataFrame` with one row per (`cell_id`, `date`) carrying features (`prev_impact`, `roll3_impact`, `dow`, `is_weekend`, `junction`) and label `is_critical_next` (next-day impact in top quartile for that cell history).
  - `train_predict(panel) -> tuple[dict, dict]` returning (`risk_by_cell`: cell_id->float[0,1], `metrics`: {"auc": float|None, "fallback": bool}). On any failure or too-few-rows, returns zeros and `fallback=True`.

- [ ] **Step 1: Write the failing test `tests/test_forecast.py`**

```python
import numpy as np
import pandas as pd
from pipeline.forecast import build_panel, train_predict

def _df():
    rng = pd.date_range("2024-01-01", periods=40, freq="D")
    rows = []
    for i, d in enumerate(rng):
        rows.append({"cell_id": "a", "date": d.date(), "hour": 9, "dow": d.dayofweek,
                     "is_weekend": d.dayofweek >= 5, "is_named_junction": True,
                     "incident_impact": 10.0 + (i % 5)})
        rows.append({"cell_id": "b", "date": d.date(), "hour": 19, "dow": d.dayofweek,
                     "is_weekend": d.dayofweek >= 5, "is_named_junction": False,
                     "incident_impact": 1.0})
    return pd.DataFrame(rows)

def test_panel_has_label():
    panel = build_panel(_df())
    assert "is_critical_next" in panel.columns
    assert panel["is_critical_next"].isin([0, 1]).all()

def test_train_predict_returns_risk_per_cell():
    risk, metrics = train_predict(build_panel(_df()))
    assert set(risk.keys()) == {"a", "b"}
    assert all(0.0 <= v <= 1.0 for v in risk.values())
    assert "fallback" in metrics

def test_fallback_on_tiny_data():
    tiny = pd.DataFrame({"cell_id": ["a"], "date": [pd.Timestamp('2024-01-01').date()],
                         "hour": [9], "dow": [0], "is_weekend": [False],
                         "is_named_junction": [True], "incident_impact": [5.0]})
    risk, metrics = train_predict(build_panel(tiny))
    assert metrics["fallback"] is True
    assert all(v == 0.0 for v in risk.values())
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_forecast.py -v`
Expected: FAIL (ModuleNotFoundError)

- [ ] **Step 3: Write `pipeline/forecast.py`**

```python
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import roc_auc_score

FEATURES = ["prev_impact", "roll3_impact", "dow", "is_weekend", "junction"]

def build_panel(df: pd.DataFrame) -> pd.DataFrame:
    daily = (df.groupby(["cell_id", "date"])
             .agg(impact=("incident_impact", "sum"),
                  dow=("dow", "first"), is_weekend=("is_weekend", "first"),
                  junction=("is_named_junction", "first")).reset_index())
    daily = daily.sort_values(["cell_id", "date"])
    g = daily.groupby("cell_id")
    daily["prev_impact"] = g["impact"].shift(1).fillna(0.0)
    daily["roll3_impact"] = g["impact"].shift(1).rolling(3, min_periods=1).mean().reset_index(level=0, drop=True).fillna(0.0)
    daily["next_impact"] = g["impact"].shift(-1)
    # label: next-day impact in this cell's upper quartile
    thr = g["impact"].transform(lambda s: s.quantile(0.75))
    daily["is_critical_next"] = (daily["next_impact"] >= thr).astype(int)
    daily["is_weekend"] = daily["is_weekend"].astype(int)
    daily["junction"] = daily["junction"].astype(int)
    return daily.dropna(subset=["next_impact"]).reset_index(drop=True)

def train_predict(panel: pd.DataFrame):
    cells = sorted(panel["cell_id"].unique()) if len(panel) else []
    fallback = {c: 0.0 for c in cells}
    if len(panel) < 30 or panel["is_critical_next"].nunique() < 2:
        return fallback, {"auc": None, "fallback": True}
    try:
        panel = panel.sort_values("date")
        split = int(len(panel) * 0.7)
        train, test = panel.iloc[:split], panel.iloc[split:]
        clf = HistGradientBoostingClassifier(max_iter=150, random_state=0)
        clf.fit(train[FEATURES], train["is_critical_next"])
        auc = None
        if test["is_critical_next"].nunique() == 2:
            auc = float(roc_auc_score(test["is_critical_next"], clf.predict_proba(test[FEATURES])[:, 1]))
        # risk per cell = mean predicted prob over that cell's most recent rows
        panel = panel.assign(_p=clf.predict_proba(panel[FEATURES])[:, 1])
        risk = panel.groupby("cell_id")["_p"].mean().to_dict()
        return {c: float(risk.get(c, 0.0)) for c in cells}, {"auc": auc, "fallback": False}
    except Exception:
        return fallback, {"auc": None, "fallback": True}
```

- [ ] **Step 4: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_forecast.py -v`
Expected: PASS (3 passed)

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/forecast.py tests/test_forecast.py && git commit -m "feat: hotspot risk forecast with formula-only fallback"
```

---

### Task 8: `priority.py` — enforcement priority scoring

**Files:**
- Create: `pipeline/priority.py`
- Test: `tests/test_priority.py`

**Interfaces:**
- Consumes: hotspots DataFrame (from Task 4, needs `cell_id`, `cis_100`, `repeat_share`, `is_named_junction` OR `junction_share`, `is_critical`); `risk_by_cell` dict (from Task 7).
- Produces: `priority_score(hotspots, risk_by_cell) -> pd.DataFrame` adding `predicted_risk` (float 0-1), `priority` (float 0-1, weighted blend), sorted desc by `priority`.

- [ ] **Step 1: Write the failing test `tests/test_priority.py`**

```python
import pandas as pd
from pipeline.priority import priority_score

def test_priority_blend_and_sort():
    hot = pd.DataFrame({
        "cell_id": ["a", "b"],
        "cis_100": [100.0, 10.0],
        "repeat_share": [0.5, 0.0],
        "junction_share": [1.0, 0.0],
    })
    risk = {"a": 0.9, "b": 0.1}
    out = priority_score(hot, risk)
    assert out.iloc[0]["cell_id"] == "a"          # highest priority first
    assert 0.0 <= out["priority"].max() <= 1.0
    assert out.set_index("cell_id").loc["a", "predicted_risk"] == 0.9

def test_missing_risk_defaults_zero():
    hot = pd.DataFrame({"cell_id": ["a"], "cis_100": [50.0],
                        "repeat_share": [0.2], "junction_share": [0.3]})
    out = priority_score(hot, {})
    assert out.iloc[0]["predicted_risk"] == 0.0
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_priority.py -v`
Expected: FAIL (ModuleNotFoundError)

- [ ] **Step 3: Write `pipeline/priority.py`**

```python
import pandas as pd
from pipeline import config

def priority_score(hotspots: pd.DataFrame, risk_by_cell: dict) -> pd.DataFrame:
    h = hotspots.copy()
    w = config.PRIORITY_WEIGHTS
    h["predicted_risk"] = h["cell_id"].map(risk_by_cell).fillna(0.0).astype(float)
    cis_n = h["cis_100"] / 100.0
    criticality = h["junction_share"].clip(0, 1)
    h["priority"] = (w["cis"] * cis_n
                     + w["repeat"] * h["repeat_share"].clip(0, 1)
                     + w["criticality"] * criticality
                     + w["risk"] * h["predicted_risk"])
    return h.sort_values("priority", ascending=False).reset_index(drop=True)
```

- [ ] **Step 4: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_priority.py -v`
Expected: PASS (2 passed)

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/priority.py tests/test_priority.py && git commit -m "feat: enforcement priority scoring"
```

---

### Task 9: `export.py` — write artifacts JSON

**Files:**
- Create: `pipeline/export.py`
- Test: `tests/test_export.py`

**Interfaces:**
- Consumes: priority-scored hotspots DataFrame, timeseries DataFrame, kpis dict, offenders DataFrame.
- Produces: `write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta) -> list[str]` writing `city_kpis.json`, `hotspots.json`, `hotspot_timeseries.json`, `repeat_offenders.json`, `meta.json`. Returns written paths. All numbers JSON-native (no numpy types).

- [ ] **Step 1: Write the failing test `tests/test_export.py`**

```python
import json, os
import pandas as pd
from pipeline.export import write_artifacts

def test_writes_valid_json(tmp_path):
    hot = pd.DataFrame({"cell_id": ["a"], "lat": [12.9], "lng": [77.5],
                        "volume": [3], "cis_raw": [9.0], "cis_100": [100.0],
                        "is_critical": [True], "peak_share": [0.5], "junction_share": [0.2],
                        "heavy_share": [0.1], "repeat_share": [0.0], "top_subtypes": [["NO PARKING"]],
                        "predicted_risk": [0.4], "priority": [0.7]})
    ts = pd.DataFrame({"cell_id": ["a"], "hour": [9], "day_type": ["weekday"],
                       "count": [3], "impact": [9.0]})
    off = pd.DataFrame({"vehicle_number": ["X"], "violations": [4], "n_hotspots": [2],
                        "vehicle_type": ["CAR"], "lat": [12.9], "lng": [77.5]})
    paths = write_artifacts(str(tmp_path), hot, ts, {"total_violations": 3}, off, {"generated": "now"})
    assert os.path.exists(os.path.join(str(tmp_path), "hotspots.json"))
    data = json.load(open(os.path.join(str(tmp_path), "hotspots.json")))
    assert data[0]["cell_id"] == "a" and data[0]["priority"] == 0.7
```

- [ ] **Step 2: Run test, verify it fails**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_export.py -v`
Expected: FAIL (ModuleNotFoundError)

- [ ] **Step 3: Write `pipeline/export.py`**

```python
import json, os
import pandas as pd

def _records(df: pd.DataFrame) -> list:
    # convert to JSON-native python types
    return json.loads(df.to_json(orient="records"))

def write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta) -> list:
    os.makedirs(out_dir, exist_ok=True)
    files = {
        "hotspots.json": _records(hotspots),
        "hotspot_timeseries.json": _records(timeseries),
        "repeat_offenders.json": _records(offenders),
        "city_kpis.json": kpis,
        "meta.json": meta,
    }
    written = []
    for name, payload in files.items():
        path = os.path.join(out_dir, name)
        with open(path, "w") as f:
            json.dump(payload, f, separators=(",", ":"))
        written.append(path)
    return written
```

- [ ] **Step 4: Run test, verify it passes**

Run: `cd /home/ask/Parksense && python -m pytest tests/test_export.py -v`
Expected: PASS (1 passed)

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/export.py tests/test_export.py && git commit -m "feat: artifact JSON export"
```

---

### Task 10: `run.py` — orchestrate end-to-end on the real CSV

**Files:**
- Create: `pipeline/run.py`
- Test: manual run + assertions on real output (no unit test fixture; this is the integration entrypoint).

**Interfaces:**
- Consumes: all prior modules.
- Produces: `main()` that runs load→enrich→assign_cells→aggregate→timeseries→offenders→forecast→priority→export against `config.RAW_CSV`, writing to `config.ARTIFACTS_DIR`. Prints a sanity summary.

- [ ] **Step 1: Write `pipeline/run.py`**

```python
import datetime as dt
from pipeline import config, load, enrich, hotspots, timeseries, offenders, forecast, priority, export

def main():
    df = load.load_violations(config.RAW_CSV)
    df = enrich.enrich(df)
    df = hotspots.assign_cells(df)
    hot = hotspots.aggregate_hotspots(df)
    ts = timeseries.hotspot_timeseries(df)
    kpis = timeseries.city_kpis(df, hot)
    off = offenders.repeat_offenders(df)
    panel = forecast.build_panel(df)
    risk, metrics = forecast.train_predict(panel)
    hot = priority.priority_score(hot, risk)
    meta = {"generated_at": dt.datetime.now().isoformat(timespec="seconds"),
            "rows": int(len(df)), "n_hotspots": int(len(hot)),
            "model": metrics, "weights": config.PRIORITY_WEIGHTS}
    paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta)
    print(f"rows={len(df)} hotspots={len(hot)} critical={int(hot['is_critical'].sum())} "
          f"peak_hour={kpis['peak_hour']} model_auc={metrics['auc']} fallback={metrics['fallback']}")
    print("wrote:", *[p.split('/')[-1] for p in paths])

if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Run the full pipeline on the real CSV**

Run: `cd /home/ask/Parksense && python -m pipeline.run`
Expected: prints `rows=~298000 hotspots=<a few thousand> critical=... peak_hour=... model_auc=... fallback=...` and `wrote: hotspots.json ...`

- [ ] **Step 3: Sanity-check the artifacts (sizes + a known hotspot)**

Run:
```bash
cd /home/ask/Parksense && du -sh artifacts/* && python -c "import json;d=json.load(open('artifacts/hotspots.json'));print('hotspots:',len(d));print('top priority cell:',sorted(d,key=lambda x:-x['priority'])[0]['cell_id'],'cis_100=',round(sorted(d,key=lambda x:-x['priority'])[0]['cis_100'],1))"
```
Expected: each artifact a few MB or less; top-priority cell near a known congested corridor (e.g. KR Market / Safina Plaza area). If `artifacts/hotspots.json` is very large (>10MB), filter to cells with `volume >= 2` in `aggregate_hotspots` and re-run.

- [ ] **Step 4: Run the full test suite**

Run: `cd /home/ask/Parksense && python -m pytest -q`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/Parksense && git add pipeline/run.py && git commit -m "feat: end-to-end pipeline orchestration"
```

---

## Self-Review

**Spec coverage:** §2 dataset quirks → Tasks 2–3 (IST, dead cols avoided, JSON subtypes). §5 CIS model → Tasks 3–4. §6 scorecard shares → Task 4 (peak/junction/heavy/repeat shares). §7 priority → Task 8 (patrol routing itself is in the *web* plan, in-browser). §8 ML forecast + fallback → Task 7. §9 artifacts → Task 9. §11 timeline day-1 AM → this whole plan. All covered. (Junctions artifact folded into hotspots' `junction_share` + `is_named_junction`; a separate `junctions.json` was dropped as YAGNI — the web app groups by junction from hotspots if needed.)

**Placeholder scan:** No TBD/TODO; every code step has runnable code and an exact command with expected output.

**Type consistency:** `cell_id` (str), `incident_impact`/`cis_raw`/`cis_100` (float), `is_critical` (bool), `risk_by_cell` (dict[str,float]), `priority` (float) used consistently across Tasks 3→4→7→8→9. `priority_score` consumes `junction_share` (produced in Task 4) — confirmed present.

**Note for executor:** `peak_hour` and `PEAK_HOURS` are provisional IST windows; after the first real run, eyeball the hour-of-day impact curve and adjust `config.PEAK_HOURS`/`SHOULDER_HOURS` if the empirical peaks differ, then re-run. This is the one calibration the spec (§2 timezone) calls out.
