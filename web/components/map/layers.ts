import { ScatterplotLayer } from "@deck.gl/layers";
import type { Layer } from "@deck.gl/core";
import type { Layer as ActiveLayer } from "../../lib/store";
import type { Hotspot } from "../../lib/types";
import { topKCells } from "../../lib/patrol";
import {
  sequentialRamp,
  CONFIDENCE_MUTED_RGBA,
  ACCENT,
  hexToRgba,
  type RGBA,
} from "../../lib/design/tokens";

/** Radius range (meters) for the burden layer's scatter markers. */
const MIN_RADIUS_M = 40;
const MAX_RADIUS_M = 160;

/** Map cis_100 (0-100) to a fill color via the sequential intensity ramp. */
function burdenFillColor(d: Hotspot): RGBA {
  const t = Math.max(0, Math.min(1, d.cis_100 / 100));
  const [r, g, b] = sequentialRamp(t);
  return [r, g, b, 230];
}

/** Map cis_100 (0-100) to a marker radius so high-burden cells read larger too (redundant cue). */
function burdenRadius(d: Hotspot): number {
  const t = Math.max(0, Math.min(1, d.cis_100 / 100));
  return MIN_RADIUS_M + t * (MAX_RADIUS_M - MIN_RADIUS_M);
}

function buildBurdenLayer(hotspots: Hotspot[]): Layer {
  return new ScatterplotLayer<Hotspot>({
    id: "burden-layer",
    data: hotspots,
    pickable: true,
    stroked: true,
    filled: true,
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 40,
    lineWidthMinPixels: 1,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: burdenRadius,
    getFillColor: burdenFillColor,
    getLineColor: [231, 236, 242, 60], // text-primary, faint — subtle outline, not decoration
    getLineWidth: 1,
  });
}

// ---------------------------------------------------------------------------
// Risk layer — forecast-risk for the next week, via the sequential ramp.
// Same visual grammar as burden (intensity = color + radius) so the two
// "how hot" layers read consistently; the variable swapped is the only
// difference, by design (one ramp, two lenses).
// ---------------------------------------------------------------------------

function riskFillColor(d: Hotspot): RGBA {
  const t = Math.max(0, Math.min(1, d.risk_next_week));
  const [r, g, b] = sequentialRamp(t);
  return [r, g, b, 230];
}

function riskRadius(d: Hotspot): number {
  const t = Math.max(0, Math.min(1, d.risk_next_week));
  return MIN_RADIUS_M + t * (MAX_RADIUS_M - MIN_RADIUS_M);
}

function buildRiskLayer(hotspots: Hotspot[]): Layer {
  return new ScatterplotLayer<Hotspot>({
    id: "risk-layer",
    data: hotspots,
    pickable: true,
    stroked: true,
    filled: true,
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 40,
    lineWidthMinPixels: 1,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: riskRadius,
    getFillColor: riskFillColor,
    getLineColor: [231, 236, 242, 60],
    getLineWidth: 1,
  });
}

// ---------------------------------------------------------------------------
// Criticality layer — binary highlight. `is_critical` cells render in the
// warm alert accent (action/state color, per the design system); the rest
// render dimmed so the critical set reads instantly against a quiet field.
// ---------------------------------------------------------------------------

const CRITICAL_RADIUS_M = 120;
const NON_CRITICAL_RADIUS_M = 40;
const CRITICAL_FILL: RGBA = hexToRgba(ACCENT.alert, 230);
const NON_CRITICAL_FILL: RGBA = hexToRgba(ACCENT.alertDim, 70);

function criticalityFillColor(d: Hotspot): RGBA {
  return d.is_critical ? CRITICAL_FILL : NON_CRITICAL_FILL;
}

function criticalityRadius(d: Hotspot): number {
  return d.is_critical ? CRITICAL_RADIUS_M : NON_CRITICAL_RADIUS_M;
}

function buildCriticalityLayer(hotspots: Hotspot[]): Layer {
  return new ScatterplotLayer<Hotspot>({
    id: "criticality-layer",
    data: hotspots,
    pickable: true,
    stroked: true,
    filled: true,
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 40,
    lineWidthMinPixels: 1,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: criticalityRadius,
    getFillColor: criticalityFillColor,
    getLineColor: [231, 236, 242, 60],
    getLineWidth: 1,
  });
}

