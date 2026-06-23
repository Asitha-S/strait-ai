import type { Temperament } from "./temperament";

export interface VehicleMixEntry { type: string; count: number; }
export interface CellOffender { vehicle_number: string; vehicle_type: string; count: number; }
export interface DayProfile { weekday: number; weekend: number; }

export interface Station {
  name: string; total_impact: number; cis_100: number; n_cells: number; n_hotspots: number; n_critical: number;
  total_violations: number; peak_hour: number; top_hotspot_cell_ids: string[];
}

export interface Hotspot {
  cell_id: string; lat: number; lng: number; volume: number;
  cis_raw: number; cis_100: number; is_critical: boolean; priority: number;
  peak_share: number; junction_share: number; heavy_share: number; repeat_share: number;
  top_subtypes: string[];
  risk_next_week: number; weekly_forecast: number;
  dow_profile: number[]; dow_counts: number[]; forecast_daily: number[];
  anomaly_flag: boolean; anomaly_score: number;
  enforcement_count: number; enforcement_gap: number; gap_tier: "under" | "served" | "over";
  address: string; area: string; nearest_junction: string | null; police_station: string;
  context_tags: string[];
  hour_profile: number[]; day_profile: DayProfile; best_window: string; worst_day: string;
  dominant_pattern: string; vehicle_mix: VehicleMixEntry[]; repeat_offenders: CellOffender[];
  // Hotspot Temperament Atlas — time-shape of the weekly enforcement series.
  temperament?: Temperament; persistence?: number; burstiness?: number;
  trend_slope?: number; active_weeks?: number; prescription?: string;
  hull: [number, number][] | null; radius_m: number; gi_z: number; is_significant: boolean;
}
export interface ClusterMeta {
  n_clusters: number; n_significant: number; n_noise_violations: number; noise_share: number;
  min_cluster_size: number; min_samples: number; total_clustered_violations: number;
}
export interface Meta {
  generated_at: string; rows: number; n_hotspots: number;
  model: { auc: number; spearman: number; precision_at_20: number;
           baseline_auc: number; baseline_spearman: number; baseline_precision_at_20: number;
           fallback: boolean };
  weights: Record<string, number>;
  gap_rank_correlation: number | null; gap_divergence_ok: boolean;
  validation: { predictive_auc: number; rank_stability: number | null; peaks_at_commute: boolean };
}
export interface Validation {
  predictive: { auc: number; spearman: number; precision_at_20: number;
                baseline_auc: number; baseline_spearman: number; baseline_precision_at_20: number; fallback: boolean };
  temporal: { hour_curve: number[]; peak_hour: number; peaks_at_commute: boolean;
              hour_curve_weekday: number[]; hour_curve_weekend: number[] };
  stability: { mean_week_over_week_spearman: number | null; n_week_pairs: number };
}
export interface Coverage {
  curve: { k: number; coverage: number }[]; total_impact: number; n_cells: number;
  curve_max_k: number; curve_max_coverage: number; curve_truncated: boolean;
  headline: { k: number; coverage: number; target: number; k_for_target: number };
}
export interface CityKpis {
  total_violations: number; n_critical_hotspots: number; peak_hour: number;
  date_start: string; date_end: string; vehicle_mix: Record<string, number>;
  noise_share?: number; n_significant_hotspots?: number;
}
export interface TimeseriesRow { cell_id: string; hour: number; day_type: "weekday" | "weekend"; count: number; impact: number; }
export interface Offender { vehicle_number: string; violations: number; n_hotspots: number; vehicle_type: string; lat: number; lng: number; }
export interface StationForecast {
  name: string;
  expected_count: number; count_lo: number; count_hi: number;
  expected_impact: number; impact_lo: number; impact_hi: number;
  n_weeks: number; fallback: boolean;
}
export interface StationWeeklyPoint { week: string; count: number; impact: number; }
export interface StationWeekly { name: string; weeks: StationWeeklyPoint[]; }
export interface AppData { hotspots: Hotspot[]; meta: Meta; validation: Validation; coverage: Coverage; kpis: CityKpis; timeseries: TimeseriesRow[]; offenders: Offender[]; stations: Station[]; stationForecast: StationForecast[]; stationWeekly: StationWeekly[]; clusterMeta: ClusterMeta; }
