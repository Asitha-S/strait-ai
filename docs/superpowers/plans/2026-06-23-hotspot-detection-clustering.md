# Production-Grade Hotspot Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace 110m grid binning with HDBSCAN density clustering + Getis-Ord Gi* significance + concave alpha-shape footprints, computed offline in the pipeline, keeping the existing app working unchanged on the new cluster identity.

**Architecture:** A new `pipeline/cluster.py` builds the spatial identity (project→snap→HDBSCAN→Gi*→geometry) and replaces `hotspots.assign_cells` at the single call site `run.py:26`. `cell_id` stays an opaque join key, so the entire downstream pipeline and web app are untouched except: `hotspots.aggregate_hotspots` (filter noise + merge cluster geometry), `run.py` (wire `cluster_meta.json` + KPIs), and the web types/loader (additive fields). Pure numpy/scipy/sklearn — no new dependency. Revert is a one-line swap.

**Tech Stack:** Python (pandas, numpy, scikit-learn 1.9 `HDBSCAN`, scipy 1.17 `Delaunay`/`ConvexHull`), pytest. Web: TypeScript, Next.js static loader.

## Global Constraints

- **Permitted dataset only** (`data/jan to may police violation_anonymized791b166.csv`); clustering uses only `latitude`/`longitude`. No external data.
- **No new heavy dependency.** Only `sklearn.cluster.HDBSCAN`, `scipy.spatial.Delaunay`/`ConvexHull`, numpy. `sklearn.HDBSCAN` has **no `sample_weight`** — never call it with one. `pyproj`/`shapely`/`alphashape` are NOT installed and must NOT be added.
- **`cell_id` stays an opaque string key.** Never split/parse/render it. Noise rows carry `cell_id == config.NOISE_LABEL` (`"noise"`).
- **Centroids replace grid corners** under the SAME column names `cell_lat`/`cell_lng` (so `aggregate_hotspots` and `offenders.py` keep working).
- **Determinism:** stable-sort the unique points before clustering so labels reproduce across runs.
- **Honest framing:** report `noise_share` ("M% of violations fall outside any hotspot"); `is_significant` is true only when the Gi* test passes; hulls are real (alpha-shape → convex fallback → null), never fabricated.
- **One `hull` field** per cluster: alpha-shape primary, convex hull fallback, `None` for degenerate (<3 distinct / collinear) clusters.
- **All thresholds in `pipeline/config.py`.**
- **Static, no backend**; `npm run build` static export must stay green; artifacts stay small (hulls ≤ `HULL_MAX_VERTICES`).
- **Rendering hulls / UI redesign is OUT OF SCOPE** — this plan only emits the geometry and keeps the app working.

---

### Task 1: Cluster config + meter projection

Add the clustering config keys and the pure-numpy equirectangular projection (the foundation every later task uses).

**Files:**
- Modify: `pipeline/config.py` (append cluster keys after the existing spatial section near `CELL_PRECISION`, line ~44)
- Create: `pipeline/cluster.py`
- Test: `tests/test_cluster.py` (new)

**Interfaces:**
- Produces:
  - config: `CLUSTER_SNAP_M=10`, `CLUSTER_MIN_SIZE=30`, `CLUSTER_MIN_SAMPLES=5`, `NOISE_LABEL="noise"`, `HULL_MAX_VERTICES=40`, `HULL_ALPHA_M=150.0`, `GI_SIGNIFICANCE=0.95`
  - `project_to_meters(lat: np.ndarray, lng: np.ndarray) -> tuple[np.ndarray, np.ndarray, float, float]` → `(x, y, lat0, lng0)`
  - `unproject_from_meters(x, y, lat0, lng0) -> tuple[np.ndarray, np.ndarray]` → `(lat, lng)`

- [ ] **Step 1: Write the failing test**

