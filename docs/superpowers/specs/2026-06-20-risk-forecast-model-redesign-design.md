# Risk-Forecast Model Redesign — Design Spec

**Date:** 2026-06-20
**Status:** Approved (pending written-spec review)
**Area:** `pipeline/forecast.py`, `pipeline/config.py`, artifacts, `models/risk_model.joblib`

## Problem

The current hotspot risk-forecast model cross-validates at **AUC ≈ 0.53** —
barely above a coin flip — yet ships as a live signal (`fallback=False`) feeding
the `w4 = 0.2` risk term in the enforcement priority score.

Root causes (from reading `pipeline/forecast.py`):

1. **Label/feature scale mismatch (primary).** The label is *per-cell-relative*
   — "will tomorrow beat **this cell's own** expanding 75th-percentile impact?"
   — but the strongest features (`prev_impact`, `roll3_impact`) are *absolute*.
   A chronically-busy junction has high prev_impact **and** a high threshold, so
   absolute magnitude carries almost no information about a *relative* spike. The
   only easily-learnable signal (cross-sectional "who is chronically bad") is
   deliberately normalized away.
2. **Intrinsically noisy target.** Daily impact in a ~110m cell
   (`CELL_PRECISION=3` → ~7,814 cells) is dominated by Poisson / patrol-schedule
   noise; "beats own 75th pct tomorrow" is near-unpredictable from short lags.
3. **Almost no cross-sectional features.** The only per-cell feature is
   `junction` (binary). No base rate, recent frequency, trend, or volatility.
4. **Sparsity.** Most cells have a handful of active days over ~150 days; the
   `min_periods=5` expanding quantile makes labels noisy for thin cells.
5. **Structural-only fallback.** The fallback trips only on too-few-rows or
   single-class label (`forecast.py:39`) — it **never inspects model quality**,
   so a 0.53 model is silently trusted.

## Goals

- A genuinely accurate, leakage-free risk forecast that **beats a naive
  persistence baseline** by a clear margin.
- A day-wise view for the UI **without** a separate fragile per-day model.
- An anomaly signal for cells heating up right now.
- A **quality-gated** fallback so the demo never depends on model quality —
  enforced in code, not just aspired to in `CLAUDE.md`.

## Non-goals

- No backend / live inference (architecture is locked: precompute → static JSON).
- No change to `CELL_PRECISION` or the formula-based Congestion Impact Score.
- No spatial-neighbor / festival-calendar features in v1 (possible later stretch).

## Approach: hybrid weekly model

Data spans Nov 2023 – Apr 2024 ≈ **21 weeks**. We build a weekly panel keyed
`(cell_id, week)`. Weekly aggregation is what removes the Poisson noise that sank
the daily model. Three components:

### 1. Weekly cross-sectional model (headliner)

A gradient-boosted **regressor** (`HistGradientBoostingRegressor`) predicts
`log1p(next_week_impact)` per cell. Prediction → `risk_next_week` ∈ [0,1] via
**cross-sectional percentile rank** within each prediction week. This replaces
the `w4` risk term consumed by `priority.py`.

**Features** (all leakage-free — computed from past/present only):

| Feature | Why |
|---|---|
| `base_rate` — expanding mean weekly impact | the chronic-hotspot signal the old model lacked |
| `prev_week`, `roll3_week` | short-term level |
| `trend` — recent slope (e.g. prev_week − roll3) | rising vs falling |
| `volatility` — rolling std | stability of the cell |
| `is_named_junction` | structural |
| `peak_share`, `heavy_share`, `repeat_share` (expanding) | structural composition |
| `week_of_year` / `month` | seasonality |

### 2. Day-of-week profile (day-wise view)

Per cell, the **leakage-free share of impact by weekday** — 7 floats summing to
1. UI decomposition:

```
forecast_daily[d] = weekly_forecast × dow_profile[d]
```

→ a Mon–Sun bar chart + a "tomorrow" readout, with `sum(forecast_daily) ==
weekly_forecast`. Descriptive (computed from history), not a separate model.
This is how day-wise visibility is delivered without re-introducing the
0.53-AUC daily-prediction trap.

### 3. Anomaly flag

