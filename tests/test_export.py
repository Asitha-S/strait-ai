import json
import os

import pandas as pd

from pipeline.export import write_artifacts


def test_writes_valid_json(tmp_path):
    hot = pd.DataFrame({"cell_id": ["a"], "lat": [12.9], "lng": [77.5],
                        "volume": [3], "cis_raw": [9.0], "cis_100": [100.0],
                        "is_critical": [True], "peak_share": [0.5], "junction_share": [0.2],
                        "heavy_share": [0.1], "repeat_share": [0.0], "top_subtypes": [["NO PARKING"]],
                        "predicted_risk": [0.4], "priority": [0.7]})
    ts = pd.DataFrame({"cell_id": ["a"], "hour": [9], "day_type": ["weekday"],
                       "count": [3], "impact": [9.0]})
    off = pd.DataFrame({"vehicle_number": ["X"], "violations": [4], "n_hotspots": [2],
                        "vehicle_type": ["CAR"], "lat": [12.9], "lng": [77.5]})
    paths = write_artifacts(str(tmp_path), hot, ts, {"total_violations": 3}, off, {"generated": "now"})
    assert len(paths) == 5   # 5 core artifacts when no validation/coverage supplied
    assert os.path.exists(os.path.join(str(tmp_path), "hotspots.json"))
    data = json.load(open(os.path.join(str(tmp_path), "hotspots.json")))
    assert data[0]["cell_id"] == "a" and data[0]["priority"] == 0.7

def test_writes_validation_and_coverage(tmp_path):
    from pipeline.export import write_artifacts
    hot = pd.DataFrame({"cell_id": ["a"], "priority": [0.5], "cis_raw": [1.0]})
    ts = pd.DataFrame({"cell_id": ["a"], "hour": [9]})
    off = pd.DataFrame({"vehicle_number": ["X"], "violations": [3]})
    val = {"predictive": {"auc": 0.7}, "temporal": {"peak_hour": 9}}
    cov = {"headline": {"k": 20, "coverage": 0.6}, "n_cells": 1}
    paths = write_artifacts(str(tmp_path), hot, ts, {"x": 1}, off, {"y": 2},
                            validation=val, coverage=cov)
    assert len(paths) == 7   # 5 core + validation + coverage
    assert os.path.exists(os.path.join(str(tmp_path), "validation.json"))
    assert os.path.exists(os.path.join(str(tmp_path), "coverage.json"))
    loaded = json.load(open(os.path.join(str(tmp_path), "validation.json")))
    assert loaded["predictive"]["auc"] == 0.7

def test_write_artifacts_writes_station_forecast(tmp_path):
    from pipeline import export
    hot = pd.DataFrame({"cell_id": ["a"], "priority": [0.5], "cis_raw": [1.0]})
    ts = pd.DataFrame({"cell_id": ["a"], "hour": [9]})
    off = pd.DataFrame({"vehicle_number": ["X"], "violations": [3]})
    paths = export.write_artifacts(str(tmp_path), hot, ts, {"x": 1}, off, {"y": 2},
                                   station_forecast=[{"name": "A", "expected_count": 10.0}])
    assert any(p.endswith("station_forecast.json") for p in paths)


def test_write_artifacts_emits_cluster_meta(tmp_path):
    import pandas as pd
    empty = pd.DataFrame([{"cell_id": "c0001"}])
    paths = write_artifacts(str(tmp_path), empty, empty, {"a": 1}, empty, {"a": 1},
                            cluster_meta={"n_clusters": 3, "noise_share": 0.06})
    names = [p.split("/")[-1] for p in paths]
    assert "cluster_meta.json" in names


def test_write_artifacts_includes_station_weekly(tmp_path):
    from pipeline.export import write_artifacts
    hot = pd.DataFrame([{"cell_id": "c1", "volume": 1}])
    weekly = [{"name": "S1", "weeks": [{"week": "2023-11-06", "count": 3, "impact": 4.0}]}]
    written = write_artifacts(str(tmp_path), hot, hot, {}, hot, {}, station_weekly=weekly)
    names = {p.split("/")[-1] for p in written}
    assert "station_weekly.json" in names
    import json
    with open(tmp_path / "station_weekly.json") as f:
        assert json.load(f) == weekly
