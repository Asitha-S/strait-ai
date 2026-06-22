import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import HotspotsToolbar from "../components/hotspots/HotspotsToolbar";
import type { AppData } from "../lib/types";

const data = { stations: [
  { name: "Banashankari", total_impact: 1, n_hotspots: 1, n_critical: 0, total_violations: 1, peak_hour: 9, top_hotspot_cell_ids: [] },
] } as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("HotspotsToolbar", () => {
  it("renders the relocated controls", () => {
    render(<HotspotsToolbar data={data} />);
    expect(screen.getByLabelText(/my station/i)).toBeTruthy();
    expect(screen.getByLabelText(/sort/i)).toBeTruthy();
    expect(screen.getByLabelText(/critical only/i)).toBeTruthy();
    expect(screen.getByLabelText(/repeat offenders only/i)).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: /map layers/i })).toBeTruthy();
  });

  it("drives the existing store setters", () => {
    render(<HotspotsToolbar data={data} />);
    fireEvent.click(screen.getByLabelText(/critical only/i));
    expect(useStore.getState().criticalOnly).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /forecast risk/i }));
    expect(useStore.getState().activeLayer).toBe("forecast");
  });

  it("hides itself in plan mode", () => {
    useStore.getState().enterPlan();
    const { container } = render(<HotspotsToolbar data={data} />);
    expect(container.firstChild).toBeNull();
  });
});
