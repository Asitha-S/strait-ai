# Patrol Route Arcs & Naive Baseline Implementation Plan

> **For agentic workers:** Use executing-plans or subagent-driven-development to implement this plan task-by-task.

**Goal:** Upgrade the patrol plan from a text list to an interactive visual route on the map with nearest-neighbor ordering, team grouping via k-means, and a naive-baseline comparison toggle.

**Architecture:** Add nearest-neighbor routing and k-means team clustering to `lib/patrol.ts`, store the team routes in the zustand store, add deck.gl `PathLayer`s per team (one color each) that draw route polylines on the map, and add a baseline toggle in the PatrolPlan sidebar that switches between AI-priority and raw-volume ordering.

**Tech Stack:** deck.gl PathLayer, zustand, TypeScript, vitest

---

### Task 1: Add nearest-neighbor routing to patrol.ts

**Files:**
- Modify: `web/lib/patrol.ts`
- Test: `web/__tests__/patrol.test.ts`

**Interfaces:**
- `routeCells(cells: Hotspot[]): Hotspot[]` — order cells by nearest-neighbor starting from the highest-priority cell. Greedy: pick the closest unvisited cell at each step using Euclidean distance on (lat, lng).
- `routeCoords(cells: Hotspot[]): [number, number][]` — extract `[lng, lat]` pairs from an ordered cell array.

- [ ] **Step 1: Write the failing test**

Append to `web/__tests__/patrol.test.ts`:
```ts
import { routeCells, routeCoords } from '../lib/patrol';

describe('routeCells', () => {
  const pts: Hotspot[] = ([
    { cell_id: 'west',  priority: 0.9, lat: 12.97, lng: 77.58 },
    { cell_id: 'mid',   priority: 0.5, lat: 12.97, lng: 77.60 },
    { cell_id: 'east',  priority: 0.1, lat: 12.97, lng: 77.62 },
  ] satisfies Partial<Hotspot>[]) as Hotspot[];

  it('starts with highest priority and snakes by proximity', () => {
    const ordered = routeCells(pts);
    expect(ordered.map(c => c.cell_id)).toEqual(['west', 'mid', 'east']);
  });

  it('returns empty for empty input', () => {
    expect(routeCells([])).toEqual([]);
  });

  it('returns single cell as-is', () => {
    expect(routeCells([pts[0]]).map(c => c.cell_id)).toEqual(['west']);
  });
});

describe('routeCoords', () => {
  it('extracts [lng, lat] pairs in order', () => {
    const pts: Hotspot[] = ([
      { cell_id: 'a', lat: 12.97, lng: 77.59 },
      { cell_id: 'b', lat: 12.98, lng: 77.60 },
    ] satisfies Partial<Hotspot>[]) as Hotspot[];
    expect(routeCoords(pts)).toEqual([[77.59, 12.97], [77.60, 12.98]]);
  });

  it('returns empty for empty input', () => {
    expect(routeCoords([])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/patrol.test.ts`
Expected: FAIL — `routeCells` / `routeCoords` not defined.

- [ ] **Step 3: Write minimal implementation**

Append to `web/lib/patrol.ts`:
```ts
function sqDist(a: Hotspot, b: Hotspot): number {
  const dlat = a.lat - b.lat;
  const dlng = a.lng - b.lng;
  return dlat * dlat + dlng * dlng;
}

export function routeCells(cells: Hotspot[]): Hotspot[] {
  if (cells.length <= 1) return cells.slice();
  const sorted = cells.slice().sort((a, b) => b.priority - a.priority);
  const result: Hotspot[] = [sorted[0]];
  const remaining = sorted.slice(1);
  while (remaining.length > 0) {
    const last = result[result.length - 1];
    let closestIdx = 0;
    let closestDist = sqDist(last, remaining[0]);
    for (let i = 1; i < remaining.length; i++) {
      const d = sqDist(last, remaining[i]);
      if (d < closestDist) {
        closestDist = d;
        closestIdx = i;
      }
    }
    result.push(remaining[closestIdx]);
    remaining.splice(closestIdx, 1);
  }
  return result;
}

export function routeCoords(cells: Hotspot[]): [number, number][] {
  return cells.map(c => [c.lng, c.lat]);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/patrol.test.ts`
Expected: PASS (all existing + new tests).

- [ ] **Step 5: Commit**

