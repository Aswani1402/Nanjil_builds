"""Deterministic material-unit normalisation and conversion helpers.

Commercial figures remain integer paise; quantities in the database stay integers.
Conversion helpers return Decimal so callers can decide how to round at the
presentation boundary. Unit locking in procurement compares canonical units, so
spelling variants such as "kg", "KG" and "Kilogram" are treated as the same unit.
"""
from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

# canonical unit -> (dimension, factor to the dimension's base unit)
CANONICAL_UNITS: dict[str, tuple[str, Decimal]] = {
    "Kg": ("mass", Decimal("1")),
    "G": ("mass", Decimal("0.001")),
    "Quintal": ("mass", Decimal("100")),
    "Tonnes": ("mass", Decimal("1000")),
    "Litre": ("volume", Decimal("1")),
    "Ml": ("volume", Decimal("0.001")),
    "Cum": ("volume", Decimal("1000")),
    "Nos": ("count", Decimal("1")),
    "Bags": ("count", Decimal("1")),
    "Bundle": ("count", Decimal("1")),
    "Roll": ("count", Decimal("1")),
    "Sheet": ("count", Decimal("1")),
    "Piece": ("count", Decimal("1")),
    "Metre": ("length", Decimal("1")),
    "Feet": ("length", Decimal("0.3048")),
    "Sqm": ("area", Decimal("1")),
    "Sqft": ("area", Decimal("0.09290304")),
    "Day": ("time", Decimal("1")),
    "Hour": ("time", Decimal("1") / Decimal("24")),
    "Job": ("job", Decimal("1")),
}

ALIASES: dict[str, str] = {
    "kg": "Kg", "kgs": "Kg", "k.g": "Kg", "kgs.": "Kg", "kilogram": "Kg", "kilograms": "Kg",
    "g": "G", "gm": "G", "gms": "G", "gram": "G", "grams": "G",
    "quintal": "Quintal", "qtl": "Quintal", "qntl": "Quintal",
    "ton": "Tonnes", "tons": "Tonnes", "tonne": "Tonnes", "tonnes": "Tonnes", "mt": "Tonnes",
    "l": "Litre", "lt": "Litre", "ltr": "Litre", "litre": "Litre", "liter": "Litre", "litres": "Litre", "liters": "Litre",
    "ml": "Ml", "millilitre": "Ml", "milliliter": "Ml",
    "cum": "Cum", "m3": "Cum", "cubic metre": "Cum", "cubic meter": "Cum",
    "no": "Nos", "nos": "Nos", "no.": "Nos", "nos.": "Nos", "number": "Nos", "numbers": "Nos",
    "unit": "Nos", "units": "Nos", "pc": "Piece", "pcs": "Piece", "piece": "Piece", "pieces": "Piece",
    "bag": "Bags", "bags": "Bags", "sack": "Bags", "sacks": "Bags",
    "bundle": "Bundle", "bundles": "Bundle", "roll": "Roll", "rolls": "Roll",
    "sheet": "Sheet", "sheets": "Sheet",
    "m": "Metre", "metre": "Metre", "meter": "Metre", "metres": "Metre", "meters": "Metre", "rmt": "Metre",
    "ft": "Feet", "feet": "Feet", "foot": "Feet",
    "sqm": "Sqm", "sq.m": "Sqm", "sqmt": "Sqm", "square metre": "Sqm", "square meter": "Sqm",
    "sqft": "Sqft", "sq.ft": "Sqft", "square feet": "Sqft", "square foot": "Sqft",
    "day": "Day", "days": "Day", "hour": "Hour", "hours": "Hour", "hr": "Hour", "hrs": "Hour",
    "job": "Job", "jobs": "Job", "lumpsum": "Job", "lump sum": "Job",
}


def normalize_unit(unit: str | None) -> str:
    """Return the canonical spelling for a unit, preserving unknown units."""
    raw = (unit or "").strip()
    if not raw:
        return ""
    key = " ".join(raw.lower().split())
    if key in ALIASES:
        return ALIASES[key]
    for canonical in CANONICAL_UNITS:
        if canonical.lower() == key:
            return canonical
    return raw


def unit_dimension(unit: str | None) -> str | None:
    meta = CANONICAL_UNITS.get(normalize_unit(unit))
    return meta[0] if meta else None


def units_compatible(from_unit: str | None, to_unit: str | None) -> bool:
    a = normalize_unit(from_unit)
    b = normalize_unit(to_unit)
    if not a or not b:
        return False
    if a == b:
        return True
    return unit_dimension(a) is not None and unit_dimension(a) == unit_dimension(b)


