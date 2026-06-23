import type { Hotspot, Coverage } from './types';
import { kMeans } from "./kmeans";
import type { RGBA } from "./design/tokens";

/**
 * topKCells: Rank cells by priority descending and return the top k.
 * Does NOT mutate the input array.
 */
export function topKCells(cells: Hotspot[], k: number): Hotspot[] {
  return cells
    .slice() // copy to avoid mutation
    .sort((a, b) => b.priority - a.priority) // descending by priority
    .slice(0, k);
}

/**
 * coverageAtK: Read precomputed coverage from the curve at k.
 * - If k is below the smallest curve k (e.g., k=0), return 0.
 * - If k is above the largest curve k, clamp to the last point's coverage.
 * - Otherwise, find the curve point with the largest k <= K and return its coverage.
 */
export function coverageAtK(curve: Coverage, k: number): number {
  if (k < 1) {
    return 0;
  }

  const curveData = curve.curve;
  if (curveData.length === 0) {
    return 0;
  }

  // Find the curve point with the largest k <= K
  let result = curveData[0].coverage; // fallback to first if k < first point k
  for (const point of curveData) {
    if (point.k <= k) {
      result = point.coverage;
    } else {
      break; // curve is sorted, so we can stop here
    }
  }
  return result;
}

/**
 * headlineFor: Return the headline object with k and coverage.
 */
export function headlineFor(
  coverage: Coverage,
  k: number
): { k: number; coverage: number } {
  return {
    k,
    coverage: coverageAtK(coverage, k),
  };
}

export interface TeamRoute {
  team: number;
  color: RGBA;
  stops: Hotspot[];
  coords: [number, number][];
}

export type RosterStation = { station: string; cells: Hotspot[] };

export const TEAM_COLORS: RGBA[] = [
  [61, 183, 232, 220],
  [242, 86, 61, 220],
  [111, 174, 61, 220],
  [217, 165, 59, 220],
];

function sqDist(a: Hotspot, b: Hotspot): number {
  const dlat = a.lat - b.lat;
  const dlng = a.lng - b.lng;
  return dlat * dlat + dlng * dlng;
}

export function routeCells(cells: Hotspot[]): Hotspot[] {
  if (cells.length === 0) return [];
  const remaining = cells.slice();
  remaining.sort((a, b) => b.priority - a.priority);
  const ordered: Hotspot[] = [remaining.shift()!];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let closestIdx = 0;
    let closestDist = sqDist(last, remaining[0]);
    for (let i = 1; i < remaining.length; i++) {
      const d = sqDist(last, remaining[i]);
      if (d < closestDist) {
        closestDist = d;
        closestIdx = i;
      }
    }
    ordered.push(remaining.splice(closestIdx, 1)[0]);
  }
  return ordered;
}

export function routeCoords(cells: Hotspot[]): [number, number][] {
  return cells.map(c => [c.lng, c.lat]);
}

export function naiveCells(cells: Hotspot[], k: number): Hotspot[] {
  return cells.slice().sort((a, b) => b.volume - a.volume).slice(0, k);
}

export function deriveTeamCount(k: number): number {
  if (k <= 6) return 1;
  if (k <= 10) return 2;
  if (k <= 16) return 3;
  return 4;
}

export function teamRoutes(cells: Hotspot[], nTeams: number): TeamRoute[] {
  if (cells.length <= 2 || nTeams <= 1) {
    const ordered = routeCells(cells);
    return [{
      team: 0,
      color: TEAM_COLORS[0],
      stops: ordered,
      coords: routeCoords(ordered),
    }];
  }

  const assignments = kMeans(cells, nTeams);
  const groups: Hotspot[][] = Array.from({ length: nTeams }, () => []);
  for (let i = 0; i < cells.length; i++) {
    groups[assignments[i]].push(cells[i]);
  }

  const routes: TeamRoute[] = [];
  for (let t = 0; t < nTeams; t++) {
    if (groups[t].length === 0) continue;
    const ordered = routeCells(groups[t]);
    routes.push({
      team: t,
      color: TEAM_COLORS[t % TEAM_COLORS.length],
      stops: ordered,
      coords: routeCoords(ordered),
    });
  }

  routes.sort((a, b) => {
    const aMax = Math.max(...a.stops.map(c => c.priority));
    const bMax = Math.max(...b.stops.map(c => c.priority));
    return bMax - aMax;
  });

  return routes;
}

export function groupByStation(cells: Hotspot[]): RosterStation[] {
  const groups = new Map<string, Hotspot[]>();
  for (const cell of cells) {
    const station = cell.police_station;
    if (!groups.has(station)) groups.set(station, []);
    groups.get(station)!.push(cell);
  }

  return Array.from(groups.entries())
    .map(([station, cells]) => ({
      station,
      cells: cells.slice().sort((a, b) => b.cis_100 - a.cis_100),
    }))
    .sort((a, b) => {
      const aMax = Math.max(...a.cells.map(c => c.cis_100));
      const bMax = Math.max(...b.cells.map(c => c.cis_100));
      return bMax - aMax;
    });
}
