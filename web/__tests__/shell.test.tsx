import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { useStore } from "../lib/store";
import AppShell from "../components/shell/AppShell";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));

const data = {
  hotspots: [], meta: { gap_divergence_ok: false, gap_rank_correlation: 0.9 },
  validation: {}, coverage: { curve: [] },
  kpis: { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10,
    date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} },
  timeseries: [], offenders: [],
  stations: [{ name: "Madiwala", total_impact: 9, n_hotspots: 2, n_critical: 1,
    total_violations: 300, peak_hour: 9, top_hotspot_cell_ids: [] }],
} as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("AppShell", () => {
  it("renders header pulse with the real date range and no benchmark text", () => {
    render(<AppShell data={data} />);
    expect(screen.getByText(/Nov 2023/i)).toBeTruthy();
    expect(screen.queryByText(/AUC/i)).toBeNull();
    expect(screen.queryByText(/baseline/i)).toBeNull();
  });

  it("renders the three regions: sidebar, working set, map", () => {
    render(<AppShell data={data} />);
    expect(screen.getByTestId("map")).toBeTruthy();
    expect(screen.getByRole("complementary")).toBeTruthy(); // sidebar
    expect(screen.getByRole("tablist")).toBeTruthy(); // middle-pane tabs
  });
});
