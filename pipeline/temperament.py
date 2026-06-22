import numpy as np
import pandas as pd
from scipy.stats import theilslopes

from pipeline import config

# Each label references the ENFORCEMENT-ACTIVITY pattern, never traffic/congestion.
# Prescriptions are enforcement-strategy hypotheses, not guarantees.
_PRESCRIPTIONS = {
    "chronic": "Standing pattern — recommend a structural fix (signage, a designated bay, a regular detail).",
    "flare": "Impact concentrated in 1–2 weeks — a single targeted sweep likely clears most of it. "
             "(A spike may also be a one-time patrol drive — the data can't disambiguate.)",
    "emerging": "Rising week-over-week on a low base — worth intervening early before it entrenches.",
    "dormant": "Too sparse/intermittent to characterize — observe before committing patrols.",
}

LABELS = ("chronic", "flare", "emerging", "dormant")


def _week_key(dates: pd.Series) -> pd.Series:
    d = pd.to_datetime(dates)
    return (d - pd.to_timedelta(d.dt.dayofweek, unit="D")).dt.normalize()


def _classify(active_weeks: int, persistence: float, top2_share: float,
              slope: float, mean_weekly: float) -> str:
    if active_weeks < config.TEMPERAMENT_MIN_ACTIVE_WEEKS:
        return "dormant"
    if top2_share >= config.TEMPERAMENT_FLARE_CONCENTRATION:
        return "flare"
    if mean_weekly > 0 and slope > config.TEMPERAMENT_EMERGING_SLOPE_FRAC * mean_weekly:
        return "emerging"
    if persistence >= config.TEMPERAMENT_CHRONIC_PERSISTENCE:
        return "chronic"
    return "dormant"


def temperament(df: pd.DataFrame) -> pd.DataFrame:
    """Per-cell temperament from the SHAPE of its weekly enforcement-impact series.

    Reads the full per-cell weekly series (every active week, including a cell's
    last/only week — unlike the forecast panel, which drops them), so persistence
    and concentration are honest. Input: df with cell_id, date, incident_impact.
    Returns one row per cell_id: temperament, persistence, burstiness, trend_slope,
    active_weeks, prescription.
    """
    d = df.copy()
    d["week"] = _week_key(d["date"])
    wk = d.groupby(["cell_id", "week"])["incident_impact"].sum().reset_index()
    total_weeks = int(wk["week"].nunique()) or 1

    rows = []
    for cell, g in wk.groupby("cell_id"):
        g = g.sort_values("week")
        impacts = g["incident_impact"].to_numpy(dtype=float)
        active = int(len(impacts))
        total = float(impacts.sum())
        persistence = active / total_weeks
        mean_weekly = total / active if active else 0.0
        top2 = float(np.sort(impacts)[-2:].sum()) if active >= 2 else total
        top2_share = top2 / total if total > 0 else 0.0
        burstiness = float(np.std(impacts) / mean_weekly) if mean_weekly > 0 else 0.0
        # Theil-Sen slope over a zero-filled span (gaps count as low weeks), so a
        # genuinely rising series scores positive and an intermittent one doesn't.
        if active >= 3:
            ordinals = ((g["week"] - g["week"].min()).dt.days // 7).to_numpy()
            span = int(ordinals.max()) + 1
            series = np.zeros(span)
            series[ordinals] = impacts
            slope = float(theilslopes(series, np.arange(span))[0])
        else:
            slope = 0.0

        label = _classify(active, persistence, top2_share, slope, mean_weekly)
        rows.append({
            "cell_id": cell,
            "temperament": label,
            "persistence": round(persistence, 3),
            "burstiness": round(burstiness, 3),
            "trend_slope": round(slope, 4),
            "active_weeks": active,
            "prescription": _PRESCRIPTIONS[label],
        })
    return pd.DataFrame(rows)
