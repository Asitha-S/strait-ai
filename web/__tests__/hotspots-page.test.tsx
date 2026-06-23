import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import type { AppData } from "../lib/types";

vi.mock("../components/map/MapView", () => ({ default: () => <div data-testid="map" /> }));

import HotspotsPage from "../components/pages/HotspotsPage";

const data = {
  hotspots: [], meta: {} as AppData["meta"],
  validation: { temporal: { hour_curve: Array(24).fill(0), peak_hour: 10, peaks_at_commute: true, hour_curve_weekday: Array(24).fill(0), hour_curve_weekend: Array(24).fill(0) } } as AppData["validation"],
  coverage: { curve: [] } as unknown as AppData["coverage"],
  kpis: {} as AppData["kpis"], timeseries: [], offenders: [], stations: [], stationForecast: [], stationWeekly: [], clusterMeta: { n_clusters: 0, n_significant: 0, n_noise_violations: 0, noise_share: 0, min_cluster_size: 0, min_samples: 0, total_clustered_violations: 0 },
} as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState(initial, true));

describe("HotspotsPage", () => {
  it("renders the toolbar, the worklist tablist, and the map", () => {
    render(<HotspotsPage data={data} />);
    expect(screen.getByRole("radiogroup", { name: /map layers/i })).toBeTruthy();
    expect(screen.getByRole("tablist", { name: /worklist/i })).toBeTruthy();
    expect(screen.getByTestId("map")).toBeTruthy();
  });
});
