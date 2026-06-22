import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import HourlyTrendChart from "../components/overview/HourlyTrendChart";

const curve = Array.from({ length: 24 }, (_, h) => (h === 10 ? 100 : 20 + h));

describe("HourlyTrendChart", () => {
  it("renders the hourly trend without throwing", () => {
    const { container } = render(
      <div style={{ width: 600, height: 240 }}>
        <HourlyTrendChart hourCurve={curve} peakHour={10} />
      </div>
    );
    expect(container.querySelector('[aria-label="Hourly congestion trend"]')).toBeTruthy();
  });
});
