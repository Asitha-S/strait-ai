# Strait AI — Spatial Clustering Refactor (HDBSCAN) Design

**Date:** 2026-06-21
**Status:** Approved design, ready for implementation plan
**Phase:** 1 of 2. Phase 2 (separate spec, brainstormed after this merges) is the analytical
multi-page dashboard (nav rail + patrol-routes panel + analytical charts) that renders the cluster
hull polygons this phase produces.

---

## 1. Problem

Hotspots are currently defined by a **110m grid**: `round(lat, 3) + round(lng, 3)` → `cell_id`
(`pipeline/hotspots.py::assign_cells`). This produces grid artifacts:

- A single street (e.g. "18th Main Road") splits across ~7 grid cells.
- Two violations 20m apart but across a grid boundary land in different cells.
- A hotspot's identity reads as `12.971_77.612` — a coordinate, not a place.
- Per-hotspot counts are distorted by where the grid lines happen to fall.

The grid yields ~7,397 cells, most tiny — not an actionable police worklist.

## 2. Goal

Replace the grid with **density-based clustering (HDBSCAN)** on the violation coordinates, so a
hotspot is a **real, place-shaped cluster** discovered from the data: accurate per-hotspot counts,
arbitrary shapes, a manageable count of **operationally-meaningful** hotspots, and every hotspot
intrinsically a place. Scattered one-off violations are honestly labelled **noise** (outside any
hotspot), not forced into a cell.

This is **Phase 1**: the pipeline refactor + minimal web wiring to keep the current app working on
clustered data. No UI redesign (that is Phase 2). The phase also emits per-cluster **hull polygons**
and **radius** so Phase 2 can render real footprints without re-running clustering.

## 3. Scope & Constraints (locked)

- **Permitted dataset only** (`data/jan to may police violation_anonymized791b166.csv`). No external
  data. Clustering uses only the violation `latitude`/`longitude` already in the CSV.
- **No new heavy dependencies.** `sklearn.cluster.HDBSCAN` ships in scikit-learn ≥1.4 (installed:
  1.9) — use it. `pyproj` and `shapely` are NOT installed and will NOT be added: projection is a
  local equirectangular meter approximation (pure numpy); the hull is `scipy.spatial.ConvexHull`
  (scipy is already a dependency).
- **Static, no backend.** Pipeline → `artifacts/*.json` → static Next.js. Clustering runs **offline**
  in the pipeline; the browser does no clustering.
- **`cell_id` stays the join key, by name.** Its value becomes an opaque cluster label string. The
  entire downstream pipeline treats `cell_id` as an opaque grouping key, so it is unchanged. This is
  the deliberate minimal-blast-radius decision (and a revert safety property: swapping one line in
  `run.py` restores the grid).
- **Artifacts aggregated & small.** ~100–300 clusters (down from 7,397 cells) shrinks `hotspots.json`.
  Hull polygons are simplified to ≤40 vertices/cluster.
- **Thresholds in `pipeline/config.py`** (project convention): cluster parameters are tunable there.
- **Honest framing.** Noise is reported as "M% of violations fall outside any hotspot" — never hidden,
  never reframed as a "blind spot."
- **IST already handled upstream** (`load.py`); clustering is spatial-only and does not touch time.

## 4. Data verification (done — don't re-derive)

Against the full valid-bbox dataset (298,450 rows):
- 209,129 distinct (lat,lng) pairs; **60% of points sit at a coordinate seen ≥10 times** (e.g. 723
  violations at one exact point) — strong density signal; supports weighted clustering.
- Snapping to ~11m (4 decimals) → ~57,417 unique points — a tractable weighted-clustering input.
- `sklearn.cluster.HDBSCAN` available; `pyproj`/`shapely` absent (informs the no-new-dep decisions).

## 5. Architecture

A new module `pipeline/cluster.py` replaces `hotspots.assign_cells` as the spatial-identity step.
Everything downstream is key-agnostic and unchanged. Data flow shape is identical:
`load → enrich → cluster.assign_clusters → hotspots.aggregate → (forecast/priority/gap/coverage/
stations/offenders/timeseries/validation) → export → artifacts/*.json → static web`.

---

## 6. Section 1 — The clustering algorithm (`pipeline/cluster.py`)

Industry-standard geospatial-event-clustering pipeline:

1. **Project to metric meters (local equirectangular).** For a point set bounded to Bengaluru, project
   lat/lng to local meters using a fixed scale at the dataset's mean latitude:
   `x = (lng - lng0) * 111320 * cos(lat0)`, `y = (lat - lat0) * 110540`. Pure numpy; accurate to well
   under a meter across the city extent. (Chosen over UTM/`pyproj` to avoid a new dependency.)