```python
# tests/test_cluster.py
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: FAIL (`pipeline.cluster` does not exist / config keys missing).

- [ ] **Step 3: Add config keys**

In `pipeline/config.py`, after the `CELL_PRECISION = 3` line (~44), add:

```python
# --- Density clustering (HDBSCAN) — replaces the grid as the spatial identity ---
CLUSTER_SNAP_M = 10            # snap near-coincident points to ~10m before clustering
CLUSTER_MIN_SIZE = 30          # HDBSCAN min_cluster_size (start; tuned by face-validity gate)
CLUSTER_MIN_SAMPLES = 5        # HDBSCAN min_samples (noise sensitivity)
NOISE_LABEL = "noise"          # sentinel cell_id for points HDBSCAN labels as noise (-1)
HULL_MAX_VERTICES = 40         # simplify each cluster hull to at most this many vertices
HULL_ALPHA_M = 150.0           # alpha radius (m): drop Delaunay triangles with circumradius above this
GI_SIGNIFICANCE = 0.95         # Getis-Ord Gi* confidence for is_significant (95% -> |z| >= 1.96)
```

- [ ] **Step 4: Create `pipeline/cluster.py` with the projection**

```python
import numpy as np
import pandas as pd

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
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add pipeline/config.py pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): cluster config + equirectangular meter projection"
```

---

### Task 2: Snap-and-aggregate to weighted unique points

Collapse near-coincident projected points to a ~10m grid, each carrying its violation `weight`. This is the scaling technique AND the workaround for HDBSCAN's missing `sample_weight`.

**Files:**
- Modify: `pipeline/cluster.py`
- Test: `tests/test_cluster.py`

**Interfaces:**
- Consumes: `project_to_meters` (Task 1).
- Produces: `snap_unique(x: np.ndarray, y: np.ndarray, snap_m: float) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]` → `(ux, uy, weight, inverse)` where `ux`/`uy` are the unique snapped meter coords (sorted, deterministic), `weight[i]` = number of input points at unique `i`, and `inverse[j]` = index into the unique arrays for input point `j` (so labels can be propagated back).

- [ ] **Step 1: Write the failing test**

```python
def test_snap_unique_collapses_and_weights():
    # 3 points within 10m of each other, 1 far away
    x = np.array([0.0, 3.0, 6.0, 500.0])
    y = np.array([0.0, 2.0, 1.0, 500.0])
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py::test_snap_unique_collapses_and_weights -v`
Expected: FAIL (`snap_unique` not defined).

- [ ] **Step 3: Implement `snap_unique`**

Append to `pipeline/cluster.py`:

```python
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): snap-and-aggregate to weighted unique points"
```

---

### Task 3: HDBSCAN clustering of the unique points

Cluster the unique snapped points (unweighted — HDBSCAN has no sample_weight), label noise as `-1`.

**Files:**
- Modify: `pipeline/cluster.py`
- Test: `tests/test_cluster.py`

**Interfaces:**
- Consumes: nothing new.
- Produces: `cluster_unique(ux: np.ndarray, uy: np.ndarray) -> np.ndarray` → integer label per unique point (`-1` = noise), using `HDBSCAN(min_cluster_size=config.CLUSTER_MIN_SIZE, min_samples=config.CLUSTER_MIN_SAMPLES)`.

- [ ] **Step 1: Write the failing test**

```python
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py::test_cluster_unique_finds_two_blobs_and_noise -v`
Expected: FAIL (`cluster_unique` not defined).

- [ ] **Step 3: Implement `cluster_unique`**

Add the import at the top of `pipeline/cluster.py` (with the other imports):

```python
from sklearn.cluster import HDBSCAN
```

Append:

```python
def cluster_unique(ux: np.ndarray, uy: np.ndarray) -> np.ndarray:
    """HDBSCAN over the unique snapped points (meters). Returns a label per point; -1 = noise.
    Note: sklearn's HDBSCAN takes no sample_weight — density comes from the points themselves."""
    coords = np.column_stack([np.asarray(ux, float), np.asarray(uy, float)])
    model = HDBSCAN(min_cluster_size=config.CLUSTER_MIN_SIZE,
                    min_samples=config.CLUSTER_MIN_SAMPLES)
    return model.fit_predict(coords)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): HDBSCAN clustering of unique snapped points"
