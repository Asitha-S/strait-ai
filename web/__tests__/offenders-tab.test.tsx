import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import OffendersTab from "../components/panes/OffendersTab";

const offenders = [
  { vehicle_number: "FKN00GL4424", violations: 47, n_hotspots: 4, vehicle_type: "SCOOTER", lat: 13.07, lng: 77.58 },
];

describe("OffendersTab", () => {
  it("lists repeat vehicles with counts and spread", () => {
    render(<OffendersTab offenders={offenders} />);
    expect(screen.getByText("FKN00GL4424")).toBeTruthy();
    expect(screen.getByText(/47/)).toBeTruthy();
    expect(screen.getByText(/4 hotspots/i)).toBeTruthy();
  });
});
