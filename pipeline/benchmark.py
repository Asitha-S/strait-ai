"""Benchmark the risk-forecast model.

Reports held-out predictive validity under forward-chaining cross-validation,
ALWAYS against the persistence baseline (a single metric in isolation is
meaningless): top-quartile AUC, Spearman, precision@K, per-feature ablation,
permutation importance, and stage runtime.

Run:  python -m pipeline.benchmark
Writes artifacts/benchmark.json and prints a readable report.

Honesty: every number here is out-of-sample (held-out folds), never training
fit. Use the ablation/importance to decide which feature work actually moves
the held-out score — that is the only legitimate way to "maximise".
"""
import json
import os
import time
import warnings

import numpy as np
from scipy.stats import spearmanr
from sklearn.inspection import permutation_importance
from sklearn.model_selection import TimeSeriesSplit

from pipeline import config, enrich, hotspots, load
from pipeline.forecast import (
    WEEKLY_FEATURES,
    _make_reg,
    _precision_at_k,
    _topq_auc,
    build_weekly_panel,
)

# benign: a CV fold whose predictions are constant -> undefined spearman (dropped)
warnings.filterwarnings("ignore", message=".*input array is constant.*")


def _ms(xs):
    xs = [v for v in xs if v is not None and not (isinstance(v, float) and np.isnan(v))]
    if not xs:
        return {"mean": None, "std": None, "n": 0}
    return {"mean": float(np.mean(xs)), "std": float(np.std(xs)), "n": len(xs)}


def cv_metrics(panel, features, n_splits):
    """Forward-chaining CV. Model vs persistence baseline, OOS per fold."""
    p = panel.sort_values("week").reset_index(drop=True)
    X = p[features]
    y = np.log1p(p["next_week_impact"].clip(lower=0).to_numpy())
    uw = np.sort(p["week"].unique())
    acc = {k: [] for k in ["auc", "spearman", "p5", "p10", "p20",
                           "baseline_auc", "baseline_spearman", "baseline_p20"]}
    for tr_i, te_i in TimeSeriesSplit(n_splits=n_splits).split(uw):
        trm = p["week"].isin(set(uw[tr_i])).to_numpy()
        tem = p["week"].isin(set(uw[te_i])).to_numpy()
        if trm.sum() < 10 or tem.sum() < 5:
            continue
        model = _make_reg().fit(X[trm], y[trm])
        pred = model.predict(X[tem])
        yt = p.loc[tem, "next_week_impact"].to_numpy()
        base = p.loc[tem, "prev_week"].to_numpy()  # persistence baseline
        acc["auc"].append(_topq_auc(yt, pred))
        acc["spearman"].append(spearmanr(yt, pred).correlation)
        acc["p5"].append(_precision_at_k(yt, pred, 0.05))
        acc["p10"].append(_precision_at_k(yt, pred, 0.10))
        acc["p20"].append(_precision_at_k(yt, pred, 0.20))
        acc["baseline_auc"].append(_topq_auc(yt, base))
        acc["baseline_spearman"].append(spearmanr(yt, base).correlation)
        acc["baseline_p20"].append(_precision_at_k(yt, base, 0.20))
    return {k: _ms(v) for k, v in acc.items()}


def feature_ablation(panel, n_splits=4):
    """Drop each feature, re-run CV, report the AUC it costs. Big positive delta
    = the feature carries real signal; ~0 or negative = it's dead weight."""
    full = cv_metrics(panel, WEEKLY_FEATURES, n_splits)["auc"]["mean"]
    rows = []
    for f in WEEKLY_FEATURES:
        reduced = [c for c in WEEKLY_FEATURES if c != f]
        auc = cv_metrics(panel, reduced, n_splits)["auc"]["mean"]
        delta = (full - auc) if (full is not None and auc is not None) else None
        rows.append({"dropped": f, "auc_without": auc, "delta": delta})
    rows.sort(key=lambda r: (r["delta"] is None, -(r["delta"] or 0)))
    return {"full_auc": full, "ablation": rows}