```

---

### Task 4: Getis-Ord Gi* significance per cluster

Compute the Gi* z-score for each cluster from the spatial concentration of violation weights, and a boolean `is_significant` at the configured confidence.

**Files:**
- Modify: `pipeline/cluster.py`
- Test: `tests/test_cluster.py`

**Interfaces:**
- Consumes: nothing new.
- Produces: `gi_star(labels: np.ndarray, weight: np.ndarray) -> dict[int, tuple[float, bool]]` → for each non-noise label, `(z, is_significant)`. Gi* compares each cluster's summed weight against the global mean weight, standardized; `is_significant` = `abs(z) >= z_crit(config.GI_SIGNIFICANCE)` (two-sided; 0.95 → 1.96).

- [ ] **Step 1: Write the failing test**

```python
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py::test_gi_star_flags_concentrated_cluster -v`
Expected: FAIL (`gi_star` not defined).

- [ ] **Step 3: Implement `gi_star`**

Add the import at the top of `pipeline/cluster.py`:

```python
from scipy.stats import norm
```

Append:

```python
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): Getis-Ord Gi* significance per cluster"
```

---

### Task 5: Alpha-shape concave hull (convex fallback, null for degenerate)

Pure-numpy concave hull via Delaunay + circumradius filter + boundary trace, simplified to ≤`HULL_MAX_VERTICES`, returned as `[[lng,lat],…]`. Convex hull fallback; `None` for degenerate clusters.

**Files:**
- Modify: `pipeline/cluster.py`
- Test: `tests/test_cluster.py`

**Interfaces:**
- Consumes: `unproject_from_meters` (Task 1).
- Produces: `cluster_hull(mx: np.ndarray, my: np.ndarray, lat0: float, lng0: float) -> list | None` — `mx`/`my` are the cluster members' meter coords; returns a ring `[[lng,lat],…]` (≤`HULL_MAX_VERTICES`, lon/lat order) or `None` for <3 distinct / collinear members.

- [ ] **Step 1: Write the failing test**

```python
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
    lng = _np.array([p[0] for p in hull]); lat = _np.array([p[1] for p in hull])
    mx = (lng - 77.59) * 111320.0 * _np.cos(_np.radians(12.97))
    my = (lat - 12.97) * 110540.0
    area = 0.5 * abs(_np.dot(mx, _np.roll(my, 1)) - _np.dot(my, _np.roll(mx, 1)))
    assert area < conv_area                          # concave hugs the L, convex bridges it


def test_hull_degenerate_returns_none():
    assert cluster.cluster_hull(np.array([0.0, 1.0]), np.array([0.0, 1.0]), 12.97, 77.59) is None  # 2 pts
    # collinear points -> None
    xs = np.linspace(0, 50, 10); ys = np.zeros(10)
    assert cluster.cluster_hull(xs, ys, 12.97, 77.59) is None


def test_hull_falls_back_to_convex_when_alpha_drops_all(monkeypatch):
    monkeypatch.setattr(config, "HULL_ALPHA_M", 0.001)   # forces every triangle dropped
    rng = np.random.RandomState(1)
    pts = rng.normal(0, 30, size=(30, 2))
    hull = cluster.cluster_hull(pts[:, 0], pts[:, 1], 12.97, 77.59)
    assert hull is not None and len(hull) >= 3           # convex fallback still yields a polygon
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py::test_hull_degenerate_returns_none -v`
Expected: FAIL (`cluster_hull` not defined).

- [ ] **Step 3: Implement `cluster_hull` + helpers**

Add imports at the top of `pipeline/cluster.py`:

```python
from scipy.spatial import Delaunay, ConvexHull, QhullError
```

Append:

```python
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (11 tests).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): alpha-shape concave hull with convex fallback"
```

---

### Task 6: Public API — `assign_clusters`, `cluster_geometry`, `cluster_meta`

Wire the pieces (Tasks 1–5) into the three public functions the pipeline calls. This is the drop-in replacement for `assign_cells`.

**Files:**
- Modify: `pipeline/cluster.py`
- Test: `tests/test_cluster.py`

**Interfaces:**
- Consumes: `project_to_meters`, `snap_unique`, `cluster_unique`, `gi_star`, `cluster_hull`, `unproject_from_meters` (Tasks 1–5). Input df has `latitude`, `longitude` (from `enrich`).
- Produces:
  - `assign_clusters(df) -> df` — adds `cell_id` (opaque `"cNNNN"` or `config.NOISE_LABEL`), `cell_lat`, `cell_lng` (assigned cluster weighted centroid; noise rows get their own snapped coord as centroid placeholder — they're dropped before aggregation anyway).
  - `cluster_geometry(df) -> df` — one row per non-noise `cell_id`: `cell_id`, `lat`, `lng`, `hull`, `radius_m`, `n_points`, `gi_z`, `is_significant`.
  - `cluster_meta(df) -> dict` — `n_clusters`, `n_significant`, `n_noise_violations`, `noise_share`, `min_cluster_size`, `min_samples`, `total_clustered_violations`.

  (`assign_clusters` caches its per-cluster result on the returned df via private columns `_clat`/`_clng` weighted centroid so `cluster_geometry`/`cluster_meta` recompute consistently from `cell_id`.)

- [ ] **Step 1: Write the failing test**

```python
import pandas as pd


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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py::test_assign_clusters_labels_and_centroids -v`
Expected: FAIL (`assign_clusters` not defined).

- [ ] **Step 3: Implement the public API**

Append to `pipeline/cluster.py`:

```python
def _label_to_cell_id(label: int) -> str:
    return config.NOISE_LABEL if label == -1 else f"c{label:04d}"


