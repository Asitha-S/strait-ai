import type { Hotspot, Coverage } from './types';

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
