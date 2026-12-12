const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const os = require("node:os");
const path = require("node:path");
const ts = require("typescript");

const WEB_ROOT = path.resolve(__dirname, "..");
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nb-web-int-test-"));

process.env.JWT_SECRET_KEY = "isolated_int_jwt_secret_key_min_32_characters";
process.env.SECRET_KEY = process.env.JWT_SECRET_KEY;
process.env.RFQ_INVITE_SECRET = "isolated_int_rfq_invite_secret_32_characters";

function compileFiles() {
  const files = [
    path.join(WEB_ROOT, "src", "lib", "requirement-intake.ts"),
    path.join(WEB_ROOT, "src", "lib", "site-url.ts"),
    path.join(WEB_ROOT, "src", "lib", "document-counters.ts"),
    path.join(WEB_ROOT, "src", "lib", "audit.ts"),
    path.join(WEB_ROOT, "src", "lib", "purchase-award.ts"),
    path.join(WEB_ROOT, "src", "lib", "neon.ts"),
    path.join(WEB_ROOT, "src", "lib", "server-auth.ts"),
    path.join(WEB_ROOT, "src", "lib", "po-pdf.ts"),
    path.join(WEB_ROOT, "src", "lib", "integrations.ts"),
    path.join(WEB_ROOT, "src", "lib", "services-catalogue.ts"),
    path.join(WEB_ROOT, "src", "lib", "vendor-catalog-import.ts"),
    path.join(WEB_ROOT, "src", "lib", "whatsapp.ts"),
    path.join(WEB_ROOT, "src", "lib", "units.ts"),
    path.join(WEB_ROOT, "src", "app", "api", "v1", "catalogue", "categories", "route.ts"),
    path.join(WEB_ROOT, "src", "app", "api", "v1", "catalogue", "materials", "route.ts"),
    path.join(WEB_ROOT, "src", "app", "api", "v1", "[...path]", "route.ts"),
  ];
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    esModuleInterop: true,
    resolveJsonModule: true,
    skipLibCheck: true,
    strict: false,
    baseUrl: WEB_ROOT,
    rootDir: path.join(WEB_ROOT, "src"),
    outDir: TMP_DIR,
    paths: { "@/*": ["src/*"] },
  };
  const program = ts.createProgram(files, options, ts.createCompilerHost(options));
  const emit = program.emit();
  const diags = ts.getPreEmitDiagnostics(program).concat(emit.diagnostics);
  if (diags.length > 0) {
    throw new Error(ts.formatDiagnosticsWithColorAndContext(diags, {
      getCurrentDirectory: () => WEB_ROOT,
      getCanonicalFileName: (f) => f,
      getNewLine: () => "\n",
    }));
  }
}

compileFiles();

let mockDbConfigured = true;
const mockState = {
  organizations: [
    { id: "org_b1", name: "Builder One Ltd", org_type: "builder", is_active: true },
    { id: "org_v1", name: "Vendor One", org_type: "vendor", is_active: true },
  ],
  users: [
    { id: "usr_b1", org_id: "org_b1", email: "b1@test.in", full_name: "Builder One", role: "buyer", is_active: true },
    { id: "usr_a1", org_id: "org_b1", email: "a1@test.in", full_name: "Approver One", role: "approver", is_active: true },
  ],
  material_categories: [{ id: "cat_1", name: "Cement & Concrete", slug: "cement-concrete" }],
  material_subcategories: [{ id: "sub_1", category_id: "cat_1", name: "OPC Cement", slug: "opc-cement" }],
  materials: [
    {
      id: "mat_1",
      category_id: "cat_1",
      subcategory_id: "sub_1",
      material_code: "MAT-000001",
      name: "OPC 53 Grade Cement",
      unit: "Bags",
      spec: "50kg Bag",
      grade_variant: "53 Grade",
      is_active: true,
    },
  ],
  material_aliases: [{ id: "mal_1", material_id: "mat_1", alias_name: "Portland 53 Cement", locale: "en" }],
  service_categories: [{ id: "scat_1", name: "Earthwork", slug: "earthwork", description: "Excavation", sort_order: 1, is_active: true }],
  services: [
    {
      id: "svc_1",
      service_category_id: "scat_1",
      service_code: "SRV-0101",
      name: "JCB Backhoe Loader",
      slug: "jcb-backhoe-loader",
      provider_type: "equipment_rental",
      pricing_unit: "Hour",
      description: "Backhoe hire",
      rfq_details_prompt: "Specify site hours",
      is_active: true,
    },
  ],
  vendors: [
    { id: "vnd_pub", org_id: "org_v1", name: "Public Depot", phone: "9842100001", town: "Nagercoil", pincode: "629001", district: "Kanyakumari", state: "Tamil Nadu", is_verified: true, verification_status: "verified", is_active: true, is_public_directory: true, products_summary: "Cement" },
  ],
  vendor_materials: [{ id: "vm_1", vendor_id: "vnd_pub", material_id: "mat_1", mapping_status: "verified", mapping_source: "admin", vendor_unit: "Bags", is_active: true }],
  vendor_services: [],
  vendor_categories: [],
  projects: [{ id: "prj_1", org_id: "org_b1", name: "Site A", project_code: "PRJ-001", site_address: "Nagercoil", town: "Nagercoil", status: "active" }],
  requirements: [],
  requirement_line_items: [],
  rfqs: [],
  rfq_line_items: [],
  active_rfq_line_item_claims: [],
  rfq_vendor_invitations: [],
  quotes: [],
  quote_line_items: [],
  purchase_orders: [],
  integrations: [],
  integration_credentials: [],
  webhook_endpoints: [],
  webhook_deliveries: [],
  inbound_idempotency_records: [],
  external_vendor_references: [],
  document_counters: [],
  audit_logs: [],
};

