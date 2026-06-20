import pandas as pd
import pytest


@pytest.fixture
def raw_rows():
    # minimal rows mirroring the real schema's relevant columns
    return pd.DataFrame({
        "id": [1, 2, 3, 4, 5, 6],
        # id4 out-of-bbox; id3 valid coord; id5/id6 valid coord (in-bbox)
        "latitude": [12.977, 12.978, 12.979, 99.0, 12.980, 12.981],
        "longitude": [77.584, 77.585, 77.585, 77.585, 77.586, 77.587],
        "vehicle_number": ["KA01AB1111", "KA01AB1111", "KA02CD2222",
                           "KA03EF3333", "KA04GH4444", "KA05IJ5555"],
        "vehicle_type": ["CAR", "HGV", "SCOOTER", "CAR", "CAR", "SCOOTER"],
        "violation_type": ['["WRONG PARKING"]',
                            '["PARKING IN A MAIN ROAD","NO PARKING"]',
                            '["NO PARKING"]',
                            '["NO PARKING"]',
                            '["NO PARKING"]',
                            '["NO PARKING"]'],
        "offence_code": ["A", "B", "C", "D", "E", "F"],
        # id1: 03:00 UTC -> 08:30 IST (Mon); id2: 13:30 UTC -> 19:00 IST;
        # id3: bad timestamp (dropped by timestamp filter); id4: valid ts, dropped by bbox;
        # id5: valid ts + coord but REJECTED; id6: valid ts + coord but DUPLICATE
        "created_datetime": ["2024-01-15 03:00:00+00",
                             "2024-01-15 13:30:00+00",
                             "bad-timestamp",
                             "2024-01-16 04:00:00+00",
                             "2024-01-17 05:00:00+00",
                             "2024-01-17 06:00:00+00"],
        "junction_name": ["BTP051 - Safina Plaza Junction", "No Junction", "No Junction",
                          "No Junction", "No Junction", "No Junction"],
        "validation_status": ["approved", "approved", "rejected",
                              "approved", "rejected", "duplicate"],
    })

@pytest.fixture
def raw_csv(tmp_path, raw_rows):
    p = tmp_path / "raw.csv"
    raw_rows.to_csv(p, index=False)
    return str(p)