```bash
git add web/lib/patrol.ts web/__tests__/patrol.test.ts
git commit -m "feat(patrol): nearest-neighbor route ordering + routeCoords"
```

---

### Task 2: Add naive baseline (volume-sorted) selection

**Files:**
- Modify: `web/lib/patrol.ts`
- Test: `web/__tests__/patrol.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
describe('naiveCells', () => {
  it('sorts by volume descending and returns top k', () => {
    const cells: Hotspot[] = ([
      { cell_id: 'a', volume: 100 },
      { cell_id: 'b', volume: 300 },
      { cell_id: 'c', volume: 50 },
    ] satisfies Partial<Hotspot>[]) as Hotspot[];
    expect(naiveCells(cells, 2).map(c => c.cell_id)).toEqual(['b', 'a']);
  });

  it('does not mutate the input array', () => {
    const cells: Hotspot[] = ([
      { cell_id: 'a', volume: 100 },
      { cell_id: 'b', volume: 200 },
    ] satisfies Partial<Hotspot>[]) as Hotspot[];
    const original = cells.slice();
    naiveCells(cells, 1);
    expect(cells).toEqual(original);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/patrol.test.ts`
Expected: FAIL — `naiveCells` not defined.

- [ ] **Step 3: Write implementation**

```ts
export function naiveCells(cells: Hotspot[], k: number): Hotspot[] {
  return cells
    .slice()
    .sort((a, b) => b.volume - a.volume)
    .slice(0, k);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/patrol.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/patrol.ts web/__tests__/patrol.test.ts
git commit -m "feat(patrol): naiveCells for volume-based baseline comparison"
```

---

### Task 3: k-means team clustering

**Files:**
- Modify: `web/lib/patrol.ts`
- Create: `web/lib/kmeans.ts`
- Test: `web/__tests__/patrol.test.ts`

**Interfaces:**
- `kMeans(points: { lat: number; lng: number }[], k: number, maxIter?: number): number[]` — returns a cluster index per point. Simple Euclidean k-means, deterministically seeded from the bounding-box spread.
- `teamRoutes(cells: Hotspot[], nTeams: number): TeamRoute[]` — assigns cells to teams via k-means, orders each team's stops by nearest-neighbor, assigns colors from a palette.
- `deriveTeamCount(k: number): number` — determines number of teams from total stops.
- `TEAM_COLORS: RGBA[]` — exported color palette.
- `TeamRoute` type exported.

- [ ] **Step 1: Write the failing test**

Append to `web/__tests__/patrol.test.ts`:
```ts
import { teamRoutes, deriveTeamCount, type TeamRoute } from '../lib/patrol';

describe('deriveTeamCount', () => {
  it('returns 1 for small k', () => { expect(deriveTeamCount(3)).toBe(1); });
  it('returns 2 for k=8', () => { expect(deriveTeamCount(8)).toBe(2); });
  it('returns 4 for k=20', () => { expect(deriveTeamCount(20)).toBe(4); });
  it('caps at 4', () => { expect(deriveTeamCount(50)).toBe(4); });
});

describe('teamRoutes', () => {
  const cells: Hotspot[] = ([
    // Cluster A (north-west)
    { cell_id: 'a', priority: 0.9, lat: 13.00, lng: 77.58 },
    { cell_id: 'b', priority: 0.8, lat: 13.01, lng: 77.59 },
    // Cluster B (south-east)
    { cell_id: 'c', priority: 0.7, lat: 12.93, lng: 77.63 },
    { cell_id: 'd', priority: 0.6, lat: 12.94, lng: 77.64 },
  ] satisfies Partial<Hotspot>[]) as Hotspot[];

  it('splits into 2 teams and assigns all cells', () => {
    const routes = teamRoutes(cells, 2);
    expect(routes).toHaveLength(2);
    const allIds = routes.flatMap(r => r.stops.map(c => c.cell_id)).sort();
    expect(allIds).toEqual(['a', 'b', 'c', 'd']);
  });

  it('each team has distinct non-empty coords', () => {
    const routes = teamRoutes(cells, 2);
    for (const r of routes) {
      expect(r.coords.length).toBeGreaterThanOrEqual(1);
      expect(r.stops.length).toBe(r.coords.length);
    }
  });

  it('returns single team when nTeams is 1', () => {
    const routes = teamRoutes(cells, 1);
    expect(routes).toHaveLength(1);
    expect(routes[0].stops).toHaveLength(4);
  });

  it('returns single team when cells <= 2', () => {
    const routes = teamRoutes([cells[0]], 2);
    expect(routes).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/patrol.test.ts`
