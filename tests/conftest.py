import pandas as pd
import pytest

@pytest.fixture
def raw_rows():
    # minimal rows mirroring the real schema's relevant columns
    return pd.DataFrame({
        "id": [1, 2, 3, 4],
        "latitude": [12.977, 12.978, 12.979, 99.0],       # id4 out-of-bbox; id3 valid coord
        "longitude": [77.584, 77.585, 77.585, 77.585],
        "vehicle_number": ["KA01AB1111", "KA01AB1111", "KA02CD2222", "KA03EF3333"],
        "vehicle_type": ["CAR", "HGV", "SCOOTER", "CAR"],
        "violation_type": ['["WRONG PARKING"]',
                            '["PARKING IN A MAIN ROAD","NO PARKING"]',
                            '["NO PARKING"]',
                            '["NO PARKING"]'],
        "offence_code": ["A", "B", "C", "D"],
        # id1: 03:00 UTC -> 08:30 IST (Mon); id2: 13:30 UTC -> 19:00 IST;
        # id3: bad timestamp (dropped by timestamp filter); id4: valid ts, dropped by bbox
        "created_datetime": ["2024-01-15 03:00:00+00",
                             "2024-01-15 13:30:00+00",
                             "bad-timestamp",
                             "2024-01-16 04:00:00+00"],
        "junction_name": ["BTP051 - Safina Plaza Junction", "No Junction", "No Junction", "No Junction"],
        "validation_status": ["approved", "approved", "rejected", "approved"],
    })

@pytest.fixture
def raw_csv(tmp_path, raw_rows):
    p = tmp_path / "raw.csv"
    raw_rows.to_csv(p, index=False)
    return str(p)
