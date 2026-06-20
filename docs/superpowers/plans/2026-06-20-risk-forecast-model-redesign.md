# Risk-Forecast Model Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the near-random (AUC 0.53) daily per-cell risk forecast with a weekly cross-sectional model plus day-of-week decomposition, an anomaly flag, and a quality-gated fallback.

**Architecture:** All offline Python in `pipeline/forecast.py`, DataFrame-in / (DataFrame + metrics)-out. A weekly panel keyed `(cell_id, week)` feeds a `HistGradientBoostingRegressor` predicting `log1p(next_week_impact)`; predictions become a percentile-rank `risk_next_week`. A descriptive day-of-week profile decomposes the weekly forecast into 7 daily values; an anomaly flag marks cells trending abnormally high. A quality gate forces the existing formula-only fallback when the model can't beat a persistence baseline or clear an AUC floor.

**Tech Stack:** pandas, numpy, scikit-learn (`HistGradientBoostingRegressor`, `TimeSeriesSplit`, `roc_auc_score`), scipy (`spearmanr`), joblib, pytest.

## Global Constraints

- No backend / live inference — precompute → static JSON only.
- Model trains/predicts on the permitted CSV only; no external data anywhere.
- Formula-only fallback must collapse the risk term (`w4 → 0`) so the demo never depends on model quality — enforced in code.
- `PRIORITY_WEIGHTS` must sum to 1.0 (unchanged: `cis 0.4, repeat 0.2, criticality 0.2, risk 0.2`).
- All scoring weights/thresholds live in `pipeline/config.py`.
- Artifacts stay aggregated/small; raw CSV never shipped.
- Leakage discipline: every model feature uses past/present only (`shift(1)` / expanding); only the label looks at the future week.
- Quality-gate floor: `RISK_MIN_AUC = 0.6` (default, in config).

---

### Task 1: Config constants for the redesigned model

**Files:**
- Modify: `pipeline/config.py` (append a new section)
- Test: `tests/test_config.py`

**Interfaces:**
- Produces: `config.RISK_MIN_AUC: float`, `config.RISK_MIN_WEEKS: int`, `config.ANOMALY_Z: float`, `config.ANOMALY_MIN_WEEKS: int`

- [ ] **Step 1: Write the failing test**

Add to `tests/test_config.py`:

```python
def test_risk_model_constants_present_and_sane():
    from pipeline import config
    assert 0.5 < config.RISK_MIN_AUC <= 1.0
    assert config.RISK_MIN_WEEKS >= 4
    assert config.ANOMALY_Z > 0
    assert config.ANOMALY_MIN_WEEKS >= 2
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_config.py::test_risk_model_constants_present_and_sane -v`
Expected: FAIL with `AttributeError: module 'pipeline.config' has no attribute 'RISK_MIN_AUC'`

- [ ] **Step 3: Implement — append to `pipeline/config.py`**

```python
# --- Risk-forecast model (weekly cross-sectional) ---
RISK_MIN_AUC = 0.6        # quality gate: top-quartile AUC floor; below -> fallback (w4=0)
RISK_MIN_WEEKS = 8        # need >= this many distinct weeks to train at all
ANOMALY_Z = 1.5           # z-score above a cell's expanding baseline to flag "heating up"
ANOMALY_MIN_WEEKS = 4     # need >= this much history before an anomaly can fire
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_config.py::test_risk_model_constants_present_and_sane -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pipeline/config.py tests/test_config.py
git commit -m "feat(forecast): add weekly-model + anomaly config constants"
```

---

### Task 2: Weekly panel with leakage-free features

Replaces the old `build_panel`. The old daily panel and its tests are removed in this task.

**Files:**
- Modify: `pipeline/forecast.py` (rewrite)
- Test: `tests/test_forecast.py` (replace old panel tests)

**Interfaces:**
- Produces: `WEEKLY_FEATURES: list[str]`; `build_weekly_panel(df: pd.DataFrame) -> pd.DataFrame` with columns `cell_id, week (Timestamp, Monday), impact, is_named_junction, base_rate, prev_week, roll3_week, trend, volatility, peak_share, week_of_year, next_week_impact`. Input `df` must have `cell_id, date, incident_impact, peak_factor, is_named_junction`.

- [ ] **Step 1: Write the failing tests** — replace the body of `tests/test_forecast.py` with:

