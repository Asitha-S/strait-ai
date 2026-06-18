import pandas as pd
from pipeline.load import load_violations

def test_drops_invalid_rows(raw_csv):
    df = load_violations(raw_csv)
    assert len(df) == 2          # bad timestamp + bad coord removed

def test_ist_conversion(raw_csv):
    df = load_violations(raw_csv).sort_values("id").reset_index(drop=True)
    assert df.loc[0, "hour"] == 8        # 03:00 UTC -> 08:30 IST
    assert df.loc[1, "hour"] == 19       # 13:30 UTC -> 19:00 IST
    assert df.loc[0, "dow"] == 0         # Monday
    assert bool(df.loc[0, "is_weekend"]) is False

def test_drops_out_of_bbox_coords(raw_csv):
    df = load_violations(raw_csv)
    # id4 has a valid timestamp but an out-of-Bengaluru coordinate -> dropped by bbox filter alone
    assert 4 not in set(df["id"])
    assert {1, 2}.issubset(set(df["id"]))

def test_drops_unparseable_timestamp(raw_csv):
    df = load_violations(raw_csv)
    # id3 has a valid coordinate but a bad timestamp -> dropped by timestamp filter alone
    assert 3 not in set(df["id"])
