import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import HourlyTrendChart from "../components/overview/HourlyTrendChart";

const weekday = Array.from({ length: 24 }, (_, h) => (h === 10 ? 100 : 20 + h));
const weekend = Array.from({ length: 24 }, (_, h) => (h === 18 ? 60 : 10 + h));

describe("HourlyTrendChart", () => {
  it("renders the weekday/weekend hourly chart without throwing", () => {
    const { container } = render(
      <div style={{ width: 600, height: 240 }}>
        <HourlyTrendChart weekday={weekday} weekend={weekend} />
      </div>
    );
    expect(
      container.querySelector('[aria-label="Average violations by hour, weekday versus weekend"]'),
    ).toBeTruthy();
  });
});
