import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import ForecastBand from "../components/forecast/ForecastBand";

describe("ForecastBand", () => {
  it("renders an accent-tinted band rect spanning lo..hi in pixel space", () => {
    const { container } = render(
      <svg><ForecastBand x1={100} x2={140} yLo={180} yHi={40} yBase={200} /></svg>
    );
    const rect = container.querySelector("rect[data-role='forecast-band']");
    expect(rect).toBeTruthy();
    expect(rect?.getAttribute("x")).toBe("100");
    // height = yLo - yHi = 140 (lo is lower on screen = larger y)
    expect(Number(rect?.getAttribute("height"))).toBeCloseTo(140);
    expect(rect?.getAttribute("fill")).toContain("--color-accent-primary");
  });
});
