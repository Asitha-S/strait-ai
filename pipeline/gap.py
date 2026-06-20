import numpy as np
import pandas as pd
from scipy.stats import spearmanr
from pipeline import config


def _tier(gap: float) -> str:
    t = config.GAP_TIER_THRESHOLD
    if gap >= t:
        return "under"
    if gap <= -t:
        return "over"
    return "served"


def enforcement_gap(hotspots: pd.DataFrame) -> pd.DataFrame:
    h = hotspots.copy()
    h["enforcement_count"] = h["volume"].astype(int)
    impact_rank = h["cis_raw"].rank(pct=True)
    count_rank = h["enforcement_count"].rank(pct=True)
    h["enforcement_gap"] = (impact_rank - count_rank).astype(float)
    h["gap_tier"] = h["enforcement_gap"].apply(_tier)
    return h


def rank_divergence(hotspots: pd.DataFrame) -> dict:
    c = spearmanr(hotspots["cis_raw"], hotspots["volume"]).correlation
    if c is None or (isinstance(c, float) and np.isnan(c)):
        return {"gap_rank_correlation": None, "gap_divergence_ok": False}
    c = float(c)
    return {"gap_rank_correlation": c,
            "gap_divergence_ok": bool(c < config.GAP_MAX_RANK_CORR)}