def assign_clusters(df: pd.DataFrame) -> pd.DataFrame:
    """Drop-in replacement for hotspots.assign_cells: cluster the violations and tag each row with
    an opaque cell_id (cluster label or NOISE_LABEL) plus the cluster's weighted-centroid cell_lat/lng."""
    df = df.copy()
    lat = df["latitude"].to_numpy(float)
    lng = df["longitude"].to_numpy(float)
    x, y, lat0, lng0 = project_to_meters(lat, lng)
    ux, uy, weight, inverse = snap_unique(x, y, config.CLUSTER_SNAP_M)
    ulabels = cluster_unique(ux, uy)
    row_labels = ulabels[inverse]                       # propagate unique-point labels to raw rows
    df["cell_id"] = [_label_to_cell_id(int(l)) for l in row_labels]

    # weighted centroid per non-noise cluster, in lat/lng
    df["_x"], df["_y"] = x, y
    cent = (df[df["cell_id"] != config.NOISE_LABEL]
            .groupby("cell_id")[["_x", "_y"]].mean())
    clat, clng = unproject_from_meters(cent["_x"].to_numpy(), cent["_y"].to_numpy(), lat0, lng0)
    cent_lat = dict(zip(cent.index, clat))
    cent_lng = dict(zip(cent.index, clng))
    # noise rows: use their own coordinate (placeholder; dropped before aggregation)
    df["cell_lat"] = [cent_lat.get(cid, la) for cid, la in zip(df["cell_id"], lat)]
    df["cell_lng"] = [cent_lng.get(cid, lo) for cid, lo in zip(df["cell_id"], lng)]
    df = df.drop(columns=["_x", "_y"])
    return df


def cluster_geometry(df: pd.DataFrame) -> pd.DataFrame:
    """One row per non-noise cluster: centroid, hull, radius_m, n_points, gi_z, is_significant."""
    lat = df["latitude"].to_numpy(float)
    lng = df["longitude"].to_numpy(float)
    x, y, lat0, lng0 = project_to_meters(lat, lng)
    work = df.assign(_x=x, _y=y)
    non_noise = work[work["cell_id"] != config.NOISE_LABEL]

    # Gi* needs cluster weights = member counts; recompute over integer labels.
    label_of = {cid: i for i, cid in enumerate(sorted(non_noise["cell_id"].unique()))}
    int_labels = non_noise["cell_id"].map(label_of).to_numpy()
    weights = np.ones(len(int_labels))                  # each row weight 1 (counts)
    gi = gi_star(int_labels, weights)                   # {int_label: (z, sig)}
    inv_label = {i: cid for cid, i in label_of.items()}

    rows = []
    for cid, grp in non_noise.groupby("cell_id"):
        mx = grp["_x"].to_numpy(); my = grp["_y"].to_numpy()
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): cluster public API (assign_clusters/geometry/meta)"
```

---

### Task 7: Integrate into `hotspots.aggregate_hotspots` (filter noise + merge geometry)

Make the aggregation drop noise rows and carry the cluster geometry fields onto each hotspot.

**Files:**
- Modify: `pipeline/hotspots.py:17-50`
- Test: `tests/test_hotspots.py`

**Interfaces:**
- Consumes: `cluster.assign_clusters`, `cluster.cluster_geometry` (Task 6).
- Produces: `aggregate_hotspots(df)` output now excludes `NOISE_LABEL` rows and includes `hull`, `radius_m`, `gi_z`, `is_significant`; `lat`/`lng` come from the cluster centroid (via the existing `("cell_lat","first")` which is now the centroid).

- [ ] **Step 1: Write the failing test**

```python
# add to tests/test_hotspots.py
import numpy as np
import pandas as pd
from pipeline import cluster, config
from pipeline.hotspots import aggregate_hotspots


