# Hotspots Page + Sidebar-as-Nav Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the operational console into a "Hotspots" page, strip the Sidebar to pure vertical navigation (Overview / Hotspots + pinned Build-patrol), move the operational controls into a top toolbar on the Hotspots page, and remove the DailyBriefing from the Hotspots middle pane (it stays on Overview).

**Architecture:** The store's `view` union renames `"console"`→`"hotspots"` (default `"hotspots"`). AppShell swaps its body between OverviewPage and a new HotspotsPage. A new HotspotsToolbar holds the relocated controls (same store fields, moved UI). MiddlePane drops the DailyBriefing. Pure UI restructure — no new data, no behavior change to the map/worklist/patrol/temperament.

**Tech Stack:** Next.js 16 (`output: 'export'`), React 19, Zustand 5, Tailwind v4, Vitest 4 + @testing-library/react.

## Global Constraints

- **Static, offline, no backend.** No new data/fetching. Pure UI restructure over already-loaded `AppData`. (spec §3)
- **Preserve all operational behavior.** Worklist tabs (Hotspots/Stations/Offenders), MapView + layers + Legend, docked Dossier, patrol-plan mode — all keep working as today. The collaborator **Temperament** map layer flows through MapView/Dossier — do NOT change MapView/Dossier or any prop passed to them. (spec §3)
- **No logic change to controls.** My station / Sort / Filters / Map layers read & write the SAME existing store fields (`stationFilter`, `sort`, `criticalOnly`, `repeatOnly`, `activeLayer`) via the SAME setters (`setStation`, `setSort`, `setCriticalOnly`, `setRepeatOnly`, `setLayer`); only their UI location/layout changes. (spec §3)
- **Honesty stance (LOCKED).** Real data only; no "Live Data"/accuracy/growth-%/model-quality text. (No copy added by this restructure.) (spec §3)
- **credible-dark tokens are the source of truth.** Reuse existing token classes; no re-skin, no hardcoded hex. (spec §3)
- **DailyBriefing component file is NOT modified** — only removed from the MiddlePane render; it stays used by OverviewPage. (spec §3, §8)

---

### Task 1: Store `view` rename `"console"` → `"hotspots"` + fix call sites

**Files:**
- Modify: `web/lib/store.ts`
- Modify: `web/components/overview/HotspotCards.tsx` (`setView("console")` → `setView("hotspots")`)
- Modify: `web/components/shell/AppShell.tsx` (the `view === "overview" ? ... : ...` console branch comment/name; functionally the else-branch is unchanged this task)
- Test: `web/__tests__/store.test.ts`, `web/__tests__/overview-kpi-hotspots.test.tsx`, `web/__tests__/shell.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export type View = "overview" | "hotspots";   // "console" removed
  // store: view default "hotspots"
  ```

This task does the rename atomically with every call site so the app/tests stay green. AppShell's body logic is unchanged (the else-branch is still the console body — it just now corresponds to `view === "hotspots"`); Task 4 swaps that else-branch to `<HotspotsPage>`.

- [ ] **Step 1: Update the failing tests first**

In `web/__tests__/store.test.ts`, change the existing view test to expect the new default + union:
```ts
  it("toggles the main view, defaulting to hotspots", () => {
    expect(useStore.getState().view).toBe("hotspots");
    useStore.getState().setView("overview");
    expect(useStore.getState().view).toBe("overview");
  });
```
In `web/__tests__/overview-kpi-hotspots.test.tsx`, the HotspotCards click test currently asserts `view === "console"`; change it to:
```ts
    expect(useStore.getState().view).toBe("hotspots");
```
In `web/__tests__/shell.test.tsx`, any reference to `view: "console"` or `setView("console")` (e.g. setting the console view, or asserting the default) becomes `"hotspots"`. The "console by default" test should assert the map renders by default (default is now `"hotspots"`), and the "switch to overview" test drives `setView("overview")`. Keep the mocks.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts __tests__/overview-kpi-hotspots.test.tsx __tests__/shell.test.tsx`
Expected: FAIL — store still defaults to `"console"`, type union still has `"console"`.

- [ ] **Step 3: Rename in the store**

In `web/lib/store.ts`:
```ts
export type View = "overview" | "hotspots";
```
and the initial state:
```ts
  view: "hotspots",
