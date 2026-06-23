import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useStore } from "../lib/store";
import Sidebar from "../components/shell/Sidebar";
import type { AppData } from "../lib/types";

const data = { stations: [] } as unknown as AppData;
const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("Sidebar (nav only)", () => {
  it("renders Overview + Hotspots nav and the patrol button, stacked", () => {
    render(<Sidebar data={data} />);
    expect(screen.getByRole("button", { name: /overview/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /hotspots/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /patrol/i })).toBeTruthy();
  });

  it("does NOT render the layer or priority controls", () => {
    render(<Sidebar data={data} />);
    expect(screen.queryByLabelText(/critical only/i)).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: /map layers/i })).toBeNull();
  });

  it("renders the relocated station filter", () => {
    render(<Sidebar data={data} />);
    expect(screen.getByLabelText(/my station/i)).toBeTruthy();
  });

  it("nav switches the view and marks the active item", () => {
    render(<Sidebar data={data} />);
    fireEvent.click(screen.getByRole("button", { name: /overview/i }));
    expect(useStore.getState().view).toBe("overview");
    expect(screen.getByRole("button", { name: /overview/i }).getAttribute("aria-current")).toBe("page");
  });
});
