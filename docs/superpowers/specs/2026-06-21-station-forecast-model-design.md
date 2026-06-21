# Strait AI — Station Forecast Model Design (Phase 2a)

**Date:** 2026-06-21
**Status:** Approved design, ready for implementation plan
**Phase:** 2a of Phase 2. The dependency for the Phase-2b Forecast dashboard page (parked,
decisions recorded in `.superpowers/sdd/phase2-dashboard-decisions.md`).

---

## 1. Problem

The current pipeline emits per-hotspot "forecast" fields (`risk_next_week`, `weekly_forecast`,
`forecast_daily`) but: (a) `forecast_daily` is **not a forecast** — it is the historical day-of-week
profile reused as a 7-day shape; (b) there is **no expected-count forecast** and **no prediction
interval**; (c) per-hotspot week-to-week is largely **noise** (measured: persistence R² = −0.15 on
log-impact, median 4 weeks of history per hotspot). A credible Forecast page needs real, honest
forward predictions with uncertainty — not a dressed-up historical average.

## 2. Goal

Build the honest best forecast this data supports, with full mainstream benchmark scores reported on
held-out future weeks. Two layers, each at the granularity where signal genuinely exists:

- **Layer 1 — Station-level numeric forecast.** Next-week **expected violation count** and **expected
  impact** per police station (54 stations, 21–23 weeks each), with an **80% prediction interval**.
- **Layer 2 — Per-hotspot risk ranking.** "Which hotspots stay hot next week" (the existing validated
  classifier, AUC ~0.82) + the "heating up" anomaly flags. A ranking, not a fabricated per-hotspot
  count.

## 3. Evidence (measured — don't re-derive)

Walk-forward (TimeSeriesSplit), log-target, leakage-free, on the real data:

- **Per-hotspot weekly is noise:** persistence R² = −0.15; only ~1,397 of 4,714 hotspots have ≥8 weeks
  (median 4). → per-hotspot numeric forecasting is NOT honest. Confirmed.
- **Station-level is forecastable:** all 54 stations have 21–23 weeks; corr(base_rate, next) = 0.87.
- **Exhaustive honest model search (the ceiling):**
  - Count: base-rate R² 0.656; **HGB-full + base-rate blend = 0.669 (winner)**; RF-full 0.662; Ridge 0.448.
  - Impact: base-rate R² 0.683; **HGB-full + base-rate blend = 0.684 (winner)**; RF-full 0.677; Ridge 0.445.
- **Conclusion:** the **ensemble (HGBR-full blended 50/50 with base-rate)** is the measured honest best,
  R² **~0.67 (count) / ~0.68 (impact)**, beating both the pure model and the base-rate baseline. This is
  the genuine ceiling; a higher R² on this data would indicate leakage. Deep learning is rejected: with
  ~1,200 station-week rows it would overfit — gradient-boosted tree ensembles are the correct tool for
  small tabular time series.

## 4. Scope & Constraints (locked)

- **Permitted dataset only.** All features derived from the one CSV (no external data, no weather/event
  feeds). Indian-calendar holiday flags were considered and deferred (kept out of this build).
- **No new heavy dependencies.** All sklearn (`HistGradientBoostingRegressor`, `TimeSeriesSplit`).
  No DL frameworks.
- **No leakage.** Walk-forward only (train weeks 1..k, test k+1). Targets are `shift(-1)`; all features
  use only `.shift(1)`/expanding/rolling on PAST weeks. Never random splits.
- **Honest reporting.** Report the REAL backtested scores (~0.67–0.68), framed as the proven ceiling.
  No inflated/hero accuracy numbers. The dashboard shows operational forecasts, not model-quality stats
  (per the parked dashboard honesty decision; model metrics live in `validation.json`/`meta.json` and
  the pitch, not as a dashboard hero badge).
- **Static, offline.** Model trains offline; the browser does no ML. Formula/base-rate fallback
  preserved so the demo never depends on model quality.
- **Thresholds in `pipeline/config.py`** (project convention).

## 5. Architecture

A new `pipeline/station_forecast.py` builds the station weekly panel, trains the ensemble with
walk-forward CV, calibrates the prediction interval, and emits per-station forecasts + metrics. The
existing per-hotspot `forecast.py` (risk classifier + anomalies) is **kept** as Layer 2 — unchanged.
`run.py` calls the new module and exports a new `station_forecast.json`. Built via the
**ml-model-trainer** skill (analyze → select → cross-validate → metrics → persist).

---

## 6. Section 1 — Station weekly panel + features

