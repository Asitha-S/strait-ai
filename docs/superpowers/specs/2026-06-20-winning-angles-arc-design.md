# Winning Angles Arc — Design Spec

**Date:** 2026-06-20
**Status:** Approved (pending written-spec review)
**Theme:** Flipkart Gridlock — "Poor Visibility on Parking-Induced Congestion"
**Depends on:** [Risk-Forecast Model Redesign](2026-06-20-risk-forecast-model-redesign-design.md)

## Purpose

Turn Strait AI from "a hotspot map" into a single, judge-winning narrative for
the theme. The four differentiators the user chose are **not four features —
they are one story arc**:

> **Congestion is invisible → we *measure* it (validated score) → we expose the
> *blind spots* (enforcement gap) → we *prescribe* patrols with quantified ROI →
> delivered in an unforgettable UI.**

Each angle is one beat of that arc and reuses the same precomputed engine.
Nothing here adds a backend — it all stays precompute → static JSON → Next.js.

## Hard constraints (carried from CLAUDE.md)

- **Only HackerEarth-provided datasets may be used — confirmed by the official
  rules.** "The use of external datasets may result in disqualification." This is
  absolute: no external data as model input, as a validation reference, as a
  shipped file, or as a computed cross-check. Everything — model AND validation —
  runs on the permitted CSV only.
- A live, *spoken* common-knowledge aside (e.g. "this corridor is famously
  congested") is permissible only as unscripted context with **zero** data file,
  join, or computed statistic behind it. Nothing in code or artifacts references
  anything external.
- Artifacts stay aggregated/small; source zip ≤ 50 MB; raw CSV never shipped.

## The four beats

### 1. Enforcement–congestion gap (the headline insight)

The dataset is *enforcement records*, so "more violations" trivially means "more
enforcement" — a naive gap would be circular. The non-circular, defensible
metric separates **impact** from **enforcement volume**:

- `enforcement_count` = number of enforcement actions in a cell (raw visits).
- `congestion_impact` = severity-weighted `cis_raw` (already built:
  severity × vehicle × junction × peak).

```
enforcement_gap = pct_rank(congestion_impact) − pct_rank(enforcement_count)
```

Cells with **high impact rank but low enforcement-count rank** are *under-served
high-impact* spots — enforcement is **volume-driven, not impact-driven**, so a
blocking lorry at a junction is treated like a scooter on a side street. These
are the "blind spots" the theme asks us to make visible.

**Empirical guard:** if impact rank and enforcement rank turn out to track each
other almost perfectly, the gap collapses and the story dies — so the pipeline
**verifies the ranks actually diverge** (report the correlation; expect it to be
well below 1.0) before we build the narrative on it. No divergence → we fall back
to leading with validation + ROI.

Output: per-cell `enforcement_gap` (signed), `gap_tier` (under/served/over).

### 2. Validation (credibility)

Self-contained, compliant proof the Impact Score is real — load-bearing:

- **Predictive validity** — the weekly model (see dependency spec) trains on the
  earlier period and is shown to forecast the held-out later period's worst
  hotspots. "Not curve-fit — it forecasts."
- **Temporal face-validity** — hotspot activity peaks at real commute hours /
  the calibrated `peak_hour`. Proves it's human congestion, not noise.
- **Rank stability** — chronic hotspots stay hot week-over-week.

These three are fully self-contained on the permitted CSV and need nothing
external. **No external cross-check** is performed (rules forbid it). The pitch
may, verbally and unscripted, note that top hotspots sit on well-known corridors —
but no statistic is computed and no external file exists.

### 3. Prescriptive ROI (the payoff)

Ties directly to the gap: reallocate enforcement from over-served low-impact
cells to under-served high-impact cells.

- **Coverage curve** — precomputed: "patrolling the top-K cells addresses Y% of
  citywide congestion-impact." A diminishing-returns curve (small K → large Y).
- **What-if simulator** — in-browser `web/lib/patrol.ts` (no ML): slide K,
  re-rank by gap/impact, watch coverage % and the closed-gap update live.
- **Headline number** — "deploy N patrols → address Y% of impact" pulled from
  the curve.

The coverage curve is **precomputed into an artifact** so the live demo never
depends on in-browser compute being correct under pressure (what-if recomputes
from the same precomputed cells).

### 4. Demo wow (delivery)

- **Time-lapse** — animate congestion impact by hour-of-day across the city on
  the deck.gl map; congestion visibly builds and dissolves with the commute.
  **Fallback:** a static hour-slider if the animation gets fiddly.
- **Gap view** — two-tone map (under- vs over-enforced) — the "blind spots" lit
  up. This is the screenshot judges remember.
- Cinematic deck.gl, buttery interactions — driven by `impeccable` /
  `design-for-ai` skills when the UI is built.

## Artifact / contract changes

Additive to existing artifacts (kept aggregated/small):

- `hotspots.json`: `enforcement_count`, `enforcement_gap`, `gap_tier`
  (plus the model fields from the dependency spec).
- New `validation.json`: predictive-validity metrics, temporal-peak evidence,
  rank-stability, (optional) external-match stat.
- New `coverage.json`: the K → coverage% curve + headline N/Y.
- `meta.json`: gap rank-divergence correlation; validation summary.

## 3-day sequencing (2026-06-20 → 2026-06-22), solo, demo-safe

Priority tiers per day so a working demo exists at every checkpoint.

**Day 1 (Jun 20) — Engine.**
- MUST: implement the model-redesign spec (TDD) → real artifacts.
- MUST: compute `enforcement_gap` + rank-divergence guard in the pipeline.
- SHOULD: `validation.json` (predictive validity falls out of the model) +
  `coverage.json`.

**Day 2 (Jun 21) — App + insight.**
- MUST: scaffold `web/`, core map, hotspot scorecard.
- MUST: gap view (two-tone blind-spots map).
- SHOULD: validation panel; ROI headline + coverage curve.

**Day 3 (Jun 22) — Payoff + polish + pitch.**
- MUST: what-if simulator (`patrol.ts`); end-to-end demo flow.
- SHOULD: time-lapse animation (fallback: hour-slider).
- SHOULD: cited-corridor check; pitch deck; buffer for polish.

**Demo-safe fallbacks (the demo never breaks):**
- Weak model → quality-gated fallback to formula (already specced).
- No rank divergence → lead with validation + ROI, soften the gap claim.
- Time-lapse fiddly → static hour-slider.
- What-if compute risk → all coverage numbers precomputed; UI only reads them.

## Decomposition note

This arc spans multiple sub-projects. Build order: (1) model redesign +
gap/validation/coverage artifacts [its own plan], then (2) the `web/` app that
renders them [its own plan, driven by `impeccable`/`design-for-ai`]. Each gets a
spec → plan → implement cycle. This spec is the umbrella narrative; the model
redesign spec is the first concrete plan.
