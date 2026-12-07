// Deterministic material-unit normalisation and conversion helpers.
// Quantities stay numeric; callers decide display rounding.

type UnitMeta = { dimension: string; factor: number };

export const CANONICAL_UNITS: Record<string, UnitMeta> = {
  Kg: { dimension: "mass", factor: 1 },
  G: { dimension: "mass", factor: 0.001 },
  Quintal: { dimension: "mass", factor: 100 },
  Tonnes: { dimension: "mass", factor: 1000 },
  Litre: { dimension: "volume", factor: 1 },
  Ml: { dimension: "volume", factor: 0.001 },
  Cum: { dimension: "volume", factor: 1000 },
  Nos: { dimension: "count", factor: 1 },
  Bags: { dimension: "count", factor: 1 },
  Bundle: { dimension: "count", factor: 1 },
  Roll: { dimension: "count", factor: 1 },
  Sheet: { dimension: "count", factor: 1 },
  Piece: { dimension: "count", factor: 1 },
  Metre: { dimension: "length", factor: 1 },
  Feet: { dimension: "length", factor: 0.3048 },
  Sqm: { dimension: "area", factor: 1 },
  Sqft: { dimension: "area", factor: 0.09290304 },
  Day: { dimension: "time", factor: 1 },
  Hour: { dimension: "time", factor: 1 / 24 },
  Job: { dimension: "job", factor: 1 },
};

export const UNIT_ALIASES: Record<string, string> = {
  kg: "Kg", kgs: "Kg", "k.g": "Kg", "kgs.": "Kg", kilogram: "Kg", kilograms: "Kg",
  g: "G", gm: "G", gms: "G", gram: "G", grams: "G",
  quintal: "Quintal", qtl: "Quintal", qntl: "Quintal",
  ton: "Tonnes", tons: "Tonnes", tonne: "Tonnes", tonnes: "Tonnes", mt: "Tonnes",
  l: "Litre", lt: "Litre", ltr: "Litre", litre: "Litre", liter: "Litre", litres: "Litre", liters: "Litre",
  ml: "Ml", millilitre: "Ml", milliliter: "Ml",
  cum: "Cum", m3: "Cum", "cubic metre": "Cum", "cubic meter": "Cum",
  no: "Nos", nos: "Nos", "no.": "Nos", "nos.": "Nos", number: "Nos", numbers: "Nos",
  unit: "Nos", units: "Nos", pc: "Piece", pcs: "Piece", piece: "Piece", pieces: "Piece",
  bag: "Bags", bags: "Bags", sack: "Bags", sacks: "Bags",
  bundle: "Bundle", bundles: "Bundle", roll: "Roll", rolls: "Roll",
  sheet: "Sheet", sheets: "Sheet",
  m: "Metre", metre: "Metre", meter: "Metre", metres: "Metre", meters: "Metre", rmt: "Metre",
  ft: "Feet", feet: "Feet", foot: "Feet",
  sqm: "Sqm", "sq.m": "Sqm", sqmt: "Sqm", "square metre": "Sqm", "square meter": "Sqm",
  sqft: "Sqft", "sq.ft": "Sqft", "square feet": "Sqft", "square foot": "Sqft",
  day: "Day", days: "Day", hour: "Hour", hours: "Hour", hr: "Hour", hrs: "Hour",
  job: "Job", jobs: "Job", lumpsum: "Job", "lump sum": "Job",
};

export function normalizeUnit(unit?: string | null): string {
  const raw = String(unit || "").trim();
  if (!raw) return "";
  const key = raw.toLowerCase().split(/\s+/).join(" ");
  if (UNIT_ALIASES[key]) return UNIT_ALIASES[key];
  const canonical = Object.keys(CANONICAL_UNITS).find((u) => u.toLowerCase() === key);
  return canonical || raw;
}

export function unitDimension(unit?: string | null): string | null {
  return CANONICAL_UNITS[normalizeUnit(unit)]?.dimension || null;
}

export function unitsCompatible(fromUnit?: string | null, toUnit?: string | null): boolean {
  const a = normalizeUnit(fromUnit);
  const b = normalizeUnit(toUnit);
  if (!a || !b) return false;
  if (a === b) return true;
  return unitDimension(a) !== null && unitDimension(a) === unitDimension(b);
}

export function convertQuantity(quantity: number, fromUnit?: string | null, toUnit?: string | null): number {
  const value = Number(quantity);
  if (!Number.isFinite(value) || value < 0) throw new Error("Quantity must be a valid non-negative number.");
  const source = normalizeUnit(fromUnit);
  const target = normalizeUnit(toUnit);
  if (!source || !target) throw new Error("Both source and target units are required.");
  if (source === target) return value;
  const sourceMeta = CANONICAL_UNITS[source];
  const targetMeta = CANONICAL_UNITS[target];
  if (!sourceMeta) throw new Error(`Unknown unit: '${source}'.`);
  if (!targetMeta) throw new Error(`Unknown unit: '${target}'.`);
  if (sourceMeta.dimension !== targetMeta.dimension) {
    throw new Error(`Cannot convert ${source} (${sourceMeta.dimension}) to ${target} (${targetMeta.dimension}).`);
  }
  return (value * sourceMeta.factor) / targetMeta.factor;
}

export function roundQuantity(quantity: number, places = 3): number {
  const factor = 10 ** places;
  return Math.round((quantity + Number.EPSILON) * factor) / factor;
}