def perm_importance(panel, n_splits=4, n_repeats=5):
    """Permutation importance on the last (most recent) held-out fold."""
    p = panel.sort_values("week").reset_index(drop=True)
    X = p[WEEKLY_FEATURES]
    y = np.log1p(p["next_week_impact"].clip(lower=0).to_numpy())
    uw = np.sort(p["week"].unique())
    tr_i, te_i = list(TimeSeriesSplit(n_splits=n_splits).split(uw))[-1]
    trm = p["week"].isin(set(uw[tr_i])).to_numpy()
    tem = p["week"].isin(set(uw[te_i])).to_numpy()
    model = _make_reg().fit(X[trm], y[trm])
    r = permutation_importance(model, X[tem], y[tem], n_repeats=n_repeats, random_state=0)
    pairs = sorted(zip(WEEKLY_FEATURES, r.importances_mean, strict=False),
                   key=lambda kv: kv[1], reverse=True)
    return [{"feature": f, "importance": float(v)} for f, v in pairs]


def _fmt(stat):
    if not stat or stat.get("mean") is None:
        return "  n/a"
    return f"{stat['mean']:.3f}±{stat['std']:.3f}"


def main():
    t0 = time.perf_counter()
    df = hotspots.assign_cells(enrich.enrich(load.load_violations(config.RAW_CSV)))
    t_load = time.perf_counter() - t0
    panel = build_weekly_panel(df)
    t_panel = time.perf_counter() - t0 - t_load

    by_nsplits = {n: cv_metrics(panel, WEEKLY_FEATURES, n) for n in (3, 4, 5)}
    abl = feature_ablation(panel, 4)
    imp = perm_importance(panel, 4)
    runtime = {
        "load_enrich_cells_s": round(t_load, 1),
        "build_panel_s": round(t_panel, 1),
        "total_s": round(time.perf_counter() - t0, 1),
    }
    report = {
        "n_cells": int(panel["cell_id"].nunique()),
        "n_panel_rows": int(len(panel)),
        "n_weeks": int(panel["week"].nunique()),
        "cv_by_nsplits": by_nsplits,
        "feature_ablation": abl,
        "permutation_importance": imp,
        "runtime": runtime,
    }
    os.makedirs(config.ARTIFACTS_DIR, exist_ok=True)
    with open(os.path.join(config.ARTIFACTS_DIR, "benchmark.json"), "w") as f:
        json.dump(report, f, indent=2)

    m4 = by_nsplits[4]
    print("\n=== Risk-forecast benchmark ===")
    print(f"panel: {report['n_cells']} cells x {report['n_weeks']} weeks "
          f"= {report['n_panel_rows']} rows")
    print("\nModel vs persistence baseline (4-fold TimeSeriesSplit, OOS):")
    print(f"  top-quartile AUC : model {_fmt(m4['auc'])}   baseline {_fmt(m4['baseline_auc'])}")
    print(f"  Spearman         : model {_fmt(m4['spearman'])}   baseline {_fmt(m4['baseline_spearman'])}")
    print(f"  precision@20%    : model {_fmt(m4['p20'])}   baseline {_fmt(m4['baseline_p20'])}")
    print(f"  precision@10%    : model {_fmt(m4['p10'])}")
    print(f"  precision@5%     : model {_fmt(m4['p5'])}")
    print("\nAUC stability across folds:")
    for n in (3, 4, 5):
        print(f"  n_splits={n}: AUC {_fmt(by_nsplits[n]['auc'])}")
    print("\nPermutation importance (last fold):")
    for r in imp:
        print(f"  {r['feature']:<16} {r['importance']:+.4f}")
    print(f"\nFeature ablation (AUC lost when dropped; full={abl['full_auc']:.3f}):")
    for r in abl["ablation"]:
        d = f"{r['delta']:+.4f}" if r["delta"] is not None else "  n/a"
        print(f"  drop {r['dropped']:<16} -> AUC {r['auc_without']:.3f}  (delta {d})")
    print(f"\nruntime: {runtime}")
    print("\nwrote: artifacts/benchmark.json")


if __name__ == "__main__":
    main()
