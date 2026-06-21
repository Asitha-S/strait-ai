import pandas as pd

from pipeline import stations


def _hot():
    return pd.DataFrame({
        "cell_id": ["a", "b", "c"],
        "police_station": ["Madiwala", "Madiwala", "Shivajinagar"],
        "cis_raw": [100.0, 50.0, 30.0],
        "cis_100": [99.0, 80.0, 60.0],
        "volume": [200, 100, 40],
        "is_critical": [True, False, True],
        "hour_profile": [[0]*9 + [5] + [0]*14, [0]*9 + [3] + [0]*14, [0]*18 + [2] + [0]*5],
    })


def test_one_row_per_station():
    out = stations.build_stations(_hot())
    names = {s["name"] for s in out}
    assert names == {"Madiwala", "Shivajinagar"}


def test_rollup_sums_and_counts():
    out = {s["name"]: s for s in stations.build_stations(_hot())}
    m = out["Madiwala"]
    assert m["n_hotspots"] == 2
    assert m["n_critical"] == 1
    assert m["total_violations"] == 300
    assert round(m["total_impact"], 1) == 150.0


def test_sorted_by_impact_desc():
    out = stations.build_stations(_hot())
    impacts = [s["total_impact"] for s in out]
    assert impacts == sorted(impacts, reverse=True)


def test_top_hotspot_cell_ids_ranked():
    out = {s["name"]: s for s in stations.build_stations(_hot())}
    assert out["Madiwala"]["top_hotspot_cell_ids"][0] == "a"  # higher cis_100


def test_peak_hour_from_aggregated_profile():
    out = {s["name"]: s for s in stations.build_stations(_hot())}
    assert out["Madiwala"]["peak_hour"] == 9  # both cells peak at hour 9
