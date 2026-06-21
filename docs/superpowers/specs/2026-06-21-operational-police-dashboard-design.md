# Strait AI — Operational Police Dashboard Redesign

**Date:** 2026-06-21
**Status:** Approved design, ready for implementation plan
**Supersedes (operationally):** `2026-06-20-web-app-design.md` — that build's MVP shell, Scorecard,
KpiStrip, ValidationPanel, IntegrityBadge, and GuidedTour are replaced or removed by this redesign.
The credibility/honesty content it built (validation AUC, baseline, integrity badge, severity-mix &
confidence map layers) is **not deleted** — it is **parked for a future landing page** (built later,
on the user's signal), and removed from the operational dashboard surface.

---

## 1. Problem

The current dashboard fails the people who'd actually use it (Bengaluru Traffic Police) on three counts:

1. **It mixes a pitch with a tool.** Validation AUC, baseline comparison, and the integrity/benchmark
   panels — credibility content for *judges* — sit on the same surface an officer is meant to *work* in.
   Police don't act on AUC; they act on "where do I send a patrol and why."
2. **Locations are illegible.** Hotspots are shown as grid cells (`12.981_77.598`) with no human address,
   landmark, or jurisdiction. An officer cannot tell *where on the ground* a hotspot is — the single
   biggest usability failure.
3. **It shows too little, in too thin a frame.** A single scrollable right strip with a 4-bar Scorecard.
   Confusing, contextless labels (e.g. "Severity composition · Heavy 0% · Junction 0% · Peak 18%").
   Most of the data the pipeline already computes (hour×day curves, vehicle mix, repeat offenders) is
   never surfaced, and several things police genuinely need are never computed at all.

**Governing requirement (user directive):** *At no point should police lack information they need, and
nothing they would want should be missing from the platform.* The redesign is held to this standard.

## 2. Goal

A purely **operational**, industry-standard police ops console that detects illegal-parking hotspots,
quantifies their congestion impact, and tells an officer **exactly where to go, when, what they'll find,
and who reoffends there** — plus a prescriptive, deployable patrol plan. Every hotspot reads as a *place*,
not a coordinate. Built entirely from the permitted dataset; static, no backend.

## 3. Scope & Constraints (locked)

- **Operational-only.** No validation/AUC/baseline/integrity-benchmark or severity-mix/confidence
  "honesty" content on this surface. (All parked for the future landing page — not built now.)
- **Permitted dataset only:** `data/jan to may police violation_anonymized791b166.csv`. No external
  data, no geocoding API. All location legibility is derived from columns already in the CSV.
- **Static + no backend.** Python pipeline → aggregated `artifacts/*.json` → static Next.js (`output:
  'export'`) on Vercel. ML trains/infers **offline**; the browser does no ML.
- **Tokenless map tiles** (Carto dark-matter / OpenFreeMap).
- **IST conversion (+5:30)** for all temporal features (timestamps carry a `+00` offset but are IST).
- **Real date range:** Nov 2023 – Apr 2024 (`date_start=2023-11-10`, `date_end=2024-04-08`), stated in UI.
- **Artifacts stay aggregated & small** (per-cell offenders ≤ top 5; vehicle_mix top 4 + "other";
  deck.gl renders precomputed cells, never 298k raw points). Source zip ≤ 50 MB; raw CSV never shipped.
- **What-if/coverage is demo-safe:** the displayed coverage % comes only from the precomputed
  `coverage.json` curve (`coverageAtK`), never re-summed in the browser.
- **Design system preserved:** the credible-dark token system (`app/globals.css` `@theme` +
  `lib/design/tokens.ts`) is the source of truth — this is a structural redesign, not a re-skin.

## 4. Data verification (done — don't re-derive)

Confirmed against the full 298,450-row CSV:
- `location` (full street address) populated **99.0%** — e.g. *"18th Main Road, Block 2, Koramangala,
  Bengaluru, Karnataka. Pin-560068 (India)"*.
- `police_station` populated **100%** — **54 distinct stations** (Madiwala, Shivajinagar, Bellandur…).
- `junction_name` populated **100%** — **169 named junctions**; **50.4%** of rows are a real named
  junction (the rest are "No Junction").
- `vehicle_type` populated **100%**.

These fields exist in the raw data and are currently **discarded after scoring**. Surfacing them is the
core of the location-legibility fix and requires no external data.

---

## 5. Architecture

Two coordinated workstreams:

**A. Pipeline enrichment** — each hotspot and a new per-station rollup gain the fields police need,
all derived from the permitted CSV.

**B. Dashboard redesign** — a three-pane operational console (control rail · working-set pane · live
map with docked detail), replacing the single-strip layout.

Data flow is unchanged in shape: `pipeline/*` → `artifacts/*.json` → static Next.js loads JSON at runtime.

---

## 6. Section 1 — Pipeline enrichment (the data layer)

All fields derived from the permitted CSV. No external geocoding. All temporal fields IST-converted.

### 6.1 New per-hotspot fields (added to `hotspots.json`)

**Location & jurisdiction**
- `address: string` — most frequent `location` among the cell's rows, cleaned (drop the trailing
  "Bengaluru, Karnataka… Pin-… (India)" boilerplate; keep road + locality). Fallback: nearest-junction
  name, else "Near {lat},{lng}".
