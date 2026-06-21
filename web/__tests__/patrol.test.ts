import { describe, it, expect } from 'vitest';
import { topKCells, coverageAtK, headlineFor } from '../lib/patrol';
import type { Hotspot, Coverage } from '../lib/types';

describe('patrol', () => {
  const cells: Hotspot[] = (
    [
      { cell_id: 'a', priority: 0.9, cis_raw: 10 },
      { cell_id: 'b', priority: 0.5, cis_raw: 6 },
      { cell_id: 'c', priority: 0.1, cis_raw: 2 },
    ] satisfies Partial<Hotspot>[]
  ) as Hotspot[];

  const curve: Coverage = (
    {
      curve: [
        { k: 1, coverage: 0.3 },
        { k: 2, coverage: 0.55 },
        { k: 3, coverage: 0.7 },
      ],
      total_impact: 18,
    } satisfies Partial<Coverage>
  ) as Coverage;

  describe('topKCells', () => {
    it('should rank by priority descending and return top k', () => {
      expect(topKCells(cells, 2).map(c => c.cell_id)).toEqual(['a', 'b']);
    });

    it('should not mutate the input array', () => {
      const original = [...cells];
      topKCells(cells, 2);
      expect(cells).toEqual(original);
    });
  });

  describe('coverageAtK', () => {
    it('should read precomputed coverage at k=2', () => {
      expect(coverageAtK(curve, 2)).toBeCloseTo(0.55);
    });

    it('should clamp to last point when k is above the max', () => {
      expect(coverageAtK(curve, 99)).toBeCloseTo(0.7);
    });

    it('should return 0 when k is below the smallest curve k', () => {
      expect(coverageAtK(curve, 0)).toBe(0);
    });
  });

  describe('headlineFor', () => {
    it('should return k and coverage', () => {
      const result = headlineFor(curve, 2);
      expect(result.k).toBe(2);
      expect(result.coverage).toBeCloseTo(0.55);
    });
  });
});
