# Pipeline Insight Artifacts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the "headline insight" data layer to the offline pipeline — enforcement-gap (blind spots), self-contained validation evidence, and a prescriptive coverage/ROI curve — emitted as new aggregated artifacts the web app will render.

**Architecture:** Three new single-responsibility Python modules under `pipeline/` (`gap.py`, `validation.py`, `coverage.py`), each a pure function (DataFrame-in → DataFrame/dict-out), plus wiring in `run.py` and two new files in `export.py`. No model changes — validation *reuses* the existing `forecast.forecast_fields` metrics. Everything is precompute → static JSON; no backend, no live inference, no external data.

**Tech Stack:** Python 3.12, pandas, numpy, scipy (`spearmanr`, ships with scikit-learn), pytest. No new dependencies.

## Global Constraints

- **No external data anywhere** — model input, validation reference, shipped file, or computed cross-check. Everything runs on the permitted CSV only. (The spec's "(optional) external-match stat" in the `validation.json` contract is **explicitly dropped** by this rule — do not implement it.)
- Precompute → static JSON only. No backend, DB, API, or live inference.
- All scoring weights/thresholds live in `pipeline/config.py`. No magic numbers in the new modules.
- `PRIORITY_WEIGHTS` stays unchanged and summing to 1.0 (`cis 0.4, repeat 0.2, criticality 0.2, risk 0.2`). This plan does **not** touch priority.
- Artifacts stay aggregated and small; the raw 298k-row CSV is never shipped.
- All numbers written to JSON must be JSON-native python types (no numpy scalars) — cast `float()`/`int()`/`bool()` at module boundaries.
- Run everything from the repo root; imports are `pipeline.*`. The permitted CSV lives at `config.RAW_CSV` and is gitignored.

**Canonical column contract this plan depends on** (already produced upstream — do not recompute):
- `aggregate_hotspots` output rows carry: `cell_id` (str), `lat`, `lng`, `volume` (int = enforcement-action count per cell), `cis_raw` (float = severity-weighted congestion impact), `cis_100`, `is_critical`, `peak_share`, `junction_share`, `heavy_share`, `repeat_share`, `top_subtypes`.
- After `priority.priority_score(hot, risk)`: + `predicted_risk` (float), `priority` (float), sorted desc by `priority`.
- `forecast.forecast_fields(df)` returns `(fields_df, metrics)` where `metrics` has keys `auc, spearman, precision_at_20, baseline_auc, baseline_spearman, baseline_precision_at_20, n_train, fallback, fallback_reason`.
- `forecast.build_weekly_panel(df)` returns rows with `cell_id`, `week` (Timestamp, Monday), `impact` (float), among others.

---

## File Structure

| File | Responsibility |
|---|---|
| `pipeline/config.py` (modify) | New constants for gap tiers, rank-divergence guard, coverage curve |
| `pipeline/gap.py` (create) | Enforcement–congestion gap per cell + city-wide rank-divergence guard |
| `pipeline/validation.py` (create) | `validation.json` builder: predictive (reuse model metrics) + temporal face-validity + rank stability |
| `pipeline/coverage.py` (create) | Prescriptive coverage curve (top-K cells → % of impact) + headline ROI numbers |
| `pipeline/export.py` (modify) | Write `validation.json` and `coverage.json` (additive, backward-compatible) |
| `pipeline/run.py` (modify) | Wire gap → meta divergence, validation, coverage into the end-to-end run |
| `tests/test_config.py` (modify) | Assert new constants present and sane |
| `tests/test_gap.py` (create) | Gap math, tiers, divergence; real-CSV guard |
| `tests/test_validation.py` (create) | Temporal peak, rank stability, assembled structure |
| `tests/test_coverage.py` (create) | Curve monotonicity/totals, headline numbers |
| `tests/test_export.py` (modify) | New artifacts written when provided |

---

### Task 1: Config constants for gap, divergence guard, and coverage

**Files:**
- Modify: `pipeline/config.py` (append a new section)
- Test: `tests/test_config.py`

**Interfaces:**
- Produces: `config.GAP_TIER_THRESHOLD` (float), `config.GAP_MAX_RANK_CORR` (float), `config.COVERAGE_RANK_COL` (str), `config.COVERAGE_MAX_K` (int), `config.COVERAGE_HEADLINE_K` (int), `config.COVERAGE_HEADLINE_TARGET` (float).

- [ ] **Step 1: Write the failing test** — append to `tests/test_config.py`:

```python
def test_insight_artifact_constants_present_and_sane():
    from pipeline import config
    assert 0.0 < config.GAP_TIER_THRESHOLD < 1.0
    assert 0.0 < config.GAP_MAX_RANK_CORR <= 1.0
    assert isinstance(config.COVERAGE_RANK_COL, str) and config.COVERAGE_RANK_COL
    assert config.COVERAGE_MAX_K >= 10
    assert config.COVERAGE_HEADLINE_K >= 1
    assert 0.0 < config.COVERAGE_HEADLINE_TARGET < 1.0
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_config.py::test_insight_artifact_constants_present_and_sane -v`
Expected: FAIL with `AttributeError: module 'pipeline.config' has no attribute 'GAP_TIER_THRESHOLD'`

- [ ] **Step 3: Implement — append to `pipeline/config.py`**

```python
# --- Enforcement gap (blind-spots insight) ---
# enforcement_gap = pct_rank(cis_raw) - pct_rank(enforcement_count).
# |gap| >= threshold => "under" (high impact, low enforcement) / "over"; else "served".
GAP_TIER_THRESHOLD = 0.15
# Empirical guard: if impact-rank and enforcement-count-rank correlate at/above
# this, the ranks barely diverge and the blind-spots story collapses -> not OK.
GAP_MAX_RANK_CORR = 0.9

# --- Coverage / ROI curve (prescriptive payoff) ---
COVERAGE_RANK_COL = "priority"   # cells patrolled in this order
COVERAGE_MAX_K = 300             # cap stored curve length (patrols beyond this are unrealistic)
COVERAGE_HEADLINE_K = 20         # headline: % impact covered by deploying this many patrols
COVERAGE_HEADLINE_TARGET = 0.5   # headline: patrols needed to cover this fraction of impact
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_config.py::test_insight_artifact_constants_present_and_sane -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pipeline/config.py tests/test_config.py
git commit -m "feat(insight): config for enforcement-gap and coverage curve"
```

---

### Task 2: `gap.py` — enforcement–congestion gap + rank-divergence guard

The dataset is *enforcement records*, so "more violations" trivially means "more enforcement". The non-circular metric compares the **severity-weighted impact rank** against the **raw enforcement-count rank**: cells ranked high on impact but low on enforcement count are under-served blind spots.

**Files:**
- Create: `pipeline/gap.py`
- Test: `tests/test_gap.py`

**Interfaces:**
- Consumes: hotspots DataFrame with `cis_raw` (float) and `volume` (int).
- Produces:
  - `enforcement_gap(hotspots: pd.DataFrame) -> pd.DataFrame` — returns a copy with added `enforcement_count` (int, = `volume`), `enforcement_gap` (float, signed, `pct_rank(cis_raw) - pct_rank(enforcement_count)`), `gap_tier` (str in `{"under","served","over"}`).
  - `rank_divergence(hotspots: pd.DataFrame) -> dict` — `{"gap_rank_correlation": float|None, "gap_divergence_ok": bool}`. Correlation is Spearman between `cis_raw` and `volume`; OK when below `config.GAP_MAX_RANK_CORR`.

- [ ] **Step 1: Write the failing test `tests/test_gap.py`**

```python
import pandas as pd
from pipeline.gap import enforcement_gap, rank_divergence


def _hot():
    # a: high impact, low enforcement count -> under-served blind spot
    # c: low impact, high enforcement count -> over-served
    return pd.DataFrame({
        "cell_id": ["a", "b", "c"],
        "cis_raw": [100.0, 50.0, 10.0],
        "volume":  [2,      50,   80],
    })


def test_enforcement_gap_columns_and_tiers():
    out = enforcement_gap(_hot()).set_index("cell_id")
    assert out.loc["a", "enforcement_count"] == 2
    assert out.loc["a", "enforcement_gap"] > 0          # high impact, low enforcement
    assert out.loc["a", "gap_tier"] == "under"
    assert out.loc["b", "gap_tier"] == "served"         # gap ~ 0
    assert out.loc["c", "gap_tier"] == "over"


def test_enforcement_gap_does_not_mutate_input():
    h = _hot()
    enforcement_gap(h)
    assert "enforcement_gap" not in h.columns


def test_rank_divergence_reports_correlation():
    d = rank_divergence(_hot())
    assert set(d.keys()) == {"gap_rank_correlation", "gap_divergence_ok"}
    assert -1.0 <= d["gap_rank_correlation"] <= 1.0
    assert d["gap_divergence_ok"] is True               # impact vs count anti-correlated here
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_gap.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'pipeline.gap'`

- [ ] **Step 3: Write `pipeline/gap.py`**

```python
import numpy as np
import pandas as pd
from scipy.stats import spearmanr
from pipeline import config


def _tier(gap: float) -> str:
    t = config.GAP_TIER_THRESHOLD
    if gap >= t:
        return "under"
    if gap <= -t:
        return "over"
    return "served"


def enforcement_gap(hotspots: pd.DataFrame) -> pd.DataFrame:
    h = hotspots.copy()
    h["enforcement_count"] = h["volume"].astype(int)
    impact_rank = h["cis_raw"].rank(pct=True)
    count_rank = h["enforcement_count"].rank(pct=True)
    h["enforcement_gap"] = (impact_rank - count_rank).astype(float)
    h["gap_tier"] = h["enforcement_gap"].apply(_tier)
    return h


def rank_divergence(hotspots: pd.DataFrame) -> dict:
    c = spearmanr(hotspots["cis_raw"], hotspots["volume"]).correlation
    if c is None or (isinstance(c, float) and np.isnan(c)):
        return {"gap_rank_correlation": None, "gap_divergence_ok": False}
    c = float(c)
    return {"gap_rank_correlation": c,
            "gap_divergence_ok": bool(c < config.GAP_MAX_RANK_CORR)}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_gap.py -v`
Expected: PASS (3 passed)

- [ ] **Step 5: Commit**

```bash
git add pipeline/gap.py tests/test_gap.py
git commit -m "feat(insight): enforcement-congestion gap and rank-divergence guard"
```

---

### Task 3: `validation.py` — self-contained credibility evidence

Three checks, all on the permitted CSV: **predictive validity** (reuse the model's held-out metrics), **temporal face-validity** (activity peaks at commute hours), **rank stability** (chronic hotspots stay hot week-over-week).

**Files:**
- Create: `pipeline/validation.py`
- Test: `tests/test_validation.py`

**Interfaces:**
- Consumes: enriched `df` with `hour` (int) and `incident_impact` (float); weekly `panel` from `forecast.build_weekly_panel` (needs `cell_id`, `week`, `impact`); `model_metrics` dict from `forecast.forecast_fields`.
- Produces:
  - `temporal_face_validity(df: pd.DataFrame) -> dict` — `{"hour_curve": list[24 float], "peak_hour": int, "peaks_at_commute": bool}` (`peaks_at_commute` = `peak_hour in config.PEAK_HOURS`).
  - `rank_stability(panel: pd.DataFrame) -> dict` — `{"mean_week_over_week_spearman": float|None, "n_week_pairs": int}` (mean Spearman of per-cell weekly impact across consecutive week pairs, over cells present in both weeks).
  - `build_validation(df, panel, model_metrics) -> dict` — `{"predictive": {...}, "temporal": {...}, "stability": {...}}` where `predictive` copies `auc, spearman, precision_at_20, baseline_auc, baseline_spearman, baseline_precision_at_20, fallback` from `model_metrics`.

- [ ] **Step 1: Write the failing test `tests/test_validation.py`**

```python
import numpy as np
import pandas as pd
from pipeline.validation import temporal_face_validity, rank_stability, build_validation
from pipeline.forecast import build_weekly_panel
from pipeline import config


def _df(n_weeks=8):
    days = pd.date_range("2024-01-01", periods=n_weeks * 7, freq="D")
    base = {"a": 8.0, "b": 6.0, "c": 4.0, "d": 2.0}   # distinct, stable ranks
    rows = []
    for d in days:
        for cell, val in base.items():
            rows.append({"cell_id": cell, "date": d.date(), "hour": 9,
                         "peak_factor": 1.5 if d.dayofweek < 5 else 0.6,
                         "is_named_junction": cell in ("a", "b"),
                         "incident_impact": val})
    return pd.DataFrame(rows)


def test_temporal_face_validity_peaks_at_commute():
    t = temporal_face_validity(_df())
    assert len(t["hour_curve"]) == 24
    assert t["peak_hour"] == 9
    assert t["peaks_at_commute"] is True          # 9 in config.PEAK_HOURS


def test_rank_stability_high_for_stable_cells():
    s = rank_stability(build_weekly_panel(_df()))
    assert s["n_week_pairs"] >= 1
    assert s["mean_week_over_week_spearman"] >= 0.9   # ranks never change


def test_build_validation_structure():
    df = _df()
    metrics = {"auc": 0.7, "spearman": 0.5, "precision_at_20": 0.4,
               "baseline_auc": 0.6, "baseline_spearman": 0.3,
               "baseline_precision_at_20": 0.3, "fallback": False,
               "n_train": 10, "fallback_reason": None}
    v = build_validation(df, build_weekly_panel(df), metrics)
    assert set(v.keys()) == {"predictive", "temporal", "stability"}
    assert v["predictive"]["auc"] == 0.7
    assert "fallback" in v["predictive"]
    assert v["temporal"]["peak_hour"] == 9
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_validation.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'pipeline.validation'`

- [ ] **Step 3: Write `pipeline/validation.py`**

```python
import numpy as np
import pandas as pd
from scipy.stats import spearmanr
from pipeline import config

_PREDICTIVE_KEYS = ["auc", "spearman", "precision_at_20", "baseline_auc",
                    "baseline_spearman", "baseline_precision_at_20", "fallback"]


def temporal_face_validity(df: pd.DataFrame) -> dict:
    by_hour = df.groupby("hour")["incident_impact"].sum()
    curve = [float(by_hour.get(h, 0.0)) for h in range(24)]
    peak_hour = int(by_hour.idxmax())
    return {"hour_curve": curve, "peak_hour": peak_hour,
            "peaks_at_commute": bool(peak_hour in config.PEAK_HOURS)}


def rank_stability(panel: pd.DataFrame) -> dict:
    if not len(panel):
        return {"mean_week_over_week_spearman": None, "n_week_pairs": 0}
    weeks = sorted(panel["week"].unique())
    wide = panel.pivot_table(index="cell_id", columns="week", values="impact")
    corrs = []
    for w1, w2 in zip(weeks[:-1], weeks[1:]):
        pair = wide[[w1, w2]].dropna()
        if len(pair) >= 3 and pair[w1].nunique() > 1 and pair[w2].nunique() > 1:
            c = spearmanr(pair[w1], pair[w2]).correlation
            if c is not None and not np.isnan(c):
                corrs.append(float(c))
    return {"mean_week_over_week_spearman": float(np.mean(corrs)) if corrs else None,
            "n_week_pairs": len(corrs)}


def build_validation(df: pd.DataFrame, panel: pd.DataFrame, model_metrics: dict) -> dict:
    predictive = {k: model_metrics.get(k) for k in _PREDICTIVE_KEYS}
    return {"predictive": predictive,
            "temporal": temporal_face_validity(df),
            "stability": rank_stability(panel)}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_validation.py -v`
Expected: PASS (3 passed)

- [ ] **Step 5: Commit**

```bash
git add pipeline/validation.py tests/test_validation.py
git commit -m "feat(insight): self-contained validation evidence artifact"
```

---

### Task 4: `coverage.py` — prescriptive coverage/ROI curve

"Patrol the top-K cells (in priority order) → address Y% of citywide congestion impact." A diminishing-returns curve plus headline numbers, fully precomputed so the live demo never depends on in-browser compute.

**Files:**
- Create: `pipeline/coverage.py`
- Test: `tests/test_coverage.py`

**Interfaces:**
- Consumes: hotspots DataFrame with the ranking column (`config.COVERAGE_RANK_COL`, default `"priority"`) and a value column (`"cis_raw"`).
- Produces: `coverage_curve(hotspots: pd.DataFrame, rank_col: str | None = None, value_col: str = "cis_raw") -> dict` returning:
  ```
  {"curve": [{"k": int, "coverage": float}, ...],   # k = 1..min(n, COVERAGE_MAX_K)
   "total_impact": float, "n_cells": int,
   "headline": {"k": int, "coverage": float,
                "target": float, "k_for_target": int}}
  ```
  `coverage` is the cumulative fraction of `value_col` covered by the top-k cells. `k_for_target` is the smallest k reaching `COVERAGE_HEADLINE_TARGET` (or `n_cells` if never reached).

- [ ] **Step 1: Write the failing test `tests/test_coverage.py`**

```python
import pandas as pd
from pipeline.coverage import coverage_curve


def _hot():
    return pd.DataFrame({
        "cell_id": ["a", "b", "c", "d"],
        "priority": [0.9, 0.7, 0.4, 0.1],
        "cis_raw":  [70.0, 20.0, 7.0, 3.0],
    })


def test_coverage_curve_monotonic_and_full():
    out = coverage_curve(_hot())
    cov = [pt["coverage"] for pt in out["curve"]]
    assert out["curve"][0]["k"] == 1
    assert abs(cov[0] - 0.70) < 1e-9              # top cell = 70/100
    assert abs(cov[-1] - 1.0) < 1e-9             # all cells -> 100%
    assert all(b >= a for a, b in zip(cov, cov[1:]))   # non-decreasing


def test_coverage_headline_numbers():
    out = coverage_curve(_hot())
    assert out["total_impact"] == 100.0
    assert out["n_cells"] == 4
    assert out["headline"]["k_for_target"] == 1   # top cell already covers 70% >= 50%


def test_coverage_handles_empty():
    out = coverage_curve(pd.DataFrame({"priority": [], "cis_raw": []}))
    assert out["n_cells"] == 0
    assert out["curve"] == []
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_coverage.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'pipeline.coverage'`

- [ ] **Step 3: Write `pipeline/coverage.py`**

```python
import pandas as pd
from pipeline import config


def coverage_curve(hotspots: pd.DataFrame, rank_col: str | None = None,
                   value_col: str = "cis_raw") -> dict:
    rank_col = rank_col or config.COVERAGE_RANK_COL
    n = int(len(hotspots))
    if n == 0:
        return {"curve": [], "total_impact": 0.0, "n_cells": 0,
                "headline": {"k": 0, "coverage": 0.0,
                             "target": config.COVERAGE_HEADLINE_TARGET, "k_for_target": 0}}
    h = hotspots.sort_values(rank_col, ascending=False).reset_index(drop=True)
    total = float(h[value_col].sum())
    cum = h[value_col].cumsum()
    cov = (cum / total) if total > 0 else cum * 0.0
    max_k = min(n, config.COVERAGE_MAX_K)
    curve = [{"k": int(k + 1), "coverage": float(cov.iloc[k])} for k in range(max_k)]
    hk = min(config.COVERAGE_HEADLINE_K, n)
    target = config.COVERAGE_HEADLINE_TARGET
    reached = cov >= target
    k_for_target = int(reached.values.argmax() + 1) if bool(reached.any()) else n
    return {"curve": curve, "total_impact": total, "n_cells": n,
            "headline": {"k": int(hk), "coverage": float(cov.iloc[hk - 1]),
                         "target": float(target), "k_for_target": k_for_target}}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_coverage.py -v`
Expected: PASS (3 passed)

- [ ] **Step 5: Commit**

```bash
git add pipeline/coverage.py tests/test_coverage.py
git commit -m "feat(insight): prescriptive coverage/ROI curve"
```

---

### Task 5: `export.py` — write `validation.json` and `coverage.json`

**Files:**
- Modify: `pipeline/export.py`
- Test: `tests/test_export.py`

**Interfaces:**
- Consumes: existing args + optional `validation` (dict) and `coverage` (dict).
- Produces: `write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta, validation=None, coverage=None) -> list`. When `validation`/`coverage` are provided, also writes `validation.json`/`coverage.json`. Backward-compatible: the existing 6-positional-arg call still works and writes the original five files only.

- [ ] **Step 1: Write the failing test** — append to `tests/test_export.py`:

```python
def test_writes_validation_and_coverage(tmp_path):
    from pipeline.export import write_artifacts
    hot = pd.DataFrame({"cell_id": ["a"], "priority": [0.5], "cis_raw": [1.0]})
    ts = pd.DataFrame({"cell_id": ["a"], "hour": [9]})
    off = pd.DataFrame({"vehicle_number": ["X"], "violations": [3]})
    val = {"predictive": {"auc": 0.7}, "temporal": {"peak_hour": 9}}
    cov = {"headline": {"k": 20, "coverage": 0.6}, "n_cells": 1}
    paths = write_artifacts(str(tmp_path), hot, ts, {"x": 1}, off, {"y": 2},
                            validation=val, coverage=cov)
    assert os.path.exists(os.path.join(str(tmp_path), "validation.json"))
    assert os.path.exists(os.path.join(str(tmp_path), "coverage.json"))
    loaded = json.load(open(os.path.join(str(tmp_path), "validation.json")))
    assert loaded["predictive"]["auc"] == 0.7
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_export.py::test_writes_validation_and_coverage -v`
Expected: FAIL — `validation.json` is not written (file does not exist).

- [ ] **Step 3: Implement — replace the body of `pipeline/export.py` `write_artifacts`**

Replace the current function (lines 8-23) with:

```python
def write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta,
                    validation=None, coverage=None) -> list:
    os.makedirs(out_dir, exist_ok=True)
    files = {
        "hotspots.json": _records(hotspots),
        "hotspot_timeseries.json": _records(timeseries),
        "repeat_offenders.json": _records(offenders),
        "city_kpis.json": kpis,
        "meta.json": meta,
    }
    if validation is not None:
        files["validation.json"] = validation
    if coverage is not None:
        files["coverage.json"] = coverage
    written = []
    for name, payload in files.items():
        path = os.path.join(out_dir, name)
        with open(path, "w") as f:
            json.dump(payload, f, separators=(",", ":"))
        written.append(path)
    return written
```

- [ ] **Step 4: Run tests to verify they pass** (new test + the original export test for backward-compat)

Run: `python -m pytest tests/test_export.py -v`
Expected: PASS (2 passed) — including the pre-existing `test_writes_valid_json`.

- [ ] **Step 5: Commit**

```bash
git add pipeline/export.py tests/test_export.py
git commit -m "feat(insight): export validation.json and coverage.json"
```

---

### Task 6: Wire `run.py` end-to-end + real-CSV divergence guard

**Files:**
- Modify: `pipeline/run.py`
- Test: `tests/test_gap.py` (append a real-CSV integration guard)

**Interfaces:**
- Consumes: `gap.enforcement_gap`, `gap.rank_divergence`, `validation.build_validation`, `coverage.coverage_curve`, `forecast.build_weekly_panel`.
- Produces: `run.main()` now adds gap columns to `hot`, builds `validation` and `coverage` dicts, folds gap rank-divergence + a validation summary into `meta`, and passes the two new artifacts to `export.write_artifacts`. Prints gap correlation and coverage headline in the sanity line.

- [ ] **Step 1: Write the failing test** — append to `tests/test_gap.py`:

```python
import os
import pytest
from pipeline import config as _cfg


@pytest.mark.skipif(not os.path.exists(_cfg.RAW_CSV), reason="raw CSV not present")
def test_real_csv_gap_fields_complete_and_divergence_recorded_honestly():
    # The dataset is a pure enforcement log: both gap axes (severity-weighted
    # impact and raw enforcement count) are derived from the SAME tickets, so the
    # ranks may not diverge enough to clear GAP_MAX_RANK_CORR. This guard does NOT
    # assert they diverge — true "high-congestion, low-enforcement" blind spots are
    # unprovable from enforcement-only data (selection bias; see the winning-angles
    # spec's demo-safe fallback). It asserts the pipeline produces COMPLETE, HONEST
    # gap fields end-to-end: both tiers populate and the divergence verdict is
    # recorded with real JSON-native types whatever its value.
    from pipeline import load, enrich, hotspots, forecast, priority, gap
    df = hotspots.assign_cells(enrich.enrich(load.load_violations(_cfg.RAW_CSV)))
    hot = hotspots.aggregate_hotspots(df)
    fields, metrics = forecast.forecast_fields(df)
    hot = hot.merge(fields, on="cell_id", how="left")
    hot = priority.priority_score(hot, dict(zip(fields["cell_id"], fields["risk_next_week"])))
    hot = gap.enforcement_gap(hot)
    for col in ("enforcement_count", "enforcement_gap", "gap_tier"):
        assert col in hot.columns, col
    assert {"under", "over"} <= set(hot["gap_tier"]), "gap should still rank divergent cells"
    div = gap.rank_divergence(hot)
    assert isinstance(div["gap_rank_correlation"], float)
    assert -1.0 <= div["gap_rank_correlation"] <= 1.0
    assert isinstance(div["gap_divergence_ok"], bool)
```

- [ ] **Step 2: Run test to verify it fails (or skips when no CSV)**

Run: `python -m pytest tests/test_gap.py::test_real_csv_gap_fields_complete_and_divergence_recorded_honestly -v`
Expected: SKIP if `data/...csv` absent; otherwise PASS — it imports modules from Tasks 1-2 (already present) and runs the chain. On this dataset `gap_divergence_ok` comes back **False** (impact and enforcement-count ranks correlate ~0.92, above `GAP_MAX_RANK_CORR = 0.9`); that is expected and recorded honestly — the test deliberately asserts complete/honest fields, NOT that divergence passed. (This is the spec's pre-decided fallback for enforcement-only data; do not lower the threshold to force a "pass".)

- [ ] **Step 3a: Rewire imports in `pipeline/run.py`** — replace line 3:

```python
from pipeline import (config, load, enrich, hotspots, timeseries, offenders,
                      forecast, priority, gap, validation, coverage, export)
```

- [ ] **Step 3b: Replace the priority→print region of `pipeline/run.py`** (current lines 17-25) with:

```python
    hot = priority.priority_score(hot, risk)
    hot = gap.enforcement_gap(hot)
    panel = forecast.build_weekly_panel(df)
    val = validation.build_validation(df, panel, metrics)
    cov = coverage.coverage_curve(hot)
    div = gap.rank_divergence(hot)
    meta = {"generated_at": dt.datetime.now().isoformat(timespec="seconds"),
            "rows": int(len(df)), "n_hotspots": int(len(hot)),
            "model": metrics, "weights": config.PRIORITY_WEIGHTS,
            "gap_rank_correlation": div["gap_rank_correlation"],
            "gap_divergence_ok": div["gap_divergence_ok"],
            "validation": {
                "predictive_auc": metrics["auc"],
                "rank_stability": val["stability"]["mean_week_over_week_spearman"],
                "peaks_at_commute": val["temporal"]["peaks_at_commute"]}}
    paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta,
                                   validation=val, coverage=cov)
    print(f"rows={len(df)} hotspots={len(hot)} critical={int(hot['is_critical'].sum())} "
          f"peak_hour={kpis['peak_hour']} auc={metrics['auc']} fallback={metrics['fallback']} "
          f"gap_corr={div['gap_rank_correlation']} "
          f"cover@{cov['headline']['k']}={round(cov['headline']['coverage'], 3)}")
    print("wrote:", *[p.split(os.sep)[-1] for p in paths])
```

(Note: `forecast.forecast_fields` already ran above this region and produced `fields`/`metrics`; `panel` is rebuilt here only for validation's rank-stability. `ts`, `kpis`, `off`, `risk` are unchanged from the existing body.)

- [ ] **Step 4: Run the full suite, then the pipeline on the real CSV**

Run: `python -m pytest -q`
Expected: PASS (whole suite; real-CSV guards run if the CSV is present, else skip).

Run: `python -m pipeline.run`
Expected: prints a sanity line ending with `gap_corr=<spearman value, ~0.92 on this dataset> cover@20=<fraction>` and `wrote:` listing **7** files including `validation.json` and `coverage.json`. Confirms artifacts exist in `artifacts/`. (`gap_corr ~0.92` and `meta.gap_divergence_ok=false` are expected and honest — not a failure.)

- [ ] **Step 5: Commit**

```bash
git add pipeline/run.py tests/test_gap.py
git commit -m "feat(insight): wire gap, validation, coverage into end-to-end run"
```

---

## Self-Review

**Spec coverage** (against `docs/superpowers/specs/2026-06-20-winning-angles-arc-design.md`):
- Beat 1 — enforcement gap (`enforcement_count`, `enforcement_gap`, `gap_tier`) → Task 2; empirical rank-divergence guard → Task 2 (`rank_divergence`) + Task 6 (meta + real-CSV test). ✓
- Beat 2 — `validation.json` (predictive validity reused from model, temporal face-validity, rank stability) → Task 3. The "(optional) external-match stat" is **deliberately omitted** per the no-external-data hard constraint. ✓
- Beat 3 — `coverage.json` (K→coverage% curve + headline N/Y) → Task 4. The in-browser what-if simulator is **Subproject 3 (web)**, out of scope here. ✓
- Beat 4 — demo wow (time-lapse, gap view) is **Subproject 3 (web)**, out of scope. The data it needs (`hotspot_timeseries.json`, gap tiers, coverage) is produced here. ✓
- Artifact/contract changes: `hotspots.json` gains gap fields (Task 2 + Task 6 merge); new `validation.json` + `coverage.json` (Tasks 3-5); `meta.json` gains `gap_rank_correlation` + validation summary (Task 6). ✓

**Placeholder scan:** No TBD/TODO. Every code step has runnable code; every run step has an exact command and expected output.

**Type consistency:** `enforcement_gap` (float), `gap_tier` (str), `enforcement_count` (int) defined in Task 2 and consumed unchanged downstream. `coverage_curve` returns the exact dict shape consumed by `export` (Task 5) and `run` (Task 6, reads `cov['headline']['k']`/`['coverage']`). `build_validation` keys (`predictive`/`temporal`/`stability`) match what Task 6 reads (`val['stability']['mean_week_over_week_spearman']`, `val['temporal']['peaks_at_commute']`). `rank_divergence` keys (`gap_rank_correlation`, `gap_divergence_ok`) match Task 6's meta + Task 2's test. Model-metrics keys reused by validation (`auc`, etc.) match `forecast.train_predict`'s emitted dict verbatim.

**Note for executor:** `COVERAGE_RANK_COL = "priority"` means the coverage curve measures *our prescription's* impact coverage, not the theoretical max (which would rank by `cis_raw`). That is intentional — the ROI claim is "follow this patrol order." If the real-CSV `gap_divergence_ok` ever comes back False, do **not** lower `GAP_MAX_RANK_CORR` to force a pass; per the spec's demo-safe fallback, lead with validation + ROI and soften the gap claim instead.
