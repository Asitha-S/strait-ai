import { describe, it, expect } from "vitest";
import { assembleAppData } from "../lib/data";

const base = {
  hotspots: [], meta: {}, validation: {}, coverage: {}, city_kpis: {},
  hotspot_timeseries: [], repeat_offenders: [], stations: [],
  station_forecast: [], station_weekly: [],
  cluster_meta: { n_clusters: 300, n_significant: 80, noise_share: 0.06, n_noise_violations: 1, min_cluster_size: 30, min_samples: 5, total_clustered_violations: 1 },
};

describe("assembleAppData — station forecast artifacts", () => {
  it("maps station_forecast and station_weekly into AppData", () => {
    const data = assembleAppData({
      ...base,
      station_forecast: [{ name: "Upparpet", expected_count: 1304.8, count_lo: 495.7, count_hi: 2539.3, expected_impact: 2208.2, impact_lo: 848.3, impact_hi: 4332.5, n_weeks: 21, fallback: false }],
      station_weekly: [{ name: "Upparpet", weeks: [{ week: "2023-11-06", count: 37, impact: 37.7 }] }],
    });
    expect(data.stationForecast).toHaveLength(1);
    expect(data.stationForecast[0].name).toBe("Upparpet");
    expect(data.stationWeekly[0].weeks[0].count).toBe(37);
  });
});
