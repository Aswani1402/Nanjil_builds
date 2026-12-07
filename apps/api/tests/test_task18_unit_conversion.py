"""Task 18 — material-aware unit conversion tests (Part H).

Covers the public /catalogue/units/convert endpoint plus the core
convert_with_material helper on the disposable isolated test DB (never the
protected nanjilbuilds.db or production Neon).

Scenarios: valid same-dimension, valid material-confirmed, missing
confirmation (preserve original), unsupported/ambiguous (definitive reject),
and no invented sand-load or brick-bundle sizes.
"""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))

from fastapi.testclient import TestClient
from apps.api.src.main import app
from apps.api.src.core.units import (
    convert_with_material,
    convert_quantity,
    round_quantity,
)

client = TestClient(app)


def _convert(**params):
    return client.get("/api/v1/catalogue/units/convert", params=params)


# ── 1. Valid same-dimension conversions (no confirmation needed) ──────────────
def test_same_dimension_mass_conversion():
    resp = _convert(quantity=1500, from_unit="kg", to_unit="tonnes")
    assert resp.status_code == 200
    body = resp.json()
    assert body["compatible"] is True
    assert body["requires_confirmation"] is False
    assert body["converted_quantity_value"] == 1.5
    assert body["from_unit"] == "Kg" and body["to_unit"] == "Tonnes"


def test_same_dimension_steel_tonnes_to_quintal():
    # Steel mass conversions work through the same-dimension path.
    resp = _convert(quantity=2, from_unit="tonnes", to_unit="quintal")
    assert resp.status_code == 200
    assert resp.json()["converted_quantity_value"] == 20


def test_same_dimension_length_area():
    assert _convert(quantity=10, from_unit="feet", to_unit="metre").json()["converted_quantity_value"] == round(
        10 * 0.3048, 3
    )
    assert _convert(quantity=108, from_unit="sqft", to_unit="sqm").json()["compatible"] is True


def test_quantity_and_unit_preserved_in_response():
    body = _convert(quantity=100, from_unit="Bags", to_unit="Tonnes", material="cement").json()
    # Original requested quantity and unit are always echoed back untouched.
    assert body["quantity"] == 100.0
    assert body["from_unit"] == "Bags"


# ── 2. Cement: explicit 50 kg bag density with confirmation ──────────────────
def test_cement_bags_to_tonnes_requires_confirmation_and_preserves():
    resp = _convert(quantity=100, from_unit="Bags", to_unit="Tonnes", material="cement")
    assert resp.status_code == 200
    body = resp.json()
    # No confirmation yet -> original preserved, confirmation required.
    assert body["confirmed"] is False
    assert body["requires_confirmation"] is True
    assert body["converted_quantity_value"] == 100.0  # untouched
    assert body["compatible"] is True  # a rule exists, conversion is possible

    # Direct helper confirms the factor is exactly 50 kg per bag.
    result = convert_with_material(100, "Bags", "Kg", material="cement", confirmed=True)
    assert result["converted_quantity_value"] == 5000
    result_t = convert_with_material(100, "Bags", "Tonnes", material="cement", confirmed=True)
    assert result_t["converted_quantity_value"] == 5  # 100 x 0.05 tonnes


def test_cement_confirmed_via_endpoint():
    resp = _convert(quantity=200, from_unit="Bags", to_unit="Tonnes", material="cement", confirmed="true")
    assert resp.status_code == 200
    body = resp.json()
    assert body["confirmed"] is True
    assert body["requires_confirmation"] is False
    assert body["converted_quantity_value"] == 10  # 200 x 0.05
    assert body["detail"].startswith("material rule")


def test_cement_reverse_tonnes_to_bags_confirmed():
    resp = _convert(quantity=5, from_unit="Tonnes", to_unit="Bags", material="cement", confirmed="true")
    assert resp.status_code == 200
    assert resp.json()["converted_quantity_value"] == 100  # 1 tonne = 20 bags


