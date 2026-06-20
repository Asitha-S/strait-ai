import { render, screen, fireEvent, act } from "@testing-library/react";
import CoveragePanel from "../components/panels/CoveragePanel";
import { useStore } from "../lib/store";
import { coverageAtK } from "../lib/patrol";
import coverageFixture from "./fixtures/coverage.json";
import hotspotsFixture from "./fixtures/hotspots.json";
import type { Coverage, Hotspot } from "../lib/types";

const coverage = coverageFixture as Coverage;
const hotspots = hotspotsFixture as Hotspot[];

function formatPct(c: number): string {
  return (c * 100).toFixed(c < 0.1 ? 1 : 0);
}

describe("CoveragePanel", () => {
  beforeEach(() => {
    useStore.setState({ whatIfK: 2 });
  });

  it("renders a headline coverage % that equals coverageAtK(coverage, whatIfK), not a re-sum", () => {
    render(<CoveragePanel coverage={coverage} hotspots={hotspots} />);

    const expectedPct = formatPct(coverageAtK(coverage, 2));
    expect(screen.getByTestId("coverage-pct")).toHaveTextContent(`${expectedPct}%`);
  });

  it("updates the displayed % to match coverageAtK when whatIfK changes via the store", () => {
    render(<CoveragePanel coverage={coverage} hotspots={hotspots} />);

    act(() => {
      useStore.setState({ whatIfK: 3 });
    });

    const expectedPct = formatPct(coverageAtK(coverage, 3));
    expect(screen.getByTestId("coverage-pct")).toHaveTextContent(`${expectedPct}%`);
  });

  it("updates the displayed % to match coverageAtK when the slider is moved", () => {
    render(<CoveragePanel coverage={coverage} hotspots={hotspots} />);

    const slider = screen.getByLabelText(/patrol units/i);
    fireEvent.change(slider, { target: { value: "1" } });

    const expectedPct = formatPct(coverageAtK(coverage, 1));
    expect(screen.getByTestId("coverage-pct")).toHaveTextContent(`${expectedPct}%`);
    expect(useStore.getState().whatIfK).toBe(1);
  });

  it("renders an empty state when the curve is unavailable", () => {
    const emptyCoverage: Coverage = {
      ...coverage,
      curve: [],
      curve_max_k: 0,
    };
    render(<CoveragePanel coverage={emptyCoverage} hotspots={hotspots} />);

    expect(screen.getByText(/coverage curve unavailable/i)).toBeInTheDocument();
  });
});
