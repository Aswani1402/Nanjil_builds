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
