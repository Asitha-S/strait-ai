import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import TemperamentBadge from "@/components/dossier/TemperamentBadge";
import { TEMPERAMENT, temperamentOf } from "@/lib/temperament";

describe("temperamentOf", () => {
  it("passes through the four valid labels", () => {
    expect(temperamentOf("chronic")).toBe("chronic");
    expect(temperamentOf("flare")).toBe("flare");
    expect(temperamentOf("emerging")).toBe("emerging");
    expect(temperamentOf("dormant")).toBe("dormant");
  });
  it("defaults unknown / null / undefined to dormant", () => {
    expect(temperamentOf(undefined)).toBe("dormant");
    expect(temperamentOf(null)).toBe("dormant");
    expect(temperamentOf("garbage")).toBe("dormant");
  });
});

describe("TemperamentBadge", () => {
  it("renders the label for a known temperament with its category colour", () => {
    render(<TemperamentBadge value="flare" />);
    const chip = screen.getByText(TEMPERAMENT.flare.label);
    expect(chip).toBeInTheDocument();
    expect(chip).toHaveStyle({ color: TEMPERAMENT.flare.hex });
  });
  it("falls back to Dormant for a missing value", () => {
    render(<TemperamentBadge value={undefined} />);
    expect(screen.getByText(TEMPERAMENT.dormant.label)).toBeInTheDocument();
  });
});
