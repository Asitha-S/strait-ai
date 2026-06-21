import os

import numpy as np
import pandas as pd
import pytest

from pipeline import config as _cfg
from pipeline.forecast import (
    WEEKLY_FEATURES,
    anomaly,
    build_weekly_panel,
    dow_profile,
    forecast_daily,
    forecast_fields,
    train_predict,
)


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

def test_features_do_not_read_current_week():
    # Leakage-free features at week t must depend only on weeks < t. Bumping a
    # MIDDLE week's impact may legitimately change that week's own label
    # (next_week_impact, computed from week t) and the following week's
    # features (which look back at week t), but it must NOT change that same
    # week's own feature row — a feature reading the current week (e.g. a
    # missing .shift(1)) would leak here even though the weaker "mutate the
    # last week" test cannot detect it.
    df = _df()
    base = build_weekly_panel(df).sort_values(["cell_id", "week"]).reset_index(drop=True)
    target_week = pd.to_datetime("2024-01-01") + pd.Timedelta(weeks=6)
    assert target_week in base["week"].values, "target week must be a middle week present in the panel"

    bumped = df.copy()
    dt = pd.to_datetime(bumped["date"])
    week_key = (dt - pd.to_timedelta(dt.dt.dayofweek, unit="D")).dt.normalize()
    bumped.loc[week_key == target_week, "incident_impact"] += 1000.0
    after = build_weekly_panel(bumped).sort_values(["cell_id", "week"]).reset_index(drop=True)

    base_target = (base[base["week"] == target_week]
                   .sort_values("cell_id").set_index("cell_id")[WEEKLY_FEATURES])
    after_target = (after[after["week"] == target_week]
                    .sort_values("cell_id").set_index("cell_id")[WEEKLY_FEATURES])
    pd.testing.assert_frame_equal(base_target, after_target)

def test_roll3_week_does_not_leak_across_cells():
    # The FIRST week of each cell has no prior history, so prev_week, roll3_week
    # and trend must all be 0 for it. A flat rolling() over the concatenated
    # index would bleed the alphabetically-preceding cell's tail into the next
    # cell's opening weeks. Cell "a" (high impact) sorts before "b" (low impact);
    # if b's first-week roll3_week is non-zero, a's tail leaked in.
    days = pd.date_range("2024-01-01", periods=5 * 7, freq="D")  # 5 weeks
    rows = []
    for d in days:
        rows.append({"cell_id": "a", "date": d.date(), "peak_factor": 1.5,
                     "is_named_junction": True, "incident_impact": 10.0})
        rows.append({"cell_id": "b", "date": d.date(), "peak_factor": 0.6,
                     "is_named_junction": False, "incident_impact": 1.0})
    panel = (build_weekly_panel(pd.DataFrame(rows))
             .sort_values(["cell_id", "week"]).reset_index(drop=True))
    first_b = panel[panel["cell_id"] == "b"].iloc[0]
    assert first_b["prev_week"] == 0.0
    assert first_b["roll3_week"] == 0.0, "cell b's first week must carry no rolling history"
    assert first_b["trend"] == 0.0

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

def _learnable_df(n_weeks=30, sigma=2.0, seed=7):
    # 4 cells at distinct, stable levels with per-day noise. base_rate (a denoised
    # mean of past weeks) ranks cells better than the single-week persistence
    # baseline, so the model clears the quality gate (NO fallback) — this is the
    # only fixture that exercises CV / final-fit / rank-norm / expm1 / persistence.
    rng = np.random.default_rng(seed)
    days = pd.date_range("2024-01-01", periods=n_weeks * 7, freq="D")
    rows = []
    for d in days:
        for cell, lvl in {"a": 10.0, "b": 8.0, "c": 6.0, "d": 4.0}.items():
            rows.append({"cell_id": cell, "date": d.date(),
                         "peak_factor": 1.5 if d.dayofweek < 5 else 0.6,
                         "is_named_junction": cell in ("a", "b"),
                         "incident_impact": max(0.0, lvl + rng.normal(0, sigma))})
    return pd.DataFrame(rows)

