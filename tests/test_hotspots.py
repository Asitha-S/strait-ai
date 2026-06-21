import warnings

import pandas as pd

from pipeline.hotspots import aggregate_hotspots, assign_cells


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
        # extra columns required downstream by locate.cell_locations /
        # profile.cell_profiles, which aggregate_hotspots now merges in.
        "location": ["18th Main Road, Koramangala, Bengaluru, Karnataka. Pin-560068 (India)",
                     "18th Main Road, Koramangala, Bengaluru, Karnataka. Pin-560068 (India)",
                     "5th Cross, Indiranagar, Bengaluru, Karnataka, 560038, India"],
        "police_station": ["Madiwala", "Madiwala", "Indiranagar"],
        "junction_name": ["BTP044 - Sagar Theatre Junction", "BTP044 - Sagar Theatre Junction",
                          "No Junction"],
        "hour": [9, 18, 12],
        "is_weekend": [False, False, True],
        "created_ist": pd.to_datetime(["2024-01-15 09:00:00", "2024-01-15 18:00:00",
                                       "2024-01-20 12:00:00"]),
        "vehicle_type": ["CAR", "HGV", "SCOOTER"],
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

def test_repeat_share_is_per_cell_not_global():
    # "X" is prolific citywide (3 tickets) but appears only once in each cell, so
    # it is NOT a repeat offender in any cell. "Y" hits the same cell 3x -> repeat
    # there. A global repeat flag would wrongly mark all of X's cells.
    df = pd.DataFrame({
        "latitude":  [12.900, 12.910, 12.920, 12.930, 12.930, 12.930],
        "longitude": [77.600, 77.610, 77.620, 77.630, 77.630, 77.630],
        "incident_impact": [1.0, 1.0, 1.0, 2.0, 2.0, 2.0],
        "peak_factor": [0.6] * 6,
        "is_named_junction": [False] * 6,
        "sev_vehicle": [0.4] * 6,
        "vehicle_number": ["X", "X", "X", "Y", "Y", "Y"],
        "subtypes": [["NO PARKING"]] * 6,
        "location": ["Some Road, Bengaluru, Karnataka. Pin-560001 (India)"] * 6,
        "police_station": ["Station"] * 6,
        "junction_name": ["No Junction"] * 6,
        "hour": [9, 10, 11, 12, 13, 14],
        "is_weekend": [False] * 6,
        "created_ist": pd.to_datetime(["2024-01-15 09:00:00", "2024-01-15 10:00:00",
                                       "2024-01-15 11:00:00", "2024-01-16 12:00:00",
                                       "2024-01-16 13:00:00", "2024-01-16 14:00:00"]),
        "vehicle_type": ["CAR"] * 6,
    })
    h = aggregate_hotspots(assign_cells(df))
    assert (h[h["volume"] == 1]["repeat_share"] == 0.0).all()   # X: once per cell
    y_cell = h[h["volume"] == 3].iloc[0]
    assert abs(y_cell["repeat_share"] - 1.0) < 1e-9             # Y: 3x same cell

def test_no_downcast_futurewarning_on_zero_impact_cell():
    # Using np.nan (not pd.NA) for the zero-denominator avoids the pandas
    # object-downcast FutureWarning (which becomes breakage in pandas 3.x).
    df = pd.DataFrame({
        "latitude": [12.95, 12.96], "longitude": [77.60, 77.61],
        "incident_impact": [0.0, 5.0], "peak_factor": [1.5, 1.5],
        "is_named_junction": [True, True], "sev_vehicle": [2.5, 2.5],
        "vehicle_number": ["KA00", "KA01"], "subtypes": [["NO PARKING"], ["NO PARKING"]],
        "location": ["Some Road, Bengaluru, Karnataka. Pin-560001 (India)"] * 2,
        "police_station": ["Station"] * 2,
        "junction_name": ["BTP001 - Some Junction", "No Junction"],
        "hour": [9, 10], "is_weekend": [False, False],
        "created_ist": pd.to_datetime(["2024-01-15 09:00:00", "2024-01-15 10:00:00"]),
        "vehicle_type": ["CAR", "CAR"],
    })
    with warnings.catch_warnings():
        warnings.simplefilter("error", FutureWarning)
        aggregate_hotspots(assign_cells(df))   # raises if a FutureWarning fires

def test_aggregate_includes_location_and_profile():
    out = aggregate_hotspots(assign_cells(_df()))
    for col in ["address", "area", "nearest_junction", "police_station",
                "context_tags", "hour_profile", "day_profile", "best_window",
                "worst_day", "dominant_pattern", "vehicle_mix", "repeat_offenders"]:
        assert col in out.columns

def test_zero_impact_cell_yields_zero_shares_not_nan():
    df = pd.DataFrame({
        "latitude": [12.95], "longitude": [77.60],
        "incident_impact": [0.0], "peak_factor": [1.5],
        "is_named_junction": [True], "sev_vehicle": [2.5],
        "vehicle_number": ["KA00"], "subtypes": [["NO PARKING"]],
        "location": ["Some Road, Bengaluru, Karnataka. Pin-560001 (India)"],
        "police_station": ["Station"], "junction_name": ["No Junction"],
        "hour": [9], "is_weekend": [False],
        "created_ist": pd.to_datetime(["2024-01-15 09:00:00"]),
        "vehicle_type": ["CAR"],
    })
    h = aggregate_hotspots(assign_cells(df)).iloc[0]
    for col in ["peak_share", "junction_share", "heavy_share", "repeat_share"]:
        assert h[col] == 0.0      # zero total impact -> zero shares
        assert pd.notna(h[col])   # not NaN
