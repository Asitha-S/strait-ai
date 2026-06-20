import { ScatterplotLayer } from "@deck.gl/layers";
import type { Layer } from "@deck.gl/core";
import type { Layer as ActiveLayer } from "../../lib/store";
import type { Hotspot } from "../../lib/types";
import { sequentialRamp, type RGBA } from "../../lib/design/tokens";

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

/**
 * Pure builder for the map's deck.gl layer stack, keyed by the active
 * layer mode. Only "burden" is implemented here; other modes ("risk",
 * "criticality", "confidence") arrive in Task 8 and return no layers
 * for now so the map renders an empty (not broken) overlay.
 */
export function buildLayers(hotspots: Hotspot[], activeLayer: ActiveLayer): Layer[] {
  if (hotspots.length === 0) return [];

  switch (activeLayer) {
    case "burden":
      return [buildBurdenLayer(hotspots)];
    default:
      return [];
  }
}
