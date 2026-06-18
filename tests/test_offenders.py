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
