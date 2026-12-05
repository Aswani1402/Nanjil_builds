"""Safe, zero-external-dependency parser and validator for vendor catalogue uploads (CSV, XLSX, XLS, PDF)."""

from __future__ import annotations

import csv
import io
import json
import re
import struct
import zipfile
import zlib
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

MAX_IMPORT_BYTES = 5 * 1024 * 1024  # 5 MB strict limit
MAX_DECOMPRESSED_XML_BYTES = 20 * 1024 * 1024  # Zip-bomb guard
MAX_IMPORT_ROWS = 1000
ALLOWED_EXTENSIONS = {"csv", "xlsx", "xls", "pdf"}
ALLOWED_AVAIL = {"in_stock", "made_to_order", "limited", "out_of_stock"}


class CatalogImportError(ValueError):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


def _norm_header(h: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", str(h or "").strip().lower()).strip("_")
    aliases = {
        "product": "product_name",
        "product_name": "product_name",
        "item": "product_name",
        "item_name": "product_name",
        "material_name": "product_name",
        "name": "product_name",
        "material": "material_ref",
        "material_code": "material_ref",
        "brand": "brand",
        "make": "brand",
        "manufacturer": "brand",
        "specification": "specification",
        "spec": "specification",
        "specs": "specification",
        "description": "specification",
        "unit": "unit",
        "uom": "unit",
        "price": "unit_price",
        "unit_price": "unit_price",
        "rate": "unit_price",
        "unit_price_inr": "unit_price",
        "price_inr": "unit_price",
        "gst": "gst_rate",
        "gst_rate": "gst_rate",
        "gst_percent": "gst_rate",
        "tax": "gst_rate",
        "gst_included": "gst_included",
        "availability": "availability_status",
        "availability_status": "availability_status",
        "stock": "availability_status",
        "moq": "min_order_qty",
        "min_order_qty": "min_order_qty",
        "minimum_order_qty": "min_order_qty",
        "delivery_locations": "delivery_locations",
        "locations": "delivery_locations",
        "delivery_towns": "delivery_locations",
    }
    return aliases.get(s, s)


def _rows_to_dicts(matrix: List[List[str]]) -> List[Dict[str, str]]:
    clean = [[str(c if c is not None else "").strip() for c in r] for r in matrix if any(str(c or "").strip() for c in r)]
    if len(clean) < 2:
        raise CatalogImportError("Uploaded file contains no data rows below header.", 422)
    headers = [_norm_header(h) for h in clean[0]]
    if "product_name" not in headers and "material_ref" not in headers:
        raise CatalogImportError(
            "Missing required column header (expected 'product_name' / 'item' / 'material_name').",
            422,
        )
    out: List[Dict[str, str]] = []
    for row in clean[1 : MAX_IMPORT_ROWS + 1]:
        d: Dict[str, str] = {}
        for idx, val in enumerate(row):
            if idx < len(headers) and headers[idx]:
                d[headers[idx]] = val
        out.append(d)
    return out


def _parse_csv_bytes(data: bytes) -> List[Dict[str, str]]:
    if b"\x00" in data:
        raise CatalogImportError("Malformed CSV file: contains binary NUL bytes.", 400)
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    reader = csv.reader(io.StringIO(text))
    matrix = [row for row in reader]
    return _rows_to_dicts(matrix)


def _col_letters_to_index(ref: str) -> int:
    col = 0
    for ch in ref:
        if ch.isalpha():
            col = col * 26 + (ord(ch.upper()) - ord("A") + 1)
        else:
            break
    return max(0, col - 1)


def _parse_xlsx_bytes(data: bytes) -> List[Dict[str, str]]:
    if not data.startswith(b"PK\x03\x04"):
        raise CatalogImportError("Invalid XLSX file signature.", 400)
    try:
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            total_uncomp = sum(info.file_size for info in zf.infolist())
            if total_uncomp > MAX_DECOMPRESSED_XML_BYTES:
                raise CatalogImportError("XLSX archive exceeds safe decompressed size limit.", 400)
            names = set(zf.namelist())
            sheet_name = None
            for candidate in ("xl/worksheets/sheet1.xml",):
                if candidate in names:
                    sheet_name = candidate
                    break
            if not sheet_name:
                sheet_candidates = sorted(n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
                if not sheet_candidates:
                    raise CatalogImportError("XLSX file contains no readable worksheet.", 422)
                sheet_name = sheet_candidates[0]

            shared: List[str] = []
            if "xl/sharedStrings.xml" in names:
                sst_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                for si in sst_root.iter():
                    if si.tag.endswith("}si") or si.tag == "si":
                        parts = [t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t"]
                        shared.append("".join(parts))

            ws_root = ET.fromstring(zf.read(sheet_name))
            matrix: List[List[str]] = []
            for row_el in ws_root.iter():
                if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                    continue
                row_vals: Dict[int, str] = {}
                max_col = -1
                seq_col = 0
                for c_el in row_el:
                    if not (c_el.tag.endswith("}c") or c_el.tag == "c"):
                        continue
                    ref = c_el.attrib.get("r", "")
                    col_idx = _col_letters_to_index(ref) if ref else seq_col
                    seq_col = col_idx + 1
                    max_col = max(max_col, col_idx)
                    ctype = c_el.attrib.get("t", "")
                    val = ""
                    if ctype == "inlineStr":
                        val = "".join(t.text or "" for t in c_el.iter() if t.tag.endswith("}t") or t.tag == "t")
                    else:
                        v_el = next((ch for ch in c_el if ch.tag.endswith("}v") or ch.tag == "v"), None)
                        raw_v = v_el.text if (v_el is not None and v_el.text is not None) else ""
                        if ctype == "s" and raw_v.isdigit():
                            idx = int(raw_v)
                            val = shared[idx] if 0 <= idx < len(shared) else ""
                        else:
                            val = raw_v
                    row_vals[col_idx] = val
                if max_col >= 0:
                    matrix.append([row_vals.get(i, "") for i in range(max_col + 1)])
            return _rows_to_dicts(matrix)
    except CatalogImportError:
        raise
    except zipfile.BadZipFile:
        raise CatalogImportError("Malformed XLSX ZIP container.", 400)
    except Exception as exc:
        raise CatalogImportError(f"Could not parse XLSX workbook: {str(exc)[:120]}", 422)


def _decode_biff8_string(buf: bytes, offset: int, two_byte_len: bool = True) -> Tuple[str, int]:
    if two_byte_len:
        if offset + 3 > len(buf):
            return "", len(buf)
        char_len = struct.unpack_from("<H", buf, offset)[0]
        flags = buf[offset + 2]
        pos = offset + 3
    else:
        if offset + 2 > len(buf):
            return "", len(buf)
        char_len = buf[offset]
        flags = buf[offset + 1]
        pos = offset + 2
    is_utf16 = bool(flags & 0x01)
    has_rich = bool(flags & 0x08)
    has_ext = bool(flags & 0x04)
    c_runs = struct.unpack_from("<H", buf, pos)[0] if has_rich else 0
    if has_rich:
        pos += 2
    c_ext = struct.unpack_from("<I", buf, pos)[0] if has_ext else 0
    if has_ext:
        pos += 4
    byte_len = char_len * (2 if is_utf16 else 1)
    raw = buf[pos : pos + byte_len]
    pos += byte_len + (c_runs * 4) + c_ext
    text = raw.decode("utf-16le", errors="ignore") if is_utf16 else raw.decode("latin-1", errors="ignore")
    return text, pos


def _decode_rk(rk: int) -> float:
    is_div100 = bool(rk & 0x01)
    is_int = bool(rk & 0x02)
    if is_int:
        val = float(rk >> 2)
    else:
        raw = struct.pack("<Q", (rk & 0xFFFFFFFC) << 32)
        val = struct.unpack("<d", raw)[0]
    if is_div100:
        val /= 100.0
    return val


def _extract_ole2_workbook_stream(data: bytes) -> bytes:
    if len(data) < 512 or data[:8] != b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise CatalogImportError("Invalid XLS OLE2 header.", 400)
    sector_shift = struct.unpack_from("<H", data, 30)[0]
    sector_size = 1 << sector_shift
    if sector_size not in (512, 4096):
        raise CatalogImportError("Unsupported OLE2 sector size.", 400)
    first_dir_sec = struct.unpack_from("<I", data, 48)[0]
    difat = [struct.unpack_from("<i", data, 76 + i * 4)[0] for i in range(109) if struct.unpack_from("<i", data, 76 + i * 4)[0] >= 0]

    def read_sec(sec: int) -> bytes:
        off = 512 + sec * sector_size
        return data[off : off + sector_size]

    fat: List[int] = []
    for fsec in difat:
        sb = read_sec(fsec)
        for i in range(0, len(sb), 4):
            fat.append(struct.unpack_from("<i", sb, i)[0])

    def read_chain(start_sec: int, max_bytes: Optional[int] = None) -> bytes:
        out = bytearray()
        cur = start_sec
        seen = set()
        while cur >= 0 and cur not in seen and len(out) < MAX_DECOMPRESSED_XML_BYTES:
            seen.add(cur)
            out.extend(read_sec(cur))
            cur = fat[cur] if cur < len(fat) else -2
        return bytes(out[:max_bytes]) if max_bytes is not None else bytes(out)

    dir_bytes = read_chain(first_dir_sec)
    for off in range(0, len(dir_bytes), 128):
        entry = dir_bytes[off : off + 128]
        if len(entry) < 128:
            break
        nlen = struct.unpack_from("<H", entry, 64)[0]
        if nlen < 2 or nlen > 64:
            continue
        name = entry[: nlen - 2].decode("utf-16le", errors="ignore")
        if name.lower() in ("workbook", "book"):
            start_sec = struct.unpack_from("<i", entry, 116)[0]
            size = struct.unpack_from("<I", entry, 120)[0]
            return read_chain(start_sec, size)
    raise CatalogImportError("XLS file does not contain a readable Workbook stream.", 422)


def _parse_xls_bytes(data: bytes) -> List[Dict[str, str]]:
    stripped = data.lstrip()
    if stripped.startswith(b"<?xml") or stripped.startswith(b"<Workbook"):
        try:
            root = ET.fromstring(stripped.decode("utf-8-sig", errors="replace"))
            matrix: List[List[str]] = []
            for row_el in root.iter():
                if row_el.tag.endswith("}Row") or row_el.tag == "Row":
                    row_vals = ["".join(c.itertext()).strip() for c in row_el]
                    if any(row_vals):
                        matrix.append(row_vals)
            return _rows_to_dicts(matrix)
        except CatalogImportError:
            raise
        except Exception as exc:
            raise CatalogImportError(f"Malformed XML XLS file: {str(exc)[:100]}", 422)

    stream = _extract_ole2_workbook_stream(data)
    sst: List[str] = []
    cells: Dict[Tuple[int, int], str] = {}
    pos = 0
    while pos + 4 <= len(stream):
        rec_id, rec_len = struct.unpack_from("<HH", stream, pos)
        pos += 4
        payload = stream[pos : pos + rec_len]
        pos += rec_len
        if rec_id == 0x00FC:  # SST
            if len(payload) >= 8:
                total_unique = struct.unpack_from("<I", payload, 4)[0]
                p = 8
                for _ in range(min(total_unique, 10000)):
                    if p >= len(payload):
                        break
                    txt, p = _decode_biff8_string(payload, p, two_byte_len=True)
                    sst.append(txt)
        elif rec_id == 0x00FD and len(payload) >= 10:  # LABELSST
            r, c, _, idx = struct.unpack_from("<HHHI", payload, 0)
            if 0 <= idx < len(sst):
                cells[(r, c)] = sst[idx]
        elif rec_id == 0x0204 and len(payload) >= 8:  # LABEL
            r, c, _ = struct.unpack_from("<HHH", payload, 0)
            txt, _ = _decode_biff8_string(payload, 6, two_byte_len=True)
            cells[(r, c)] = txt
        elif rec_id == 0x0203 and len(payload) >= 14:  # NUMBER
            r, c, _, num = struct.unpack_from("<HHHd", payload, 0)
            cells[(r, c)] = str(int(num) if num.is_integer() else round(num, 4))
        elif rec_id == 0x027E and len(payload) >= 10:  # RK
            r, c, _, rk = struct.unpack_from("<HHHi", payload, 0)
            val = _decode_rk(rk)
            cells[(r, c)] = str(int(val) if val.is_integer() else round(val, 4))
        elif rec_id == 0x00BD and len(payload) >= 6:  # MULRK
            r, c_first = struct.unpack_from("<HH", payload, 0)
            n = (len(payload) - 6) // 6
            for i in range(n):
                _, rk = struct.unpack_from("<Hi", payload, 4 + i * 6)
                val = _decode_rk(rk)
                cells[(r, c_first + i)] = str(int(val) if val.is_integer() else round(val, 4))

    if not cells:
        raise CatalogImportError("XLS workbook yielded no extractable cells.", 422)
    max_r = max(r for r, _ in cells)
    max_c = max(c for _, c in cells)
    matrix = [[cells.get((r, c), "") for c in range(max_c + 1)] for r in range(max_r + 1)]
    return _rows_to_dicts(matrix)


def _extract_pdf_text_lines(data: bytes) -> List[str]:
    if not data.startswith(b"%PDF-"):
        raise CatalogImportError("Invalid PDF file signature.", 400)
    if b"/Encrypt" in data:
        raise CatalogImportError("Encrypted PDFs cannot be imported.", 422)

    chunks: List[str] = []
    # Collect raw uncompressed text and zlib-compressed content streams
    streams = re.findall(rb"stream\r?\n(.*?)\r?\nendstream", data, flags=re.S)
    for st in streams:
        decoded_bytes = st
        if len(st) > 2 and st[0] == 0x78:
            try:
                decoded_bytes = zlib.decompress(st)
            except Exception:
                pass
        chunks.append(decoded_bytes.decode("latin-1", errors="ignore"))
    if not chunks:
        chunks.append(data.decode("latin-1", errors="ignore"))

    lines: List[str] = []
    for chunk in chunks:
        # Extract literal strings inside (...) Tj or [...] TJ
        for m in re.finditer(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[(.*?)\]\s*TJ", chunk, flags=re.S):
            if m.group(1) is not None:
                txt = m.group(1).replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\")
            else:
                parts = re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", m.group(2) or "")
                txt = "".join(p.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\") for p in parts)
            txt = txt.strip()
            if txt:
                lines.append(txt)
    return lines


def _parse_pdf_bytes(data: bytes) -> List[Dict[str, str]]:
    lines = _extract_pdf_text_lines(data)
    if not lines:
        raise CatalogImportError(
            "PDF contains no extractable text (scanned or image-only PDFs require CSV/XLSX upload).",
            422,
        )
    # Try delimited rows first (comma, pipe, tab, or multi-space columns)
    matrix: List[List[str]] = []
    for line in lines:
        if "|" in line:
            matrix.append([c.strip() for c in line.split("|")])
        elif "\t" in line:
            matrix.append([c.strip() for c in line.split("\t")])
        elif "," in line:
            matrix.append(next(csv.reader([line])))
        else:
            cols = re.split(r"\s{2,}", line.strip())
            if len(cols) >= 2:
                matrix.append(cols)
    if not matrix:
        raise CatalogImportError("PDF text could not be parsed into tabular product rows.", 422)
    return _rows_to_dicts(matrix)


def parse_uploaded_catalog_file(filename: str, data: bytes) -> Tuple[str, List[Dict[str, str]]]:
    if not filename or "." not in filename:
        raise CatalogImportError("Filename must include a valid extension (.csv, .xlsx, .xls, .pdf).", 400)
    ext = filename.rsplit(".", 1)[-1].strip().lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise CatalogImportError(f"Unsupported file type '.{ext}'. Allowed: CSV, XLSX, XLS, PDF.", 400)
    if not data or len(data) == 0:
        raise CatalogImportError("Uploaded file is empty.", 400)
    if len(data) > MAX_IMPORT_BYTES:
        raise CatalogImportError(f"File exceeds maximum allowed size of {MAX_IMPORT_BYTES // (1024 * 1024)} MB.", 413)

    if ext == "csv":
        return ext, _parse_csv_bytes(data)
    if ext == "xlsx":
        return ext, _parse_xlsx_bytes(data)
    if ext == "xls":
        return ext, _parse_xls_bytes(data)
    return ext, _parse_pdf_bytes(data)


def validate_and_normalize_import_row(raw: Dict[str, Any]) -> Tuple[Dict[str, Any], List[str]]:
    errors: List[str] = []
    product_name = str(raw.get("product_name") or "").strip()
    if not product_name:
        errors.append("Missing product_name")
    elif len(product_name) > 255:
        errors.append("product_name exceeds 255 characters")

    brand = str(raw.get("brand") or "").strip() or None
    specification = str(raw.get("specification") or "").strip() or None
    unit = str(raw.get("unit") or "").strip() or "Unit"

    raw_price = str(raw.get("unit_price") or raw.get("unit_price_inr") or "").strip().replace(",", "")
    unit_price_paise: Optional[int] = None
    if raw_price:
        cleaned_price = re.sub(r"[₹INRinr\s]", "", raw_price)
        try:
            pval = float(cleaned_price)
            if pval < 0:
                errors.append("unit_price cannot be negative")
            else:
                unit_price_paise = int(round(pval * 100))
        except ValueError:
            errors.append(f"Invalid numeric price '{raw_price}'")

    raw_gst = str(raw.get("gst_rate") or raw.get("gst_rate_bps") or "").strip().replace("%", "")
    gst_rate_bps: Optional[int] = None
    if raw_gst:
        try:
            gval = float(raw_gst)
            # Accept percentage (0..28) or bps (e.g. 1800)
            bps = int(round(gval)) if gval >= 100 else int(round(gval * 100))
            if not (0 <= bps <= 2800):
                errors.append("GST rate must be between 0% and 28%")
            else:
                gst_rate_bps = bps
        except ValueError:
            errors.append(f"Invalid GST value '{raw_gst}'")

    raw_gst_inc = str(raw.get("gst_included") or "").strip().lower()
    gst_included = raw_gst_inc in {"true", "1", "yes", "y", "included"}

    raw_avail = str(raw.get("availability_status") or "in_stock").strip().lower().replace(" ", "_")
    avail_map = {"available": "in_stock", "instock": "in_stock", "yes": "in_stock", "out": "out_of_stock"}
    avail = avail_map.get(raw_avail, raw_avail)
    if avail not in ALLOWED_AVAIL:
        errors.append(f"Invalid availability '{raw_avail}'")
        avail = "in_stock"

    raw_moq = str(raw.get("min_order_qty") or "").strip()
    moq: Optional[int] = None
    if raw_moq:
        try:
            mval = int(float(raw_moq))
            if mval < 1:
                errors.append("min_order_qty must be at least 1")
            else:
                moq = mval
        except ValueError:
            errors.append(f"Invalid min_order_qty '{raw_moq}'")

    raw_locs = raw.get("delivery_locations")
    if isinstance(raw_locs, list):
        locs = [str(x).strip() for x in raw_locs if str(x).strip()]
    else:
        locs = [x.strip() for x in re.split(r"[;|,]", str(raw_locs or "")) if x.strip()]

    return {
        "product_name": product_name,
        "brand": brand,
        "specification": specification,
        "unit": unit,
        "unit_price_paise": unit_price_paise,
        "gst_rate_bps": gst_rate_bps,
        "gst_included": gst_included,
        "availability_status": avail,
        "min_order_qty": moq,
        "delivery_locations": json.dumps(locs) if locs else None,
        "material_ref": str(raw.get("material_ref") or "").strip() or None,
    }, errors
