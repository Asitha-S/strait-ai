import { describe, it, expect } from "vitest";
import { recentMean, expectedFor, bandFor, movementDelta, sortByExpected, trendMarker, memberHotspots } from "../lib/forecast";
import type { StationForecast, StationWeekly, Hotspot } from "../lib/types";

const weekly = (name: string, counts: number[]): StationWeekly => ({
  name, weeks: counts.map((c, i) => ({ week: `2024-01-0${i + 1}`, count: c, impact: c * 2 })),
});
const fc = (name: string, ec: number, lo: number, hi: number, fallback = false): StationForecast => ({
  name, expected_count: ec, count_lo: lo, count_hi: hi,
  expected_impact: ec * 2, impact_lo: lo * 2, impact_hi: hi * 2, n_weeks: 20, fallback,
});

describe("forecast helpers", () => {
  it("recentMean averages the last n weeks of the chosen metric", () => {
    expect(recentMean(weekly("A", [10, 20, 30, 40]), "count", 2)).toBe(35);
    expect(recentMean(undefined, "count")).toBe(0);
  });
  it("expectedFor / bandFor select the metric's fields", () => {
    const r = fc("A", 100, 50, 200);
    expect(expectedFor(r, "count")).toBe(100);
    expect(expectedFor(r, "impact")).toBe(200);
    expect(bandFor(r, "count")).toEqual([50, 200]);
    expect(bandFor(r, "impact")).toEqual([100, 400]);
  });
  it("movementDelta is forecast vs recent mean, 0 when no base", () => {
    expect(movementDelta(fc("A", 120, 0, 0), weekly("A", [100, 100]), "count")).toBeCloseTo(0.2);
    expect(movementDelta(fc("A", 120, 0, 0), weekly("A", [0, 0]), "count")).toBe(0);
  });
  it("sortByExpected orders busiest-first", () => {
    const sorted = sortByExpected([fc("A", 10, 0, 0), fc("B", 99, 0, 0)], "count");
    expect(sorted.map((r) => r.name)).toEqual(["B", "A"]);
  });
  it("trendMarker reflects the delta dead-band and never claims a trend for fallback rows", () => {
    expect(trendMarker(fc("A", 130, 0, 0), weekly("A", [100, 100]), "count")).toBe("up");
    expect(trendMarker(fc("A", 70, 0, 0), weekly("A", [100, 100]), "count")).toBe("down");
    expect(trendMarker(fc("A", 103, 0, 0), weekly("A", [100, 100]), "count")).toBe("flat");
    expect(trendMarker(fc("A", 999, 0, 0, true), weekly("A", [100, 100]), "count")).toBe("flat");
  });
  it("memberHotspots filters by police_station and returns real coords", () => {
    const hs = [
      { cell_id: "1", police_station: "Upparpet", lat: 12.9, lng: 77.5 },
      { cell_id: "2", police_station: "Other", lat: 13.0, lng: 77.6 },
    ] as unknown as Hotspot[];
    const m = memberHotspots(hs, "Upparpet");
    expect(m).toHaveLength(1);
    expect(m[0].lat).toBe(12.9);
    expect(memberHotspots(hs, null)).toEqual([]);
  });
});
