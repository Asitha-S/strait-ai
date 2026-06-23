import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import DailyBriefing from "../components/panes/DailyBriefing";
import type { AppData, Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "a", lat: 0, lng: 0, volume: 1, cis_raw: 1, cis_100: 50, is_critical: true,
    priority: 9, peak_share: 0, junction_share: 0, heavy_share: 0, repeat_share: 0, top_subtypes: [],
    risk_next_week: 0, weekly_forecast: 0, dow_profile: [], dow_counts: [], forecast_daily: [],
    anomaly_flag: false, anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "Rd", area: "Shivaji Nagar", nearest_junction: null, police_station: "Madiwala",
    context_tags: [], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "08:00–10:00", worst_day: "", dominant_pattern: "", vehicle_mix: [],
    repeat_offenders: [], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p,
  };
}

const data = {
  hotspots: [h({})],
  stations: [{ name: "Madiwala", total_impact: 0, cis_100: 0, n_cells: 0, n_hotspots: 1, n_critical: 1, total_violations: 0, peak_hour: 9, top_hotspot_cell_ids: [] }],
  kpis: { total_violations: 0, n_critical_hotspots: 1, peak_hour: 10, date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} },
  coverage: { curve: [], total_impact: 0, n_cells: 0, curve_max_k: 0, curve_max_coverage: 0, curve_truncated: false, headline: { k: 20, coverage: 0.38, target: 0.5, k_for_target: 40 } },
  meta: {} as AppData["meta"], validation: {} as AppData["validation"], timeseries: [], offenders: [], stationForecast: [], stationWeekly: [], clusterMeta: { n_clusters: 0, n_significant: 0, n_noise_violations: 0, noise_share: 0, min_cluster_size: 0, min_samples: 0, total_clustered_violations: 0 },
} as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState({ ...initial }, true)); // default scope: All Bengaluru

describe("DailyBriefing", () => {
  it("renders the briefing for the current scope and can hide it", () => {
    render(<DailyBriefing data={data} />);
    expect(screen.getByText(/Briefing/)).toBeTruthy();
    expect(screen.getByText(/busiest around/)).toBeTruthy(); // summary line (scope appears twice)
    expect(screen.getByText(/Recommend/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /hide/i }));
    expect(screen.queryByText(/Recommend/)).toBeNull(); // body collapsed
  });
});