async function mockSql(rawQuery, params = []) {
  const q = rawQuery.replace(/\s+/g, " ").trim().toLowerCase();
  if (q.includes("information_schema.columns")) return [{ c: 2 }];
  if (q.includes("information_schema.tables")) return [{ c: 1 }];
  if (q.startsWith("insert into audit_logs")) return [];
  if (q.startsWith("select u.id, u.email")) {
    const u = mockState.users.find((x) => x.id === params[0]);
    if (!u) return [];
    const o = mockState.organizations.find((x) => x.id === u.org_id);
    return [{ ...u, org_type: o?.org_type, org_name: o?.name }];
  }
  if (q.startsWith("select c.id, c.name, c.slug")) {
    return mockState.material_categories.map((c) => ({ ...c, material_count: 1, subcategory_count: 1 }));
  }
  if (q.startsWith("select count(*)::int as total from materials")) return [{ total: 1 }];
  if (q.startsWith("select m.id, m.material_code, m.name")) {
    return mockState.materials.map((m) => ({ ...m, category_name: "Cement & Concrete", subcategory_name: "OPC Cement" }));
  }
  if (q.startsWith("select material_id, alias_name from material_aliases")) {
    return mockState.material_aliases;
  }
  if (q.startsWith("select * from organizations where id = $1")) return mockState.organizations.filter((x) => x.id === params[0]);
  if (q.startsWith("select * from integrations where org_id = $1") && q.includes("order by created_at")) return mockState.integrations.filter((x) => x.org_id === params[0]);
  if (q.startsWith("select * from integrations where org_id = $1 and is_enabled = true")) return mockState.integrations.filter((x) => x.org_id === params[0] && x.is_enabled);
  if (q.startsWith("select * from integrations where id = $1")) return mockState.integrations.filter((x) => x.id === params[0]);
  if (q.startsWith("insert into integrations")) {
    const row = { id: params[0], org_id: params[1], provider: "generic", display_name: params[2], is_enabled: true, created_at: new Date().toISOString() };
    mockState.integrations.push(row);
    return [row];
  }
  if (q.startsWith("select * from integration_credentials where org_id = $1")) return mockState.integration_credentials.filter((x) => x.org_id === params[0]);
  if (q.startsWith("select * from integration_credentials where api_key_hash = $1")) return mockState.integration_credentials.filter((x) => x.api_key_hash === params[0]);
  if (q.startsWith("insert into integration_credentials")) {
    const row = { id: params[0], org_id: params[1], integration_id: params[2], integration_name: params[3], client_id: params[4], key_prefix: params[5], api_key_hash: params[6], created_by: params[7], is_active: true, created_at: new Date().toISOString(), revoked_at: null, last_used_at: null };
    mockState.integration_credentials.push(row);
    return [row];
  }
  if (q.startsWith("update integration_credentials set is_active = false")) {
    const c = mockState.integration_credentials.find((x) => x.id === params[0] && x.org_id === params[1]);
    if (!c) return [];
    c.is_active = false;
    c.revoked_at = new Date().toISOString();
    return [c];
  }
  if (q.startsWith("update integration_credentials set last_used_at")) return [];
  if (q.startsWith("select * from webhook_endpoints where integration_id = $1 and is_enabled = true")) {
    return mockState.webhook_endpoints.filter((x) => x.integration_id === params[0] && x.is_enabled);
  }
  if (q.startsWith("select * from webhook_endpoints where integration_id = $1")) {
    return mockState.webhook_endpoints.filter((x) => x.integration_id === params[0]);
  }
  if (q.startsWith("select * from webhook_endpoints where id = $1")) {
    return mockState.webhook_endpoints.filter((x) => x.id === params[0]);
  }
  if (q.startsWith("insert into webhook_endpoints")) {
    const row = { id: params[0], integration_id: params[1], org_id: params[2], url: params[3], signing_secret_encrypted: params[4], secret_prefix: params[5], subscribed_events: params[6], is_enabled: params[7], updated_at: new Date().toISOString() };
    mockState.webhook_endpoints.push(row);
    return [row];
  }
  if (q.startsWith("select * from webhook_deliveries where org_id = $1")) return mockState.webhook_deliveries.filter((x) => x.org_id === params[0]);
  if (q.startsWith("select * from webhook_deliveries where id = $1")) return mockState.webhook_deliveries.filter((x) => x.id === params[0]);
  if (q.startsWith("insert into webhook_deliveries")) {
    const row = { id: params[0], webhook_endpoint_id: params[1], integration_id: params[2], org_id: params[3], event_id: params[4], event_type: params[5], entity_type: params[6], entity_id: params[7], payload_json: params[8], attempt_count: 0, status: "pending", created_at: new Date().toISOString() };
    mockState.webhook_deliveries.push(row);
    return [row];
  }
  if (q.startsWith("update webhook_deliveries")) {
    const id = params[params.length - 1];
    const row = mockState.webhook_deliveries.find((x) => x.id === id);
    if (!row) return [];
    row.attempt_count = params[0];
    if (q.includes("status = 'delivered'")) {
      row.status = "delivered";
      row.last_http_status = params[1];
      row.last_error = null;
      row.delivered_at = new Date().toISOString();
    } else if (q.includes("status = 'retrying'")) {
      row.status = "retrying";
      row.last_http_status = params[1];
      row.last_error = params[2];
      row.next_retry_at = params[3];
    }
    return [row];
  }
  if (q.startsWith("select * from inbound_idempotency_records")) {
    return mockState.inbound_idempotency_records.filter((x) => x.integration_id === params[0] && x.idempotency_key === params[1]);
  }
  if (q.startsWith("insert into inbound_idempotency_records")) {
    const row = { id: params[0], integration_id: params[1], org_id: params[2], idempotency_key: params[3], request_hash: params[4], entity_id: params[5], response_body: params[6] };
    mockState.inbound_idempotency_records.push(row);
    return [row];
  }
  if (q.startsWith("select * from requirements where org_id = $1 and external_id = $2")) {
    return mockState.requirements.filter((x) => x.org_id === params[0] && x.external_id === params[1]);
  }
  if (q.startsWith("select * from requirements where org_id = $1 and (integration_id is not null")) {
    return mockState.requirements.filter((x) => x.org_id === params[0]);
  }
  if (q.includes("from projects where id = $1 and org_id = $2")) {
    return mockState.projects.filter((x) => x.id === params[0] && x.org_id === params[1]);
  }
  if (q.startsWith("select * from rfqs where requirement_id = $1")) {
    return mockState.rfqs.filter((x) => x.requirement_id === params[0]);
  }
  if (q.startsWith("select count(*)::int as c from quotes where rfq_id = $1")) {
    return [{ c: mockState.quotes.filter((x) => x.rfq_id === params[0]).length }];
  }
  if (q.startsWith("select * from projects where org_id = $1")) {
    return mockState.projects.filter((x) => x.org_id === params[0]);
  }
  if (q.startsWith("select * from users where org_id = $1")) {
    return mockState.users.filter((x) => x.org_id === params[0]);
  }
  if (q.startsWith("insert into document_counters")) {
    const key = params[0];
    let c = mockState.document_counters.find((x) => x.counter_key === key);
    if (!c) { c = { counter_key: key, last_value: 1 }; mockState.document_counters.push(c); }
    else c.last_value += 1;
    return [c];
  }
  if (q.startsWith("select m.*, s.name as subcat_name from materials")) {
    return mockState.materials.filter((m) => m.name.toLowerCase() === String(params[0]).toLowerCase()).map((m) => ({ ...m, subcat_name: "OPC Cement" }));
  }
  if (q.startsWith("select m.*, s.name as subcat_name from material_aliases")) return [];
  if (q.startsWith("select s.*, sc.name as cat_name from services s")) {
    return mockState.services
      .filter((s) => s.id === params[0] || s.service_code === params[0] || s.slug === params[0])
      .map((s) => {
        const cat = mockState.service_categories.find((c) => c.id === s.service_category_id);
        return { ...s, cat_name: cat?.name || "Earthwork" };
      });
  }
  if (q.startsWith("select vsm.mapping_status")) {
    return mockState.vendor_services
      .filter((m) => m.service_id === params[0] && m.is_active && m.mapping_status !== "rejected")
      .map((m) => {
        const v = mockState.vendors.find((x) => x.id === m.vendor_id);
        return v && v.is_active && v.is_public_directory ? { ...v, ...m, id: v.id } : null;
      })
      .filter(Boolean);
  }
  if (q.startsWith("select v.* from vendors v join vendor_categories")) {
    return [];
  }
  if (q.startsWith("select s.id, s.name, s.service_category_id")) {
    return mockState.services.filter((s) => s.id === params[0] || s.service_code === params[0]).map((s) => {
      const cat = mockState.service_categories.find((c) => c.id === s.service_category_id);
      return { ...s, category_name: cat?.name || "Earthwork" };
    });
  }
  if (q.startsWith("select r.*, p.name as project_name")) {
    const r = mockState.requirements.find((x) => x.id === params[0]);
    if (!r) return [];
    const p = mockState.projects.find((x) => x.id === r.project_id);
    return [{ ...r, project_name: p?.name || null, project_code: p?.project_code || null }];
  }
  if (q.startsWith("select rfi.id as rfq_line_item_id, rli.* from rfq_line_items")) {
    return mockState.rfq_line_items
      .filter((x) => x.rfq_id === params[0])
      .map((x) => {
        const r = mockState.requirement_line_items.find((ri) => ri.id === x.requirement_line_item_id);
        return r ? { ...r, rfq_line_item_id: x.id } : null;
      })
      .filter(Boolean);
  }
  if (q.startsWith("insert into requirements")) {
    const hasReqType = q.includes("requirement_type");
    const row = hasReqType
      ? {
          id: params[0],
          requirement_code: params[1],
          org_id: params[2],
          project_id: params[3],
          title: params[4],
          requirement_type: params[5],
          source: "portal",
          integration_id: null,
          external_id: null,
          status: "rfq_created",
          delivery_address: params[6],
          delivery_date: params[7],
          instructions: params[8],
          created_by: params[9],
        }
      : {
          id: params[0],
          requirement_code: params[1],
          org_id: params[2],
          project_id: params[3],
          title: params[4],
          source: params[5],
          integration_id: params[6],
          external_id: params[7],
          status: "rfq_created",
          delivery_address: params[8],
          delivery_date: params[9],
          created_by: params[10],
        };
    mockState.requirements.push(row);
    return [row];
  }
  if (q.startsWith("insert into requirement_line_items")) {
    const hasSvcCols = q.includes("requirement_kind");
    const row = hasSvcCols
      ? {
          id: params[0],
          requirement_id: params[1],
          material_id: params[2],
          service_id: params[3],
          service_category_id: params[4],
          requirement_kind: params[5],
          material_name: params[6],
          subcategory_name: params[7],
          quantity: params[8],
          unit: params[9],
          duration_text: params[10],
          capacity_or_workers: params[11],
          target_price_paise: params[12],
          spec_notes: params[13],
        }
      : {
          id: params[0],
          requirement_id: params[1],
          material_id: params[2],
          service_id: params[3],
          material_name: params[4],
          subcategory_name: params[5],
          quantity: params[6],
          unit: params[7],
          spec_notes: params[8],
        };
    mockState.requirement_line_items.push(row);
    return [row];
  }
  if (q.startsWith("insert into rfqs")) {
    const hasElig = q.includes("eligibility_mode");
    const row = hasElig
      ? {
          id: params[0],
          org_id: params[1],
          requirement_id: params[2],
          rfq_number: params[3],
          revision: 1,
          title: params[4],
          status: "open",
          submission_deadline: params[5],
          delivery_address: params[6],
          instructions: params[7],
          eligibility_mode: params[8],
          eligibility_location: params[9],
          created_at: new Date().toISOString(),
        }
      : {
          id: params[0],
          org_id: params[1],
          requirement_id: params[2],
          rfq_number: params[3],
          revision: 1,
          title: params[4],
          status: "open",
          submission_deadline: params[5],
          delivery_address: params[6],
          instructions: params[7],
          created_at: new Date().toISOString(),
        };
    mockState.rfqs.push(row);
    return [row];
  }
  if (q.startsWith("insert into rfq_line_items")) { mockState.rfq_line_items.push({ id: params[0], rfq_id: params[1], requirement_line_item_id: params[2] }); return []; }
  if (q.startsWith("insert into active_rfq_line_item_claims")) { mockState.active_rfq_line_item_claims.push({ id: params[0], requirement_line_item_id: params[1], rfq_id: params[2] }); return []; }
  if (q.startsWith("select id from vendors where id = $1 and is_active = true and is_public_directory = true")) {
    return mockState.vendors.filter((v) => v.id === params[0] && v.is_active && v.is_public_directory);
  }
  if (q.startsWith("select * from external_vendor_references")) {
    return mockState.external_vendor_references.filter((x) => x.org_id === params[0] && x.external_vendor_ref === params[1]);
  }
  if (q.startsWith("insert into vendors")) {
    const v = { id: params[0], org_id: params[1], name: params[2], phone: params[3], is_verified: false, is_active: true, is_public_directory: false };
    mockState.vendors.push(v);
    return [v];
  }
  if (q.startsWith("insert into external_vendor_references")) {
    const r = { id: params[0], org_id: params[1], integration_id: params[2], external_vendor_ref: params[3], vendor_name: params[4], contact_hint: params[5], shadow_vendor_id: params[6] };
    mockState.external_vendor_references.push(r);
    return [r];
  }
  if (q.startsWith("insert into rfq_vendor_invitations") && q.includes("on conflict")) {
    mockState.rfq_vendor_invitations.push({ id: params[0], rfq_id: params[1], vendor_id: params[2], status: "invited" });
    return [];
  }
  if (q.startsWith("select i.vendor_id, v.name as vendor_name")) {
    return mockState.rfq_vendor_invitations
      .filter((i) => i.rfq_id === params[0])
      .map((i) => {
        const v = mockState.vendors.find((x) => x.id === i.vendor_id);
        const ext = mockState.external_vendor_references.find((x) => x.org_id === params[1] && x.shadow_vendor_id === i.vendor_id);
        return { vendor_id: i.vendor_id, vendor_name: v?.name, external_vendor_ref: ext?.external_vendor_ref || null };
      });
  }
  if (q.startsWith("select count(*)::int as total from vendors v")) {
    const pub = mockState.vendors.filter((v) => v.is_active && v.is_public_directory);
    return [{ total: pub.length }];
  }
  if (q.startsWith("select v.* from vendors v")) {
    return mockState.vendors.filter((v) => v.is_active && v.is_public_directory);
  }
  if (q.startsWith("select * from rfqs where id = $1")) return mockState.rfqs.filter((x) => x.id === params[0]);
  if (q.startsWith("select rli.id, rli.material_name, rli.quantity, rli.unit from rfq_line_items")) {
    return mockState.rfq_line_items
      .filter((x) => x.rfq_id === params[0])
      .map((x) => mockState.requirement_line_items.find((r) => r.id === x.requirement_line_item_id))
      .filter(Boolean);
  }
  if (q.startsWith("select * from vendors where id = $1")) return mockState.vendors.filter((x) => x.id === params[0]);
  if (q.startsWith("select id, status from rfq_vendor_invitations")) return mockState.rfq_vendor_invitations.filter((x) => x.rfq_id === params[0] && x.vendor_id === params[1]);
  if (q.startsWith("select * from requirements where id = $1")) return mockState.requirements.filter((x) => x.id === params[0]);
  return [];
}

