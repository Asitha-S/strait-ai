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