2. **Aggregate near-coincident points with weights.** Snap projected coordinates to a `CLUSTER_SNAP_M`
   (~10m) grid and collapse to unique points, each carrying `weight` = number of violations there
   (~57k weighted points from 298k rows — the documented scaling technique for DBSCAN/HDBSCAN at scale).
3. **Cluster with `sklearn.cluster.HDBSCAN`** on the projected meter coordinates of the weighted unique
   points: `HDBSCAN(min_cluster_size=config.CLUSTER_MIN_SIZE, min_samples=config.CLUSTER_MIN_SAMPLES)`.
   HDBSCAN auto-varies density (no hand-tuned `eps`) and returns a label per point plus `-1` for noise.
   Pass per-point `sample_weight` = the aggregated weights.
4. **Assign every raw violation** to its snapped point's cluster label → a `cell_id` column on the full
   dataframe. Cluster labels are stable opaque strings (e.g. `"c0042"`, zero-padded by label index).
   **Noise points** (`-1`) get the sentinel `cell_id == config.NOISE_LABEL` (e.g. `"noise"`).
5. **Per-cluster geometry:** weighted **centroid** (lat/lng), a **convex-hull polygon** (`scipy.spatial.
   ConvexHull` over the cluster's member coordinates, simplified to ≤40 vertices, returned as
   `[[lng,lat],…]`), member **count**, and **`radius_m`** (e.g. the 95th-percentile distance of members
   from the centroid, in meters). Degenerate clusters (<3 distinct or collinear points) → `hull = None`.

**New config (in `pipeline/config.py`):**
- `CLUSTER_MIN_SIZE = 30` — smallest violation grouping that counts as a hotspot (operationally
  meaningful; tuned/validated against real data in the plan).
- `CLUSTER_MIN_SAMPLES = 10` — HDBSCAN conservativeness / noise sensitivity.
- `CLUSTER_SNAP_M = 10` — aggregation snap distance (meters).
- `NOISE_LABEL = "noise"` — sentinel cluster id for noise rows.
- `HULL_MAX_VERTICES = 40` — hull simplification cap.

**Interfaces:**
- `cluster.assign_clusters(df: pd.DataFrame) -> pd.DataFrame` — adds `cell_id` (opaque cluster label or
  `NOISE_LABEL`), `cell_lat`, `cell_lng` (the assigned cluster's centroid; same column names
  `assign_cells` produced, so downstream is unchanged). Drop-in replacement at `run.py:24`.
- `cluster.cluster_geometry(df: pd.DataFrame) -> pd.DataFrame` — one row per non-noise `cell_id` with
  `cell_id`, `lat`, `lng` (centroid), `hull` (list or None), `radius_m`, `n_points`.
- `cluster.cluster_meta(df: pd.DataFrame) -> dict` — `n_clusters`, `n_noise_violations`, `noise_share`,
  `min_cluster_size`, `min_samples`, `total_clustered_violations`.

---

## 7. Section 2 — Artifact & data-shape changes

Backward-compatible: same field names the current app reads, plus additive fields.

**`hotspots.json` — per hotspot (now per cluster):**
- `cell_id` — stable opaque cluster label (e.g. `"c0042"`). *Same field, opaque value* (was
  `"12.971_77.612"`).
- `lat` / `lng` — weighted cluster **centroid** (was grid-cell corner). Same fields.
- **New** `hull: [[lng, lat], …] | null` — convex-hull footprint (≤40 vertices); `null` for degenerate
  clusters. Rendered in Phase 2.
- **New** `radius_m: number` — cluster spread in meters (95th-percentile member distance from centroid).
- All existing enrichment/scoring/forecast fields unchanged (computed by grouping on `cell_id`).

**New artifact `cluster_meta.json`:** `{ n_clusters, n_noise_violations, noise_share, min_cluster_size,
min_samples, total_clustered_violations }`.

**`city_kpis.json`:** add `n_hotspots` (= `n_clusters`) and `noise_share`.

**Unchanged in shape** (values shift to cluster-based, schema identical): `stations.json`,
`repeat_offenders.json`, `coverage.json`, `hotspot_timeseries.json`, `meta.json`, `validation.json`.

---

## 8. Section 3 — Downstream pipeline + web keep-it-working

**Pipeline — the only change points:**
- `run.py:24`: `hotspots.assign_cells(df)` → `cluster.assign_clusters(df)`.
- `hotspots.aggregate_hotspots`: filter out `cell_id == NOISE_LABEL` rows before aggregation; merge in
  `cluster.cluster_geometry` (centroid/hull/radius/n_points) instead of grid-corner `cell_lat/cell_lng`
  first-value.
