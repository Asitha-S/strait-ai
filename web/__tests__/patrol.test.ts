import { describe, it, expect } from 'vitest';
import {
  topKCells, coverageAtK, headlineFor, routeCells, routeCoords, naiveCells,
  deriveTeamCount, teamRoutes, groupByStation, TEAM_COLORS,
} from '../lib/patrol';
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

  describe('routeCells', () => {
    const lineCells: Hotspot[] = [
      { cell_id: 'a', lat: 0, lng: 0, priority: 0.1 } as Hotspot,
      { cell_id: 'b', lat: 1, lng: 0, priority: 0.5 } as Hotspot,
      { cell_id: 'c', lat: 2, lng: 0, priority: 0.9 } as Hotspot,
    ];

    it('should order 3 cells in a line by nearest neighbor', () => {
      const result = routeCells(lineCells);
      expect(result.map(c => c.cell_id)).toEqual(['c', 'b', 'a']);
    });

    it('should return empty array for empty input', () => {
      expect(routeCells([])).toEqual([]);
    });

    it('should return single cell unchanged', () => {
      const result = routeCells([lineCells[0]]);
      expect(result.map(c => c.cell_id)).toEqual(['a']);
    });
  });

  describe('routeCoords', () => {
    const coordCells: Hotspot[] = [
      { lat: 12.97, lng: 77.59 } as Hotspot,
      { lat: 12.93, lng: 77.61 } as Hotspot,
    ];

    it('should extract [lng, lat] pairs', () => {
      expect(routeCoords(coordCells)).toEqual([[77.59, 12.97], [77.61, 12.93]]);
    });

    it('should return empty for empty input', () => {
      expect(routeCoords([])).toEqual([]);
    });
  });

  describe('naiveCells', () => {
    const volCells: Hotspot[] = [
      { cell_id: 'a', volume: 30 } as Hotspot,
      { cell_id: 'b', volume: 10 } as Hotspot,
      { cell_id: 'c', volume: 20 } as Hotspot,
    ];

    it('should sort by volume descending and return top k', () => {
      expect(naiveCells(volCells, 2).map(c => c.cell_id)).toEqual(['a', 'c']);
    });

    it('should not mutate input', () => {
      const orig = volCells.map(c => ({ ...c }));
      naiveCells(volCells, 2);
      expect(volCells.map(c => c.volume)).toEqual(orig.map(c => c.volume));
    });
  });

  describe('deriveTeamCount', () => {
    it('should return 1 for k <= 6', () => {
      expect(deriveTeamCount(3)).toBe(1);
      expect(deriveTeamCount(6)).toBe(1);
    });

    it('should return 2 for k <= 10', () => {
      expect(deriveTeamCount(8)).toBe(2);
      expect(deriveTeamCount(10)).toBe(2);
    });

    it('should return 3 for k <= 16', () => {
      expect(deriveTeamCount(12)).toBe(3);
      expect(deriveTeamCount(16)).toBe(3);
    });

    it('should return 4 for k > 16', () => {
      expect(deriveTeamCount(20)).toBe(4);
      expect(deriveTeamCount(100)).toBe(4);
    });
  });

  describe('teamRoutes', () => {
    const routeCellsData: Hotspot[] = [
      { cell_id: 'a', lat: 12.97, lng: 77.59, priority: 0.9 } as Hotspot,
      { cell_id: 'b', lat: 12.93, lng: 77.61, priority: 0.5 } as Hotspot,
      { cell_id: 'c', lat: 12.95, lng: 77.62, priority: 0.3 } as Hotspot,
    ];

    it('should split into 2 teams and assign all cells', () => {
      const routes = teamRoutes(routeCellsData, 2);
      const allIds = routes.flatMap(r => r.stops.map(c => c.cell_id)).sort();
      expect(allIds).toEqual(['a', 'b', 'c']);
    });

    it('should assign coords to each team', () => {
      const routes = teamRoutes(routeCellsData, 2);
      for (const route of routes) {
        expect(route.coords.length).toBeGreaterThan(0);
        expect(route.coords[0]).toEqual([route.stops[0].lng, route.stops[0].lat]);
      }
    });

    it('should return single team when nTeams=1', () => {
      const routes = teamRoutes(routeCellsData, 1);
      expect(routes.length).toBe(1);
      expect(routes[0].stops.map(c => c.cell_id).sort()).toEqual(['a', 'b', 'c']);
    });

    it('should assign team colors', () => {
      const routes = teamRoutes(routeCellsData, 2);
      for (const route of routes) {
        expect(TEAM_COLORS).toContainEqual(route.color);
      }
    });
  });

  describe('groupByStation', () => {
    const stationCells: Hotspot[] = [
      { cell_id: 'a', police_station: 'Station A', cis_100: 80 } as Hotspot,
      { cell_id: 'b', police_station: 'Station B', cis_100: 90 } as Hotspot,
      { cell_id: 'c', police_station: 'Station A', cis_100: 70 } as Hotspot,
    ];

    it('should group by police_station', () => {
      const groups = groupByStation(stationCells);
      const stationNames = groups.map(g => g.station).sort();
      expect(stationNames).toEqual(['Station A', 'Station B']);
    });

    it('should sort groups by highest CIS descending', () => {
      const groups = groupByStation(stationCells);
      expect(groups[0].station).toBe('Station B');
      expect(groups[1].station).toBe('Station A');
    });

    it('should sort cells within group by CIS descending', () => {
      const groups = groupByStation(stationCells);
      const groupA = groups.find(g => g.station === 'Station A')!;
      expect(groupA.cells.map(c => c.cell_id)).toEqual(['a', 'c']);
    });
  });
});