- `area: string` — short locality token parsed from `location` (e.g. "Koramangala 2nd Block") for the
  worklist row heading.
- `nearest_junction: string | null` — most frequent **named** `junction_name` among the cell's rows
  (excluding "No Junction"); `null` if none.
- `police_station: string` — dominant `police_station` among the cell's rows.
- (existing `lat`, `lng`, `cell_id` are now **shown** to the officer — coordinates + copy affordance.)

**Timing**
- `hour_profile: number[24]` — violation counts by IST hour 0–23 for this cell.
- `day_profile: { weekday: number; weekend: number }` — weekday vs weekend split.
- `best_window: string` — human label for the busiest contiguous ~2–3h band (e.g. "09:00–11:00"),
  derived from `hour_profile`.
- `worst_day: string` — peak day-of-week label (e.g. "Friday"), derived from the day distribution.

**Character / what kind**
- `dominant_pattern: string` — a plain-language severity-vs-frequency label derived from volume vs
  heavy_share/cis (e.g. "high-volume, lighter severity" | "lower-volume, heavy-vehicle severity" |
  "balanced"). Encodes the hot-spots-policing severity≠frequency distinction.
- `context_tags: string[]` — coarse cause tags matched from `location`/`junction_name` strings
  (e.g. Market, Metro, Mall, Hospital, Tech Park, Bus Stand, School). Ties each hotspot to the causes
  named in the problem statement (commercial areas, metro stations, events). Pure string matching.
- `top_subtypes: string[]` — top violation types (existing; kept).
- `vehicle_mix: { type: string; count: number }[]` — per-cell vehicle-type counts, **top 4 + "Other"**.

**People**
- `repeat_offenders: { vehicle_number: string; vehicle_type: string; count: number }[]` — top ~5
  repeat vehicles seen **in this cell** (plate already anonymised in source).

**Scoring / forecast (kept, operational framing only)**
- `cis_100`, `priority`, `volume`, `risk_next_week`, `forecast_daily`, `anomaly_flag` — retained.

### 6.2 New artifact — `stations.json`

Per police-station rollup (for the "My station" filter, the Stations tab, and station-grouped patrol
plans):
```
[{ name, total_impact, n_hotspots, n_critical, total_violations, peak_hour, top_hotspot_cell_ids }]
```

### 6.3 Kept / dropped artifacts

- **Kept & used operationally:** `coverage.json` (patrol plan), `city_kpis.json` (header pulse),
  `repeat_offenders.json` (citywide Offenders tab).
- **Dropped from the dashboard surface (parked for landing page, NOT deleted from pipeline):**
  `validation.json` and `meta.model` benchmark fields.

### 6.4 Explicitly out of scope (roadmap, with honest reasons)

These are standard in directed-patrol tools but require data we do not have; faking them would violate
the project's honesty rule:
- **Live patrol dosage / visit tracking / officer accountability** — needs live patrol GPS/visit logs.
- **Displacement modeling** — needs counterfactual / control-area data.
- **Root-cause environmental audit** — needs field observation.

Noted as roadmap items, not built. (Consistent with the enforcement-data-limitation constraint.)

---

## 7. Section 2 — Layout & shell (three-pane console)

Industry-standard CAD/dispatch + geospatial-ops pattern (persistent controls · co-visible working set
and map). Map and the working set are **always co-visible**.

