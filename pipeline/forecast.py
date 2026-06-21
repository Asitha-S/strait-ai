import os

import joblib
import numpy as np
import pandas as pd
from scipy.stats import spearmanr
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import TimeSeriesSplit

from pipeline import config

WEEKLY_FEATURES = ["base_rate", "prev_week", "roll3_week", "trend",
                   "volatility", "is_named_junction", "peak_share",
                   "week_sin", "week_cos"]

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
    wk["roll3_week"] = (g.apply(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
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
    # Cyclical encoding of week-of-year. Trees mis-split the raw 1-52 ordinal
    # (importance ~0, slightly hurts); sin/cos lets the model use seasonality —
    # measured +0.008 AUC and lower fold variance vs the raw ordinal, consistent
    # across n_splits 3/4/5 (see pipeline/benchmark.py). Calendar-only => no leakage.
    woy = wk["week"].dt.isocalendar().week.astype(float)
    wk["week_sin"] = np.sin(2 * np.pi * woy / 52.0)
    wk["week_cos"] = np.cos(2 * np.pi * woy / 52.0)
    wk["next_week_impact"] = wk.groupby("cell_id")["impact"].shift(-1)
    wk = wk.dropna(subset=["next_week_impact"]).reset_index(drop=True)
    return wk.drop(columns=["peak_impact"])

def _make_reg():
    return HistGradientBoostingRegressor(max_iter=config.HGBR_MAX_ITER,
                                         learning_rate=config.HGBR_LEARNING_RATE,
                                         random_state=0)

def _precision_at_k(y_true, y_pred, frac=config.PRECISION_AT_K_FRAC):
    n = len(y_true)
    k = max(1, int(round(n * frac)))
    top = set(np.argsort(-np.asarray(y_pred))[:k].tolist())
    truth = set(np.argsort(-np.asarray(y_true))[:k].tolist())
    return len(top & truth) / k

def _topq_auc(y_true, y_pred):
    yt = np.asarray(y_true, dtype=float)
    thr = np.quantile(yt, config.TOPQ_AUC_QUANTILE)
    label = (yt >= thr).astype(int)
    if len(set(label.tolist())) < 2:
        return None
    return roc_auc_score(label, y_pred)

def _mean(xs):
    xs = [v for v in xs if v is not None and not np.isnan(v)]
    return float(np.mean(xs)) if xs else None

def _empty_fields(cells):
    return pd.DataFrame({"risk_next_week": 0.0, "weekly_forecast": 0.0},
                        index=pd.Index(cells, name="cell_id"))

def train_predict(panel: pd.DataFrame, model_out: str | None = None):
    cells = sorted(panel["cell_id"].unique()) if len(panel) else []
    def fb(reason, extra=None):
        m = {"auc": None, "spearman": None, "precision_at_20": None,
             "baseline_auc": None, "baseline_spearman": None, "baseline_precision_at_20": None,
             "n_train": int(len(panel)), "fallback": True, "fallback_reason": reason}
        if extra:
            m.update(extra)
        return _empty_fields(cells), m
    n_weeks = panel["week"].nunique() if len(panel) else 0
    if len(panel) < config.RISK_MIN_PANEL_ROWS or n_weeks < config.RISK_MIN_WEEKS:
        return fb("insufficient_data")
    p = panel.sort_values("week").reset_index(drop=True)
    X = p[WEEKLY_FEATURES]
    y = np.log1p(p["next_week_impact"].clip(lower=0).to_numpy())
    uw = np.sort(p["week"].unique())
    spear, prec, aucs, bspear, bprec, baucs = [], [], [], [], [], []
    for tr_i, te_i in TimeSeriesSplit(n_splits=config.CV_N_SPLITS).split(uw):
        train_weeks, test_weeks = set(uw[tr_i]), set(uw[te_i])
        trm = p["week"].isin(train_weeks).to_numpy()
        tem = p["week"].isin(test_weeks).to_numpy()
        if trm.sum() < 10 or tem.sum() < 5:
            continue
        m = _make_reg().fit(X[trm], y[trm])
        pred = m.predict(X[tem])
        yt = p.loc[tem, "next_week_impact"].to_numpy()
        base = p.loc[tem, "prev_week"].to_numpy()  # persistence baseline
        spear.append(spearmanr(yt, pred).correlation)
        prec.append(_precision_at_k(yt, pred))
        aucs.append(_topq_auc(yt, pred))
        bspear.append(spearmanr(yt, base).correlation)
        bprec.append(_precision_at_k(yt, base))
        baucs.append(_topq_auc(yt, base))
    auc, sp, pr = _mean(aucs), _mean(spear), _mean(prec)
    b_auc, b_sp, b_pr = _mean(baucs), _mean(bspear), _mean(bprec)
    metrics_core = {"auc": auc, "spearman": sp, "precision_at_20": pr,
                    "baseline_auc": b_auc, "baseline_spearman": b_sp,
                    "baseline_precision_at_20": b_pr}
    beats_baseline = sp is not None and b_sp is not None and sp > b_sp
    if auc is None or auc < config.RISK_MIN_AUC or not beats_baseline:
        return fb("low_quality", metrics_core)
    final = _make_reg().fit(X, y)
    if model_out:
        os.makedirs(os.path.dirname(model_out), exist_ok=True)
        joblib.dump({"model": final, "features": WEEKLY_FEATURES}, model_out)
    latest = (p.assign(_pred=final.predict(X)).sort_values("week")
              .groupby("cell_id").tail(1).copy())
    latest["risk_next_week"] = latest["_pred"].rank(pct=True)
    latest["weekly_forecast"] = np.expm1(latest["_pred"]).clip(lower=0.0)
    fields = (latest.set_index("cell_id")[["risk_next_week", "weekly_forecast"]]
              .reindex(cells).fillna(0.0))
    metrics = {**metrics_core, "n_train": int(len(p)),
               "fallback": False, "fallback_reason": None}
    return fields, metrics

def dow_profile(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["_dow"] = pd.to_datetime(d["date"]).dt.dayofweek
    by = (d.groupby(["cell_id", "_dow"])["incident_impact"].sum()
          .unstack("_dow").reindex(columns=range(7)).fillna(0.0))
    totals = by.sum(axis=1)
    shares = by.div(totals.replace(0, np.nan), axis=0)
    shares = shares.fillna(1.0 / 7.0)  # uniform when a cell has no impact
    # raw violation counts per day of week
    by_count = (d.groupby(["cell_id", "_dow"]).size()
                .unstack("_dow").reindex(columns=range(7)).fillna(0).astype(int))
    out = pd.DataFrame(index=shares.index)
    out["dow_profile"] = [list(map(float, row)) for row in shares.to_numpy()]
    out["dow_counts"] = [list(map(int, row)) for row in by_count.to_numpy()]
    out.index.name = "cell_id"
    return out

def forecast_daily(weekly_forecast: pd.Series, profiles: pd.DataFrame) -> pd.Series:
    res = {}
    for cell, wf in weekly_forecast.items():
        prof = profiles["dow_profile"].get(cell, [1.0 / 7.0] * 7)
        res[cell] = [float(wf) * p for p in prof]
    return pd.Series(res)

def anomaly(panel: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for cell, g in panel.sort_values("week").groupby("cell_id"):
        impact = g["impact"].to_numpy(dtype=float)
        score, flag = 0.0, False
        if len(impact) >= config.ANOMALY_MIN_WEEKS:
            prior = impact[:-1]
            mu, sd = float(prior.mean()), float(prior.std())
            if sd > 1e-9:
                score = (impact[-1] - mu) / sd
            trending = bool(g["prev_week"].iloc[-1] > g["roll3_week"].iloc[-1])
            flag = bool(score >= config.ANOMALY_Z and trending)
        rows.append({"cell_id": cell, "anomaly_score": float(score), "anomaly_flag": flag})
    return pd.DataFrame(rows).set_index("cell_id")

def forecast_fields(df: pd.DataFrame, model_out: str | None = None):
    panel = build_weekly_panel(df)
    fields, metrics = train_predict(panel, model_out=model_out)
    prof = dow_profile(df)
    daily = forecast_daily(fields["weekly_forecast"], prof)
    anom = anomaly(panel)
    # Key on EVERY cell in the input, not just panel survivors: cells with a
    # single active week are dropped from the weekly panel (no next-week label)
    # but must still get a complete row — the fillna/apply defaults below supply
    # risk=0, a real dow_profile, zeroed forecast_daily, and anomaly_flag=False.
    cells = sorted(df["cell_id"].unique())
    out = pd.DataFrame({"cell_id": cells})
    out["risk_next_week"] = out["cell_id"].map(fields["risk_next_week"]).fillna(0.0)
    out["weekly_forecast"] = out["cell_id"].map(fields["weekly_forecast"]).fillna(0.0)
    out["dow_profile"] = out["cell_id"].map(prof["dow_profile"]).apply(
        lambda v: v if isinstance(v, list) else [1.0 / 7.0] * 7)
    out["dow_counts"] = out["cell_id"].map(prof["dow_counts"]).apply(
        lambda v: v if isinstance(v, list) else [0] * 7)
    out["forecast_daily"] = out["cell_id"].map(daily).apply(
        lambda v: v if isinstance(v, list) else [0.0] * 7)
    _flag = out["cell_id"].map(anom["anomaly_flag"])
    out["anomaly_flag"] = _flag.where(_flag.notna(), False).astype(bool)
    out["anomaly_score"] = out["cell_id"].map(anom["anomaly_score"]).fillna(0.0).astype(float)
    return out, metrics
