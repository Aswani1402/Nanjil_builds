const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const ts = require("typescript");

const WEB_ROOT = path.resolve(__dirname, "..");
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nb-web-imp-test-"));

function compileImportLib() {
  const file = path.join(WEB_ROOT, "src", "lib", "vendor-catalog-import.ts");
  const opts = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    esModuleInterop: true,
    skipLibCheck: true,
    outDir: TMP_DIR,
  };
  const prog = ts.createProgram([file], opts, ts.createCompilerHost(opts));
  prog.emit();
}

compileImportLib();
const impMod = require(path.join(TMP_DIR, "vendor-catalog-import.js"));

after(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

function buildMinimalZip(filename, content) {
  const nameBuf = Buffer.from(filename, "utf8");
  const dataBuf = Buffer.from(content, "utf8");
  const compBuf = zlib.deflateRawSync(dataBuf);
  const local = Buffer.alloc(30 + nameBuf.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compBuf.length, 18);
  local.writeUInt32LE(dataBuf.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(local, 30);
  const cdOffset = local.length + compBuf.length;
  const cd = Buffer.alloc(46 + nameBuf.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(8, 10);
  cd.writeUInt32LE(compBuf.length, 20);
  cd.writeUInt32LE(dataBuf.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(0, 42);
  nameBuf.copy(cd, 46);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, compBuf, cd, eocd]);
}

describe("Batch 3: Vendor Catalogue File Parser & Validator", () => {
  it("parses CSV, XLSX, XML-XLS, and PDF and flags malformed/oversized inputs safely", () => {
    // Reject bad extension, empty, NUL CSV, bad ZIP, oversized
    assert.throws(() => impMod.parseUploadedCatalogFile("bad.txt", Buffer.from("a,b")), /Unsupported file type/);
    assert.throws(() => impMod.parseUploadedCatalogFile("empty.csv", Buffer.alloc(0)), /empty/);
    assert.throws(() => impMod.parseUploadedCatalogFile("bin.csv", Buffer.from("a\x00b")), /binary NUL/);
    assert.throws(() => impMod.parseUploadedCatalogFile("bad.xlsx", Buffer.from("notzip")), /Invalid XLSX/);
    assert.throws(
      () => impMod.parseUploadedCatalogFile("big.csv", Buffer.alloc(impMod.MAX_IMPORT_BYTES + 10, 65)),
      /exceeds maximum/
    );

    // Valid CSV + validation errors kept on row
    const csvRes = impMod.parseUploadedCatalogFile(
      "items.csv",
      Buffer.from("product_name,brand,unit,price,gst\nOPC 53,Ramco,Bags,390,28\n,BrandX,Bags,-5,99")
    );
    assert.equal(csvRes.ext, "csv");
    assert.equal(csvRes.rows.length, 2);
    const r1 = impMod.validateAndNormalizeImportRow(csvRes.rows[0]);
    assert.equal(r1.errors.length, 0);
    assert.equal(r1.normalized.unit_price_paise, 39000);
    const r2 = impMod.validateAndNormalizeImportRow(csvRes.rows[1]);
    assert.equal(r2.errors.length, 3); // missing product_name, negative price, GST > 28%

    // Valid XLSX
    const sheetXml =
      '<?xml version="1.0"?><worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="inlineStr"><is><t>product_name</t></is></c><c r="B1" t="inlineStr"><is><t>brand</t></is></c></row>' +
      '<row r="2"><c r="A2" t="inlineStr"><is><t>TMT Steel 12mm</t></is></c><c r="B2" t="inlineStr"><is><t>JSW</t></is></c></row>' +
      "</sheetData></worksheet>";
    const xlsxRes = impMod.parseUploadedCatalogFile("steel.xlsx", buildMinimalZip("xl/worksheets/sheet1.xml", sheetXml));
    assert.equal(xlsxRes.rows.length, 1);
    assert.equal(xlsxRes.rows[0].brand, "JSW");

    // Valid PDF
    const pdfBuf = Buffer.from("%PDF-1.4\nstream\nBT\n(product_name | brand | price) Tj\n(Sand | Local | 55) Tj\nET\nendstream\n%%EOF");
    const pdfRes = impMod.parseUploadedCatalogFile("sand.pdf", pdfBuf);
    assert.equal(pdfRes.rows.length, 1);
    assert.equal(pdfRes.rows[0].product_name, "Sand");
  });
});
