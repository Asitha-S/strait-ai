import { describe, expect, it } from "vitest";
import { buildLayers } from "../components/map/layers";
import type { Hotspot } from "../lib/types";

function makeHotspot(overrides: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "c0",
    lat: 12.97,
    lng: 77.59,
    volume: 100,
    cis_raw: 0.5,
    cis_100: 50,
    is_critical: false,
    priority: 1,
    peak_share: 0.4,
    junction_share: 0.3,
    heavy_share: 0.2,
    repeat_share: 0.1,
    top_subtypes: [],
    risk_next_week: 0.5,
    weekly_forecast: 10,
    dow_profile: [],
    forecast_daily: [],
    anomaly_flag: false,
    anomaly_score: 0,
    enforcement_count: 10,
    enforcement_gap: 0,
    gap_tier: "served",
    ...overrides,
  };
}

const fixtureHotspots: Hotspot[] = [
  makeHotspot({ cell_id: "low", lat: 12.9, lng: 77.5, cis_100: 5 }),
  makeHotspot({ cell_id: "high", lat: 13.0, lng: 77.6, cis_100: 95 }),
];

describe("buildLayers", () => {
  it("returns a non-empty array for the burden layer", () => {
    const layers = buildLayers(fixtureHotspots, "burden");
    expect(layers.length).toBeGreaterThan(0);
  });

  it("encodes cis_100 intensity in fill color (high differs from low)", () => {
    const layers = buildLayers(fixtureHotspots, "burden");
    const burdenLayer = layers[0] as unknown as {
      props: { getFillColor: (d: Hotspot) => [number, number, number, number] };
    };
    const lowColor = burdenLayer.props.getFillColor(fixtureHotspots[0]);
    const highColor = burdenLayer.props.getFillColor(fixtureHotspots[1]);
    expect(lowColor).not.toEqual(highColor);
  });

  it("returns an empty array for unimplemented layers", () => {
    const layers = buildLayers(fixtureHotspots, "risk");
    expect(layers).toEqual([]);
  });

  it("returns an empty array when there are no hotspots", () => {
    const layers = buildLayers([], "burden");
    expect(layers).toEqual([]);
  });
});
