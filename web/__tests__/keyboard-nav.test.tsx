import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useStore } from "../lib/store";
import MiddlePane from "../components/panes/MiddlePane";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));

const data = {
  hotspots: [], stations: [], offenders: [], coverage: { curve: [] },
} as unknown as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("roving-tabindex keyboard navigation (ARIA-APG)", () => {
  it("tablist: arrow keys move tab selection without a mouse", async () => {
    const user = userEvent.setup();
    render(<MiddlePane data={data} />);
    expect(useStore.getState().activeTab).toBe("hotspots");

    screen.getByRole("tab", { name: "Hotspots" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(useStore.getState().activeTab).toBe("stations");

    await user.keyboard("{ArrowRight}");
    expect(useStore.getState().activeTab).toBe("offenders");

    await user.keyboard("{ArrowRight}");
    expect(useStore.getState().activeTab).toBe("hotspots");

    await user.keyboard("{End}");
    expect(useStore.getState().activeTab).toBe("offenders");
  });
});
