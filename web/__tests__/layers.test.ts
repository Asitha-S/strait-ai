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

type LayerWithFillColor = {
  props: { getFillColor: (d: Hotspot) => [number, number, number, number] };
};

describe("buildLayers", () => {
  it("returns a non-empty array for the burden layer", () => {
    const layers = buildLayers(fixtureHotspots, "burden");
    expect(layers.length).toBeGreaterThan(0);
  });

  it("encodes cis_100 intensity in fill color (high differs from low)", () => {
    const layers = buildLayers(fixtureHotspots, "burden");
    const burdenLayer = layers[0] as unknown as LayerWithFillColor;
    const lowColor = burdenLayer.props.getFillColor(fixtureHotspots[0]);
    const highColor = burdenLayer.props.getFillColor(fixtureHotspots[1]);
    expect(lowColor).not.toEqual(highColor);
  });

  it("returns a non-empty array for the risk layer", () => {
    const layers = buildLayers(fixtureHotspots, "risk");
    expect(layers.length).toBeGreaterThan(0);
  });

  it("encodes risk_next_week intensity in fill color (high differs from low)", () => {
    const riskHotspots: Hotspot[] = [
      makeHotspot({ cell_id: "low-risk", risk_next_week: 0.05 }),
      makeHotspot({ cell_id: "high-risk", risk_next_week: 0.95 }),
    ];
    const layers = buildLayers(riskHotspots, "risk");
    const riskLayer = layers[0] as unknown as LayerWithFillColor;
    const lowColor = riskLayer.props.getFillColor(riskHotspots[0]);
    const highColor = riskLayer.props.getFillColor(riskHotspots[1]);
    expect(lowColor).not.toEqual(highColor);
  });

  it("returns a non-empty array for the criticality layer", () => {
    const layers = buildLayers(fixtureHotspots, "criticality");
    expect(layers.length).toBeGreaterThan(0);
  });

  it("highlights critical cells distinctly from non-critical cells", () => {
    const criticalityHotspots: Hotspot[] = [
      makeHotspot({ cell_id: "not-critical", is_critical: false }),
      makeHotspot({ cell_id: "critical", is_critical: true }),
    ];
    const layers = buildLayers(criticalityHotspots, "criticality");
    const criticalityLayer = layers[0] as unknown as LayerWithFillColor;
    const dimColor = criticalityLayer.props.getFillColor(criticalityHotspots[0]);
    const highlightColor = criticalityLayer.props.getFillColor(criticalityHotspots[1]);
    expect(dimColor).not.toEqual(highlightColor);
  });

  it("returns a non-empty array for the confidence layer", () => {
    const layers = buildLayers(fixtureHotspots, "confidence");
    expect(layers.length).toBeGreaterThan(0);
  });

  it("mutes low-volume (low-confidence) cells vs full-color high-volume cells", () => {
    const confidenceHotspots: Hotspot[] = [
      makeHotspot({ cell_id: "low-volume", volume: 1 }),
      makeHotspot({ cell_id: "high-volume", volume: 500 }),
    ];
    const layers = buildLayers(confidenceHotspots, "confidence");
    const confidenceLayer = layers[0] as unknown as LayerWithFillColor;
    const lowConfidenceColor = confidenceLayer.props.getFillColor(confidenceHotspots[0]);
    const highConfidenceColor = confidenceLayer.props.getFillColor(confidenceHotspots[1]);
    expect(lowConfidenceColor).not.toEqual(highConfidenceColor);
    // Low-volume cells should be noticeably more transparent (muted) than
    // well-observed cells — the sober "insufficient observation" device.
    expect(lowConfidenceColor[3]).toBeLessThan(highConfidenceColor[3]);
  });

  it("returns an empty array for an unrecognized layer mode", () => {
    const layers = buildLayers(fixtureHotspots, "nonexistent" as never);
    expect(layers).toEqual([]);
  });

  it("returns an empty array when there are no hotspots", () => {
    const layers = buildLayers([], "burden");
    expect(layers).toEqual([]);
  });
});
