import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "../lib/store";
import WorklistTab from "../components/panes/WorklistTab";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return { cell_id: "a", lat: 12.9, lng: 77.6, volume: 908, cis_raw: 1, cis_100: 99,
    is_critical: true, priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0,
    repeat_share: 0, top_subtypes: [], risk_next_week: 0.5, weekly_forecast: 0,
    dow_profile: [], dow_counts: [], forecast_daily: [], anomaly_flag: false, anomaly_score: 0,
    enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "18th Main Road, Koramangala", area: "Koramangala",
    nearest_junction: "Sagar Theatre Junction", police_station: "Madiwala",
    context_tags: ["Market"], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "09:00–11:00", worst_day: "Friday", dominant_pattern: "Mostly light vehicles, high ticket count",
    vehicle_mix: [], repeat_offenders: [], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p };
}

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("WorklistTab", () => {
  it("renders rows as places (area, address+landmark, station, window) not raw cell_id", () => {
    render(<WorklistTab hotspots={[h({})]} />);
    expect(screen.getByText("Koramangala")).toBeTruthy();
    expect(screen.getByText(/18th Main Road/)).toBeTruthy();
    expect(screen.getByText(/Sagar Theatre Junction/)).toBeTruthy();
    expect(screen.getByText(/Madiwala/)).toBeTruthy();
    expect(screen.getByText(/09:00–11:00/)).toBeTruthy();
    expect(screen.queryByText("12.9_77.6")).toBeNull(); // never the bare cell id
  });

  it("clicking a row selects the cell", async () => {
    render(<WorklistTab hotspots={[h({ cell_id: "zz" })]} />);
    await userEvent.click(screen.getByRole("button", { name: /Koramangala/ }));
    expect(useStore.getState().selectedCellId).toBe("zz");
  });

  it("shows an empty state when nothing matches the filters", () => {
    useStore.setState({ stationFilter: "Nowhere" });
    render(<WorklistTab hotspots={[h({})]} />);
    expect(screen.getByText(/no hotspots/i)).toBeTruthy();
  });
});
