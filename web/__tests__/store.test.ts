import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "../lib/store";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("store", () => {
  it("has operational defaults", () => {
    const s = useStore.getState();
    expect(s.activeTab).toBe("hotspots");
    expect(s.stationFilter).toBeNull();
    expect(s.sort).toBe("impact");
    expect(s.activeLayer).toBe("impact");
    expect(s.planMode).toBe(false);
    expect(s.planK).toBe(20);
    expect(s.selectedCellId).toBeNull();
  });

  it("setStation also switches the active tab back to hotspots", () => {
    useStore.getState().setTab("stations");
    useStore.getState().setStation("Madiwala");
    expect(useStore.getState().stationFilter).toBe("Madiwala");
    expect(useStore.getState().activeTab).toBe("hotspots");
  });

  it("enterPlan sets planMode true and selectCell clears on null", () => {
    useStore.getState().enterPlan();
    expect(useStore.getState().planMode).toBe(true);
    useStore.getState().selectCell("a");
    expect(useStore.getState().selectedCellId).toBe("a");
    useStore.getState().selectCell(null);
    expect(useStore.getState().selectedCellId).toBeNull();
  });

  it("toggles the main view, defaulting to hotspots", () => {
    expect(useStore.getState().view).toBe("hotspots");
    useStore.getState().setView("overview");
    expect(useStore.getState().view).toBe("overview");
  });
});
