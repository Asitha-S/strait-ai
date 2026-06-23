import pandas as pd

from pipeline.forecast import build_weekly_panel
from pipeline.validation import build_validation, rank_stability, temporal_face_validity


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


def _daytype_df():
    """8 weeks: every weekday has 2 violations at hour 9, every weekend day has 1 at hour 18."""
    days = pd.date_range("2024-01-01", periods=8 * 7, freq="D")
    rows = []
    for d in days:
        weekend = d.dayofweek >= 5
        if weekend:
            rows.append({"date": d.date(), "hour": 18, "is_weekend": True, "incident_impact": 1.0})
        else:
            rows.append({"date": d.date(), "hour": 9, "is_weekend": False, "incident_impact": 1.0})
            rows.append({"date": d.date(), "hour": 9, "is_weekend": False, "incident_impact": 1.0})
    return pd.DataFrame(rows)


def test_temporal_day_type_average_count_curves():
    t = temporal_face_validity(_daytype_df())
    # both curves present, length 24, holding AVERAGE violations-per-day-per-hour (counts, not impact)
    assert len(t["hour_curve_weekday"]) == 24
    assert len(t["hour_curve_weekend"]) == 24
    # weekday: 2 violations every weekday at hour 9 -> avg 2.0 at h9, 0 elsewhere
    assert t["hour_curve_weekday"][9] == 2.0
    assert t["hour_curve_weekday"][18] == 0.0
    # weekend: 1 violation every weekend day at hour 18 -> avg 1.0 at h18, 0 at h9
    assert t["hour_curve_weekend"][18] == 1.0
    assert t["hour_curve_weekend"][9] == 0.0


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


def test_rank_stability_empty_panel():
    s = rank_stability(pd.DataFrame(columns=["cell_id", "week", "impact"]))
    assert s["mean_week_over_week_spearman"] is None
    assert s["n_week_pairs"] == 0


def test_temporal_face_validity_empty_df():
    t = temporal_face_validity(pd.DataFrame(columns=["hour", "incident_impact"]))
    assert t["hour_curve"] == [0.0] * 24
    assert t["peak_hour"] == 0
    assert t["peaks_at_commute"] is False
