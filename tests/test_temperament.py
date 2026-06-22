import pandas as pd

from pipeline import temperament


def _df_from_weekly(specs: dict, n_weeks: int = 22) -> pd.DataFrame:
    """Build a df from {cell_id: [weekly_impact, ...]} — one row per active week
    (weekly impact as a single row's incident_impact; temperament re-sums by week)."""
    base = pd.Timestamp("2024-01-01")  # a Monday
    rows = []
    for cell, weekly in specs.items():
        for i, imp in enumerate(weekly):
            if imp <= 0:
                continue
            rows.append({"cell_id": cell, "date": (base + pd.Timedelta(weeks=i)).date(),
                         "incident_impact": float(imp)})
    return pd.DataFrame(rows)


SPECS = {
    "chronic":  [10.0] * 22,                                  # active every week, steady
    "flare":    [2, 2, 2, 2, 100, 2, 2, 2, 2, 2],             # one mid-series spike (10 active)
    "emerging": [1, 2, 3, 4, 5, 6, 7, 8],                     # rising on a low base (8 active)
    "dormant":  [5, 5, 5],                                    # only 3 active weeks
}


def test_temperament_labels_each_shape():
    out = temperament.temperament(_df_from_weekly(SPECS)).set_index("cell_id")
    assert out.loc["chronic", "temperament"] == "chronic"
    assert out.loc["flare", "temperament"] == "flare"
    assert out.loc["emerging", "temperament"] == "emerging"
    assert out.loc["dormant", "temperament"] == "dormant"


def test_temperament_metrics_and_fields():
    out = temperament.temperament(_df_from_weekly(SPECS)).set_index("cell_id")
    for col in ["temperament", "persistence", "burstiness", "trend_slope",
                "active_weeks", "prescription"]:
        assert col in out.columns, col
    # chronic: active all 22 weeks -> persistence 1.0, ~zero burstiness
    assert out.loc["chronic", "persistence"] == 1.0
    assert out.loc["chronic", "active_weeks"] == 22
    assert out.loc["dormant", "active_weeks"] == 3
    # every label maps to a non-empty prescription
    assert out["prescription"].str.len().gt(0).all()


def test_one_row_per_cell():
    out = temperament.temperament(_df_from_weekly(SPECS))
    assert set(out["cell_id"]) == set(SPECS)
    assert len(out) == len(SPECS)
