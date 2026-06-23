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
    expect(s.planK).toBe(20);
    expect(s.selectedCellId).toBeNull();
    expect(s.teamRoutes).toEqual([]);
    expect(s.baselineMode).toBe(false);
  });

  it("setStation also switches the active tab back to hotspots", () => {
    useStore.getState().setTab("stations");
    useStore.getState().setStation("Madiwala");
    expect(useStore.getState().stationFilter).toBe("Madiwala");
    expect(useStore.getState().activeTab).toBe("hotspots");
  });

  it("selectCell clears on null", () => {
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

  it("supports patrol view", () => {
    useStore.getState().setView("patrol");
    expect(useStore.getState().view).toBe("patrol");
  });

  it("setTeamRoutes stores team routes", () => {
    const route: import("../lib/patrol").TeamRoute = {
      team: 0, color: [61, 183, 232, 220], stops: [], coords: [],
    };
    useStore.getState().setTeamRoutes([route]);
    expect(useStore.getState().teamRoutes).toEqual([route]);
  });

  it("setBaselineMode toggles baseline mode", () => {
    useStore.getState().setBaselineMode(true);
    expect(useStore.getState().baselineMode).toBe(true);
    useStore.getState().setBaselineMode(false);
    expect(useStore.getState().baselineMode).toBe(false);
  });
});
