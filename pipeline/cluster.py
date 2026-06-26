import numpy as np
import pandas as pd
from scipy.spatial import ConvexHull, Delaunay, QhullError
from scipy.stats import norm
from sklearn.cluster import HDBSCAN

from pipeline import config

# Local equirectangular projection constants (meters per degree).
_M_PER_DEG_LAT = 110540.0
_M_PER_DEG_LNG = 111320.0


def project_to_meters(lat: np.ndarray, lng: np.ndarray):
    """Project lat/lng to local meters about the dataset mean (sub-meter accurate citywide)."""
    lat = np.asarray(lat, dtype=float)
    lng = np.asarray(lng, dtype=float)
    lat0 = float(lat.mean())
    lng0 = float(lng.mean())
    x = (lng - lng0) * _M_PER_DEG_LNG * np.cos(np.radians(lat0))
    y = (lat - lat0) * _M_PER_DEG_LAT
    return x, y, lat0, lng0


def unproject_from_meters(x: np.ndarray, y: np.ndarray, lat0: float, lng0: float):
    """Inverse of project_to_meters."""
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    lat = y / _M_PER_DEG_LAT + lat0
    lng = x / (_M_PER_DEG_LNG * np.cos(np.radians(lat0))) + lng0
    return lat, lng


def snap_unique(x: np.ndarray, y: np.ndarray, snap_m: float):
    """Snap projected points to a snap_m grid; return sorted unique cells with weights and an
    inverse index mapping each input point to its unique-cell row (for label propagation)."""
    kx = np.round(np.asarray(x, dtype=float) / snap_m).astype(np.int64)
    ky = np.round(np.asarray(y, dtype=float) / snap_m).astype(np.int64)
    keys = np.stack([kx, ky], axis=1)
    # unique rows, sorted (deterministic), with inverse + counts
    uniq, inverse, counts = np.unique(keys, axis=0, return_inverse=True, return_counts=True)
    inverse = np.asarray(inverse).reshape(-1)
    ux = uniq[:, 0].astype(float) * snap_m
    uy = uniq[:, 1].astype(float) * snap_m
    return ux, uy, counts.astype(float), inverse


def cluster_unique(ux: np.ndarray, uy: np.ndarray) -> np.ndarray:
    """HDBSCAN over the unique snapped points (meters). Returns a label per point; -1 = noise.
    Note: sklearn's HDBSCAN takes no sample_weight — density comes from the points themselves."""
    coords = np.column_stack([np.asarray(ux, float), np.asarray(uy, float)])
    model = HDBSCAN(min_cluster_size=config.CLUSTER_MIN_SIZE,
                    min_samples=config.CLUSTER_MIN_SAMPLES,
                    copy=False)
    return model.fit_predict(coords)


def gi_star(labels: np.ndarray, weight: np.ndarray) -> dict:
    """Getis-Ord Gi* per cluster: standardize each cluster's summed weight against the global
    distribution of point weights. Returns {label: (z, is_significant)} for non-noise labels."""
    labels = np.asarray(labels)
    weight = np.asarray(weight, dtype=float)
    n = len(weight)
    xbar = weight.mean()
    s = weight.std(ddof=0)
    z_crit = float(norm.ppf(1 - (1 - config.GI_SIGNIFICANCE) / 2))  # two-sided
    out = {}
    for lab in sorted(set(labels.tolist())):
        if lab == -1:
            continue
        members = labels == lab
        wi = int(members.sum())
        sum_w = weight[members].sum()
        # Gi* z-score (Ord & Getis 1995), neighborhood = the cluster's own members:
        denom = s * np.sqrt((n * wi - wi * wi) / (n - 1)) if (n > 1 and s > 0) else 0.0
        z = float((sum_w - xbar * wi) / denom) if denom > 0 else 0.0
        out[int(lab)] = (z, bool(abs(z) >= z_crit))
    return out


