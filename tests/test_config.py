from pipeline import config

def test_severity_tables_present():
    assert config.VIOLATION_SEVERITY["PARKING IN A MAIN ROAD"] == 3.0
    assert config.VIOLATION_SEVERITY["NO PARKING"] == 1.0
    assert config.VEHICLE_SEVERITY["HGV"] == 2.5
    assert config.DEFAULT_VEHICLE_SEVERITY == 1.0

def test_weights_sum_to_one():
    assert abs(sum(config.PRIORITY_WEIGHTS.values()) - 1.0) < 1e-9

def test_paths_and_constants():
    assert config.RAW_CSV.endswith(".csv")
    assert config.CELL_PRECISION >= 2
    assert 0 < config.CRITICAL_PERCENTILE < 1

def test_risk_model_constants_present_and_sane():
    assert 0.5 < config.RISK_MIN_AUC <= 1.0
    assert config.RISK_MIN_WEEKS >= 4
    assert config.ANOMALY_Z > 0
    assert config.ANOMALY_MIN_WEEKS >= 2

def test_insight_artifact_constants_present_and_sane():
    from pipeline import config
    assert 0.0 < config.GAP_TIER_THRESHOLD < 1.0
    assert 0.0 < config.GAP_MAX_RANK_CORR <= 1.0
    assert isinstance(config.COVERAGE_RANK_COL, str) and config.COVERAGE_RANK_COL
    assert config.COVERAGE_MAX_K >= 10
    assert config.COVERAGE_HEADLINE_K >= 1
    assert 0.0 < config.COVERAGE_HEADLINE_TARGET < 1.0
