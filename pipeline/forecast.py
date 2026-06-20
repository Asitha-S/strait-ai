import os
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import roc_auc_score
from scipy.stats import spearmanr
from pipeline import config

WEEKLY_FEATURES = ["base_rate", "prev_week", "roll3_week", "trend",
                   "volatility", "is_named_junction", "peak_share", "week_of_year"]

def _week_key(dates: pd.Series) -> pd.Series:
    d = pd.to_datetime(dates)
    return (d - pd.to_timedelta(d.dt.dayofweek, unit="D")).dt.normalize()

def build_weekly_panel(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["week"] = _week_key(d["date"])
    peak = (d["peak_factor"] >= config.PEAK_FACTOR["peak"]).astype(float)
    d["_peak_impact"] = peak * d["incident_impact"]
    wk = (d.groupby(["cell_id", "week"])
          .agg(impact=("incident_impact", "sum"),
               peak_impact=("_peak_impact", "sum"),
               is_named_junction=("is_named_junction", "first"))
          .reset_index()
          .sort_values(["cell_id", "week"]).reset_index(drop=True))
    g = wk.groupby("cell_id")["impact"]
    wk["prev_week"] = g.shift(1).fillna(0.0)
    wk["roll3_week"] = (g.shift(1).rolling(3, min_periods=1).mean()
                        .reset_index(level=0, drop=True).fillna(0.0))
    wk["base_rate"] = (g.apply(lambda s: s.shift(1).expanding().mean())
                       .reset_index(level=0, drop=True).fillna(0.0))
    wk["volatility"] = (g.apply(lambda s: s.shift(1).expanding(min_periods=2).std())
                        .reset_index(level=0, drop=True).fillna(0.0))
    wk["trend"] = (wk["prev_week"] - wk["roll3_week"]).fillna(0.0)
    gp = wk.groupby("cell_id")
    cum_peak = (gp["peak_impact"].apply(lambda s: s.shift(1).expanding().sum())
                .reset_index(level=0, drop=True))
    cum_tot = (gp["impact"].apply(lambda s: s.shift(1).expanding().sum())
               .reset_index(level=0, drop=True))
    wk["peak_share"] = (cum_peak / cum_tot.replace(0, np.nan)).fillna(0.0)
    wk["is_named_junction"] = wk["is_named_junction"].astype(int)
    wk["week_of_year"] = wk["week"].dt.isocalendar().week.astype(int)
    wk["next_week_impact"] = wk.groupby("cell_id")["impact"].shift(-1)
    wk = wk.dropna(subset=["next_week_impact"]).reset_index(drop=True)
    return wk.drop(columns=["peak_impact"])