`station_forecast.build_station_panel(df) -> DataFrame` (one row per station-week):
- Aggregates: `count` (violations), `impact` (sum incident_impact), `peak_impact`.
- Features (all from PAST weeks only — `.shift(1)`/expanding/rolling): `prev`, `base` (expanding mean),
  `roll3`, `roll5`, `ewm` (span 4), `vol` (expanding std), `trend` (prev − roll3), `lag2`, `peak_share`
  (cumulative), cyclical week-of-year `week_sin`/`week_cos`.
- Targets: `next_count` = `count.shift(-1)`, `next_impact` = `impact.shift(-1)`. Drop rows without a
  next-week label.

## 7. Section 2 — The ensemble model + walk-forward CV

`station_forecast.train_forecast(panel) -> (per_station_forecast, metrics)`:
- For each target (count, impact): train `HistGradientBoostingRegressor` (full features, tuned:
  `max_iter≈500, learning_rate≈0.03, max_leaf_nodes≈15`) on `log1p(target)`, then **blend the
  prediction 50/50 with the base-rate** (`base` feature) — the measured winner. (Blend weight is a
  config constant; ml-model-trainer may tune it.)
- **Walk-forward CV** (`TimeSeriesSplit`, n_splits=5) for honest metrics; compare against TWO baselines:
  persistence (`prev`) and base-rate (`base`).
- **Quality gate + fallback:** if the ensemble does not beat base-rate on held-out weeks (it does, but
  guard anyway), fall back to the pure base-rate forecast and record `fallback=True` with the reason.
  The demo never breaks.
- Final model fit on all weeks, persisted to `models/station_forecast.joblib`.

## 8. Section 3 — 80% prediction interval

`station_forecast` calibrates the interval from **held-out residual quantiles** (split-conformal style):
collect walk-forward residuals (`log1p(actual) − log1p(pred)`), take the 10th/90th percentiles, apply
around each station's point prediction, then `expm1` back. ml-model-trainer verifies **empirical
coverage ≈ 80%** (≈80% of held-out actuals fall in [p10, p90]) and reports coverage + mean band width
(sharpness). (Native quantile-loss HGBR is an alternative the analyze step may compare; ship whichever
calibrates better.)

## 9. Section 4 — Metrics & artifacts

**Metrics (walk-forward, for count AND impact, model vs persistence vs base-rate):** R², MAE, RMSE,
MAPE, interval coverage, sharpness. Written to `validation.json` (a `station_forecast` block) and a
summary into `meta.json`.

**`station_forecast.json` (new artifact):** per station — `name`, `expected_count`, `count_lo`,
`count_hi`, `expected_impact`, `impact_lo`, `impact_hi`, `n_weeks`, `fallback`. Aggregated/small (54 rows).

**Layer 2 unchanged:** the per-hotspot `risk_next_week`/`anomaly_flag` fields stay as-is on
`hotspots.json` (the existing classifier is Layer 2).

## 10. Section 5 — Testing

`tests/test_station_forecast.py`:
- Panel: one row per station-week; features use only past weeks (assert no `next_*` leakage into a
  feature — e.g. a synthetic increasing series where a leaked feature would give impossible R²).
- Walk-forward harness returns metrics dicts with the required keys; baselines computed correctly.
- Interval: synthetic data where ~80% coverage is checkable; `count_lo ≤ expected_count ≤ count_hi`.
- Fallback: when forced (e.g. too few weeks), returns base-rate forecast with `fallback=True`.
- `run.py`/`export.py`: `station_forecast.json` is written; existing artifacts unaffected.
- Real-data validation gate (in the plan): R² in the proven band (~0.65–0.70), coverage ≈ 80%, ensemble
  beats base-rate, top-forecast stations are plausible.

## 11. Success criteria

- Real, leakage-free station forecasts (count + impact + 80% interval), R² ~0.67–0.68, **beating both
  baselines**, coverage ≈ 80%, reported with the full metric suite.
- Per-hotspot risk ranking (Layer 2) preserved (AUC ~0.82).
- `station_forecast.json` emitted; formula/base-rate fallback intact; permitted data only; offline.
- The honest framing is defensible: "right tool for a small stable series; DL rejected; true ceiling
  reported."

## 12. Out of scope (this spec)

- The Forecast dashboard PAGE and all Phase-2b UI (separate spec, built after this merges).
- Indian-calendar holiday/festival features (deferred — could nudge ~0.68→~0.70 later; permitted-data
  feature work, not built now).
- Per-hotspot numeric forecasting (proven to be noise — deliberately NOT built).
- Deep learning (rejected: overfits ~1,200 rows; trees are correct for small tabular data).