def _circumradius(p0, p1, p2):
    """Circumradius of a triangle; inf for degenerate (collinear) triangles."""
    a = np.linalg.norm(p1 - p0)
    b = np.linalg.norm(p2 - p1)
    c = np.linalg.norm(p0 - p2)
    s = (a + b + c) / 2.0
    area_sq = s * (s - a) * (s - b) * (s - c)
    if area_sq <= 0:
        return np.inf
    area = np.sqrt(area_sq)
    return (a * b * c) / (4.0 * area)


def _boundary_ring(coords, simplices):
    """Given kept Delaunay triangles, return the outer boundary as an ordered ring of point indices.
    Boundary edges belong to exactly one kept triangle; chain them into a single loop."""
    from collections import defaultdict
    edge_count = defaultdict(int)
    for tri in simplices:
        for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])):
            edge_count[frozenset((a, b))] += 1
    boundary = [tuple(e) for e, n in edge_count.items() if n == 1]
    if not boundary:
        return None
    adj = defaultdict(list)
    for a, b in boundary:
        adj[a].append(b)
        adj[b].append(a)
    # walk the loop from an arbitrary start; bail if it isn't a single clean cycle
    start = boundary[0][0]
    ring = [start]
    prev, cur = None, start
    while True:
        nxts = [v for v in adj[cur] if v != prev]
        if not nxts:
            return None
        nxt = nxts[0]
        if nxt == start:
            break
        ring.append(nxt)
        prev, cur = cur, nxt
        if len(ring) > len(coords):
            return None
    # the walk closed a cycle, but if the kept-triangle set has multiple
    # disconnected components, that cycle may cover only one of them while
    # silently dropping the rest. A genuine single-component boundary has
    # exactly as many ring vertices as boundary edges; anything fewer means
    # other boundary edges were never visited -> reject rather than return
    # a partial ring.
    if len(ring) != len(boundary):
        return None
    return ring


def _simplify_ring(ring_xy, max_vertices):
    """Cap vertex count by keeping every k-th vertex (cheap, order-preserving)."""
    if len(ring_xy) <= max_vertices:
        return ring_xy
    step = int(np.ceil(len(ring_xy) / max_vertices))
    return ring_xy[::step]


def cluster_hull(mx: np.ndarray, my: np.ndarray, lat0: float, lng0: float):
    """Concave (alpha-shape) hull of a cluster's member meter-coords, returned as a ring of
    [lng, lat] pairs (<= HULL_MAX_VERTICES). Convex-hull fallback; None for degenerate clusters."""
    pts = np.column_stack([np.asarray(mx, float), np.asarray(my, float)])
    distinct = np.unique(np.round(pts, 3), axis=0)
    if len(distinct) < 3:
        return None
    # collinearity check: zero-area convex hull -> degenerate
    try:
        conv = ConvexHull(distinct)
    except QhullError:
        return None
    if conv.volume <= 1e-9:
        return None

    ring_idx = None
    try:
        tri = Delaunay(pts)
        keep = [s for s in tri.simplices
                if _circumradius(pts[s[0]], pts[s[1]], pts[s[2]]) <= config.HULL_ALPHA_M]
        if keep:
            ring_idx = _boundary_ring(pts, keep)
    except QhullError:
        ring_idx = None

    if ring_idx:
        ring_xy = pts[ring_idx]
    else:
        # convex fallback (already computed on distinct points)
        ring_xy = distinct[conv.vertices]

    ring_xy = _simplify_ring(ring_xy, config.HULL_MAX_VERTICES)
    lat, lng = unproject_from_meters(ring_xy[:, 0], ring_xy[:, 1], lat0, lng0)
    return [[float(lng[i]), float(lat[i])] for i in range(len(lat))]


def _label_to_cell_id(label: int) -> str:
    return config.NOISE_LABEL if label == -1 else f"c{label:04d}"


