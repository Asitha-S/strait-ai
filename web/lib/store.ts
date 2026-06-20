import { create } from "zustand";

export type Layer = "burden" | "risk" | "criticality" | "confidence";

interface StoreState {
  activeLayer: Layer;
  selectedCellId: string | null;
  whatIfK: number;
  tourStep: number | null;
  setLayer: (layer: Layer) => void;
  selectCell: (id: string | null) => void;
  setK: (k: number) => void;
  setTourStep: (step: number | null) => void;
}

export const useStore = create<StoreState>((set) => ({
  activeLayer: "burden",
  selectedCellId: null,
  whatIfK: 20,
  tourStep: null,
  setLayer: (layer) => set({ activeLayer: layer }),
  selectCell: (id) => set({ selectedCellId: id }),
  setK: (k) => set({ whatIfK: k }),
  setTourStep: (step) => set({ tourStep: step }),
}));