```
(`setView` unchanged.)

- [ ] **Step 4: Fix the HotspotCards call site**

In `web/components/overview/HotspotCards.tsx`, change the onClick:
```tsx
          onClick={() => { selectCell(h.cell_id); setView("hotspots"); }}
```
and update the doc comment wording from "into the console" to "into the Hotspots page" (cosmetic).

- [ ] **Step 5: Update AppShell's condition (no behavior change)**

In `web/components/shell/AppShell.tsx`, the body is currently `view === "overview" ? <OverviewPage> : <console body>`. That is already correct for the new union (the else-branch = hotspots). Update the doc comment to say "Overview page OR the Hotspots console body, chosen by store.view (default hotspots)". No logic change in this task.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/store.test.ts __tests__/overview-kpi-hotspots.test.tsx __tests__/shell.test.tsx`
Expected: PASS.

- [ ] **Step 7: Grep for any remaining `"console"` view references**

Run: `cd /home/ask/strait-ai/web && grep -rn '"console"' lib components __tests__ || echo "none"`
Expected: `none` (or only unrelated matches — there should be no `view`-related `"console"` left). Fix any stragglers.

- [ ] **Step 8: Commit**

```bash
cd /home/ask/strait-ai
git add web/lib/store.ts web/components/overview/HotspotCards.tsx web/components/shell/AppShell.tsx web/__tests__/store.test.ts web/__tests__/overview-kpi-hotspots.test.tsx web/__tests__/shell.test.tsx
git commit -m "refactor(web): rename view 'console' -> 'hotspots' (default hotspots)"
```

---

### Task 2: Remove DailyBriefing from MiddlePane

**Files:**
- Modify: `web/components/panes/MiddlePane.tsx`
- Test: `web/__tests__/daily-briefing.test.tsx` or a MiddlePane test (see Step 1)

**Interfaces:**
- The MiddlePane no longer renders `<DailyBriefing>`; the worklist tablist sits at the top of the pane. DailyBriefing component file unchanged; still used by OverviewPage.

- [ ] **Step 1: Write/adjust the failing test**

Find the test that asserts the DailyBriefing renders inside the MiddlePane/working-set (likely in `web/__tests__/daily-briefing.test.tsx` or a middle-pane/shell test). Add or adjust a test that renders `MiddlePane` and asserts the briefing is ABSENT and the worklist tablist is present:
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import MiddlePane from "../components/panes/MiddlePane";
import type { AppData } from "../lib/types";

const data = { hotspots: [], stations: [], offenders: [] } as unknown as AppData;
const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("MiddlePane", () => {
  it("no longer renders the DailyBriefing; worklist tablist is at the top", () => {
    render(<MiddlePane data={data} />);
    expect(screen.queryByLabelText(/operational briefing/i)).toBeNull();
    expect(screen.getByRole("tablist", { name: /worklist/i })).toBeTruthy();
  });
});
```
If an EXISTING test asserts the briefing is present inside the middle pane (not the Overview), update it — the briefing now lives only on Overview. Do not delete the DailyBriefing's own component test (it still renders standalone on Overview).

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/` (the middle-pane / briefing test)
Expected: FAIL — DailyBriefing still renders in the MiddlePane.

- [ ] **Step 3: Remove the briefing from MiddlePane**

In `web/components/panes/MiddlePane.tsx`:
- Remove the import line `import DailyBriefing from "./DailyBriefing";`.
- Remove the `<DailyBriefing data={data} />` render (the first child inside the non-planMode `<section>`, ~line 68).
The tablist `<div role="tablist">` becomes the first child.