```
┌─ HEADER ────────────────────────────────────────────────────────────────┐
│ Strait AI · Bengaluru BTP   [ pulse: 248k tickets · 1,480 critical ·     │
│                               peak 10am · Nov 2023–Apr 2024 ]            │
├─ SIDEBAR ─────┬─ MIDDLE PANE ────────────────────┬─ RIGHT PANE ──────────┤
│ City pulse    │ [Hotspots] [Stations] [Offenders]│  MAP (full, live)     │
│ My station ▾  │ ───────────────────────────────  │   ┌─────────────────┐ │
│ Sort ▾        │ #1 Koramangala 2nd Blk     99 ▲  │   │ DETAIL DOSSIER  │ │
│ Filters       │    18th Main Rd · Sagar Jn       │   │ (docked overlay │ │
│ Map layers    │    Madiwala · best 9–11am        │   │  on select;     │ │
│               │ #2 Shivajinagar Market     97    │   │  selected cell  │ │
│ [Build patrol │ #3 Bellandur Jn            95    │   │  stays lit;     │ │
│  plan]        │ ...                              │   │  ✕ to dismiss)  │ │
│               │                                  │   └─────────────────┘ │
└───────────────┴──────────────────────────────────┴───────────────────────┘
```

- **Header** = thin operational city-pulse strip (no benchmarks).
- **Left sidebar** = persistent **control rail**: city pulse, "My station" filter, sort, filters,
  map-layer toggles, "Build patrol plan" action. Collapsible on narrow screens.
- **Middle pane** = the working set, switched by **tabs** (Hotspots / Stations / Offenders).
- **Right pane** = a single region: **full-size live map**; on selection, a **dismissible detail panel
  docks over one side of the map** (Google-Maps / dispatch pattern). Map stays full-height; the selected
  cell stays highlighted beside its dossier; ✕ or clicking empty map returns to pure map. **Not** a
  map/detail toggle, **not** a vertical stack.
- **Patrol-plan mode** takes over the **middle pane** (map stays live on the right) — it does not
  navigate away.

**Linking:** selecting a worklist/plan row flies the map to the cell and opens its dossier; clicking a
map cell selects the corresponding row.

---

## 8. Section 3 — Middle pane: tabs

Three slices of the same working set (hence tabs over one pane, not separate pages).

### Tab 1 — Hotspots (default): the worklist
Ranked, scrollable. Each row reads as a place to go:
```
#1  ● Koramangala 2nd Block                 Impact 99 ▲
     18th Main Rd · near Sagar Theatre Jn    908 tickets
     Madiwala PS · best 9–11am · high-vol/lighter   🏷 Market · Metro
```
Fields per row: rank · area · address + landmark · station · best window · dominant pattern ·
context tags · impact + volume · trend arrow. Click → fly map + open dossier.
Controlled by sidebar **sort** (Impact / Volume / Getting-worse / Forecast) and **filters**
(Critical only / Has repeat offenders / active station).

### Tab 2 — Stations
Reads `stations.json`. Ranked by total congestion impact. Row: station · total-impact bar ·
n_hotspots · n_critical · peak hour. Click a station → applies that station as the active filter
(scopes the Hotspots tab + map). Answers "how does my patch compare / is this my problem."

### Tab 3 — Offenders
Reads `repeat_offenders.json` (citywide top ~50). Ranked repeat-offending vehicles: masked plate ·
type · #violations · #distinct hotspots · "locate" (drops their points on the map). Answers "who
reoffends and where." (Per-cell offenders also appear in each dossier.)

---

## 9. Section 4 — Detail dossier (docked panel)

Slides over the map on selection. Answers everything an officer asks about a place, ordered by need.
Every block maps to a Section-1 field — no orphans. **No** validation/AUC/benchmark content here.

1. **Where** — area (heading) · full address · nearest named junction · police-station jurisdiction ·
   coordinates with copy button · context-tag chips.
2. **How bad / what kind** — `cis_100`/100 + rank · volume (tickets) · `dominant_pattern` in words
   (severity-vs-frequency).
3. **When to go** — 24h hour-profile heat-strip + weekday/weekend split; `best_window` and `worst_day`
   stated in plain text ("Busiest 9–11am, worst on Fridays").
4. **What you'll find** — top violation types · vehicle mix (top 4 + other, small bars).
5. **Who reoffends here** — top ~5 repeat vehicles seen in this cell (masked plate · type · count).
6. **Is it getting worse** — `risk_next_week` + 7-day forecast sparkline + "heating up" anomaly flag
   when set. Operational framing only.

---

## 10. Section 5 — Patrol-plan mode + map layers

