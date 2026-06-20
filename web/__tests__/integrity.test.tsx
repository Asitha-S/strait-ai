import { render, screen } from "@testing-library/react";
import IntegrityBadge from "../components/panels/IntegrityBadge";
import metaFixture from "./fixtures/meta.json";
import type { Meta } from "../lib/types";

const baseMeta = metaFixture as Meta;

describe("IntegrityBadge", () => {
  it("shows the not-established variant with the live rho when gap_divergence_ok is false", () => {
    const meta: Meta = {
      ...baseMeta,
      gap_divergence_ok: false,
      gap_rank_correlation: 0.9139754287008014,
    };
    render(<IntegrityBadge meta={meta} />);

    const status = screen.getByTestId("integrity-status");
    expect(status).toHaveTextContent(/not established/i);
    expect(status).toHaveTextContent("0.91");
  });

  it("shows the established variant with the live rho when gap_divergence_ok is true", () => {
    const meta: Meta = {
      ...baseMeta,
      gap_divergence_ok: true,
      gap_rank_correlation: 0.42,
    };
    render(<IntegrityBadge meta={meta} />);

    const status = screen.getByTestId("integrity-status");
    expect(status).toHaveTextContent(/established/i);
    expect(status).not.toHaveTextContent(/not established/i);
    expect(status).toHaveTextContent("0.42");
  });
});