```python
import os
import numpy as np
import pandas as pd
from pipeline.forecast import build_weekly_panel, WEEKLY_FEATURES, train_predict

def _df(n_weeks=14, seed=0):
    rng = np.random.default_rng(seed)
    days = pd.date_range("2024-01-01", periods=n_weeks * 7, freq="D")
    rows = []
    for d in days:
        peak_factor = 1.5 if d.dayofweek < 5 else 0.6
        # cell "a": busy named junction; cell "b": quiet side street
        rows.append({"cell_id": "a", "date": d.date(), "peak_factor": peak_factor,
                     "is_named_junction": True, "incident_impact": 8.0 + rng.normal(0, 1)})
        rows.append({"cell_id": "b", "date": d.date(), "peak_factor": 0.6,
                     "is_named_junction": False, "incident_impact": 1.0 + rng.normal(0, 0.2)})
    return pd.DataFrame(rows)

def test_panel_columns_and_label():
    panel = build_weekly_panel(_df())
    for col in WEEKLY_FEATURES + ["cell_id", "week", "impact", "next_week_impact"]:
        assert col in panel.columns, col
    assert panel["next_week_impact"].notna().all()

def test_features_are_leakage_free():
    # Mutating the FINAL week's impact must not change any feature on earlier rows;
    # it may only change the label of the second-to-last week.
    df = _df()
    base = build_weekly_panel(df).sort_values(["cell_id", "week"]).reset_index(drop=True)
    bumped = df.copy()
    last_week_mask = pd.to_datetime(bumped["date"]) >= pd.Timestamp("2024-01-01") + pd.Timedelta(weeks=13)
    bumped.loc[last_week_mask, "incident_impact"] += 1000.0
    after = build_weekly_panel(bumped).sort_values(["cell_id", "week"]).reset_index(drop=True)
    # align on all rows except the very last week per cell
    early = base["week"] < base["week"].max()
    pd.testing.assert_frame_equal(
        base.loc[early, WEEKLY_FEATURES].reset_index(drop=True),
        after.loc[early.values, WEEKLY_FEATURES].reset_index(drop=True),
    )
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_forecast.py::test_panel_columns_and_label tests/test_forecast.py::test_features_are_leakage_free -v`
Expected: FAIL with `ImportError: cannot import name 'build_weekly_panel'`

- [ ] **Step 3: Implement — replace `pipeline/forecast.py` with (panel section first)**

```python
import os
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import roc_auc_score
from scipy.stats import spearmanr
from pipeline import config

WEEKLY_FEATURES = ["base_rate", "prev_week", "roll3_week", "trend",
                   "volatility", "is_named_junction", "peak_share", "week_of_year"]

def _week_key(dates: pd.Series) -> pd.Series:
    d = pd.to_datetime(dates)
    return (d - pd.to_timedelta(d.dt.dayofweek, unit="D")).dt.normalize()

def build_weekly_panel(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["week"] = _week_key(d["date"])
    peak = (d["peak_factor"] >= config.PEAK_FACTOR["peak"]).astype(float)
    d["_peak_impact"] = peak * d["incident_impact"]
    wk = (d.groupby(["cell_id", "week"])
          .agg(impact=("incident_impact", "sum"),
               peak_impact=("_peak_impact", "sum"),
               is_named_junction=("is_named_junction", "first"))
          .reset_index()
          .sort_values(["cell_id", "week"]).reset_index(drop=True))
    g = wk.groupby("cell_id")["impact"]
    wk["prev_week"] = g.shift(1).fillna(0.0)
    wk["roll3_week"] = (g.shift(1).rolling(3, min_periods=1).mean()
                        .reset_index(level=0, drop=True).fillna(0.0))
    wk["base_rate"] = (g.apply(lambda s: s.shift(1).expanding().mean())
                       .reset_index(level=0, drop=True).fillna(0.0))
    wk["volatility"] = (g.apply(lambda s: s.shift(1).expanding(min_periods=2).std())
                        .reset_index(level=0, drop=True).fillna(0.0))
    wk["trend"] = (wk["prev_week"] - wk["roll3_week"]).fillna(0.0)
    gp = wk.groupby("cell_id")
    cum_peak = (gp["peak_impact"].apply(lambda s: s.shift(1).expanding().sum())
                .reset_index(level=0, drop=True))
    cum_tot = (gp["impact"].apply(lambda s: s.shift(1).expanding().sum())
               .reset_index(level=0, drop=True))
    wk["peak_share"] = (cum_peak / cum_tot.replace(0, np.nan)).fillna(0.0)
    wk["is_named_junction"] = wk["is_named_junction"].astype(int)
    wk["week_of_year"] = wk["week"].dt.isocalendar().week.astype(int)
    wk["next_week_impact"] = wk.groupby("cell_id")["impact"].shift(-1)
    wk = wk.dropna(subset=["next_week_impact"]).reset_index(drop=True)
    return wk.drop(columns=["peak_impact"])
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_forecast.py::test_panel_columns_and_label tests/test_forecast.py::test_features_are_leakage_free -v`
Expected: PASS (both)