### Patrol-plan mode ("Build patrol plan")
Takes over the middle pane; map stays live.
- **Input:** patrol-count slider **K** + the active station filter (enables "plan for my station").
- **Output:** a **station-grouped, time-windowed deployment** — per chosen cell: area + address, its
  station, and its `best_window` as the suggested visit time; grouped under station headers, ordered by
  impact.
- **Headline (honest, operational):** "K patrols → cover Y% of citywide congestion impact." **Y comes
  only from the precomputed `coverage.json` curve (`coverageAtK`)** — never re-summed in the browser.
- Selecting a plan cell flies the map + opens its dossier. "Back to worklist" restores the tab.

### Map layers (sidebar toggles; operational framing, no benchmark language)
- **Congestion impact** (default) — sequential ramp on `cis_100`. "Worst congestion impact."
- **Forecast risk** — sequential ramp on `risk_next_week`. "Where it's heading next week."
- **Enforcement load** — sequential ramp on `volume`/`enforcement_count`. "Where we already ticket."
- **Patrol-plan highlight** — when a plan is built, the chosen K cells are emphasized over the active
  layer.

(The previous severity-mix/confidence "honesty" layers are removed from this surface → landing page.)

---

## 11. Section 6 — Design system, build approach, testing

### Design system — keep, don't rebuild
The credible-dark token system (`app/globals.css` `@theme` + `lib/design/tokens.ts`: slate scale,
accent-primary/alert, sequential/diverging ramps, Inter + JetBrains Mono, motion tokens) remains the
source of truth (documented in `DESIGN.md`; personality in `PRODUCT.md`). UI built with the
**design-for-ai** + **impeccable** skills per project convention. Structural redesign, not a re-skin.

### Keep / replace / remove in `web/`
- **Keep & reuse:** `MapView` (tokenless Carto basemap + deck.gl + WebGL fallback), `layers.ts`
  (extend to the operational layer set), `store.ts` (extend state — see below), `patrol.ts`
  (`coverageAtK` demo-safe), the design system, the data loader.
- **Replace:** `AppShell` (single strip → three-pane console), `Scorecard` (→ rich dossier),
  `KpiStrip` (→ thin operational pulse strip).
- **Remove from surface:** `ValidationPanel`, `IntegrityBadge`, `GuidedTour` (→ landing page later).

**Store state (extended):** `activeTab` ("hotspots"|"stations"|"offenders"), `stationFilter` (string|null),
`sort`, `filters`, `selectedCellId`, `planMode` (bool), `planK`, plus setters. (Demo-safe: coverage %
still derives from `coverageAtK`.)

### Build approach
**Subagent-driven-development** — fresh implementer per task + per-task review (spec + quality) + final
whole-branch review. **Order:** pipeline enrichment first (Section 1 is the dependency for everything) →
types/loader/store → shell → middle-pane tabs → dossier → patrol-plan mode + layers. Branch confirmed at
plan time.

### Testing
- **Pipeline:** unit-test each derivation (address parse/clean, area token, nearest-junction, station
  rollup, hour_profile/best_window/worst_day, dominant_pattern, context_tags, per-cell vehicle_mix &
  offenders) against small fixtures. Assert artifacts stay aggregated/small and use permitted data only.
- **Web:** Vitest + jsdom (no WebGL in jsdom) — contract/render tests per component (worklist row renders
  the place fields; dossier renders all six blocks; Stations/Offenders tabs; patrol-plan reads
  `coverageAtK`, never re-sums; store transitions for tab/station/select/plan). Visual pass via impeccable
  in-browser after the map lands.

---

## 12. Success criteria

- An officer can pick a hotspot and, **without reading a coordinate**, know its area, address, landmark,
  jurisdiction, the best time to patrol, what they'll find, who reoffends there, and whether it's rising.
- "My station" scopes the entire console to one jurisdiction.
- "Build patrol plan" yields a station-grouped, time-windowed deployment with an honest coverage headline
  from the precomputed curve.
- No validation/AUC/benchmark or severity-mix/confidence content appears on the operational surface.
- Every UI field maps to a real, aggregated artifact field; nothing a police user needs is absent.
- Static build exports; artifacts small; permitted data only; real date range shown.

## 13. Out of scope (this spec)

- The **landing page** (problem pitch + how-it-works + validation/AUC/honesty story) — built later on the
  user's explicit signal; the parked content lives there.
- Live patrol dosage/accountability, displacement modeling, environmental audit (Section 6.4 — roadmap).
