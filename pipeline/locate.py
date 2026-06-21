import re

import pandas as pd

# Trailing administrative boilerplate to strip from a raw `location` string.
# We keep road + locality and drop everything from the city/state/pin tail on.
_CITY_TAIL = re.compile(
    r",?\s*(Bengaluru|Bangalore)\b.*$",
    flags=re.IGNORECASE,
)
# Junction names look like "BTP044 - Sagar Theatre Junction"; keep the label.
_JUNCTION_CODE = re.compile(r"^\s*BTP\d+\s*-\s*", flags=re.IGNORECASE)

# Coarse cause tags matched against location/junction text. Tie hotspots to the
# causes named in the problem statement (commercial, transit, events).
_CONTEXT_PATTERNS = {
    "Metro": r"\bmetro\b",
    "Market": r"\bmarket\b",
    "Mall": r"\bmall\b",
    "Hospital": r"\bhospital\b",
    "Tech Park": r"\b(tech\s*park|itpl|electronic\s*city)\b",
    "Bus Stand": r"\b(bus\s*stand|bus\s*stop|bmtc|depot)\b",
    "School": r"\b(school|college|institute)\b",
    "Temple": r"\b(temple|mosque|church)\b",
}

NO_JUNCTION = "No Junction"


def clean_address(raw: str) -> str:
    """Drop the city/state/pin/India tail, keep road + locality."""
    if not isinstance(raw, str) or not raw.strip():
        return ""
    return _CITY_TAIL.sub("", raw).strip().rstrip(",").strip()


def locality_token(cleaned: str) -> str:
    """Last comma-separated token of a cleaned address = the locality."""
    if not cleaned:
        return ""
    parts = [p.strip() for p in cleaned.split(",") if p.strip()]
    return parts[-1] if parts else ""


def clean_junction(raw: str) -> str:
    return _JUNCTION_CODE.sub("", str(raw)).strip()


def _context_tags(text: str) -> list:
    low = text.lower()
    return [tag for tag, pat in _CONTEXT_PATTERNS.items() if re.search(pat, low)]


def _mode_str(series: pd.Series) -> str:
    s = series.dropna().astype(str)
    s = s[s.str.strip() != ""]
    if s.empty:
        return ""
    return s.value_counts().idxmax()


def cell_locations(df: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for cell_id, g in df.groupby("cell_id"):
        raw_addr = _mode_str(g["location"])
        cleaned = clean_address(raw_addr)
        named = g["junction_name"].astype(str)
        named = named[named.str.strip() != NO_JUNCTION]
        nearest = clean_junction(_mode_str(named)) if not named.empty else ""
        nearest = nearest or None
        tag_source = " ".join([raw_addr, *g["junction_name"].dropna().astype(str).tolist()])
        rows.append({
            "cell_id": cell_id,
            "address": cleaned,
            "area": locality_token(cleaned),
            "nearest_junction": nearest,
            "police_station": _mode_str(g["police_station"]),
            "context_tags": _context_tags(tag_source),
        })
    result = pd.DataFrame(rows, dtype=object)
    return result
