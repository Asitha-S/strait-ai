import pandas as pd

from pipeline import locate


def _df():
    return pd.DataFrame({
        "cell_id": ["a", "a", "a", "b"],
        "location": [
            "18th Main Road, Block 2, Koramangala, Bengaluru, Karnataka. Pin-560068 (India)",
            "18th Main Road, Block 2, Koramangala, Bengaluru, Karnataka. Pin-560068 (India)",
            "5th Cross, Koramangala, Bengaluru, Karnataka, 560034, India",
            "MG Road Metro Station, Bengaluru, Karnataka. Pin-560001 (India)",
        ],
        "police_station": ["Madiwala", "Madiwala", "Madiwala", "Shivajinagar"],
        "junction_name": ["No Junction", "BTP044 - Sagar Theatre Junction",
                          "BTP044 - Sagar Theatre Junction", "No Junction"],
    })


def test_one_row_per_cell():
    out = locate.cell_locations(_df())
    assert set(out["cell_id"]) == {"a", "b"}
    assert len(out) == 2


def test_address_is_most_frequent_cleaned():
    out = locate.cell_locations(_df()).set_index("cell_id")
    # most frequent raw location for cell a, with the trailing
    # "Bengaluru, Karnataka ... Pin/India" boilerplate stripped
    assert out.loc["a", "address"] == "18th Main Road, Block 2, Koramangala"


def test_area_is_locality_token():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert out.loc["a", "area"] == "Koramangala"


def test_nearest_junction_skips_no_junction():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert out.loc["a", "nearest_junction"] == "Sagar Theatre Junction"
    assert out.loc["b", "nearest_junction"] is None


def test_police_station_is_dominant():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert out.loc["a", "police_station"] == "Madiwala"


def test_context_tags_detect_metro():
    out = locate.cell_locations(_df()).set_index("cell_id")
    assert "Metro" in out.loc["b", "context_tags"]
    assert out.loc["a", "context_tags"] == []
