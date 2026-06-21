import type { Hotspot } from "./types";
import type { SortKey } from "./store";

export interface VisibleFilters {
  stationFilter: string | null;
  criticalOnly: boolean;
  repeatOnly: boolean;
}

export function visibleHotspots(hotspots: Hotspot[], f: VisibleFilters): Hotspot[] {
  return hotspots.filter((h) => {
    if (f.stationFilter && h.police_station !== f.stationFilter) return false;
    if (f.criticalOnly && !h.is_critical) return false;
    if (f.repeatOnly && h.repeat_offenders.length === 0) return false;
    return true;
  });
}

const KEY: Record<SortKey, (h: Hotspot) => number> = {
  impact: (h) => h.cis_100,
  volume: (h) => h.volume,
  worsening: (h) => h.anomaly_score,
  forecast: (h) => h.risk_next_week,
};

export function sortHotspots(hotspots: Hotspot[], sort: SortKey): Hotspot[] {
  const f = KEY[sort];
  return hotspots.slice().sort((a, b) => f(b) - f(a));
}
