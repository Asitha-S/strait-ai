import pandas as pd

from pipeline import config

_DAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday",
               "Friday", "Saturday", "Sunday"]
_WINDOW_HOURS = 2  # width of the recommended patrol window


def _hour_profile(hours: pd.Series) -> list:
    counts = [0] * 24
    for h, c in hours.value_counts().items():
        hi = int(h)
        if 0 <= hi < 24:
            counts[hi] = int(c)
    return counts


def _best_window(hour_profile: list) -> str:
    """Busiest contiguous _WINDOW_HOURS-wide band, as 'HH:00–HH:00'."""
    if not any(hour_profile):
        return ""
    best_start, best_sum = 0, -1
    for start in range(24):
        total = sum(hour_profile[(start + i) % 24] for i in range(_WINDOW_HOURS))
        if total > best_sum:
            best_sum, best_start = total, start
    end = (best_start + _WINDOW_HOURS) % 24
    return f"{best_start:02d}:00–{end:02d}:00"


def _vehicle_mix(types: pd.Series, top: int = 4) -> list:
    vc = types.astype(str).str.upper().value_counts()
    head = vc.head(top)
    mix = [{"type": t, "count": int(c)} for t, c in head.items()]
    other = int(vc.iloc[top:].sum())
    if other > 0:
        mix.append({"type": "Other", "count": other})
    return mix


def _repeat_offenders(g: pd.DataFrame, top: int = 5) -> list:
    counts = g.groupby("vehicle_number").size()
    counts = counts[counts >= config.REPEAT_OFFENDER_MIN].sort_values(ascending=False)
    vtype = g.groupby("vehicle_number")["vehicle_type"].first()
    out = []
    for plate, c in counts.head(top).items():
        out.append({"vehicle_number": str(plate),
                    "vehicle_type": str(vtype.get(plate, "")).upper(),
                    "count": int(c)})
    return out


def _dominant_pattern(volume: int, heavy_share: float, median_volume: float) -> str:
    heavy = heavy_share >= 0.5
    high_vol = volume >= median_volume
    if heavy and not high_vol:
        return "lower-volume, heavy-vehicle severity"
    if high_vol and not heavy:
        return "high-volume, lighter severity"
    if heavy and high_vol:
        return "high-volume, heavy-vehicle severity"
    return "balanced"


def cell_profiles(df: pd.DataFrame) -> pd.DataFrame:
    # per-cell volume (row count) for the high/low-volume split
    cell_volume = df.groupby("cell_id").size()
    median_volume = float(cell_volume.median()) if len(cell_volume) else 0.0
    rows = []
    for cell_id, g in df.groupby("cell_id"):
        hp = _hour_profile(g["hour"])
        weekday = int((~g["is_weekend"]).sum())
        weekend = int(g["is_weekend"].sum())
        dow_counts = g["created_ist"].dt.dayofweek.value_counts() \
            if "created_ist" in g.columns else g["hour"].value_counts()
        # worst day-of-week from is_weekend-aware dow if present, else fallback
        if "created_ist" in g.columns:
            worst_idx = int(g["created_ist"].dt.dayofweek.value_counts().idxmax())
            worst_day = _DAY_LABELS[worst_idx]
        else:
            worst_day = "Weekend" if weekend > weekday else "Weekday"
        heavy_share = float((g["sev_vehicle"] >= config.HEAVY_VEHICLE_THRESHOLD).mean())
        rows.append({
            "cell_id": cell_id,
            "hour_profile": hp,
            "day_profile": {"weekday": weekday, "weekend": weekend},
            "best_window": _best_window(hp),
            "worst_day": worst_day,
            "dominant_pattern": _dominant_pattern(
                int(cell_volume.loc[cell_id]), heavy_share, median_volume),
            "vehicle_mix": _vehicle_mix(g["vehicle_type"]),
            "repeat_offenders": _repeat_offenders(g),
        })
    return pd.DataFrame(rows)