- [ ] **Step 5: Commit**

```bash
git add pipeline/forecast.py tests/test_forecast.py
git commit -m "feat(forecast): leakage-free weekly panel with cross-sectional features"
```

---

### Task 3: Weekly regressor — CV metrics, persistence baseline, quality-gated fallback

**Files:**
- Modify: `pipeline/forecast.py` (append model code)
- Test: `tests/test_forecast.py` (append)

**Interfaces:**
- Consumes: `build_weekly_panel`, `WEEKLY_FEATURES`, `config.RISK_MIN_AUC`, `config.RISK_MIN_WEEKS`.
- Produces: `train_predict(panel: pd.DataFrame, model_out: str | None = None) -> tuple[pd.DataFrame, dict]`. The DataFrame is indexed by `cell_id` with columns `risk_next_week` (float 0-1) and `weekly_forecast` (float ≥ 0, = `expm1(pred)`). The metrics dict has keys `auc, spearman, precision_at_20, baseline_auc, baseline_spearman, baseline_precision_at_20, n_train, fallback, fallback_reason`. On any fallback, every `risk_next_week`/`weekly_forecast` is 0.0 and `fallback` is True.

- [ ] **Step 1: Write the failing tests** — append to `tests/test_forecast.py`:

```python
def test_train_predict_returns_fields_and_metrics():
    fields, metrics = train_predict(build_weekly_panel(_df(seed=1)))
    assert set(fields.index) == {"a", "b"}
    assert {"risk_next_week", "weekly_forecast"} <= set(fields.columns)
    assert ((fields["risk_next_week"] >= 0) & (fields["risk_next_week"] <= 1)).all()
    for k in ["auc", "spearman", "precision_at_20", "baseline_spearman", "fallback"]:
        assert k in metrics

def test_fallback_on_tiny_data(tmp_path):
    tiny = pd.DataFrame({"cell_id": ["a", "a"], "date": [pd.Timestamp("2024-01-01").date(),
                         pd.Timestamp("2024-01-08").date()], "peak_factor": [1.5, 1.5],
                         "is_named_junction": [True, True], "incident_impact": [5.0, 6.0]})
    fields, metrics = train_predict(build_weekly_panel(tiny), model_out=str(tmp_path / "m.joblib"))
    assert metrics["fallback"] is True
    assert (fields["risk_next_week"] == 0.0).all()

def test_persists_model_when_not_fallback(tmp_path):
    out = str(tmp_path / "risk_model.joblib")
    fields, metrics = train_predict(build_weekly_panel(_df(seed=2)), model_out=out)
    if not metrics["fallback"]:
        assert os.path.exists(out)
        blob = __import__("joblib").load(out)
        assert blob["features"] == WEEKLY_FEATURES
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_forecast.py -k "train_predict or fallback or persists" -v`
Expected: FAIL with `ImportError`/`AttributeError` for `train_predict`

- [ ] **Step 3: Implement — append to `pipeline/forecast.py`**

