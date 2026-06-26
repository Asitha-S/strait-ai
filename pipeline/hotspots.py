import numpy as np
import pandas as pd

from pipeline import cluster, config, locate, profile


def assign_cells(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    p = config.CELL_PRECISION
    rlat = df["latitude"].round(p)
    rlng = df["longitude"].round(p)
    df["cell_lat"] = rlat
    df["cell_lng"] = rlng
    df["cell_id"] = rlat.astype(str) + "_" + rlng.astype(str)
    return df

def aggregate_hotspots(df: pd.DataFrame) -> pd.DataFrame:
    df = df[df["cell_id"] != config.NOISE_LABEL].copy()
    heavy = df["sev_vehicle"] >= config.HEAVY_VEHICLE_THRESHOLD
    peak = df["peak_factor"] >= config.PEAK_FACTOR["peak"]
    # repeat offender is PER CELL: a vehicle ticketed >= MIN times in this cell,
    # not citywide (a globally-prolific vehicle seen once here shouldn't count).
    per_cell_count = df.groupby(["cell_id", "vehicle_number"])["vehicle_number"].transform("size")
    repeat_vehicle = per_cell_count >= config.REPEAT_OFFENDER_MIN
    w = df.assign(_heavy=heavy.astype(float) * df["incident_impact"],
                  _peak=peak.astype(float) * df["incident_impact"],
                  _junc=df["is_named_junction"].astype(float) * df["incident_impact"],
                  _repeat=repeat_vehicle.astype(float) * df["incident_impact"])
    g = w.groupby("cell_id")
    out = g.agg(
        lat=("cell_lat", "first"), lng=("cell_lng", "first"),
        volume=("incident_impact", "size"),
        cis_raw=("incident_impact", "sum"),
        _peak=("_peak", "sum"), _junc=("_junc", "sum"),
        _heavy=("_heavy", "sum"), _repeat=("_repeat", "sum"),
    ).reset_index()
    denom = out["cis_raw"].replace(0, np.nan)
    out["peak_share"] = (out["_peak"] / denom).fillna(0.0)
    out["junction_share"] = (out["_junc"] / denom).fillna(0.0)
    out["heavy_share"] = (out["_heavy"] / denom).fillna(0.0)
    out["repeat_share"] = (out["_repeat"] / denom).fillna(0.0)
    out["cis_100"] = out["cis_raw"].rank(pct=True) * 100.0
    out["is_critical"] = out["cis_raw"].rank(pct=True) >= config.CRITICAL_PERCENTILE
    # top subtypes per cell
    subt = (df.explode("subtypes").groupby("cell_id")["subtypes"]
            .agg(lambda s: list(s.dropna().value_counts().head(3).index)))
    out["top_subtypes"] = out["cell_id"].map(subt).apply(lambda x: x if isinstance(x, list) else [])
    out = out.drop(columns=["_peak", "_junc", "_heavy", "_repeat"])
    out = out.merge(locate.cell_locations(df), on="cell_id", how="left")
    out = out.merge(profile.cell_profiles(df), on="cell_id", how="left")
    geo = cluster.cluster_geometry(df)[
        ["cell_id", "lat", "lng", "hull", "radius_m", "n_points", "gi_z", "is_significant"]
    ]
    out = out.drop(columns=["lat", "lng"]).merge(geo, on="cell_id", how="left")
    return out
