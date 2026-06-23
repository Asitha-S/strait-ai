import { describe, it, expect } from "vitest";
import { assembleAppData } from "../lib/data";

const base = {
  hotspots: [], meta: {}, validation: {}, coverage: {}, city_kpis: {},
  hotspot_timeseries: [], repeat_offenders: [], stations: [],
  station_forecast: [], station_weekly: [],
};

describe("assembleAppData — cluster artifacts", () => {
  it("maps cluster_meta into AppData", () => {
    const data = assembleAppData({
      ...base,
      cluster_meta: { n_clusters: 300, n_significant: 80, noise_share: 0.06,
                      n_noise_violations: 1, min_cluster_size: 30, min_samples: 5,
                      total_clustered_violations: 1 },
    });
    expect(data.clusterMeta.n_clusters).toBe(300);
    expect(data.clusterMeta.noise_share).toBeCloseTo(0.06);
  });
});
