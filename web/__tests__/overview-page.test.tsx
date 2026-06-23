import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/overview/HourlyTrendChart", () => ({ default: () => <div data-testid="hourly" /> }));
vi.mock("../components/overview/StationsBarChart", () => ({ default: () => <div data-testid="stations" /> }));
vi.mock("../components/overview/VehicleMixDonut", () => ({ default: () => <div data-testid="vehicle" /> }));

import OverviewPage from "../components/pages/OverviewPage";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const data = {
  hotspots: [{ cell_id: "a", cis_100: 98, area: "Koramangala", address: "", nearest_junction: null, police_station: "X", is_critical: false, priority: 50, anomaly_flag: false, anomaly_score: 0, risk_next_week: 0.2, best_window: "10-11am", repeat_offenders: [] }],
  stations: [{ name: "Upparpet", total_impact: 50000, n_hotspots: 9, n_critical: 2, total_violations: 9000, peak_hour: 10, top_hotspot_cell_ids: [] }],
  kpis: { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10, date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: { SCOOTER: 38 } },
  validation: { temporal: { hour_curve: Array(24).fill(10), peak_hour: 10, peaks_at_commute: true, hour_curve_weekday: Array(24).fill(10), hour_curve_weekend: Array(24).fill(5) } },
  coverage: { headline: { k: 5, coverage: 0.75 } },
  meta: { run_time: "2024-04-08T10:00:00Z", model_version: "1.0" },
  timeseries: [],
  offenders: [],
} as unknown as AppData;

describe("OverviewPage", () => {
  it("renders the real period, KPIs, all three charts, and no model-quality stat", () => {
    render(<OverviewPage data={data} />);
    expect(screen.getByText(/Nov 2023/i)).toBeTruthy();
    expect(screen.getByText(/248,371/)).toBeTruthy();
    expect(screen.getByTestId("hourly")).toBeTruthy();
    expect(screen.getByTestId("stations")).toBeTruthy();
    expect(screen.getByTestId("vehicle")).toBeTruthy();
    expect(screen.queryByText(/AUC|accuracy|live data/i)).toBeNull();
  });
});
