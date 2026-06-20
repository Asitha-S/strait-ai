import pandas as pd

from pipeline.priority import priority_score


def test_priority_blend_and_sort():
    hot = pd.DataFrame({
        "cell_id": ["a", "b"],
        "cis_100": [100.0, 10.0],
        "repeat_share": [0.5, 0.0],
        "junction_share": [1.0, 0.0],
    })
    risk = {"a": 0.9, "b": 0.1}
    out = priority_score(hot, risk).set_index("cell_id")
    assert out.index[0] == "a"          # highest priority first
    assert 0.0 <= out["priority"].max() <= 1.0
    assert out.loc["a", "predicted_risk"] == 0.9
    # exact weighted blend (cis 0.4, repeat 0.2, criticality=junction_share 0.2, risk 0.2):
    # 0.4*1.0 + 0.2*0.5 + 0.2*1.0 + 0.2*0.9 = 0.88. Asserting the value (not just
    # order) catches a weight swap that an ordering-only check would miss.
    assert abs(out.loc["a", "priority"] - 0.88) < 1e-9
    assert abs(out.loc["b", "priority"] - (0.4 * 0.1 + 0.2 * 0.0 + 0.2 * 0.0 + 0.2 * 0.1)) < 1e-9

def test_missing_risk_defaults_zero():
    hot = pd.DataFrame({"cell_id": ["a"], "cis_100": [50.0],
                        "repeat_share": [0.2], "junction_share": [0.3]})
    out = priority_score(hot, {})
    assert out.iloc[0]["predicted_risk"] == 0.0