```python
def _make_reg():
    return HistGradientBoostingRegressor(max_iter=300, learning_rate=0.06, random_state=0)

def _precision_at_k(y_true, y_pred, frac=0.2):
    n = len(y_true)
    k = max(1, int(round(n * frac)))
    top = set(np.argsort(-np.asarray(y_pred))[:k].tolist())
    truth = set(np.argsort(-np.asarray(y_true))[:k].tolist())
    return len(top & truth) / k

def _topq_auc(y_true, y_pred):
    yt = np.asarray(y_true, dtype=float)
    thr = np.quantile(yt, 0.75)
    label = (yt >= thr).astype(int)
    if len(set(label.tolist())) < 2:
        return None
    return roc_auc_score(label, y_pred)

def _mean(xs):
    xs = [v for v in xs if v is not None and not np.isnan(v)]
    return float(np.mean(xs)) if xs else None

def _empty_fields(cells):
    return pd.DataFrame({"risk_next_week": 0.0, "weekly_forecast": 0.0},
                        index=pd.Index(cells, name="cell_id"))

def train_predict(panel: pd.DataFrame, model_out: str | None = None):
    cells = sorted(panel["cell_id"].unique()) if len(panel) else []
    def fb(reason, extra=None):
        m = {"auc": None, "spearman": None, "precision_at_20": None,
             "baseline_auc": None, "baseline_spearman": None, "baseline_precision_at_20": None,
             "n_train": int(len(panel)), "fallback": True, "fallback_reason": reason}
        if extra:
            m.update(extra)
        return _empty_fields(cells), m
    n_weeks = panel["week"].nunique() if len(panel) else 0
    if len(panel) < 30 or n_weeks < config.RISK_MIN_WEEKS:
        return fb("insufficient_data")
    p = panel.sort_values("week").reset_index(drop=True)
    X = p[WEEKLY_FEATURES]
    y = np.log1p(p["next_week_impact"].clip(lower=0).to_numpy())
    uw = np.sort(p["week"].unique())
    spear, prec, aucs, bspear, bprec, baucs = [], [], [], [], [], []
    for tr_i, te_i in TimeSeriesSplit(n_splits=4).split(uw):
        train_weeks, test_weeks = set(uw[tr_i]), set(uw[te_i])
        trm = p["week"].isin(train_weeks).to_numpy()
        tem = p["week"].isin(test_weeks).to_numpy()
        if trm.sum() < 10 or tem.sum() < 5:
            continue
        m = _make_reg().fit(X[trm], y[trm])
        pred = m.predict(X[tem])
        yt = p.loc[tem, "next_week_impact"].to_numpy()
        base = p.loc[tem, "prev_week"].to_numpy()  # persistence baseline
        spear.append(spearmanr(yt, pred).correlation); prec.append(_precision_at_k(yt, pred))
        aucs.append(_topq_auc(yt, pred))
        bspear.append(spearmanr(yt, base).correlation); bprec.append(_precision_at_k(yt, base))
        baucs.append(_topq_auc(yt, base))
    auc, sp, pr = _mean(aucs), _mean(spear), _mean(prec)
    b_auc, b_sp, b_pr = _mean(baucs), _mean(bspear), _mean(bprec)
    metrics_core = {"auc": auc, "spearman": sp, "precision_at_20": pr,
                    "baseline_auc": b_auc, "baseline_spearman": b_sp,
                    "baseline_precision_at_20": b_pr}
    beats_baseline = sp is not None and b_sp is not None and sp > b_sp
    if auc is None or auc < config.RISK_MIN_AUC or not beats_baseline:
        return fb("low_quality", metrics_core)
    final = _make_reg().fit(X, y)
    if model_out:
        os.makedirs(os.path.dirname(model_out), exist_ok=True)
        joblib.dump({"model": final, "features": WEEKLY_FEATURES}, model_out)
    latest = (p.assign(_pred=final.predict(X)).sort_values("week")
              .groupby("cell_id").tail(1).copy())
    latest["risk_next_week"] = latest["_pred"].rank(pct=True)
    latest["weekly_forecast"] = np.expm1(latest["_pred"]).clip(lower=0.0)
    fields = (latest.set_index("cell_id")[["risk_next_week", "weekly_forecast"]]
              .reindex(cells).fillna(0.0))
    metrics = {**metrics_core, "n_train": int(len(p)),
               "fallback": False, "fallback_reason": None}
    return fields, metrics
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_forecast.py -k "train_predict or fallback or persists" -v`
Expected: PASS (all three)

- [ ] **Step 5: Commit**

```bash
git add pipeline/forecast.py tests/test_forecast.py
git commit -m "feat(forecast): weekly regressor with baseline + quality-gated fallback"
```

---

