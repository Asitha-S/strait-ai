import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "../lib/store";

describe("store — forecast view + selectedStation", () => {
  beforeEach(() => {
    useStore.setState({ view: "hotspots", selectedStation: null });
  });
  it("default view is still hotspots", () => {
    expect(useStore.getState().view).toBe("hotspots");
  });
  it("can switch to the forecast view", () => {
    useStore.getState().setView("forecast");
    expect(useStore.getState().view).toBe("forecast");
  });
  it("setSelectedStation sets and clears the station", () => {
    useStore.getState().setSelectedStation("Upparpet");
    expect(useStore.getState().selectedStation).toBe("Upparpet");
    useStore.getState().setSelectedStation(null);
    expect(useStore.getState().selectedStation).toBeNull();
  });
});
