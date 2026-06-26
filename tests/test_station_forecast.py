import numpy as np
import pandas as pd

from pipeline import station_forecast as sf


def _toy_df():
    # 2 stations x 12 weeks, ascending weekly volume so features are checkable
    rows = []
    weeks = pd.date_range("2024-01-01", periods=12, freq="7D")
    for st, base in [("A", 10), ("B", 4)]:
        for i, wk in enumerate(weeks):
            n = base + i  # this week's violation count
            for _ in range(n):
                rows.append({"police_station": st, "date": wk.date(),
                             "incident_impact": 2.0, "peak_factor": 1.5})
    return pd.DataFrame(rows)


def test_panel_one_row_per_station_week():
    p = sf.build_station_panel(_toy_df())
    # 12 weeks per station; the first week is dropped (no prior week -> base_count
    # is NaN) and the last week is dropped (no next-week label) -> 10 rows/station -> 20 rows.
    assert len(p) == 20
    assert set(p["police_station"]) == {"A", "B"}


def test_panel_features_use_only_past():
    p = sf.build_station_panel(_toy_df()).sort_values(["police_station", "week"])
    a = p[p["police_station"] == "A"].reset_index(drop=True)
    # Semantic invariant (not a hardcoded row index, since the first station-week is
    # dropped for lacking prior-week features): prev_count is always the count of the
    # week immediately BEFORE next_count's week, i.e. next_count is exactly one week
    # ahead of the row's own `count` (which prev_count of the row+1 would equal).
    assert (a["next_count"] == a["count"] + 1).all()
    # base_count is the expanding mean of PAST weeks only (<= current), never includes next
    assert a["base_count"].iloc[-1] < a["next_count"].iloc[-1]
    # prev_count for row i equals count for row i-1 (strictly the prior week, never the future)
    assert (a["prev_count"].iloc[1:].reset_index(drop=True)
            == a["count"].iloc[:-1].reset_index(drop=True)).all()


def test_panel_targets_present_and_no_leak_column():
    p = sf.build_station_panel(_toy_df())
    for col in ["next_count", "next_impact", "week_sin", "week_cos", "peak_share"]:
        assert col in p.columns
    # no feature column equals next_* (a crude leakage guard)
    feats = [c for c in p.columns if c not in ("police_station", "week", "next_count", "next_impact")]
    for f in feats:
        assert not p[f].equals(p["next_count"]), f"{f} leaks next_count"


def _forecastable_df(n_weeks=20, n_stations=6, seed=0):
    rng = np.random.default_rng(seed)
    rows = []
    weeks = pd.date_range("2024-01-01", periods=n_weeks, freq="7D")
    for st in range(n_stations):
        level = rng.integers(20, 120)
        for wk in weeks:
            n = max(1, int(level + rng.normal(0, level * 0.15)))  # stable-ish
            for _ in range(n):
                rows.append({"police_station": f"S{st}", "date": wk.date(),
                             "incident_impact": float(rng.uniform(1, 4)), "peak_factor": 1.5})
    return pd.DataFrame(rows)


def test_evaluate_returns_metric_keys_and_residuals():
    panel = sf.build_station_panel(_forecastable_df())
    m = sf._evaluate(panel, "count")
    for k in ["r2", "mae", "rmse", "mape", "base_r2", "base_mae",
              "persist_r2", "persist_mae", "beats_base", "n_splits_used"]:
        assert k in m
    assert isinstance(m["residuals"], np.ndarray) and len(m["residuals"]) > 0


def test_evaluate_metrics_are_finite_and_sane():
    panel = sf.build_station_panel(_forecastable_df())
    m = sf._evaluate(panel, "count")
    assert np.isfinite(m["r2"]) and np.isfinite(m["base_r2"])
    assert m["mae"] >= 0 and m["base_mae"] >= 0
    # on a stable series the base-rate is strong: r2 should be in a plausible band
    assert -1.0 < m["r2"] <= 1.0


def test_fit_point_predicts_in_original_units():
    panel = sf.build_station_panel(_forecastable_df())
    _, _, predict = sf._fit_point(panel, "count")
    preds = predict(panel)
    assert len(preds) == len(panel)
    assert (preds >= 0).all()  # counts are non-negative


def test_train_forecast_outputs_per_station_with_intervals():
    fc, metrics, _weekly = sf.train_forecast(_forecastable_df())
    assert len(fc) == 6  # one per station
    r = fc[0]
    for k in ["name", "expected_count", "count_lo", "count_hi",
              "expected_impact", "impact_lo", "impact_hi", "n_weeks", "fallback"]:
        assert k in r
    assert r["count_lo"] <= r["expected_count"] <= r["count_hi"]
    assert r["impact_lo"] <= r["expected_impact"] <= r["impact_hi"]


def test_train_forecast_interval_coverage_near_80pct():
    # the metrics report empirical coverage; on backtest it should be ~0.8
    _, metrics, _weekly = sf.train_forecast(_forecastable_df(n_weeks=22, n_stations=10))
    assert 0.6 <= metrics["coverage_count"] <= 0.95


def test_train_forecast_falls_back_when_too_few_weeks():
    tiny = _forecastable_df(n_weeks=5, n_stations=3)  # < STATION_FC_MIN_WEEKS
    fc, metrics, _weekly = sf.train_forecast(tiny)
    assert metrics["fallback"] is True
    assert all(r["fallback"] for r in fc)
    # fallback still produces usable numbers
    assert all(r["expected_count"] >= 0 for r in fc)


def test_build_weekly_series_shape_and_ordering():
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


def test_train_forecast_returns_weekly_series_third():
    df = _forecastable_df(n_weeks=22, n_stations=6)
    result = sf.train_forecast(df)
    assert len(result) == 3
    _fc, _metrics, weekly = result
    assert isinstance(weekly, list) and len(weekly) == 6
    assert "weeks" in weekly[0]


def test_train_forecast_fallback_also_returns_weekly():
    df = _forecastable_df(n_weeks=5, n_stations=3)  # < STATION_FC_MIN_WEEKS -> fallback
    result = sf.train_forecast(df)
    assert len(result) == 3
    _fc, metrics, weekly = result
    assert metrics["fallback"] is True
    assert isinstance(weekly, list)
