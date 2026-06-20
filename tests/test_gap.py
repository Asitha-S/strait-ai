import os

import pandas as pd
import pytest

from pipeline import config as _cfg
from pipeline.gap import enforcement_gap, rank_divergence


def _hot():
    # a: high impact, low enforcement count -> under-served blind spot
    # c: low impact, high enforcement count -> over-served
    return pd.DataFrame({
        "cell_id": ["a", "b", "c"],
        "cis_raw": [100.0, 50.0, 10.0],
        "volume":  [2,      50,   80],
    })


def test_enforcement_gap_columns_and_tiers():
    out = enforcement_gap(_hot()).set_index("cell_id")
    assert out.loc["a", "enforcement_count"] == 2
    assert out.loc["a", "enforcement_gap"] > 0          # high impact, low enforcement
    assert out.loc["a", "gap_tier"] == "under"
    assert out.loc["b", "gap_tier"] == "served"         # gap ~ 0
    assert out.loc["c", "gap_tier"] == "over"


def test_enforcement_gap_does_not_mutate_input():
    h = _hot()
    enforcement_gap(h)
    assert "enforcement_gap" not in h.columns


def test_rank_divergence_reports_correlation():
    d = rank_divergence(_hot())
    assert set(d.keys()) == {"gap_rank_correlation", "gap_divergence_ok"}
    assert -1.0 <= d["gap_rank_correlation"] <= 1.0
    assert d["gap_divergence_ok"] is True               # impact vs count anti-correlated here


def test_rank_divergence_degenerate_single_row_returns_none():
    # A single-row frame causes spearmanr to return NaN (numpy.float64, not Python float).
    # The fix must catch this and return gap_rank_correlation=None, gap_divergence_ok=False.
    single = pd.DataFrame({"cell_id": ["x"], "cis_raw": [42.0], "volume": [5]})
    d = rank_divergence(single)
    assert d["gap_rank_correlation"] is None
    assert d["gap_divergence_ok"] is False


@pytest.mark.skipif(not os.path.exists(_cfg.RAW_CSV), reason="raw CSV not present")
def test_real_csv_gap_fields_complete_and_divergence_recorded_honestly():
    # The dataset is a pure enforcement log: both gap axes (severity-weighted
    # impact and raw enforcement count) are derived from the SAME tickets, so the
    # ranks may not diverge enough to clear GAP_MAX_RANK_CORR. This guard does NOT
    # assert they diverge — true "high-congestion, low-enforcement" blind spots are
    # unprovable from enforcement-only data (selection bias; see the winning-angles
    # spec's demo-safe fallback). It asserts the pipeline produces COMPLETE, HONEST
    # gap fields end-to-end: both tiers populate and the divergence verdict is
    # recorded with real JSON-native types whatever its value.
    from pipeline import enrich, forecast, gap, hotspots, load, priority
    df = hotspots.assign_cells(enrich.enrich(load.load_violations(_cfg.RAW_CSV)))
    hot = hotspots.aggregate_hotspots(df)
    fields, metrics = forecast.forecast_fields(df)
    hot = hot.merge(fields, on="cell_id", how="left")
    hot = priority.priority_score(hot, dict(zip(fields["cell_id"], fields["risk_next_week"], strict=False)))
    hot = gap.enforcement_gap(hot)
    for col in ("enforcement_count", "enforcement_gap", "gap_tier"):
        assert col in hot.columns, col
    assert {"under", "over"} <= set(hot["gap_tier"]), "gap should still rank divergent cells"
    div = gap.rank_divergence(hot)
    assert isinstance(div["gap_rank_correlation"], float)
    assert -1.0 <= div["gap_rank_correlation"] <= 1.0
    assert isinstance(div["gap_divergence_ok"], bool)