def test_cement_missing_material_is_rejected():
    # Without a material name the endpoint cannot know this is cement.
    resp = _convert(quantity=100, from_unit="Bags", to_unit="Tonnes")
    assert resp.status_code == 400
    assert "No reliable conversion rule" in resp.json()["detail"]


# ── 3. Steel: supported mass conversions ──────────────────────────────────────
def test_steel_confirmed_factor_matches_same_dimension():
    confirmed = convert_with_material(1, "Kg", "Tonnes", material="steel", confirmed=True)
    assert float(confirmed["converted_quantity_value"]) == 0.001
    plain = convert_quantity(1, "Kg", "Tonnes")
    assert float(round_quantity(plain)) == 0.001
    assert float(confirmed["converted_quantity_value"]) == float(round_quantity(plain))


# ── 4. Sand: Load only when a reliable volume is explicitly provided ──────────
def test_sand_load_conversion_is_not_invented():
    # We deliberately do NOT invent a sand load size (varies 100-200 Cft).
    resp = _convert(quantity=1, from_unit="Load", to_unit="Cft", material="sand", confirmed="true")
    assert resp.status_code == 400
    assert "No reliable conversion rule" in resp.json()["detail"]

    # Same-dimension Load <-> Load identity is always allowed though.
    ok = _convert(quantity=3, from_unit="Load", to_unit="Load")
    assert ok.status_code == 200 and ok.json()["compatible"] is True


# ── 5. Bricks/blocks: bulk only with explicit count definitions ───────────────
def test_bricks_thousand_is_explicit_definition():
    resp = _convert(quantity=2000, from_unit="Nos", to_unit="Thousand", material="bricks", confirmed="true")
    assert resp.status_code == 200
    body = resp.json()
    assert body["confirmed"] is True
    assert body["converted_quantity_value"] == 2  # 1000 pieces = 1 Thousand (explicit)
    assert body["compatible"] is True


def test_bricks_bundle_to_thousand_is_not_invented():
    # A "Bundle"<->"Thousand" bulk conversion has no single reliable count
    # (supplier-specific bundle sizes); refuse rather than invent one.
    resp = _convert(quantity=2, from_unit="Bundle", to_unit="Thousand", material="bricks", confirmed="true")
    assert resp.status_code == 400
    assert "No reliable conversion rule" in resp.json()["detail"]

    # Bundle<->Nos is an ordinary same-dimension count conversion (1:1) and
    # works without any invented bulk factor.
    ok = _convert(quantity=10, from_unit="Bundle", to_unit="Nos", material="bricks")
    assert ok.status_code == 200 and ok.json()["compatible"] is True


def test_bricks_piece_to_thousand_without_confirmation_preserves():
    resp = _convert(quantity=500, from_unit="Piece", to_unit="Thousand", material="bricks")
    body = resp.json()
    assert body["requires_confirmation"] is True
    assert body["confirmed"] is False
    assert body["converted_quantity_value"] == 500.0  # untouched
    assert body["compatible"] is True  # rule exists, awaiting confirmation


# ── 6. Invalid / incompatible / ambiguous inputs ──────────────────────────────
def test_incompatible_dimensions_rejected():
    resp = _convert(quantity=1, from_unit="kg", to_unit="litre")
    assert resp.status_code == 400
    assert "No reliable conversion rule" in resp.json()["detail"] or "compatible" in resp.json()["detail"].lower()


def test_unknown_material_conversion_rejected():
    resp = _convert(quantity=10, from_unit="Bags", to_unit="Tonnes", material="bauxite")
    assert resp.status_code == 400
    assert "No reliable conversion rule" in resp.json()["detail"]


def test_negative_quantity_via_endpoint_is_422():
    # Query validation (ge=0) rejects negatives before the handler runs.
    resp = _convert(quantity=-5, from_unit="kg", to_unit="tonnes")
    assert resp.status_code == 422


def test_core_helper_rejects_negative_and_invalid():
    result = convert_with_material(-1, "kg", "tonnes")
    assert result["compatible"] is False
    assert "negative" in result["detail"].lower()
    result2 = convert_with_material("abc", "kg", "tonnes")
    assert result2["compatible"] is False
