import pandas as pd

from pipeline import config


def repeat_offenders(df: pd.DataFrame) -> pd.DataFrame:
    g = df.groupby("vehicle_number")
    agg = g.agg(
        violations=("cell_id", "size"),
        n_hotspots=("cell_id", "nunique"),
        vehicle_type=("vehicle_type", lambda s: s.astype(str).str.upper().mode().iloc[0]),
    ).reset_index()
    # lat/lng = centroid of each vehicle's single most-frequent cell, so the
    # coordinate is always a real visited cell (never a recombined lat/lng pair).
    modal_cell = g["cell_id"].agg(lambda s: s.value_counts().idxmax())
    centroids = df.drop_duplicates("cell_id").set_index("cell_id")[["cell_lat", "cell_lng"]]
    agg["lat"] = agg["vehicle_number"].map(modal_cell).map(centroids["cell_lat"])
    agg["lng"] = agg["vehicle_number"].map(modal_cell).map(centroids["cell_lng"])
    agg = agg[agg["violations"] >= config.REPEAT_OFFENDER_MIN]
    return agg.sort_values("violations", ascending=False).head(config.REPEAT_OFFENDER_TOP_N).reset_index(drop=True)