const realNeon = require(path.join(TMP_DIR, "lib", "neon.js"));
const patchedNeon = {
  ...realNeon,
  dbConfigured: () => mockDbConfigured,
  sql: async (q, p) => mockSql(q, p),
  sqlOne: async (q, p) => {
    const rows = await mockSql(q, p);
    return rows.length > 0 ? rows[0] : null;
  },
};

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "@/lib/neon") return patchedNeon;
  if (request === "@/lib/site-url") return require(path.join(TMP_DIR, "lib", "site-url.js"));
  if (request === "@/lib/document-counters") return require(path.join(TMP_DIR, "lib", "document-counters.js"));
  if (request === "@/lib/audit") return require(path.join(TMP_DIR, "lib", "audit.js"));
  if (request === "@/lib/purchase-award") return require(path.join(TMP_DIR, "lib", "purchase-award.js"));
  if (request === "@/lib/server-auth") return require(path.join(TMP_DIR, "lib", "server-auth.js"));
  if (request === "@/lib/po-pdf") return require(path.join(TMP_DIR, "lib", "po-pdf.js"));
  if (request === "@/lib/integrations") return require(path.join(TMP_DIR, "lib", "integrations.js"));
  if (request === "@/lib/services-catalogue") return require(path.join(TMP_DIR, "lib", "services-catalogue.js"));
  if (request === "@/lib/units") return require(path.join(TMP_DIR, "lib", "units.js"));
  if (request === "@/lib/public-fallback") return require(path.join(TMP_DIR, "lib", "public-fallback.js"));
  if (request === "@/lib/vendor-catalog-import") return require(path.join(TMP_DIR, "lib", "vendor-catalog-import.js"));
  if (request === "@/lib/whatsapp") return require(path.join(TMP_DIR, "lib", "whatsapp.js"));
  if (request === "next/server") {
    return {
      NextRequest: globalThis.Request,
      NextResponse: class MockNextResponse extends globalThis.Response {
        static json(data, init = {}) {
          return new Response(JSON.stringify(data), {
            status: init.status || 200,
            headers: { "content-type": "application/json", ...(init.headers || {}) },
          });
        }
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const intakeMod = require(path.join(TMP_DIR, "lib", "requirement-intake.js"));
const serverAuth = require(path.join(TMP_DIR, "lib", "server-auth.js"));
const integrationsMod = require(path.join(TMP_DIR, "lib", "integrations.js"));
const catCategoriesMod = require(path.join(TMP_DIR, "app", "api", "v1", "catalogue", "categories", "route.js"));
const catMaterialsMod = require(path.join(TMP_DIR, "app", "api", "v1", "catalogue", "materials", "route.js"));
const catchAllMod = require(path.join(TMP_DIR, "app", "api", "v1", "[...path]", "route.js"));

after(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

describe("Connected Catalogue, Unit Normalization & Builder Integrations", () => {
  it("normalizes kg to Kg (never Tonnes) and preserves service units", () => {
    assert.equal(intakeMod.normalizeUnit("kg"), "Kg");
    assert.equal(intakeMod.normalizeUnit("kgs"), "Kg");
    assert.equal(intakeMod.normalizeUnit("Kilograms"), "Kg");
    assert.equal(intakeMod.normalizeUnit("hour"), "Hour");
    assert.equal(intakeMod.normalizeUnit("shift"), "Shift");
    assert.equal(intakeMod.normalizeUnit("sample"), "Sample");
  });

  it("queries Postgres for /catalogue/categories & /catalogue/materials with dbConfigured guard", async () => {
    mockDbConfigured = false;
    const guardResp = await catCategoriesMod.GET();
    // Public read-only catalogue routes use the bundled directory when the
    // deployment database is not configured; mutations/auth must still fail closed.
    assert.equal(guardResp.status, 200);
    const fallbackCats = await guardResp.json();
    assert.equal(fallbackCats.length, 10);
    assert.equal(fallbackCats[0].material_count > 0, true);

    mockDbConfigured = true;
    const catResp = await catCategoriesMod.GET();
    assert.equal(catResp.status, 200);
    const cats = await catResp.json();
    assert.equal(cats[0].material_count, 1);

    const matResp = await catMaterialsMod.GET(new Request("http://localhost:3000/api/v1/catalogue/materials?q=Portland"));
    assert.equal(matResp.status, 200);
    const mats = await matResp.json();
    assert.equal(mats.items[0].material_code, "MAT-000001");
    assert.deepEqual(mats.items[0].aliases, ["Portland 53 Cement"]);
  });

  it("enforces PUT /vendors/{id} auth guard, webhook encryption/signing, idempotency & quote qty locking", async () => {
    mockDbConfigured = true;
    // 1. Unauthenticated PUT /vendors/{id} rejected with 401
    const putReq = new Request("http://localhost:3000/api/v1/vendors/vnd_pub", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Tampered" }),
    });
    const putResp = await catchAllMod.PUT(putReq, { params: Promise.resolve({ path: ["vendors", "vnd_pub"] }) });
    assert.equal(putResp.status, 401);

    // 2. Webhook secret encryption round-trip & HMAC verification
    const ptSecret = "whsec_test_secret_123456";
    const ct = integrationsMod.encryptWebhookSecret(ptSecret);
    assert.ok(ct.startsWith("enc_v1:"));
    assert.equal(integrationsMod.decryptWebhookSecret(ct), ptSecret);

    // 3. Configure builder API key + webhook & ingest inbound requirement
    const buyerToken = serverAuth.signToken({ sub: "usr_b1", org_id: "org_b1", role: "buyer" });
    const keyRes = await catchAllMod.POST(
      new Request("http://localhost:3000/api/v1/integrations/api-keys", {
        method: "POST",
        headers: { authorization: `Bearer ${buyerToken}`, "content-type": "application/json" },
        body: JSON.stringify({ label: "Test Key" }),
      }),
      { params: Promise.resolve({ path: ["integrations", "api-keys"] }) }
    );
    assert.equal(keyRes.status, 200);
    const { id: keyId, api_key: rawApiKey } = await keyRes.json();

    const capturedWebhooks = [];
    integrationsMod.setWebhookPostTransport(async (url, bodyBytes, headers) => {
      capturedWebhooks.push({ url, raw: bodyBytes, json: JSON.parse(bodyBytes.toString("utf8")), headers });
      return { status: 500, body: "simulated error" };
    });

    const whRes = await catchAllMod.PUT(
      new Request("http://localhost:3000/api/v1/integrations/webhook", {
        method: "PUT",
        headers: { authorization: `Bearer ${buyerToken}`, "content-type": "application/json" },
        body: JSON.stringify({ url: "https://erp.example.com/hook", subscribed_events: ["rfq.created", "quote.received", "rfq.completed"] }),
      }),
      { params: Promise.resolve({ path: ["integrations", "webhook"] }) }
    );
    assert.equal(whRes.status, 200);

    const inboundBody = {
      builder_reference: "AMAL-REQ-99",
      project: { code: "PRJ-001" },
      delivery_location: "Nagercoil",
      items: [{ material: "OPC 53 Grade Cement", quantity: 100, unit: "Bags" }],
      nanjil_vendor_ids: ["vnd_pub"],
      external_vendors: [{ vendor_ref: "EXT-01", name: "Builder Private Quarry" }],
    };

    const inRes = await catchAllMod.POST(
      new Request("http://localhost:3000/api/v1/integrations/requirements", {
        method: "POST",
        headers: { authorization: `Bearer ${rawApiKey}`, "idempotency-key": "idem-99", "content-type": "application/json" },
        body: JSON.stringify(inboundBody),
      }),
      { params: Promise.resolve({ path: ["integrations", "requirements"] }) }
    );
    assert.equal(inRes.status, 200);
    const inJson = await inRes.json();
    assert.equal(inJson.status, "rfq_created");
    assert.equal(mockState.purchase_orders.length, 0);

    // Failed HTTP 500 webhook marked as retrying with next_retry_at
    assert.equal(capturedWebhooks.length, 1);
    assert.equal(mockState.webhook_deliveries[0].status, "retrying");
    assert.ok(mockState.webhook_deliveries[0].next_retry_at);

    // Shadow vendor hidden from public directory list
    const listVRes = await catchAllMod.GET(
      new Request("http://localhost:3000/api/v1/vendors"),
      { params: Promise.resolve({ path: ["vendors"] }) }
    );
    const listVJson = await listVRes.json();
    assert.equal(listVJson.total, 1);

    // Altered Idempotency-Key returns 409 Conflict
    const conflictRes = await catchAllMod.POST(
      new Request("http://localhost:3000/api/v1/integrations/requirements", {
        method: "POST",
        headers: { authorization: `Bearer ${rawApiKey}`, "idempotency-key": "idem-99", "content-type": "application/json" },
        body: JSON.stringify({ ...inboundBody, delivery_location: "Changed" }),
      }),
      { params: Promise.resolve({ path: ["integrations", "requirements"] }) }
    );
    assert.equal(conflictRes.status, 409);

    // Tampered quantity on quote submit rejected (400)
    const extLink = capturedWebhooks[0].json.quote_links.find((l) => l.vendor_source === "external");
    const extToken = new URL(`http://localhost${extLink.signed_path}`).searchParams.get("t");
    const tamperRes = await catchAllMod.POST(
      new Request("http://localhost:3000/api/v1/procurement/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rfq_id: inJson.rfq_id,
          invite_token: extToken,
          delivery_paise: 1000,
          items: [{ material_name: "OPC 53 Grade Cement", quantity: 999, unit: "Bags", unit_price_paise: 38000, tax_rate_bps: 1800 }],
        }),
      }),
      { params: Promise.resolve({ path: ["procurement", "quotes"] }) }
    );
    assert.equal(tamperRes.status, 400);

    // Key revocation returns immediate 401
    const revokeResp = await catchAllMod.POST(
      new Request(`http://localhost:3000/api/v1/integrations/api-keys/${keyId}/revoke`, {
        method: "POST",
        headers: { authorization: `Bearer ${buyerToken}` },
      }),
      { params: Promise.resolve({ path: ["integrations", "api-keys", keyId, "revoke"] }) }
    );
    assert.equal(revokeResp.status, 200, await revokeResp.clone().text());
    const revRes = await catchAllMod.GET(
      new Request(`http://localhost:3000/api/v1/integrations/rfqs/${inJson.rfq_id}`, {
        headers: { authorization: `Bearer ${rawApiKey}` },
      }),
      { params: Promise.resolve({ path: ["integrations", "rfqs", inJson.rfq_id] }) }
    );
    assert.equal(revRes.status, 401, await revRes.clone().text());
    integrationsMod.setWebhookPostTransport();
  });

  it("supports Batch 4 Service / Equipment / Labour RFQ metadata and separated approved vs candidate providers", async () => {
    mockDbConfigured = true;
    const svcBuyerToken = serverAuth.signToken({ sub: "usr_b1", org_id: "org_b1", role: "buyer" });
    const svcVendorsRes = await catchAllMod.GET(
      new Request("http://localhost:3000/api/v1/services/svc_1/vendors"),
      { params: Promise.resolve({ path: ["services", "svc_1", "vendors"] }) }
    );
    assert.equal(svcVendorsRes.status, 200);
    const svcVendors = await svcVendorsRes.json();
    assert.ok(Array.isArray(svcVendors.approved_vendors));
    assert.ok(Array.isArray(svcVendors.candidate_vendors));

    const svcReqRes = await catchAllMod.POST(
      new Request("http://localhost:3000/api/v1/procurement/requirements", {
        method: "POST",
        headers: { authorization: `Bearer ${svcBuyerToken}`, "content-type": "application/json" },
        body: JSON.stringify({
          project_id: "prj_1",
          title: "Backhoe Hire & Earthwork",
          delivery_address: "Nagercoil",
          instructions: "Bring diesel & operator",
          eligibility_mode: "all_eligible",
          eligibility_location: "Nagercoil",
          items: [
            {
              service_id: "svc_1",
              requirement_kind: "equipment",
              material_name: "JCB Backhoe Loader",
              quantity: 12,
              unit: "Hour",
              duration_text: "2 Days",
              capacity_or_workers: "1 JCB 3DX",
            },
          ],
        }),
      }),
      { params: Promise.resolve({ path: ["procurement", "requirements"] }) }
    );
    assert.equal(svcReqRes.status, 200, await svcReqRes.clone().text());
    const svcReq = await svcReqRes.json();
    assert.equal(svcReq.requirement_type, "service");
    assert.equal(svcReq.eligibility_mode, "all_eligible");

    const rfqDetailRes = await catchAllMod.GET(
      new Request(`http://localhost:3000/api/v1/procurement/rfqs/${svcReq.rfq_id}`, {
        headers: { authorization: `Bearer ${svcBuyerToken}` },
      }),
      { params: Promise.resolve({ path: ["procurement", "rfqs", svcReq.rfq_id] }) }
    );
    assert.equal(rfqDetailRes.status, 200, await rfqDetailRes.clone().text());
    const rfqDetailJson = await rfqDetailRes.json();
    assert.equal(rfqDetailJson.eligibility_mode, "all_eligible");
    assert.equal(rfqDetailJson.line_items[0].service_id, "svc_1");
    assert.equal(rfqDetailJson.line_items[0].duration_text, "2 Days");
    assert.equal(rfqDetailJson.line_items[0].capacity_or_workers, "1 JCB 3DX");
  });
});
