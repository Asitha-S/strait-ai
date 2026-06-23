# Strait AI — Production-Grade Hotspot Detection (HDBSCAN + Getis-Ord Gi* + alpha-shape) Design

**Date:** 2026-06-23
**Status:** Approved design, ready for implementation plan
**Supersedes:** `docs/superpowers/specs/2026-06-21-hdbscan-clustering-refactor-design.md` (approved but never
built; this design corrects two errors in it that surfaced when verified against the current code, and
adds significance testing + concave footprints per the "make it better than the spec" directive).

---

## 1. Problem

Hotspots are currently defined by a **110m grid**: `round(lat, 3) + round(lng, 3)` → `cell_id`
(`pipeline/hotspots.py::assign_cells`, called at `run.py:26`). This is the crudest spatial-aggregation
method and produces visible artifacts (confirmed in the live UI — dots sit on a regular lattice):

- A single road splits across several grid cells; two violations 20m apart but across a grid boundary
  land in different cells (the Modifiable Areal Unit Problem).
- Every "hotspot" is a 110m square regardless of the real shape of the congestion.
- A hotspot's identity is `12.971_77.612` — a coordinate, not a place.
- No notion of statistical significance: a cell with 3 violations and one with 300 are both "hotspots".
- ~7,397 cells, most tiny — a heat-map, not an actionable police worklist.

## 2. Goal

Replace the grid with **density-based clustering (HDBSCAN) + statistical significance (Getis-Ord Gi*) +
real concave footprints (alpha shapes)**, computed offline in the pipeline. A hotspot becomes a real,
place-shaped, statistically-defensible cluster discovered from the data. Granularity is **data-driven**
(falls out of `min_cluster_size` + Gi* significance + a face-validity gate), not a hardcoded count.
Scattered one-off violations are honestly labelled **noise**, never forced into a cell.

This is a **pipeline + minimal-web-wiring** change to keep the current app working on clustered data. It
**emits** hull geometry and significance for a later UI task; it does **not** render hulls or redesign UI.

