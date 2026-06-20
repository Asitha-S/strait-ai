# Strait AI — Parking-Induced Congestion Intelligence (Design Spec)

**Date:** 2026-06-18
**Context:** Flipkart Gridlock hackathon, theme "Poor Visibility on Parking-Induced Congestion." Solo build, ~2 days. Goal: a **winning, demoable prototype** with an exceptional UI.
**Mandated dataset:** `jan to may police violation_anonymized791b166.csv` (only this dataset may be used).

---

## 1. Problem & framing

On-street illegal parking near commercial areas, metro stations, and junctions chokes carriageways. Enforcement today is patrol-based, reactive, and blind to *which* violations actually matter for congestion. Strait AI turns a raw violation log into:

- A **Congestion Impact Score (CIS)** per hotspot — quantifies traffic damage, not just violation count.
- An **explainable scorecard** — *why* a hotspot is critical.
- A **prescriptive enforcement plan** — where to send finite patrol teams for maximum congestion relief.

The differentiator vs. a generic dashboard: we move from "where violations happened" to "where they *hurt traffic most*, and what to do about it."

---

## 2. Dataset reality (verified by profiling, not assumed)

298,450 rows, 24 columns. **The actual data differs from overview.MD's assumptions in ways that reshape the design:**

**Geography:** Bengaluru (BTP = Bangalore Traffic Police). Coords 12.80–13.29 N, 77.44–77.77 E, 100% valid. 169 `junction_name` values (~50% of rows map to a named junction, rest "No Junction").

**Period:** Nov 2023 → Apr 2024 (the filename says "jan to may"; the data is Nov–Apr — the UI and pitch must state the *actual* range).

**On-theme:** every row is a parking violation — `WRONG PARKING` (138.7k), `NO PARKING` (119.6k), `PARKING IN A MAIN ROAD`, `PARKING ON FOOTPATH`, often multi-tagged as JSON-array strings.

**Usable signals (strong):** precise lat/long, junction_name, violation subtype, 22 vehicle types (mostly scooters/cars; heavy vehicles rare but present), hour/day, repeat `vehicle_number` (231.9k unique of 298.5k → repeats exist), `validation_status` (approved/rejected/duplicate/processing), `police_station` (54), `data_sent_to_scita`.

**DEAD columns (100% null) — this breaks overview.MD's core formula:** `closed_datetime`, `action_taken_timestamp`, `description`.
- Consequence: **no clearance duration** is computable. overview.MD's `Impact = d × s × j × p` loses `d`. The impact model is **rebuilt around frequency/density × severity × junction-proximity × peak-hour** (Section 5). This is still defensible and grounded; we simply do not claim duration-based debt.

**Timezone quirk:** timestamps stored with `+00` offset, but the hour-of-day distribution only makes sense as local IST. Pipeline converts to IST (+5:30) for all temporal features; both interpretations are validated against sensible commute peaks and the choice is documented.

---

## 3. Scope

**In scope (hero modules):**
1. Hotspot map + Congestion Impact Score (CIS).
2. Explainable hotspot scorecard.
3. Enforcement priority scoring + greedy patrol plan.
4. One real ML model: **hotspot risk forecast** (gradient boosting) feeding priority — with a formula-only fallback so the demo never depends on model quality.

