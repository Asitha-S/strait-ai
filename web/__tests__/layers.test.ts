import { describe, it, expect } from "vitest";
import { buildLayers } from "../components/map/layers";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return { cell_id: "x", lat: 12.9, lng: 77.6, volume: 10, cis_raw: 1, cis_100: 50,
    is_critical: false, priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0,
    repeat_share: 0, top_subtypes: [], risk_next_week: 0.5, weekly_forecast: 0,
    dow_profile: [], dow_counts: [], forecast_daily: [], anomaly_flag: false, anomaly_score: 0,
    enforcement_count: 5, enforcement_gap: 0, gap_tier: "served", address: "", area: "",
    nearest_junction: null, police_station: "PS", context_tags: [], hour_profile: [],
    day_profile: { weekday: 0, weekend: 0 }, best_window: "", worst_day: "",
    dominant_pattern: "", vehicle_mix: [], repeat_offenders: [], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p };
}

describe("buildLayers", () => {
  const data = [h({ cell_id: "a" }), h({ cell_id: "b", cis_100: 90 })];
  it("returns empty for no hotspots", () => {
    expect(buildLayers([], "impact")).toEqual([]);
  });
  it("returns one base layer per mode", () => {
    expect(buildLayers(data, "impact")).toHaveLength(1);
    expect(buildLayers(data, "forecast")).toHaveLength(1);
    expect(buildLayers(data, "enforcement")).toHaveLength(1);
  });
  it("adds a plan highlight layer when plan is active", () => {
    expect(buildLayers(data, "impact", { active: true, k: 1 })).toHaveLength(2);
    expect(buildLayers(data, "impact", { active: false, k: 1 })).toHaveLength(1);
  });
});