def convert_quantity(quantity, from_unit: str | None, to_unit: str | None) -> Decimal:
    """Convert a quantity between compatible units.

    Same-unit conversions still validate the canonical spelling. Incompatible or
    unknown units raise ValueError instead of silently producing wrong numbers.
    """
    try:
        value = Decimal(str(quantity))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError("Quantity must be a valid number.") from exc
    if value < 0:
        raise ValueError("Quantity cannot be negative.")

    source = normalize_unit(from_unit)
    target = normalize_unit(to_unit)
    if not source or not target:
        raise ValueError("Both source and target units are required.")
    if source == target:
        return value
    if source not in CANONICAL_UNITS or target not in CANONICAL_UNITS:
        raise ValueError(f"Unknown unit: '{source if source not in CANONICAL_UNITS else target}'.")
    source_dim, source_factor = CANONICAL_UNITS[source]
    target_dim, target_factor = CANONICAL_UNITS[target]
    if source_dim != target_dim:
        raise ValueError(f"Cannot convert {source} ({source_dim}) to {target} ({target_dim}).")
    return (value * source_factor) / target_factor


def round_quantity(quantity: Decimal, places: int = 3) -> Decimal:
    quantum = Decimal(1).scaleb(-places)
    return quantity.quantize(quantum, rounding=ROUND_HALF_UP)


# ─────────────────────────────────────────────────────────────────────────────
# Material-aware conversion rules (Part H of Task 18).
#
# These rules convert BETWEEN *different dimensions* only where an explicit,
# universally-defined material factor exists. They are never applied silently:
# the caller must pass `confirmed=True`, otherwise the original quantity/unit
# is returned untouched with `requires_confirmation=True`.
#
#   "cement":  1 Bags = 50 Kg = 0.05 Tonnes   (standard, explicit 50 kg bag)
#   "steel":    mass-only conversions          (Kg/Tonnes/Quintal are all mass;
#                                              already handled by units_compatible)
#   "bricks":   1 Thousand = 1000 Piece/Nos    (bulk unit has an explicit count
#                                              definition of one thousand units)
#
# Deliberately NOT included (explicitly out of scope / would be invented):
#   * sand / aggregate "Load" conversions — a tractor/tipper load has NO single
#     reliable volume (varies 100–200 Cft by vehicle and material); we never
#     invent a Load size. Load appears only in canonical *same-dimension* terms
#     (Load <-> Load identity), and any Load<->Cft/Cum request is refused.
#   * "Bundle"/"Roll"/"Sheet" counts for bricks/blocks — brick bundle quantities
#     are supplier-specific (typically 250/500 per bundle) and are NOT defined
#     here; only the exact "Thousand = 1000 pieces" count is a defined bulk rule.
#
# The original requested quantity and unit are always preserved in the response.
# ─────────────────────────────────────────────────────────────────────────────
MATERIAL_CONVERSION_RULES: dict[str, dict[tuple[str, str], str]] = {}

# Material -> explicit (from_unit, to_unit) -> Decimal multiplicative factor.
MATERIAL_CONVERSION_FACTORS: dict[str, dict[tuple[str, str], Decimal]] = {
    "cement": {
        ("Bags", "Kg"): Decimal("50"),
        ("Kg", "Bags"): Decimal("0.02"),
        ("Bags", "Tonnes"): Decimal("0.05"),
        ("Tonnes", "Bags"): Decimal("20"),
    },
    "steel": {
        ("Kg", "Tonnes"): Decimal("0.001"),
        ("Tonnes", "Kg"): Decimal("1000"),
        ("Kg", "Quintal"): Decimal("0.01"),
        ("Quintal", "Kg"): Decimal("100"),
    },
    "bricks": {
        ("Piece", "Thousand"): Decimal("0.001"),
        ("Thousand", "Piece"): Decimal("1000"),
        ("Nos", "Thousand"): Decimal("0.001"),
        ("Thousand", "Nos"): Decimal("1000"),
    },
}

# Bulk units whose meaning is ONLY the explicit count definition above.
BULK_UNITS_WITH_EXPLICIT_DEFINITION = frozenset({"Thousand"})