### Task 4: Day-of-week profile and daily decomposition

**Files:**
- Modify: `pipeline/forecast.py` (append)
- Test: `tests/test_forecast.py` (append)

**Interfaces:**
- Consumes: enriched `df` with `cell_id, date, incident_impact`; `weekly_forecast` from `train_predict` fields.
- Produces: `dow_profile(df: pd.DataFrame) -> pd.DataFrame` indexed by `cell_id`, one column `dow_profile` holding a 7-float list (Mon..Sun) summing to 1.0 (uniform `1/7` for cells with zero impact). `forecast_daily(weekly_forecast: pd.Series, profiles: pd.DataFrame) -> pd.Series` mapping `cell_id -> list[7]` where `sum(list) == weekly_forecast[cell]`.

- [ ] **Step 1: Write the failing tests** — append:

```python
from pipeline.forecast import dow_profile, forecast_daily

def test_dow_profile_sums_to_one():
    prof = dow_profile(_df())
    for v in prof["dow_profile"]:
        assert len(v) == 7
        assert abs(sum(v) - 1.0) < 1e-9

def test_forecast_daily_decomposes_weekly():
    df = _df()
    prof = dow_profile(df)
    wf = pd.Series({"a": 70.0, "b": 7.0})
    daily = forecast_daily(wf, prof)
    for cell in ["a", "b"]:
        assert abs(sum(daily[cell]) - wf[cell]) < 1e-6
        assert len(daily[cell]) == 7
```

- [ ] **Step 2: Run to verify fail**

Run: `python -m pytest tests/test_forecast.py -k "dow_profile or decomposes" -v`
Expected: FAIL with `ImportError: cannot import name 'dow_profile'`

- [ ] **Step 3: Implement — append to `pipeline/forecast.py`**

```python
def dow_profile(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["_dow"] = pd.to_datetime(d["date"]).dt.dayofweek
    by = (d.groupby(["cell_id", "_dow"])["incident_impact"].sum()
          .unstack("_dow").reindex(columns=range(7)).fillna(0.0))
    totals = by.sum(axis=1)
    shares = by.div(totals.replace(0, np.nan), axis=0)
    shares = shares.fillna(1.0 / 7.0)  # uniform when a cell has no impact
    out = pd.DataFrame(index=shares.index)
    out["dow_profile"] = [list(map(float, row)) for row in shares.to_numpy()]
    out.index.name = "cell_id"
    return out

def forecast_daily(weekly_forecast: pd.Series, profiles: pd.DataFrame) -> pd.Series:
    res = {}
    for cell, wf in weekly_forecast.items():
        prof = profiles["dow_profile"].get(cell, [1.0 / 7.0] * 7)
        res[cell] = [float(wf) * p for p in prof]
    return pd.Series(res)
```

- [ ] **Step 4: Run to verify pass**

Run: `python -m pytest tests/test_forecast.py -k "dow_profile or decomposes" -v`
Expected: PASS (both)

- [ ] **Step 5: Commit**

```bash
git add pipeline/forecast.py tests/test_forecast.py
git commit -m "feat(forecast): day-of-week profile + weekly->daily decomposition"
```

---

### Task 5: Anomaly flag for cells heating up

**Files:**
- Modify: `pipeline/forecast.py` (append)
- Test: `tests/test_forecast.py` (append)

