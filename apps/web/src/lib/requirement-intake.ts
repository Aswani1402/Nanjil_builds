/**
 * Deterministic Bulk Paste & CSV Requirement Line Item Parser.
 * Implements PRD Section 8.2 / 23.7 multi-channel intake producing canonical requirement rows.
 */

export const ALLOWED_UNITS = [
  "Bags",
  "Tonnes",
  "Kg",
  "Nos",
  "Sq.Ft",
  "Cu.Ft",
  "Cum",
  "Meters",
  "Litres",
  "Hour",
  "Day",
  "Shift",
  "Trip",
  "Sample",
  "Job",
  "Contract",
  "Unit",
] as const;

export interface ParsedRequirementRow {
  material_name: string;
  quantity: number;
  unit: string;
  subcategory_name: string;
  spec_notes: string;
}

export function normalizeUnit(raw: string | undefined | null): string {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "Unit";
  if (["bag", "bags", "sack", "sacks"].includes(s)) return "Bags";
  if (["t", "mt", "ton", "tons", "tonne", "tonnes", "metric ton"].includes(s)) return "Tonnes";
  if (["kg", "kgs", "kilogram", "kilograms"].includes(s)) return "Kg";
  if (["no", "nos", "pc", "pcs", "piece", "pieces", "each", "ea"].includes(s)) return "Nos";
  if (["sqft", "sq.ft", "sq ft", "sft"].includes(s)) return "Sq.Ft";
  if (["cuft", "cu.ft", "cu ft", "cft"].includes(s)) return "Cu.Ft";
  if (["cum", "cu.m", "m3", "cbm", "cubic metre", "cubic meter"].includes(s)) return "Cum";
  if (["m", "mtr", "mtrs", "meter", "meters", "metre", "metres", "rmt"].includes(s)) return "Meters";
  if (["l", "ltr", "ltrs", "litre", "litres", "liter", "liters"].includes(s)) return "Litres";
  if (["hr", "hrs", "hour", "hours"].includes(s)) return "Hour";
  if (["day", "days"].includes(s)) return "Day";
  if (["shift", "shifts"].includes(s)) return "Shift";
  if (["trip", "trips", "load", "loads"].includes(s)) return "Trip";
  if (["sample", "samples", "test", "tests"].includes(s)) return "Sample";
  if (["job", "jobs", "work"].includes(s)) return "Job";
  if (["contract", "contracts", "lumpsum", "lump sum"].includes(s)) return "Contract";
  const direct = ALLOWED_UNITS.find((u) => u.toLowerCase() === s);
  return direct || "Unit";
}

function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

