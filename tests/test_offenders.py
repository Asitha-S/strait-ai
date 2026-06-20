import pandas as pd

from pipeline.offenders import repeat_offenders


def test_repeat_offenders_filtered_and_counted():
    df = pd.DataFrame({
        "vehicle_number": ["X"]*4 + ["Y"]*1,
        "vehicle_type": ["CAR"]*4 + ["SCOOTER"],
        "cell_id": ["a", "a", "b", "b", "c"],
        "cell_lat": [12.9, 12.9, 12.91, 12.91, 12.92],
        "cell_lng": [77.5, 77.5, 77.51, 77.51, 77.52],
    })
    out = repeat_offenders(df)
    assert list(out["vehicle_number"]) == ["X"]      # Y has only 1 (< min 3)
    assert out.iloc[0]["violations"] == 4
    assert out.iloc[0]["n_hotspots"] == 2

def test_lat_lng_come_from_modal_cell_centroid():
    df = pd.DataFrame({
        "vehicle_number": ["X"] * 5,
        "vehicle_type": ["car", "CAR", "CAR", "CAR", "CAR"],   # mixed case -> mode "CAR"
        "cell_id":  ["a", "a", "a", "b", "c"],
        "cell_lat": [12.90, 12.90, 12.90, 12.91, 12.92],
        "cell_lng": [77.50, 77.50, 77.50, 77.51, 77.52],
    })
    out = repeat_offenders(df)
    row = out.iloc[0]
    assert row["violations"] == 5
    assert row["n_hotspots"] == 3
    assert row["vehicle_type"] == "CAR"           # uppercased mode
    # modal cell is "a" (3 of 5); lat/lng must equal cell a's real centroid
    assert (row["lat"], row["lng"]) == (12.90, 77.50)