### What is "better than the prior spec"
1. **Getis-Ord Gi\* significance** per cluster — the industry-standard hotspot statistic (ArcGIS "Hot
   Spot Analysis", police analytics). The prior spec had density only. Answers "is this concentration
   more than chance?", not just "is it dense?".
2. **Concave (alpha-shape) footprints** that hug the real distribution — the prior spec used convex
   hulls, which bridge gaps and look like fat blobs on road-following clusters.
3. **Data-driven count** — tuned against face-validity, not forced into "100–300".
4. **Two prior-spec errors corrected** (see §4).

## 3. Scope & Constraints (locked)

- **Permitted dataset only** (`data/jan to may police violation_anonymized791b166.csv`). Clustering uses
  only `latitude`/`longitude` already in the CSV. No external data.
- **No new heavy dependencies.** `sklearn.cluster.HDBSCAN` (sklearn 1.9, installed), `scipy.spatial`
  (`Delaunay`, `ConvexHull`; scipy 1.17 installed), numpy. `pyproj`/`shapely`/`alphashape` are NOT
  installed and will NOT be added: projection is a pure-numpy local equirectangular meter approximation;
  the concave hull is a pure-numpy alpha shape built on `scipy.spatial.Delaunay`.
- **Static, no backend.** Clustering runs offline in the pipeline; the browser does no clustering.
- **`cell_id` stays the join key, by name, as an opaque string.** Verified: the entire downstream
  pipeline (incl. post-spec `temperament.py`) and the entire web app treat `cell_id` as an opaque
  grouping key — never split on `_`, parsed, or rendered as text. Minimal blast radius; revert is a
  one-line swap in `run.py`.
- **Artifacts aggregated & small.** Hundreds of clusters (down from 7,397), hulls ≤40 vertices.
- **Thresholds in `pipeline/config.py`** (project convention).
- **Honest framing.** Noise is reported as "M% of violations fall outside any hotspot" — never hidden,
  never reframed as a "blind spot". Gi* significance is stated only when the test passes.
- **IST already handled upstream** (`load.py`); clustering is spatial-only.

## 4. Verification against the CURRENT codebase (done — don't re-derive)

Two errors in the prior (2026-06-21) spec, found by running its method against the current data/library:

1. **`sklearn.cluster.HDBSCAN` has NO `sample_weight`.** Its `.fit(X, y)` takes no weights (verified on
   sklearn 1.9). The prior spec's weighted-clustering core (`HDBSCAN(..., sample_weight=weights)`) is
   **not implementable as written.** → Resolved by **snap-and-represent** (§6): cluster the unique
   snapped points (unweighted), propagate labels to raw rows; keep per-point violation counts as the
   weight for Gi* only.
2. **Data drifted.** Prior spec: 298,450 rows, "60% of points at a coord seen ≥10×". Current after
   `enrich`: **248,371 rows, 157,910 distinct exact points, only 5.1% at a coord seen ≥10×**. Weighted-
   unique at ~10m snap ≈ **55,869** points (close to the prior ~57k, so snapping is still tractable).

Other verified facts:
- `cluster.py` does not exist yet; call site is `run.py:26` (not :24).
- `hotspots.aggregate_hotspots` reads `cell_lat`/`cell_lng` via `("cell_lat","first")` (hotspots.py:30)
  and does **not** filter noise → the two aggregate change-points (§8).
- Only `offenders.py` reads `cell_lat`/`cell_lng` downstream (centroids satisfy it).
- `scipy.spatial.Delaunay`, `ConvexHull` available; `shapely`/`alphashape` absent.

**Empirical clustering result (snap-and-represent, min_samples=5, real 248k data):**

| `min_cluster_size` | clusters | noise (violation-weighted) | time |
|---|---|---|---|
| 25 | 478 | 5.9% | ~15s |
| 30 | ~400 | ~6% | ~15s |
| 40 | 317 | 5.7% | ~15s |
| 60 | 231 | 6.4% | ~15s |

Direct HDBSCAN on all 248k raw points was too slow (>4 min) — rejected in favor of snap-and-represent.

## 5. Architecture

A new module `pipeline/cluster.py` replaces `hotspots.assign_cells` as the spatial-identity step.
Everything downstream is key-agnostic and unchanged. Data-flow shape is identical:

```
load → enrich → cluster.assign_clusters → hotspots.aggregate_hotspots (noise filtered)
     → temperament / forecast / priority / gap / coverage / stations / offenders / timeseries / validation
     → export → artifacts/*.json → static web
```

**Revert safety:** swap `cluster.assign_clusters` back to `hotspots.assign_cells` at `run.py:26` to
restore the grid; the rest of the pipeline is indifferent.

## 6. Section 1 — The clustering algorithm (`pipeline/cluster.py`)

1. **Project lat/lng → local meters (equirectangular).** Fixed scale at the dataset mean latitude:
   `x = (lng - lng0) * 111320 * cos(lat0)`, `y = (lat - lat0) * 110540`. Pure numpy; sub-meter accurate
   across the city extent.
2. **Snap to a `CLUSTER_SNAP_M` (~10m) grid and collapse to unique points** (~55,869), each carrying
   `weight` = number of violations there. This is the documented scaling technique for DBSCAN/HDBSCAN at
   scale, and the workaround for the missing `sample_weight` (§4): we cluster the unique points, then
   propagate labels back to all raw rows.
3. **Cluster with `sklearn.cluster.HDBSCAN`** on the projected meters of the unique snapped points:
   `HDBSCAN(min_cluster_size=config.CLUSTER_MIN_SIZE, min_samples=config.CLUSTER_MIN_SAMPLES)`. HDBSCAN
   auto-varies density (no hand-tuned `eps`) and returns a label per point plus `-1` for noise. **Stable
   sort the unique points before clustering** so labels are reproducible across runs.
4. **Getis-Ord Gi\* per cluster.** Compute the Gi* z-score from the spatial concentration of violation
   weights vs. the global mean (pure numpy/scipy; the standard local-spatial-statistic formula over the
   cluster's member points and their weights). Derive `is_significant` at `config.GI_SIGNIFICANCE`
   (e.g. 95% → |z| ≥ 1.96). This distinguishes statistically-real hotspots from merely-dense ones.
5. **Assign every raw violation** to its snapped point's cluster label → `cell_id` (opaque, zero-padded
   by label index, e.g. `"c0042"`), plus `cell_lat`/`cell_lng` = the assigned cluster's **weighted
   centroid** (same column names `assign_cells` produced). **Noise** points (`-1`) get
   `cell_id == config.NOISE_LABEL` (`"noise"`).
6. **Per-cluster geometry:** weighted **centroid** (lat/lng), **`radius_m`** (95th-percentile member
   distance from centroid, meters), and a **hull**:
   - **Primary: alpha-shape (concave hull)** — `scipy.spatial.Delaunay` over member meter-coords, drop
     triangles whose circumradius > `config.HULL_ALPHA_M`, trace the boundary edges (edges belonging to
     exactly one surviving triangle), order them into a ring, simplify to ≤`HULL_MAX_VERTICES`, return
     as `[[lng,lat],…]`.
   - **Fallback: convex hull** (`scipy.spatial.ConvexHull`) when the alpha-shape is empty/disconnected
     (e.g. the alpha radius dropped every triangle) or Delaunay fails.
   - **`hull = None`** only for truly degenerate clusters (<3 distinct or collinear points).
   One `hull` field per cluster (best-available method) — convex is the safety net, not a separate field.

**New config (`pipeline/config.py`):**
- `CLUSTER_SNAP_M = 10` — aggregation snap distance (meters).
- `CLUSTER_MIN_SIZE = 30` — HDBSCAN smallest grouping that counts as a hotspot (START; tuned by the
  face-validity gate in the plan, NOT a fixed target).
- `CLUSTER_MIN_SAMPLES = 5` — HDBSCAN conservativeness / noise sensitivity.
- `NOISE_LABEL = "noise"` — sentinel cluster id for noise rows.
- `HULL_MAX_VERTICES = 40` — hull simplification cap.
- `HULL_ALPHA_M = 150` — alpha radius (meters); triangles with circumradius above this are dropped.
- `GI_SIGNIFICANCE = 0.95` — Gi* confidence threshold for `is_significant`.

**Interfaces:**
- `assign_clusters(df: pd.DataFrame) -> pd.DataFrame` — adds `cell_id` (opaque label or `NOISE_LABEL`),
  `cell_lat`, `cell_lng` (assigned cluster centroid). Drop-in replacement at `run.py:26`.
- `cluster_geometry(df: pd.DataFrame) -> pd.DataFrame` — one row per non-noise `cell_id`: `cell_id`,
  `lat`, `lng` (centroid), `hull` (list|None), `radius_m`, `n_points`, `gi_z`, `is_significant`.
- `cluster_meta(df: pd.DataFrame) -> dict` — `n_clusters`, `n_significant`, `n_noise_violations`,
  `noise_share`, `min_cluster_size`, `min_samples`, `total_clustered_violations`.

## 7. Section 2 — Artifact & data-shape changes

Backward-compatible: same field names the current app reads, plus additive fields.

**`hotspots.json` — per hotspot (now per cluster):**
- `cell_id` — opaque cluster label (e.g. `"c0042"`). *Same field, opaque value.*
- `lat` / `lng` — weighted cluster **centroid** (was grid-cell corner). Same fields.
- **New** `hull: [[lng,lat],…] | null` — alpha-shape (or convex fallback / null), ≤40 vertices.
- **New** `radius_m: number` — cluster spread (95th-pct member distance, meters).
- **New** `gi_z: number` — Getis-Ord Gi* z-score.
- **New** `is_significant: boolean` — Gi* significant at `GI_SIGNIFICANCE`.
- All existing enrichment/scoring/forecast fields unchanged (computed by grouping on `cell_id`).

**New artifact `cluster_meta.json`:** `{ n_clusters, n_significant, n_noise_violations, noise_share,
min_cluster_size, min_samples, total_clustered_violations }`.

**`city_kpis.json`:** add `noise_share` and `n_significant_hotspots`.

**Unchanged in shape** (values shift to cluster-based, schema identical): `stations.json`,
`repeat_offenders.json`, `coverage.json`, `hotspot_timeseries.json`, `meta.json`, `validation.json`,
`station_forecast.json`, `station_weekly.json`.

## 8. Section 3 — Downstream pipeline + web keep-it-working

**Pipeline — the only change points:**
- `run.py:26`: `hotspots.assign_cells(df)` → `cluster.assign_clusters(df)`.
- `hotspots.aggregate_hotspots`: (a) filter out `cell_id == NOISE_LABEL` rows before aggregation;
  (b) merge in `cluster.cluster_geometry` (centroid/hull/radius/n_points/gi_z/is_significant) — its
  `lat`/`lng`/centroid replace the grid-corner `("cell_lat","first")` values.
- `run.py`: build `cluster.cluster_meta(df)`, pass to `export.write_artifacts` (new `cluster_meta=`
  kwarg writing `cluster_meta.json`); add `noise_share`/`n_significant_hotspots` into `city_kpis`.

**Pipeline — UNCHANGED** (verified — all group on `cell_id` as an opaque key): `forecast.py`,
`priority.py`, `coverage.py`, `stations.py`, `offenders.py`, `timeseries.py`, `validation.py`,
`locate.py`, `profile.py`, `enrich.py`, `load.py`, `temperament.py`, `station_forecast.py`.
- `offenders.py` reads `cell_lat`/`cell_lng` for offender map points — now cluster centroids; works.

**Web — minimal keep-it-working (no redesign):**
- `web/lib/types.ts`: add `hull: [number, number][] | null`, `radius_m: number`, `gi_z: number`,
  `is_significant: boolean` to `Hotspot`; add `ClusterMeta` type + `clusterMeta` to `AppData`; add
  `noise_share` and `n_significant_hotspots` to `CityKpis`.
- `web/lib/data.ts`: load `cluster_meta.json` (extend `ARTIFACT_NAMES`/`assembleAppData`, same pattern
  used for the forecast artifacts).
- **No component rewrites.** Verified: worklist/dossier/cards display `area`/`address`, never bare
  `cell_id`; nothing splits/parses it. The map renders centroids as circles (already capped via
  `radiusMaxPixels`). **Hull rendering is NOT in this spec** — a later UI task consumes the `hull` field.
- The copy script copies all of `artifacts/`, so `cluster_meta.json` ships automatically.

## 9. Section 4 — Testing & validation

**Unit (TDD, pytest) — `tests/test_cluster.py`:**
- Projection round-trips (lat/lng → meters → lat/lng within tolerance).
- Snap-aggregate: repeated points collapse to weighted uniques; weights sum to the row count.
- Synthetic fixture (two dense blobs + scattered noise): exactly 2 clusters; scatter labelled
  `NOISE_LABEL`; weighted centroids fall inside their blobs.
- Gi*: a planted hot region scores `is_significant`; a spatially-uniform region does not.
- Alpha-shape: a road-shaped (elongated) point set → a concave polygon hugging it (≤`HULL_MAX_VERTICES`,
  visibly tighter than its convex hull); an alpha radius that drops all triangles → convex fallback;
  a degenerate (<3 distinct / collinear) cluster → `hull is None`.
- `radius_m` positive; noise rows carry the sentinel and are excluded from hotspots.
- Existing pipeline tests stay green (downstream key-agnostic); where fixtures hand-build grid
  `cell_id`s, keep them opaque or route through `assign_clusters`. No assertion weakening.

**Real-data validation (in the plan, against the 248k CSV):**
- Cluster count + noise share reported and believable (noise not >50%; expect ~6%).
- **Face validity (the tuning gate):** top clusters by impact map to recognizable Bengaluru localities
  (their `address`/`nearest_junction` read as real places). Tune `CLUSTER_MIN_SIZE` (one config line)
  against this — NOT against a forced count.
- `n_significant` is a believable subset of `n_clusters` (Gi* should flag a minority as significant).
- End-to-end: `python -m pipeline.run` regenerates all artifacts; the existing web suite stays green on
  the new data; `npm run build` static export still succeeds.

**Performance:** snap-and-represent clustering on ~56k unique points is ~15s; alpha shapes over a few
hundred clusters are cheap. The plan notes a runtime sanity check.

## 10. Success criteria

- Hotspots are place-shaped HDBSCAN clusters with accurate counts and a Gi* significance flag; the list
  is a few hundred enforceable hotspots, not 7,397 grid cells.
- Every viable cluster has a centroid, `radius_m`, a Gi* z/`is_significant`, and a hull (alpha-shape,
  convex fallback, or null); `cluster_meta.json` reports the noise share honestly.
- The entire downstream pipeline and the existing web app work unchanged on the new cluster identity
  (only pipeline change-points + web types/loader touched).
- No new heavy dependency; permitted data only; artifacts stay small; pipeline + web build green
  end-to-end; revert is a one-line swap.

## 11. Out of scope (this spec)

- **Rendering** hull polygons / cluster shapes on the map, and any UI redesign (a later task consumes the
  emitted `hull`/`is_significant` fields).
- A separate always-present convex hull field (decided: one `hull` field, convex as fallback only).
- Concave-hull tuning beyond the single `HULL_ALPHA_M` threshold.
- Any pipeline change outside the three named change-points; any artifact schema change beyond the
  additive fields above.
