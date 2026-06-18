import pandas as pd
import pytest

@pytest.fixture
def raw_rows():
    # minimal rows mirroring the real schema's relevant columns
    return pd.DataFrame({
        "id": [1, 2, 3],
        "latitude": [12.977, 12.978, 99.0],       # 3rd row invalid coord
        "longitude": [77.584, 77.585, 77.585],
        "vehicle_number": ["KA01AB1111", "KA01AB1111", "KA02CD2222"],
        "vehicle_type": ["CAR", "HGV", "SCOOTER"],
        "violation_type": ['["WRONG PARKING"]',
                            '["PARKING IN A MAIN ROAD","NO PARKING"]',
                            '["NO PARKING"]'],
        "offence_code": ["A", "B", "C"],
        # 2024-01-15 03:00 UTC -> 08:30 IST (Monday)
        "created_datetime": ["2024-01-15 03:00:00+00",
                             "2024-01-15 13:30:00+00",   # 19:00 IST
                             "bad-timestamp"],            # dropped
        "junction_name": ["BTP051 - Safina Plaza Junction", "No Junction", "No Junction"],
        "validation_status": ["approved", "approved", "rejected"],
    })

@pytest.fixture
def raw_csv(tmp_path, raw_rows):
    p = tmp_path / "raw.csv"
    raw_rows.to_csv(p, index=False)
    return str(p)
