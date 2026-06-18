import os
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import roc_auc_score

FEATURES = ["prev_impact", "roll3_impact", "dow", "is_weekend", "junction"]

def build_panel(df: pd.DataFrame) -> pd.DataFrame:
    daily = (df.groupby(["cell_id", "date"])
             .agg(impact=("incident_impact", "sum"),
                  dow=("dow", "first"), is_weekend=("is_weekend", "first"),
                  junction=("is_named_junction", "first")).reset_index())
    daily = daily.sort_values(["cell_id", "date"])
    g = daily.groupby("cell_id")
    daily["prev_impact"] = g["impact"].shift(1).fillna(0.0)
    daily["roll3_impact"] = (g["impact"].shift(1).rolling(3, min_periods=1).mean()
                             .reset_index(level=0, drop=True).fillna(0.0))
    daily["next_impact"] = g["impact"].shift(-1)
    # leakage-free label threshold: each cell's upper-quartile of impact using
    # only past-and-present data (expanding), never future days.
    daily["thr"] = g["impact"].transform(lambda s: s.expanding(min_periods=5).quantile(0.75))
    daily["is_critical_next"] = (daily["next_impact"] >= daily["thr"]).astype(int)
    daily["is_weekend"] = daily["is_weekend"].astype(int)
    daily["junction"] = daily["junction"].astype(int)
    daily = daily.dropna(subset=["next_impact", "thr"]).reset_index(drop=True)
    return daily.drop(columns=["thr"])

def _make_model():
    return HistGradientBoostingClassifier(max_iter=200, learning_rate=0.08, random_state=0)

def train_predict(panel: pd.DataFrame, model_out: str | None = None):
    cells = sorted(panel["cell_id"].unique()) if len(panel) else []
    fallback = ({c: 0.0 for c in cells},
                {"cv_auc_mean": None, "cv_auc_std": None,
                 "n_train": int(len(panel)), "fallback": True})
    if len(panel) < 30 or panel["is_critical_next"].nunique() < 2:
        return fallback
    try:
        p = panel.sort_values("date").reset_index(drop=True)
        X, y = p[FEATURES], p["is_critical_next"]
        # forward-chaining cross-validation (temporally correct, no leakage)
        aucs = []
        for tr, te in TimeSeriesSplit(n_splits=4).split(X):
            if y.iloc[tr].nunique() < 2 or y.iloc[te].nunique() < 2:
                continue
            m = _make_model().fit(X.iloc[tr], y.iloc[tr])
            aucs.append(roc_auc_score(y.iloc[te], m.predict_proba(X.iloc[te])[:, 1]))
        cv_mean = float(np.mean(aucs)) if aucs else None
        cv_std = float(np.std(aucs)) if aucs else None
        # fit final model on all data and persist the artifact
        final = _make_model().fit(X, y)
        if model_out:
            os.makedirs(os.path.dirname(model_out), exist_ok=True)
            joblib.dump({"model": final, "features": FEATURES}, model_out)
        p = p.assign(_pr=final.predict_proba(X)[:, 1])
        risk = p.groupby("cell_id")["_pr"].mean().to_dict()
        return ({c: float(risk.get(c, 0.0)) for c in cells},
                {"cv_auc_mean": cv_mean, "cv_auc_std": cv_std,
                 "n_train": int(len(p)), "fallback": False})
    except Exception:
        return fallback