- [ ] **Step 4: Run to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/` (the affected tests)
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/panes/MiddlePane.tsx web/__tests__
git commit -m "feat(web): remove DailyBriefing from Hotspots middle pane (stays on Overview)"
```

---

### Task 3: HotspotsToolbar — relocate the controls

**Files:**
- Create: `web/components/hotspots/HotspotsToolbar.tsx`
- Test: `web/__tests__/hotspots-toolbar.test.tsx`

**Interfaces:**
- Consumes: `useStore` (`stationFilter`/`setStation`, `sort`/`setSort`, `criticalOnly`/`setCriticalOnly`, `repeatOnly`/`setRepeatOnly`, `activeLayer`/`setLayer`, `planMode`), `AppData` (for the station list + nothing else).
- Produces: `HotspotsToolbar({ data }: { data: AppData })` — a horizontal toolbar: left group = My station select + Sort select + Critical/Repeat checkboxes; right group = Map layers as a segmented control (Impact / Forecast / Enforcement / Temperament). Returns `null` when `planMode` is on (the plan takes over the body, matching today's takeover).

The control values/options are LIFTED from the current `Sidebar.tsx` (the `SORT_OPTIONS`, `LAYER_OPTIONS` arrays and the station list). Reuse those exact options and the same store setters — this is a relocation, not new logic.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/hotspots-toolbar.test.tsx`:
```tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import HotspotsToolbar from "../components/hotspots/HotspotsToolbar";
import type { AppData } from "../lib/types";

const data = { stations: [
  { name: "Banashankari", total_impact: 1, n_hotspots: 1, n_critical: 0, total_violations: 1, peak_hour: 9, top_hotspot_cell_ids: [] },
] } as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("HotspotsToolbar", () => {
  it("renders the relocated controls", () => {
    render(<HotspotsToolbar data={data} />);
    expect(screen.getByLabelText(/my station/i)).toBeTruthy();
    expect(screen.getByLabelText(/sort/i)).toBeTruthy();
    expect(screen.getByLabelText(/critical only/i)).toBeTruthy();
    expect(screen.getByLabelText(/repeat offenders only/i)).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: /map layers/i })).toBeTruthy();
  });

  it("drives the existing store setters", () => {
    render(<HotspotsToolbar data={data} />);
    fireEvent.click(screen.getByLabelText(/critical only/i));
    expect(useStore.getState().criticalOnly).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /forecast risk/i }));
    expect(useStore.getState().activeLayer).toBe("forecast");
  });

  it("hides itself in plan mode", () => {
    useStore.getState().enterPlan();
    const { container } = render(<HotspotsToolbar data={data} />);
    expect(container.firstChild).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/hotspots-toolbar.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `HotspotsToolbar`**

Create `web/components/hotspots/HotspotsToolbar.tsx`. Lift `SORT_OPTIONS` and `LAYER_OPTIONS` from the current `Sidebar.tsx` (same values), wire to the same store setters, lay out horizontally:

```tsx
"use client";

import { useStore, type SortKey, type Layer } from "@/lib/store";
import type { AppData } from "@/lib/types";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "impact", label: "Impact" },
  { value: "volume", label: "Volume" },
  { value: "worsening", label: "Getting worse" },
  { value: "forecast", label: "Forecast" },
];

const LAYER_OPTIONS: { value: Layer; label: string }[] = [
  { value: "impact", label: "Congestion impact" },
  { value: "forecast", label: "Forecast risk" },
  { value: "enforcement", label: "Enforcement load" },
  { value: "temperament", label: "Temperament" },
];

const FIELD =
  "appearance-none rounded-md border border-slate-4 bg-slate-2 px-3 py-1.5 text-sm text-text-primary transition-colors duration-100 ease-in-out hover:border-slate-5 focus-visible:border-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary";

export interface HotspotsToolbarProps { data: AppData; }

export default function HotspotsToolbar({ data }: HotspotsToolbarProps) {
  const stationFilter = useStore((s) => s.stationFilter);
  const setStation = useStore((s) => s.setStation);
  const sort = useStore((s) => s.sort);
  const setSort = useStore((s) => s.setSort);
  const criticalOnly = useStore((s) => s.criticalOnly);
  const setCriticalOnly = useStore((s) => s.setCriticalOnly);
  const repeatOnly = useStore((s) => s.repeatOnly);
  const setRepeatOnly = useStore((s) => s.setRepeatOnly);
  const activeLayer = useStore((s) => s.activeLayer);
  const setLayer = useStore((s) => s.setLayer);
  const planMode = useStore((s) => s.planMode);

  if (planMode) return null;

  const stations = [...data.stations].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-4 bg-slate-1 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-text-secondary">
          <span id="tb-station">My station</span>
          <select aria-labelledby="tb-station" className={FIELD} value={stationFilter ?? ""}
            onChange={(e) => setStation(e.target.value === "" ? null : e.target.value)}>
            <option value="">All Bengaluru</option>
            {stations.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
          </select>
        </label>

        <label className="flex items-center gap-2 text-xs text-text-secondary">
          <span id="tb-sort">Sort</span>
          <select aria-labelledby="tb-sort" className={FIELD} value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}>
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-text-primary">
          <input type="checkbox"
            className="h-4 w-4 shrink-0 cursor-pointer rounded-sm border-slate-4 bg-slate-2 accent-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
            checked={criticalOnly} onChange={(e) => setCriticalOnly(e.target.checked)} />
          Critical only
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-text-primary">
          <input type="checkbox"
            className="h-4 w-4 shrink-0 cursor-pointer rounded-sm border-slate-4 bg-slate-2 accent-accent-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
            checked={repeatOnly} onChange={(e) => setRepeatOnly(e.target.checked)} />
          Repeat offenders only
        </label>
      </div>

      <div role="radiogroup" aria-label="Map layers" className="flex items-center gap-0.5 rounded-md border border-slate-4 bg-slate-2 p-0.5">
        {LAYER_OPTIONS.map((o) => {
          const active = o.value === activeLayer;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={active}
              onClick={() => setLayer(o.value)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
                active ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:text-text-primary"
              }`}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
```

(Note: the layer control uses simple `role="radio"` buttons with `aria-checked`; the roving-tabindex keyboard handler from the old Sidebar is a nice-to-have but not required for this relocation — a later polish task may re-add arrow-key nav. Each radio is individually focusable here.)

- [ ] **Step 4: Run to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/hotspots-toolbar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/hotspots/HotspotsToolbar.tsx web/__tests__/hotspots-toolbar.test.tsx
git commit -m "feat(web): HotspotsToolbar — relocated My station / Sort / Filters / Map layers"
```

---

### Task 4: HotspotsPage + AppShell wiring

**Files:**
- Create: `web/components/pages/HotspotsPage.tsx`
- Modify: `web/components/shell/AppShell.tsx`
- Test: `web/__tests__/hotspots-page.test.tsx`, `web/__tests__/shell.test.tsx`

**Interfaces:**
- Consumes: `HotspotsToolbar`, `MiddlePane`, `MapView`, `Dossier`, `AppData`.
- Produces: `HotspotsPage({ data }: { data: AppData })` — vertical stack: `HotspotsToolbar` on top, then the existing two-column body (MiddlePane left, `<main role="region" aria-label="Map">` with MapView + Dossier right). AppShell renders it when `view === "hotspots"`.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/hotspots-page.test.tsx` (mock MapView for jsdom):
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));

import HotspotsPage from "../components/pages/HotspotsPage";

const data = { hotspots: [], stations: [], offenders: [], coverage: { curve: [] } } as unknown as AppData;
const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("HotspotsPage", () => {
  it("renders the toolbar, the worklist tablist, and the map", () => {
    render(<HotspotsPage data={data} />);
    expect(screen.getByRole("radiogroup", { name: /map layers/i })).toBeTruthy(); // toolbar
    expect(screen.getByRole("tablist", { name: /worklist/i })).toBeTruthy();      // middle pane
    expect(screen.getByTestId("map")).toBeTruthy();
  });
});
```
Also extend `web/__tests__/shell.test.tsx`: mock both MapView and OverviewPage; assert default `view` renders the Hotspots toolbar+map (not OverviewPage), and `setView("overview")` renders OverviewPage.

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/hotspots-page.test.tsx __tests__/shell.test.tsx`
Expected: FAIL — module not found / AppShell not wired.

- [ ] **Step 3: Implement `HotspotsPage`**

Create `web/components/pages/HotspotsPage.tsx`:
```tsx
import type { AppData } from "@/lib/types";
import HotspotsToolbar from "@/components/hotspots/HotspotsToolbar";
import MiddlePane from "@/components/panes/MiddlePane";
import MapView from "@/components/map/MapView";
import Dossier from "@/components/dossier/Dossier";

export interface HotspotsPageProps { data: AppData; }

/**
 * Operational console as a page: a top toolbar (My station / Sort / Filters /
 * Map layers) over the working-set pane (worklist tabs) and the map region
 * with the docked Dossier. Patrol-plan mode still takes over the middle pane
 * via MiddlePane's own planMode path; the toolbar hides itself in plan mode.
 */
export default function HotspotsPage({ data }: HotspotsPageProps) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <HotspotsToolbar data={data} />
      <div className="flex flex-1 overflow-hidden">
        <MiddlePane data={data} />
        <main role="region" aria-label="Map" className="relative flex-1 overflow-hidden bg-slate-0">
          <MapView hotspots={data.hotspots} />
          <Dossier hotspots={data.hotspots} />
        </main>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Wire AppShell**

In `web/components/shell/AppShell.tsx`, replace the inline console else-branch with `<HotspotsPage>`. Remove the now-unused imports (`MiddlePane`, `MapView`, `Dossier`) since HotspotsPage owns them:
```tsx
"use client";

import type { AppData } from "@/lib/types";
import { useStore } from "@/lib/store";
import Header from "@/components/shell/Header";
import Sidebar from "@/components/shell/Sidebar";
import OverviewPage from "@/components/pages/OverviewPage";
import HotspotsPage from "@/components/pages/HotspotsPage";

export interface AppShellProps { data: AppData; }

/**
 * App frame: Header on top, then the nav Sidebar and a body that is the
 * Overview page or the Hotspots page (the operational console), chosen by
 * store.view (default "hotspots"). The Sidebar stays mounted across both.
 */
export default function AppShell({ data }: AppShellProps) {
  const view = useStore((s) => s.view);
  return (
    <div className="flex h-screen flex-col bg-slate-0">
      <Header data={data} />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar data={data} />
        {view === "overview" ? <OverviewPage data={data} /> : <HotspotsPage data={data} />}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/hotspots-page.test.tsx __tests__/shell.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/pages/HotspotsPage.tsx web/components/shell/AppShell.tsx web/__tests__/hotspots-page.test.tsx web/__tests__/shell.test.tsx
git commit -m "feat(web): HotspotsPage (toolbar + worklist + map) wired into AppShell"
```

---

### Task 5: Sidebar → pure vertical nav

**Files:**
- Modify (rewrite): `web/components/shell/Sidebar.tsx`
- Test: `web/__tests__/sidebar.test.tsx` (new) and update any existing Sidebar test

**Interfaces:**
- Consumes: `useStore` (`view`/`setView`, `planMode`/`enterPlan`/`exitPlan`), `AppData` (no longer needs the station list, but keep the `data` prop signature so AppShell's `<Sidebar data={data}>` call is unchanged).
- Produces: a nav-only Sidebar — a vertical list of nav items (Overview, Hotspots) stacked one above the other, and the Build-patrol button pinned at the bottom (`mt-auto`). NONE of the old controls (My station / Sort / Filters / Map layers) remain.

This task is LAST so the controls already live in the toolbar (Task 3) and on the Hotspots page (Task 4) before they're removed from the Sidebar — the app is never missing a control between commits.

- [ ] **Step 1: Write the failing test**

Create `web/__tests__/sidebar.test.tsx`:
```tsx
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import Sidebar from "../components/shell/Sidebar";
import type { AppData } from "../lib/types";

const data = { stations: [] } as unknown as AppData;
const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("Sidebar (nav only)", () => {
  it("renders Overview + Hotspots nav and the patrol button, stacked", () => {
    render(<Sidebar data={data} />);
    expect(screen.getByRole("button", { name: /overview/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /hotspots/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /build patrol plan/i })).toBeTruthy();
  });

  it("does NOT render the relocated controls", () => {
    render(<Sidebar data={data} />);
    expect(screen.queryByLabelText(/my station/i)).toBeNull();
    expect(screen.queryByLabelText(/critical only/i)).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: /map layers/i })).toBeNull();
  });

  it("nav switches the view and marks the active item", () => {
    render(<Sidebar data={data} />);
    fireEvent.click(screen.getByRole("button", { name: /overview/i }));
    expect(useStore.getState().view).toBe("overview");
    expect(screen.getByRole("button", { name: /overview/i }).getAttribute("aria-current")).toBe("page");
  });
});
```
If an existing `web/__tests__/keyboard-nav.test.tsx` or similar asserts the old Sidebar layer radios / station select, update it to target the toolbar instead, or remove the Sidebar-specific portion (the layer radiogroup now lives in HotspotsToolbar — its keyboard test, if any, moves with it or is dropped if the toolbar uses plain radios).

- [ ] **Step 2: Run to verify it fails**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/sidebar.test.tsx`
Expected: FAIL — Sidebar still renders the old controls / no nav buttons.

- [ ] **Step 3: Rewrite the Sidebar as nav**

Replace `web/components/shell/Sidebar.tsx` with:
```tsx
"use client";

import { useStore, type View } from "@/lib/store";
import type { AppData } from "@/lib/types";

const NAV: { id: View; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "hotspots", label: "Hotspots" },
];

export interface SidebarProps { data: AppData; }

/**
 * Primary navigation rail. Vertical nav items (Overview / Hotspots) stacked
 * one above the other, with the Build-patrol action pinned at the bottom. The
 * operational controls live in the Hotspots page toolbar, not here.
 */
export default function Sidebar(_props: SidebarProps) {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const planMode = useStore((s) => s.planMode);
  const enterPlan = useStore((s) => s.enterPlan);
  const exitPlan = useStore((s) => s.exitPlan);

  return (
    <nav
      role="navigation"
      aria-label="Pages"
      className="flex w-[200px] shrink-0 flex-col gap-1 border-r border-slate-4 bg-slate-1 px-3 py-4"
    >
      {NAV.map(({ id, label }) => {
        const active = id === view;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3 py-2 text-left text-sm font-medium transition-colors duration-100 ease-in-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary ${
              active ? "bg-accent-primary/15 text-accent-primary" : "text-text-secondary hover:bg-slate-2 hover:text-text-primary"
            }`}
          >
            {label}
          </button>
        );
      })}

      <div className="mt-auto pt-2">
        {planMode ? (
          <button
            type="button"
            onClick={exitPlan}
            className="w-full rounded-md border border-slate-4 bg-slate-2 px-3 py-2 text-sm font-medium text-text-primary transition-colors duration-100 ease-in-out hover:border-slate-5 hover:bg-slate-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
          >
            Back to worklist
          </button>
        ) : (
          <button
            type="button"
            onClick={enterPlan}
            className="w-full rounded-md bg-accent-primary px-3 py-2 text-sm font-semibold text-slate-0 transition-colors duration-100 ease-in-out hover:bg-accent-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary"
          >
            Build patrol plan
          </button>
        )}
      </div>
    </nav>
  );
}
```
(The `data` prop is kept in the signature so AppShell's call site is unchanged, even though the nav no longer reads the station list. The `_props` name signals it's intentionally unused.)

- [ ] **Step 4: Run to verify it passes**

Run: `cd /home/ask/strait-ai/web && npx vitest run __tests__/sidebar.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /home/ask/strait-ai
git add web/components/shell/Sidebar.tsx web/__tests__/sidebar.test.tsx web/__tests__/keyboard-nav.test.tsx
git commit -m "feat(web): Sidebar becomes pure vertical nav (Overview / Hotspots + patrol)"
```

---

### Task 6: Full-suite regression + static build + impeccable polish

**Files:**
- Polish edits to the toolbar / sidebar / page as the design review surfaces them. Source changes only where a real issue is found.

- [ ] **Step 1: Run the entire web suite**

Run: `cd /home/ask/strait-ai/web && npx vitest run`
Expected: all pass. Fix any stale assertion left over from the restructure (a test that still expects `view: "console"`, the old Sidebar controls, or the briefing in the middle pane) — update assertions to the new structure, don't hack the app.

- [ ] **Step 2: Verify static export builds**

Run: `cd /home/ask/strait-ai/web && npm run build`
Expected: build succeeds. If it fails, STOP and report.

- [ ] **Step 3: impeccable craft pass on the Hotspots toolbar + nav Sidebar**

Apply the **impeccable** skill to `HotspotsToolbar`, the nav `Sidebar`, and `HotspotsPage`. Check: the toolbar controls align and wrap cleanly (don't overflow on narrow widths), the segmented layer control reads as one unit, the nav items have clear active/hover states and good vertical rhythm, contrast holds (≥4.5:1 body text), no banned patterns. Verify the toolbar doesn't crowd — group the left controls, keep Map layers clearly separated on the right. Make the targeted edits it surfaces; re-run the suite after edits.

Run: `cd /home/ask/strait-ai/web && npx vitest run`
Expected: still all pass.

- [ ] **Step 4: Commit any polish**

```bash
cd /home/ask/strait-ai
git add -A
git commit -m "polish(web): impeccable pass on Hotspots toolbar + nav sidebar"
```
(If no fixes were needed, skip the commit.)

---

## Self-Review

**1. Spec coverage:**
- §4 architecture (view rename, AppShell body swap) → Tasks 1, 4. ✓
- §5 store change + HotspotCards call site → Task 1. ✓
- §6 Sidebar nav-only → Task 5. ✓
- §7 HotspotsPage + toolbar → Tasks 3, 4. ✓
- §8 DailyBriefing removal → Task 2. ✓
- §11 testing → every task is TDD; absence-assertions for the removed briefing (Task 2) and removed Sidebar controls (Task 5). ✓
- §3 preserve operational behavior / temperament → MapView/Dossier never modified (only recomposed in HotspotsPage); confirmed in Tasks 3, 4. ✓

**2. Placeholder scan:** No TBD/TODO; every step has complete code or an exact edit. The keyboard-nav note in Task 3 is a deliberate, stated simplification (plain radios), not a placeholder.

**3. Type consistency:** `View = "overview" | "hotspots"` defined in Task 1, used in Tasks 4, 5. The toolbar's store fields/setters (`stationFilter`/`setStation`, `sort`/`setSort`, `criticalOnly`/`setCriticalOnly`, `repeatOnly`/`setRepeatOnly`, `activeLayer`/`setLayer`) match the existing store exactly. `HotspotsToolbar({ data })` / `HotspotsPage({ data })` / `Sidebar({ data })` prop shapes consistent. ✓

**Ordering rationale:** store rename + call-sites (1) → remove briefing (2) → build toolbar (3) → build page + wire (4) → strip sidebar LAST (5). Controls exist in their new home before being removed from the old one, so the app is never missing functionality between commits.

---

## Execution Handoff

Built via **superpowers:subagent-driven-development** — fresh implementer per task, task review (spec + quality) after each, broad whole-branch review at the end. Branch off `main`.