// ─────────────────────────────────────────────────────────────────────────────
// Material-aware conversion rules (Part H of Task 18). Mirrors core/units.py.
//
// Cross-dimension conversions are applied ONLY where an explicit,
// universally-defined material factor exists AND the caller confirms.
//   "cement":  1 Bags = 50 Kg = 0.05 Tonnes  (explicit 50 kg bag)
//   "steel":    mass-only conversions (Kg/Tonnes/Quintal are all mass anyway)
//   "bricks":   1 Thousand = 1000 Piece/Nos  (explicit bulk count definition)
//
// Sand/aggregate "Load" sizes are NOT invented here (no reliable single
// value), and brick bundle quantities are supplier-specific and not assumed.
// Those conversions are refused as ambiguous.
// ─────────────────────────────────────────────────────────────────────────────

export const MATERIAL_CONVERSION_FACTORS: Record<string, Record<string, number>> = {
  cement: {
    "Bags->Kg": 50,
    "Kg->Bags": 0.02,
    "Bags->Tonnes": 0.05,
    "Tonnes->Bags": 20,
  },
  steel: {
    "Kg->Tonnes": 0.001,
    "Tonnes->Kg": 1000,
    "Kg->Quintal": 0.01,
    "Quintal->Kg": 100,
  },
  bricks: {
    "Piece->Thousand": 0.001,
    "Thousand->Piece": 1000,
    "Nos->Thousand": 0.001,
    "Thousand->Nos": 1000,
  },
};

export type MaterialConversionResult = {
  quantity: number;
  from_unit: string;
  to_unit: string;
  converted_quantity: string | null;
  converted_quantity_value: number | null;
  dimension: string | null;
  compatible: boolean;
  requires_confirmation: boolean;
  material: string | null;
  confirmed: boolean;
  detail: string;
};

// Equivalent of Python's convert_with_material. Throws only on programming
// errors; ambiguous/unsupported conversions return the original untouched.
export function convertWithMaterial(
  quantity: number,
  fromUnit?: string | null,
  toUnit?: string | null,
  material?: string | null,
  confirmed = false
): MaterialConversionResult {
  const fromUnitC = normalizeUnit(fromUnit);
  const toUnitC = normalizeUnit(toUnit);
  const value = Number(quantity);

  if (!Number.isFinite(value)) {
    return {
      quantity, from_unit: fromUnitC || String(fromUnit || ""), to_unit: toUnitC || String(toUnit || ""),
      converted_quantity: null, converted_quantity_value: null, dimension: unitDimension(toUnit),
      compatible: false, requires_confirmation: false, material: material ?? null, confirmed: false,
      detail: "Quantity must be a valid number.",
    };
  }
  if (value < 0) {
    return {
      quantity, from_unit: fromUnitC || String(fromUnit || ""), to_unit: toUnitC || String(toUnit || ""),
      converted_quantity: null, converted_quantity_value: null, dimension: unitDimension(toUnit),
      compatible: false, requires_confirmation: false, material: material ?? null, confirmed: false,
      detail: "Quantity cannot be negative.",
    };
  }

  if (fromUnitC === toUnitC) {
    const rounded = roundQuantity(value);
    return {
      quantity: value, from_unit: fromUnitC, to_unit: toUnitC,
      converted_quantity: String(rounded), converted_quantity_value: rounded,
      dimension: unitDimension(toUnit), compatible: true, requires_confirmation: false,
      material: material ?? null, confirmed: true, detail: "same unit",
    };
  }

  if (unitsCompatible(fromUnit, toUnit)) {
    const converted = roundQuantity(convertQuantity(value, fromUnit, toUnit));
    return {
      quantity: value, from_unit: fromUnitC, to_unit: toUnitC,
      converted_quantity: String(converted), converted_quantity_value: converted,
      dimension: unitDimension(toUnit), compatible: true, requires_confirmation: false,
      material: material ?? null, confirmed: true, detail: "same-dimension conversion",
    };
  }

  // Cross-dimension: only via an explicit material rule + confirmation.
  const mat = (material || "").trim().toLowerCase();
  const key = `${fromUnitC}->${toUnitC}`;
  const factor = MATERIAL_CONVERSION_FACTORS[mat]?.[key];
  if (factor === undefined) {
    // Definitive rejection: no rule exists, so confirmation can never unlock it.
    return {
      quantity: value, from_unit: fromUnitC, to_unit: toUnitC,
      converted_quantity: String(roundQuantity(value)), converted_quantity_value: roundQuantity(value),
      dimension: unitDimension(toUnit), compatible: false,
      requires_confirmation: false, material: material ?? null, confirmed: false,
      detail: `No reliable conversion rule for ${fromUnitC}->${toUnitC}` + (mat ? ` for '${mat}'.` : ".") +
        " Ambiguous or unsupported conversion is rejected.",
    };
  }

  if (!confirmed) {
    return {
      quantity: value, from_unit: fromUnitC, to_unit: toUnitC,
      converted_quantity: String(roundQuantity(value)), converted_quantity_value: roundQuantity(value),
      dimension: unitDimension(toUnit), compatible: true, requires_confirmation: true,
      material: material ?? null, confirmed: false,
      detail: `Conversion ${fromUnitC}->${toUnitC} for '${mat}' relies on the explicit factor ${factor}. Original quantity/unit preserved until confirmed.`,
    };
  }

  const converted = roundQuantity(value * factor);
  return {
    quantity: value, from_unit: fromUnitC, to_unit: toUnitC,
    converted_quantity: String(converted), converted_quantity_value: converted,
    dimension: unitDimension(toUnit), compatible: true, requires_confirmation: false,
    material: material ?? null, confirmed: true, detail: `material rule (${factor})`,
  };
}
