import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import PatrolPlan from "../components/patrol/PatrolPlan";
import type { Hotspot, Coverage } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "a", lat: 0, lng: 0, volume: 1, cis_raw: 1, cis_100: 99, is_critical: true,
    priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0, repeat_share: 0, top_subtypes: [],
    risk_next_week: 0, weekly_forecast: 0, dow_profile: [], dow_counts: [], forecast_daily: [], anomaly_flag: false,
    anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "A Rd", area: "Area", nearest_junction: null, police_station: "Madiwala",
    context_tags: [], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "09:00–11:00", worst_day: "", dominant_pattern: "", vehicle_mix: [],
    repeat_offenders: [], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p,
  };
}

const coverage = {
  curve: [{ k: 1, coverage: 0.2 }, { k: 2, coverage: 0.35 }], total_impact: 1, n_cells: 2,
  curve_max_k: 2, curve_max_coverage: 0.35, curve_truncated: false,
  headline: { k: 2, coverage: 0.35, target: 0.5, k_for_target: 3 },
} as Coverage;

const initial = useStore.getState();
beforeEach(() => useStore.setState({ ...initial, planMode: true, planK: 2 }, true));

describe("Export roster controls", () => {
  it("renders Export PDF and WhatsApp actions in the patrol-plan header", () => {
    render(<PatrolPlan hotspots={[h({ cell_id: "a", priority: 9 })]} coverage={coverage} />);
    expect(screen.getByRole("button", { name: /export pdf/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /whatsapp/i })).toBeTruthy();
  });

  it("disables export when the scope has no stops", () => {
    render(<PatrolPlan hotspots={[]} coverage={coverage} />);
    const pdf = screen.getByRole("button", { name: /export pdf/i }) as HTMLButtonElement;
    const wa = screen.getByRole("button", { name: /whatsapp/i }) as HTMLButtonElement;
    expect(pdf.disabled).toBe(true);
    expect(wa.disabled).toBe(true);
  });
});
