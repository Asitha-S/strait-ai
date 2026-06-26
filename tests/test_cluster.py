import numpy as np
import pandas as pd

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
    lat = np.array([12.9000, 12.9010])
    lng = np.array([77.6000, 77.6000])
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
    x = np.array([20.0, 0.0, 10.0])
    y = np.array([0.0, 0.0, 0.0])
    ux1, uy1, w1, _ = cluster.snap_unique(x, y, 10.0)
    ux2, uy2, w2, _ = cluster.snap_unique(x[::-1].copy(), y[::-1].copy(), 10.0)
    assert np.array_equal(ux1, ux2) and np.array_equal(w1, w2)  # order-independent


def test_cluster_unique_finds_two_blobs_and_noise(monkeypatch):
    monkeypatch.setattr(config, "CLUSTER_MIN_SIZE", 10)
    monkeypatch.setattr(config, "CLUSTER_MIN_SAMPLES", 3)
    rng = np.random.RandomState(0)
    blob_a = rng.normal([0, 0], 5, size=(40, 2))
    blob_b = rng.normal([500, 500], 5, size=(40, 2))
    noise = np.array([[2000.0, -2000.0], [-3000.0, 3000.0]])
    pts = np.vstack([blob_a, blob_b, noise])
    labels = cluster.cluster_unique(pts[:, 0], pts[:, 1])
    n_clusters = len(set(labels)) - (1 if -1 in labels else 0)
    assert n_clusters == 2
    assert labels[-1] == -1 and labels[-2] == -1   # the two far points are noise


def test_gi_star_flags_concentrated_cluster():
    # cluster 0 holds a huge share of total weight; cluster 1 is average -> 0 should be significant
    labels = np.array([0, 0, 0, 1, 1, 1, -1])
    weight = np.array([300.0, 280.0, 290.0, 5.0, 6.0, 4.0, 1.0])
    out = cluster.gi_star(labels, weight)
    assert set(out.keys()) == {0, 1}            # noise (-1) excluded
    z0, sig0 = out[0]
    z1, sig1 = out[1]
    assert z0 > z1                               # the concentrated cluster scores higher
    assert sig0 is True                          # and is significant at 95%
    assert isinstance(sig1, bool)


def test_gi_star_uniform_not_significant():
    labels = np.array([0, 0, 1, 1, 2, 2])
    weight = np.ones(6) * 10.0                   # perfectly uniform
    out = cluster.gi_star(labels, weight)
    assert all(abs(z) < 1.96 for z, _ in out.values())
    assert all(sig is False for _, sig in out.values())


def test_hull_concave_tighter_than_convex_on_L_shape():
    # An L-shaped point set: concave hull area must be < convex hull area.
    from scipy.spatial import ConvexHull
    xs = np.concatenate([np.linspace(0, 100, 40), np.full(40, 0.0)])
    ys = np.concatenate([np.full(40, 0.0), np.linspace(0, 100, 40)])
    hull = cluster.cluster_hull(xs, ys, lat0=12.97, lng0=77.59)
    assert hull is not None
    assert len(hull) <= config.HULL_MAX_VERTICES
    assert all(len(pt) == 2 for pt in hull)          # [lng, lat] pairs
    # convex hull of the same set, in meters, for an area comparison
    conv_area = ConvexHull(np.column_stack([xs, ys])).volume  # 2D "volume" = area
    # reproject hull back to meters to measure its area
    import numpy as _np
    lng = _np.array([p[0] for p in hull])
    lat = _np.array([p[1] for p in hull])
    mx = (lng - 77.59) * 111320.0 * _np.cos(_np.radians(12.97))
    my = (lat - 12.97) * 110540.0
    area = 0.5 * abs(_np.dot(mx, _np.roll(my, 1)) - _np.dot(my, _np.roll(mx, 1)))
    assert area < conv_area                          # concave hugs the L, convex bridges it


def test_hull_degenerate_returns_none():
    assert cluster.cluster_hull(np.array([0.0, 1.0]), np.array([0.0, 1.0]), 12.97, 77.59) is None  # 2 pts
    # collinear points -> None
    xs = np.linspace(0, 50, 10)
    ys = np.zeros(10)
    assert cluster.cluster_hull(xs, ys, 12.97, 77.59) is None


def test_hull_falls_back_to_convex_when_alpha_drops_all(monkeypatch):
    monkeypatch.setattr(config, "HULL_ALPHA_M", 0.001)   # forces every triangle dropped
    rng = np.random.RandomState(1)
    pts = rng.normal(0, 30, size=(30, 2))
    hull = cluster.cluster_hull(pts[:, 0], pts[:, 1], 12.97, 77.59)
    assert hull is not None and len(hull) >= 3           # convex fallback still yields a polygon


