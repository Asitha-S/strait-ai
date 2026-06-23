import type {
  AppData,
  CityKpis,
  ClusterMeta,
  Coverage,
  Hotspot,
  Meta,
  Offender,
  Station,
  StationForecast,
  StationWeekly,
  TimeseriesRow,
  Validation,
} from "./types";

export type FetchJson = (name: string) => Promise<unknown>;

const ARTIFACT_NAMES = [
  "hotspots",
  "meta",
  "validation",
  "coverage",
  "city_kpis",
  "hotspot_timeseries",
  "repeat_offenders",
  "stations",
  "station_forecast",
  "station_weekly",
  "cluster_meta",
] as const;

type ArtifactName = (typeof ARTIFACT_NAMES)[number];

/** Default fetcher for the real browser runtime: GETs /data/<name>.json. */
async function defaultFetchJson(name: string): Promise<unknown> {
  const res = await fetch(`/data/${name}.json`);
  if (!res.ok) {
    throw new Error(`Failed to load artifact "${name}": HTTP ${res.status}`);
  }
  return res.json();
}

async function loadArtifact(name: ArtifactName, fetchJson: FetchJson): Promise<unknown> {
  try {
    return await fetchJson(name);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Missing or unreadable artifact "${name}": ${reason}`);
  }
}

interface RawParts {
  hotspots: unknown;
  meta: unknown;
  validation: unknown;
  coverage: unknown;
  city_kpis: unknown;
  hotspot_timeseries: unknown;
  repeat_offenders: unknown;
  stations: unknown;
  station_forecast: unknown;
  station_weekly: unknown;
  cluster_meta: unknown;
}

/** Pure assembly of fetched, untyped JSON blobs into the AppData shape. */
export function assembleAppData(parts: RawParts): AppData {
  return {
    hotspots: parts.hotspots as Hotspot[],
    meta: parts.meta as Meta,
    validation: parts.validation as Validation,
    coverage: parts.coverage as Coverage,
    kpis: parts.city_kpis as CityKpis,
    timeseries: parts.hotspot_timeseries as TimeseriesRow[],
    offenders: parts.repeat_offenders as Offender[],
    stations: parts.stations as Station[],
    stationForecast: parts.station_forecast as StationForecast[],
    stationWeekly: parts.station_weekly as StationWeekly[],
    clusterMeta: parts.cluster_meta as ClusterMeta,
  };
}

export interface LoadAllOptions {
  /** Injectable JSON fetcher; defaults to fetch('/data/<name>.json'). Tests inject a fixture reader. */
  fetchJson?: FetchJson;
}

/** Loads all 11 precomputed artifacts and assembles them into AppData. Throws with a clear, per-artifact message on failure. */
export async function loadAll(opts: LoadAllOptions = {}): Promise<AppData> {
  const fetchJson = opts.fetchJson ?? defaultFetchJson;

  const [hotspots, meta, validation, coverage, city_kpis, hotspot_timeseries, repeat_offenders, stations, station_forecast, station_weekly, cluster_meta] =
    await Promise.all(ARTIFACT_NAMES.map((name) => loadArtifact(name, fetchJson)));

  return assembleAppData({
    hotspots, meta, validation, coverage, city_kpis, hotspot_timeseries, stations, repeat_offenders,
    station_forecast, station_weekly, cluster_meta,
  });
}
