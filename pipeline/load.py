import pandas as pd

from pipeline import config


def load_violations(path: str) -> pd.DataFrame:
    df = pd.read_csv(path, low_memory=False)
    # parse timestamps as UTC, drop unparseable
    dt = pd.to_datetime(df["created_datetime"], utc=True, errors="coerce")
    df = df[dt.notna()].copy()
    dt = dt[dt.notna()]
    # convert +00 -> IST
    ist = dt + pd.Timedelta(hours=config.IST_OFFSET_HOURS)
    ist = ist.dt.tz_localize(None)
    df["created_ist"] = ist.values
    # valid Bengaluru bounding box
    df = df[df["latitude"].between(12.6, 13.4) & df["longitude"].between(77.3, 77.9)].copy()
    # drop administratively void tickets (rejected/duplicate) so they don't
    # inflate counts, CIS, rankings, or the training panel
    if "validation_status" in df.columns:
        status = df["validation_status"].astype(str).str.strip().str.lower()
        df = df[~status.isin(config.EXCLUDED_VALIDATION_STATUSES)].copy()
    s = pd.to_datetime(df["created_ist"])
    df["hour"] = s.dt.hour.astype(int)
    df["dow"] = s.dt.dayofweek.astype(int)
    df["is_weekend"] = df["dow"] >= 5
    df["date"] = s.dt.date
    return df.reset_index(drop=True)