def _clustered_df(monkeypatch):
    monkeypatch.setattr(config, "CLUSTER_MIN_SIZE", 15)
    monkeypatch.setattr(config, "CLUSTER_MIN_SAMPLES", 3)
    rng = np.random.RandomState(0)
    a = rng.normal([12.9771, 77.5946], 0.0003, size=(60, 2))
    noise = np.array([[12.99, 77.50]])
    pts = np.vstack([a, noise])
    df = pd.DataFrame({
        "latitude": pts[:, 0], "longitude": pts[:, 1],
        "incident_impact": np.ones(len(pts)),
        "sev_vehicle": np.ones(len(pts)), "peak_factor": np.ones(len(pts)),
        "is_named_junction": np.zeros(len(pts), dtype=bool),
        "vehicle_number": [f"V{i%5}" for i in range(len(pts))],
        "subtypes": [["X"]] * len(pts),
        "date": pd.date_range("2024-01-01", periods=len(pts), freq="h"),
    })
    return cluster.assign_clusters(df)


def test_aggregate_excludes_noise_and_carries_cluster_fields(monkeypatch):
    df = _clustered_df(monkeypatch)
    hot = aggregate_hotspots(df)
    assert config.NOISE_LABEL not in set(hot["cell_id"])           # noise dropped
    for col in ("hull", "radius_m", "gi_z", "is_significant"):
        assert col in hot.columns                                  # cluster geometry merged
    assert (hot["radius_m"] > 0).all()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_hotspots.py::test_aggregate_excludes_noise_and_carries_cluster_fields -v`
Expected: FAIL (noise present / geometry columns missing).

- [ ] **Step 3: Modify `aggregate_hotspots`**

In `pipeline/hotspots.py`, add the import at the top (with the existing imports):

```python
from pipeline import config, locate, profile, cluster
```

At the start of `aggregate_hotspots` (right after `def aggregate_hotspots(df):`), drop noise rows:

```python
    df = df[df["cell_id"] != config.NOISE_LABEL].copy()
```

Then, at the end (replace the final `return out`), merge the cluster geometry, preferring its centroid `lat`/`lng` over the first-value grid columns:

```python
    out = out.merge(locate.cell_locations(df), on="cell_id", how="left")
    out = out.merge(profile.cell_profiles(df), on="cell_id", how="left")
    geo = cluster.cluster_geometry(df)[
        ["cell_id", "lat", "lng", "hull", "radius_m", "gi_z", "is_significant"]
    ]
    out = out.drop(columns=["lat", "lng"]).merge(geo, on="cell_id", how="left")
    return out
```

(The `out.agg(lat=("cell_lat","first"), lng=("cell_lng","first"), ...)` still runs — we drop those two columns and replace them with the centroid from `cluster_geometry`, which is the same value, keeping the schema while making the source explicit.)

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_hotspots.py -v`
Expected: PASS (the new test + existing tests; if an existing test built grid `cell_id`s via `assign_cells`, it still works because `aggregate_hotspots` now expects `cell_id`/`cell_lat`/`cell_lng` which `assign_cells` also produces and has no `NOISE_LABEL` rows — the filter is a no-op there, and `cluster_geometry` recomputes from the same coords). If any existing `test_hotspots.py` assertion checks an exact grid `lat`/`lng`, update it to read the centroid value, not weaken it.

- [ ] **Step 5: Commit**

```bash
git add pipeline/hotspots.py tests/test_hotspots.py
git commit -m "feat(pipeline): aggregate on clusters — drop noise, merge hull/radius/gi*"
```

---

### Task 8: Wire `run.py` — swap the call, emit `cluster_meta.json`, extend KPIs

Flip the spatial-identity step to clustering and surface the cluster meta + honest KPIs.

**Files:**
- Modify: `pipeline/run.py:26`, `pipeline/run.py:55-57` (export call), `pipeline/timeseries.py` (`city_kpis`)
- Modify: `pipeline/export.py` (add `cluster_meta=` kwarg)
- Test: `tests/test_run.py`, `tests/test_export.py`, `tests/test_timeseries.py`

**Interfaces:**
- Consumes: `cluster.assign_clusters`, `cluster.cluster_meta` (Task 6).
- Produces: `cluster_meta.json` written; `city_kpis` gains `noise_share` + `n_significant_hotspots`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_export.py — add
from pipeline.export import write_artifacts

