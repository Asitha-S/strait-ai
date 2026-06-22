import { create } from "zustand";

export type Tab = "hotspots" | "stations" | "offenders";
export type SortKey = "impact" | "volume" | "worsening" | "forecast";
export type Layer = "impact" | "forecast" | "enforcement" | "temperament";
export type View = "overview" | "hotspots" | "forecast";

interface StoreState {
  activeTab: Tab;
  stationFilter: string | null;
  sort: SortKey;
  criticalOnly: boolean;
  repeatOnly: boolean;
  activeLayer: Layer;
  selectedCellId: string | null;
  planMode: boolean;
  planK: number;
  view: View;
  selectedStation: string | null;
  setTab: (tab: Tab) => void;
  setStation: (name: string | null) => void;
  setSort: (sort: SortKey) => void;
  setCriticalOnly: (v: boolean) => void;
  setRepeatOnly: (v: boolean) => void;
  setLayer: (layer: Layer) => void;
  selectCell: (id: string | null) => void;
  enterPlan: () => void;
  exitPlan: () => void;
  setPlanK: (k: number) => void;
  setView: (v: View) => void;
  setSelectedStation: (name: string | null) => void;
}

export const useStore = create<StoreState>((set) => ({
  activeTab: "hotspots",
  stationFilter: null,
  sort: "impact",
  criticalOnly: false,
  repeatOnly: false,
  activeLayer: "impact",
  selectedCellId: null,
  planMode: false,
  planK: 20,
  view: "hotspots",
  selectedStation: null,
  setTab: (activeTab) => set({ activeTab }),
  // selecting a station scopes the worklist, so jump back to the worklist tab
  setStation: (stationFilter) => set({ stationFilter, activeTab: "hotspots" }),
  setSort: (sort) => set({ sort }),
  setCriticalOnly: (criticalOnly) => set({ criticalOnly }),
  setRepeatOnly: (repeatOnly) => set({ repeatOnly }),
  setLayer: (activeLayer) => set({ activeLayer }),
  selectCell: (selectedCellId) => set({ selectedCellId }),
  enterPlan: () => set({ planMode: true }),
  exitPlan: () => set({ planMode: false }),
  setPlanK: (planK) => set({ planK }),
  setView: (view) => set({ view }),
  setSelectedStation: (selectedStation) => set({ selectedStation }),
}));