export function parseCsvRequirements(csvText: string): ParsedRequirementRow[] {
  const lines = String(csvText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader = firstCols.some((c) =>
    ["material", "material_name", "item", "name", "qty", "quantity", "unit"].includes(c)
  );

  let idxName = 0;
  let idxQty = 1;
  let idxUnit = 2;
  let idxSubcat = 3;
  let idxSpec = 4;

  if (looksLikeHeader) {
    const findCol = (names: string[], fallback: number) => {
      const i = firstCols.findIndex((c) => names.some((n) => c.includes(n)));
      return i >= 0 ? i : fallback;
    };
    idxName = findCol(["material", "item", "name", "description"], 0);
    idxQty = findCol(["qty", "quantity"], 1);
    idxUnit = findCol(["unit", "uom"], 2);
    idxSubcat = findCol(["subcat", "category"], 3);
    idxSpec = findCol(["spec", "note", "remark", "grade"], 4);
  }

  const start = looksLikeHeader ? 1 : 0;
  const rows: ParsedRequirementRow[] = [];

  for (let i = start; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const name = String(cols[idxName] || "").trim();
    if (!name) continue;
    const rawQty = parseFloat(String(cols[idxQty] || "1").replace(/[^0-9.]/g, ""));
    const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.max(1, Math.round(rawQty)) : 1;
    const unit = normalizeUnit(cols[idxUnit]);
    const subcat = String(cols[idxSubcat] || "General").trim() || "General";
    const spec = String(cols[idxSpec] || "").trim();

    rows.push({
      material_name: name,
      quantity: qty,
      unit,
      subcategory_name: subcat,
      spec_notes: spec,
    });
  }

  return rows;
}

export function parseBulkTextRequirements(rawText: string): ParsedRequirementRow[] {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // If lines look like CSV with header or >= 3 comma-separated columns, use CSV parser
  const firstCommaCount = (lines[0].match(/,/g) || []).length;
  if (firstCommaCount >= 2 || lines[0].toLowerCase().startsWith("material")) {
    const csvRows = parseCsvRequirements(lines.join("\n"));
    if (csvRows.length > 0) return csvRows;
  }

  const rows: ParsedRequirementRow[] = [];
  for (const line of lines) {
    // Handle comma-separated line with >= 3 fields even inside mixed paste blocks
    const commaParts = splitCsvLine(line);
    if (commaParts.length >= 3 && /\d/.test(commaParts[1])) {
      const rawQty = parseFloat(String(commaParts[1] || "1").replace(/[^0-9.]/g, ""));
      rows.push({
        material_name: commaParts[0],
        quantity: Number.isFinite(rawQty) && rawQty > 0 ? Math.max(1, Math.round(rawQty)) : 1,
        unit: normalizeUnit(commaParts[2]),
        subcategory_name: String(commaParts[3] || "General").trim() || "General",
        spec_notes: String(commaParts[4] || "").trim(),
      });
      continue;
    }

    // Handle tab-separated or pipe-separated (e.g., pasted from Excel or WhatsApp)
    if (line.includes("\t") || line.includes("|")) {
      const sep = line.includes("\t") ? "\t" : "|";
      const parts = line.split(sep).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const qtyMatch = parts[1].match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
        const qty = qtyMatch ? Math.max(1, Math.round(parseFloat(qtyMatch[1]))) : Math.max(1, parseInt(parts[1], 10) || 1);
        const unit = normalizeUnit(qtyMatch?.[2] || parts[2] || "Unit");
        rows.push({
          material_name: parts[0],
          quantity: qty,
          unit,
          subcategory_name: "General",
          spec_notes: parts[3] || "",
        });
        continue;
      }
    }

    // Strip only explicit list bullets/numbering like "-", "*", "1.", "2)" (not bare "5 Tonnes ...")
    const cleaned = line.replace(/^(?:[-*•]+|\d+[.)])\s+/, "").trim();
    const trailingQty = cleaned.match(/^(.*?)[-:,]\s*(\d+(?:\.\d+)?)\s*([a-zA-Z.]+)?(?:\s*[-,:(]\s*(.*))?$/);
    if (trailingQty && trailingQty[1].trim()) {
      rows.push({
        material_name: trailingQty[1].trim(),
        quantity: Math.max(1, Math.round(parseFloat(trailingQty[2]))),
        unit: normalizeUnit(trailingQty[3]),
        subcategory_name: "General",
        spec_notes: (trailingQty[4] || "").replace(/\)$/, "").trim(),
      });
      continue;
    }

    // Handle leading quantity e.g. "100 Bags UltraTech Cement 53 Grade"
    const leadingQty = cleaned.match(/^(\d+(?:\.\d+)?)\s+([a-zA-Z.]+)\s+(.+)$/);
    if (leadingQty) {
      rows.push({
        material_name: leadingQty[3].trim(),
        quantity: Math.max(1, Math.round(parseFloat(leadingQty[1]))),
        unit: normalizeUnit(leadingQty[2]),
        subcategory_name: "General",
        spec_notes: "",
      });
      continue;
    }

    rows.push({
      material_name: cleaned,
      quantity: 1,
      unit: "Unit",
      subcategory_name: "General",
      spec_notes: "",
    });
  }

  return rows;
}
