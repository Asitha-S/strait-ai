import pandas as pd
from pipeline.hotspots import assign_cells, aggregate_hotspots

def _df():
    return pd.DataFrame({
        "latitude":  [12.9771, 12.9772, 12.9000],
        "longitude": [77.5841, 77.5842, 77.6000],
        "incident_impact": [10.0, 5.0, 1.0],
        "peak_factor": [1.5, 0.6, 0.6],
        "is_named_junction": [True, True, False],
        "sev_vehicle": [2.5, 0.4, 0.4],
        "vehicle_number": ["KA01", "KA01", "KA09"],
        "subtypes": [["WRONG PARKING"], ["NO PARKING"], ["NO PARKING"]],
    })

def test_assign_cells_groups_nearby_points():
    df = assign_cells(_df())
    # first two points round to the same 3-decimal cell, third differs
    assert df.loc[0, "cell_id"] == df.loc[1, "cell_id"]
    assert df.loc[0, "cell_id"] != df.loc[2, "cell_id"]

def test_aggregate_cis_and_shares():
    h = aggregate_hotspots(assign_cells(_df())).set_index("cell_id")
    big = h.sort_values("cis_raw", ascending=False).iloc[0]
    assert big["volume"] == 2
    assert abs(big["cis_raw"] - 15.0) < 1e-9      # 10 + 5
    assert big["cis_100"] == 100.0                 # top cell -> percentile 100
    # peak_share = impact in peak rows / total = 10/15
    assert abs(big["peak_share"] - (10.0/15.0)) < 1e-9

def test_zero_impact_cell_yields_zero_shares_not_nan():
    df = pd.DataFrame({
        "latitude": [12.95], "longitude": [77.60],
        "incident_impact": [0.0], "peak_factor": [1.5],
        "is_named_junction": [True], "sev_vehicle": [2.5],
        "vehicle_number": ["KA00"], "subtypes": [["NO PARKING"]],
    })
    h = aggregate_hotspots(assign_cells(df)).iloc[0]
    for col in ["peak_share", "junction_share", "heavy_share", "repeat_share"]:
        assert h[col] == 0.0      # zero total impact -> zero shares
        assert pd.notna(h[col])   # not NaN
