import { render, screen } from "@testing-library/react";
import KpiStrip from "../components/panels/KpiStrip";
import cityKpisFixture from "./fixtures/city_kpis.json";
import metaFixture from "./fixtures/meta.json";
import type { CityKpis, Meta } from "../lib/types";

const kpis = cityKpisFixture as CityKpis;
const meta = metaFixture as Meta;

describe("KpiStrip", () => {
  it("renders the formatted date range derived from kpis.date_start/date_end", () => {
    render(<KpiStrip kpis={kpis} meta={meta} />);
    expect(screen.getByText(/Nov 2023/)).toBeInTheDocument();
    expect(screen.getByText(/Apr 2024/)).toBeInTheDocument();
  });

  it("renders total_violations with thousands separators", () => {
    render(<KpiStrip kpis={kpis} meta={meta} />);
    expect(screen.getByText("248,371")).toBeInTheDocument();
  });

  it("renders n_hotspots, n_critical_hotspots, and peak_hour", () => {
    render(<KpiStrip kpis={kpis} meta={meta} />);
    expect(screen.getByText(String(meta.n_hotspots))).toBeInTheDocument();
    expect(screen.getByText("1,480")).toBeInTheDocument();
    expect(screen.getByText("10 AM")).toBeInTheDocument();
  });
});
