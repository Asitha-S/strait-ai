import { describe, it, expect } from "vitest";
import {
  buildRosterText,
  buildRosterHtml,
  whatsappHref,
  type RosterStation,
  type RosterMeta,
} from "../lib/roster";
import type { Hotspot } from "../lib/types";

function h(p: Partial<Hotspot>): Hotspot {
  return {
    cell_id: "a", lat: 0, lng: 0, volume: 1, cis_raw: 1, cis_100: 99, is_critical: true,
    priority: 1, peak_share: 0, junction_share: 0, heavy_share: 0, repeat_share: 0, top_subtypes: [],
    risk_next_week: 0, weekly_forecast: 0, dow_profile: [], dow_counts: [], forecast_daily: [], anomaly_flag: false,
    anomaly_score: 0, enforcement_count: 0, enforcement_gap: 0, gap_tier: "served",
    address: "A Rd", area: "Area", nearest_junction: null, police_station: "Madiwala",
    context_tags: [], hour_profile: [], day_profile: { weekday: 0, weekend: 0 },
    best_window: "09:00–11:00", worst_day: "", dominant_pattern: "", vehicle_mix: [],
    repeat_offenders: [], hull: null, radius_m: 0, gi_z: 0, is_significant: false, ...p,
  };
}

const groups: RosterStation[] = [
  {
    station: "Shivajinagar",
    cells: [
      h({ cell_id: "a", area: "Shivaji Nagar", cis_100: 99, is_critical: true, best_window: "08:00–10:00" }),
      h({ cell_id: "b", area: "Commercial St", cis_100: 71, is_critical: false, best_window: "18:00–20:00" }),
    ],
  },
];

const meta: RosterMeta = {
  planK: 20,
  stationFilter: null,
  coveragePct: "38",
  generatedAt: "21 Jun 2026, 5:30 pm",
};

describe("roster text export", () => {
  it("includes the title, stations, stops, windows, and the citywide coverage claim", () => {
    const t = buildRosterText(groups, meta);
    expect(t).toContain("Weekly Patrol Roster");
    expect(t).toContain("Shivajinagar");
    expect(t).toContain("Shivaji Nagar");
    expect(t).toContain("08:00–10:00");
    expect(t).toContain("20 patrols");
    expect(t).toContain("38%");
    expect(t).toContain("citywide congestion impact");
    expect(t).toContain("CRITICAL");
    expect(t).toContain("2 stops");
  });

  it("a station-scoped roster states the station and omits the mismatched citywide %", () => {
    const t = buildRosterText(groups, { ...meta, stationFilter: "Shivajinagar" });
    expect(t).toContain("across its top hotspots");
    expect(t).not.toContain("citywide congestion impact");
  });
});

describe("whatsappHref", () => {
  it("builds an encoded wa.me link", () => {
    const href = whatsappHref("roster & co — line 2");
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(href).toContain("roster%20%26%20co");
    expect(href).not.toContain("\n");
  });
});

describe("roster html (printable PDF)", () => {
  it("is a self-contained html document carrying the stops", () => {
    const html = buildRosterHtml(groups, meta);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("Weekly Patrol Roster");
    expect(html).toContain("Shivaji Nagar");
    expect(html).toContain("08:00–10:00");
    expect(html).toContain("@page"); // print styling present
  });

  it("escapes angle brackets in dynamic fields", () => {
    const evil = buildRosterHtml(
      [{ station: "S<x>", cells: [h({ area: "<b>oops</b>" })] }],
      meta,
    );
    expect(evil).toContain("&lt;b&gt;oops&lt;/b&gt;");
    expect(evil).not.toContain("<b>oops</b>");
  });
});