Expected: FAIL — `teamRoutes`, `deriveTeamCount`, `TeamRoute` not defined.

- [ ] **Step 3: Create k-means implementation**

Create `web/lib/kmeans.ts`:
```ts
export function kMeans(
  points: { lat: number; lng: number }[],
  k: number,
  maxIter = 15,
): number[] {
  const n = points.length;
  if (k <= 1 || n <= k) return Array.from({ length: n }, () => 0);

  // Deterministic seeding: spread centroids across the bounding box
  const lats = points.map(p => p.lat);
  const lngs = points.map(p => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const centroids: { lat: number; lng: number }[] = [];
  for (let i = 0; i < k; i++) {
    const t = k > 1 ? i / (k - 1) : 0.5;
    centroids.push({ lat: minLat + t * (maxLat - minLat), lng: minLng + t * (maxLng - minLng) });
  }

  const assignments = new Array<number>(n);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    // Assign
    for (let i = 0; i < n; i++) {
      let bestDist = Infinity;
      let bestIdx = 0;
      for (let j = 0; j < k; j++) {
        const dlat = points[i].lat - centroids[j].lat;
        const dlng = points[i].lng - centroids[j].lng;
        const d = dlat * dlat + dlng * dlng;
        if (d < bestDist) { bestDist = d; bestIdx = j; }
      }
      if (assignments[i] !== bestIdx) { assignments[i] = bestIdx; changed = true; }
    }
    if (!changed) break;
    // Update centroids
    const sums = Array.from({ length: k }, () => ({ lat: 0, lng: 0, count: 0 }));
    for (let i = 0; i < n; i++) {
      sums[assignments[i]].lat += points[i].lat;
      sums[assignments[i]].lng += points[i].lng;
      sums[assignments[i]].count++;
    }
    for (let j = 0; j < k; j++) {
      if (sums[j].count > 0) {
        centroids[j].lat = sums[j].lat / sums[j].count;
        centroids[j].lng = sums[j].lng / sums[j].count;
      }
    }
  }
  return assignments;
}
```

- [ ] **Step 4: Add teamRoutes + deriveTeamCount to patrol.ts**

```ts
import { kMeans } from "./kmeans";
import type { RGBA } from "./design/tokens";

export interface TeamRoute {
  team: number;
  color: RGBA;
  stops: Hotspot[];
  coords: [number, number][];
}

export const TEAM_COLORS: RGBA[] = [
  [61, 183, 232, 220],  // cyan (ACCENT.primary)
  [242, 86, 61, 220],   // orange-red (ACCENT.alert)
  [111, 174, 61, 220],  // green
  [217, 165, 59, 220],  // amber
];

export function deriveTeamCount(k: number): number {
  if (k <= 6) return 1;
  if (k <= 10) return 2;
  if (k <= 16) return 3;
  return 4;
}

export function teamRoutes(cells: Hotspot[], nTeams: number): TeamRoute[] {
  if (cells.length <= 2 || nTeams <= 1) {
    return [{ team: 0, color: TEAM_COLORS[0], stops: routeCells(cells), coords: routeCoords(routeCells(cells)) }];
  }
  const effectiveTeams = Math.min(nTeams, cells.length, TEAM_COLORS.length);
  const assignments = kMeans(cells, effectiveTeams);
  const groups = new Map<number, Hotspot[]>();
  for (let i = 0; i < cells.length; i++) {
    const t = assignments[i];
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t)!.push(cells[i]);
  }
  return [...groups.entries()]
    .map(([team, group]) => {
      const ordered = routeCells(group);
      return { team, color: TEAM_COLORS[team % TEAM_COLORS.length], stops: ordered, coords: routeCoords(ordered) };
    })
    .sort((a, b) => b.stops[0]?.priority ?? 0 - a.stops[0]?.priority ?? 0);
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/patrol.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/lib/kmeans.ts web/lib/patrol.ts web/__tests__/patrol.test.ts
git commit -m "feat(patrol): k-means team clustering + teamRoutes"
```

---

### Task 4: Store additions for team routes + baseline mode

