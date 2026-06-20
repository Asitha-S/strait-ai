import { useStore } from "../lib/store";

describe("useStore", () => {
  beforeEach(() => {
    useStore.setState({
      activeLayer: "burden",
      selectedCellId: null,
      whatIfK: 20,
      tourStep: null,
    });
  });

  test("initial state", () => {
    const state = useStore.getState();
    expect(state.activeLayer).toBe("burden");
    expect(state.selectedCellId).toBeNull();
    expect(state.whatIfK).toBe(20);
    expect(state.tourStep).toBeNull();
  });

  test("setLayer updates activeLayer", () => {
    useStore.getState().setLayer("risk");
    expect(useStore.getState().activeLayer).toBe("risk");

    useStore.getState().setLayer("criticality");
    expect(useStore.getState().activeLayer).toBe("criticality");

    useStore.getState().setLayer("confidence");
    expect(useStore.getState().activeLayer).toBe("confidence");
  });

  test("selectCell updates selectedCellId", () => {
    useStore.getState().selectCell("cell-123");
    expect(useStore.getState().selectedCellId).toBe("cell-123");

    useStore.getState().selectCell(null);
    expect(useStore.getState().selectedCellId).toBeNull();
  });

  test("setK updates whatIfK", () => {
    useStore.getState().setK(50);
    expect(useStore.getState().whatIfK).toBe(50);

    useStore.getState().setK(100);
    expect(useStore.getState().whatIfK).toBe(100);
  });

  test("setTourStep updates tourStep", () => {
    useStore.getState().setTourStep(2);
    expect(useStore.getState().tourStep).toBe(2);

    useStore.getState().setTourStep(0);
    expect(useStore.getState().tourStep).toBe(0);

    useStore.getState().setTourStep(null);
    expect(useStore.getState().tourStep).toBeNull();
  });
});
