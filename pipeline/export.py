import json
import os

import pandas as pd


def _records(df: pd.DataFrame) -> list:
    # convert to JSON-native python types
    return json.loads(df.to_json(orient="records"))

def write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta,
                    validation=None, coverage=None, stations=None, station_forecast=None,
                    station_weekly=None, cluster_meta=None) -> list:
    os.makedirs(out_dir, exist_ok=True)
    files = {
        "hotspots.json": _records(hotspots),
        "hotspot_timeseries.json": _records(timeseries),
        "repeat_offenders.json": _records(offenders),
        "city_kpis.json": kpis,
        "meta.json": meta,
    }
    if validation is not None:
        files["validation.json"] = validation
    if coverage is not None:
        files["coverage.json"] = coverage
    if stations is not None:
        files["stations.json"] = stations
    if station_forecast is not None:
        files["station_forecast.json"] = station_forecast
    if station_weekly is not None:
        files["station_weekly.json"] = station_weekly
    if cluster_meta is not None:
        files["cluster_meta.json"] = cluster_meta
    written = []
    for name, payload in files.items():
        path = os.path.join(out_dir, name)
        with open(path, "w") as f:
            json.dump(payload, f, separators=(",", ":"))
        written.append(path)
    return written
