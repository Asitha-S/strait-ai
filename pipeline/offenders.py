import pandas as pd
from pipeline import config

def repeat_offenders(df: pd.DataFrame) -> pd.DataFrame:
    g = df.groupby("vehicle_number")
    agg = g.agg(
        violations=("cell_id", "size"),
        n_hotspots=("cell_id", "nunique"),
        vehicle_type=("vehicle_type", lambda s: s.astype(str).str.upper().mode().iloc[0]),
        lat=("cell_lat", lambda s: s.mode().iloc[0]),
        lng=("cell_lng", lambda s: s.mode().iloc[0]),
    ).reset_index()
    agg = agg[agg["violations"] >= config.REPEAT_OFFENDER_MIN]
    return agg.sort_values("violations", ascending=False).head(config.REPEAT_OFFENDER_TOP_N).reset_index(drop=True)
