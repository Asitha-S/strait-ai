import { render, screen } from "@testing-library/react";
import ValidationPanel from "../components/panels/ValidationPanel";
import validationFixture from "./fixtures/validation.json";
import metaFixture from "./fixtures/meta.json";
import type { Meta, Validation } from "../lib/types";

const validation = validationFixture as Validation;
const meta = metaFixture as Meta;

describe("ValidationPanel", () => {
  it("shows model AUC and baseline AUC with a beats-baseline framing", () => {
    render(<ValidationPanel validation={validation} meta={meta} />);

    expect(
      screen.getByText(validation.predictive.auc.toFixed(2))
    ).toBeInTheDocument();
    expect(
      screen.getByText(validation.predictive.baseline_auc.toFixed(2))
    ).toBeInTheDocument();
    expect(screen.getByText(/beats baseline/i)).toBeInTheDocument();
    expect(screen.getByText(/not curve-fit/i)).toBeInTheDocument();
  });

  it("shows a positive peaks-at-commute indicator with the peak hour", () => {
    render(<ValidationPanel validation={validation} meta={meta} />);

    expect(screen.getByText(/peaks at commute/i)).toBeInTheDocument();
    expect(screen.getByText(/10:00 AM/i)).toBeInTheDocument();
  });

  it("shows rank stability across the week pairs", () => {
    render(<ValidationPanel validation={validation} meta={meta} />);

    expect(
      screen.getByText(
        validation.stability.mean_week_over_week_spearman!.toFixed(2)
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`${validation.stability.n_week_pairs} week pairs`))
    ).toBeInTheDocument();
  });
});
