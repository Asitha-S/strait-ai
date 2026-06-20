import pandas as pd

from pipeline.coverage import coverage_curve


def _hot():
    return pd.DataFrame({
        "cell_id": ["a", "b", "c", "d"],
        "priority": [0.9, 0.7, 0.4, 0.1],
        "cis_raw":  [70.0, 20.0, 7.0, 3.0],
    })


def test_coverage_curve_monotonic_and_full():
    out = coverage_curve(_hot())
    cov = [pt["coverage"] for pt in out["curve"]]
    assert out["curve"][0]["k"] == 1
    assert abs(cov[0] - 0.70) < 1e-9              # top cell = 70/100
    assert abs(cov[-1] - 1.0) < 1e-9             # all cells -> 100%
    assert all(b >= a for a, b in zip(cov, cov[1:], strict=False))   # non-decreasing
    assert out["curve_truncated"] is False
    assert out["curve_max_k"] == 4
    assert abs(out["curve_max_coverage"] - 1.0) < 1e-9


def test_coverage_headline_numbers():
    out = coverage_curve(_hot())
    assert out["total_impact"] == 100.0
    assert out["n_cells"] == 4
    assert out["headline"]["k_for_target"] == 1   # top cell already covers 70% >= 50%


def test_coverage_handles_empty():
    out = coverage_curve(pd.DataFrame({"priority": [], "cis_raw": []}))
    assert out["n_cells"] == 0
    assert out["curve"] == []
    assert out["headline"]["k"] == 0
    assert out["headline"]["k_for_target"] == 0
    assert out["curve_truncated"] is False
    assert out["curve_max_k"] == 0
    assert out["curve_max_coverage"] == 0.0


def test_coverage_curve_truncation_is_flagged(monkeypatch):
    from pipeline import config, coverage
    monkeypatch.setattr(config, "COVERAGE_MAX_K", 2)
    out = coverage.coverage_curve(_hot())   # 4 cells, cap 2
    assert out["curve_truncated"] is True
    assert out["curve_max_k"] == 2
    assert len(out["curve"]) == 2
    assert out["n_cells"] == 4               # n_cells unaffected by the cap
