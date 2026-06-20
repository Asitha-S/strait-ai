import numpy as np
import pandas as pd
from scipy.stats import spearmanr

from pipeline import config

_PREDICTIVE_KEYS = ["auc", "spearman", "precision_at_20", "baseline_auc",
                    "baseline_spearman", "baseline_precision_at_20", "fallback"]


def temporal_face_validity(df: pd.DataFrame) -> dict:
    if df.empty or "hour" not in df.columns:
        return {"hour_curve": [0.0] * 24, "peak_hour": 0, "peaks_at_commute": False}
    by_hour = df.groupby("hour")["incident_impact"].sum()
    curve = [float(by_hour.get(h, 0.0)) for h in range(24)]
    peak_hour = int(by_hour.idxmax())
    return {"hour_curve": curve, "peak_hour": peak_hour,
            "peaks_at_commute": bool(peak_hour in config.PEAK_HOURS)}


def rank_stability(panel: pd.DataFrame) -> dict:
    if not len(panel):
        return {"mean_week_over_week_spearman": None, "n_week_pairs": 0}
    weeks = sorted(panel["week"].unique())
    wide = panel.pivot_table(index="cell_id", columns="week", values="impact")
    corrs = []
    for w1, w2 in zip(weeks[:-1], weeks[1:], strict=False):
        pair = wide[[w1, w2]].dropna()
        if len(pair) >= 3 and pair[w1].nunique() > 1 and pair[w2].nunique() > 1:
            c = spearmanr(pair[w1], pair[w2]).correlation
            if c is not None and not np.isnan(c):
                corrs.append(float(c))
    return {"mean_week_over_week_spearman": float(np.mean(corrs)) if corrs else None,
            "n_week_pairs": len(corrs)}


def build_validation(df: pd.DataFrame, panel: pd.DataFrame, model_metrics: dict) -> dict:
    predictive = {k: model_metrics.get(k) for k in _PREDICTIVE_KEYS}
    return {"predictive": predictive,
            "temporal": temporal_face_validity(df),
            "stability": rank_stability(panel)}