def test_write_artifacts_emits_cluster_meta(tmp_path):
    import pandas as pd
    empty = pd.DataFrame([{"cell_id": "c0001"}])
    paths = write_artifacts(str(tmp_path), empty, empty, empty, empty, {"a": 1},
                            cluster_meta={"n_clusters": 3, "noise_share": 0.06})
    names = [p.split("/")[-1] for p in paths]
    assert "cluster_meta.json" in names
```

```python
# tests/test_timeseries.py — add
import pandas as pd
from pipeline.timeseries import city_kpis

def test_city_kpis_includes_noise_and_significant():
    df = pd.DataFrame({"incident_impact":[1,2],"hour":[10,11],
                       "date":pd.to_datetime(["2024-01-01","2024-01-02"]),
                       "vehicle_type":["CAR","BIKE"]})
    hot = pd.DataFrame({"is_critical":[True,False],"is_significant":[True,False]})
    k = city_kpis(df, hot, noise_share=0.06)
    assert k["noise_share"] == 0.06
    assert k["n_significant_hotspots"] == 1
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_export.py::test_write_artifacts_emits_cluster_meta tests/test_timeseries.py::test_city_kpis_includes_noise_and_significant -v`
Expected: FAIL (`cluster_meta` kwarg / `noise_share` param missing).

- [ ] **Step 3a: Extend `export.write_artifacts`**

In `pipeline/export.py`, add `cluster_meta=None` to the signature and emit it:

```python
def write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta,
                    validation=None, coverage=None, stations=None, station_forecast=None,
                    station_weekly=None, cluster_meta=None) -> list:
```

After the `station_weekly` block:

```python
    if cluster_meta is not None:
        files["cluster_meta.json"] = cluster_meta
```

- [ ] **Step 3b: Extend `city_kpis`**

In `pipeline/timeseries.py`, change the signature and return. New signature:

```python
def city_kpis(df: pd.DataFrame, hotspots: pd.DataFrame, noise_share: float = 0.0) -> dict:
```

In the non-empty return dict, add two keys:

```python
        "noise_share": float(noise_share),
        "n_significant_hotspots": int(hotspots["is_significant"].sum()) if "is_significant" in hotspots else 0,
```

(Also add `"noise_share": 0.0, "n_significant_hotspots": 0` to the early `if df.empty` return dict.)

- [ ] **Step 3c: Wire `run.py`**

In `pipeline/run.py`:
- Add `cluster` to the imports (line ~4 block): insert `cluster,` alphabetically.
- Line 26: `df = hotspots.assign_cells(df)` → `df = cluster.assign_clusters(df)`.
- After `hot = gap.enforcement_gap(hot)` (line 37) build the meta and pass `noise_share` to kpis. Replace the `kpis = timeseries.city_kpis(df, hot)` line (line 30) — but note `hot` isn't built until after; keep `kpis` where it is but compute `cmeta` early:

  After line 27 (`hot = hotspots.aggregate_hotspots(df)`), add:
  ```python
      cmeta = cluster.cluster_meta(df)
  ```
  Change line 30 to:
  ```python
      kpis = timeseries.city_kpis(df, hot, noise_share=cmeta["noise_share"])
  ```
  (`hot` now carries `is_significant` from Task 7, so `n_significant_hotspots` computes.)
- In the `export.write_artifacts(...)` call (line 55), add `cluster_meta=cmeta`:
  ```python
      paths = export.write_artifacts(config.ARTIFACTS_DIR, hot, ts, kpis, off, meta,
                                     validation=val, coverage=cov, stations=sta,
                                     station_forecast=station_fc, station_weekly=station_weekly,
                                     cluster_meta=cmeta)
  ```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_export.py tests/test_timeseries.py tests/test_run.py -v`
Expected: PASS. If `test_run.py` asserts a hotspot count or grid-specific value, update it to the cluster reality (count is now data-driven, not 7,397) — a legitimate contract change, not a weakened assertion.

- [ ] **Step 5: Commit**

```bash
git add pipeline/run.py pipeline/export.py pipeline/timeseries.py tests/
git commit -m "feat(pipeline): wire clustering into run — cluster_meta.json + honest KPIs"
```

---

### Task 9: Web — types + loader for cluster fields and `cluster_meta.json`

Keep the app working: add the additive `Hotspot` fields, the `ClusterMeta` type, and load the new artifact. No component changes.

**Files:**
- Modify: `web/lib/types.ts`, `web/lib/data.ts`
- Test: `web/__tests__/data-cluster.test.ts` (new)

