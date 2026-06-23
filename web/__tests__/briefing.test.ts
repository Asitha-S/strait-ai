import { describe, it, expect } from "vitest";
import { buildBriefing } from "../lib/briefing";
import type { AppData, Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "a", lat: 0, lng: 0, volume: 1, cis_raw: 1, cis_100: 50, is_critical: false,
    priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0, repeat_share: 0, top_subtypes: [],
    risk_next_week: 0, weekly_forecast: 0, dow_profile: [], dow_counts: [], forecast_daily: [],
    anomaly_flag: false, anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "Rd", area: "Area", nearest_junction: null, police_station: "Madiwala",
    context_tags: [], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "09:00–11:00", worst_day: "", dominant_pattern: "", vehicle_mix: [],
    repeat_offenders: [], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p,
  };
}

function appData(hotspots: Hotspot[]): AppData {
  return {
    hotspots,
    stations: [{ name: "Madiwala", total_impact: 0, cis_100: 0, n_cells: 0, n_hotspots: hotspots.length, n_critical: 0, total_violations: 0, peak_hour: 9, top_hotspot_cell_ids: [] }],
    kpis: { total_violations: 0, n_critical_hotspots: 0, peak_hour: 10, date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} },
    coverage: { curve: [], total_impact: 0, n_cells: 0, curve_max_k: 0, curve_max_coverage: 0, curve_truncated: false, headline: { k: 20, coverage: 0.38, target: 0.5, k_for_target: 40 } },
    meta: {} as AppData["meta"], validation: {} as AppData["validation"], timeseries: [], offenders: [], stationForecast: [], stationWeekly: [], clusterMeta: { n_clusters: 0, n_significant: 0, n_noise_violations: 0, noise_share: 0, min_cluster_size: 0, min_samples: 0, total_clustered_violations: 0 },
  } as AppData;
}

const cells = [
  h({ cell_id: "a", area: "Shivaji Nagar", is_critical: true, priority: 9, best_window: "08:00–10:00", risk_next_week: 0.9, repeat_offenders: [{ vehicle_number: "KA01", vehicle_type: "CAR", count: 8 }] }),
  h({ cell_id: "b", area: "Koramangala", is_critical: false, priority: 3, best_window: "18:00–20:00", anomaly_flag: true, anomaly_score: 2, risk_next_week: 0.5, repeat_offenders: [{ vehicle_number: "KA01", vehicle_type: "CAR", count: 4 }] }),
];

describe("buildBriefing", () => {
  it("citywide: summarises criticals, heating, top stops, repeat plate + coverage recommendation", () => {
    const b = buildBriefing(appData(cells), null);
    expect(b.scope).toBe("All Bengaluru");
    expect(b.summary).toContain("2 hotspots");
    expect(b.summary).toContain("1 critical");
    expect(b.summary).toContain("10:00"); // citywide peak hour
    const hl = b.highlights.join(" ");
    expect(hl).toContain("Koramangala"); // heating up (anomaly)
    expect(hl).toContain("Shivaji Nagar (08:00–10:00)"); // top stop + window
    expect(hl).toContain("KA01"); // repeat plate
    expect(hl).toContain("12 tickets"); // 8 + 4 aggregated across cells
    expect(b.recommendation).toContain("20 patrols");
    expect(b.recommendation).toContain("38%");
  });

  it("station scope: station peak + a station recommendation, never the citywide %", () => {
    const b = buildBriefing(appData(cells), "Madiwala");
    expect(b.scope).toBe("Madiwala");
    expect(b.summary).toContain("09:00"); // station peak_hour, not city peak
    expect(b.recommendation).toContain("Start at Shivaji Nagar");
    expect(b.recommendation).not.toContain("citywide");
  });

  it("stays honest — no congestion-reduction / causal language", () => {
    const b = buildBriefing(appData(cells), null);
    const all = [b.summary, ...b.highlights, b.recommendation].join(" ").toLowerCase();
    expect(all).not.toContain("reduce");
    expect(all).not.toContain("congestion drops");
    expect(all).not.toContain("prevent");
  });

  it("empty scope returns a graceful message", () => {
    const b = buildBriefing(appData(cells), "Indiranagar");
    expect(b.summary).toContain("No hotspots in scope");
    expect(b.highlights).toHaveLength(0);
  });
});
