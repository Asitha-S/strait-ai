import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StationList from "../components/forecast/StationList";
import { useStore } from "../lib/store";
import type { StationForecast, StationWeekly } from "../lib/types";

const fc = (name: string, ec: number, fallback = false): StationForecast => ({
  name, expected_count: ec, count_lo: ec * 0.4, count_hi: ec * 1.9,
  expected_impact: ec, impact_lo: ec * 0.4, impact_hi: ec * 1.9, n_weeks: 20, fallback,
});

describe("StationList", () => {
  beforeEach(() => useStore.setState({ selectedStation: null }));

  it("renders stations busiest-first", () => {
    render(<StationList forecast={[fc("Small", 10), fc("Big", 900)]} weeklyByName={new Map()} metric="count" />);
    const items = screen.getAllByRole("button");
    expect(within(items[0]).getByText("Big")).toBeTruthy();
    expect(within(items[1]).getByText("Small")).toBeTruthy();
  });

  it("clicking a station selects it", async () => {
    render(<StationList forecast={[fc("Big", 900)]} weeklyByName={new Map()} metric="count" />);
    await userEvent.click(screen.getByRole("button", { name: /Big/ }));
    expect(useStore.getState().selectedStation).toBe("Big");
  });

  it("marks the selected station with aria-current", () => {
    useStore.setState({ selectedStation: "Big" });
    render(<StationList forecast={[fc("Big", 900)]} weeklyByName={new Map()} metric="count" />);
    expect(screen.getByRole("button", { name: /Big/ }).getAttribute("aria-current")).toBe("true");
  });
});
