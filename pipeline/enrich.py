import json

import pandas as pd

from pipeline import config


def parse_subtypes(raw) -> list:
    if not isinstance(raw, str) or not raw.strip():
        return []
    try:
        val = json.loads(raw)
        return [str(x).strip().upper() for x in val] if isinstance(val, list) else [str(val).upper()]
    except (json.JSONDecodeError, TypeError):
        return [raw.strip().upper()]

def peak_bucket(hour: int) -> str:
    if hour in config.PEAK_HOURS:
        return "peak"
    if hour in config.SHOULDER_HOURS:
        return "shoulder"
    return "offpeak"

def _sev_violation(subtypes: list) -> float:
    if not subtypes:
        return config.DEFAULT_VIOLATION_SEVERITY
    return max(config.VIOLATION_SEVERITY.get(s, config.DEFAULT_VIOLATION_SEVERITY) for s in subtypes)

def enrich(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["subtypes"] = df["violation_type"].apply(parse_subtypes)
    df["sev_violation"] = df["subtypes"].apply(_sev_violation)
    df["sev_vehicle"] = (df["vehicle_type"].astype(str).str.upper()
                         .map(config.VEHICLE_SEVERITY).fillna(config.DEFAULT_VEHICLE_SEVERITY))
    df["is_named_junction"] = df["junction_name"].astype(str).str.strip() != config.NO_JUNCTION_LABEL
    df["junction_factor"] = df["is_named_junction"].map({True: config.JUNCTION_FACTOR, False: 1.0})
    df["peak_factor"] = df["hour"].astype(int).apply(lambda h: config.PEAK_FACTOR[peak_bucket(h)])
    df["incident_impact"] = (df["sev_violation"] * df["sev_vehicle"]
                             * df["junction_factor"] * df["peak_factor"])
    return df
