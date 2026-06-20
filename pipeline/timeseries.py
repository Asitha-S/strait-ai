import pandas as pd


def hotspot_timeseries(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["day_type"] = d["is_weekend"].map({True: "weekend", False: "weekday"})
    out = (d.groupby(["cell_id", "hour", "day_type"])
           .agg(count=("incident_impact", "size"), impact=("incident_impact", "sum"))
           .reset_index())
    out["count"] = out["count"].astype(int)
    out["impact"] = out["impact"].astype(float)
    return out

def city_kpis(df: pd.DataFrame, hotspots: pd.DataFrame) -> dict:
    if df.empty:
        return {"total_violations": 0, "n_critical_hotspots": 0, "peak_hour": None,
                "date_start": None, "date_end": None, "vehicle_mix": {}}
    by_hour = df.groupby("hour")["incident_impact"].sum()
    dates = pd.to_datetime(pd.Series(list(df["date"])))
    return {
        "total_violations": int(len(df)),
        "n_critical_hotspots": int(hotspots["is_critical"].sum()),
        "peak_hour": int(by_hour.idxmax()),
        "date_start": str(dates.min().date()),
        "date_end": str(dates.max().date()),
        "vehicle_mix": df["vehicle_type"].astype(str).str.upper()
                        .value_counts().head(6).astype(int).to_dict(),
    }
