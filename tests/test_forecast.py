import os
import pandas as pd
from pipeline.forecast import build_panel, train_predict

def _df():
    rng = pd.date_range("2024-01-01", periods=40, freq="D")
    rows = []
    for i, d in enumerate(rng):
        rows.append({"cell_id": "a", "date": d.date(), "hour": 9, "dow": d.dayofweek,
                     "is_weekend": d.dayofweek >= 5, "is_named_junction": True,
                     "incident_impact": 10.0 + (i % 5)})
        rows.append({"cell_id": "b", "date": d.date(), "hour": 19, "dow": d.dayofweek,
                     "is_weekend": d.dayofweek >= 5, "is_named_junction": False,
                     "incident_impact": 1.0})
    return pd.DataFrame(rows)

def test_panel_has_label():
    panel = build_panel(_df())
    assert "is_critical_next" in panel.columns
    assert panel["is_critical_next"].isin([0, 1]).all()

def test_train_predict_returns_risk_and_cv_metrics():
    risk, metrics = train_predict(build_panel(_df()))
    assert set(risk.keys()) == {"a", "b"}
    assert all(0.0 <= v <= 1.0 for v in risk.values())
    assert "cv_auc_mean" in metrics and "fallback" in metrics

def test_persists_model_artifact(tmp_path):
    out = str(tmp_path / "risk_model.joblib")
    risk, metrics = train_predict(build_panel(_df()), model_out=out)
    if not metrics["fallback"]:
        assert os.path.exists(out)

def test_fallback_on_tiny_data(tmp_path):
    tiny = pd.DataFrame({"cell_id": ["a"], "date": [pd.Timestamp('2024-01-01').date()],
                         "hour": [9], "dow": [0], "is_weekend": [False],
                         "is_named_junction": [True], "incident_impact": [5.0]})
    risk, metrics = train_predict(build_panel(tiny), model_out=str(tmp_path / "m.joblib"))
    assert metrics["fallback"] is True
    assert all(v == 0.0 for v in risk.values())
