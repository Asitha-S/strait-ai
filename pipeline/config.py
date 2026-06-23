# pipeline/config.py
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_CSV = os.path.join(ROOT, "data", "jan to may police violation_anonymized791b166.csv")
ARTIFACTS_DIR = os.path.join(ROOT, "artifacts")

# IST offset applied to the +00 timestamps
IST_OFFSET_HOURS = 5.5

# Administratively void tickets — excluded at load so they never inflate
# counts / CIS / rankings / the training panel. (null/approved/processing kept.)
EXCLUDED_VALIDATION_STATUSES = {"rejected", "duplicate"}

# --- Severity: how much a violation subtype blocks the carriageway ---
VIOLATION_SEVERITY = {
    "PARKING IN A MAIN ROAD": 3.0,
    "PARKING ON FOOTPATH": 2.0,
    "WRONG PARKING": 1.5,
    "NO PARKING": 1.0,
}
DEFAULT_VIOLATION_SEVERITY = 1.0  # for unmapped/metadata-only tags

# --- Severity: road footprint by vehicle class ---
VEHICLE_SEVERITY = {
    "HGV": 2.5, "BUS (BMTC/KSRTC)": 2.5, "PRIVATE BUS": 2.5,
    "LGV": 2.0, "LORRY/GOODS VEHICLE": 2.0, "TEMPO": 2.0,
    "CAR": 1.0, "MAXI-CAB": 1.0, "VAN": 1.0, "JEEP": 1.0,
    "PASSENGER AUTO": 0.7, "GOODS AUTO": 0.7,
    "SCOOTER": 0.4, "MOTOR CYCLE": 0.4, "MOPED": 0.4,
}
DEFAULT_VEHICLE_SEVERITY = 1.0

# --- Junction proximity ---
JUNCTION_FACTOR = 1.8          # when junction_name is a real named junction
NO_JUNCTION_LABEL = "No Junction"

# --- Peak hour multipliers (IST hour-of-day) ---
PEAK_HOURS = {8, 9, 10, 18, 19, 20, 21}     # provisional; calibrated in run.py
SHOULDER_HOURS = {7, 11, 17, 22}
PEAK_FACTOR = {"peak": 1.5, "shoulder": 1.0, "offpeak": 0.6}

# --- Spatial cell (grid binning ~200m) ---
CELL_PRECISION = 3             # round lat/lng to 3 decimals (~110m)

# --- Density clustering (HDBSCAN) — replaces the grid as the spatial identity ---
CLUSTER_SNAP_M = 10            # snap near-coincident points to ~10m before clustering
CLUSTER_MIN_SIZE = 30          # HDBSCAN min_cluster_size (start; tuned by face-validity gate)
CLUSTER_MIN_SAMPLES = 5        # HDBSCAN min_samples (noise sensitivity)
NOISE_LABEL = "noise"          # sentinel cell_id for points HDBSCAN labels as noise (-1)
HULL_MAX_VERTICES = 40         # simplify each cluster hull to at most this many vertices
HULL_ALPHA_M = 150.0           # alpha radius (m): drop Delaunay triangles with circumradius above this
GI_SIGNIFICANCE = 0.95         # Getis-Ord Gi* confidence for is_significant (95% -> |z| >= 1.96)

# --- Repeat offenders ---
REPEAT_OFFENDER_MIN = 3        # >= this many violations = repeat offender
REPEAT_OFFENDER_TOP_N = 50

# --- Hotspot criticality ---
CRITICAL_PERCENTILE = 0.8      # top 20% CIS = critical
HEAVY_VEHICLE_THRESHOLD = 2.0  # sev_vehicle >= this counts as heavy

# --- Priority weights (must sum to 1.0) ---
PRIORITY_WEIGHTS = {"cis": 0.4, "repeat": 0.2, "criticality": 0.2, "risk": 0.2}

# --- Risk-forecast model (weekly cross-sectional) ---
RISK_MIN_AUC = 0.6        # quality gate: top-quartile AUC floor; below -> fallback (w4=0)
RISK_MIN_WEEKS = 8        # need >= this many distinct weeks to train at all
ANOMALY_Z = 1.5           # z-score above a cell's expanding baseline to flag "heating up"
ANOMALY_MIN_WEEKS = 4     # need >= this much history before an anomaly can fire

# Model hyperparameters + cross-validation protocol (tunable in one place)
RISK_MIN_PANEL_ROWS = 30  # need >= this many panel rows to train at all (else fallback)
HGBR_MAX_ITER = 300
HGBR_LEARNING_RATE = 0.06
CV_N_SPLITS = 4
PRECISION_AT_K_FRAC = 0.2  # top fraction for precision@k (reported as precision_at_20)
TOPQ_AUC_QUANTILE = 0.75   # "top quartile" label cutoff for the AUC metric

# --- Station forecast (Phase 2a) ---
STATION_FC_MIN_WEEKS = 8          # need >= this many station-weeks to train; else base-rate fallback
STATION_FC_BLEND = 0.0            # ensemble weight: 0 ships the pure base-rate. We backtested HGBR+blend; it did NOT beat the base-rate (station volume is stably baseline-predictable), so we ship the proven-best baseline. blend*model + (1-blend)*base.
STATION_FC_CV_SPLITS = 5         # walk-forward TimeSeriesSplit folds
STATION_FC_PI = 0.80             # target prediction-interval coverage (p10..p90)
STATION_FC_HGBR_MAX_ITER = 500
STATION_FC_HGBR_LR = 0.03
STATION_FC_HGBR_LEAVES = 15

# --- Enforcement gap (blind-spots insight) ---
# enforcement_gap = pct_rank(cis_raw) - pct_rank(enforcement_count).
# |gap| >= threshold => "under" (high impact, low enforcement) / "over"; else "served".
GAP_TIER_THRESHOLD = 0.15
# Empirical guard: if impact-rank and enforcement-count-rank correlate at/above
# this, the ranks barely diverge and the blind-spots story collapses -> not OK.
GAP_MAX_RANK_CORR = 0.9

# --- Coverage / ROI curve (prescriptive payoff) ---
COVERAGE_RANK_COL = "priority"   # cells patrolled in this order
COVERAGE_MAX_K = 300             # cap stored curve length (patrols beyond this are unrealistic)
COVERAGE_HEADLINE_K = 20         # headline: % impact covered by deploying this many patrols
COVERAGE_HEADLINE_TARGET = 0.5   # headline: patrols needed to cover this fraction of impact

# --- Hotspot temperament (time-shape of the weekly ENFORCEMENT series) ---
# Classifies each cell by the SHAPE of its weekly ticketing-impact series, not
# its height: chronic (persistent) / flare (concentrated) / emerging (rising) /
# dormant (too sparse to characterize). Thresholds calibrated on the real data.
TEMPERAMENT_MIN_ACTIVE_WEEKS = 6       # need >= this many active weeks to characterize (else dormant)
TEMPERAMENT_FLARE_CONCENTRATION = 0.6  # top-2 weeks hold >= this share of impact -> flare
TEMPERAMENT_EMERGING_SLOPE_FRAC = 0.05 # Theil-Sen slope > frac * mean-weekly-impact -> emerging
                                       # (calibrated on real data: chronic 901 / flare 385 / emerging 72 / dormant 6039)
TEMPERAMENT_CHRONIC_PERSISTENCE = 0.5  # active in >= this share of all weeks -> chronic
