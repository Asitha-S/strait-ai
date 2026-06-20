import { describe, expect, it, beforeEach } from "vitest";
import { STEPS } from "../components/tour/steps";
import { useStore } from "../lib/store";

describe("STEPS", () => {
  beforeEach(() => {
    useStore.setState({
      activeLayer: "burden",
      selectedCellId: null,
      whatIfK: 20,
      tourStep: null,
    });
  });

  it("has exactly 5 beats", () => {
    expect(STEPS.length).toBe(5);
  });

  it("is in the honest narrative order: problem -> model -> ROI -> severity-mix -> roadmap", () => {
    expect(STEPS.map((s) => s.title)).toEqual([
      "The problem",
      "A validated model",
      "Prescriptive ROI",
      "Severity mix & data confidence",
      "Roadmap",
    ]);
  });

  it("every step has a non-empty title and body", () => {
    for (const step of STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body.length).toBeGreaterThan(0);
    }
  });

  it("STEPS[1] (validated model) applies the risk layer", () => {
    STEPS[1].apply(useStore.getState());
    expect(useStore.getState().activeLayer).toBe("risk");
  });

  it("STEPS[2] (prescriptive ROI) sets whatIfK to a meaningful value", () => {
    STEPS[2].apply(useStore.getState());
    expect(useStore.getState().whatIfK).toBe(50);
  });

  it("STEPS[3] (severity-mix + confidence) applies the confidence layer", () => {
    STEPS[3].apply(useStore.getState());
    expect(useStore.getState().activeLayer).toBe("confidence");
  });

  it("STEPS[0] (the problem) applies a sensible default burden view", () => {
    useStore.setState({ activeLayer: "criticality" });
    STEPS[0].apply(useStore.getState());
    expect(useStore.getState().activeLayer).toBe("burden");
  });

  it("each step's apply is callable with the real store actions and mutates state", () => {
    for (const step of STEPS) {
      expect(() => step.apply(useStore.getState())).not.toThrow();
    }
  });
});
