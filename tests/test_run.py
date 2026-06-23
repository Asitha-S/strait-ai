import json
import warnings

import numpy as np
import pandas as pd

from pipeline import config, run


def _write_synthetic_csv(path, n_weeks=20, seed=3):
    """A small but realistic raw CSV: 3 distinct spatial clusters over n_weeks, schema-compatible
    with load_violations (created_datetime as +00, lat/lng, vehicle/violation, status).
    Coordinates are jittered (~tens of meters) around each cell center so density-based
    clustering (HDBSCAN) has real spatial spread to find — a single repeated lat/lng per
    cell collapses to one snapped point per cell, which clustering correctly treats as
    isolated noise (same pattern as tests/test_hotspots.py's jittered blobs)."""
    rng = np.random.RandomState(seed)
    days = pd.date_range("2024-01-01", periods=n_weeks * 7, freq="D")
    cells = [(12.971, 77.594, "BTP051 - Safina Plaza Junction", "HGV"),
             (12.961, 77.601, "No Junction", "CAR"),
             (12.951, 77.611, "No Junction", "SCOOTER")]
    rows, vid = [], 0
    for d in days:
        for i, (lat, lng, junc, vtype) in enumerate(cells):
            for _ in range(2):  # two tickets per cell per day
                vid += 1
                jlat = lat + rng.normal(0, 0.00005)
                jlng = lng + rng.normal(0, 0.00005)
                rows.append({
                    "created_datetime": d.strftime("%Y-%m-%d %H:%M:%S+00"),
                    "latitude": jlat, "longitude": jlng,
                    "vehicle_number": f"KA{(vid % 5):02d}AB{1000 + i}",
                    "vehicle_type": vtype,
                    "violation_type": '["NO PARKING"]',
                    "offence_code": '["NP"]',
                    "junction_name": junc,
                    "location": f"{i}th Main Road, Test Layout, Bengaluru, Karnataka. Pin-56000{i} (India)",
                    "police_station": f"Station{i}",
                    "validation_status": "approved",
                })
    pd.DataFrame(rows).to_csv(path, index=False)


def test_run_main_writes_valid_artifacts(tmp_path, monkeypatch):
    # End-to-end smoke test of the only place forecast->hotspots merge, meta-dict
    # build, gap/coverage, and write_artifacts run together (run.py was 0% covered).
    csv_path = tmp_path / "raw.csv"
    art_dir = tmp_path / "artifacts"
    _write_synthetic_csv(str(csv_path))
    monkeypatch.setattr(config, "RAW_CSV", str(csv_path))
    monkeypatch.setattr(config, "ARTIFACTS_DIR", str(art_dir))
    monkeypatch.setattr(config, "ROOT", str(tmp_path))  # model_out -> tmp/models, not the repo
    # The synthetic fixture has only 3 distinct lat/lng locations — far below the
    # production HDBSCAN thresholds (min_cluster_size=30, min_samples=5). Scale
    # them down so clustering can run on this tiny dataset, same pattern as
    # tests/test_cluster.py.
    monkeypatch.setattr(config, "CLUSTER_MIN_SIZE", 2)
    monkeypatch.setattr(config, "CLUSTER_MIN_SAMPLES", 1)

    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message=".*input array is constant.*")
        run.main()

    expected = ["hotspots.json", "hotspot_timeseries.json", "repeat_offenders.json",
                "city_kpis.json", "meta.json", "validation.json", "coverage.json", "station_forecast.json",
                "station_weekly.json", "cluster_meta.json"]
    for name in expected:
        assert (art_dir / name).exists(), f"missing artifact: {name}"

    hot = json.load(open(art_dir / "hotspots.json"))
    assert len(hot) >= 1
    for key in ("priority", "enforcement_gap", "gap_tier", "cis_raw", "risk_next_week"):
        assert key in hot[0], f"hotspots row missing {key}"

    meta = json.load(open(art_dir / "meta.json"))
    assert {"gap_rank_correlation", "gap_divergence_ok", "model", "weights"} <= set(meta)

    cov = json.load(open(art_dir / "coverage.json"))
    assert "headline" in cov and "curve" in cov and "curve_truncated" in cov
