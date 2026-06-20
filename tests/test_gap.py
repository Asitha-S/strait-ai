import pandas as pd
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
