# Overview Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Overview page — a city-pulse front door (KPIs + ported DailyBriefing + 3 bklit charts + top-5 hotspot cards) reached by a view toggle in the existing Sidebar, without disturbing the operational console.

**Architecture:** A `view: "console" | "overview"` field in the Zustand store toggles the AppShell body between the existing three-pane console and a new `OverviewPage`. Data already loads once in `page.tsx`. Charts use bklit (recharts-based, via the shadcn registry); the FIRST task is a blocking compat spike proving bklit renders + themes + survives static export — if it fails, STOP and ask the user.

**Tech Stack:** Next.js 16 (`output: 'export'`), React 19, Zustand 5, Tailwind v4, bklit charts (shadcn registry, npm; pulls in recharts), Vitest 4 + @testing-library/react.

## Global Constraints

- **Static, offline, no backend.** `output: 'export'`; all data from precomputed JSON already loaded in `page.tsx`. (spec §3)
- **Permitted dataset only.** Nov 2023 – Apr 2024 BTP data; label the real period in the UI. (spec §3)
- **Honesty stance (LOCKED).** Real data only; NO "Live Data" badge, NO "AI Accuracy %", NO invented growth/delta %, NO model-quality hero numbers on the page. Restrained stat tiles (no gradient hero-metric template). (spec §3)
- **Do not disturb the console.** AppShell's existing three-pane console (Header / Sidebar / MiddlePane / Map+Dossier) stays intact and is the DEFAULT view. Overview is an additional view. The collaborator Temperament feature flows through the console's MapView/Dossier — do not touch it. (spec §3)
- **Charts: bklit** via `npx shadcn@latest add @bklit/<chart>` (npm; shadcn already set up — `components.json` + `components/ui/`). Themed to credible-dark tokens. recharts is a transitive dependency. **If the bklit compat spike fails static export, STOP and present options to the user — do NOT auto-fall-back.** (spec §3, §8)
- **credible-dark tokens are the source of truth** (`web/app/globals.css` `@theme` + `web/lib/design/tokens.ts`); use existing token classes (`bg-slate-1`, `text-text-secondary`, `text-accent-primary`, `border-slate-4`, etc.). No re-skin. (spec §3)
- **No fabricated metrics.** Every number is a real artifact value. (spec §3)

---

### Task 1: bklit compat spike (BLOCKING) — hourly-trend chart that survives static export

**Files:**
- Create: `web/components/overview/HourlyTrendChart.tsx`
- (bklit/recharts deps added to `web/package.json` by the shadcn add)
- Test: `web/__tests__/hourly-trend-chart.test.tsx`

**Interfaces:**
- Produces: `HourlyTrendChart({ hourCurve, peakHour }: { hourCurve: number[]; peakHour: number })` — a bklit chart of 24 hourly values with the peak hour marked, themed to credible-dark tokens.

**This task is a GO/NO-GO gate.** If bklit will not build under static export, the project must know NOW, before five charts depend on it. The implementer MUST run `npm run build` in this task. **If `npm run build` fails because of bklit/recharts (static export / React 19 / Next 16), do NOT work around it and do NOT substitute hand-built SVG. STOP, set status BLOCKED, and report the exact build error** so the user can decide.

- [ ] **Step 1: Install a bklit chart via the shadcn registry**

**First resolve the real install command.** The exact bklit registry namespace is NOT assumed — check the live docs at bklit.com/docs/components (and the component's install snippet) for the correct `npx shadcn@latest add <url-or-@bklit/name>` for an area or line chart. (`bklit.com` is reachable; a bare `registry.bklit.com` subdomain returned 404, so use whatever the docs' copy-paste install command actually is — it may be a full registry URL.) Then run it from `web/`, e.g.:
```bash
npx shadcn@latest add <the real bklit area/line chart command from the docs>
```
Expected: it adds a chart component under `components/ui/` and installs `recharts` + any bklit deps into `package.json`. Record the actual install command + component path/name in the report.

If the install command cannot be resolved from the docs, or the `shadcn add` fails (registry unreachable, peer-dep refusal under React 19), STOP with status BLOCKED and report exactly what was tried + the error — do not hand-roll a chart or guess further.

If the `shadcn add` itself fails (registry unreachable, peer-dep refusal), STOP with status BLOCKED and report the error — do not hand-roll a chart.

