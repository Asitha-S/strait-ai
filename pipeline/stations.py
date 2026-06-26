import pandas as pd

_TOP_CELLS = 10


def build_stations(hot: pd.DataFrame) -> list:
    rows = []
    for name, g in hot.groupby("police_station"):
        if not isinstance(name, str) or not name.strip():
            continue
        agg_hours = [0] * 24
        for hp in g["hour_profile"]:
            if isinstance(hp, list) and len(hp) == 24:
                for i in range(24):
                    agg_hours[i] += int(hp[i])
        peak_hour = int(max(range(24), key=lambda i: agg_hours[i])) if any(agg_hours) else 0
        ranked = g.sort_values("cis_100", ascending=False)["cell_id"].head(_TOP_CELLS).tolist()
        rows.append({
            "name": name,
            "total_impact": float(g["cis_raw"].sum()),
            "cis_100": 0.0,
            "n_cells": int(len(g)),
            "n_hotspots": int(len(g)),
            "n_critical": int(g["is_critical"].sum()),
            "total_violations": int(g["volume"].sum()),
            "peak_hour": peak_hour,
            "top_hotspot_cell_ids": ranked,
        })
    rows.sort(key=lambda s: s["total_impact"], reverse=True)
    impacts = pd.Series([s["total_impact"] for s in rows])
    pct = impacts.rank(pct=True) * 100.0
    for r, v in zip(rows, pct, strict=False):
        r["cis_100"] = round(float(v), 1)
    return rows
