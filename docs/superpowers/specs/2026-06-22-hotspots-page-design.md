# Strait AI — Hotspots Page + Sidebar-as-Nav Design

**Date:** 2026-06-22
**Status:** Approved design, ready for implementation plan
**Scope:** Restructure the operational console into a proper "Hotspots" page, turn the
Sidebar into pure page-navigation, and move the operational controls into a top toolbar on
the Hotspots page. Second page of the dashboard redesign (after Overview, now merged).

---

## 1. Problem

After the Overview page merged, the Sidebar is a hybrid: it carries a Console|Overview view
toggle AND the operational controls (My station / Sort / Filters / Map layers / Build patrol
plan). That conflates navigation with operation. The operational console is also not yet a
named page — it's the "console" view. And the DailyBriefing now appears in BOTH the Overview
page and the operational middle pane (duplicated).

## 2. Goal

- Make the operational console a first-class **Hotspots page**.
- Turn the **Sidebar into pure navigation**: Overview, Hotspots, and the pinned Build-patrol
  button — nothing else.
- Move the operational controls (My station / Sort / Filters / Map layers) **into a top
  toolbar on the Hotspots page**.
- Remove the **DailyBriefing from the Hotspots page** (it stays on Overview only — no
  duplication).

## 3. Scope & Constraints (locked)

- **Static, offline, no backend.** No new data, no new fetching. Pure UI restructure over the
  already-loaded `AppData`.
- **Preserve all operational behavior.** The worklist tabs (Hotspots/Stations/Offenders), the
  map (MapView + layers + Legend), the docked Dossier, and patrol-plan mode all keep working
  exactly as today. The collaborator **Temperament** map layer flows through MapView/Dossier —
  do NOT change MapView/Dossier or any prop.
- **No logic change to the controls.** My station / Sort / Filters / Map layers read & write
  the SAME existing store fields (`stationFilter`, `sort`, `criticalOnly`, `repeatOnly`,
  `activeLayer`); only their UI location/layout changes.
- **Honesty stance (LOCKED).** Real data only; no "Live Data"/accuracy/growth-%/model-quality
  text. (Unchanged — this restructure adds no copy.)
- **credible-dark tokens are the source of truth.** Reuse existing token classes; no re-skin.
- **DailyBriefing component itself is not modified** — it's only removed from the MiddlePane
  render (it stays on the Overview page where it already lives).

## 4. Architecture

The store's `view` axis gains a third value and the operational view is renamed from
`"console"` to `"hotspots"`:

```ts
export type View = "overview" | "hotspots";   // was "console" | "overview"
view: View;                                    // default "hotspots" (app opens on the ops page)
setView: (v: View) => void;
```

`AppShell` swaps its body on `view`:
- `view === "overview"` → `<OverviewPage data={data} />` (unchanged).
- `view === "hotspots"` → `<HotspotsPage data={data} />` (NEW — the toolbar + the existing
  worklist/map body).

The Header and the (now slim, nav-only) Sidebar stay mounted in both views.

```
AppShell ("use client", reads view)
├── Header                       (unchanged)
└── body row
    ├── Sidebar                  (NAV ONLY: Overview / Hotspots + pinned Build-patrol)
    └── view === "overview" ? OverviewPage
                             : HotspotsPage   (toolbar + MiddlePane + Map/Dossier)
```

## 5. Store change

- Rename the `View` union value `"console"` → `"hotspots"`; default `view: "hotspots"`.
- `selectCell` from HotspotCards on Overview must land on the Hotspots page: the Overview
  hotspot-card click currently calls `setView("console")`; it becomes `setView("hotspots")`.
  (Update that call site in `HotspotCards.tsx`.)
- All other store fields unchanged (`stationFilter`, `sort`, `criticalOnly`, `repeatOnly`,
  `activeLayer`, `selectedCellId`, `planMode`, `planK`, `activeTab`, and setters).

## 6. Sidebar — pure navigation

`Sidebar.tsx` is stripped to navigation. It keeps `role="complementary"`-style chrome but its
body becomes:

```
┌──────────────┐
│  Overview    │   nav button → setView("overview")
│ ▸Hotspots    │   nav button → setView("hotspots")  (active style = accent)
│              │
│   (spacer, mt-auto)
│              │
│ Build patrol │   the EXISTING patrol button, pinned bottom (enterPlan / exitPlan),
│    plan      │   same position and behavior as today
└──────────────┘
```

**Removed from the Sidebar** (relocated to the Hotspots toolbar in §7): the "My station"
select, the "Sort" select, the "Filters" fieldset (Critical only / Repeat offenders only), and
the "Map layers" radiogroup. Their store wiring moves with them — the Sidebar no longer reads
`stationFilter`/`sort`/`criticalOnly`/`repeatOnly`/`activeLayer`.

The nav buttons use the established active treatment (`bg-accent-primary/15 text-accent-primary`
for active, `text-text-secondary hover:...` otherwise), `aria-current="page"` on the active
one. The patrol button keeps its existing styling and bottom (`mt-auto`) position.

## 7. HotspotsPage — top toolbar + worklist/map body

A new `components/pages/HotspotsPage.tsx`:

