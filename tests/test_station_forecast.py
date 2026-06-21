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
