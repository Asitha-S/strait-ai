import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "../lib/store";
import StationsTab from "../components/panes/StationsTab";

const stations = [
  { name: "Madiwala", total_impact: 412, cis_100: 100, n_cells: 5, n_hotspots: 30, n_critical: 8, total_violations: 9000, peak_hour: 10, top_hotspot_cell_ids: ["a"] },
  { name: "Shivajinagar", total_impact: 388, cis_100: 80, n_cells: 4, n_hotspots: 22, n_critical: 6, total_violations: 7000, peak_hour: 18, top_hotspot_cell_ids: ["b"] },
];

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("StationsTab", () => {
  it("ranks stations by impact and shows counts", () => {
    render(<StationsTab stations={stations} />);
    const rows = screen.getAllByRole("button");
    expect(rows[0]).toHaveTextContent("Madiwala");
    expect(screen.getByText(/30 hotspots/i)).toBeTruthy();
  });
  it("clicking a station scopes the worklist to it", async () => {
    render(<StationsTab stations={stations} />);
    await userEvent.click(screen.getByRole("button", { name: /Shivajinagar/ }));
    expect(useStore.getState().stationFilter).toBe("Shivajinagar");
    expect(useStore.getState().activeTab).toBe("hotspots");
  });
});
