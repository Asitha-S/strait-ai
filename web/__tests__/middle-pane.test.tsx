import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { useStore } from "../lib/store";
import MiddlePane from "../components/panes/MiddlePane";
import type { AppData } from "../lib/types";

const data = {
  hotspots: [],
  stations: [],
  offenders: [],
  kpis: {} as AppData["kpis"],
  coverage: { curve: [], total_impact: 0, n_cells: 0, curve_max_k: 0, curve_max_coverage: 0, curve_truncated: false, headline: { k: 0, coverage: 0, target: 0, k_for_target: 0 } },
  meta: {} as AppData["meta"],
  validation: {} as AppData["validation"],
  timeseries: [], stationForecast: [], stationWeekly: [], clusterMeta: { n_clusters: 0, n_significant: 0, n_noise_violations: 0, noise_share: 0, min_cluster_size: 0, min_samples: 0, total_clustered_violations: 0 },
} as AppData;

const initial = useStore.getState();
beforeEach(() => useStore.setState({ ...initial }, true));

describe("MiddlePane", () => {
  it("no longer renders the DailyBriefing; worklist tablist is at the top", () => {
    render(<MiddlePane data={data} />);
    expect(screen.queryByLabelText(/operational briefing/i)).toBeNull();
    expect(screen.getByRole("tablist", { name: /worklist/i })).toBeTruthy();
  });
});
