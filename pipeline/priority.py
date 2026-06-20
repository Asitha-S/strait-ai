import pandas as pd

from pipeline import config


def priority_score(hotspots: pd.DataFrame, risk_by_cell: dict) -> pd.DataFrame:
    h = hotspots.copy()
    w = config.PRIORITY_WEIGHTS
    h["predicted_risk"] = h["cell_id"].map(risk_by_cell).fillna(0.0).astype(float)
    cis_n = h["cis_100"] / 100.0
    criticality = h["junction_share"].clip(0, 1)
    h["priority"] = (w["cis"] * cis_n
                     + w["repeat"] * h["repeat_share"].clip(0, 1)
                     + w["criticality"] * criticality
                     + w["risk"] * h["predicted_risk"])
    return h.sort_values("priority", ascending=False).reset_index(drop=True)
