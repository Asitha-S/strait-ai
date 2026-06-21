# HDBSCAN Spatial Clustering Refactor — Implementation Plan (Phase 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 110m grid (`round(lat,3)+round(lng,3)` → `cell_id`) with HDBSCAN density clustering on the violation coordinates, so hotspots become real place-shaped clusters with accurate counts, honest noise reporting, and per-cluster centroid + hull + radius — while the whole downstream pipeline and the existing web app keep working unchanged.

**Architecture:** A new `pipeline/cluster.py` projects lat/lng to local meters, aggregates near-coincident points with weights, runs `sklearn.cluster.HDBSCAN`, and assigns every violation an opaque cluster-label `cell_id` (noise → sentinel). It is a drop-in replacement for `hotspots.assign_cells` at `run.py`. Downstream modules are key-agnostic and unchanged. A new `cluster_meta.json` artifact reports the noise share; `hotspots.json` gains additive `hull` + `radius_m` fields. The web app gets minimal type/loader updates only (no redesign — that is Phase 2).

**Tech Stack:** Python (pandas, numpy, scipy, scikit-learn ≥1.4 with native `cluster.HDBSCAN`) · Next.js TS (types + loader only).

## Global Constraints

- **Permitted dataset only.** Clustering uses only `latitude`/`longitude` already in the CSV. No external data.
- **No new heavy dependencies.** Use `sklearn.cluster.HDBSCAN` (installed). Do NOT add `pyproj` or `shapely`. Projection = local equirectangular (numpy). Hull = `scipy.spatial.ConvexHull` (scipy already a dep).
- **`cell_id` stays the join key, by name.** Its value becomes an opaque cluster-label string (e.g. `"c0042"`); noise rows get sentinel `config.NOISE_LABEL`. Downstream code must remain unchanged.
- **`assign_clusters` must add the same columns `assign_cells` added:** `cell_id`, `cell_lat`, `cell_lng` (now the assigned cluster's centroid). This is what keeps downstream working.
- **Cluster params live in `pipeline/config.py`:** `CLUSTER_MIN_SIZE`, `CLUSTER_MIN_SAMPLES`, `CLUSTER_SNAP_M`, `NOISE_LABEL`, `HULL_MAX_VERTICES`, `UTM`/projection constants.
- **Noise is excluded from hotspots and reported** ("M% of violations fall outside any hotspot"). Never hidden, never called a "blind spot".
- **Artifacts aggregated & small.** Hull simplified to ≤ `HULL_MAX_VERTICES` (40) vertices/cluster.
- **Static, no backend.** Clustering runs offline in the pipeline; the browser does no clustering.
- **Phase-1 web scope is keep-it-working only:** types + loader + breakage audit. No new components, IA, charts, or hull rendering (all Phase 2).
- **Real-data validation is required** before the refactor is considered done: hotspot count ~100–300, noise share believable, top clusters map to recognizable places, `python -m pipeline.run` green.

---

## File Structure

- `pipeline/cluster.py` — **new.** Projection, weighted aggregation, HDBSCAN, cluster assignment, per-cluster geometry (centroid/hull/radius), cluster meta. Replaces `assign_cells`.
- `pipeline/config.py` — **modify.** Add cluster params.
- `pipeline/hotspots.py` — **modify.** Drop/retire `assign_cells`; `aggregate_hotspots` filters noise + merges cluster geometry instead of grid-corner first-values.
- `pipeline/export.py` — **modify.** Write `cluster_meta.json` (new `cluster_meta=` kwarg).
- `pipeline/run.py` — **modify.** Swap `assign_cells` → `assign_clusters`; build + pass `cluster_meta`; add `n_hotspots`/`noise_share` to city_kpis.
- `pipeline/timeseries.py` — **modify (city_kpis only).** `city_kpis(df, hot)` adds `n_hotspots` + `noise_share` (or run.py injects them — see Task 5).
- `tests/test_cluster.py` — **new.**
- `web/lib/types.ts` — **modify.** `Hotspot` += `hull`, `radius_m`; new `ClusterMeta`; `AppData` += `clusterMeta`; `CityKpis` += `n_hotspots`, `noise_share`.
- `web/lib/data.ts` — **modify.** Load `cluster_meta.json`.
- `web/__tests__/` — **modify** any test that hand-builds a grid `cell_id` and breaks.

---

## TASK GRAPH

1. Config + projection + weighted aggregation (`cluster.py` part 1)
2. HDBSCAN clustering + `assign_clusters` + noise sentinel (`cluster.py` part 2)
3. Cluster geometry: centroid + convex hull + radius + `cluster_meta` (`cluster.py` part 3)
4. Wire into `hotspots.aggregate_hotspots` (filter noise, merge geometry)
5. Wire into `run.py` + `export.py` (cluster_meta.json, city_kpis fields) + run pipeline + real-data validation
6. Web keep-it-working (types + loader + breakage audit)

---

### Task 1: Projection + weighted aggregation (`cluster.py` part 1)

**Files:**
- Create: `pipeline/cluster.py`
- Modify: `pipeline/config.py` (add cluster params)
- Test: `tests/test_cluster.py`

**Interfaces:**
- Produces: `cluster.project_meters(lat: pd.Series, lng: pd.Series) -> tuple[np.ndarray, np.ndarray]` (x,y in meters, local equirectangular around the data's mean lat/lng) and its inverse `cluster.unproject(x, y) -> tuple[lat, lng]`; `cluster.aggregate_points(df) -> pd.DataFrame` with one row per snapped point: columns `snap_key` (str), `x`, `y` (meters), `lat`, `lng` (representative), `weight` (int count).

**Config to add** (`pipeline/config.py`, after the `CELL_PRECISION` block):

```python
# --- Spatial clustering (HDBSCAN) — replaces the grid ---
CLUSTER_MIN_SIZE = 30          # smallest violation grouping that is a hotspot
CLUSTER_MIN_SAMPLES = 10       # HDBSCAN conservativeness / noise sensitivity
CLUSTER_SNAP_M = 10.0          # aggregate near-coincident points within this (m)
NOISE_LABEL = "noise"          # sentinel cell_id for noise (non-hotspot) rows
HULL_MAX_VERTICES = 40         # convex-hull simplification cap per cluster
# local equirectangular projection scale (meters per degree)
M_PER_DEG_LAT = 110540.0
M_PER_DEG_LNG = 111320.0       # scaled by cos(mean_lat) at projection time
```

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_cluster.py
import numpy as np
import pandas as pd
from pipeline import cluster


def test_projection_round_trips():
    lat = pd.Series([12.97, 13.01, 12.90])
    lng = pd.Series([77.59, 77.64, 77.55])
    x, y = cluster.project_meters(lat, lng)
    rlat, rlng = cluster.unproject(x, y)
    assert np.allclose(rlat, lat.to_numpy(), atol=1e-6)
    assert np.allclose(rlng, lng.to_numpy(), atol=1e-6)


def test_projection_distances_are_meters():
    # ~0.001 deg lat ≈ 110.54 m
    lat = pd.Series([12.970, 12.971])
    lng = pd.Series([77.590, 77.590])
    x, y = cluster.project_meters(lat, lng)
    dist = float(np.hypot(x[1] - x[0], y[1] - y[0]))
    assert 100.0 < dist < 120.0


def test_aggregate_points_collapses_and_weights():
    # 5 rows at one coord, 2 at another within snap, 1 far away -> 2 or 3 points,
    # weights sum to row count
    df = pd.DataFrame({
        "latitude":  [12.9710, 12.9710, 12.9710, 12.97101, 12.97101, 13.0500, 13.0500],
        "longitude": [77.5900, 77.5900, 77.5900, 77.59001, 77.59001, 77.6000, 77.6000],
    })
    pts = cluster.aggregate_points(df)
    assert pts["weight"].sum() == len(df)
    # the 5 + 2 near-coincident rows collapse (within 10 m) into one snapped point
    assert len(pts) == 2
    assert set(pts.columns) >= {"snap_key", "x", "y", "lat", "lng", "weight"}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: FAIL — `No module named 'pipeline.cluster'`.

- [ ] **Step 3: Implement projection + aggregation**

```python
# pipeline/cluster.py
import numpy as np
import pandas as pd

from pipeline import config

# Projection origin is set per-call from the data's mean lat/lng. We store it on
# the returned arrays' closure via module-level helpers that take explicit origin
# where round-tripping is needed.
_ORIGIN = {"lat0": None, "lng0": None, "coslat": None}


def _set_origin(lat: pd.Series, lng: pd.Series) -> None:
    lat0 = float(np.mean(lat))
    lng0 = float(np.mean(lng))
    _ORIGIN.update(lat0=lat0, lng0=lng0, coslat=float(np.cos(np.radians(lat0))))


def project_meters(lat: pd.Series, lng: pd.Series) -> tuple[np.ndarray, np.ndarray]:
    """Local equirectangular projection to meters around the data's mean point."""
    if _ORIGIN["lat0"] is None:
        _set_origin(lat, lng)
    lat0, lng0, coslat = _ORIGIN["lat0"], _ORIGIN["lng0"], _ORIGIN["coslat"]
    x = (np.asarray(lng, dtype=float) - lng0) * config.M_PER_DEG_LNG * coslat
    y = (np.asarray(lat, dtype=float) - lat0) * config.M_PER_DEG_LAT
    return x, y


def unproject(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    lat0, lng0, coslat = _ORIGIN["lat0"], _ORIGIN["lng0"], _ORIGIN["coslat"]
    lat = np.asarray(y, dtype=float) / config.M_PER_DEG_LAT + lat0
    lng = np.asarray(x, dtype=float) / (config.M_PER_DEG_LNG * coslat) + lng0
    return lat, lng


def aggregate_points(df: pd.DataFrame) -> pd.DataFrame:
    """Collapse near-coincident violations (within CLUSTER_SNAP_M) to weighted
    unique points in projected meters. weight = number of violations there."""
    _set_origin(df["latitude"], df["longitude"])
    x, y = project_meters(df["latitude"], df["longitude"])
    snap = config.CLUSTER_SNAP_M
    sx = np.round(x / snap).astype(np.int64)
    sy = np.round(y / snap).astype(np.int64)
    key = pd.Series(sx.astype(str) + "_" + sy.astype(str), index=df.index)
    g = pd.DataFrame({"snap_key": key, "x": x, "y": y,
                      "lat": df["latitude"].to_numpy(), "lng": df["longitude"].to_numpy()})
    agg = g.groupby("snap_key").agg(
        x=("x", "mean"), y=("y", "mean"),
        lat=("lat", "mean"), lng=("lng", "mean"),
        weight=("x", "size"),
    ).reset_index()
    return agg
```

> NOTE: module-level `_ORIGIN` is reset at the start of each `aggregate_points` call (the real entry point), so per-run state is deterministic. `project_meters` sets origin lazily only when called standalone in tests.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py pipeline/config.py tests/test_cluster.py
git commit -m "feat(pipeline): cluster.py projection + weighted point aggregation"
```

---

### Task 2: HDBSCAN clustering + `assign_clusters` + noise sentinel

**Files:**
- Modify: `pipeline/cluster.py`
- Test: `tests/test_cluster.py` (add)

**Interfaces:**
- Consumes: `aggregate_points`, `project_meters` from Task 1.
- Produces: `cluster.assign_clusters(df: pd.DataFrame) -> pd.DataFrame` — returns `df` with added columns `cell_id` (opaque label `"cNNNN"` or `config.NOISE_LABEL`), `cell_lat`, `cell_lng` (the assigned cluster's weighted centroid; for noise rows, the row's own lat/lng so the columns are always populated). Stores a module-level cache of per-cluster centroids for Task 3.

- [ ] **Step 1: Write the failing tests**

```python
# add to tests/test_cluster.py
def _two_blobs_plus_noise():
    rng = np.random.default_rng(0)
    blob_a = rng.normal([12.971, 77.590], 0.0003, size=(60, 2))
    blob_b = rng.normal([13.020, 77.640], 0.0003, size=(60, 2))
    noise = np.column_stack([rng.uniform(12.7, 13.3, 8), rng.uniform(77.4, 77.8, 8)])
    pts = np.vstack([blob_a, blob_b, noise])
    return pd.DataFrame({"latitude": pts[:, 0], "longitude": pts[:, 1]})


def test_assign_clusters_finds_two_clusters_and_noise():
    df = cluster.assign_clusters(_two_blobs_plus_noise())
    labels = set(df["cell_id"])
    non_noise = {l for l in labels if l != cluster.config.NOISE_LABEL}
    assert len(non_noise) == 2
    assert cluster.config.NOISE_LABEL in labels  # scattered points are noise


def test_assign_clusters_adds_centroid_columns():
    df = cluster.assign_clusters(_two_blobs_plus_noise())
    assert {"cell_id", "cell_lat", "cell_lng"} <= set(df.columns)
    # every row has a populated centroid (noise rows fall back to own coords)
    assert df["cell_lat"].notna().all()
    assert df["cell_lng"].notna().all()
    # a clustered row's centroid sits near its blob
    a = df[df["cell_id"] != cluster.config.NOISE_LABEL].iloc[0]
    assert abs(a["cell_lat"] - a["latitude"]) < 0.01
```

> The fixture uses `min_cluster_size` small enough that 60-point blobs cluster; tests may temporarily set `cluster.config.CLUSTER_MIN_SIZE` lower. If the default 30 already clusters 60-point blobs (it does), no override is needed.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: FAIL — `assign_clusters` not defined.

- [ ] **Step 3: Implement HDBSCAN + assignment**

```python
# add to pipeline/cluster.py
from sklearn.cluster import HDBSCAN

# Per-run cache of cluster geometry inputs, populated by assign_clusters and
# consumed by cluster_geometry / cluster_meta in the same run.
_LAST = {"members": None}  # DataFrame: cell_id, lat, lng, x, y (non-noise rows only)


def _label_to_id(label: int) -> str:
    return config.NOISE_LABEL if label == -1 else f"c{label:04d}"


def assign_clusters(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    pts = aggregate_points(out)  # sets projection origin
    model = HDBSCAN(min_cluster_size=config.CLUSTER_MIN_SIZE,
                    min_samples=config.CLUSTER_MIN_SAMPLES)
    labels = model.fit_predict(pts[["x", "y"]].to_numpy(),
                               sample_weight=pts["weight"].to_numpy())
    pts = pts.assign(label=labels, cell_id=[_label_to_id(l) for l in labels])

    # weighted centroid per non-noise cluster (in lat/lng)
    clustered = pts[pts["label"] != -1]
    cent = (clustered.assign(wlat=clustered["lat"] * clustered["weight"],
                             wlng=clustered["lng"] * clustered["weight"])
            .groupby("cell_id").agg(wlat=("wlat", "sum"), wlng=("wlng", "sum"),
                                    w=("weight", "sum")))
    cent["lat"] = cent["wlat"] / cent["w"]
    cent["lng"] = cent["wlng"] / cent["w"]

    # map every raw row to its snapped point's cell_id via snap_key
    snap = config.CLUSTER_SNAP_M
    x, y = project_meters(out["latitude"], out["longitude"])
    row_key = (np.round(x / snap).astype(np.int64).astype(str) + "_" +
               np.round(y / snap).astype(np.int64).astype(str))
    key_to_cell = dict(zip(pts["snap_key"], pts["cell_id"], strict=False))
    out["cell_id"] = pd.Series(row_key, index=out.index).map(key_to_cell).fillna(config.NOISE_LABEL)

    # centroid columns: cluster centroid for clustered rows, own coords for noise
    out["cell_lat"] = out["cell_id"].map(cent["lat"])
    out["cell_lng"] = out["cell_id"].map(cent["lng"])
    noise_mask = out["cell_id"] == config.NOISE_LABEL
    out.loc[noise_mask, "cell_lat"] = out.loc[noise_mask, "latitude"]
    out.loc[noise_mask, "cell_lng"] = out.loc[noise_mask, "longitude"]

    # cache members (non-noise) for geometry/meta in this run
    members = out.loc[~noise_mask, ["cell_id", "latitude", "longitude"]].copy()
    mx, my = project_meters(members["latitude"], members["longitude"])
    members["x"], members["y"] = mx, my
    members = members.rename(columns={"latitude": "lat", "longitude": "lng"})
    _LAST["members"] = members
    return out
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (5 passed).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): HDBSCAN cluster assignment with noise sentinel + centroids"
```

---

### Task 3: Cluster geometry (centroid/hull/radius) + `cluster_meta`

**Files:**
- Modify: `pipeline/cluster.py`
- Test: `tests/test_cluster.py` (add)

**Interfaces:**
- Consumes: `_LAST["members"]` populated by `assign_clusters`; `project_meters`/`unproject`.
- Produces:
  - `cluster.cluster_geometry(df: pd.DataFrame) -> pd.DataFrame` — one row per non-noise `cell_id`: `cell_id`, `lat`, `lng` (centroid), `hull` (`list[[lng,lat]]` or `None`), `radius_m` (float), `n_points` (int).
  - `cluster.cluster_meta(df: pd.DataFrame) -> dict` — `n_clusters`, `n_noise_violations`, `noise_share`, `min_cluster_size`, `min_samples`, `total_clustered_violations`.

- [ ] **Step 1: Write the failing tests**

```python
# add to tests/test_cluster.py
def test_cluster_geometry_centroid_hull_radius():
    df = cluster.assign_clusters(_two_blobs_plus_noise())
    geo = cluster.cluster_geometry(df).set_index("cell_id")
    assert len(geo) == 2
    row = geo.iloc[0]
    assert isinstance(row["hull"], list) and len(row["hull"]) >= 3  # polygon
    assert all(len(pt) == 2 for pt in row["hull"])                  # [lng,lat]
    assert row["radius_m"] > 0
    assert row["n_points"] >= cluster.config.CLUSTER_MIN_SIZE


def test_degenerate_cluster_hull_is_none():
    # two-point "cluster" can't form a polygon -> hull None
    members = pd.DataFrame({"cell_id": ["c0000", "c0000"],
                            "lat": [12.97, 12.97001], "lng": [77.59, 77.59]})
    cluster._set_origin(members["lat"], members["lng"])
    mx, my = cluster.project_meters(members["lat"], members["lng"])
    members["x"], members["y"] = mx, my
    cluster._LAST["members"] = members
    geo = cluster.cluster_geometry(pd.DataFrame()).set_index("cell_id")
    assert geo.loc["c0000", "hull"] is None


def test_cluster_meta_reports_noise():
    df = cluster.assign_clusters(_two_blobs_plus_noise())
    meta = cluster.cluster_meta(df)
    assert meta["n_clusters"] == 2
    assert meta["n_noise_violations"] >= 1
    assert 0.0 <= meta["noise_share"] <= 1.0
    assert meta["min_cluster_size"] == cluster.config.CLUSTER_MIN_SIZE
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: FAIL — `cluster_geometry` not defined.

- [ ] **Step 3: Implement geometry + meta**

```python
# add to pipeline/cluster.py
from scipy.spatial import ConvexHull, QhullError


def _hull_lnglat(members: pd.DataFrame) -> list | None:
    """Convex hull of a cluster's member points, as [[lng,lat],...] (<= cap),
    or None for degenerate (<3 distinct / collinear) clusters."""
    xy = members[["x", "y"]].drop_duplicates().to_numpy()
    if len(xy) < 3:
        return None
    try:
        hull = ConvexHull(xy)
    except QhullError:
        return None
    verts = xy[hull.vertices]
    if len(verts) > config.HULL_MAX_VERTICES:
        idx = np.linspace(0, len(verts) - 1, config.HULL_MAX_VERTICES).astype(int)
        verts = verts[idx]
    lat, lng = unproject(verts[:, 0], verts[:, 1])
    return [[float(lo), float(la)] for la, lo in zip(lat, lng, strict=False)]


def cluster_geometry(df: pd.DataFrame) -> pd.DataFrame:
    members = _LAST["members"]
    if members is None or members.empty:
        return pd.DataFrame(columns=["cell_id", "lat", "lng", "hull", "radius_m", "n_points"])
    rows = []
    for cell_id, g in members.groupby("cell_id"):
        w = len(g)
        clat, clng = float(g["lat"].mean()), float(g["lng"].mean())
        cx, cy = float(g["x"].mean()), float(g["y"].mean())
        d = np.hypot(g["x"].to_numpy() - cx, g["y"].to_numpy() - cy)
        radius_m = float(np.percentile(d, 95)) if len(d) else 0.0
        rows.append({"cell_id": cell_id, "lat": clat, "lng": clng,
                     "hull": _hull_lnglat(g), "radius_m": radius_m, "n_points": int(w)})
    return pd.DataFrame(rows)


def cluster_meta(df: pd.DataFrame) -> dict:
    total = int(len(df))
    n_noise = int((df["cell_id"] == config.NOISE_LABEL).sum())
    n_clusters = int(df.loc[df["cell_id"] != config.NOISE_LABEL, "cell_id"].nunique())
    return {
        "n_clusters": n_clusters,
        "n_noise_violations": n_noise,
        "noise_share": round(n_noise / total, 4) if total else 0.0,
        "min_cluster_size": config.CLUSTER_MIN_SIZE,
        "min_samples": config.CLUSTER_MIN_SAMPLES,
        "total_clustered_violations": total - n_noise,
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_cluster.py -v`
Expected: PASS (8 passed).

- [ ] **Step 5: Commit**

```bash
git add pipeline/cluster.py tests/test_cluster.py
git commit -m "feat(pipeline): cluster geometry (centroid/hull/radius) + cluster_meta"
```

---

### Task 4: Wire clustering into `hotspots.aggregate_hotspots`

**Files:**
- Modify: `pipeline/hotspots.py`
- Test: `tests/test_hotspots.py` (update + add)

**Interfaces:**
- Consumes: `cluster.assign_clusters`, `cluster.cluster_geometry` from Tasks 2–3.
- Produces: `hotspots.aggregate_hotspots(df)` now (a) excludes `cell_id == config.NOISE_LABEL` rows, (b) merges `cluster.cluster_geometry` for `lat`/`lng`/`hull`/`radius_m` instead of grid-corner first-values.

**Current `aggregate_hotspots`** keys off `df["cell_id"]`, aggregates `lat=("cell_lat","first")`, `lng=("cell_lng","first")`, and merges `locate`/`profile`. The change: filter noise first, and replace the `lat/lng` first-value with a merge from `cluster_geometry` (which also brings `hull`, `radius_m`).

- [ ] **Step 1: Write the failing test**

```python
# add to tests/test_hotspots.py
from pipeline import cluster as _cluster


def test_aggregate_excludes_noise_and_has_hull_radius(sample_clustered_df):
    out = hotspots.aggregate_hotspots(sample_clustered_df)
    assert _cluster.config.NOISE_LABEL not in set(out["cell_id"])
    assert "hull" in out.columns and "radius_m" in out.columns
```

> `sample_clustered_df`: build it by running a tiny enriched DataFrame through `cluster.assign_clusters` (so it has `cell_id` incl. at least one noise row, `cell_lat`, `cell_lng`). Check the top of `tests/test_hotspots.py` for the existing enriched fixture and route it through `assign_clusters`; if needed, construct ~70 points (one dense blob + a few scattered) so there is exactly one cluster plus noise. Reuse the `_two_blobs_plus_noise`-style helper but enrich it (run through `load`-equivalent columns the aggregate needs: `incident_impact`, `sev_vehicle`, `subtypes`, etc.) — match whatever the file's existing `aggregate_hotspots` fixture provides, just add the clustering step.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_hotspots.py::test_aggregate_excludes_noise_and_has_hull_radius -v`
Expected: FAIL — noise present and/or no `hull`/`radius_m` columns.

- [ ] **Step 3: Modify `aggregate_hotspots`**

In `pipeline/hotspots.py`:
1. Extend the import: `from pipeline import config, locate, profile, cluster`.
2. At the START of `aggregate_hotspots`, filter noise:

```python
def aggregate_hotspots(df: pd.DataFrame) -> pd.DataFrame:
    df = df[df["cell_id"] != config.NOISE_LABEL].copy()
    ...
```

3. Replace the `lat=("cell_lat", "first"), lng=("cell_lng", "first")` aggregation: keep the groupby for the impact/share columns, but DROP the `lat`/`lng` first-values from `g.agg(...)` and instead merge geometry at the end:

```python
    # (after computing shares/cis/top_subtypes, before the locate/profile merges)
    geo = cluster.cluster_geometry(df)[["cell_id", "lat", "lng", "hull", "radius_m"]]
    out = out.merge(geo, on="cell_id", how="left")
    out = out.merge(locate.cell_locations(df), on="cell_id", how="left")
    out = out.merge(profile.cell_profiles(df), on="cell_id", how="left")
    return out
```

> Remove `lat=("cell_lat","first"), lng=("cell_lng","first")` from the `g.agg(...)` call so they don't collide with the merged geometry `lat`/`lng`. (If any later code reads `out["lat"]`/`out["lng"]`, it now comes from the centroid merge — same column names.)

- [ ] **Step 4: Run the test + full hotspots suite**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_hotspots.py -v`
Expected: PASS (existing tests still pass; new noise/hull test passes). If an existing test hand-built grid `cell_id`s and asserted grid `lat`/`lng`, update it to route through `assign_clusters` and assert centroid-based values (do NOT weaken assertions — assert the centroid is within the cluster).

- [ ] **Step 5: Commit**

```bash
git add pipeline/hotspots.py tests/test_hotspots.py
git commit -m "feat(pipeline): aggregate_hotspots excludes noise, merges cluster geometry"
```

---

### Task 5: Wire `run.py` + `export.py`; run pipeline + real-data validation

**Files:**
- Modify: `pipeline/run.py`, `pipeline/export.py`, `pipeline/timeseries.py` (city_kpis)
- Test: `tests/test_run.py`, `tests/test_export.py` (update)

**Interfaces:**
- Consumes: `cluster.assign_clusters`, `cluster.cluster_meta`.
- Produces: `export.write_artifacts(..., cluster_meta=None)` writes `cluster_meta.json`; `city_kpis` gains `n_hotspots` + `noise_share`.

- [ ] **Step 1: Write the failing tests**

```python
# add to tests/test_export.py
def test_write_artifacts_writes_cluster_meta(tmp_path):
    from pipeline import export
    paths = export.write_artifacts(str(tmp_path), _hot(), _ts(), _kpis(), _off(), _meta(),
                                   cluster_meta={"n_clusters": 3, "noise_share": 0.1})
    assert any(p.endswith("cluster_meta.json") for p in paths)
```

> Reuse the existing `_hot()/_ts()/_kpis()/_off()/_meta()` helpers/fixtures in `tests/test_export.py`; if they don't exist by those names, match the file's existing `write_artifacts` test setup and add `cluster_meta=`.

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_export.py -v`
Expected: FAIL — `cluster_meta` not accepted / file not written.

- [ ] **Step 3: Implement the wiring**

`pipeline/export.py` — add the kwarg + file (mirror the existing `stations=` pattern):

```python
def write_artifacts(out_dir, hotspots, timeseries, kpis, offenders, meta,
                    validation=None, coverage=None, stations=None, cluster_meta=None) -> list:
```
and inside, after the `if stations is not None:` block:
```python
    if cluster_meta is not None:
        files["cluster_meta.json"] = cluster_meta
```

`pipeline/run.py`:
1. Import `cluster` (alphabetical, after `coverage`): `from pipeline import (..., cluster, ...)`.
2. Swap the spatial step at the `assign_cells` line:
```python
    df = cluster.assign_clusters(df)
```
3. After `hot = ...`/`off = ...`, build meta and inject city_kpis fields. After the existing `kpis = timeseries.city_kpis(df, hot)` line:
```python
    cmeta = cluster.cluster_meta(df)
    kpis["n_hotspots"] = cmeta["n_clusters"]
    kpis["noise_share"] = cmeta["noise_share"]
```
4. Pass `cluster_meta=cmeta` to `export.write_artifacts(...)`.

> `timeseries.city_kpis` itself need not change if run.py injects the two fields as above. If you prefer it inside `city_kpis`, pass `cmeta` in — but the run.py injection is the smaller change. Pick the run.py injection.

- [ ] **Step 4: Run the export/run tests**

Run: `cd /home/ask/strait-ai && python -m pytest tests/test_export.py tests/test_run.py -v`
Expected: PASS.

- [ ] **Step 5: Run the FULL pipeline + REAL-DATA VALIDATION**

Run: `cd /home/ask/strait-ai && python -m pipeline.run`
Expected: completes; prints the summary; writes `artifacts/cluster_meta.json` + all others.

Then validate against the real data (this is a required gate, not optional):

```bash
cd /home/ask/strait-ai && python -c "
import json
hs = json.load(open('artifacts/hotspots.json'))
cm = json.load(open('artifacts/cluster_meta.json'))
print('n_hotspots:', len(hs), '| meta n_clusters:', cm['n_clusters'])
print('noise_share:', cm['noise_share'])
top = sorted(hs, key=lambda h: h.get('cis_100',0), reverse=True)[:8]
for h in top:
    print(round(h['cis_100'],1), '|', h.get('area') or h.get('address'), '|',
          h.get('police_station'), '| vol', h['volume'],
          '| hull?', bool(h.get('hull')), '| r', round(h.get('radius_m',0)))
"
```

**Validation gate (record results in the report):**
- `n_hotspots` in ~100–300. **If outside this band, tune `CLUSTER_MIN_SIZE` in config.py and re-run** (e.g. raise it to shrink count, lower to grow). Re-validate.
- `noise_share` is believable (sanity bound: < 0.5). If implausibly high, note it and adjust `CLUSTER_MIN_SAMPLES`/`MIN_SIZE`.
- Top clusters' `area`/`police_station` read as **recognizable Bengaluru places** (face validity), and most have a non-null `hull`.

- [ ] **Step 6: Commit**

```bash
git add pipeline/run.py pipeline/export.py tests/test_run.py tests/test_export.py
git commit -m "feat(pipeline): wire clustering into run + export (cluster_meta.json, kpis)"
```

> If tuning changed config.py, include it in this commit and note the final params + validation numbers in the report.

---

### Task 6: Web keep-it-working (types + loader + breakage audit)

**Files:**
- Modify: `web/lib/types.ts`, `web/lib/data.ts`
- Test: `web/__tests__/` (fix any breakage; the existing data/loader tests)

**Interfaces:**
- Produces: `Hotspot` gains `hull: [number, number][] | null` and `radius_m: number`; new `ClusterMeta`; `AppData.clusterMeta`; `CityKpis` gains `n_hotspots`, `noise_share`.

- [ ] **Step 1: Audit for breakage**

Run: `cd /home/ask/strait-ai/web && grep -rn "cell_id" --include="*.ts" --include="*.tsx" components app lib | grep -v "__tests__"`
Confirm no component renders `cell_id` as visible text or does `.split("_")` on it. (Prior review found the worklist/dossier use `area`/`address`; `placeLine` has a no-coordinate fallback.) If any render/`split` is found, note it — Step 4 fixes it. Most likely there is nothing to fix.

- [ ] **Step 2: Write/adjust the failing test**

```typescript
// add to web/__tests__/data.test.ts (or the existing loader test)
it("loads cluster_meta into AppData", async () => {
  // extend the fixture map used by the injected fetchJson with a cluster_meta blob
  // { n_clusters: 3, n_noise_violations: 10, noise_share: 0.1, min_cluster_size: 30,
  //   min_samples: 10, total_clustered_violations: 90 }
  const data = await loadAll({ fetchJson: fixtureFetch });
  expect(data.clusterMeta.n_clusters).toBe(3);
});
```

> Match the existing `data.test.ts` fixture-injection pattern (it already injects a `fetchJson` returning per-name fixtures). Add a `cluster_meta` entry to that fixture map and a `__tests__/fixtures/cluster_meta.json` if the test reads from files.

- [ ] **Step 3: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/data.test.ts`
Expected: FAIL — `clusterMeta`/`cluster_meta` unknown.

- [ ] **Step 4: Implement types + loader**

`web/lib/types.ts`:
```typescript
export interface ClusterMeta {
  n_clusters: number; n_noise_violations: number; noise_share: number;
  min_cluster_size: number; min_samples: number; total_clustered_violations: number;
}
```
Add to `Hotspot`: `hull: [number, number][] | null; radius_m: number;`
Add to `CityKpis`: `n_hotspots: number; noise_share: number;`
Add to `AppData`: `clusterMeta: ClusterMeta;`

`web/lib/data.ts`: add `"cluster_meta"` to `ARTIFACT_NAMES`, add `cluster_meta: unknown` to `RawParts`, destructure it in `loadAll`, and set `clusterMeta: parts.cluster_meta as ClusterMeta` in `assembleAppData`. (Import `ClusterMeta` from `./types`.) Fix any breakage found in Step 1.

- [ ] **Step 5: Run the web suite**

Run: `cd /home/ask/strait-ai/web && npx vitest run`
Expected: ALL pass (the loader test + everything else). If a component test broke from the type additions, fix it without weakening assertions.

- [ ] **Step 6: Commit**

```bash
git add web/lib/types.ts web/lib/data.ts web/__tests__
git commit -m "feat(web): load cluster_meta + hull/radius types (keep-it-working on clustered data)"
```

---

## Self-Review

**1. Spec coverage:**
- §6 algorithm (projection/aggregate/HDBSCAN/assign/centroid/hull/radius/config) → Tasks 1–3 ✅
- §6 config params → Task 1 ✅ · noise sentinel → Task 2 ✅ · hull+radius+meta → Task 3 ✅
- §7 artifact shapes (hull/radius on hotspots, cluster_meta.json, city_kpis fields) → Tasks 3/4/5 ✅
- §8 downstream wiring (run.py swap, aggregate filter+merge, export kwarg) → Tasks 4/5 ✅ · unchanged modules → untouched ✅ · offenders.py cell_lat/cell_lng dependency → satisfied (assign_clusters populates those columns; noise rows get own coords) ✅
- §8 web keep-it-working (types/loader/audit) → Task 6 ✅
- §9 testing (cluster unit tests, real-data validation gate, no assertion weakening) → Tasks 1–5 + Task 5 Step 5 gate ✅

**2. Placeholder scan:** Tasks 4/5/6 reference "the existing fixture/pattern" rather than pasting fixtures that already exist in those test files — acceptable because the implementer must match the file's real setup in place; the new contract (filter noise, merge geometry, accept cluster_meta, load cluster_meta) is shown in full code. All new pipeline code is complete. No TBDs.

**3. Type consistency:** `config.NOISE_LABEL` used identically across Tasks 2–5. `assign_clusters` adds `cell_id/cell_lat/cell_lng` (Task 2) consumed by `aggregate_hotspots` (Task 4) and offenders (unchanged). `cluster_geometry` returns `cell_id/lat/lng/hull/radius_m/n_points` (Task 3), merged in Task 4. `cluster_meta` dict keys (Task 3) match `cluster_meta.json` + the web `ClusterMeta` (Task 6). `hull: [number,number][] | null` + `radius_m` consistent between pipeline output and TS types.

No gaps found.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-21-hdbscan-clustering-refactor.md`. Execution is via **subagent-driven-development** (already chosen): fresh implementer per task, per-task review (spec + quality), then a final whole-branch review. The real-data validation gate in Task 5 must pass (hotspot count, noise share, face validity) before the refactor is accepted.
