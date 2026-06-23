import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import StationsBarChart from "../components/overview/StationsBarChart";
import VehicleMixDonut from "../components/overview/VehicleMixDonut";
import type { Station } from "../lib/types";

const stations = Array.from({ length: 10 }, (_, i) => ({
  name: `S${i}`, total_impact: 1000 - i * 50, cis_100: 100 - i * 10, n_cells: 1, n_hotspots: 1, n_critical: 0,
  total_violations: 100, peak_hour: 9, top_hotspot_cell_ids: [],
})) as Station[];

describe("Overview charts", () => {
  it("StationsBarChart renders without throwing", () => {
    const { container } = render(
      <div style={{ width: 600, height: 300 }}><StationsBarChart stations={stations} /></div>
    );
    expect(container.querySelector('[aria-label="Busiest stations"]')).toBeTruthy();
  });
  it("VehicleMixDonut renders without throwing", () => {
    const { container } = render(
      <div style={{ width: 400, height: 300 }}>
        <VehicleMixDonut mix={{ SCOOTER: 38, CAR: 24, "MOTOR CYCLE": 16, "PASSENGER AUTO": 11 }} />
      </div>
    );
    expect(container.querySelector('[aria-label="Vehicle mix"]')).toBeTruthy();
  });
});