// ---------------------------------------------------------------------------
// Confidence layer — sober "insufficient observation" device. Encodes
// *observation density* (volume), not congestion magnitude: well-observed
// cells render in the full accent color, low-volume cells fall back to the
// muted/low-confidence treatment (CONFIDENCE_MUTED_RGBA, reduced opacity).
// This is a coverage statement, not a severity one — deliberately calmer
// than the intensity ramps, per the "professional, not theatrical" brief.
// ---------------------------------------------------------------------------

/** Observation count at/above which a cell is considered well-observed. */
const CONFIDENCE_VOLUME_FLOOR = 20;
const CONFIDENT_FILL: RGBA = hexToRgba(ACCENT.primary, 220);

/**
 * Smoothed [0,1] confidence score from raw observation volume. Log-scaled
 * because volume is heavily right-skewed (median ~5, p90 ~60) — a linear
 * scale would make almost everything look "low confidence".
 */
function confidenceScore(volume: number): number {
  const t = Math.log1p(Math.max(0, volume)) / Math.log1p(CONFIDENCE_VOLUME_FLOOR);
  return Math.max(0, Math.min(1, t));
}

function confidenceFillColor(d: Hotspot): RGBA {
  const score = confidenceScore(d.volume);
  if (score >= 1) return CONFIDENT_FILL;
  // Blend toward the muted low-confidence color as observation density drops.
  const [mr, mg, mb, ma] = CONFIDENCE_MUTED_RGBA;
  const [fr, fg, fb, fa] = CONFIDENT_FILL;
  return [
    mr + (fr - mr) * score,
    mg + (fg - mg) * score,
    mb + (fb - mb) * score,
    ma + (fa - ma) * score,
  ];
}

function confidenceRadius(d: Hotspot): number {
  const score = confidenceScore(d.volume);
  return MIN_RADIUS_M + score * (MAX_RADIUS_M - MIN_RADIUS_M);
}

function buildConfidenceLayer(hotspots: Hotspot[]): Layer {
  return new ScatterplotLayer<Hotspot>({
    id: "confidence-layer",
    data: hotspots,
    pickable: true,
    stroked: true,
    filled: true,
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 40,
    lineWidthMinPixels: 1,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: confidenceRadius,
    getFillColor: confidenceFillColor,
    getLineColor: [231, 236, 242, 60],
    getLineWidth: 1,
  });
}

// ---------------------------------------------------------------------------
// Patrol what-if highlight — a thin outline ring over the top-K cells for
// the current `whatIfK`, drawn over whichever base layer is active so the
// CoveragePanel's slider has a visible map counterpart. Pure outline (no
// fill) so it reads as a selection overlay, not a competing intensity cue.
// ---------------------------------------------------------------------------

const HIGHLIGHT_RING_RADIUS_M = 180;

function buildPatrolHighlightLayer(hotspots: Hotspot[], k: number): Layer {
  const topCells = topKCells(hotspots, k);
  return new ScatterplotLayer<Hotspot>({
    id: "patrol-highlight-layer",
    data: topCells,
    pickable: false,
    stroked: true,
    filled: false,
    radiusUnits: "meters",
    radiusMinPixels: 6,
    radiusMaxPixels: 48,
    lineWidthMinPixels: 2,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: HIGHLIGHT_RING_RADIUS_M,
    getLineColor: hexToRgba(ACCENT.primary, 255),
    getLineWidth: 2,
  });
}

/**
 * Pure builder for the map's deck.gl layer stack, keyed by the active
 * layer mode: "burden" (current congestion impact), "risk" (next-week
 * forecast), "criticality" (binary critical-cell highlight), and
 * "confidence" (observation-density coverage device). The patrol what-if
 * highlight (top-K outline ring) is layered on top regardless of mode when
 * `whatIfK` is provided.
 */
export function buildLayers(
  hotspots: Hotspot[],
  activeLayer: ActiveLayer,
  whatIfK?: number,
): Layer[] {
  if (hotspots.length === 0) return [];

  const baseLayer = (() => {
    switch (activeLayer) {
      case "burden":
        return buildBurdenLayer(hotspots);
      case "risk":
        return buildRiskLayer(hotspots);
      case "criticality":
        return buildCriticalityLayer(hotspots);
      case "confidence":
        return buildConfidenceLayer(hotspots);
      default:
        return null;
    }
  })();

  const layers: Layer[] = baseLayer ? [baseLayer] : [];
  if (whatIfK && whatIfK > 0) {
    layers.push(buildPatrolHighlightLayer(hotspots, whatIfK));
  }
  return layers;
}