**Files:**
- Modify: `web/lib/store.ts`
- Test: `web/__tests__/store.test.ts`

**Interfaces:**
- Add `teamRoutes: TeamRoute[]` — current team routes for the map arc layers. Starts as `[]`.
- Add `baselineMode: boolean` — `false` = AI priority route, `true` = naive volume route. Starts as `false`.
- Add `setTeamRoutes: (routes: TeamRoute[]) => void`
- Add `setBaselineMode: (enabled: boolean) => void`

- [ ] **Step 1: Write the failing test**

```ts
import type { TeamRoute } from "../lib/patrol";

it("holds team routes and baseline mode", () => {
  const s = useStore.getState();
  expect(s.teamRoutes).toEqual([]);
  expect(s.baselineMode).toBe(false);
  const route: TeamRoute = { team: 0, color: [61, 183, 232, 220], stops: [], coords: [[77.59, 12.97]] };
  s.setTeamRoutes([route]);
  expect(useStore.getState().teamRoutes).toHaveLength(1);
  s.setBaselineMode(true);
  expect(useStore.getState().baselineMode).toBe(true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/store.test.ts`
Expected: FAIL — `teamRoutes` / `baselineMode` undefined.

- [ ] **Step 3: Write implementation**

Add to imports in `web/lib/store.ts`:
```ts
import type { TeamRoute } from "@/lib/patrol";
```

Add to `StoreState`:
```ts
  teamRoutes: TeamRoute[];
  baselineMode: boolean;
  setTeamRoutes: (routes: TeamRoute[]) => void;
  setBaselineMode: (enabled: boolean) => void;
```

Add to `create`:
```ts
  teamRoutes: [],
  baselineMode: false,
  setTeamRoutes: (teamRoutes) => set({ teamRoutes }),
  setBaselineMode: (baselineMode) => set({ baselineMode }),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/store.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/store.ts web/__tests__/store.test.ts
git commit -m "feat(store): teamRoutes + baselineMode for multi-team route arcs"
```

---

### Task 5: Build team route arc layers

**Files:**
- Modify: `web/components/map/layers.ts`
- Test: `web/__tests__/layers.test.ts`

**Interfaces:**
- `buildTeamArcLayers(routes: TeamRoute[]): DeckLayer[]` — one `PathLayer` per team, colored by `team.color`. Returns empty array if routes < 1.
- `buildLayers` gains an optional `teamRoutes?: TeamRoute[]` parameter. When provided and the plan is active, includes the team arc layers.

- [ ] **Step 1: Write the failing test**

```ts
import type { TeamRoute } from "@/lib/patrol";

it("adds team arc layers when routes are provided and plan is active", () => {
  const routes: TeamRoute[] = [
    { team: 0, color: [61, 183, 232, 220], stops: [h({ cell_id: "a" })],
      coords: [[77.59, 12.97], [77.60, 12.98]] },
    { team: 1, color: [242, 86, 61, 220], stops: [h({ cell_id: "c" })],
      coords: [[77.62, 12.95], [77.63, 12.96]] },
  ];
  const layers = buildLayers(data, "impact", { active: true, k: 4 }, routes);
  expect(layers).toHaveLength(4); // base + highlight + 2 team arcs
});

it("does not add team arcs when plan is inactive", () => {
  const layers = buildLayers(data, "impact", { active: false, k: 0 }, []);
  expect(layers).toHaveLength(1); // base only
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run __tests__/layers.test.ts`
Expected: FAIL — type mismatch on `buildLayers`.

- [ ] **Step 3: Write implementation**

Add imports:
```ts
import { PathLayer } from "@deck.gl/layers";
import type { TeamRoute } from "@/lib/patrol";
```

Add before `buildLayers`:
```ts
function buildTeamArcLayer(coords: [number, number][], color: RGBA, teamIdx: number): DeckLayer | null {
  if (coords.length < 2) return null;
  return new PathLayer({
    id: `team-arc-${teamIdx}`,
    data: [{ path: coords }],
    getPath: (d: { path: [number, number][] }) => d.path,
    getColor: () => color,
    getWidth: 4,
    widthMinPixels: 2,
    widthMaxPixels: 8,
    rounded: true,
    jointRounded: true,
    billboard: false,
    pickable: false,
  });
}

function buildTeamArcLayers(routes: TeamRoute[]): DeckLayer[] {
  const layers: DeckLayer[] = [];
  for (const r of routes) {
    const layer = buildTeamArcLayer(r.coords, r.color, r.team);
    if (layer) layers.push(layer);
  }
  return layers;
}
```