def test_hull_disconnected_boundary_falls_back_to_convex(monkeypatch):
    # Two well-separated dense blobs: with a small alpha, kept triangles form
    # two disjoint islands (no triangle bridges the gap). _boundary_ring must
    # detect that its traced cycle doesn't cover all boundary edges and return
    # None so cluster_hull falls back to the convex hull -- a single polygon
    # that ENCLOSES BOTH blobs, rather than silently returning a hull for only
    # one of them and dropping the other's points.
    monkeypatch.setattr(config, "HULL_ALPHA_M", 20.0)
    rng = np.random.RandomState(2)
    blob_a = rng.normal([0.0, 0.0], 3.0, size=(15, 2))
    blob_b = rng.normal([2000.0, 2000.0], 3.0, size=(15, 2))
    pts = np.vstack([blob_a, blob_b])
    hull = cluster.cluster_hull(pts[:, 0], pts[:, 1], 12.97, 77.59)
    assert hull is not None
    lng = np.array([p[0] for p in hull])
    lat = np.array([p[1] for p in hull])
    mx = (lng - 77.59) * 111320.0 * np.cos(np.radians(12.97))
    my = (lat - 12.97) * 110540.0
    # bounding box of the returned hull must span BOTH blobs, proving neither
    # was silently dropped (a single-component partial ring would only cover
    # the ~3m-wide footprint of one blob, not the ~2000m gap between them).
    assert mx.max() - mx.min() > 1000.0
    assert my.max() - my.min() > 1000.0


def _blob_df():
    # two dense blobs + a couple of scattered points
    rng = np.random.RandomState(0)
    a = rng.normal([12.9771, 77.5946], 0.0003, size=(60, 2))
    b = rng.normal([12.9300, 77.6100], 0.0003, size=(60, 2))
    noise = np.array([[12.99, 77.50], [12.90, 77.70]])
    pts = np.vstack([a, b, noise])
    return pd.DataFrame({"latitude": pts[:, 0], "longitude": pts[:, 1]})


def test_assign_clusters_labels_and_centroids(monkeypatch):
    monkeypatch.setattr(config, "CLUSTER_MIN_SIZE", 15)
    monkeypatch.setattr(config, "CLUSTER_MIN_SAMPLES", 3)
    df = cluster.assign_clusters(_blob_df())
    assert {"cell_id", "cell_lat", "cell_lng"} <= set(df.columns)
    non_noise = df[df["cell_id"] != config.NOISE_LABEL]
    assert non_noise["cell_id"].nunique() == 2            # two clusters discovered
    assert (df["cell_id"] == config.NOISE_LABEL).sum() >= 1  # scattered pts are noise
    # centroid of a cluster lies within its members' bbox
    g = non_noise.groupby("cell_id")
    for _, grp in g:
        assert grp["cell_lat"].iloc[0] <= grp["latitude"].max() + 1e-6
        assert grp["cell_lat"].iloc[0] >= grp["latitude"].min() - 1e-6


def test_cluster_geometry_gi_z_reflects_cluster_size(monkeypatch):
    # Big blob (~80 pts) vs small blob (~20 pts), well-separated, both real clusters.
    # Gi* must now weight each cluster by its member count (not unit-per-row weights,
    # which mathematically always yield z=0). The bigger cluster should score higher.
    monkeypatch.setattr(config, "CLUSTER_MIN_SIZE", 10)
    monkeypatch.setattr(config, "CLUSTER_MIN_SAMPLES", 3)
    rng = np.random.RandomState(0)
    big = rng.normal([12.9771, 77.5946], 0.0003, size=(80, 2))
    small = rng.normal([12.9300, 77.6100], 0.0003, size=(20, 2))
    pts = np.vstack([big, small])
    df = pd.DataFrame({"latitude": pts[:, 0], "longitude": pts[:, 1]})
    df = cluster.assign_clusters(df)
    geo = cluster.cluster_geometry(df)
    assert len(geo) == 2
    assert (geo["gi_z"].abs() > 1e-9).any()              # not all-zero anymore
    big_row = geo.loc[geo["n_points"].idxmax()]
    small_row = geo.loc[geo["n_points"].idxmin()]
    assert big_row["gi_z"] > small_row["gi_z"]            # bigger cluster -> higher Gi* z


def test_cluster_geometry_and_meta(monkeypatch):
    monkeypatch.setattr(config, "CLUSTER_MIN_SIZE", 15)
    monkeypatch.setattr(config, "CLUSTER_MIN_SAMPLES", 3)
    df = cluster.assign_clusters(_blob_df())
    geo = cluster.cluster_geometry(df)
    assert set(["cell_id", "lat", "lng", "hull", "radius_m", "n_points", "gi_z", "is_significant"]) <= set(geo.columns)
    assert config.NOISE_LABEL not in set(geo["cell_id"])  # noise excluded
    assert (geo["radius_m"] > 0).all()
    assert geo["n_points"].sum() <= len(df)
    meta = cluster.cluster_meta(df)
    assert meta["n_clusters"] == len(geo)
    assert 0.0 <= meta["noise_share"] <= 1.0
    assert meta["min_cluster_size"] == 15
    assert meta["n_significant"] <= meta["n_clusters"]