**Interfaces:**
- Consumes: weekly `panel` from `build_weekly_panel`; `config.ANOMALY_Z`, `config.ANOMALY_MIN_WEEKS`.
- Produces: `anomaly(panel: pd.DataFrame) -> pd.DataFrame` indexed by `cell_id` with columns `anomaly_score` (float; z-score of the latest week vs the cell's prior expanding baseline) and `anomaly_flag` (bool; True when `anomaly_score >= ANOMALY_Z` and the cell is trending up `prev_week > roll3_week`). Cells with `< ANOMALY_MIN_WEEKS` history get score 0.0 / flag False.

- [ ] **Step 1: Write the failing tests** — append:

```python
from pipeline.forecast import anomaly

def _spiking_df():
    days = pd.date_range("2024-01-01", periods=12 * 7, freq="D")
    rows = []
    for i, d in enumerate(days):
        wk = i // 7
        # flat cell "flat"; cell "spike" jumps hard in the final two weeks
        rows.append({"cell_id": "flat", "date": d.date(), "peak_factor": 0.6,
                     "is_named_junction": False, "incident_impact": 2.0})
        spike = 2.0 if wk < 10 else 40.0
        rows.append({"cell_id": "spike", "date": d.date(), "peak_factor": 1.5,
                     "is_named_junction": True, "incident_impact": spike})
    return pd.DataFrame(rows)

def test_anomaly_fires_on_spike_not_flat():
    panel = build_weekly_panel(_spiking_df())
    a = anomaly(panel)
    assert bool(a.loc["spike", "anomaly_flag"]) is True
    assert bool(a.loc["flat", "anomaly_flag"]) is False
```

- [ ] **Step 2: Run to verify fail**

Run: `python -m pytest tests/test_forecast.py::test_anomaly_fires_on_spike_not_flat -v`
Expected: FAIL with `ImportError: cannot import name 'anomaly'`

- [ ] **Step 3: Implement — append to `pipeline/forecast.py`**

```python
def anomaly(panel: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for cell, g in panel.sort_values("week").groupby("cell_id"):
        impact = g["impact"].to_numpy(dtype=float)
        score, flag = 0.0, False
        if len(impact) >= config.ANOMALY_MIN_WEEKS:
            prior = impact[:-1]
            mu, sd = float(prior.mean()), float(prior.std())
            if sd > 1e-9:
                score = (impact[-1] - mu) / sd
            trending = bool(g["prev_week"].iloc[-1] > g["roll3_week"].iloc[-1])
            flag = bool(score >= config.ANOMALY_Z and trending)
        rows.append({"cell_id": cell, "anomaly_score": float(score), "anomaly_flag": flag})
    return pd.DataFrame(rows).set_index("cell_id")
```

- [ ] **Step 4: Run to verify pass**

Run: `python -m pytest tests/test_forecast.py::test_anomaly_fires_on_spike_not_flat -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pipeline/forecast.py tests/test_forecast.py
git commit -m "feat(forecast): anomaly flag for cells trending abnormally high"
```

---

### Task 6: Assemble fields, wire `run.py`, export, and guard against regression on the real CSV

**Files:**
- Modify: `pipeline/forecast.py` (append `forecast_fields`)
- Modify: `pipeline/run.py` (rewire forecast calls + meta + print)
- Test: `tests/test_forecast.py` (append assembler + real-CSV guard)

**Interfaces:**
- Consumes: `build_weekly_panel`, `train_predict`, `dow_profile`, `forecast_daily`, `anomaly`.
- Produces: `forecast_fields(df: pd.DataFrame, model_out: str | None = None) -> tuple[pd.DataFrame, dict]`. The DataFrame has a `cell_id` column plus `risk_next_week, weekly_forecast, dow_profile, forecast_daily, anomaly_flag, anomaly_score`, one row per cell. The dict is the `train_predict` metrics. `run.py` merges these columns onto `hot`, derives `risk_by_cell = dict(zip(fields.cell_id, fields.risk_next_week))` for `priority.priority_score`, and puts metrics in `meta["model"]`.

- [ ] **Step 1: Write the failing tests** — append:

```python
from pipeline.forecast import forecast_fields

def test_forecast_fields_one_row_per_cell():
    fields, metrics = forecast_fields(_df(seed=3))
    assert set(fields["cell_id"]) == {"a", "b"}
    for col in ["risk_next_week", "weekly_forecast", "dow_profile",
                "forecast_daily", "anomaly_flag", "anomaly_score"]:
        assert col in fields.columns
    assert all(len(v) == 7 for v in fields["dow_profile"])

import pytest
from pipeline import config as _cfg

@pytest.mark.skipif(not os.path.exists(_cfg.RAW_CSV), reason="raw CSV not present")
def test_real_csv_beats_persistence_and_clears_floor():
    from pipeline import load, enrich, hotspots
    df = hotspots.assign_cells(enrich.enrich(load.load_violations(_cfg.RAW_CSV)))
    panel = build_weekly_panel(df)
    _, m = train_predict(panel)
    assert m["fallback"] is False, f"fell back: {m['fallback_reason']} (auc={m['auc']})"
    assert m["auc"] >= _cfg.RISK_MIN_AUC
    assert m["spearman"] > m["baseline_spearman"]
```

- [ ] **Step 2: Run to verify fail**

Run: `python -m pytest tests/test_forecast.py::test_forecast_fields_one_row_per_cell -v`
Expected: FAIL with `ImportError: cannot import name 'forecast_fields'`

- [ ] **Step 3a: Implement — append `forecast_fields` to `pipeline/forecast.py`**

```python
def forecast_fields(df: pd.DataFrame, model_out: str | None = None):
    panel = build_weekly_panel(df)
    fields, metrics = train_predict(panel, model_out=model_out)
    prof = dow_profile(df)
    daily = forecast_daily(fields["weekly_forecast"], prof)
    anom = anomaly(panel)
    cells = list(fields.index)
    out = pd.DataFrame({"cell_id": cells})
    out["risk_next_week"] = out["cell_id"].map(fields["risk_next_week"]).fillna(0.0)
    out["weekly_forecast"] = out["cell_id"].map(fields["weekly_forecast"]).fillna(0.0)
    out["dow_profile"] = out["cell_id"].map(prof["dow_profile"]).apply(
        lambda v: v if isinstance(v, list) else [1.0 / 7.0] * 7)
    out["forecast_daily"] = out["cell_id"].map(daily).apply(
        lambda v: v if isinstance(v, list) else [0.0] * 7)
    out["anomaly_flag"] = out["cell_id"].map(anom["anomaly_flag"]).fillna(False).astype(bool)
    out["anomaly_score"] = out["cell_id"].map(anom["anomaly_score"]).fillna(0.0).astype(float)
    return out, metrics
```

- [ ] **Step 3b: Rewire `pipeline/run.py`** — replace the forecast/priority/meta/print region (currently lines 13-23) with:

```python
    model_out = os.path.join(config.ROOT, "models", "risk_model.joblib")
    fields, metrics = forecast.forecast_fields(df, model_out=model_out)
    hot = hot.merge(fields, on="cell_id", how="left")
    risk = dict(zip(fields["cell_id"], fields["risk_next_week"]))
    hot = priority.priority_score(hot, risk)
    meta = {"generated_at": dt.datetime.now().isoformat(timespec="seconds"),
            "rows": int(len(df)), "n_hotspots": int(len(hot)),
            "model": metrics, "weights": config.PRIORITY_WEIGHTS}
    paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta)
    print(f"rows={len(df)} hotspots={len(hot)} critical={int(hot['is_critical'].sum())} "
          f"peak_hour={kpis['peak_hour']} auc={metrics['auc']} "
          f"baseline_auc={metrics['baseline_auc']} fallback={metrics['fallback']}")
    print("wrote:", *[p.split('/')[-1] for p in paths])
```

(Note: `forecast.build_panel`/`forecast.train_predict` are no longer called from `run.py`; `forecast` is already imported.)

- [ ] **Step 4: Run the targeted tests, then the full suite, then the pipeline**

Run: `python -m pytest tests/test_forecast.py -v`
Expected: PASS (all, including the real-CSV guard if the CSV is present)

Run: `python -m pytest -q`
Expected: PASS (whole suite; `test_priority.py` still green since `priority_score` is unchanged)

Run: `python -m pipeline.run`
Expected: prints a line with `auc=<value> baseline_auc=<value> fallback=False` and `auc` comfortably above 0.6; `wrote:` lists the 5 artifacts. Confirms the 0.53 regression is gone.

- [ ] **Step 5: Commit**

```bash
git add pipeline/forecast.py pipeline/run.py tests/test_forecast.py
git commit -m "feat(forecast): assemble per-cell fields, wire pipeline, real-CSV guard"
```

---

## Notes for the implementer

- Run everything from the repo root with the venv active (`source venv/bin/activate`); imports are `pipeline.*`.
- `scipy` ships with scikit-learn, so `from scipy.stats import spearmanr` needs no new dependency.
- `spearmanr(...).correlation` can be `nan` when a fold's predictions are constant; `_mean` already drops `nan`.
- The new per-cell columns (`dow_profile`, `forecast_daily` as lists) serialize cleanly through `export._records` (`df.to_json`).
- If the real-CSV guard ever fails with a borderline `auc`, that is the quality gate doing its job — investigate features before relaxing `RISK_MIN_AUC`; do not lower the floor to force a pass.
