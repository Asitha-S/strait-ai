/**
 * Strait AI — credible-dark ops console design tokens.
 *
 * Source of truth for colors/scales consumed by deck.gl layers
 * (getFillColor wants [r,g,b] / [r,g,b,a] tuples, not CSS strings).
 * Keep these hex values in sync with the `@theme` block in
 * `web/app/globals.css` — both are derived from the same Lab-checked
 * palette decisions documented inline below.
 *
 * Design direction: dark slate UI, dark map basemap, restrained
 * palette — ONE cool primary accent + ONE warm alert accent. No
 * rainbow neon. Sequential/diverging scales are Lab-checked for
 * perceptual progression (see comments), not picked via raw HSL hue
 * rotation (Ch.8 anti-pattern: HSB/HSL hue rotation for quantitative
 * data misleads viewers about relative magnitude).
 */

export type RGB = [number, number, number];
export type RGBA = [number, number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  const bigint = parseInt(h, 16);
  return [(bigint >> 16) & 255, (bigint >> 8) & 255, bigint & 255];
}

function hexToRgba(hex: string, alpha = 255): RGBA {
  const [r, g, b] = hexToRgb(hex);
  return [r, g, b, alpha];
}

/** Linear-interpolate between two RGB tuples at t in [0, 1]. */
function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  const clampedT = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * clampedT,
    a[1] + (b[1] - a[1]) * clampedT,
    a[2] + (b[2] - a[2]) * clampedT,
  ];
}

// ---------------------------------------------------------------------------
// Background scale (dark slate, elevation 0 -> 5)
// Cool, blue-shifted near-black — never pure #000. Lab L increases
// monotonically with elevation (L: 3.9 -> 28.9).
// ---------------------------------------------------------------------------
export const SLATE = {
  0: "#0A0E14", // canvas
  1: "#10151D", // surface
  2: "#161C26", // raised
  3: "#1D2531", // overlay
  4: "#2A333F", // border
  5: "#3A4555", // border-strong
} as const;

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------
export const TEXT = {
  primary: "#E7ECF2", // 16.3:1 on slate-0
  secondary: "#8A97A8", // 6.5:1 on slate-0
  muted: "#5A6472", // 3.2:1 on slate-0 — low-confidence/disabled only
} as const;

// ---------------------------------------------------------------------------
// Accents — ONE cool primary, ONE warm alert. Complementary pair (cyan-blue
// vs orange-red) for maximum intentional contrast per the color-wheel rule.
// ---------------------------------------------------------------------------
export const ACCENT = {
  primary: "#3DB7E8", // interactive, selected, links — 8.4:1 on slate-0
  primaryDim: "#1D6F96",
  alert: "#F2563D", // high-severity, urgent, destructive — 5.7:1 on slate-0
  alertDim: "#8A3326",
} as const;

// ---------------------------------------------------------------------------
// Sequential scale — congestion intensity, low -> high.
// Hand-tuned in Lab space: dark cool-teal -> amber -> alert-red. Pure
// lightness monotonicity is intentionally NOT preserved at the final
// stop (matches Colorbrewer YlOrRd: red is inherently darker in Lab
// than amber but reads as "hottest" via hue+chroma progression).
// ---------------------------------------------------------------------------
export const SEQUENTIAL_HEX = [
  "#16202C", // 0 — none / no observations
  "#163C49", // 1
  "#0E5A66", // 2
  "#0C7A78", // 3
  "#1B9B73", // 4
  "#6FAE3D", // 5
  "#D9A53B", // 6
  "#F2563D", // 7 — peak intensity
] as const;

export const SEQUENTIAL_RGB: RGB[] = SEQUENTIAL_HEX.map(hexToRgb);

/**
 * Sample the sequential (congestion intensity) ramp.
 * @param t value in [0, 1], 0 = lowest intensity, 1 = highest
 */
export function sequentialRamp(t: number): RGB {
  const stops = SEQUENTIAL_RGB;
  const clampedT = Math.max(0, Math.min(1, t));
  const scaled = clampedT * (stops.length - 1);
  const i = Math.floor(scaled);
  const frac = scaled - i;
  if (i >= stops.length - 1) return stops[stops.length - 1];
  return lerpRgb(stops[i], stops[i + 1], frac);
}

// ---------------------------------------------------------------------------
// Diverging scale — severity-mix, under <-> expected <-> over.
// Chroma increases monotonically away from a low-chroma neutral
// midpoint (C=8.0) toward both vivid extremes (C=32.7 cool / C=74.7
// warm) — the defining signature of a correct diverging palette.
// ---------------------------------------------------------------------------
export const DIVERGING_HEX = [
  "#2E76A6", // -3 strong under
  "#5C93B8", // -2
  "#8AAFC2", // -1
  "#7A828F", //  0 neutral midpoint
  "#C2A58A", // +1
  "#D88654", // +2
  "#F2563D", // +3 strong over (matches alert accent)
] as const;

export const DIVERGING_RGB: RGB[] = DIVERGING_HEX.map(hexToRgb);

/**
 * Sample the diverging (severity-mix) ramp.
 * @param t value in [-1, 1], -1 = max under, 0 = expected, 1 = max over
 */
export function divergingRamp(t: number): RGB {
  const stops = DIVERGING_RGB;
  const clampedT = Math.max(-1, Math.min(1, t));
  const normalized = (clampedT + 1) / 2; // map [-1,1] -> [0,1]
  const scaled = normalized * (stops.length - 1);
  const i = Math.floor(scaled);
  const frac = scaled - i;
  if (i >= stops.length - 1) return stops[stops.length - 1];
  return lerpRgb(stops[i], stops[i + 1], frac);
}

// ---------------------------------------------------------------------------
// Low-confidence / insufficient-observation treatment.
// Desaturated cool gray, intended to be paired with a reduced alpha
// and/or hatch pattern in the map layer — never the sole cue per the
// redundant-cues rule (Ch.8).
// ---------------------------------------------------------------------------
export const CONFIDENCE = {
  muted: "#3A4150",
  mutedFg: "#6B7585",
  patternOpacity: 0.45,
} as const;

export const CONFIDENCE_MUTED_RGBA: RGBA = hexToRgba("#3A4150", 115); // ~0.45 alpha

// ---------------------------------------------------------------------------
// Type scale (proportional, steps skipped for >=25% contrast between levels)
// ---------------------------------------------------------------------------
export const TYPE_SCALE_PX = {
  xs: 12,
  sm: 14,
  base: 16,
  lg: 20,
  xl: 26,
  "2xl": 34,
  "3xl": 44,
} as const;

// ---------------------------------------------------------------------------
// Motion durations (100/300/500 rule) + easing curves
// ---------------------------------------------------------------------------
export const MOTION = {
  durationMicroMs: 100,
  durationStandardMs: 300,
  durationComplexMs: 500,
  easeOutExpo: "cubic-bezier(0.16, 1, 0.3, 1)",
  easeInExpo: "cubic-bezier(0.7, 0, 0.84, 0)",
  easeInOut: "cubic-bezier(0.65, 0, 0.35, 1)",
} as const;

export { hexToRgb, hexToRgba, lerpRgb };
