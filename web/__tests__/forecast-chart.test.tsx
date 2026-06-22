import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ForecastChart from "../components/forecast/ForecastChart";
import type { StationForecast, StationWeekly } from "../lib/types";

// jsdom can't size @visx; stub the vendored line chart to a sentinel (same approach as overview).
vi.mock("../components/charts/line-chart", () => ({
  LineChart: ({ children }: { children: React.ReactNode }) => <div data-testid="line-chart">{children}</div>,
  Line: () => null,
}));
vi.mock("../components/charts/grid", () => ({ Grid: () => null }));
vi.mock("../components/charts/x-axis", () => ({ XAxis: () => null }));
vi.mock("../components/charts/tooltip", () => ({ ChartTooltip: () => null }));

const forecast: StationForecast = {
  name: "Upparpet", expected_count: 1305, count_lo: 496, count_hi: 2539,
  expected_impact: 2208, impact_lo: 848, impact_hi: 4333, n_weeks: 21, fallback: false,
};
const weekly: StationWeekly = {
  name: "Upparpet",
  weeks: Array.from({ length: 23 }, (_, i) => ({ week: `2023-11-${(i % 28) + 1}`, count: 30 + i, impact: 60 + i })),
};

describe("ForecastChart", () => {
  it("renders the chart container and an honest range caption", () => {
    render(<ForecastChart forecast={forecast} weekly={weekly} metric="count" onMetricChange={() => {}} />);
    expect(screen.getByTestId("line-chart")).toBeTruthy();
    // expected range is shown as a range, not a precise single claim
    expect(screen.getByText(/496/)).toBeTruthy();
    expect(screen.getByText(/2,?539/)).toBeTruthy();
  });

  it("has a Violations|Impact toggle that calls onMetricChange", async () => {
    const onMetricChange = vi.fn();
    render(<ForecastChart forecast={forecast} weekly={weekly} metric="count" onMetricChange={onMetricChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Impact/ }));
    expect(onMetricChange).toHaveBeenCalledWith("impact");
  });

  it("shows no model-quality hero text (honesty stance)", () => {
    render(<ForecastChart forecast={forecast} weekly={weekly} metric="count" onMetricChange={() => {}} />);
    expect(screen.queryByText(/R²|accuracy|AUC|coverage|% growth/i)).toBeNull();
  });
});