**Stretch (only if Day 2 has slack):** what-if simulation (teams/towing → projected impact reduction); behavioral clustering (archetypes); **density-based hotspot detection (DBSCAN) with spatial-autocorrelation significance (Local Moran's I / Getis-Ord Gi\*)** — a statistically-validated *alternative* to grid+percentile that confirms hotspots are real clusters, not noise. Grid+percentile remains the primary, demo-critical path; this is additive rigor for the pitch's methodology Q&A, never a dependency.

**Out of scope:** Postgres/PostGIS, live backend/API, auth, real-time/streaming, file upload, OR-Tools VRP (greedy heuristic instead).

---

## 4. Architecture — precompute + static

The dataset is **frozen** (historical, never updates) → every analytical answer is computable ahead of time → no live backend needed.

```
BUILD TIME (offline, runs once on laptop) ─ Python
  data/<csv> (109MB, gitignored)
    └─ pipeline: load → tz-fix → enrich → severity/CIS
                 → hotspot cells → ML forecast → priority
                 → timeseries → offender intel → export
        └─ artifacts/*.json  (aggregated, a few MB total, committed)

RUN TIME (live demo, browser) ─ Next.js static
  reads artifacts/*.json → MapLibre+deck.gl map, scorecards, KPIs
  patrol slider → greedy logic in TypeScript (in-browser, no ML, ms)
  deployed static on Vercel  → public URL = Demo Link
```

**Why static is a feature, not a shortcut:** free Vercel hosting, instant load, nothing to crash mid-demo. ML *training* always runs offline regardless of architecture; because the input space (≈169 hotspots × time-windows) is finite and known, *inference* is also precomputed into JSON. Precomputing makes the project no less "ML."

**Stack (locked):** Next.js + Tailwind + shadcn/ui · MapLibre GL + deck.gl on OSM tiles (OpenFreeMap/Carto, tokenless) · precomputed JSON · static deploy on Vercel · Python (pandas, scikit-learn) pipeline.

---

## 5. Analytical core — Congestion Impact Score

**Per-incident impact (duration-free; every factor maps to a real column):**

```
incident_impact = severity_violation × severity_vehicle × junction_factor × peak_factor
```

**severity_violation** (carriageway-blocking weight; multi-tag rows take the max present):
| Subtype | Weight | Rationale |
|---|---|---|
| PARKING IN A MAIN ROAD | 3.0 | directly narrows an arterial carriageway |
| PARKING ON FOOTPATH | 2.0 | forces pedestrians into the lane |
| WRONG PARKING | 1.5 | obstructs flow |
| NO PARKING | 1.0 | baseline |
| (DEFECTIVE NUMBER PLATE etc.) | — | enforcement metadata, not a blocking factor; used for offender intel only |

**severity_vehicle** (road-footprint proxy; default 1.0 for unknown):
| Class | Weight |
|---|---|
| HGV, BUS (BMTC/KSRTC), PRIVATE BUS | 2.5 |
| LGV, LORRY/GOODS VEHICLE, TEMPO | 2.0 |
| CAR, MAXI-CAB, VAN, JEEP | 1.0 |
| PASSENGER AUTO, GOODS AUTO | 0.7 |
| SCOOTER, MOTOR CYCLE, MOPED | 0.4 |

**junction_factor:** named junction (≠ "No Junction") = 1.8; else 1.0. (Uses `junction_name` directly — no shapefile/distance math needed.)

**peak_factor:** from the IST hour-of-day curve — morning & evening commute peaks ≈ 1.5, shoulders ≈ 1.0, off-peak ≈ 0.6. Calibrated from the data during build.

All weights live in `pipeline/config.py` so they can be tuned and are justifiable in the pitch (grounded in curb-lane/illegal-parking literature ranges).

**Hotspot cells:** ~150–250 m cells via H3 (res 9, ~174 m edge) if `h3` installs, else lat/long grid binning. Cell key = `cell_id`.

**Hotspot CIS:** `cis_raw = Σ incident_impact` over the cell (optionally per time-window). Normalized two ways for the UI: `cis_100 = 100 × percentile_rank(cis_raw)`, with `cis_raw` kept for tooltips. A "critical" hotspot = top-quintile cis plus temporal consistency.

---

## 6. Explainable scorecard

For a clicked hotspot, decompose *why* it scores high into shares that sum to a clear story:
- **Peak-hour share** — % of cell impact from peak-hour incidents.
- **Junction proximity** — contribution of `junction_factor > 1`.
- **Heavy-vehicle mix** — % of impact from vehicle classes ≥ 2.0.
- **Repeat-offender density** — share of incidents by vehicles seen ≥ N times.
- **Raw volume** — percentile rank of incident count.

Rendered as labeled bars ("35% peak density · 25% junction · 20% heavy vehicles · …"). This is the primary anti-"generic-dashboard" differentiator.

---

## 7. Enforcement priority + patrol plan

**Priority score per hotspot (for a time window):**
```
Priority = w1·CIS_norm + w2·RepeatIndex_norm + w3·Criticality + w4·PredictedRisk
```
Defaults `w1=0.4, w2=0.2, w3=0.2, w4=0.2` (tunable in config). `Criticality` weights junction/arterial cells higher. If the ML model is cut or weak, set `w4=0` → formula-only priority (no demo dependency on ML).

**Patrol plan (greedy, in-browser TypeScript, `web/lib/patrol.ts`):**
- Inputs: `M` teams, `K` hotspots/team capacity, selected time window.
- Take the top `M×K` hotspots by Priority → cluster into `M` geographic groups (k-means on lat/long) → order each group by nearest-neighbor route.
- **Per-zone timing (first-class output):** each assigned hotspot carries its *own* recommended patrol window — the hour-band where that cell's impact peaks — derived from `hotspot_timeseries` (cell × hour × day-type), **not** a single global filter. The plan reads *"Team 2 → these 4 zones, evening peak (17–20h),"* making the recommendation prescriptive in *when* as well as *where*. The descriptive timeseries supplies the "when"; the daily ML model is not re-architected to hourly for this.
- Output per team: ordered hotspot list (each tagged with its peak window) + route polyline (deck.gl arcs) + projected impact covered (Σ CIS) and % of citywide impact addressed.
- Compared against a naive "visit by raw count" baseline to show the AI plan's advantage.

---

## 8. ML layer — hotspot risk forecast

- **Panel:** aggregate to `(cell_id, date, time_bucket)`. Features: lagged counts/impact (same bucket, prior days), rolling means, day-of-week, is_weekend, junction flag, holiday flag.
- **Label:** binary "enters critical regime next window" (CIS over threshold); regression on next-window impact as alternative.
- **Model:** `sklearn` HistGradientBoosting (no extra dependency; XGBoost optional if available). **Temporal split** (train early dates, test later) to avoid leakage.
- **Metrics:** AUC / F1 and ranking quality (do the top-ranked predicted hotspots match actual high-impact ones).
- **Output:** `predicted_risk ∈ [0,1]` per `(cell, time-window)` → JSON, feeding Priority `w4`.
- **Fallback:** poor metrics or time pressure → `w4=0`, model presented as "experimental next step."

---

## 9. Artifacts (all small, aggregated, committed)

- `city_kpis.json` — totals, # critical hotspots, peak enforcement hour, date range, vehicle mix.
- `hotspots.json` — per cell: id, lat, lng, cis_raw, cis_100, volume, severity/peak/junction/heavy/repeat shares, priority, predicted_risk, top violation subtypes.
- `hotspot_timeseries.json` — per cell × hour-of-day × day-type (the 24×7 heatmap + time-window filtering).
- `junctions.json` — 169 junctions with counts/CIS.
- `repeat_offenders.json` — top-N anonymized vehicles with counts/locations.

No raw 298k-point file shipped: deck.gl renders from precomputed cells (a few thousand), keeping JSON to a few MB and the source zip well under 50 MB.

---

## 10. Repo structure (isolated, single-purpose units)

```
strait-ai/
  data/                      # raw CSV (gitignored)
  pipeline/
    config.py                # weights, thresholds, constants
    load.py                  # read + clean + IST tz-fix
    enrich.py                # parse subtypes, severity, incident_impact, features
    hotspots.py              # cell aggregation, CIS, shares
    forecast.py              # ML panel, train, predict (fallback-safe)
    priority.py              # priority scoring
    timeseries.py            # 24x7 + daily aggregates
    offenders.py             # repeat-offender intel
    export.py                # write artifacts/*.json
    run.py                   # orchestrates load→…→export
  artifacts/                 # generated JSON (committed)
  web/                       # Next.js app
    app/, components/
    lib/patrol.ts            # in-browser greedy patrol logic
    public/artifacts/        # JSON served statically
  README.md                  # run instructions (submission item)
```

Each pipeline module has one job, a clear input/output (DataFrame in, DataFrame/JSON out), and is testable in isolation.

---

## 11. Two-day timeline

**Day 1**
- AM: pipeline — load, IST tz-fix, parse subtypes, severity, `incident_impact`, hotspot cells + CIS, timeseries, offender intel → artifacts. Validate hotspots match intuitively congested spots (KR Market, Safina Plaza).
- PM: Next.js + shadcn scaffold; MapLibre+deck.gl hotspot map (2D heatmap default, 3D extruded toggle); KPI cards; hotspot detail scorecard wired to artifacts.

**Day 2**
- AM: priority scoring + ML forecast (HistGB) + `patrol.ts` greedy plan + route arcs. Design pass (impeccable / design-for-ai): color/type system, hierarchy, interactions.
- PM: deploy to Vercel; polish; what-if (stretch); record demo video; write README run instructions; rehearse a <7-min narrative.

---

## 12. Submission mapping

| Submission item | Fulfilled by |
|---|---|
| **Demo Link** | Vercel static URL |
| **Video URL** | screen recording of the live app + narrative |
| **Source Code (≤50MB)** | repo zip minus `data/` and `node_modules/` (aggregated artifacts only) |
| **Instructions to Run** | README: `python -m pipeline.run` → `cd web && npm i && npm run dev` (or `build`) |

---

## 13. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Timezone ambiguity (UTC vs IST) | validate both; pick the one with sensible commute peaks; document in UI/pitch |
| Severity weights subjective | externalized in `config.py`; justified with literature; live-tunable |
| ML underperforms | formula-only priority fallback (`w4=0`); model framed as experimental |
| deck.gl setup time | tokenless OpenFreeMap style + standard `@deck.gl/react` integration; Leaflet fallback if blocked |
| Source > 50 MB | ship aggregated artifacts only; CSV gitignored |
| "jan to may" filename vs Nov–Apr data | state actual range in UI and pitch |
| Scope creep (custom UI) | 3 hero modules fixed; what-if/clustering strictly stretch; lean on component kit |

---

## 14. Demo narrative (5–7 min)

1. **Setup:** "Enforcement today is reactive and blind to congestion impact."
2. **City view:** Bengaluru hotspot map; explain CIS (impact, not just counts).
3. **Surprise:** click a high-CIS hotspot that is *not* the highest raw-count spot; show the scorecard breakdown.
4. **AI insight:** model flags which hotspots turn critical next window.
5. **Action:** generate the patrol plan; show routes + projected impact covered vs. naive baseline.
6. **Vision (stretch):** what-if slider; note ANPR/CCTV + live data as the production path (the FastAPI backend we deliberately deferred).
