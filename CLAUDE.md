# ParkSense AI

AI-driven **parking-induced congestion intelligence** for the Flipkart Gridlock hackathon
(theme: "Poor Visibility on Parking-Induced Congestion"). Bengaluru parking-violation data →
hotspot **Congestion Impact Score**, **explainable scorecard**, and a **prescriptive patrol plan**.

Goal: a winning, **demoable** prototype with an exceptional UI. Solo build, ~2 days.
Full design: [docs/superpowers/specs/2026-06-18-parksense-parking-congestion-intelligence-design.md](docs/superpowers/specs/2026-06-18-parksense-parking-congestion-intelligence-design.md)

## Critical dataset facts (verified — don't re-derive)

- **Only permitted dataset:** `data/jan to may police violation_anonymized791b166.csv` (298,450 rows,
  Bengaluru / BTP). It's 109 MB — **gitignored, never shipped in the source zip**.
- **Real date range is Nov 2023 – Apr 2024** despite the "jan to may" filename. State the *actual*
  range in UI and pitch.
- **Dead columns (100% null):** `closed_datetime`, `action_taken_timestamp`, `description`.
  → **No clearance duration exists.** The impact model is `frequency/density × severity × junction ×
  peak` — NOT duration-based. (This is the key deviation from the original overview.MD plan.)
- Timestamps are stored with a `+00` offset but represent **IST** — convert (+5:30) for all temporal
  features; validate against sensible commute peaks.
- `violation_type` / `offence_code` are **JSON-array strings** (multi-tag rows). `junction_name` is
  "No Junction" for ~50% of rows; the rest map to one of 169 named junctions.

## Architecture (locked — do NOT reintroduce a backend)

- **Precompute + static.** Python pipeline runs offline against the frozen CSV → aggregated
  `artifacts/*.json` → **Next.js static app on Vercel**. No live backend, DB, or API. ML *trains*
  offline; because the input space is finite, *inference* is precomputed into JSON too.
- **Stack:** Next.js + Tailwind + shadcn/ui · **MapLibre GL + deck.gl** on OSM tiles (tokenless,
  OpenFreeMap/Carto) · Python (pandas, scikit-learn).

## Conventions

- **All scoring weights/thresholds live in `pipeline/config.py`** — tunable and literature-justified.
- Artifacts must stay **aggregated and small** (source zip ≤ 50 MB; the raw CSV is never shipped;
  deck.gl renders from precomputed cells, not 298k raw points).
- Patrol-plan and what-if logic run as **in-browser TypeScript** (`web/lib/patrol.ts`) — no ML there.
- The ML risk-forecast must have a **formula-only fallback** (priority `w4 = 0`) so the demo never
  depends on model quality.
- Each pipeline module has one job and a clear DataFrame-in / DataFrame-or-JSON-out interface.

## Workflow skills (invoke when building the matching part — not before)

- **General:** follow the **superpowers** workflow for any non-trivial work —
  brainstorm → spec (`docs/superpowers/specs/`) → plan (`docs/superpowers/plans/`) → TDD → review.
  Don't jump straight to code for a new feature.
- **ML / model training** (the hotspot risk forecast) → use the **`ml-model-trainer`** skill:
  analyze → select → cross-validate → metrics → persist artifact (`models/risk_model.joblib`).
- **Any UI / frontend work** (the `web/` app) → use the **`impeccable`** and **`design-for-ai`**
  skills to drive the visual layer. UI polish is a top priority for this project.

## Commands (once scaffolded)

- Build artifacts: `python -m pipeline.run`
- Web dev: `cd web && npm i && npm run dev`
- Web build (static): `cd web && npm run build`

## Submission checklist

Demo Link = Vercel URL · Video = screen recording of live app · Source = repo zip minus `data/` and
`node_modules/` · Run instructions = the commands above (also in `README.md`).
