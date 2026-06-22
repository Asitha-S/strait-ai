import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import KpiRow from "../components/overview/KpiRow";
import HotspotCards from "../components/overview/HotspotCards";
import type { CityKpis, Hotspot } from "../lib/types";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const kpis = { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10,
  date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} } as CityKpis;

const hotspots = [
  { cell_id: "a", cis_100: 98, area: "Koramangala", address: "", nearest_junction: null, police_station: "X" },
  { cell_id: "b", cis_100: 95, area: "HSR Layout", address: "", nearest_junction: null, police_station: "X" },
] as unknown as Hotspot[];

describe("KpiRow", () => {
  it("shows the real KPI numbers and no growth/accuracy stat", () => {
    render(<KpiRow kpis={kpis} stationCount={54} />);
    expect(screen.getByText(/248,371/)).toBeTruthy();
    expect(screen.getByText(/1,480/)).toBeTruthy();
    expect(screen.getByText(/54/)).toBeTruthy();
    expect(screen.queryByText(/accuracy|live data|%|AUC/i)).toBeNull();
  });
});

describe("HotspotCards", () => {
  it("lists place-named cards and a click jumps into the Hotspots page with the cell selected", () => {
    render(<HotspotCards hotspots={hotspots} />);
    const card = screen.getByRole("button", { name: /Koramangala/ });
    fireEvent.click(card);
    expect(useStore.getState().view).toBe("hotspots");
    expect(useStore.getState().selectedCellId).toBe("a");
  });
});
