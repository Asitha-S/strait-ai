import datetime as dt
import os

from pipeline import (
    cluster,
    config,
    coverage,
    enrich,
    export,
    forecast,
    gap,
    hotspots,
    load,
    offenders,
    priority,
    station_forecast,
    stations,
    temperament,
    timeseries,
    validation,
)


def main():
    df = load.load_violations(config.RAW_CSV)
    df = enrich.enrich(df)
    df = cluster.assign_clusters(df)
    hot = hotspots.aggregate_hotspots(df)
    cmeta = cluster.cluster_meta(df)
    hot = hot.merge(temperament.temperament(df), on="cell_id", how="left")
    ts = timeseries.hotspot_timeseries(df)
    kpis = timeseries.city_kpis(df, hot, noise_share=cmeta["noise_share"])
    off = offenders.repeat_offenders(df)
    model_out = os.path.join(config.ROOT, "models", "risk_model.joblib")
    fields, metrics = forecast.forecast_fields(df, model_out=model_out)
    hot = hot.merge(fields, on="cell_id", how="left")
    risk = dict(zip(fields["cell_id"], fields["risk_next_week"], strict=False))
    hot = priority.priority_score(hot, risk)
    hot = gap.enforcement_gap(hot)
    panel = forecast.build_weekly_panel(df)
    val = validation.build_validation(df, panel, metrics)
    cov = coverage.coverage_curve(hot)
    sta = stations.build_stations(hot)
    sf_model_out = os.path.join(config.ROOT, "models", "station_forecast.joblib")
    station_fc, sf_metrics, station_weekly = station_forecast.train_forecast(df, model_out=sf_model_out)
    div = gap.rank_divergence(hot)
    meta = {"generated_at": dt.datetime.now().isoformat(timespec="seconds"),
            "rows": int(len(df)), "n_hotspots": int(len(hot)),
            "model": metrics, "weights": config.PRIORITY_WEIGHTS,
            "gap_rank_correlation": div["gap_rank_correlation"],
            "gap_divergence_ok": div["gap_divergence_ok"],
            "station_forecast": sf_metrics,
            "validation": {
                "predictive_auc": metrics["auc"],
                "rank_stability": val["stability"]["mean_week_over_week_spearman"],
                "peaks_at_commute": val["temporal"]["peaks_at_commute"]}}
    paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta,
                                   validation=val, coverage=cov, stations=sta,
                                   station_forecast=station_fc, station_weekly=station_weekly,
                                   cluster_meta=cmeta)
    print(f"rows={len(df)} hotspots={len(hot)} critical={int(hot['is_critical'].sum())} "
          f"peak_hour={kpis['peak_hour']} auc={metrics['auc']} fallback={metrics['fallback']} "
          f"gap_corr={div['gap_rank_correlation']} "
          f"cover@{cov['headline']['k']}={round(cov['headline']['coverage'], 3)}")
    print("wrote:", *[p.split(os.sep)[-1] for p in paths])

if __name__ == "__main__":
    main()
