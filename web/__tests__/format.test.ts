import { describe, it, expect } from "vitest";
import { placeLine } from "../lib/format";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "12.9_77.6", lat: 12.9, lng: 77.6, volume: 0, cis_raw: 0, cis_100: 0,
    is_critical: false, priority: 0, peak_share: 0, junction_share: 0,
    heavy_share: 0, repeat_share: 0, top_subtypes: [], risk_next_week: 0,
    weekly_forecast: 0, dow_profile: [], dow_counts: [], forecast_daily: [],
    anomaly_flag: false, anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0,
    gap_tier: "served", address: "", area: "", nearest_junction: null,
    police_station: "Madiwala", context_tags: [], hour_profile: [],
    day_profile: { weekday: 0, weekend: 0 }, best_window: "", worst_day: "",
    dominant_pattern: "", vehicle_mix: [], repeat_offenders: [],
    hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p,
  };
}

describe("placeLine", () => {
  it("prefers the street address, then appends the nearest junction", () => {
    expect(placeLine(h({ address: "18th Main Road", nearest_junction: "Sony Signal" }))).toBe(
      "18th Main Road · near Sony Signal",
    );
  });

  it("falls back to the area when the address is empty", () => {
    expect(placeLine(h({ address: "", area: "Koramangala" }))).toBe("Koramangala");
  });

  it("NEVER renders bare lat/lng — falls back to the owning station patch", () => {
    const line = placeLine(h({ address: "", area: "", police_station: "Madiwala" }));
    expect(line).toBe("Madiwala patrol area (approx.)");
    expect(line).not.toMatch(/12\.9/); // no raw coordinates
    expect(line).not.toMatch(/77\.6/);
  });

  it("falls back to a generic label when even the station is missing", () => {
    expect(placeLine(h({ address: "", area: "", police_station: "" }))).toBe("Unnamed location");
  });
});
