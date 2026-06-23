import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadAll } from "../lib/data";

const FIXTURES_DIR = path.join(__dirname, "fixtures");

function fixtureFetchJson(name: string): Promise<unknown> {
  const filePath = path.join(FIXTURES_DIR, `${name}.json`);
  return Promise.resolve(JSON.parse(readFileSync(filePath, "utf-8")));
}

describe("loadAll", () => {
  it("returns AppData with all 11 keys populated from fixtures", async () => {
    const data = await loadAll({ fetchJson: fixtureFetchJson });

    expect(Object.keys(data).sort()).toEqual(
      ["clusterMeta", "coverage", "hotspots", "kpis", "meta", "offenders", "stationForecast", "stationWeekly", "stations", "timeseries", "validation"].sort()
    );

    expect(Array.isArray(data.hotspots)).toBe(true);
    expect(data.hotspots.length).toBeGreaterThan(0);

    expect(typeof data.meta.gap_divergence_ok).toBe("boolean");

    expect(typeof data.kpis.date_start).toBe("string");
  });

  it("throws a clear error when an artifact is missing", async () => {
    const missingFetchJson = (name: string): Promise<unknown> => {
      if (name === "meta") {
        return Promise.reject(new Error("not found"));
      }
      return fixtureFetchJson(name);
    };

    await expect(loadAll({ fetchJson: missingFetchJson })).rejects.toThrow(/meta/i);
  });
});
