import pandas as pd

from pipeline.timeseries import city_kpis, hotspot_timeseries


def _df():
    return pd.DataFrame({
        "cell_id": ["a", "a", "b"],
        "hour": [9, 9, 19],
        "is_weekend": [False, False, True],
        "incident_impact": [4.0, 2.0, 1.0],
        "vehicle_type": ["CAR", "CAR", "SCOOTER"],
        "date": [pd.Timestamp("2024-01-15").date()]*3,
    })

def test_timeseries_groups():
    ts = hotspot_timeseries(_df())
    row = ts[(ts.cell_id == "a") & (ts.hour == 9)].iloc[0]
    assert row["count"] == 2
    assert abs(row["impact"] - 6.0) < 1e-9
    assert row["day_type"] == "weekday"
    rowb = ts[(ts.cell_id == "b") & (ts.hour == 19)].iloc[0]
    assert rowb["day_type"] == "weekend"

def test_city_kpis():
    df = _df()
    hot = pd.DataFrame({"cell_id": ["a", "b"], "is_critical": [True, False]})
    k = city_kpis(df, hot)
    assert k["total_violations"] == 3
    assert k["n_critical_hotspots"] == 1
    assert k["peak_hour"] == 9          # hour with most impact
    assert k["vehicle_mix"]["CAR"] == 2

def test_city_kpis_includes_noise_and_significant():
    df = pd.DataFrame({"incident_impact":[1,2],"hour":[10,11],
                       "date":pd.to_datetime(["2024-01-01","2024-01-02"]),
                       "vehicle_type":["CAR","BIKE"]})
    hot = pd.DataFrame({"is_critical":[True,False],"is_significant":[True,False]})
    k = city_kpis(df, hot, noise_share=0.06)
    assert k["noise_share"] == 0.06
    assert k["n_significant_hotspots"] == 1

def test_city_kpis_empty_df_does_not_crash():
    # An empty input must not raise (idxmax on empty / NaT.date()); return sentinels.
    empty = _df().iloc[0:0]
    k = city_kpis(empty, pd.DataFrame(columns=["cell_id", "is_critical"]))
    assert k["total_violations"] == 0
    assert k["n_critical_hotspots"] == 0
    assert k["peak_hour"] is None
    assert k["date_start"] is None and k["date_end"] is None
    assert k["vehicle_mix"] == {}