- [ ] **Step 2: Write the failing test**

Create `web/__tests__/hourly-trend-chart.test.tsx`. recharts needs a sized container in jsdom; render inside a fixed-size wrapper and assert the component mounts without throwing and the accessible label is present:

```tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import HourlyTrendChart from "../components/overview/HourlyTrendChart";

const curve = Array.from({ length: 24 }, (_, h) => (h === 10 ? 100 : 20 + h));

describe("HourlyTrendChart", () => {
  it("renders the hourly trend without throwing", () => {
    const { container } = render(
      <div style={{ width: 600, height: 240 }}>
        <HourlyTrendChart hourCurve={curve} peakHour={10} />
      </div>
    );
    expect(container.querySelector('[aria-label="Hourly congestion trend"]')).toBeTruthy();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/hourly-trend-chart.test.tsx`
Expected: FAIL — module `../components/overview/HourlyTrendChart` not found.

- [ ] **Step 4: Implement `HourlyTrendChart` using the bklit chart**

Create `web/components/overview/HourlyTrendChart.tsx`. Wrap the bklit chart added in Step 1. Shape the 24-value array into the chart's expected data form (`[{ hour: "00", value: n }, ...]`), color it from credible-dark token CSS vars (`var(--color-accent-primary)` for the series, slate for the grid/axes), and annotate/emphasize `peakHour`. Wrap in a `role="img" aria-label="Hourly congestion trend"` container. Use the props/import path from the actual component the shadcn add created (the implementer adapts to bklit's real API; the key requirement is a token-themed 24-point chart with the peak marked). `"use client"` at the top (recharts is client-only).

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/hourly-trend-chart.test.tsx`
Expected: PASS.

- [ ] **Step 6: THE GATE — verify static export builds**

Run: `cd /home/ask/strait-ai/web && npm run build`
Expected: build succeeds (static export prerenders). 
**If it FAILS due to bklit/recharts/static-export/React19/Next16:** STOP. Status BLOCKED. Report the exact error and the failing command output. Do NOT substitute SVG, do NOT downgrade, do NOT `'use client'`-hack around a prerender error without confirming it's the right fix. The user decides next.

- [ ] **Step 7: Commit (only if the gate passed)**

```bash
cd /home/ask/strait-ai
git add web/components/overview/HourlyTrendChart.tsx web/__tests__/hourly-trend-chart.test.tsx web/package.json web/package-lock.json web/components/ui
git commit -m "feat(web): bklit hourly-trend chart + compat spike (renders, themes, static export OK)"
```

---

### Task 2: Store — `view` toggle

**Files:**
- Modify: `web/lib/store.ts`
- Test: `web/__tests__/store.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type View = "console" | "overview";
  // StoreState gains:
  view: View;                 // default "console"
  setView: (v: View) => void;
  ```

- [ ] **Step 1: Write the failing test**

Add to `web/__tests__/store.test.ts` (match the existing style — imports `useStore`, resets state between tests):

```ts
  it("toggles the main view, defaulting to console", () => {
    expect(useStore.getState().view).toBe("console");
    useStore.getState().setView("overview");
    expect(useStore.getState().view).toBe("overview");
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts`
Expected: FAIL — `view` / `setView` undefined.

- [ ] **Step 3: Implement the store additions**

In `web/lib/store.ts`, add the type export near the others:
```ts
export type View = "console" | "overview";
```
Add to the `StoreState` interface:
```ts
  view: View;
  setView: (v: View) => void;
```
Add to the `create` initial state + actions:
```ts
  view: "console",
  setView: (view) => set({ view }),
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/lib/store.ts web/__tests__/store.test.ts
git commit -m "feat(web): store gains a console|overview view toggle"
```

---

### Task 3: Remaining bklit charts — busiest-stations bars + vehicle-mix donut

**Files:**
- Create: `web/components/overview/StationsBarChart.tsx`
- Create: `web/components/overview/VehicleMixDonut.tsx`
- Test: `web/__tests__/overview-charts.test.tsx`

**Interfaces:**
- Consumes: the bklit chart components installed in Task 1 (add the bar + pie/donut variants if not already present via `npx shadcn@latest add @bklit/<bar>` / `@bklit/<pie>`), `Station` and `CityKpis` types, credible-dark tokens.
- Produces:
  - `StationsBarChart({ stations }: { stations: Station[] })` — horizontal bars of the top 8 stations by `total_impact` (name + value), token-themed, `role="img" aria-label="Busiest stations"`.
  - `VehicleMixDonut({ mix }: { mix: Record<string, number> })` — a donut of the vehicle-type shares, token-themed, `role="img" aria-label="Vehicle mix"`.

Because Task 1 proved bklit builds, this task is the routine repeat. If the bar or donut variant needs a separate `shadcn add`, run it; if THAT specific variant fails to build, STOP/BLOCKED and report (same gate as Task 1, scoped to the new variant).

- [ ] **Step 1: Write the failing tests**

Create `web/__tests__/overview-charts.test.tsx`:
```tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import StationsBarChart from "../components/overview/StationsBarChart";
import VehicleMixDonut from "../components/overview/VehicleMixDonut";
import type { Station } from "../lib/types";

const stations = Array.from({ length: 10 }, (_, i) => ({
  name: `S${i}`, total_impact: 1000 - i * 50, n_hotspots: 1, n_critical: 0,
  total_violations: 100, peak_hour: 9, top_hotspot_cell_ids: [],
})) as Station[];

describe("Overview charts", () => {
  it("StationsBarChart renders without throwing", () => {
    const { container } = render(
      <div style={{ width: 600, height: 300 }}><StationsBarChart stations={stations} /></div>
    );
    expect(container.querySelector('[aria-label="Busiest stations"]')).toBeTruthy();
  });
  it("VehicleMixDonut renders without throwing", () => {
    const { container } = render(
      <div style={{ width: 400, height: 300 }}>
        <VehicleMixDonut mix={{ SCOOTER: 38, CAR: 24, "MOTOR CYCLE": 16, "PASSENGER AUTO": 11 }} />
      </div>
    );
    expect(container.querySelector('[aria-label="Vehicle mix"]')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/overview-charts.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement both charts**

Create the two components wrapping the bklit bar + donut variants. `StationsBarChart`: sort `stations` by `total_impact` desc, take top 8, map to the chart's data shape, horizontal orientation, token colors, `role="img" aria-label="Busiest stations"`, `"use client"`. `VehicleMixDonut`: map `mix` entries to `{ name, value }`, render a bklit donut/pie, color slices from the credible-dark sequential ramp (NOT a rainbow), `role="img" aria-label="Vehicle mix"`, `"use client"`. Both adapt to the real bklit API from Task 1.

- [ ] **Step 4: Run to verify they pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/overview-charts.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/overview/StationsBarChart.tsx web/components/overview/VehicleMixDonut.tsx web/__tests__/overview-charts.test.tsx web/package.json web/package-lock.json web/components/ui
git commit -m "feat(web): bklit busiest-stations bars + vehicle-mix donut for Overview"
```

---

### Task 4: KPI tiles + top-hotspot cards

**Files:**
- Create: `web/components/overview/KpiRow.tsx`
- Create: `web/components/overview/HotspotCards.tsx`
- Test: `web/__tests__/overview-kpi-hotspots.test.tsx`

**Interfaces:**
- Consumes: `CityKpis`, `Hotspot`, `Station[]`, `useStore` (`setView`, `selectCell`).
- Produces:
  - `KpiRow({ kpis, stationCount }: { kpis: CityKpis; stationCount: number })` — 4 restrained stat tiles: total tickets, critical hotspots (the ONE accent tile), peak hour (`HH:00`), station count. No deltas, no gradient.
  - `HotspotCards({ hotspots }: { hotspots: Hotspot[] })` — top 5 by `cis_100`; each card shows the PLACE name (`area || address || nearest_junction`, never raw cell id) + CIS; clicking sets `view: "console"` and `selectCell(cell_id)`.

- [ ] **Step 1: Write the failing tests**

Create `web/__tests__/overview-kpi-hotspots.test.tsx`:
```tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import KpiRow from "../components/overview/KpiRow";
import HotspotCards from "../components/overview/HotspotCards";
import type { CityKpis, Hotspot } from "../lib/types";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const kpis = { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10,
  date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} } as CityKpis;

const hotspots = [
  { cell_id: "a", cis_100: 98, area: "Koramangala", address: "", nearest_junction: null, police_station: "X" },
  { cell_id: "b", cis_100: 95, area: "HSR Layout", address: "", nearest_junction: null, police_station: "X" },
] as unknown as Hotspot[];

describe("KpiRow", () => {
  it("shows the real KPI numbers and no growth/accuracy stat", () => {
    render(<KpiRow kpis={kpis} stationCount={54} />);
    expect(screen.getByText(/248,371/)).toBeTruthy();
    expect(screen.getByText(/1,480/)).toBeTruthy();
    expect(screen.getByText(/54/)).toBeTruthy();
    expect(screen.queryByText(/accuracy|live data|%|AUC/i)).toBeNull();
  });
});

describe("HotspotCards", () => {
  it("lists place-named cards and a click jumps to the console with the cell selected", () => {
    render(<HotspotCards hotspots={hotspots} />);
    const card = screen.getByRole("button", { name: /Koramangala/ });
    fireEvent.click(card);
    expect(useStore.getState().view).toBe("console");
    expect(useStore.getState().selectedCellId).toBe("a");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/overview-kpi-hotspots.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `KpiRow`**

Create `web/components/overview/KpiRow.tsx`:
```tsx
import type { CityKpis } from "@/lib/types";

interface Tile { label: string; value: string; accent?: boolean; }

export interface KpiRowProps { kpis: CityKpis; stationCount: number; }

/** Restrained city-pulse stat tiles. One accent reserved for the critical count.
 * No deltas, no gradient, no hero-metric template — honest numbers only. */
export default function KpiRow({ kpis, stationCount }: KpiRowProps) {
  const tiles: Tile[] = [
    { label: "tickets", value: kpis.total_violations.toLocaleString("en-US") },
    { label: "critical hotspots", value: kpis.n_critical_hotspots.toLocaleString("en-US"), accent: true },
    { label: "peak hour", value: `${String(kpis.peak_hour).padStart(2, "0")}:00` },
    { label: "police stations", value: stationCount.toLocaleString("en-US") },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="flex flex-col gap-1 rounded-lg border border-slate-4 bg-slate-1 px-4 py-3">
          <span className={`font-mono text-2xl font-semibold ${t.accent ? "text-accent-alert" : "text-text-primary"}`}>
            {t.value}
          </span>
          <span className="text-xs text-text-secondary">{t.label}</span>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Implement `HotspotCards`**

Create `web/components/overview/HotspotCards.tsx`:
```tsx
"use client";

import type { Hotspot } from "@/lib/types";
import { useStore } from "@/lib/store";

export interface HotspotCardsProps { hotspots: Hotspot[]; }

function placeName(h: Hotspot): string {
  return h.area || h.address || h.nearest_junction || h.police_station || h.cell_id;
}

/** Top-5 hotspots by CIS as place-named cards. Clicking jumps into the console
 * with that cell selected — Overview is a front door, not a dead end. */
export default function HotspotCards({ hotspots }: HotspotCardsProps) {
  const setView = useStore((s) => s.setView);
  const selectCell = useStore((s) => s.selectCell);
  const top = [...hotspots].sort((a, b) => b.cis_100 - a.cis_100).slice(0, 5);

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {top.map((h) => (
        <button
          key={h.cell_id}
          type="button"
          onClick={() => { selectCell(h.cell_id); setView("console"); }}
          className="flex flex-col gap-1 rounded-lg border border-slate-4 bg-slate-1 px-3 py-3 text-left transition-colors duration-100 ease-in-out hover:border-slate-5 hover:bg-slate-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary motion-reduce:transition-none"
        >
          <span className="truncate text-sm font-medium text-text-primary">{placeName(h)}</span>
          <span className="font-mono text-xs text-text-secondary">CIS {Math.round(h.cis_100)}</span>
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Run to verify they pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/overview-kpi-hotspots.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/overview/KpiRow.tsx web/components/overview/HotspotCards.tsx web/__tests__/overview-kpi-hotspots.test.tsx
git commit -m "feat(web): Overview KPI tiles + top-hotspot place cards"
```

---

### Task 5: `OverviewPage` — compose the bands

**Files:**
- Create: `web/components/pages/OverviewPage.tsx`
- Test: `web/__tests__/overview-page.test.tsx`

**Interfaces:**
- Consumes: `KpiRow`, `HotspotCards`, `HourlyTrendChart`, `StationsBarChart`, `VehicleMixDonut`, the existing `DailyBriefing` (`@/components/panes/DailyBriefing`), `AppData`.
- Produces: `OverviewPage({ data }: { data: AppData })` — the scrollable five-band column: title + real period, KPI row, briefing + hourly chart, stations bars + vehicle donut, top-hotspot cards.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/overview-page.test.tsx` (mock the chart components — recharts needs sizing/WebGL-like behavior jsdom lacks):
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/overview/HourlyTrendChart", () => ({ default: () => <div data-testid="hourly" /> }));
vi.mock("../components/overview/StationsBarChart", () => ({ default: () => <div data-testid="stations" /> }));
vi.mock("../components/overview/VehicleMixDonut", () => ({ default: () => <div data-testid="vehicle" /> }));

import OverviewPage from "../components/pages/OverviewPage";

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

const data = {
  hotspots: [{ cell_id: "a", cis_100: 98, area: "Koramangala", address: "", nearest_junction: null, police_station: "X" }],
  stations: [{ name: "Upparpet", total_impact: 50000, n_hotspots: 9, n_critical: 2, total_violations: 9000, peak_hour: 10, top_hotspot_cell_ids: [] }],
  kpis: { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10, date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: { SCOOTER: 38 } },
  validation: { temporal: { hour_curve: Array(24).fill(10), peak_hour: 10, peaks_at_commute: true } },
} as unknown as AppData;

describe("OverviewPage", () => {
  it("renders the real period, KPIs, all three charts, and no model-quality stat", () => {
    render(<OverviewPage data={data} />);
    expect(screen.getByText(/Nov 2023/i)).toBeTruthy();
    expect(screen.getByText(/248,371/)).toBeTruthy();
    expect(screen.getByTestId("hourly")).toBeTruthy();
    expect(screen.getByTestId("stations")).toBeTruthy();
    expect(screen.getByTestId("vehicle")).toBeTruthy();
    expect(screen.queryByText(/AUC|accuracy|live data/i)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/overview-page.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `OverviewPage`**

Create `web/components/pages/OverviewPage.tsx`:
```tsx
import type { AppData } from "@/lib/types";
import KpiRow from "@/components/overview/KpiRow";
import HotspotCards from "@/components/overview/HotspotCards";
import HourlyTrendChart from "@/components/overview/HourlyTrendChart";
import StationsBarChart from "@/components/overview/StationsBarChart";
import VehicleMixDonut from "@/components/overview/VehicleMixDonut";
import DailyBriefing from "@/components/panes/DailyBriefing";

const MONTH = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function monthYear(iso: string): string {
  const [y, m] = iso.split("-");
  return `${MONTH[Number(m) - 1] ?? m} ${y}`;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-4 bg-slate-1 p-4">
      <h2 className="text-xs font-semibold text-text-secondary">{title}</h2>
      {children}
    </section>
  );
}

export interface OverviewPageProps { data: AppData; }

export default function OverviewPage({ data }: OverviewPageProps) {
  const { kpis, stations, hotspots, validation } = data;
  return (
    <main aria-label="Overview" className="flex-1 overflow-y-auto bg-slate-0 p-5">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Bengaluru parking congestion</h1>
          <p className="text-xs text-text-secondary">
            Enforcement data · {monthYear(kpis.date_start)} – {monthYear(kpis.date_end)}
          </p>
        </div>

        <KpiRow kpis={kpis} stationCount={stations.length} />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel title="Today's briefing"><DailyBriefing data={data} /></Panel>
          <Panel title="When congestion peaks">
            <HourlyTrendChart hourCurve={validation.temporal.hour_curve} peakHour={validation.temporal.peak_hour} />
          </Panel>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel title="Busiest stations"><StationsBarChart stations={stations} /></Panel>
          <Panel title="What's being ticketed"><VehicleMixDonut mix={kpis.vehicle_mix} /></Panel>
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold text-text-secondary">Top hotspots</h2>
          <HotspotCards hotspots={hotspots} />
        </section>
      </div>
    </main>
  );
}
```

Note: `DailyBriefing` already renders its own `<section>` chrome; nesting it in `Panel` is acceptable for this step (the briefing's internal header + the panel title coexist). If it reads redundant at build-time review, the panel title for that one cell may be dropped — a build-time polish call, not a spec change.

- [ ] **Step 4: Run to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/overview-page.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/pages/OverviewPage.tsx web/__tests__/overview-page.test.tsx
git commit -m "feat(web): OverviewPage composes KPIs + briefing + charts + hotspot cards"
```

---

### Task 6: Sidebar view toggle + AppShell wiring

**Files:**
- Modify: `web/components/shell/Sidebar.tsx` (add the view toggle at the top)
- Modify: `web/components/shell/AppShell.tsx` (render OverviewPage when `view === "overview"`)
- Test: `web/__tests__/shell.test.tsx`

**Interfaces:**
- Consumes: `useStore` (`view`, `setView`), `OverviewPage`.
- Produces: the Sidebar gains a Console|Overview toggle; AppShell shows the console body OR `<OverviewPage data={data}>` based on `view`.

- [ ] **Step 1: Write the failing test**

Rewrite/extend `web/__tests__/shell.test.tsx` to cover both views. Mock the map (and OverviewPage's charts, or OverviewPage itself, to avoid recharts in jsdom):
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import AppShell from "../components/shell/AppShell";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));
vi.mock("../components/pages/OverviewPage", () => ({ default: () => <div data-testid="overview" /> }));

const data = {
  hotspots: [], meta: { gap_divergence_ok: false, gap_rank_correlation: 0.9 },
  validation: { temporal: { hour_curve: Array(24).fill(0), peak_hour: 10, peaks_at_commute: true } },
  coverage: { curve: [] },
  kpis: { total_violations: 248371, n_critical_hotspots: 1480, peak_hour: 10,
    date_start: "2023-11-10", date_end: "2024-04-08", vehicle_mix: {} },
  timeseries: [], offenders: [],
  stations: [{ name: "Madiwala", total_impact: 9, n_hotspots: 2, n_critical: 1, total_violations: 300, peak_hour: 9, top_hotspot_cell_ids: [] }],
} as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("AppShell view toggle", () => {
  it("shows the console by default", () => {
    render(<AppShell data={data} />);
    expect(screen.getByTestId("map")).toBeTruthy();
    expect(screen.queryByTestId("overview")).toBeNull();
  });

  it("switches to Overview when the sidebar toggle is clicked", () => {
    render(<AppShell data={data} />);
    fireEvent.click(screen.getByRole("button", { name: /overview/i }));
    expect(screen.getByTestId("overview")).toBeTruthy();
    expect(screen.queryByTestId("map")).toBeNull();
  });

  it("keeps the header date range and no benchmark text", () => {
    render(<AppShell data={data} />);
    expect(screen.getByText(/Nov 2023/i)).toBeTruthy();
    expect(screen.queryByText(/AUC/i)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/shell.test.tsx`
Expected: FAIL — no Overview toggle / AppShell never renders OverviewPage.

- [ ] **Step 3: Add the view toggle to the Sidebar**

In `web/components/shell/Sidebar.tsx`, read `view`/`setView` from the store (add to the existing `useStore` selectors):
```tsx
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
```
Insert this group as the FIRST child inside the `<nav>` (above the "My station" block):
```tsx
      {/* View */}
      <div className="flex flex-col gap-2">
        <GroupLabel id="view-label">View</GroupLabel>
        <div role="group" aria-labelledby="view-label" className="flex rounded-md border border-slate-4 bg-slate-2 p-0.5">
          {([["console", "Console"], ["overview", "Overview"]] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`flex-1 rounded px-2 py-1.5 text-sm font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                view === v ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
```
(`GroupLabel` and `useStore` are already imported in the file.)

- [ ] **Step 4: Wire AppShell to switch bodies**

Rewrite `web/components/shell/AppShell.tsx` to make it a client component that reads `view` and swaps the body. The Sidebar + Header stay always-on; only the area to their right changes:
```tsx
"use client";

import type { AppData } from "@/lib/types";
import { useStore } from "@/lib/store";
import Header from "@/components/shell/Header";
import Sidebar from "@/components/shell/Sidebar";
import MiddlePane from "@/components/panes/MiddlePane";
import MapView from "@/components/map/MapView";
import Dossier from "@/components/dossier/Dossier";
import OverviewPage from "@/components/pages/OverviewPage";

export interface AppShellProps { data: AppData; }

/**
 * App frame: Header on top, then the Sidebar control-rail and a body that is
 * EITHER the three-pane operational console OR the Overview page, chosen by
 * store.view (toggled from the Sidebar). The console is the default; Overview
 * is a sibling view. The Sidebar stays mounted across both.
 */
export default function AppShell({ data }: AppShellProps) {
  const view = useStore((s) => s.view);
  return (
    <div className="flex h-screen flex-col bg-slate-0">
      <Header data={data} />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar data={data} />
        {view === "overview" ? (
          <OverviewPage data={data} />
        ) : (
          <>
            <MiddlePane data={data} />
            <main role="region" aria-label="Map" className="relative flex-1 overflow-hidden bg-slate-0">
              <MapView hotspots={data.hotspots} />
              <Dossier hotspots={data.hotspots} />
            </main>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/shell.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/shell/Sidebar.tsx web/components/shell/AppShell.tsx web/__tests__/shell.test.tsx
git commit -m "feat(web): Sidebar Console|Overview toggle wired into AppShell"
```

---

### Task 7: Full-suite regression + static build + impeccable polish pass

**Files:**
- Polish edits to the Overview components as the design review surfaces them (spacing rhythm, chart theming, hierarchy). Source changes only where a real issue is found.

- [ ] **Step 1: Run the entire web suite**

Run: `cd /home/ask/strait-ai/web && npx vitest run`
Expected: all pass. Fix any stale assertion (e.g. an older shell test) to match the new view-toggle behavior — update assertions, don't hack the app.

- [ ] **Step 2: Verify static export builds (with all three charts present)**

Run: `cd /home/ask/strait-ai/web && npm run build`
Expected: build succeeds. (This is the full-page repeat of Task 1's gate, now with all bklit charts.) If it fails, STOP/BLOCKED and report — the user decides.

- [ ] **Step 3: impeccable craft pass on the Overview page**

Apply the **impeccable** skill to `OverviewPage` and its components — verify against the design rules: contrast (body text ≥4.5:1 on the slate surfaces), spacing rhythm, no banned patterns (no gradient text, no hero-metric template, no side-stripe borders), chart legibility, responsive stacking at narrow widths. Make the targeted edits it surfaces. Re-run the web suite after edits.

Run: `cd /home/ask/strait-ai/web && npx vitest run`
Expected: still all pass.

- [ ] **Step 4: Commit any polish**

```bash
cd /home/ask/strait-ai
git add -A
git commit -m "polish(web): impeccable craft pass on Overview + static build verification"
```
(If no fixes were needed, skip the commit.)

---

## Self-Review

**1. Spec coverage:**
- §4 architecture (view toggle, AppShell body swap) → Tasks 2, 6. ✓
- §5 store `view` → Task 2. ✓
- §6 Sidebar toggle → Task 6. ✓
- §7 layout (5 bands) → Task 5. ✓
- §8 components & data (KPI, DailyBriefing port, 3 charts, hotspot cards) + bklit spike → Tasks 1, 3, 4, 5. ✓
- §9 chart theming/honesty → Tasks 1, 3 (token colors) + honesty asserted in Tasks 4, 5, 6 tests. ✓
- §10 error handling (no new fetch; empty-series safe) → charts render empty-safe; covered. ✓
- §11 testing → every task is TDD; honesty-absence assertions in Tasks 4, 5, 6. ✓
- §3 bklit spike STOP-on-fail → Task 1 (blocking gate), repeated Task 7. ✓

**2. Placeholder scan:** No TBD/TODO. The only adaptive step is "adapt to bklit's real API" (Tasks 1/3) — unavoidable since the exact bklit component API is resolved at install time; the requirement (token-themed chart, aria-label, builds statically) is concrete and testable.

**3. Type consistency:** `View`/`view`/`setView` defined in Task 2, used in Tasks 4 (HotspotCards), 6. `CityKpis`/`Station`/`Hotspot` are existing types. Chart prop shapes (`hourCurve: number[]`, `stations: Station[]`, `mix: Record<string,number>`) consistent between the chart tasks (1, 3) and OverviewPage (5). `placeName` fallback order matches the honesty rule. ✓

---

## Execution Handoff

Built via **superpowers:subagent-driven-development** — fresh implementer per task, task review (spec + quality) after each, broad whole-branch review at the end. Branch off `main`. **Task 1 is a blocking GO/NO-GO gate for bklit** — if static export fails, the build STOPS and the user decides.