Per cell, current impact vs its expanding baseline (z-score / ratio to 3-week
mean), flagged when recent activity is abnormally high **and** trending up.
Catches "this corridor is heating up now" regardless of horizon. Leakage-free.
Outputs `anomaly_flag` (bool) and `anomaly_score` (float). Thresholds in
`config.py`.

## Evaluation (leakage-free)

Forward-chaining CV over weeks (`TimeSeriesSplit` on the week index: train weeks
1..k, test k+1). Three metrics — "worst hotspots" is a ranking problem:

- **Spearman ρ** (predicted vs actual next-week impact) — rank fidelity (primary).
- **Precision@top-20%** — of cells flagged worst, how many truly land in the
  worst 20% (operational metric).
- **Top-quartile AUC** — continuity with the old `cv_auc` for the
  "0.53 → ?" story.

A **naive persistence baseline** ("rank by *last* week's impact") is computed on
the same folds; its metrics are reported alongside the model's in `meta.json`.

### Success criteria

- **Enforced (code-level gate):** the model must clear `RISK_MIN_AUC`
  (top-quartile AUC ≥ 0.6) **and** beat the persistence baseline on Spearman ρ,
  else the quality-gated fallback zeroes the risk term. This is the real,
  automatic bar.
- **Aspirational targets** (Spearman ρ ≥ 0.7, Precision@top-20% ≥ 0.7,
  top-quartile AUC ≥ 0.8) guided feature design but are not all enforced.
- **Achieved on the real CSV (Nov 2023 – Apr 2024):** top-quartile
  **AUC 0.83** (baseline 0.78), **Spearman 0.57** (baseline 0.47),
  **Precision@top-20% 0.60** (baseline 0.54) — clears the enforced gate and the
  AUC aspiration; Spearman and precision beat the baseline but fall short of the
  0.7 aspiration. Pitch the AUC (0.53 → 0.83) and the beats-baseline margin, not 0.7.
- Honest reporting of model **and** baseline numbers in `meta.json`.

## Quality-gated fallback (new)

After CV, force `fallback=True` (risk term → 0) if the model fails its own bar:

- top-quartile **AUC < `RISK_MIN_AUC`** (new `config.py` tunable, default `0.6`), **or**
- model **does not beat** the persistence baseline on Spearman ρ.

This enforces the `CLAUDE.md` guarantee ("demo never depends on model quality")
in code. Today's 0.53 model would auto-fall-back under this rule. The structural
fallback (too few weeks / single class) is retained.

## Artifact / contract changes

New per-cell fields (in `hotspots.json` and/or a forecast artifact):

- `risk_next_week` ∈ [0,1]
- `dow_profile` — 7 floats summing to 1
- `forecast_daily` — 7 floats, sum == weekly forecast
- `anomaly_flag` — bool
- `anomaly_score` — float

`meta.json`: model + baseline metrics (`spearman`, `precision_at_20`, `auc`),
`fallback` flag and reason. Persisted model: `models/risk_model.joblib`
(`{"model": regressor, "features": [...]}`). Artifacts stay aggregated/small.

## Config additions (`pipeline/config.py`)

- `RISK_MIN_AUC = 0.6` — quality-gate floor.
- Anomaly thresholds (z-score / ratio cutoff, min weeks of history).
- Weekly-panel params (min weeks per cell to be eligible).

## Testing (TDD — tests first)

- `build_weekly_panel`: correct weekly aggregation; **leakage assertions** —
  label uses the future week; every feature is invariant to shuffling future
  rows.
- Day-of-week profile: sums to 1, leakage-free, handles thin cells.
- Decomposition: `sum(forecast_daily) == weekly_forecast`.
- Anomaly: fires on a synthetic spike series, silent on a flat series.
- Training: returns all three metrics; **quality-gated fallback** triggers when
  AUC < floor or baseline not beaten; structural fallback on degenerate input.
- Regression guard on the real CSV: model **beats the persistence baseline**
  (Spearman) and **clears `RISK_MIN_AUC`** — mirroring the enforced gate, a test
  that would have caught today's 0.53. (Achieved AUC 0.83; see Success criteria.)

## Module boundaries

`pipeline/forecast.py` keeps a DataFrame-in / (dict + metrics)-out interface so
`run.py` wiring is minimal. Internally split into clear units: `build_weekly_panel`,
`dow_profile`, `anomaly`, `train_predict` (with baseline + quality gate). Each is
independently testable.
