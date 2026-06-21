import os

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import TimeSeriesSplit

from pipeline import config

_BASES = ["count", "impact"]
_FEATURES = (
    [f"{p}_{t}" for t in _BASES for p in
     ["prev", "base", "roll3", "roll5", "ewm", "vol", "trend", "lag2"]]
    + ["peak_share", "week_sin", "week_cos"]
)


def _week_key(dates: pd.Series) -> pd.Series:
    d = pd.to_datetime(dates)
    return (d - pd.to_timedelta(d.dt.dayofweek, unit="D")).dt.normalize()


def build_station_panel(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["week"] = _week_key(d["date"])
    peak = (d["peak_factor"] >= config.PEAK_FACTOR["peak"]).astype(float)
    d["_pk"] = peak * d["incident_impact"]
    sp = (d.groupby(["police_station", "week"])
          .agg(count=("incident_impact", "size"),
               impact=("incident_impact", "sum"),
               peak_impact=("_pk", "sum"))
          .reset_index()
          .sort_values(["police_station", "week"]).reset_index(drop=True))
    g = sp.groupby("police_station")
    for t in _BASES:
        col = g[t]
        sp[f"prev_{t}"] = col.shift(1)
        sp[f"base_{t}"] = (col.apply(lambda s: s.shift(1).expanding().mean())
                           .reset_index(level=0, drop=True))
        sp[f"roll3_{t}"] = (col.apply(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
                            .reset_index(level=0, drop=True))
        sp[f"roll5_{t}"] = (col.apply(lambda s: s.shift(1).rolling(5, min_periods=1).mean())
                            .reset_index(level=0, drop=True))
        sp[f"ewm_{t}"] = (col.apply(lambda s: s.shift(1).ewm(span=4, min_periods=1).mean())
                          .reset_index(level=0, drop=True))
        sp[f"vol_{t}"] = (col.apply(lambda s: s.shift(1).expanding(min_periods=2).std())
                          .reset_index(level=0, drop=True)).fillna(0.0)
        sp[f"trend_{t}"] = (sp[f"prev_{t}"] - sp[f"roll3_{t}"]).fillna(0.0)
        sp[f"lag2_{t}"] = col.shift(2)
    cum_pk = (g["peak_impact"].apply(lambda s: s.shift(1).expanding().sum())
              .reset_index(level=0, drop=True))
    cum_im = (g["impact"].apply(lambda s: s.shift(1).expanding().sum())
              .reset_index(level=0, drop=True))
    sp["peak_share"] = (cum_pk / cum_im.replace(0, np.nan)).fillna(0.0)
    woy = sp["week"].dt.isocalendar().week.astype(float)
    sp["week_sin"] = np.sin(2 * np.pi * woy / 52.0)
    sp["week_cos"] = np.cos(2 * np.pi * woy / 52.0)
    sp["next_count"] = g["count"].shift(-1)
    sp["next_impact"] = g["impact"].shift(-1)
    sp = sp.dropna(subset=["next_count", "next_impact", "base_count"]).reset_index(drop=True)
    return sp.drop(columns=["peak_impact"])