```
┌ HOTSPOTS PAGE ─────────────────────────────────────────────────────────┐
│ TOOLBAR:  [My station ▾] [Sort ▾] ☐ Critical  ☐ Repeat   ·   Map layers:│
│           left group                                  [Impact|Forecast|  │
│                                                        Enforcement|Temp] │  (segmented, right)
├──────────────────────┬──────────────────────────────────────────────────┤
│ MiddlePane           │              map + Dossier                        │
│ (worklist tabs,      │              (MapView + Legend, docked Dossier)   │
│  NO DailyBriefing)   │                                                   │
└──────────────────────┴──────────────────────────────────────────────────┘
```

- **Toolbar** (a new `components/hotspots/HotspotsToolbar.tsx`): a horizontal bar above the
  body. Left: My station select + Sort select + the two filter checkboxes, as compact inline
  controls. Right: Map layers as a **segmented control** (the four layers: Impact / Forecast /
  Enforcement / Temperament). All wired to the existing store fields — moved, not rewritten.
  Keep the existing ARIA roles where natural (the layer control stays a radiogroup; the
  selects stay labelled selects). When `planMode` is on, the toolbar may be hidden or disabled
  (the plan takes over the middle pane) — hide it for simplicity, matching today's plan-mode
  takeover.
- **Body**: the existing `MiddlePane` (with the DailyBriefing line removed) on the left, and
  the existing `<main role="region" aria-label="Map">` with `MapView` + `Dossier` on the
  right. Patrol-plan mode still replaces the MiddlePane content via the existing `planMode`
  path inside MiddlePane.

## 8. DailyBriefing removal from Hotspots

In `MiddlePane.tsx`, remove the `<DailyBriefing data={data} />` render (line ~68) and its
import. The worklist tablist then sits at the top of the pane. The DailyBriefing component file
is unchanged and still used by the Overview page.

## 9. Components & files

- **Modify** `web/lib/store.ts` — `View` union `"console"`→`"hotspots"`, default `"hotspots"`.
- **Modify** `web/components/overview/HotspotCards.tsx` — `setView("console")` →
  `setView("hotspots")`.
- **Rewrite** `web/components/shell/Sidebar.tsx` — nav-only (Overview / Hotspots + patrol
  button); remove the relocated controls.
- **Create** `web/components/hotspots/HotspotsToolbar.tsx` — the top toolbar (My station /
  Sort / Filters / Map layers), wired to existing store fields.
- **Create** `web/components/pages/HotspotsPage.tsx` — toolbar + MiddlePane + Map/Dossier body.
- **Modify** `web/components/panes/MiddlePane.tsx` — remove DailyBriefing.
- **Modify** `web/components/shell/AppShell.tsx` — render HotspotsPage when `view ===
  "hotspots"`, OverviewPage when `"overview"`.

## 10. Error handling

No new data paths. Pure store-state + layout. The view toggle and controls cannot error;
existing load/error states in `page.tsx` are untouched.

## 11. Testing

Vitest + @testing-library/react:
- **Store:** `view` default is `"hotspots"`; `setView("overview")` switches; the union no
  longer has `"console"`.
- **Sidebar:** renders ONLY the Overview/Hotspots nav + the patrol button; does NOT render the
  My-station/Sort/Filters/Map-layers controls (assert their absence); nav click calls
  `setView`.
- **HotspotsToolbar:** renders My station / Sort / the two filter checkboxes / the 4-layer
  segmented control; changing each calls the right existing setter (`setStation`, `setSort`,
  `setCriticalOnly`, `setRepeatOnly`, `setLayer`).
- **MiddlePane:** no longer renders the DailyBriefing (assert the briefing text/section is
  absent); the worklist tablist still renders.
- **HotspotsPage / AppShell:** `view === "hotspots"` renders the toolbar + map; `view ===
  "overview"` renders OverviewPage; default view is hotspots.
- **HotspotCards:** clicking a card sets `view: "hotspots"` (not `"console"`) + the cell.
- Update any existing test that referenced `view: "console"` or asserted the old Sidebar
  controls / the briefing in the middle pane — to match the new structure (legit contract
  change, not a weakened assertion).

## 12. Success criteria

- Sidebar is nav-only (Overview / Hotspots + pinned Build-patrol); the four control groups are
  gone from it.
- Hotspots page shows the controls in a top toolbar; they drive the worklist/map exactly as
  before (same store fields).
- DailyBriefing appears only on Overview, not on the Hotspots page.
- Map / layers / Dossier / patrol-plan / Temperament all work unchanged.
- Default view is the Hotspots page (app opens operational, as today); Overview reachable from
  the nav; the Overview hotspot-cards jump to the Hotspots page with the cell selected.
- Tests + static build green; credible-dark tokens preserved; honesty stance intact.

## 13. Out of scope (this spec)

- The remaining pages (Analytics, Stations, Patrol-as-page, Forecast) — separate specs.
- Recovering the parked Forecast page — deferred.
- Any change to MapView / Dossier / the worklist tabs' internals / PatrolPlan — only their
  composition/location changes, not their behavior.
- Any pipeline/artifact change.
