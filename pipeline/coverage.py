import pandas as pd

from pipeline import config


def coverage_curve(hotspots: pd.DataFrame, rank_col: str | None = None,
                   value_col: str = "cis_raw") -> dict:
    rank_col = rank_col or config.COVERAGE_RANK_COL
    n = int(len(hotspots))
    if n == 0:
        return {"curve": [], "total_impact": 0.0, "n_cells": 0,
                "curve_max_k": 0, "curve_max_coverage": 0.0, "curve_truncated": False,
                "headline": {"k": 0, "coverage": 0.0,
                             "target": config.COVERAGE_HEADLINE_TARGET, "k_for_target": 0}}
    h = hotspots.sort_values(rank_col, ascending=False).reset_index(drop=True)
    total = float(h[value_col].sum())
    cum = h[value_col].cumsum()
    cov = (cum / total) if total > 0 else cum * 0.0
    max_k = min(n, config.COVERAGE_MAX_K)
    curve = [{"k": int(k + 1), "coverage": float(cov.iloc[k])} for k in range(max_k)]
    hk = min(config.COVERAGE_HEADLINE_K, n)
    target = config.COVERAGE_HEADLINE_TARGET
    reached = cov >= target
    k_for_target = int(reached.values.argmax() + 1) if bool(reached.any()) else n
    return {"curve": curve, "total_impact": total, "n_cells": n,
            "curve_max_k": max_k, "curve_max_coverage": float(cov.iloc[max_k - 1]),
            "curve_truncated": bool(n > config.COVERAGE_MAX_K),
            "headline": {"k": int(hk), "coverage": float(cov.iloc[hk - 1]),
                         "target": float(target), "k_for_target": k_for_target}}
