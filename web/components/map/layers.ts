import { PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { Layer as DeckLayer } from "@deck.gl/core";
import type { Layer } from "../../lib/store";
import type { Hotspot } from "../../lib/types";
import { topKCells, type TeamRoute } from "../../lib/patrol";
import { sequentialRamp, ACCENT, hexToRgba, type RGBA } from "../../lib/design/tokens";
import { TEMPERAMENT, temperamentOf } from "../../lib/temperament";

const MIN_RADIUS_M = 40;
const MAX_RADIUS_M = 160;
const OUTLINE: RGBA = [231, 236, 242, 60]; // faint text-primary outline

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

/** Per-layer scalar in [0,1] that drives both color and radius. */
function metric(layer: Layer, d: Hotspot, maxEnforcement: number): number {
  switch (layer) {
    case "impact":
      return clamp01(d.cis_100 / 100);
    case "forecast":
      return clamp01(d.risk_next_week);
    case "enforcement":
      return maxEnforcement > 0 ? clamp01(d.enforcement_count / maxEnforcement) : 0;
    case "temperament":
      // Color is categorical; radius still encodes impact so size = severity.
      return clamp01(d.cis_100 / 100);
  }
}

function buildBaseLayer(layer: Layer, hotspots: Hotspot[]): DeckLayer {
  const maxEnforcement = hotspots.reduce((m, d) => Math.max(m, d.enforcement_count), 0);
  return new ScatterplotLayer<Hotspot>({
    id: `${layer}-layer`,
    data: hotspots,
    pickable: true,
    stroked: true,
    filled: true,
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 40,
    lineWidthMinPixels: 1,
    getPosition: (d) => [d.lng, d.lat],
    getRadius: (d) => {
      const t = metric(layer, d, maxEnforcement);
      return MIN_RADIUS_M + t * (MAX_RADIUS_M - MIN_RADIUS_M);
    },
    getFillColor: (d) => {
      if (layer === "temperament") {
        const [r, g, b] = TEMPERAMENT[temperamentOf(d.temperament)].rgb;
        return [r, g, b, 230];
      }
      const t = metric(layer, d, maxEnforcement);
      const [r, g, b] = sequentialRamp(t);
      return [r, g, b, 230];
    },
    getLineColor: OUTLINE,
    getLineWidth: 1,
    updateTriggers: { getRadius: layer, getFillColor: layer },
  });
}

const HIGHLIGHT_RING_RADIUS_M = 180;

function buildPlanHighlightLayer(hotspots: Hotspot[], k: number): DeckLayer {
  return new ScatterplotLayer<Hotspot>({
    id: "plan-highlight-layer",
    data: topKCells(hotspots, k),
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

function buildTeamArcLayer(coords: [number, number][], color: RGBA, teamIdx: number): DeckLayer | null {
  if (coords.length < 2) return null;
  return new PathLayer<{ path: [number, number][] }>({
    id: `team-arc-${teamIdx}`,
    data: [{ path: coords }],
    getPath: (d) => d.path,
    getColor: () => color,
    getWidth: 4,
    widthMinPixels: 2,
    widthMaxPixels: 8,
    capRounded: true,
    jointRounded: true,
    billboard: false,
    pickable: false,
  });
}

function buildTeamArcLayers(routes: TeamRoute[]): DeckLayer[] {
  return routes
    .map((r, i) => buildTeamArcLayer(r.coords, r.color, i))
    .filter((l): l is DeckLayer => l !== null);
}

export function buildLayers(
  hotspots: Hotspot[],
  activeLayer: Layer,
  planActive: boolean,
  planK: number,
  teamRoutes?: TeamRoute[],
): DeckLayer[] {
  if (hotspots.length === 0) return [];
  const layers: DeckLayer[] = [buildBaseLayer(activeLayer, hotspots)];
  if (planActive && planK > 0) {
    layers.push(buildPlanHighlightLayer(hotspots, planK));
    if (teamRoutes && teamRoutes.length > 0) {
      layers.push(...buildTeamArcLayers(teamRoutes));
    }
  }
  return layers;
}