def assign_clusters(df: pd.DataFrame) -> pd.DataFrame:
    """Drop-in replacement for hotspots.assign_cells: cluster the violations and tag each row with
    an opaque cell_id (cluster label or NOISE_LABEL) plus the cluster's weighted-centroid cell_lat/lng."""
    df = df.copy()
    lat = df["latitude"].to_numpy(float)
    lng = df["longitude"].to_numpy(float)
    x, y, lat0, lng0 = project_to_meters(lat, lng)
    ux, uy, _weight, inverse = snap_unique(x, y, config.CLUSTER_SNAP_M)
    ulabels = cluster_unique(ux, uy)
    row_labels = ulabels[inverse]                       # propagate unique-point labels to raw rows
    df["cell_id"] = [_label_to_cell_id(int(lbl)) for lbl in row_labels]

    # weighted centroid per non-noise cluster, in lat/lng
    df["_x"], df["_y"] = x, y
    cent = (df[df["cell_id"] != config.NOISE_LABEL]
            .groupby("cell_id")[["_x", "_y"]].mean())
    clat, clng = unproject_from_meters(cent["_x"].to_numpy(), cent["_y"].to_numpy(), lat0, lng0)
    cent_lat = dict(zip(cent.index, clat, strict=False))
    cent_lng = dict(zip(cent.index, clng, strict=False))
    # noise rows: use their own coordinate (placeholder; dropped before aggregation)
    df["cell_lat"] = [cent_lat.get(cid, la) for cid, la in zip(df["cell_id"], lat, strict=False)]
    df["cell_lng"] = [cent_lng.get(cid, lo) for cid, lo in zip(df["cell_id"], lng, strict=False)]
    df = df.drop(columns=["_x", "_y"])
    return df


def cluster_geometry(df: pd.DataFrame) -> pd.DataFrame:
    """One row per non-noise cluster: centroid, hull, radius_m, n_points, gi_z, is_significant."""
    lat = df["latitude"].to_numpy(float)
    lng = df["longitude"].to_numpy(float)
    x, y, lat0, lng0 = project_to_meters(lat, lng)
    work = df.assign(_x=x, _y=y)
    non_noise = work[work["cell_id"] != config.NOISE_LABEL]

    # Gi* treats each CLUSTER as one observation, weighted by its member count,
    # standardized against the distribution of all cluster counts. A cluster far
    # above the mean cluster size is a significant hotspot. (Unit per-member weights
    # make Gi*'s numerator (sum_w - xbar*wi) always 0, since sum_w = wi for weight=1 --
    # that's why the old call produced z=0 for every cluster.)
    counts = non_noise.groupby("cell_id").size()
    label_of = {cid: i for i, cid in enumerate(counts.index)}
    int_labels = np.arange(len(counts))
    counts_array = counts.to_numpy(dtype=float)
    gi = gi_star(int_labels, counts_array)              # {int_label: (z, sig)}, one obs per cluster

    rows = []
    for cid, grp in non_noise.groupby("cell_id"):
        mx = grp["_x"].to_numpy()
        my = grp["_y"].to_numpy()
        cx, cy = mx.mean(), my.mean()
        clat, clng = unproject_from_meters(np.array([cx]), np.array([cy]), lat0, lng0)
        dists = np.sqrt((mx - cx) ** 2 + (my - cy) ** 2)
        radius_m = float(np.percentile(dists, 95)) if len(dists) else 0.0
        radius_m = max(radius_m, 1.0)                   # never zero (single-point safety)
        hull = cluster_hull(mx, my, lat0, lng0)
        z, sig = gi.get(label_of[cid], (0.0, False))
        rows.append({"cell_id": cid, "lat": float(clat[0]), "lng": float(clng[0]),
                     "hull": hull, "radius_m": radius_m, "n_points": int(len(grp)),
                     "gi_z": float(z), "is_significant": bool(sig)})
    return pd.DataFrame(rows)


def cluster_meta(df: pd.DataFrame) -> dict:
    n_noise = int((df["cell_id"] == config.NOISE_LABEL).sum())
    total = int(len(df))
    geo = cluster_geometry(df)
    return {
        "n_clusters": int(len(geo)),
        "n_significant": int(geo["is_significant"].sum()) if len(geo) else 0,
        "n_noise_violations": n_noise,
        "noise_share": (n_noise / total) if total else 0.0,
        "min_cluster_size": config.CLUSTER_MIN_SIZE,
        "min_samples": config.CLUSTER_MIN_SAMPLES,
        "total_clustered_violations": total - n_noise,
    }