def test_non_fallback_exercises_full_training_path(tmp_path):
    import warnings

    import joblib
    out = str(tmp_path / "risk_model.joblib")
    with warnings.catch_warnings():
        # benign scipy warning on folds whose predictions happen to be constant
        warnings.filterwarnings("ignore", message=".*input array is constant.*")
        fields, metrics = train_predict(build_weekly_panel(_learnable_df()), model_out=out)
    assert metrics["fallback"] is False, f"expected a trained model, got: {metrics['fallback_reason']}"
    assert metrics["auc"] >= _cfg.RISK_MIN_AUC                       # cleared the AUC floor
    assert metrics["spearman"] > metrics["baseline_spearman"]        # beat persistence
    assert ((fields["risk_next_week"] >= 0) & (fields["risk_next_week"] <= 1)).all()
    assert abs(float(fields["risk_next_week"].max()) - 1.0) < 1e-9   # rank-normalised to [0,1]
    assert float(fields["weekly_forecast"].max()) > 0.0              # expm1 produced real forecasts
    assert os.path.exists(out)                                       # final model persisted
    assert joblib.load(out)["features"] == WEEKLY_FEATURES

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


def _spiking_df():
    days = pd.date_range("2024-01-01", periods=13 * 7, freq="D")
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


def test_forecast_fields_one_row_per_cell():
    fields, metrics = forecast_fields(_df(seed=3))
    assert set(fields["cell_id"]) == {"a", "b"}
    for col in ["risk_next_week", "weekly_forecast", "dow_profile", "dow_counts",
                "forecast_daily", "anomaly_flag", "anomaly_score"]:
        assert col in fields.columns
    assert all(len(v) == 7 for v in fields["dow_profile"])
    assert all(len(v) == 7 for v in fields["dow_counts"])
    assert all(isinstance(x, int) for v in fields["dow_counts"] for x in v)

def test_forecast_fields_thin_cell_has_no_nulls():
    # A cell active in only one week is dropped from the weekly panel (no
    # next-week label), but forecast_fields must still emit a complete,
    # null-free row for it — the static UI iterates these fields per cell.
    df = _df(seed=5)
    week1 = pd.date_range("2024-01-01", periods=3, freq="D")  # Mon-Wed, one week
    thin = pd.DataFrame([{"cell_id": "thin", "date": d.date(), "peak_factor": 1.5,
                          "is_named_junction": False, "incident_impact": 5.0}
                         for d in week1])
    fields, _ = forecast_fields(pd.concat([df, thin], ignore_index=True))
    assert "thin" in set(fields["cell_id"])
    row = fields.set_index("cell_id").loc["thin"]
    assert row["risk_next_week"] == 0.0 and row["weekly_forecast"] == 0.0
    assert isinstance(row["dow_profile"], list) and len(row["dow_profile"]) == 7
    assert abs(sum(row["dow_profile"]) - 1.0) < 1e-9  # real profile, not discarded
    assert isinstance(row["dow_counts"], list) and len(row["dow_counts"]) == 7
    assert all(isinstance(x, int) for x in row["dow_counts"])
    assert sum(row["dow_counts"]) == 3  # raw counts for the thin cell's 3 active days, not discarded
    assert isinstance(row["forecast_daily"], list) and len(row["forecast_daily"]) == 7
    assert not row["anomaly_flag"]
    assert fields.notna().all().all()  # no nulls anywhere in the artifact frame


@pytest.mark.skipif(not os.path.exists(_cfg.RAW_CSV), reason="raw CSV not present")
def test_real_csv_beats_persistence_and_clears_floor():
    from pipeline import enrich, hotspots, load
    df = hotspots.assign_cells(enrich.enrich(load.load_violations(_cfg.RAW_CSV)))
    panel = build_weekly_panel(df)
    _, m = train_predict(panel)
    assert m["fallback"] is False, f"fell back: {m['fallback_reason']} (auc={m['auc']})"
    assert m["auc"] >= _cfg.RISK_MIN_AUC
    assert m["spearman"] > m["baseline_spearman"]
