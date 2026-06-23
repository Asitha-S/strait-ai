import { create } from "zustand";
import type { TeamRoute } from "@/lib/patrol";

export type Tab = "hotspots" | "stations" | "offenders";
export type SortKey = "impact" | "volume" | "worsening" | "forecast";
export type Layer = "impact" | "forecast" | "enforcement" | "temperament";
export type View = "overview" | "hotspots" | "forecast" | "patrol";

interface StoreState {
  activeTab: Tab;
  stationFilter: string | null;
  sort: SortKey;
  criticalOnly: boolean;
  repeatOnly: boolean;
  activeLayer: Layer;
  selectedCellId: string | null;
  planK: number;
  view: View;
  selectedStation: string | null;
  teamRoutes: TeamRoute[];
  baselineMode: boolean;
  setTab: (tab: Tab) => void;
  setStation: (name: string | null) => void;
  setSort: (sort: SortKey) => void;
  setCriticalOnly: (v: boolean) => void;
  setRepeatOnly: (v: boolean) => void;
  setLayer: (layer: Layer) => void;
  selectCell: (id: string | null) => void;
  setPlanK: (k: number) => void;
  setView: (v: View) => void;
  setSelectedStation: (name: string | null) => void;
  setTeamRoutes: (routes: TeamRoute[]) => void;
  setBaselineMode: (enabled: boolean) => void;
}

export const useStore = create<StoreState>((set) => ({
  activeTab: "hotspots",
  stationFilter: null,
  sort: "impact",
  criticalOnly: false,
  repeatOnly: false,
  activeLayer: "impact",
  selectedCellId: null,
  planK: 20,
  view: "overview",
  selectedStation: null,
  teamRoutes: [],
  baselineMode: false,
  setTab: (activeTab) => set({ activeTab }),
  // selecting a station scopes the worklist, so jump back to the worklist tab
  setStation: (stationFilter) => set({ stationFilter, activeTab: "hotspots" }),
  setSort: (sort) => set({ sort }),
  setCriticalOnly: (criticalOnly) => set({ criticalOnly }),
  setRepeatOnly: (repeatOnly) => set({ repeatOnly }),
  setLayer: (activeLayer) => set({ activeLayer }),
  selectCell: (selectedCellId) => set({ selectedCellId }),
  setPlanK: (planK) => set({ planK }),
  setView: (view) => set({ view }),
  setSelectedStation: (selectedStation) => set({ selectedStation }),
  setTeamRoutes: (teamRoutes) => set({ teamRoutes }),
  setBaselineMode: (baselineMode) => set({ baselineMode }),
}));
