import pandas as pd

from pipeline import profile


def _df():
    # cell "a": busy at 9-10am on weekdays, mostly scooters, one repeat plate
    rows = []
    for h in (9, 9, 9, 10, 10):
        rows.append({"cell_id": "a", "hour": h, "is_weekend": False,
                     "vehicle_type": "SCOOTER", "vehicle_number": "P1",
                     "sev_vehicle": 1.0, "incident_impact": 1.0})
    rows.append({"cell_id": "a", "hour": 9, "is_weekend": False,
                 "vehicle_type": "CAR", "vehicle_number": "P1",
                 "sev_vehicle": 1.5, "incident_impact": 1.5})
    rows.append({"cell_id": "a", "hour": 9, "is_weekend": False,
                 "vehicle_type": "CAR", "vehicle_number": "P1",
                 "sev_vehicle": 1.5, "incident_impact": 1.5})
    # one heavy-vehicle cell "b" with low volume
    rows.append({"cell_id": "b", "hour": 18, "is_weekend": True,
                 "vehicle_type": "LGV", "vehicle_number": "Q9",
                 "sev_vehicle": 3.0, "incident_impact": 6.0})
    return pd.DataFrame(rows)


def test_one_row_per_cell():
    out = profile.cell_profiles(_df())
    assert set(out["cell_id"]) == {"a", "b"}


def test_hour_profile_length_and_counts():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    hp = out.loc["a", "hour_profile"]
    assert len(hp) == 24
    assert hp[9] == 5  # five rows at hour 9 in cell a
    assert hp[10] == 2


def test_best_window_covers_peak():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    assert out.loc["a", "best_window"] == "09:00–11:00"


def test_day_profile_split():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    assert out.loc["a", "day_profile"] == {"weekday": 7, "weekend": 0}
    assert out.loc["b", "day_profile"] == {"weekday": 0, "weekend": 1}


def test_vehicle_mix_top_with_other():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    mix = out.loc["a", "vehicle_mix"]
    types = [m["type"] for m in mix]
    assert types[0] == "SCOOTER"  # 5 scooters > 2 cars
    assert {"type": "CAR", "count": 2} in mix


def test_vehicle_mix_types_are_unique_when_data_has_others():
    # Regression: the dataset has a real "OTHERS" vehicle_type AND the synthetic
    # overflow bucket — they must not produce two indistinguishable rows.
    # 5 distinct minor types each appearing once, plus 3 "OTHERS" rows: with
    # top=4, "OTHERS" (count 3) is in the head AND there is overflow, which used
    # to append a second "OTHER"-ish bucket. The result's types must be unique.
    rows = []
    for vt in ["OTHERS", "OTHERS", "OTHERS", "CAR", "SCOOTER", "JEEP", "VAN", "TEMPO"]:
        rows.append({"cell_id": "z", "hour": 9, "is_weekend": False,
                     "vehicle_type": vt, "vehicle_number": "PX",
                     "sev_vehicle": 1.0, "incident_impact": 1.0})
    out = profile.cell_profiles(pd.DataFrame(rows)).set_index("cell_id")
    mix = out.loc["z", "vehicle_mix"]
    types = [m["type"] for m in mix]
    # No duplicates, case-insensitively (OTHERS and the synthetic bucket merge).
    assert len(types) == len({t.upper() for t in types}), f"duplicate types: {types}"
    # Exactly one "other"-meaning bucket, labelled consistently.
    other_rows = [m for m in mix if m["type"].upper() in {"OTHER", "OTHERS"}]
    assert len(other_rows) == 1
    assert other_rows[0]["type"] == "OTHER"
    # All 8 input rows are conserved across the mix.
    assert sum(m["count"] for m in mix) == 8


def test_repeat_offenders_per_cell():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    ro = out.loc["a", "repeat_offenders"]
    assert ro[0]["vehicle_number"] == "P1"
    assert ro[0]["count"] == 7
    # cell b has no plate seen >= REPEAT_OFFENDER_MIN times
    assert out.loc["b", "repeat_offenders"] == []


def test_dominant_pattern_heavy_vs_volume():
    out = profile.cell_profiles(_df()).set_index("cell_id")
    assert out.loc["b", "dominant_pattern"] == "Mostly heavy vehicles, fewer tickets"
    assert out.loc["a", "dominant_pattern"] in (
        "Mostly light vehicles, high ticket count", "Mixed vehicle types and volume")