- `run.py`: build `cluster.cluster_meta(df)` and pass it to `export.write_artifacts` (new
  `cluster_meta=` kwarg writing `cluster_meta.json`); add `n_hotspots`/`noise_share` into `city_kpis`.

**Pipeline — UNCHANGED** (verified by grep — all group on `df["cell_id"]` as an opaque key):
`forecast.py`, `priority.py`, `coverage.py`, `stations.py`, `offenders.py`, `timeseries.py`,
`validation.py`, `locate.py`, `profile.py`, `enrich.py`, `load.py`.
- Plan-time check: `offenders.py` reads `cell_lat/cell_lng` for offender map points — those columns
  still exist (now cluster centroids), so it works; confirm in the plan.

**Web — minimal keep-it-working (no redesign):**
- `web/lib/types.ts`: add `hull: [number, number][] | null` and `radius_m: number` to `Hotspot`; add
  `ClusterMeta` type + `clusterMeta` to `AppData`; add `noise_share` and `n_hotspots` to `CityKpis`.
- `web/lib/data.ts`: load `cluster_meta.json`.
- **Audit for breakage (plan-time):** grep for any component that renders `cell_id` as text or assumes
  the `"<lat>_<lng>"` shape (e.g. a `.split("_")`); fix any found. Known-safe from prior review: the
  worklist/dossier display `area`/`address`, never the bare `cell_id`; `placeLine` has a
  no-coordinates fallback — so the opaque cluster-label `cell_id` is safe.
- The copy script copies all of `artifacts/`, so `cluster_meta.json` ships automatically.

**Not in Phase 1:** no new components, IA, hull rendering, or charts. The current three-pane app runs
on clustered data, showing ~100–300 real hotspots instead of 7,397 cells.

---

## 9. Section 4 — Testing & validation

**Unit tests (TDD, pytest):** `tests/test_cluster.py`
- Projection round-trips (lat/lng → meters → lat/lng within tolerance).
- Weighted aggregation: repeated points collapse to weighted uniques; weights sum to the row count.
- Synthetic fixture (two dense blobs + scattered noise): exactly 2 clusters; scattered points labelled
  `NOISE_LABEL`; centroids fall inside their blobs.
- Hull: ≥3 non-collinear points → polygon enclosing them (≤`HULL_MAX_VERTICES`); degenerate cluster →
  `hull is None`.
- `radius_m` is a positive meter value; noise rows carry the sentinel and are excluded from hotspots.
- Existing pipeline tests: where fixtures hand-build grid `cell_id`s, route them through
  `assign_clusters` or keep opaque `cell_id`s (downstream is key-agnostic). No assertion weakening.

**Real-data validation (in the plan, against the 298k CSV):**
- **Hotspot count** lands ~100–300; if not, tune `CLUSTER_MIN_SIZE` in config (one line) and re-validate.
- **Noise share** is reported and believable (sanity bound, e.g. not >50%).
- **Face validity:** top clusters by impact map to recognizable Bengaluru places (their
  `address`/`nearest_junction` read as real localities) — proving clusters are places, not artifacts.
- **End-to-end green:** `python -m pipeline.run` regenerates all artifacts; the existing web suite stays
  green on the new data.

**Performance:** weighted-unique clustering on ~57k points is fast; the plan notes a runtime target and
falls back to a coarser `CLUSTER_SNAP_M` if needed.

**Revert safety:** because `cell_id` stays an opaque key, reverting to the grid is a one-line swap in
`run.py`; the rest of the pipeline is indifferent.

## 10. Success criteria

- Hotspots are place-shaped clusters with accurate counts; the list is ~100–300 enforceable hotspots,
  not 7,397 grid cells.
- Every hotspot has a centroid, a hull (or null) and `radius_m`; `cluster_meta.json` reports the noise
  share honestly.
- The entire downstream pipeline and the existing web app work unchanged on the new cluster identity
  (only types/loader touched on the web side).
- No new heavy dependency; permitted data only; artifacts stay small; pipeline runs green end-to-end.

## 11. Out of scope (this spec → Phase 2)

- Rendering hull polygons / cluster shapes on the map.
- The analytical multi-page dashboard: nav rail, full pages (Overview/Hotspots/Analytics/Forecast/
  Patrol), analytical charts (trends/severity/vehicle/growth), and the dedicated patrol-routes panel.
- Concave (vs convex) hulls — a Phase-2 visual nice-to-have if the convex footprint reads too loose;
  not built now (would need a concave-hull implementation / dependency).