**Interfaces:**
- Consumes: the new `cluster_meta.json` artifact + the new hotspot fields from the pipeline.
- Produces: `Hotspot` gains `hull`, `radius_m`, `gi_z`, `is_significant`; `AppData` gains `clusterMeta`; `CityKpis` gains `noise_share`, `n_significant_hotspots`.

- [ ] **Step 1: Write the failing test**

```ts
// web/__tests__/data-cluster.test.ts
import { describe, it, expect } from "vitest";
import { assembleAppData } from "../lib/data";

const base = {
  hotspots: [], meta: {}, validation: {}, coverage: {}, city_kpis: {},
  hotspot_timeseries: [], repeat_offenders: [], stations: [],
  station_forecast: [], station_weekly: [],
};

describe("assembleAppData — cluster artifacts", () => {
  it("maps cluster_meta into AppData", () => {
    const data = assembleAppData({
      ...base,
      cluster_meta: { n_clusters: 300, n_significant: 80, noise_share: 0.06,
                      n_noise_violations: 1, min_cluster_size: 30, min_samples: 5,
                      total_clustered_violations: 1 },
    });
    expect(data.clusterMeta.n_clusters).toBe(300);
    expect(data.clusterMeta.noise_share).toBeCloseTo(0.06);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/data-cluster.test.ts`
Expected: FAIL (`cluster_meta` not handled / `clusterMeta` undefined).

- [ ] **Step 3a: Extend `web/lib/types.ts`**

Add to the `Hotspot` interface (with the other additive fields):

```ts
  hull: [number, number][] | null; radius_m: number; gi_z: number; is_significant: boolean;
```

Add a `ClusterMeta` interface (near `Meta`):

```ts
export interface ClusterMeta {
  n_clusters: number; n_significant: number; n_noise_violations: number; noise_share: number;
  min_cluster_size: number; min_samples: number; total_clustered_violations: number;
}
```

Add `clusterMeta` to `AppData`:

```ts
export interface AppData { hotspots: Hotspot[]; meta: Meta; validation: Validation; coverage: Coverage; kpis: CityKpis; timeseries: TimeseriesRow[]; offenders: Offender[]; stations: Station[]; stationForecast: StationForecast[]; stationWeekly: StationWeekly[]; clusterMeta: ClusterMeta; }
```

Add to `CityKpis` (the two new fields):

```ts
  noise_share?: number; n_significant_hotspots?: number;
```

- [ ] **Step 3b: Extend `web/lib/data.ts`**

