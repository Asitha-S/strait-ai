import os
import numpy as np
import pandas as pd
from pipeline.forecast import build_weekly_panel, WEEKLY_FEATURES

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