Update `buildLayers`:
```ts
export function buildLayers(
  hotspots: Hotspot[],
  activeLayer: Layer,
  plan?: { active: boolean; k: number },
  teamRoutes?: TeamRoute[],
): DeckLayer[] {
  if (hotspots.length === 0) return [];
  const layers: DeckLayer[] = [buildBaseLayer(activeLayer, hotspots)];
  if (plan?.active && plan.k > 0) {
    layers.push(buildPlanHighlightLayer(hotspots, plan.k));
    if (teamRoutes && teamRoutes.length > 0) {
      layers.push(...buildTeamArcLayers(teamRoutes));
    }
  }
  return layers;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd web && npx vitest run __tests__/layers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/components/map/layers.ts web/__tests__/layers.test.ts
git commit -m "feat(map): per-team PathLayer arcs in plan mode"
```

---

### Task 6: Wire PatrolPlan to compute team routes and write to store

**Files:**
- Modify: `web/components/patrol/PatrolPlan.tsx`

PatrolPlan needs to:
1. Compute `teamRoutes(scoped, nTeams)` or `teamRoutes(naiveCells(scoped, planK), nTeams)` depending on baseline mode
2. Write to store via `setTeamRoutes`
3. Display team-grouped sections in the sidebar with colored header dots
4. Keep the existing baseline toggle and coverage headline

- [ ] **Step 1: Read current PatrolPlan.tsx**

Already read above.

- [ ] **Step 2: Implement changes**

Imports:
```ts
import { topKCells, coverageAtK, teamRoutes, deriveTeamCount, naiveCells, type TeamRoute } from "@/lib/patrol";
import { useStore } from "@/lib/store";
```

Inside the component body, add after `chosen`:
```ts
  const baselineMode = useStore((s) => s.baselineMode);
  const setBaselineMode = useStore((s) => s.setBaselineMode);
  const setTeamRoutes = useStore((s) => s.setTeamRoutes);

  // Determine teams from K
  const nTeams = deriveTeamCount(planK);

  // Compute routes: baseline uses volume-sorted, AI uses priority-sorted
  const routes = baselineMode
    ? teamRoutes(routeCells(naiveCells(scoped, planK)), nTeams)
    : teamRoutes(chosen, nTeams);

  // Sync to store for map arc layers
  useEffect(() => { setTeamRoutes(routes); }, [routes, setTeamRoutes]);
  useEffect(() => { return () => setTeamRoutes([]); }, [setTeamRoutes]);

  // Flat stop count for coverage headline (display only)
  const totalStops = routes.reduce((s, r) => s + r.stops.length, 0);
```

Replace the station-grouped list rendering. Render team sections:
```tsx
{routes.length === 0 ? (
  <EmptyState />
) : (
  <div className="flex flex-1 flex-col overflow-y-auto" aria-label="Patrol route by teams">
    {routes.map((r) => (
      <section key={r.team} aria-label={`Team ${r.team + 1}`}>
        <div
          className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-4 bg-slate-1 px-4 py-2"
        >
          <span
            className="inline-block h-3 w-3 shrink-0 rounded-full"
            style={{ backgroundColor: `rgba(${r.color[0]}, ${r.color[1]}, ${r.color[2]}, 0.8)` }}
            aria-hidden
          />
          <h3 className="truncate text-xs font-semibold text-text-primary">
            Team {r.team + 1}
          </h3>
          <span className="ml-auto font-mono text-[11px] text-text-secondary tabular-nums">
            {r.stops.length} {r.stops.length === 1 ? "stop" : "stops"}
          </span>
        </div>
        <ul className="flex flex-col">
          {r.stops.map((cell, i) => (
            <li key={cell.cell_id}>
              <StopRow cell={cell} stop={i + 1} />
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
)}
```

Remove `groups` and `groupByStation` usage (but keep `groupByStation` function if still needed for ExportRoster — can extract to patrol.ts in Task 8).