Import `ClusterMeta` in the type import. Append `"cluster_meta"` to `ARTIFACT_NAMES`. Add `cluster_meta: unknown;` to `RawParts`. Add to the `assembleAppData` return: `clusterMeta: parts.cluster_meta as ClusterMeta,`. Extend the `loadAll` destructure + the `assembleAppData` call with `cluster_meta` (same pattern as the forecast artifacts already there). Update the doc comment "10 precomputed artifacts" → "11".

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/data-cluster.test.ts && npx vitest run`
Expected: the new test passes; the FULL suite passes (an existing fixture-injected test may need `cluster_meta: {...}` added to its map — give it the object, value as in the test).

- [ ] **Step 5: Commit**

```bash
git add web/lib/types.ts web/lib/data.ts web/__tests__/data-cluster.test.ts
git commit -m "feat(web): load cluster_meta + cluster hotspot fields into AppData"
```

---

### Task 10: Real-data run + validation gate + regression

Regenerate artifacts from the real CSV, validate face-validity, and confirm the whole stack stays green. This is the gate that proves the upgrade is real, not just unit-green.

**Files:**
- Possibly modify: `pipeline/config.py` (`CLUSTER_MIN_SIZE`) if the face-validity gate calls for it.

- [ ] **Step 1: Regenerate artifacts**

Run: `cd /home/ask/strait-ai && python -m pipeline.run`
Expected: completes; prints rows/hotspots/critical; writes artifacts including `cluster_meta.json`. Capture the printed hotspot count.

- [ ] **Step 2: Validate count + noise + significance**

Run:
```bash
cd /home/ask/strait-ai && python3 -c "
import json
m=json.load(open('artifacts/cluster_meta.json'))
print('clusters:',m['n_clusters'],'significant:',m['n_significant'],'noise_share:',round(m['noise_share'],3))
assert 80 <= m['n_clusters'] <= 700, 'cluster count out of sane band — tune CLUSTER_MIN_SIZE'
assert m['noise_share'] < 0.5, 'noise too high'
assert 0 < m['n_significant'] <= m['n_clusters'], 'significance implausible'
print('OK')
"
```
Expected: prints `OK`. If the count is far outside ~150–400 or noise is implausible, adjust `CLUSTER_MIN_SIZE` in `config.py` (one line) and re-run Steps 1–2.

- [ ] **Step 3: Face-validity check (the real gate)**

Run:
```bash
cd /home/ask/strait-ai && python3 -c "
import json
h=json.load(open('artifacts/hotspots.json'))
top=sorted(h,key=lambda d:d.get('cis_raw',0),reverse=True)[:10]
for d in top:
    place=d.get('area') or d.get('address') or d.get('nearest_junction') or d.get('police_station') or d['cell_id']
    print(f\"{place:40s} cis_raw={d.get('cis_raw',0):8.1f} sig={d.get('is_significant')} radius_m={round(d.get('radius_m',0))}\")
"
```
Expected: the top clusters read as recognizable Bengaluru localities (real `area`/`junction` names), each with a sensible radius and an `is_significant` flag — proving clusters are places, not artifacts. If the top entries are bare `cNNNN` ids with no place name, that's a `locate.py` face-validity problem to investigate before proceeding.

- [ ] **Step 4: Full pipeline + web regression**

Run:
```bash
cd /home/ask/strait-ai && python -m pytest -q
cd /home/ask/strait-ai/web && npx vitest run && npm run build
```
Expected: pipeline suite green; web suite green; `npm run build` static export succeeds (`output: 'export'` intact). Fix any regression before committing.

- [ ] **Step 5: Commit the regenerated artifacts + any config tune**

```bash
cd /home/ask/strait-ai && git add artifacts/ web/public/data/ pipeline/config.py
git commit -m "feat: regenerate artifacts on clustered hotspots (HDBSCAN + Gi* + hulls)"
```

(`web/public/data/` updates because the prebuild copy script mirrors `artifacts/`; include it so the static app ships the clustered data.)

---

## Self-Review

**1. Spec coverage:**
- §6 algorithm (project/snap/HDBSCAN/Gi*/centroid/hull/propagate) → Tasks 1–6. ✓
- §6 config keys → Task 1. ✓
- §6 interfaces (`assign_clusters`/`cluster_geometry`/`cluster_meta`) → Task 6. ✓
- §7 artifact changes (hull/radius_m/gi_z/is_significant on hotspots; `cluster_meta.json`; kpis noise_share/n_significant) → Tasks 7, 8. ✓
- §8 pipeline change-points (run.py:26 swap; aggregate noise-filter + geometry merge; cluster_meta wiring) → Tasks 7, 8. ✓
- §8 web keep-it-working (types/loader, no component rewrites) → Task 9. ✓
- §9 unit tests (projection, snap, blobs+noise, Gi*, alpha-shape tighter-than-convex + degenerate + fallback) → Tasks 1–6 tests. ✓
- §9 real-data gate (count band, noise bound, face validity, end-to-end green) → Task 10. ✓
- §10 success criteria (data-driven count, every cluster has centroid/radius/gi/hull, honest noise, app unchanged, no new dep, green, one-line revert) → Tasks 1–10. ✓
- §11 out-of-scope (no hull rendering, no UI redesign, one hull field) → respected; no task renders hulls.

**2. Placeholder scan:** No TBD/"handle edge cases"/"similar to Task N". Every code step carries full code. The face-validity gate (Task 10 Step 3) is a concrete script with a concrete pass condition, not a vague "check it looks right."

**3. Type consistency:** `cell_id`/`cell_lat`/`cell_lng` names match `assign_cells`' contract and `aggregate_hotspots`' reads. `cluster_geometry` columns (`cell_id,lat,lng,hull,radius_m,n_points,gi_z,is_significant`) match the merge in Task 7 and the web fields in Task 9. `cluster_meta` keys match `cluster_meta.json` + the `data-cluster.test.ts` fixture + the `ClusterMeta` TS interface. `city_kpis(df, hotspots, noise_share=...)` signature matches the Task 8 run.py call. `NOISE_LABEL`/`CLUSTER_MIN_SIZE`/`HULL_ALPHA_M`/`GI_SIGNIFICANCE` consistent across all tasks.
