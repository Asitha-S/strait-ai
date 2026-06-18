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
    out = priority_score(hot, risk)
    assert out.iloc[0]["cell_id"] == "a"          # highest priority first
    assert 0.0 <= out["priority"].max() <= 1.0
    assert out.set_index("cell_id").loc["a", "predicted_risk"] == 0.9

def test_missing_risk_defaults_zero():
    hot = pd.DataFrame({"cell_id": ["a"], "cis_100": [50.0],
                        "repeat_share": [0.2], "junction_share": [0.3]})
    out = priority_score(hot, {})
    assert out.iloc[0]["predicted_risk"] == 0.0
