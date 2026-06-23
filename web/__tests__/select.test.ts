import { describe, it, expect } from "vitest";
import { visibleHotspots, sortHotspots } from "../lib/select";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "x", lat: 0, lng: 0, volume: 0, cis_raw: 0, cis_100: 0,
    is_critical: false, priority: 0, peak_share: 0, junction_share: 0,
    heavy_share: 0, repeat_share: 0, top_subtypes: [], risk_next_week: 0,
    weekly_forecast: 0, dow_profile: [], dow_counts: [], forecast_daily: [], anomaly_flag: false,
    anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "", area: "", nearest_junction: null, police_station: "PS",
    context_tags: [], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "", worst_day: "", dominant_pattern: "", vehicle_mix: [],
    repeat_offenders: [], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p,
  };
}

describe("visibleHotspots", () => {
  it("filters by station, critical, and repeat offenders", () => {
    const data = [
      h({ cell_id: "a", police_station: "Madiwala", is_critical: true, repeat_offenders: [{ vehicle_number: "P", vehicle_type: "CAR", count: 3 }] }),
      h({ cell_id: "b", police_station: "Madiwala", is_critical: false }),
      h({ cell_id: "c", police_station: "Other", is_critical: true }),
    ];
    expect(visibleHotspots(data, { stationFilter: "Madiwala", criticalOnly: false, repeatOnly: false }).map((x) => x.cell_id)).toEqual(["a", "b"]);
    expect(visibleHotspots(data, { stationFilter: null, criticalOnly: true, repeatOnly: false }).map((x) => x.cell_id)).toEqual(["a", "c"]);
    expect(visibleHotspots(data, { stationFilter: null, criticalOnly: false, repeatOnly: true }).map((x) => x.cell_id)).toEqual(["a"]);
  });
});

describe("sortHotspots", () => {
  const data = [
    h({ cell_id: "a", cis_100: 10, volume: 5, risk_next_week: 0.1, anomaly_score: 0.9 }),
    h({ cell_id: "b", cis_100: 90, volume: 1, risk_next_week: 0.9, anomaly_score: 0.1 }),
  ];
  it("does not mutate and sorts by key", () => {
    const copy = [...data];
    expect(sortHotspots(data, "impact").map((x) => x.cell_id)).toEqual(["b", "a"]);
    expect(sortHotspots(data, "volume").map((x) => x.cell_id)).toEqual(["a", "b"]);
    expect(sortHotspots(data, "worsening").map((x) => x.cell_id)).toEqual(["a", "b"]);
    expect(sortHotspots(data, "forecast").map((x) => x.cell_id)).toEqual(["b", "a"]);
    expect(data).toEqual(copy);
  });
});
