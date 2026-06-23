import numpy as np
from pipeline import cluster, config


def test_config_keys_present():
    assert config.CLUSTER_SNAP_M == 10
    assert config.CLUSTER_MIN_SIZE == 30
    assert config.CLUSTER_MIN_SAMPLES == 5
    assert config.NOISE_LABEL == "noise"
    assert config.HULL_MAX_VERTICES == 40
    assert config.HULL_ALPHA_M == 150.0
    assert config.GI_SIGNIFICANCE == 0.95


def test_projection_round_trips():
    lat = np.array([12.9771, 12.9000, 13.0100])
    lng = np.array([77.5946, 77.6100, 77.5800])
    x, y, lat0, lng0 = cluster.project_to_meters(lat, lng)
    rlat, rlng = cluster.unproject_from_meters(x, y, lat0, lng0)
    assert np.allclose(rlat, lat, atol=1e-6)
    assert np.allclose(rlng, lng, atol=1e-6)


def test_projection_is_metric():
    # ~0.001 deg lat ≈ 110.5 m
    lat = np.array([12.9000, 12.9010]); lng = np.array([77.6000, 77.6000])
    x, y, _, _ = cluster.project_to_meters(lat, lng)
    assert 109.0 < abs(y[1] - y[0]) < 112.0
