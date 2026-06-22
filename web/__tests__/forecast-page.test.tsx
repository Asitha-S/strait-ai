import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/forecast/ForecastChart", () => ({ default: () => <div data-testid="chart" /> }));
vi.mock("../components/forecast/StationMap", () => ({ default: () => <div data-testid="map" /> }));

import ForecastPage from "../components/pages/ForecastPage";

const data = {
  hotspots: [],
  stationForecast: [
    { name: "Small", expected_count: 10, count_lo: 4, count_hi: 19, expected_impact: 10, impact_lo: 4, impact_hi: 19, n_weeks: 20, fallback: false },
    { name: "Big", expected_count: 900, count_lo: 360, count_hi: 1700, expected_impact: 900, impact_lo: 360, impact_hi: 1700, n_weeks: 20, fallback: false },
  ],
  stationWeekly: [
    { name: "Small", weeks: [{ week: "2024-01-01", count: 9, impact: 9 }] },
    { name: "Big", weeks: [{ week: "2024-01-01", count: 880, impact: 880 }] },
  ],
} as unknown as AppData;

describe("ForecastPage", () => {
  beforeEach(() => useStore.setState({ selectedStation: null }));

  it("renders the station list, chart, and map", () => {
    render(<ForecastPage data={data} />);
    expect(screen.getByRole("button", { name: /Big/ })).toBeTruthy();
    expect(screen.getByTestId("chart")).toBeTruthy();
    expect(screen.getByTestId("map")).toBeTruthy();
  });

  it("defaults the selection to the busiest station", () => {
    render(<ForecastPage data={data} />);
    expect(useStore.getState().selectedStation).toBe("Big");
  });
});
