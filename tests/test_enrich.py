import pandas as pd

from pipeline import config
from pipeline.enrich import enrich, parse_subtypes, peak_bucket


def test_parse_subtypes():
    assert parse_subtypes('["PARKING IN A MAIN ROAD","NO PARKING"]') == \
        ["PARKING IN A MAIN ROAD", "NO PARKING"]
    assert parse_subtypes("") == []

def test_peak_bucket():
    assert peak_bucket(9) == "peak"
    assert peak_bucket(7) == "shoulder"
    assert peak_bucket(2) == "offpeak"

def test_incident_impact():
    df = pd.DataFrame({
        "violation_type": ['["PARKING IN A MAIN ROAD","NO PARKING"]'],
        "vehicle_type": ["HGV"],
        "junction_name": ["BTP051 - Safina Plaza Junction"],
        "hour": [9],
    })
    out = enrich(df)
    # sev_violation = max(3.0, 1.0)=3.0 ; sev_vehicle=2.5 ; junction=1.8 ; peak=1.5
    assert out.loc[0, "sev_violation"] == 3.0
    assert out.loc[0, "sev_vehicle"] == 2.5
    assert out.loc[0, "junction_factor"] == config.JUNCTION_FACTOR
    assert out.loc[0, "peak_factor"] == 1.5
    assert abs(out.loc[0, "incident_impact"] - (3.0 * 2.5 * 1.8 * 1.5)) < 1e-9

def test_unknown_vehicle_defaults():
    df = pd.DataFrame({"violation_type": ['["NO PARKING"]'],
                       "vehicle_type": ["UNKNOWN-X"], "junction_name": ["No Junction"],
                       "hour": [3]})
    out = enrich(df)
    assert out.loc[0, "sev_vehicle"] == config.DEFAULT_VEHICLE_SEVERITY
    assert out.loc[0, "junction_factor"] == 1.0
