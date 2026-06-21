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


def _make_reg():
    return HistGradientBoostingRegressor(
        max_iter=config.STATION_FC_HGBR_MAX_ITER,
        learning_rate=config.STATION_FC_HGBR_LR,
        max_leaf_nodes=config.STATION_FC_HGBR_LEAVES,
        random_state=0)


def _rmse(a, b):
    return float(np.sqrt(np.mean((np.asarray(a) - np.asarray(b)) ** 2)))


def _mape(actual, pred):
    actual = np.asarray(actual, dtype=float)
    pred = np.asarray(pred, dtype=float)
    mask = actual > 0
    if not mask.any():
        return float("nan")
    return float(np.mean(np.abs((actual[mask] - pred[mask]) / actual[mask])) * 100.0)


def _evaluate(panel: pd.DataFrame, target: str) -> dict:
    """Walk-forward CV of the blended ensemble vs persistence + base-rate baselines.
    Metrics on ORIGINAL units; residuals are log-scale (for the interval)."""
    p = panel.sort_values("week").reset_index(drop=True)
    X = p[_FEATURES].fillna(0.0)
    y_log = np.log1p(p[f"next_{target}"].clip(lower=0).to_numpy())
    base = p[f"base_{target}"].clip(lower=0).to_numpy()
    persist = p[f"prev_{target}"].fillna(0).clip(lower=0).to_numpy()
    uw = np.sort(p["week"].unique())
    blend = config.STATION_FC_BLEND
    yh, bh, ph, yt_all, resid = [], [], [], [], []
    used = 0
    for tr, te in TimeSeriesSplit(n_splits=config.STATION_FC_CV_SPLITS).split(uw):
        trm = p["week"].isin(set(uw[tr])).to_numpy()
        tem = p["week"].isin(set(uw[te])).to_numpy()
        if trm.sum() < 20 or tem.sum() < 8:
            continue
        used += 1
        m = _make_reg().fit(X[trm], y_log[trm])
        pred_log = m.predict(X[tem])
        base_log = np.log1p(base[tem])
        blended_log = blend * pred_log + (1 - blend) * base_log
        yt = p.loc[tem, f"next_{target}"].to_numpy()
        yh.append(np.expm1(blended_log)); bh.append(base[tem]); ph.append(persist[tem])
        yt_all.append(yt)
        resid.append(np.log1p(yt) - blended_log)
    if used == 0:
        return {"r2": float("nan"), "mae": float("nan"), "rmse": float("nan"),
                "mape": float("nan"), "base_r2": float("nan"), "base_mae": float("nan"),
                "persist_r2": float("nan"), "persist_mae": float("nan"),
                "beats_base": False, "n_splits_used": 0, "residuals": np.array([])}
    yt = np.concatenate(yt_all); yp = np.concatenate(yh)
    bp = np.concatenate(bh); pp = np.concatenate(ph)
    ylog, plog, blog = np.log1p(yt), np.log1p(pp), np.log1p(bp)
    out = {
        "r2": float(r2_score(ylog, np.log1p(np.clip(yp, 0, None)))),
        "mae": float(mean_absolute_error(yt, yp)), "rmse": _rmse(yt, yp), "mape": _mape(yt, yp),
        "base_r2": float(r2_score(ylog, blog)), "base_mae": float(mean_absolute_error(yt, bp)),
        "persist_r2": float(r2_score(ylog, plog)), "persist_mae": float(mean_absolute_error(yt, pp)),
        "n_splits_used": used, "residuals": np.concatenate(resid),
    }
    out["beats_base"] = bool(out["r2"] > out["base_r2"])
    return out


def _fit_point(panel: pd.DataFrame, target: str):
    """Fit the final blended ensemble on all weeks. Returns (model, blend, predict_fn)."""
    p = panel.sort_values("week").reset_index(drop=True)
    X = p[_FEATURES].fillna(0.0)
    y_log = np.log1p(p[f"next_{target}"].clip(lower=0).to_numpy())
    model = _make_reg().fit(X, y_log)
    blend = config.STATION_FC_BLEND

    def predict(rows: pd.DataFrame) -> np.ndarray:
        Xr = rows[_FEATURES].fillna(0.0)
        base_log = np.log1p(rows[f"base_{target}"].clip(lower=0).to_numpy())
        blended_log = blend * model.predict(Xr) + (1 - blend) * base_log
        return np.clip(np.expm1(blended_log), 0, None)

    return model, blend, predict
