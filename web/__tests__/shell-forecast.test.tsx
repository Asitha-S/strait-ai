import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));
vi.mock("../components/pages/OverviewPage", () => ({ default: () => <div data-testid="overview" /> }));
vi.mock("../components/pages/HotspotsPage", () => ({ default: () => <div data-testid="hotspots" /> }));
vi.mock("../components/pages/ForecastPage", () => ({ default: () => <div data-testid="forecast" /> }));

import AppShell from "../components/shell/AppShell";

const data = {
  hotspots: [],
  meta: {},
  kpis: {
    total_violations: 298450,
    n_critical_hotspots: 12,
    peak_hour: 9,
    date_start: "2023-11-01",
    date_end: "2024-04-30",
  },
  stations: [],
} as unknown as AppData;

describe("AppShell — forecast", () => {
  beforeEach(() => useStore.setState({ view: "hotspots" }));

  it("has a Forecast nav item that switches to the forecast page", async () => {
    render(<AppShell data={data} />);
    await userEvent.click(screen.getByRole("button", { name: "Forecast" }));
    expect(useStore.getState().view).toBe("forecast");
    expect(screen.getByTestId("forecast")).toBeTruthy();
  });
});
