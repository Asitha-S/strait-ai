import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";

// Force the WebGL-absent branch so the component renders its fallback (no real maplibre in jsdom).
vi.mock("../lib/webgl", () => ({ isWebGLAvailable: () => false }));

import StationMap from "../components/forecast/StationMap";

describe("StationMap", () => {
  beforeEach(() => useStore.setState({ selectedStation: null }));

  it("renders a WebGL-unavailable fallback, not a crash", () => {
    render(<StationMap hotspots={[]} />);
    expect(screen.getByText(/WebGL/i)).toBeTruthy();
  });
});
