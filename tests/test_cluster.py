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


def test_snap_unique_collapses_and_weights():
    # 3 points within 10m of each other, 1 far away
    x = np.array([0.0, 1.0, 3.0, 500.0])
    y = np.array([0.0, 1.0, 2.0, 500.0])
    ux, uy, w, inv = cluster.snap_unique(x, y, snap_m=10.0)
    assert len(ux) == 2                      # two distinct ~10m cells
    assert w.sum() == 4                      # weights total the input count
    assert sorted(w.tolist()) == [1, 3]      # 3 collapsed + 1 alone
    # inverse maps every input row to a valid unique index
    assert inv.max() < len(ux) and inv.min() >= 0
    assert len(inv) == 4


def test_snap_unique_is_deterministic():
    x = np.array([20.0, 0.0, 10.0]); y = np.array([0.0, 0.0, 0.0])
    ux1, uy1, w1, _ = cluster.snap_unique(x, y, 10.0)
    ux2, uy2, w2, _ = cluster.snap_unique(x[::-1].copy(), y[::-1].copy(), 10.0)
    assert np.array_equal(ux1, ux2) and np.array_equal(w1, w2)  # order-independent
