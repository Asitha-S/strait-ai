import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import Dossier from "../components/dossier/Dossier";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return { cell_id: "a", lat: 12.981, lng: 77.61, volume: 908, cis_raw: 1, cis_100: 99,
    is_critical: true, priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0,
    repeat_share: 0, top_subtypes: ["NO PARKING", "WRONG PARKING"], risk_next_week: 0.91,
    weekly_forecast: 0, dow_profile: [], dow_counts: [], forecast_daily: [1, 2, 3, 4, 5, 6, 7],
    anomaly_flag: true, anomaly_score: 0.8, enforcement_count: 908, enforcement_gap: 0,
    gap_tier: "served", address: "18th Main Road, Koramangala", area: "Koramangala",
    nearest_junction: "Sagar Theatre Junction", police_station: "Madiwala",
    context_tags: ["Market", "Metro"], hour_profile: Array(24).fill(0).map((_, i) => (i === 9 ? 50 : 1)),
    day_profile: { weekday: 800, weekend: 108 }, best_window: "09:00–11:00", worst_day: "Friday",
    dominant_pattern: "Mostly light vehicles, high ticket count",
    vehicle_mix: [{ type: "SCOOTER", count: 500 }, { type: "CAR", count: 408 }],
    repeat_offenders: [{ vehicle_number: "FKN1", vehicle_type: "SUV", count: 12 }], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p };
}

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("Dossier", () => {
  it("renders nothing when no cell is selected", () => {
    const { container } = render(<Dossier hotspots={[h({})]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders all six blocks for the selected cell, no benchmark text", () => {
    useStore.setState({ selectedCellId: "a" });
    render(<Dossier hotspots={[h({})]} />);
    // 1 where
    expect(screen.getByText("Koramangala")).toBeTruthy();
    expect(screen.getByText(/18th Main Road/)).toBeTruthy();
    expect(screen.getByText(/Sagar Theatre Junction/)).toBeTruthy();
    expect(screen.getByText(/Madiwala/)).toBeTruthy();
    expect(screen.getByText(/12\.981/)).toBeTruthy(); // coordinates shown
    // 2 how bad / kind
    expect(screen.getByText(/99/)).toBeTruthy();
    expect(screen.getByText(/Mostly light vehicles/)).toBeTruthy();
    // 3 when
    expect(screen.getByText(/09:00–11:00/)).toBeTruthy();
    expect(screen.getByText(/Friday/)).toBeTruthy();
    // 4 what / vehicles
    expect(screen.getByText(/SCOOTER/)).toBeTruthy();
    // 5 who
    expect(screen.getByText("FKN1")).toBeTruthy();
    // 6 forecast
    expect(screen.getByText(/next week/i)).toBeTruthy();
    // no benchmark
    expect(screen.queryByText(/AUC/i)).toBeNull();
    expect(screen.queryByText(/baseline/i)).toBeNull();
  });
});