Add a baseline toggle to the header:
```tsx
<div className="flex items-center gap-2">
  <button
    type="button"
    onClick={() => setBaselineMode(!baselineMode)}
    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
      baselineMode
        ? "bg-slate-3 text-text-secondary"
        : "bg-accent-primary/15 text-accent-primary"
    }`}
  >
    {baselineMode ? "Naive (by volume)" : "AI priority"}
  </button>
  <span className="text-[11px] text-text-secondary">
    {baselineMode
      ? `${totalStops} stops by raw count`
      : `${totalStops} stops by CIS priority`}
  </span>
</div>
```

Update the ExportRoster usage:
```tsx
<ExportRoster
  cells={routes.flatMap(r => r.stops)}
  planK={planK}
  stationFilter={stationFilter}
  coveragePct={pct}
/>
```

- [ ] **Step 3: Run tsc**

Run: `cd web && npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Run tests**

Run: `cd web && npx vitest run`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add web/components/patrol/PatrolPlan.tsx
git commit -m "feat(patrol): team-grouped route display + baseline toggle"
```

---

### Task 7: Wire MapView to pass team routes to buildLayers

**Files:**
- Modify: `web/components/map/MapView.tsx`

- [ ] **Step 1: Read current MapView.tsx**

Already read above.

- [ ] **Step 2: Implement changes**

Read `teamRoutes` and `baselineMode` from the store:
```ts
  const teamRoutes = useStore((s) => s.teamRoutes);
```

Update the layer-building effect:
```ts
  useEffect(() => {
    overlayRef.current?.setProps({
      layers: buildLayers(hotspots, activeLayer, { active: planMode, k: planK }, teamRoutes),
    });
  }, [hotspots, activeLayer, planMode, planK, teamRoutes]);
```

- [ ] **Step 3: Run tsc**

Run: `cd web && npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Run tests**

Run: `cd web && npx vitest run`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add web/components/map/MapView.tsx
git commit -m "feat(map): pass teamRoutes to buildLayers for multi-team arcs"
```

---

### Task 8: Update ExportRoster to accept flat list

**Files:**
- Modify: `web/components/patrol/ExportRoster.tsx`
- Modify: `web/lib/patrol.ts` (extract groupByStation)

Extract `groupByStation` from `PatrolPlan.tsx` to `web/lib/patrol.ts`, export it, and use it in `ExportRoster` to group internally.

- [ ] **Step 1: Move groupByStation to patrol.ts**

```ts
export type RosterStation = { station: string; cells: Hotspot[] };

export function groupByStation(cells: Hotspot[]): RosterStation[] {
  const byStation = new Map<string, Hotspot[]>();
  for (const cell of cells) {
    const group = byStation.get(cell.police_station);
    if (group) group.push(cell);
    else byStation.set(cell.police_station, [cell]);
  }
  return [...byStation.entries()]
    .map(([station, group]) => ({
      station,
      cells: group.slice().sort((a, b) => b.cis_100 - a.cis_100),
    }))
    .sort((a, b) => b.cells[0].cis_100 - a.cells[0].cis_100);
}
```

- [ ] **Step 2: Update ExportRosterProps**

```ts
import { groupByStation, type RosterStation } from "@/lib/patrol";

export interface ExportRosterProps {
  cells: Hotspot[];
  planK: number;
  stationFilter: string | null;
  coveragePct: string;
}
```

Inside the component, compute groups:
```ts
const groups = groupByStation(cells);
```

Remove `import { type RosterStation } from "@/lib/roster"`.

- [ ] **Step 3: Run tsc**

Run: `cd web && npx tsc --noEmit`
Expected: 0 errors.

- [ ] **Step 4: Run tests**

Run: `cd web && npx vitest run`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add web/lib/patrol.ts web/components/patrol/ExportRoster.tsx
git checkout -- web/components/patrol/PatrolPlan.tsx  # discard if groupByStation was the only change
git commit -m "refactor(patrol): extract groupByStation to lib, ExportRoster accepts flat list"
```

---

### Task 9: Build and verify

- [ ] **Step 1: Full pipeline + build**

```bash
cd /home/ask/strait-ai && python -m pipeline.run
cd web && npx tsc --noEmit && npx vitest run && npm run build
```

Expected: pipeline runs, tsc 0, all tests pass, build green.

- [ ] **Step 2: Commit final**

```bash
git add -A
git commit -m "feat(patrol): team route arcs on map + k-means grouping + baseline toggle"
```
