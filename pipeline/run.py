import os
import datetime as dt
from pipeline import config, load, enrich, hotspots, timeseries, offenders, forecast, priority, export

def main():
    df = load.load_violations(config.RAW_CSV)
    df = enrich.enrich(df)
    df = hotspots.assign_cells(df)
    hot = hotspots.aggregate_hotspots(df)
    ts = timeseries.hotspot_timeseries(df)
    kpis = timeseries.city_kpis(df, hot)
    off = offenders.repeat_offenders(df)
    panel = forecast.build_panel(df)
    model_out = os.path.join(config.ROOT, "models", "risk_model.joblib")
    risk, metrics = forecast.train_predict(panel, model_out=model_out)
    hot = priority.priority_score(hot, risk)
    meta = {"generated_at": dt.datetime.now().isoformat(timespec="seconds"),
            "rows": int(len(df)), "n_hotspots": int(len(hot)),
            "model": metrics, "weights": config.PRIORITY_WEIGHTS}
    paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta)
    print(f"rows={len(df)} hotspots={len(hot)} critical={int(hot['is_critical'].sum())} "
          f"peak_hour={kpis['peak_hour']} cv_auc={metrics['cv_auc_mean']} fallback={metrics['fallback']}")
    print("wrote:", *[p.split('/')[-1] for p in paths])

if __name__ == "__main__":
    main()
