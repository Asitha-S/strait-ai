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


def build_weekly_series(df: pd.DataFrame) -> list:
    """Per-station weekly count+impact series for the Forecast page trajectory.
    Re-aggregates from raw (keeps EVERY week, unlike build_station_panel which
    drops the last unlabeled week). Weeks ascending, ISO date strings."""
    if len(df) == 0:
        return []
    d = df.copy()
    d["week"] = _week_key(d["date"])
    g = (d.groupby(["police_station", "week"])
         .agg(count=("incident_impact", "size"), impact=("incident_impact", "sum"))
         .reset_index()
         .sort_values(["police_station", "week"]))
    out = []
    for name, grp in g.groupby("police_station", sort=True):
        weeks = [{"week": w.strftime("%Y-%m-%d"),
                  "count": int(c),
                  "impact": round(float(im), 1)}
                 for w, c, im in zip(grp["week"], grp["count"], grp["impact"], strict=False)]
        out.append({"name": str(name), "weeks": weeks})
    return out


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


def _evaluate(panel: pd.DataFrame, target: str, pi: float | None = None) -> dict:
    """Walk-forward CV of the blended ensemble vs persistence + base-rate baselines.
    Metrics on ORIGINAL units; residuals are log-scale (for the interval).
    `coverage` is computed honestly out-of-fold: the interval (from the same
    quantiles _interval uses) is built around the out-of-fold blended point
    predictions and checked against the out-of-fold actuals."""
    pi = config.STATION_FC_PI if pi is None else pi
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
        yh.append(np.expm1(blended_log))
        bh.append(base[tem])
        ph.append(persist[tem])
        yt_all.append(yt)
        resid.append(np.log1p(yt) - blended_log)
    if used == 0:
        return {"r2": float("nan"), "mae": float("nan"), "rmse": float("nan"),
                "mape": float("nan"), "base_r2": float("nan"), "base_mae": float("nan"),
                "persist_r2": float("nan"), "persist_mae": float("nan"),
                "beats_base": False, "n_splits_used": 0, "residuals": np.array([]),
                "coverage": float("nan")}
    yt = np.concatenate(yt_all)
    yp = np.concatenate(yh)
    bp = np.concatenate(bh)
    pp = np.concatenate(ph)
    resid_all = np.concatenate(resid)
    ylog, plog, blog = np.log1p(yt), np.log1p(pp), np.log1p(bp)
    # Honest out-of-fold coverage: interval built around the out-of-fold
    # blended point predictions (yp), using the same quantile convention as
    # _interval, checked against the out-of-fold actuals (yt).
    lo_q, hi_q = (1 - pi) / 2, 1 - (1 - pi) / 2
    r_lo, r_hi = np.quantile(resid_all, lo_q), np.quantile(resid_all, hi_q)
    oof_log_pt = np.log1p(np.clip(yp, 0, None))
    cov_lo = np.expm1(oof_log_pt + r_lo)
    cov_hi = np.expm1(oof_log_pt + r_hi)
    coverage = float(np.mean((yt >= cov_lo) & (yt <= cov_hi)))
    out = {
        "r2": float(r2_score(ylog, np.log1p(np.clip(yp, 0, None)))),
        "mae": float(mean_absolute_error(yt, yp)), "rmse": _rmse(yt, yp), "mape": _mape(yt, yp),
        "base_r2": float(r2_score(ylog, blog)), "base_mae": float(mean_absolute_error(yt, bp)),
        "persist_r2": float(r2_score(ylog, plog)), "persist_mae": float(mean_absolute_error(yt, pp)),
        "n_splits_used": used, "residuals": resid_all, "coverage": coverage,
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


def _interval(point: np.ndarray, residuals: np.ndarray, pi: float):
    """80% interval from held-out log-residual quantiles, applied around the
    log point prediction then mapped back to original units."""
    if len(residuals) == 0:
        return np.clip(point, 0, None), np.clip(point, 0, None)
    lo_q, hi_q = (1 - pi) / 2, 1 - (1 - pi) / 2
    r_lo, r_hi = np.quantile(residuals, lo_q), np.quantile(residuals, hi_q)
    log_pt = np.log1p(np.clip(point, 0, None))
    lo = np.clip(np.expm1(log_pt + r_lo), 0, None)
    hi = np.clip(np.expm1(log_pt + r_hi), 0, None)
    return lo, hi


def _latest_rows(panel):
    """One row per station: the most recent week (features that predict NEXT week)."""
    return (panel.sort_values("week").groupby("police_station").tail(1)
            .reset_index(drop=True))


def _base_rate_fallback(df, reason):
    panel = build_station_panel(df) if len(df) else pd.DataFrame()
    fc = []
    if len(panel):
        latest = _latest_rows(panel)
        for _, r in latest.iterrows():
            ec, ei = float(r["base_count"]), float(r["base_impact"])
            fc.append({"name": r["police_station"],
                       "expected_count": round(ec, 1), "count_lo": round(ec * 0.6, 1), "count_hi": round(ec * 1.6, 1),
                       "expected_impact": round(ei, 1), "impact_lo": round(ei * 0.6, 1), "impact_hi": round(ei * 1.6, 1),
                       "n_weeks": int((panel["police_station"] == r["police_station"]).sum()),
                       "fallback": True})
    metrics = {"count": None, "impact": None, "coverage_count": None, "coverage_impact": None,
               "fallback": True, "fallback_reason": reason}
    return fc, metrics, build_weekly_series(df)


def train_forecast(df: pd.DataFrame, model_out: str | None = None):
    panel = build_station_panel(df)
    n_weeks = panel["week"].nunique() if len(panel) else 0
    if len(panel) == 0 or n_weeks < config.STATION_FC_MIN_WEEKS:
        return _base_rate_fallback(df, "insufficient_weeks")

    pi = config.STATION_FC_PI
    m_count = _evaluate(panel, "count", pi)
    m_impact = _evaluate(panel, "impact", pi)
    if m_count["n_splits_used"] == 0 or m_impact["n_splits_used"] == 0:
        return _base_rate_fallback(df, "cv_unavailable")

    _, _, pred_count = _fit_point(panel, "count")
    _, _, pred_impact = _fit_point(panel, "impact")
    cov_c = m_count["coverage"]
    cov_i = m_impact["coverage"]

    latest = _latest_rows(panel)
    ec = pred_count(latest)
    ei = pred_impact(latest)
    lo_c, hi_c = _interval(ec, m_count["residuals"], pi)
    lo_i, hi_i = _interval(ei, m_impact["residuals"], pi)
    wk_per = panel.groupby("police_station").size()

    fc = []
    for i, (_, r) in enumerate(latest.iterrows()):
        st = r["police_station"]
        fc.append({"name": st,
                   "expected_count": round(float(ec[i]), 1), "count_lo": round(float(lo_c[i]), 1), "count_hi": round(float(hi_c[i]), 1),
                   "expected_impact": round(float(ei[i]), 1), "impact_lo": round(float(lo_i[i]), 1), "impact_hi": round(float(hi_i[i]), 1),
                   "n_weeks": int(wk_per.get(st, 0)), "fallback": False})

    if model_out:
        os.makedirs(os.path.dirname(model_out), exist_ok=True)
        joblib.dump({"features": _FEATURES, "blend": config.STATION_FC_BLEND}, model_out)

    def _clean(m):
        return {k: v for k, v in m.items() if k != "residuals"}
    metrics = {"count": _clean(m_count), "impact": _clean(m_impact),
               "coverage_count": round(cov_c, 3), "coverage_impact": round(cov_i, 3),
               "fallback": False, "fallback_reason": None}
    return fc, metrics, build_weekly_series(df)
