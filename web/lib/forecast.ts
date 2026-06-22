import type { StationForecast, StationWeekly, Hotspot } from "./types";

export type Metric = "count" | "impact";

function valueOf(p: { count: number; impact: number }, metric: Metric): number {
  return metric === "count" ? p.count : p.impact;
}

/** Average of the station's own last `n` weekly values for the chosen metric. */
export function recentMean(weekly: StationWeekly | undefined, metric: Metric, n = 4): number {
  if (!weekly || weekly.weeks.length === 0) return 0;
  const tail = weekly.weeks.slice(-n);
  const sum = tail.reduce((acc, w) => acc + valueOf(w, metric), 0);
  return sum / tail.length;
}

export function expectedFor(row: StationForecast, metric: Metric): number {
  return metric === "count" ? row.expected_count : row.expected_impact;
}

export function bandFor(row: StationForecast, metric: Metric): [number, number] {
  return metric === "count" ? [row.count_lo, row.count_hi] : [row.impact_lo, row.impact_hi];
}

/** Real, computed trend: (forecast expected − recent mean) / recent mean. 0 when no base. */
export function movementDelta(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): number {
  const base = recentMean(weekly, metric);
  if (base <= 0) return 0;
  return (expectedFor(row, metric) - base) / base;
}

/** Order stations by next-week expected value, busiest first. */
export function sortByExpected(rows: StationForecast[], metric: Metric): StationForecast[] {
  return [...rows].sort((a, b) => expectedFor(b, metric) - expectedFor(a, metric));
}

const TREND_DEAD_BAND = 0.05; // ±5% counts as flat — avoids the parked "near-zero noise = rising" bug

/** ↑/→/↓ from the real delta. Fallback (base-rate) stations make NO trend claim. */
export function trendMarker(row: StationForecast, weekly: StationWeekly | undefined, metric: Metric): "up" | "flat" | "down" {
  if (row.fallback) return "flat";
  const d = movementDelta(row, weekly, metric);
  if (d > TREND_DEAD_BAND) return "up";
  if (d < -TREND_DEAD_BAND) return "down";
  return "flat";
}

/** Real member hotspots for a station (real coords); empty when no station selected. */
export function memberHotspots(hotspots: Hotspot[], stationName: string | null): Hotspot[] {
  if (!stationName) return [];
  return hotspots.filter((h) => h.police_station === stationName);
}