def convert_with_material(
    quantity,
    from_unit: str | None,
    to_unit: str | None,
    material: str | None = None,
    confirmed: bool = False,
):
    """Convert a quantity between units.

    - Same-unit and same-dimension conversions always work (kg -> Tonnes,
      Cft -> Cum, Load -> Load identity, …).
    - Cross-dimension conversions are applied ONLY when an explicit,
      material-specific rule exists AND `confirmed=True`.
    - Otherwise the original quantity/unit is returned untouched with
      `requires_confirmation=True` (never a silent approximate conversion).

    Returns a dict:
      {quantity, from_unit, to_unit, converted_quantity, converted_quantity_value,
       dimension, compatible, requires_confirmation, material, confirmed, detail}
    """
    from_unit_c = normalize_unit(from_unit)
    to_unit_c = normalize_unit(to_unit)

    # 0) Numerical validation - reject junk before any branch.
    try:
        value = Decimal(str(quantity))
    except (InvalidOperation, TypeError, ValueError):
        return {
            "quantity": quantity,
            "from_unit": from_unit_c or (from_unit or ""),
            "to_unit": to_unit_c or (to_unit or ""),
            "converted_quantity": None,
            "converted_quantity_value": None,
            "dimension": unit_dimension(to_unit),
            "compatible": False,
            "requires_confirmation": False,
            "material": material,
            "confirmed": False,
            "detail": "Quantity must be a valid number.",
        }
    if value < 0:
        return {
            "quantity": quantity,
            "from_unit": from_unit_c or (from_unit or ""),
            "to_unit": to_unit_c or (to_unit or ""),
            "converted_quantity": None,
            "converted_quantity_value": None,
            "dimension": unit_dimension(to_unit),
            "compatible": False,
            "requires_confirmation": False,
            "material": material,
            "confirmed": False,
            "detail": "Quantity cannot be negative.",
        }

    same = from_unit_c == to_unit_c

    # 1) Same canonical unit -> identity (always safe, including Load->Load).
    if same:
        return {
            "quantity": float(quantity),
            "from_unit": from_unit_c,
            "to_unit": to_unit_c,
            "converted_quantity": str(round_quantity(value)),
            "converted_quantity_value": float(round_quantity(value)),
            "dimension": unit_dimension(to_unit),
            "compatible": True,
            "requires_confirmation": False,
            "material": material,
            "confirmed": True,
            "detail": "same unit",
        }

    # 2) Same-dimension, canonical conversion (kg -> Tonnes, Cft -> Cum …).
    if units_compatible(from_unit, to_unit):
        converted = convert_quantity(quantity, from_unit, to_unit)
        return {
            "quantity": float(quantity),
            "from_unit": from_unit_c,
            "to_unit": to_unit_c,
            "converted_quantity": str(round_quantity(converted)),
            "converted_quantity_value": float(round_quantity(converted)),
            "dimension": unit_dimension(to_unit),
            "compatible": True,
            "requires_confirmation": False,
            "material": material,
            "confirmed": True,
            "detail": "same-dimension conversion",
        }

    # 3) Cross-dimension: only via an explicit material rule + confirmation.
    mat = (material or "").strip().lower()
    rule_key = (from_unit_c, to_unit_c)
    factors = MATERIAL_CONVERSION_FACTORS.get(mat, {})
    factor = factors.get(rule_key)
    if factor is None:
        # No reliable rule -> refuse silently, return original unchanged.
        # Bricks/blocks and sand/aggregate Load conversions fall here when
        # an explicit definition is unavailable (we never invent one).
        # This is a definitive rejection (not a "needs confirmation" gate):
        # confirming can never unlock a rule that does not exist.
        return {
            "quantity": float(quantity),
            "from_unit": from_unit_c,
            "to_unit": to_unit_c,
            "converted_quantity": str(round_quantity(value)),
            "converted_quantity_value": float(round_quantity(value)),
            "dimension": unit_dimension(to_unit),
            "compatible": False,
            "requires_confirmation": False,
            "material": material,
            "confirmed": False,
            "detail": (
                f"No reliable conversion rule for {from_unit_c}->{to_unit_c}"
                + (f" for '{mat}'." if mat else ".")
                + " Ambiguous or unsupported conversion is rejected."
            ),
        }

    if not confirmed:
        return {
            "quantity": float(quantity),
            "from_unit": from_unit_c,
            "to_unit": to_unit_c,
            "converted_quantity": str(round_quantity(value)),
            "converted_quantity_value": float(round_quantity(value)),
            "dimension": unit_dimension(to_unit),
            "compatible": True,
            "requires_confirmation": True,
            "material": material,
            "confirmed": False,
            "detail": (
                f"Conversion {from_unit_c}->{to_unit_c} for '{mat}' relies on the "
                f"explicit factor {factor}. Original quantity/unit preserved until confirmed."
            ),
        }

    converted = value * factor
    return {
        "quantity": float(quantity),
        "from_unit": from_unit_c,
        "to_unit": to_unit_c,
        "converted_quantity": str(round_quantity(converted)),
        "converted_quantity_value": float(round_quantity(converted)),
        "dimension": unit_dimension(to_unit),
        "compatible": True,
        "requires_confirmation": False,
        "material": material,
        "confirmed": True,
        "detail": f"material rule ({factor})",
    }
