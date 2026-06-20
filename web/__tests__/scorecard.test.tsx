import { render, screen } from "@testing-library/react";
import Scorecard from "../components/panels/Scorecard";
import { useStore } from "../lib/store";
import hotspotsFixture from "./fixtures/hotspots.json";
import metaFixture from "./fixtures/meta.json";
import type { Hotspot, Meta } from "../lib/types";

const hotspots = hotspotsFixture as Hotspot[];
const meta = metaFixture as Meta;

describe("Scorecard", () => {
  beforeEach(() => {
    useStore.setState({ selectedCellId: null });
  });

  it("renders the selected cell's CIS, a top subtype, and the honest severity-mix label", () => {
    const selected = hotspots[0]; // gap_tier "under"; meta.gap_divergence_ok is false
    useStore.setState({ selectedCellId: selected.cell_id });

    render(<Scorecard hotspots={hotspots} meta={meta} />);

    expect(screen.getByText(selected.cis_100.toFixed(0))).toBeInTheDocument();
    expect(screen.getByText(selected.top_subtypes[0])).toBeInTheDocument();

    const mixLabel = screen.getByText(
      /severity-mix: high-severity profile, lighter ticketing \(divergence not statistically established\)/
    );
    expect(mixLabel).toBeInTheDocument();

    // Never overclaim.
    expect(screen.queryByText(/blind spot/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ignored/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/hidden congestion/i)).not.toBeInTheDocument();
  });

  it("renders an empty/prompt state when no cell is selected", () => {
    useStore.setState({ selectedCellId: null });

    render(<Scorecard hotspots={hotspots} meta={meta} />);

    expect(screen.getByText(/no hotspot selected/i)).toBeInTheDocument();
    expect(screen.getByText(/click a cell on the map/i)).toBeInTheDocument();
  });
});
