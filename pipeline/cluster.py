import numpy as np
import pandas as pd
from scipy.stats import norm
from sklearn.cluster import HDBSCAN

from pipeline import config

# Local equirectangular projection constants (meters per degree).
_M_PER_DEG_LAT = 110540.0
_M_PER_DEG_LNG = 111320.0


def project_to_meters(lat: np.ndarray, lng: np.ndarray):
    """Project lat/lng to local meters about the dataset mean (sub-meter accurate citywide)."""
    lat = np.asarray(lat, dtype=float)
    lng = np.asarray(lng, dtype=float)
    lat0 = float(lat.mean())
    lng0 = float(lng.mean())
    x = (lng - lng0) * _M_PER_DEG_LNG * np.cos(np.radians(lat0))
    y = (lat - lat0) * _M_PER_DEG_LAT
    return x, y, lat0, lng0


def unproject_from_meters(x: np.ndarray, y: np.ndarray, lat0: float, lng0: float):
    """Inverse of project_to_meters."""
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    lat = y / _M_PER_DEG_LAT + lat0
    lng = x / (_M_PER_DEG_LNG * np.cos(np.radians(lat0))) + lng0
    return lat, lng


def snap_unique(x: np.ndarray, y: np.ndarray, snap_m: float):
    """Snap projected points to a snap_m grid; return sorted unique cells with weights and an
    inverse index mapping each input point to its unique-cell row (for label propagation)."""
    kx = np.round(np.asarray(x, dtype=float) / snap_m).astype(np.int64)
    ky = np.round(np.asarray(y, dtype=float) / snap_m).astype(np.int64)
    keys = np.stack([kx, ky], axis=1)
    # unique rows, sorted (deterministic), with inverse + counts
    uniq, inverse, counts = np.unique(keys, axis=0, return_inverse=True, return_counts=True)
    inverse = np.asarray(inverse).reshape(-1)
    ux = uniq[:, 0].astype(float) * snap_m
    uy = uniq[:, 1].astype(float) * snap_m
    return ux, uy, counts.astype(float), inverse


def cluster_unique(ux: np.ndarray, uy: np.ndarray) -> np.ndarray:
    """HDBSCAN over the unique snapped points (meters). Returns a label per point; -1 = noise.
    Note: sklearn's HDBSCAN takes no sample_weight — density comes from the points themselves."""
    coords = np.column_stack([np.asarray(ux, float), np.asarray(uy, float)])
    model = HDBSCAN(min_cluster_size=config.CLUSTER_MIN_SIZE,
                    min_samples=config.CLUSTER_MIN_SAMPLES,
                    copy=False)
    return model.fit_predict(coords)


def gi_star(labels: np.ndarray, weight: np.ndarray) -> dict:
    """Getis-Ord Gi* per cluster: standardize each cluster's summed weight against the global
    distribution of point weights. Returns {label: (z, is_significant)} for non-noise labels."""
    labels = np.asarray(labels)
    weight = np.asarray(weight, dtype=float)
    n = len(weight)
    xbar = weight.mean()
    s = weight.std(ddof=0)
    z_crit = float(norm.ppf(1 - (1 - config.GI_SIGNIFICANCE) / 2))  # two-sided
    out = {}
    for lab in sorted(set(labels.tolist())):
        if lab == -1:
            continue
        members = labels == lab
        wi = int(members.sum())
        sum_w = weight[members].sum()
        # Gi* z-score (Ord & Getis 1995), neighborhood = the cluster's own members:
        denom = s * np.sqrt((n * wi - wi * wi) / (n - 1)) if (n > 1 and s > 0) else 0.0
        z = float((sum_w - xbar * wi) / denom) if denom > 0 else 0.0
        out[int(lab)] = (z, bool(abs(z) >= z_crit))
    return out
