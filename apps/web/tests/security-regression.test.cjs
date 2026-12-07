const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const os = require("node:os");
const path = require("node:path");
const ts = require("typescript");

const WEB_ROOT = path.resolve(__dirname, "..");
const TMP_COMPILED_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nb-web-sec-test-"));

// Ephemeral isolated test secrets (never real or production credentials)
const TEST_JWT_SECRET = "isolated_next_perm_jwt_secret_key_min_32_chars";
const TEST_INVITE_SECRET = "isolated_next_perm_rfq_invite_secret_32_chars";

process.env.JWT_SECRET_KEY = TEST_JWT_SECRET;
process.env.SECRET_KEY = TEST_JWT_SECRET;
process.env.RFQ_INVITE_SECRET = TEST_INVITE_SECRET;

function compileTargetFiles() {
  const files = [
    path.join(WEB_ROOT, "src", "lib", "neon.ts"),
    path.join(WEB_ROOT, "src", "lib", "server-auth.ts"),
    path.join(WEB_ROOT, "src", "lib", "po-pdf.ts"),
    path.join(WEB_ROOT, "src", "lib", "integrations.ts"),
    path.join(WEB_ROOT, "src", "lib", "services-catalogue.ts"),
    path.join(WEB_ROOT, "src", "lib", "vendor-catalog-import.ts"),
    path.join(WEB_ROOT, "src", "lib", "whatsapp.ts"),
    path.join(WEB_ROOT, "src", "lib", "units.ts"),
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
    outDir: TMP_COMPILED_DIR,
    paths: {
      "@/*": ["src/*"],
    },
  };
  const host = ts.createCompilerHost(options);
  const program = ts.createProgram(files, options, host);
  const emitResult = program.emit();
  const diagnostics = ts.getPreEmitDiagnostics(program).concat(emitResult.diagnostics);
  if (diagnostics.length > 0) {
    const formatted = ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: () => WEB_ROOT,
      getCanonicalFileName: (f) => f,
      getNewLine: () => "\n",
    });
    throw new Error(`TypeScript compilation failed:\n${formatted}`);
  }
}

compileTargetFiles();

function createMockDb({ lifecycleColumnsPresent = true, documentCountersPresent = true } = {}) {
  let seqTick = 1;
  const nextIso = () => new Date(Date.UTC(2026, 11, 2, 12, 0, seqTick++)).toISOString();
  const state = {
    lifecycleColumnsPresent,
    documentCountersPresent,
    document_counters: [],
    active_rfq_line_item_claims: [],
    organizations: [
      { id: "org_builder", name: "KBuilders Constructions", org_type: "builder", is_active: true, auto_approve_under_paise: 5000000, second_approval_above_paise: 50000000 },
      { id: "org_va", name: "Anjaneya Traders", org_type: "vendor", is_active: true },
      { id: "org_vb", name: "Kumari Steels", org_type: "vendor", is_active: true },
      { id: "org_unclaimed_spoof", name: "Legacy Unclaimed Hardware", org_type: "vendor", is_active: true },
      { id: "org_unverified", name: "Unverified Supplier", org_type: "vendor", is_active: true },
      { id: "org_claimant", name: "Fresh Claimant Vendor Org", org_type: "vendor", is_active: true },
      { id: "org_admin", name: "NanjilBuilds Admin", org_type: "admin", is_active: true },
    ],
    users: [
      { id: "usr_buyer", org_id: "org_builder", email: "buyer@kbuilders.in", full_name: "Buyer One", role: "buyer", is_active: true },
      { id: "usr_approver", org_id: "org_builder", email: "approver@kbuilders.in", full_name: "Approver One", role: "approver", is_active: true },
      { id: "usr_va", org_id: "org_va", email: "va@anjaneya.in", full_name: "Vendor A Admin", role: "vendor_admin", is_active: true },
      { id: "usr_vb", org_id: "org_vb", email: "vb@kumari.in", full_name: "Vendor B Admin", role: "vendor_admin", is_active: true },
      { id: "usr_spoof", org_id: "org_unclaimed_spoof", email: "spoof@test.in", full_name: "Spoof User", role: "vendor_admin", is_active: true },
      { id: "usr_unverified", org_id: "org_unverified", email: "unv@test.in", full_name: "Unverified User", role: "vendor_admin", is_active: true },
      { id: "usr_claimant", org_id: "org_claimant", email: "claimant@test.in", full_name: "Claimant User", role: "vendor_admin", is_active: true },
      { id: "usr_admin", org_id: "org_admin", email: "admin@nanjilbuilds.in", full_name: "Platform Admin", role: "admin", is_active: true },
    ],
    vendors: [
      { id: "vnd_a", org_id: "org_va", name: "Anjaneya Traders", town: "Nagercoil", phone: "9842100001", contact_person: "Arun", address: "Nagercoil", pincode: "629001", is_verified: true, is_active: true, verification_status: "verified", created_at: "2026-11-01T09:00:00Z", updated_at: "2026-11-01T09:00:00Z" },
      { id: "vnd_b", org_id: "org_vb", name: "Kumari Steels", town: "Marthandam", phone: "9842100002", contact_person: "Babu", address: "Marthandam", pincode: "629165", is_verified: true, is_active: true, verification_status: "verified", created_at: "2026-11-01T09:00:00Z", updated_at: "2026-11-01T09:00:00Z" },
      { id: "vnd_unclaimed", org_id: null, name: "Legacy Unclaimed Hardware", town: "Thuckalay", phone: "9842100003", contact_person: "Legacy", address: "Thuckalay", pincode: "629175", is_verified: false, is_active: true, verification_status: "unverified", created_at: "2026-11-01T09:00:00Z", updated_at: "2026-11-01T09:00:00Z" },
      { id: "vnd_unverified", org_id: "org_unverified", name: "Unverified Supplier", town: "Kuzhithurai", phone: "9842100004", contact_person: "Pending", address: "Kuzhithurai", pincode: "629163", is_verified: false, is_active: true, verification_status: "pending", created_at: "2026-11-01T09:00:00Z", updated_at: "2026-11-01T09:00:00Z" },
    ],
    vendor_verifications: [],
    vendor_product_listings: [],
    vendor_materials: [],
    vendor_services: [],
    materials: [
      { id: "mat_1", material_code: "MAT-000001", name: "OPC 53 Cement", spec: "50Kg", unit: "Bags", subcategory_id: "sub_1", category_id: "cat_1" },
    ],
    material_subcategories: [{ id: "sub_1", name: "Cement, lime and binders", category_id: "cat_1" }],
    vendor_categories: [
      { id: "vc_1", vendor_id: "vnd_a", subcategory_name: "Cement, lime and binders" },
      { id: "vc_2", vendor_id: "vnd_b", subcategory_name: "Cement, lime and binders" },
    ],
    projects: [
      { id: "prj_1", org_id: "org_builder", name: "Vadasery Complex", project_code: "PRJ-001", site_address: "Vadasery, Nagercoil", town: "Nagercoil", status: "active" },
    ],
    requirements: [
      { id: "req_1", requirement_code: "REQ-20261201-001", org_id: "org_builder", project_id: "prj_1", title: "Cement Indent", source: "portal", status: "submitted", delivery_address: "Vadasery, Nagercoil", delivery_date: "2026-12-20", created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z" },
      { id: "req_2", requirement_code: "REQ-20261201-002", org_id: "org_builder", project_id: "prj_1", title: "Steel Indent", source: "portal", status: "submitted", delivery_address: "Thuckalay", delivery_date: "2026-12-22", created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z" },
    ],
    requirement_line_items: [
      { id: "rli_1", requirement_id: "req_1", material_id: "mat_1", material_name: "OPC 53 Cement", subcategory_name: "Cement, lime and binders", quantity: 100, unit: "Bags", spec_notes: "Fresh stock" },
      { id: "rli_2", requirement_id: "req_2", material_id: "mat_2", material_name: "Fe550 TMT Bar", subcategory_name: "Reinforcing steel", quantity: 5, unit: "Tonnes", spec_notes: "12mm" },
    ],
    rfqs: [
      { id: "rfq_1", org_id: "org_builder", requirement_id: "req_1", rfq_number: "RFQ-NGL-2026-0001", title: "RFQ 1", status: "open", submission_deadline: "2026-12-10", delivery_address: "Vadasery, Nagercoil", instructions: "Include GST", created_at: "2026-12-01T10:05:00Z", updated_at: "2026-12-01T10:05:00Z" },
      { id: "rfq_2", org_id: "org_builder", requirement_id: "req_2", rfq_number: "RFQ-NGL-2026-0002", title: "RFQ 2", status: "open", submission_deadline: "2026-12-12", delivery_address: "Thuckalay", instructions: "Include GST", created_at: "2026-12-01T10:05:00Z", updated_at: "2026-12-01T10:05:00Z" },
    ],
    rfq_line_items: [
      { id: "rfqi_1", rfq_id: "rfq_1", requirement_line_item_id: "rli_1" },
      { id: "rfqi_2", rfq_id: "rfq_2", requirement_line_item_id: "rli_2" },
    ],
    rfq_vendor_invitations: [],
    quotes: [],
    quote_line_items: [],
    purchase_orders: [],
    purchase_order_items: [],
    purchase_order_approvals: [],
    purchase_order_revisions: [],
    goods_receipt_notes: [],
    goods_receipt_items: [],
    po_invoices: [],
    po_payments: [],
    audit_logs: [],
  };

  async function sql(rawQuery, params = []) {
    const q = rawQuery.replace(/\s+/g, " ").trim().toLowerCase();

    if (q.includes("information_schema.columns") && q.includes("rfq_vendor_invitations")) {
      return [{ c: state.lifecycleColumnsPresent ? 2 : 0 }];
    }
    if (q.includes("information_schema.tables") && q.includes("document_counters")) {
      return [{ c: state.documentCountersPresent ? 1 : 0 }];
    }
    if (q.startsWith("select u.id, u.email, u.full_name, u.role, u.org_id, u.token_version, o.org_type, o.name as org_name from users u") || q.startsWith("select u.id, u.email, u.full_name, u.role, u.org_id, o.org_type, o.name as org_name from users u")) {
      const u = state.users.find((x) => x.id === params[0] && x.is_active);
      if (!u) return [];
      const o = state.organizations.find((x) => x.id === u.org_id);
      return [{ ...u, org_type: o?.org_type || null, org_name: o?.name || null }];
    }
    if (q.startsWith("insert into audit_logs")) {
      state.audit_logs.push({ id: params[0], org_id: params[1], user_id: params[2], action: params[3], entity_type: params[4], entity_id: params[5], details: params[6] });
      return [];
    }
    if (q === "select * from rfqs where id = $1") return state.rfqs.filter((r) => r.id === params[0]);
    if (q === "select * from rfqs where rfq_number = $1") return state.rfqs.filter((r) => r.rfq_number === params[0]);
    if (q === "select * from rfqs where id = $1 or rfq_number = $1") return state.rfqs.filter((r) => r.id === params[0] || r.rfq_number === params[0]);
    if (q === "select * from requirements where id = $1") return state.requirements.filter((r) => r.id === params[0]);
    if (q.startsWith("select r.*, p.name as project_name, p.project_code from requirements r")) {
      return state.requirements
        .filter((r) => r.id === params[0])
        .map((r) => {
          const pr = state.projects.find((p) => p.id === r.project_id);
          return { ...r, project_name: pr?.name || null, project_code: pr?.project_code || null };
        });
    }
    if (q.startsWith("select * from requirements where id = $1 or requirement_code = $1")) {
      return state.requirements.filter((r) => r.id === params[0] || r.requirement_code === params[0]);
    }
    if (q.startsWith("select * from projects where id = $1") || q.startsWith("select id, name, project_code, town from projects where id = $1")) {
      return state.projects.filter((p) => p.id === params[0]);
    }
    if (q.startsWith("select name from organizations where id = $1") || q.startsWith("select * from organizations where id = $1")) {
      return state.organizations.filter((o) => o.id === params[0]);
    }
    if (q.startsWith("select * from vendors where id = $1") || q.startsWith("select id from vendors where id = $1") || q.startsWith("select id, org_id from vendors where id = $1") || q.startsWith("select id, is_verified from vendors where id = $1")) {
      return state.vendors.filter((v) => v.id === params[0]);
    }
    if (q.startsWith("select * from vendors where org_id = $1")) {
      return state.vendors.filter((v) => v.org_id === params[0]);
    }
    if (q.startsWith("select category_name, subcategory_name from vendor_categories where vendor_id = $1")) {
      return state.vendor_categories.filter((c) => c.vendor_id === params[0]);
    }
    if (q.includes("from vendor_materials vm join materials m")) return [];
    if (q.includes("from vendor_services vs join services s")) return [];
    if (q.startsWith("select id, name, material_code from materials where id = $1") || q.startsWith("select id from materials where id = $1") || q.startsWith("select id, material_code, name from materials where id = $1")) {
      return state.materials.filter((m) => m.id === params[0] || m.material_code === params[0]);
    }
    if (q.startsWith("select m.id, m.name, m.spec, s.name as subcategory_name from materials m")) {
      return state.materials.map((m) => ({ ...m, subcategory_name: "Cement, lime and binders" })).filter((m) => m.id === params[0]);
    }
    if (q.startsWith("select vpl.*,") && q.includes("from vendor_product_listings vpl")) {
      let list = [...state.vendor_product_listings];
      if (q.includes("where vpl.vendor_id = $1")) {
        list = list.filter((x) => x.vendor_id === params[0]);
        if (q.includes("vpl.listing_status = 'approved'")) list = list.filter((x) => x.is_active && x.listing_status === "approved");
      } else if (q.includes("where vpl.material_id = $1")) {
        list = list.filter((x) => x.material_id === params[0] && x.is_active && x.listing_status === "approved");
      } else if (q.includes("where vpl.id = $1")) {
        list = list.filter((x) => x.id === params[0]);
      } else if (q.includes("where vpl.listing_status = $1")) {
        list = list.filter((x) => x.listing_status === params[0]);
      }
      return list.map((pl) => {
        const m = state.materials.find((x) => x.id === pl.material_id);
        const v = state.vendors.find((x) => x.id === pl.vendor_id);
        return { ...pl, material_name: m?.name || null, material_code: m?.material_code || null, vendor_name: v?.name, vendor_town: v?.town, vendor_is_verified: v?.is_verified };
      });
    }
    if (q.startsWith("select * from vendor_product_listings where id = $1") || q.startsWith("select id, vendor_id from vendor_product_listings where id = $1")) {
      return state.vendor_product_listings.filter((x) => x.id === params[0]);
    }
    if (q.startsWith("insert into vendor_product_listings")) {
      const rec = {
        id: params[0], vendor_id: params[1], material_id: params[2], product_name: params[3],
        brand: params[4], specification: params[5], unit: params[6], unit_price_paise: params[7],
        gst_rate_bps: params[8], gst_included: params[9], availability_status: params[10],
        min_order_qty: params[11], delivery_locations: params[12], listing_status: "pending_review",
        is_active: true, reviewed_by: null, reviewed_at: null, review_notes: null,
        created_at: nextIso(), updated_at: nextIso(),
      };
      state.vendor_product_listings.push(rec);
      return [rec];
    }
    if (q.startsWith("update vendor_product_listings set material_id = $1")) {
      const rec = state.vendor_product_listings.find((x) => x.id === params[13]);
      if (!rec) return [];
      Object.assign(rec, {
        material_id: params[0], product_name: params[1], brand: params[2], specification: params[3],
        unit: params[4], unit_price_paise: params[5], gst_rate_bps: params[6], gst_included: params[7],
        availability_status: params[8], min_order_qty: params[9], delivery_locations: params[10],
        is_active: params[11], listing_status: params[12], updated_at: nextIso(),
      });
      return [rec];
    }
    if (q.startsWith("update vendor_product_listings set is_active = $1")) {
      const rec = state.vendor_product_listings.find((x) => x.id === params[1]);
      if (rec) rec.is_active = params[0];
      return [];
    }
    if (q.startsWith("update vendor_product_listings set listing_status = $1")) {
      const rec = state.vendor_product_listings.find((x) => x.id === params[3]);
      if (!rec) return [];
      rec.listing_status = params[0];
      rec.reviewed_by = params[1];
      rec.reviewed_at = nextIso();
      rec.review_notes = params[2];
      return [rec];
    }
    if (q.startsWith("insert into vendor_materials")) {
      state.vendor_materials.push({ id: params[0], vendor_id: params[1], material_id: params[2], mapping_status: "verified", is_active: true });
      return [];
    }
    if (q.startsWith("select id, status, document_type, reviewed_by, reviewed_at, reviewer_notes, rejection_reason, created_at from vendor_verifications where vendor_id = $1")) {
      return state.vendor_verifications.filter((vv) => vv.vendor_id === params[0]).slice(-1);
    }
    if (q.startsWith("update vendors set org_id = $1, contact_person = $2")) {
      const target = state.vendors.find(
        (v) =>
          v.id === params[5] &&
          (!v.org_id || v.org_id === params[6]) &&
          !v.is_verified &&
          !["pending", "verified"].includes(v.verification_status)
      );
      if (!target) return [];
      target.org_id = params[0];
      target.contact_person = params[1];
      target.phone = params[2];
      target.whatsapp_opt_in = params[3];
      target.verification_status = "pending";
      target.claimed_by_user_id = params[4];
      target.claimed_at = nextIso();
      return [target];
    }
    if (q.startsWith("insert into vendor_verifications")) {
      const rec = {
        id: params[0],
        vendor_id: params[1],
        status: "pending",
        document_type: params[2],
        document_url: params[3],
        requested_by: params[4],
        reviewer_notes: params[5],
        reviewed_by: null,
        reviewed_at: null,
        rejection_reason: null,
        created_at: nextIso(),
      };
      state.vendor_verifications.push(rec);
      return [rec];
    }
    if (q.startsWith("select vv.*, v.name as vendor_name")) {
      const list = params.length > 0 ? state.vendor_verifications.filter((x) => x.status === params[0]) : state.vendor_verifications;
      return list.map((vv) => {
        const v = state.vendors.find((x) => x.id === vv.vendor_id);
        const u = state.users.find((x) => x.id === vv.reviewed_by);
        return { ...vv, vendor_name: v?.name, vendor_town: v?.town, vendor_phone: v?.phone, vendor_is_verified: v?.is_verified, reviewer_name: u?.full_name };
      });
    }
    if (q.startsWith("select * from vendor_verifications where id = $1")) {
      return state.vendor_verifications.filter((x) => x.id === params[0]);
    }
    if (q.startsWith("update vendor_verifications set status = $1")) {
      const rec = state.vendor_verifications.find((x) => x.id === params[4]);
      if (!rec) return [];
      rec.status = params[0];
      rec.reviewed_by = params[1];
      rec.reviewed_at = nextIso();
      rec.reviewer_notes = params[2];
      rec.rejection_reason = params[3];
      return [rec];
    }
    if (q.startsWith("select id, trust_level from vendors where id = $1")) {
      return state.vendors
        .filter((v) => v.id === params[0])
        .map((v) => ({ id: v.id, trust_level: v.trust_level || "unverified" }));
    }
    if (q.startsWith("update vendors set trust_level = $1, is_verified = $2, verification_status = $3")) {
      const v = state.vendors.find((x) => x.id === params[3]);
      if (!v) return [];
      v.trust_level = params[0];
      v.is_verified = params[1];
      v.verification_status = params[2];
      return [{ id: v.id, trust_level: v.trust_level, is_verified: v.is_verified, verification_status: v.verification_status }];
    }
    if (q.startsWith("update vendors set is_verified = $1, verification_status = $2")) {
      const v = state.vendors.find((x) => x.id === params[2]);
      if (v) {
        v.is_verified = params[0];
        v.verification_status = params[1];
      }
      return [];
    }
    if (q.startsWith("select rli.material_id, rli.service_id from rfq_line_items")) {
      return state.rfq_line_items
        .filter((x) => x.rfq_id === params[0])
        .map((x) => state.requirement_line_items.find((rli) => rli.id === x.requirement_line_item_id))
        .filter(Boolean);
    }
    if (q.startsWith("select id from vendor_materials where vendor_id = $1")) {
      const matSet = new Set(params.slice(1));
      return (state.vendor_materials || []).filter(
        (m) => m.vendor_id === params[0] && matSet.has(m.material_id) && m.is_active && m.mapping_status === "verified"
      );
    }
    if (q.startsWith("select id, delivery_locations from vendor_product_listings where vendor_id = $1")) {
      const matSet = new Set(params.slice(1));
      return state.vendor_product_listings.filter(
        (pl) => pl.vendor_id === params[0] && matSet.has(pl.material_id) && pl.is_active && pl.listing_status === "approved"
      );
    }
    if (q.startsWith("select id, service_area from vendor_services where vendor_id = $1")) {
      const svcSet = new Set(params.slice(1));
      return (state.vendor_services || []).filter(
        (s) => s.vendor_id === params[0] && svcSet.has(s.service_id) && s.is_active && s.mapping_status === "verified"
      );
    }
    if (q.startsWith("select distinct vendor_id from vendor_materials")) {
      const s = new Set(params);
      return (state.vendor_materials || []).filter((m) => s.has(m.material_id) && m.is_active && m.mapping_status === "verified");
    }
    if (q.startsWith("select distinct vendor_id from vendor_product_listings")) {
      const s = new Set(params);
      return state.vendor_product_listings.filter((pl) => s.has(pl.material_id) && pl.is_active && pl.listing_status === "approved");
    }
    if (q.startsWith("select distinct vendor_id from vendor_services")) {
      const s = new Set(params);
      return (state.vendor_services || []).filter((vs) => s.has(vs.service_id) && vs.is_active && vs.mapping_status === "verified");
    }
    if (q.startsWith("select rli.id, rli.material_name, rli.quantity, rli.unit from rfq_line_items") ||
        q.startsWith("select rli.subcategory_name, rli.material_name from rfq_line_items") ||
        q.startsWith("select rli.material_id, rli.service_id, rli.subcategory_name, rli.material_name from rfq_line_items")) {
      return state.rfq_line_items
        .filter((x) => x.rfq_id === params[0])
        .map((x) => state.requirement_line_items.find((rli) => rli.id === x.requirement_line_item_id))
        .filter(Boolean);
    }
    if (q.startsWith("select * from integrations") || q.startsWith("select * from quotes where id = $1") && !state.quotes.some((x) => x.id === params[0])) {
      return [];
    }
    if (q.startsWith("select * from quotes where id = $1")) {
      return state.quotes.filter((x) => x.id === params[0]);
    }
    if (q.startsWith("select rli.material_name") && q.includes("from rfq_line_items")) {
      return [];
    }
    if (q.startsWith("select rfi.id as rfq_line_item_id, rli.* from rfq_line_items")) {
      return state.rfq_line_items
        .filter((x) => x.rfq_id === params[0])
        .map((x) => {
          const rli = state.requirement_line_items.find((r) => r.id === x.requirement_line_item_id);
          return rli ? { rfq_line_item_id: x.id, ...rli } : null;
        })
        .filter(Boolean);
    }
    if (q.startsWith("select id, status from rfq_vendor_invitations where rfq_id = $1 and vendor_id = $2")) {
      return state.rfq_vendor_invitations.filter((x) => x.rfq_id === params[0] && x.vendor_id === params[1]);
    }
    if (q.startsWith("select count(*)::int as c from quotes where rfq_id = $1 and vendor_id = $2")) {
      return [{ c: state.quotes.filter((x) => x.rfq_id === params[0] && x.vendor_id === params[1]).length }];
    }
    if (q.startsWith("select r.*, req.requirement_code, p.name as project_name, inv.status as my_invitation_status")) {
      const vid = params[0];
      return state.rfqs
        .filter((r) => ["issued", "active", "submitted", "open"].includes(String(r.status).toLowerCase()))
        .map((r) => {
          const inv = state.rfq_vendor_invitations.find((x) => x.rfq_id === r.id && x.vendor_id === vid && x.status !== "declined");
          if (!inv) return null;
          const req = state.requirements.find((x) => x.id === r.requirement_id);
          const pr = state.projects.find((x) => x.id === req?.project_id);
          return {
            ...r,
            requirement_code: req?.requirement_code || null,
            project_name: pr?.name || null,
            my_invitation_status: inv.status,
            access_type: "invited",
            line_items_count: state.rfq_line_items.filter((x) => x.rfq_id === r.id).length,
            invites_count: 1,
            quotes_count: state.quotes.filter((x) => x.rfq_id === r.id && x.vendor_id === vid).length,
          };
        })
        .filter(Boolean);
    }
    if (q.startsWith("select r.*, req.requirement_code, p.name as project_name, 'all_eligible' as access_type")) {
      const vid = params[0];
      return state.rfqs
        .filter(
          (r) =>
            ["issued", "active", "submitted", "open"].includes(String(r.status).toLowerCase()) &&
            (r.eligibility_mode || "invite_only") === "all_eligible"
        )
        .map((r) => {
          const req = state.requirements.find((x) => x.id === r.requirement_id);
          const pr = state.projects.find((x) => x.id === req?.project_id);
          return {
            ...r,
            requirement_code: req?.requirement_code || null,
            project_name: pr?.name || null,
            access_type: "all_eligible",
            line_items_count: state.rfq_line_items.filter((x) => x.rfq_id === r.id).length,
            invites_count: state.rfq_vendor_invitations.filter((x) => x.rfq_id === r.id).length,
            quotes_count: state.quotes.filter((x) => x.rfq_id === r.id && x.vendor_id === vid).length,
          };
        });
    }
    if (q.startsWith("select count(*)::int as c from quotes where rfq_id = $1")) {
      return [{ c: state.quotes.filter((x) => x.rfq_id === params[0]).length }];
    }
    if (q === "select count(*)::int as c from quotes") return [{ c: state.quotes.length }];
    if (q === "select count(*)::int as c from purchase_orders") return [{ c: state.purchase_orders.length }];
    if (q.startsWith("select id, payment_terms, delivery_paise from quotes where vendor_id = $1")) {
      return state.quotes.filter((x) => x.vendor_id === params[0]).slice(-1);
    }
    if (q.startsWith("select qli.material_name, qli.unit_price_paise, qli.tax_rate_bps, q.quote_number from quote_line_items")) {
      const qids = new Set(state.quotes.filter((x) => x.vendor_id === params[0]).map((x) => x.id));
      return state.quote_line_items
        .filter((li) => qids.has(li.quote_id) && li.unit_price_paise > 0)
        .map((li) => ({ ...li, quote_number: state.quotes.find((x) => x.id === li.quote_id).quote_number }));
    }
    if (q.startsWith("insert into rfq_vendor_invitations") && q.includes("on conflict (rfq_id, vendor_id) do nothing")) {
      const exists = state.rfq_vendor_invitations.find((x) => x.rfq_id === params[1] && x.vendor_id === params[2]);
      if (!exists) {
        const ts = nextIso();
        const rec = { id: params[0], rfq_id: params[1], vendor_id: params[2], status: "invited", created_at: ts, updated_at: ts };
        if (state.lifecycleColumnsPresent) {
          rec.first_opened_at = null;
          rec.first_responded_at = null;
        }
        state.rfq_vendor_invitations.push(rec);
      }
      return [];
    }
    if (q.startsWith("insert into rfq_vendor_invitations") && q.includes("values ($1, $2, $3, 'viewed'")) {
      if (!state.lifecycleColumnsPresent && q.includes("first_opened_at")) {
        throw new Error('column "first_opened_at" of relation "rfq_vendor_invitations" does not exist');
      }
      const exists = state.rfq_vendor_invitations.find((x) => x.rfq_id === params[1] && x.vendor_id === params[2]);
      const ts = nextIso();
      if (!exists) {
        const rec = { id: params[0], rfq_id: params[1], vendor_id: params[2], status: "viewed", created_at: ts, updated_at: ts };
        if (state.lifecycleColumnsPresent) {
          rec.first_opened_at = ts;
          rec.first_responded_at = null;
        }
        state.rfq_vendor_invitations.push(rec);
      } else {
        if (exists.status === "invited") exists.status = "viewed";
        if (state.lifecycleColumnsPresent) exists.first_opened_at = exists.first_opened_at || ts;
        exists.updated_at = ts;
      }
      return [];
    }
    if (q.startsWith("insert into rfq_vendor_invitations") && q.includes("values ($1, $2, $3, 'quoted'")) {
      if (!state.lifecycleColumnsPresent && q.includes("first_responded_at")) {
        throw new Error('column "first_responded_at" of relation "rfq_vendor_invitations" does not exist');
      }
      const exists = state.rfq_vendor_invitations.find((x) => x.rfq_id === params[1] && x.vendor_id === params[2]);
      const ts = nextIso();
      if (!exists) {
        const rec = { id: params[0], rfq_id: params[1], vendor_id: params[2], status: "quoted", created_at: ts, updated_at: ts };
        if (state.lifecycleColumnsPresent) {
          rec.first_opened_at = ts;
          rec.first_responded_at = ts;
        }
        state.rfq_vendor_invitations.push(rec);
      } else {
        exists.status = "quoted";
        if (state.lifecycleColumnsPresent) {
          exists.first_opened_at = exists.first_opened_at || ts;
          exists.first_responded_at = exists.first_responded_at || ts;
        }
        exists.updated_at = ts;
      }
      return [];
    }
    if (q.startsWith("select i.id as invitation_id, i.status, i.created_at, i.updated_at")) {
      if (!state.lifecycleColumnsPresent && q.includes("first_opened_at")) {
        throw new Error('column i.first_opened_at does not exist');
      }
      return state.rfq_vendor_invitations
        .filter((i) => i.rfq_id === params[0] && (!params[1] || i.vendor_id === params[1]))
        .map((i) => {
          const v = state.vendors.find((x) => x.id === i.vendor_id);
          const row = {
            invitation_id: i.id,
            status: i.status,
            created_at: i.created_at,
            updated_at: i.updated_at,
            vendor_id: v.id,
            vendor_name: v.name,
            town: v.town,
            phone: v.phone,
            is_verified: v.is_verified,
          };
          if (state.lifecycleColumnsPresent) {
            row.first_opened_at = i.first_opened_at;
            row.first_responded_at = i.first_responded_at;
          }
          return row;
        });
    }
    if (q === "select id, rfq_id from quotes where id = $1") {
      return state.quotes.filter((x) => x.id === params[0]).map((x) => ({ id: x.id, rfq_id: x.rfq_id }));
    }
    if (q.startsWith("with target_rfq as ( select id, org_id, rfq_number, status from rfqs")) {
      const target = state.rfqs.find((r) => r.id === params[0] || r.rfq_number === params[0]);
      if (!target) return [];
      const canClose =
        (params[1] === true || target.org_id === params[2]) &&
        !["awarded", "cancelled"].includes(String(target.status).toLowerCase());
      let closedId = null;
      let released = 0;
      if (canClose) {
        target.status = "closed";
        target.updated_at = nextIso();
        closedId = target.id;
        const before = state.active_rfq_line_item_claims.length;
        state.active_rfq_line_item_claims = state.active_rfq_line_item_claims.filter((c) => c.rfq_id !== target.id);
        released = before - state.active_rfq_line_item_claims.length;
      }
      return [{
        found_id: target.id,
        found_org_id: target.org_id,
        found_rfq_number: target.rfq_number,
        found_status: canClose ? "open" : target.status,
        closed_id: closedId,
        released_claims_count: released,
      }];
    }
    if (q.startsWith("select") && q.includes("as code from")) {
      const tblMatch = q.match(/from\s+([a-z_]+)/);
      const colMatch = q.match(/select\s+([a-z_]+)\s+as\s+code/);
      const rows = (state[tblMatch[1]] || []).filter((r) => String(r[colMatch[1]] || "").startsWith(params[0].replace(/%$/, "")));
      return rows.map((r) => ({ code: r[colMatch[1]] }));
    }
    if (q.startsWith("insert into document_counters")) {
      const key = params[0];
      const floorVal = Number(params[1] || 0);
      let row = state.document_counters.find((c) => c.counter_key === key);
      if (!row) {
        row = { counter_key: key, last_value: floorVal + 1 };
        state.document_counters.push(row);
      } else {
        row.last_value = Math.max(row.last_value, floorVal) + 1;
      }
      return [{ last_value: row.last_value }];
    }
    if (q.startsWith("with locked_rfq as ( select r.id, r.requirement_id, r.status, r.submission_deadline from rfqs")) {
      const useCounters = q.includes("insert into document_counters");
      if (useCounters && !state.documentCountersPresent) {
        throw new Error('relation "document_counters" does not exist');
      }
      const hasLifecycleSql = q.includes("first_opened_at");
      if (hasLifecycleSql && !state.lifecycleColumnsPresent) {
        throw new Error('column "first_opened_at" of relation "rfq_vendor_invitations" does not exist');
      }
      const rfqRow = state.rfqs.find((x) => x.id === params[0]);
      if (!rfqRow) return [];
      const reqRow = state.requirements.find((x) => x.id === rfqRow.requirement_id) || null;
      const invRow = state.rfq_vendor_invitations.find((x) => x.rfq_id === rfqRow.id && x.vendor_id === params[1]) || null;
      const todayUtc = new Date().toISOString().slice(0, 10);
      const rfqOpen = ["open", "issued", "active", "submitted"].includes(String(rfqRow.status).toLowerCase());
      const deadlineOk = !rfqRow.submission_deadline || String(rfqRow.submission_deadline).slice(0, 10) >= todayUtc;
      const reqOk = !reqRow || ["submitted", "rfq_created", "quoted"].includes(String(reqRow.status).toLowerCase());
      const invOk = invRow && String(invRow.status || "invited").toLowerCase() !== "declined";
      if (!rfqOpen || !deadlineOk || !reqOk || !invOk) {
        return [{
          rfq_status: rfqRow.status,
          rfq_deadline: rfqRow.submission_deadline,
          req_status: reqRow?.status || null,
          inv_status: invRow?.status || null,
          quote_id: null,
          quote_number: null,
          payment_terms: null,
          inserted_lines_count: 0,
        }];
      }
      let qNumber = params[3];
      if (useCounters) {
        const key = params[13];
        let floorVal = 0;
        for (const existing of state.quotes) {
          const val = String(existing.quote_number || "");
          if (val.startsWith(key)) {
            const suf = val.slice(key.length);
            if (/^\d+$/.test(suf)) floorVal = Math.max(floorVal, parseInt(suf, 10));
          }
        }
        let ctr = state.document_counters.find((c) => c.counter_key === key);
        if (!ctr) {
          ctr = { counter_key: key, last_value: floorVal + 1 };
          state.document_counters.push(ctr);
        } else {
          ctr.last_value = Math.max(ctr.last_value, floorVal) + 1;
        }
        qNumber = `${key}${String(ctr.last_value).padStart(4, "0")}`;
      }
      if (state.quotes.some((x) => x.quote_number === qNumber)) {
        const err = new Error('duplicate key value violates unique constraint "ix_quotes_quote_number"');
        err.code = "23505";
        err.constraint = "ix_quotes_quote_number";
        throw err;
      }
      const lineItems = JSON.parse(params[11] || "[]");
      const qRow = {
        id: params[2], rfq_id: rfqRow.id, vendor_id: params[1], quote_number: qNumber,
        status: "submitted", subtotal_paise: params[4], tax_paise: params[5],
        delivery_paise: params[6], total_paise: params[7], valid_until: params[8] || null,
        payment_terms: params[9], notes: params[10], created_at: nextIso(), updated_at: nextIso(),
      };
      // Emulate single-statement atomicity via deep snapshot on failure
      const linesSnapshot = [...state.quote_line_items];
      const quotesSnapshot = [...state.quotes];
      try {
        state.quotes.push(qRow);
        for (const li of lineItems) {
          state.quote_line_items.push({ quote_id: qRow.id, ...li });
        }
        const ts = nextIso();
        invRow.status = "quoted";
        if (state.lifecycleColumnsPresent) {
          invRow.first_opened_at = invRow.first_opened_at || ts;
          invRow.first_responded_at = invRow.first_responded_at || ts;
        }
        invRow.updated_at = ts;
        if (reqRow && ["submitted", "rfq_created"].includes(String(reqRow.status).toLowerCase())) {
          reqRow.status = "quoted";
        }
      } catch (e) {
        state.quotes = quotesSnapshot;
        state.quote_line_items = lineItemsSnapshot;
        throw e;
      }
      return [{
        rfq_status: rfqRow.status,
        rfq_deadline: rfqRow.submission_deadline,
        req_status: reqRow?.status || null,
        inv_status: invRow.status,
        quote_id: qRow.id,
        quote_number: qRow.quote_number,
        payment_terms: qRow.payment_terms,
        inserted_lines_count: lineItems.length,
      }];
    }
    if (q.startsWith("with locked_rfq as ( select id, org_id, requirement_id, status from rfqs")) {
      const useCounters = q.includes("insert into document_counters");
      if (useCounters && !state.documentCountersPresent) {
        throw new Error('relation "document_counters" does not exist');
      }
      const rfqRow = state.rfqs.find((x) => x.id === params[0]);
      if (!rfqRow) return [];
      const reqRow = state.requirements.find((x) => x.id === rfqRow.requirement_id) || null;
      const qRow = state.quotes.find((x) => x.id === params[1] && x.rfq_id === rfqRow.id) || null;
      const quotePoCount = state.purchase_orders.filter((p) => p.quote_id === params[1]).length;
      const rfqPoCount = state.purchase_orders.filter((p) => p.rfq_id === params[0] && String(p.status).toLowerCase() !== "cancelled").length;
      const isAdmin = params[params.length - 2] === true;
      const userOrg = params[params.length - 1];
      const eligible =
        reqRow &&
        qRow &&
        (isAdmin || rfqRow.org_id === userOrg) &&
        ["open", "issued", "active", "submitted"].includes(String(rfqRow.status).toLowerCase()) &&
        !["awarded", "rejected", "cancelled", "withdrawn"].includes(String(qRow.status).toLowerCase()) &&
        !["awarded", "closed", "cancelled", "draft"].includes(String(reqRow.status).toLowerCase()) &&
        quotePoCount === 0 &&
        rfqPoCount === 0;
      if (!eligible) {
        return [{
          rfq_id: rfqRow.id, rfq_org_id: rfqRow.org_id, rfq_status: rfqRow.status,
          req_id: reqRow?.id || null, req_status: reqRow?.status || null,
          quote_id: qRow?.id || null, quote_status: qRow?.status || null,
          quote_po_count: quotePoCount, rfq_po_count: rfqPoCount,
          po_id: null, po_number: null, vendor_id: null, pdf_url: null, total_paise: null,
        }];
      }
      let poNumber = params[4];
      if (useCounters) {
        const key = params[7];
        let floorVal = 0;
        for (const existing of state.purchase_orders) {
          const val = String(existing.po_number || "");
          if (val.startsWith(key)) {
            const suf = val.slice(key.length);
            if (/^\d+$/.test(suf)) floorVal = Math.max(floorVal, parseInt(suf, 10));
          }
        }
        let ctr = state.document_counters.find((c) => c.counter_key === key);
        if (!ctr) {
          ctr = { counter_key: key, last_value: floorVal + 1 };
          state.document_counters.push(ctr);
        } else {
          ctr.last_value = Math.max(ctr.last_value, floorVal) + 1;
        }
        poNumber = `${key}${String(ctr.last_value).padStart(4, "0")}`;
      }
      if (state.purchase_orders.some((x) => x.quote_id === qRow.id)) {
        const err = new Error('duplicate key value violates unique constraint "uq_purchase_orders_quote_id"');
        err.code = "23505";
        err.constraint = "uq_purchase_orders_quote_id";
        throw err;
      }
      if (state.purchase_orders.some((x) => x.po_number === poNumber)) {
        const err = new Error('duplicate key value violates unique constraint "ix_purchase_orders_po_number"');
        err.code = "23505";
        err.constraint = "ix_purchase_orders_po_number";
        throw err;
      }
      const poRow = {
        id: params[3], org_id: rfqRow.org_id, project_id: reqRow.project_id,
        rfq_id: rfqRow.id, quote_id: qRow.id, vendor_id: qRow.vendor_id,
        po_number: poNumber, status: "issued",
        subtotal_paise: qRow.subtotal_paise, tax_paise: qRow.tax_paise,
        delivery_paise: qRow.delivery_paise, total_paise: qRow.total_paise,
        delivery_date: reqRow.delivery_date, delivery_address: reqRow.delivery_address,
        payment_terms: qRow.payment_terms, notes: params[5] || qRow.notes || null,
        pdf_url: params[6], created_by: params[2], created_at: nextIso(), updated_at: nextIso(),
      };
      rfqRow.status = "awarded";
      qRow.status = "awarded";
      reqRow.status = "awarded";
      state.purchase_orders.push(poRow);
      const qLines = state.quote_line_items.filter((li) => li.quote_id === qRow.id);
      for (const li of qLines) {
        state.purchase_order_items.push({
          id: `poi_${crypto.randomUUID().replace(/-/g, "").slice(0, 26)}`,
          purchase_order_id: poRow.id,
          quote_line_item_id: li.id,
          material_name: li.material_name,
          quantity: li.quantity,
          unit: li.unit,
          unit_price_paise: li.unit_price_paise,
          tax_rate_bps: li.tax_rate_bps,
          tax_basis_paise: li.tax_basis_paise,
          tax_source: li.tax_source,
          tax_notes: li.tax_notes,
          tax_paise: li.tax_paise,
          total_paise: li.total_paise,
        });
      }
      return [{
        rfq_id: rfqRow.id, rfq_org_id: rfqRow.org_id, rfq_status: rfqRow.status,
        req_id: reqRow.id, req_status: reqRow.status,
        quote_id: qRow.id, quote_status: qRow.status,
        quote_po_count: quotePoCount, rfq_po_count: rfqPoCount,
        po_id: poRow.id, po_number: poRow.po_number, vendor_id: poRow.vendor_id,
        pdf_url: poRow.pdf_url, total_paise: poRow.total_paise,
      }];
    }
    if (q.startsWith("insert into quotes")) {
      const rfqRow = state.rfqs.find((x) => x.id === params[1]);
      const reqRow = rfqRow ? state.requirements.find((x) => x.id === rfqRow.requirement_id) : null;
      const todayUtc = new Date().toISOString().slice(0, 10);
      const rfqOpen = rfqRow && ["open", "issued", "active", "submitted"].includes(String(rfqRow.status).toLowerCase());
      const deadlineOk = !rfqRow?.submission_deadline || String(rfqRow.submission_deadline).slice(0, 10) >= todayUtc;
      const reqOk = !reqRow || ["submitted", "rfq_created", "quoted"].includes(String(reqRow.status).toLowerCase());
      if (!rfqOpen || !deadlineOk || !reqOk) {
        return [];
      }
      const row = {
        id: params[0], rfq_id: params[1], vendor_id: params[2], quote_number: params[3],
        status: "submitted", subtotal_paise: params[4], tax_paise: params[5],
        delivery_paise: params[6], total_paise: params[7], valid_until: params[8],
        payment_terms: params[9], notes: params[10], created_at: nextIso(), updated_at: nextIso(),
      };
      state.quotes.push(row);
      return [row];
    }
    if (q.startsWith("insert into quote_line_items")) {
      const row = {
        id: params[0], quote_id: params[1], requirement_line_item_id: params[2],
        material_name: params[3], quantity: params[4], unit: params[5],
        unit_price_paise: params[6], tax_rate_bps: params[7], tax_basis_paise: params[8],
        tax_source: params[9], tax_notes: params[10], tax_paise: params[11], total_paise: params[12],
      };
      state.quote_line_items.push(row);
      return [];
    }
    if (q.startsWith("update requirements set status = 'quoted'")) {
      const r = state.requirements.find((x) => x.id === params[0]);
      if (r && ["submitted", "rfq_created"].includes(String(r.status).toLowerCase())) {
        r.status = "quoted";
      }
      return [];
    }
    if (q.startsWith("update requirements set status = ")) {
      const r = state.requirements.find((x) => x.id === params[0]);
      if (r) r.status = q.includes("'quoted'") ? "quoted" : "awarded";
      return [];
    }
    if (q.startsWith("select q.*, v.name as vendor_name")) {
      return state.quotes
        .filter((x) => x.rfq_id === params[0])
        .map((x) => {
          const v = state.vendors.find((vx) => vx.id === x.vendor_id);
          return { ...x, vendor_name: v?.name, vendor_town: v?.town, is_verified: v?.is_verified };
        });
    }
    if (q === "select * from quote_line_items where quote_id = $1") return state.quote_line_items.filter((x) => x.quote_id === params[0]);
    if (q === "select * from quotes where id = $1") return state.quotes.filter((x) => x.id === params[0]);
    if (q.startsWith("insert into purchase_orders")) {
      const row = {
        id: params[0], org_id: params[1], project_id: params[2], rfq_id: params[3],
        quote_id: params[4], vendor_id: params[5], po_number: params[6], status: "issued",
        subtotal_paise: params[7], tax_paise: params[8], delivery_paise: params[9],
        total_paise: params[10], delivery_date: params[11], delivery_address: params[12],
        payment_terms: params[13], notes: params[14], pdf_url: params[15],
        created_by: params[16], created_at: nextIso(), updated_at: nextIso(),
      };
      state.purchase_orders.push(row);
      return [row];
    }
    if (q.startsWith("insert into purchase_order_items")) {
      state.purchase_order_items.push({
        id: params[0], purchase_order_id: params[1], quote_line_item_id: params[2],
        material_name: params[3], quantity: params[4], unit: params[5],
        unit_price_paise: params[6], tax_rate_bps: params[7], tax_basis_paise: params[8],
        tax_source: params[9], tax_notes: params[10], tax_paise: params[11], total_paise: params[12],
      });
      return [];
    }
    if (q.startsWith("update quotes set status = 'awarded'")) {
      const row = state.quotes.find((x) => x.id === params[0]);
      if (row) row.status = "awarded";
      return [];
    }
    if (q.startsWith("update rfqs set status = 'awarded'")) {
      const row = state.rfqs.find((x) => x.id === params[0]);
      if (row) row.status = "awarded";
      return [];
    }
    if (q.startsWith("select po.*") && q.includes("from purchase_orders po")) {
      let list = state.purchase_orders;
      if (q.includes("where po.id = $1 or po.po_number = $1")) {
        list = list.filter((p) => p.id === params[0] || p.po_number === params[0]);
      } else if (q.includes("where po.vendor_id = $1")) {
        list = list.filter((p) => p.vendor_id === params[0]);
      } else if (q.includes("where po.org_id = $1")) {
        list = list.filter((p) => p.org_id === params[0]);
      }
      return list.map((p) => {
        const v = state.vendors.find((x) => x.id === p.vendor_id);
        const pr = state.projects.find((x) => x.id === p.project_id);
        const rfq = state.rfqs.find((x) => x.id === p.rfq_id);
        const req = state.requirements.find((x) => x.id === rfq?.requirement_id);
        const o = state.organizations.find((x) => x.id === p.org_id);
        return {
          ...p,
          vendor_name: v?.name,
          vendor_phone: v?.phone,
          vendor_town: v?.town,
          vendor_address: v?.address,
          vendor_contact_person: v?.contact_person,
          project_name: pr?.name,
          project_code: pr?.project_code,
          rfq_number: rfq?.rfq_number,
          requirement_code: req?.requirement_code,
          buyer_org_name: o?.name,
        };
      });
    }
    if (q === "select * from purchase_orders where id = $1 or po_number = $1") {
      return state.purchase_orders.filter((p) => p.id === params[0] || p.po_number === params[0]);
    }
    if (q.startsWith("select * from purchase_orders where id = $1 or po_number = $1 for update")) {
      return state.purchase_orders.filter((p) => p.id === params[0] || p.po_number === params[0]);
    }
    if (q === "select * from purchase_orders where id = $1") {
      return state.purchase_orders.filter((p) => p.id === params[0]);
    }
    if (q.startsWith("select * from purchase_order_items where purchase_order_id = $1")) {
      return state.purchase_order_items.filter((i) => i.purchase_order_id === params[0]);
    }
    if (q.startsWith("select * from purchase_order_approvals where purchase_order_id = $1")) {
      return state.purchase_order_approvals
        .filter((a) => a.purchase_order_id === params[0])
        .sort((a, b) => a.approval_level - b.approval_level);
    }
    if (q.startsWith("select id from purchase_order_approvals where purchase_order_id = $1")) {
      return state.purchase_order_approvals.filter(
        (a) => a.purchase_order_id === params[0] && a.approver_user_id === params[1]
      );
    }
    if (q.startsWith("select count(*)::int as c from purchase_order_approvals where purchase_order_id = $1")) {
      return [{ c: state.purchase_order_approvals.filter((a) => a.purchase_order_id === params[0] && a.decision === "approved").length }];
    }
    if (q.startsWith("insert into purchase_order_approvals")) {
      const rec = {
        id: params[0], purchase_order_id: params[1], approver_user_id: params[2],
        approval_level: params[3], decision: "approved", reason: params[4] || null,
        created_at: nextIso(), updated_at: nextIso(),
      };
      state.purchase_order_approvals.push(rec);
      return [rec];
    }
    if (q.startsWith("update purchase_orders set status = $1, approval_status = $2, required_approvals = $3")) {
      const po = state.purchase_orders.find((p) => p.id === params[3]);
      if (!po) return [];
      po.status = params[0];
      po.approval_status = params[1];
      po.required_approvals = params[2];
      po.revision = po.revision || 1;
      return [po];
    }
    if (q.startsWith("update purchase_orders set status = 'issued', approval_status = 'approved'")) {
      const po = state.purchase_orders.find((p) => p.id === params[0]);
      if (!po) return [];
      po.status = "issued";
      po.approval_status = "approved";
      return [po];
    }
    if (q.startsWith("insert into purchase_order_revisions")) {
      const rec = {
        id: params[0], purchase_order_id: params[1], revision_number: params[2],
        status: params[3], reason: params[4], snapshot_json: params[5],
        created_by: params[6], approved_by: params[7], approved_at: params[8],
        created_at: nextIso(), updated_at: nextIso(),
      };
      state.purchase_order_revisions.push(rec);
      return [rec];
    }
    if (q.startsWith("select id, revision_number, status, reason")) {
      return state.purchase_order_revisions.filter((r) => r.purchase_order_id === params[0]);
    }
    if (q.startsWith("select * from purchase_order_revisions where purchase_order_id = $1")) {
      return state.purchase_order_revisions.filter((r) => r.purchase_order_id === params[0]);
    }
    if (q.startsWith("update purchase_order_revisions")) {
      return [];
    }
    if (q.startsWith("update purchase_order_items set quantity = $1")) {
      const item = state.purchase_order_items.find((i) => i.id === params[5] && i.purchase_order_id === params[6]);
      if (!item) return [];
      item.quantity = params[0];
      item.unit_price_paise = params[1];
      item.tax_basis_paise = params[2];
      item.tax_paise = params[3];
      item.total_paise = params[4];
      return [item];
    }
    if (q.startsWith("update purchase_orders set delivery_address") || q.startsWith("update purchase_orders set notes") || q.startsWith("update purchase_orders set payment_terms") || q.startsWith("update purchase_orders set subtotal_paise") || q.startsWith("update purchase_orders set revision")) {
      const poId = params[params.length - 1];
      const po = state.purchase_orders.find((p) => p.id === poId);
      if (!po) return [];
      const assignments = q.replace(/^update purchase_orders set /, "").replace(/ where id = \$\d+$/, "").split(",");
      assignments.forEach((assign, idx) => {
        const col = assign.split("=")[0].trim();
        po[col] = params[idx];
      });
      return [po];
    }
    if (q === "select id, name, phone, address, town from vendors where id = $1") {
      return state.vendors.filter((v) => v.id === params[0]);
    }
    if (q === "select id, name, project_code from projects where id = $1") {
      return state.projects.filter((p) => p.id === params[0]);
    }
    if (q === "select id, rfq_number from rfqs where id = $1") {
      return state.rfqs.filter((r) => r.id === params[0]);
    }
    if (q.startsWith("select * from purchase_order_items where purchase_order_id = $1")) {
      return state.purchase_order_items.filter((x) => x.purchase_order_id === params[0]);
    }
    if (q.startsWith("select * from goods_receipt_notes where purchase_order_id = $1")) {
      return state.goods_receipt_notes.filter((g) => g.purchase_order_id === params[0]);
    }
    if (q === "select id from goods_receipt_notes where purchase_order_id = $1 and grn_number = $2") {
      return state.goods_receipt_notes.filter((g) => g.purchase_order_id === params[0] && g.grn_number === params[1]);
    }
    if (q.startsWith("select * from goods_receipt_items where grn_id = $1")) {
      return state.goods_receipt_items.filter((gi) => gi.grn_id === params[0]);
    }
    if (q.startsWith("select gi.purchase_order_item_id, gi.accepted_qty from goods_receipt_items")) {
      const gIds = new Set(state.goods_receipt_notes.filter((g) => g.purchase_order_id === params[0]).map((g) => g.id));
      return state.goods_receipt_items.filter((gi) => gIds.has(gi.grn_id));
    }
    if (q.startsWith("insert into goods_receipt_notes")) {
      const rec = { id: params[0], purchase_order_id: params[1], org_id: params[2], grn_number: params[3], delivery_challan_no: params[4], received_by: params[5], received_at: nextIso(), notes: params[6], created_at: nextIso(), updated_at: nextIso() };
      state.goods_receipt_notes.push(rec);
      return [rec];
    }
    if (q.startsWith("insert into goods_receipt_items")) {
      const rec = { id: params[0], grn_id: params[1], purchase_order_item_id: params[2], received_qty: params[3], accepted_qty: params[4], rejected_qty: params[5], damaged_qty: params[6], remarks: params[7] };
      state.goods_receipt_items.push(rec);
      return [rec];
    }
    if (q.startsWith("update purchase_orders set status = 'acknowledged'")) {
      const po = state.purchase_orders.find((p) => p.id === params[4]);
      if (!po) return [];
      po.status = "acknowledged";
      po.acknowledged_at = po.acknowledged_at || nextIso();
      po.acknowledged_by = po.acknowledged_by || params[0];
      if (params[1]) po.expected_delivery_date = params[1];
      if (params[2] !== null) po.delivery_schedule_notes = params[2];
      if (params[3] !== null) po.notes = params[3];
      return [po];
    }
    if (q.startsWith("update purchase_orders set status = $1, acknowledged_at")) {
      const po = state.purchase_orders.find((p) => p.id === params[5]);
      if (!po) return [];
      po.status = params[0];
      if (params[0] === "acknowledged") po.acknowledged_at = po.acknowledged_at || nextIso();
      if (params[0] === "cancelled") {
        po.cancelled_at = po.cancelled_at || nextIso();
        if (params[2]) po.cancellation_reason = params[2];
      }
      return [po];
    }
    if (q.startsWith("update purchase_orders set status = $1, updated_at = now() where id = $2")) {
      const po = state.purchase_orders.find((p) => p.id === params[1]);
      if (po) po.status = params[0];
      return po ? [po] : [];
    }
    if (q.startsWith("select * from po_invoices where purchase_order_id = $1 order by")) {
      return state.po_invoices.filter((i) => i.purchase_order_id === params[0]);
    }
    if (q === "select id from po_invoices where purchase_order_id = $1 and invoice_number = $2") {
      return state.po_invoices.filter((i) => i.purchase_order_id === params[0] && i.invoice_number === params[1]);
    }
    if (q === "select * from po_invoices where id = $1 and purchase_order_id = $2") {
      return state.po_invoices.filter((i) => i.id === params[0] && i.purchase_order_id === params[1]);
    }
    if (q === "select amount_paise from po_invoices where id = $1") {
      return state.po_invoices.filter((i) => i.id === params[0]);
    }
    if (q.startsWith("insert into po_invoices")) {
      const rec = { id: params[0], purchase_order_id: params[1], vendor_id: params[2], invoice_number: params[3], invoice_date: params[4] || null, amount_paise: params[5], status: "submitted", submitted_by: params[6], notes: params[7], created_at: nextIso() };
      state.po_invoices.push(rec);
      return [rec];
    }
    if (q.startsWith("update po_invoices set status = $1, reviewed_by")) {
      const inv = state.po_invoices.find((i) => i.id === params[3]);
      if (!inv) return [];
      inv.status = params[0];
      inv.reviewed_by = params[1];
      inv.reviewed_at = nextIso();
      return [inv];
    }
    if (q.startsWith("update po_invoices set status = 'paid'")) {
      const inv = state.po_invoices.find((i) => i.id === params[0]);
      if (inv) inv.status = "paid";
      return [];
    }
    if (q.startsWith("select * from po_payments where purchase_order_id = $1 order by")) {
      return state.po_payments.filter((p) => p.purchase_order_id === params[0]);
    }
    if (q.startsWith("select coalesce(sum(amount_paise), 0)::bigint as s from po_payments where purchase_order_id = $1")) {
      return [{ s: state.po_payments.filter((p) => p.purchase_order_id === params[0]).reduce((a, b) => a + Number(b.amount_paise || 0), 0) }];
    }
    if (q.startsWith("select coalesce(sum(amount_paise), 0)::bigint as s from po_payments where invoice_id = $1")) {
      return [{ s: state.po_payments.filter((p) => p.invoice_id === params[0]).reduce((a, b) => a + Number(b.amount_paise || 0), 0) }];
    }
    if (q === "select id from po_payments where purchase_order_id = $1 and payment_reference = $2") {
      return state.po_payments.filter((p) => p.purchase_order_id === params[0] && p.payment_reference === params[1]);
    }
    if (q.startsWith("insert into po_payments")) {
      const rec = { id: params[0], purchase_order_id: params[1], invoice_id: params[2], payment_reference: params[3], payment_mode: params[4], amount_paise: params[5], paid_at: nextIso(), recorded_by: params[6], notes: params[7] };
      state.po_payments.push(rec);
      return [rec];
    }
    throw new Error(`Unhandled mock SQL query: ${rawQuery}`);
  }

  return { state, sql };
}

let activeMockDb = createMockDb();
const realNeon = require(path.join(TMP_COMPILED_DIR, "lib", "neon.js"));
const patchedNeon = {
  ...realNeon,
  dbConfigured: () => true,
  sql: async (query, params) => activeMockDb.sql(query, params),
  sqlOne: async (query, params) => {
    const rows = await activeMockDb.sql(query, params);
    return rows.length > 0 ? rows[0] : null;
  },
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@/lib/neon") return patchedNeon;
  if (request === "@/lib/server-auth") return require(path.join(TMP_COMPILED_DIR, "lib", "server-auth.js"));
  if (request === "@/lib/po-pdf") return require(path.join(TMP_COMPILED_DIR, "lib", "po-pdf.js"));
  if (request === "@/lib/integrations") return require(path.join(TMP_COMPILED_DIR, "lib", "integrations.js"));
  if (request === "@/lib/services-catalogue") return require(path.join(TMP_COMPILED_DIR, "lib", "services-catalogue.js"));
  if (request === "@/lib/vendor-catalog-import") return require(path.join(TMP_COMPILED_DIR, "lib", "vendor-catalog-import.js"));
  if (request === "@/lib/whatsapp") return require(path.join(TMP_COMPILED_DIR, "lib", "whatsapp.js"));
  if (request === "@/lib/units") return require(path.join(TMP_COMPILED_DIR, "lib", "units.js"));
  if (request === "@/lib/public-fallback") return require(path.join(TMP_COMPILED_DIR, "lib", "public-fallback.js"));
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

const serverAuth = require(path.join(TMP_COMPILED_DIR, "lib", "server-auth.js"));
const routeMod = require(path.join(TMP_COMPILED_DIR, "app", "api", "v1", "[...path]", "route.js"));

async function callRoute(method, urlPath, { body = null, token = null } = {}) {
  const cleanPath = urlPath.replace(/^\/api\/v1\//, "").split("?")[0].split("/").filter(Boolean);
  const headers = { "content-type": "application/json" };
  if (token) headers["authorization"] = `Bearer ${token}`;
  const req = new Request(`http://localhost:3000${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await routeMod[method](req, { params: Promise.resolve({ path: cleanPath }) });
  const text = await res.text();
  let jsonBody = null;
  try {
    jsonBody = JSON.parse(text);
  } catch {
    jsonBody = text;
  }
  return { status: res.status, body: jsonBody, raw: text, headers: res.headers };
}

function sampleQuoteBody(rfqId, extra = {}) {
  return {
    rfq_id: rfqId,
    delivery_paise: 100000,
    items: [
      {
        material_name: "OPC 53 Cement",
        requirement_line_item_id: "rli_1",
        quantity: 100,
        unit: "Bags",
        unit_price_paise: 38000,
        tax_rate_bps: 1800,
      },
    ],
    ...extra,
  };
}

after(() => {
  fs.rmSync(TMP_COMPILED_DIR, { recursive: true, force: true });
});

describe("Next.js signing secrets & security regression suite", () => {
  it("fails closed when signing secrets are missing, short, or placeholders, and domain-separates invite keys", async () => {
    const saved = {
      JWT_SECRET_KEY: process.env.JWT_SECRET_KEY,
      SECRET_KEY: process.env.SECRET_KEY,
      RFQ_INVITE_SECRET: process.env.RFQ_INVITE_SECRET,
    };
    try {
      process.env.JWT_SECRET_KEY = "";
      process.env.SECRET_KEY = "";
      process.env.RFQ_INVITE_SECRET = "";
      assert.throws(() => serverAuth.signToken({ sub: "usr_buyer" }), serverAuth.SigningConfigError);
      assert.throws(() => serverAuth.signVendorInviteToken("rfq_1", "vnd_a"), serverAuth.SigningConfigError);

      // Route handler fails closed with 500 without leaking config values
      const res500 = await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: "a.b.c" }),
      });
      assert.equal(res500.status, 500);

      process.env.SECRET_KEY = "nanjilbuilds_super_secure_secret_key_kanyakumari_2026";
      assert.throws(() => serverAuth.signToken({ sub: "usr_buyer" }), serverAuth.SigningConfigError);

      process.env.SECRET_KEY = "too_short";
      assert.throws(() => serverAuth.signToken({ sub: "usr_buyer" }), serverAuth.SigningConfigError);

      // Domain-separated fallback key vs dedicated RFQ_INVITE_SECRET
      process.env.JWT_SECRET_KEY = TEST_JWT_SECRET;
      process.env.SECRET_KEY = TEST_JWT_SECRET;
      process.env.RFQ_INVITE_SECRET = "";
      const derivedTok = serverAuth.signVendorInviteToken("rfq_1", "vnd_a");
      assert.deepEqual(serverAuth.verifyVendorInviteToken(derivedTok, "rfq_1"), {
        rfq_id: "rfq_1",
        vendor_id: "vnd_a",
      });

      process.env.RFQ_INVITE_SECRET = TEST_INVITE_SECRET;
      assert.equal(serverAuth.verifyVendorInviteToken(derivedTok, "rfq_1"), null);
    } finally {
      process.env.JWT_SECRET_KEY = saved.JWT_SECRET_KEY;
      process.env.SECRET_KEY = saved.SECRET_KEY;
      process.env.RFQ_INVITE_SECRET = saved.RFQ_INVITE_SECRET;
    }
  });

  it("blocks anonymous submissions, custom vendor creation, directory leaks, and cross-vendor impersonation", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer" });
    const vendorBTok = serverAuth.signToken({ sub: "usr_vb" });

    const invRes = await callRoute("POST", "/api/v1/procurement/rfqs/rfq_1/invite-links", {
      token: buyerTok,
      body: { vendor_ids: ["vnd_a", "vnd_b"], auto_match: false },
    });
    assert.equal(invRes.status, 200);
    const invA = invRes.body.invited_vendors.find((x) => x.vendor_id === "vnd_a");
    const tokenA = decodeURIComponent(invA.signed_path.split("t=")[1]);

    // Unsigned public preview hides directory and disables submission
    const preview = await callRoute("GET", "/api/v1/procurement/public-form/rfq_1");
    assert.equal(preview.status, 200);
    assert.equal(preview.body.can_submit, false);
    assert.equal(preview.body.submission_mode, "read_only");
    assert.equal(preview.body.invited_vendor, null);
    assert.deepEqual(preview.body.vendors, []);

    // Anonymous POST with vendor_id or custom vendor rejected with 401 and creates no vendors
    const beforeVendors = activeMockDb.state.vendors.length;
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { vendor_id: "vnd_a" }),
      })).status,
      401
    );
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { vendor_id: "custom", vendor_name: "Fake Shop" }),
      })).status,
      401
    );
    assert.equal(activeMockDb.state.vendors.length, beforeVendors);

    // Tampered, wrong-secret, cross-RFQ, and expired tokens rejected with 403
    const tamperedTok = tokenA.slice(0, -1) + (tokenA.endsWith("x") ? "y" : "x");
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: tamperedTok }),
      })).status,
      403
    );

    const wrongParts = tokenA.split(".");
    const wrongSig = crypto
      .createHmac("sha256", Buffer.from("completely_different_signing_secret_32_chars", "utf8"))
      .update(`${wrongParts[0]}.${wrongParts[1]}`)
      .digest("base64url");
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: `${wrongParts[0]}.${wrongParts[1]}.${wrongSig}` }),
      })).status,
      403
    );

    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_2", { invite_token: tokenA }),
      })).status,
      403
    );

    const expPayload = JSON.parse(Buffer.from(wrongParts[1], "base64url").toString("utf8"));
    expPayload.exp = Math.floor(Date.now() / 1000) - 60;
    const expSeg = `${wrongParts[0]}.${Buffer.from(JSON.stringify(expPayload)).toString("base64url")}`;
    const expSig = crypto.createHmac("sha256", Buffer.from(TEST_INVITE_SECRET, "utf8")).update(expSeg).digest("base64url");
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: `${expSeg}.${expSig}` }),
      })).status,
      403
    );

    // Vendor A token cannot submit as Vendor B or custom
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: tokenA, vendor_id: "vnd_b" }),
      })).status,
      403
    );
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: tokenA, vendor_id: "custom" }),
      })).status,
      403
    );

    // Builder account cannot submit quotes without vendor signed link
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        token: buyerTok,
        body: sampleQuoteBody("rfq_1", { vendor_id: "vnd_a" }),
      })).status,
      403
    );

    // Logged-in buyer gets read_only unsigned, and signed_link preview with ?t=
    const buyerPreview = await callRoute("GET", "/api/v1/procurement/public-form/rfq_1", { token: buyerTok });
    assert.equal(buyerPreview.body.can_submit, false);
    assert.equal(buyerPreview.body.submission_mode, "read_only");

    // Authenticated Vendor B cannot impersonate Vendor A or use Vendor A's signed token
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        token: vendorBTok,
        body: sampleQuoteBody("rfq_1", { vendor_id: "vnd_a" }),
      })).status,
      403
    );
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        token: vendorBTok,
        body: sampleQuoteBody("rfq_1", { invite_token: tokenA }),
      })).status,
      403
    );
  });

  it("preserves lifecycle timestamps across repeat visits and revisions and completes end-to-end PO PDF flow", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer" });
    const approverTok = serverAuth.signToken({ sub: "usr_approver" });
    const vendorBTok = serverAuth.signToken({ sub: "usr_vb" });

    const invRes = await callRoute("POST", "/api/v1/procurement/rfqs/rfq_1/invite-links", {
      token: buyerTok,
      body: { vendor_ids: ["vnd_a", "vnd_b"], auto_match: false },
    });
    assert.equal(invRes.status, 200);
    const invA = invRes.body.invited_vendors.find((x) => x.vendor_id === "vnd_a");
    assert.equal(invA.first_opened_at, null);
    assert.equal(invA.first_responded_at, null);
    const tokenA = decodeURIComponent(invA.signed_path.split("t=")[1]);

    // First signed link visit records first_opened_at
    const open1 = await callRoute("GET", `/api/v1/procurement/public-form/rfq_1?t=${encodeURIComponent(tokenA)}`);
    assert.equal(open1.status, 200);
    assert.equal(open1.body.can_submit, true);
    assert.equal(open1.body.submission_mode, "signed_link");
    assert.equal(open1.body.invited_vendor.id, "vnd_a");

    const invRecordA = activeMockDb.state.rfq_vendor_invitations.find((x) => x.rfq_id === "rfq_1" && x.vendor_id === "vnd_a");
    assert.equal(invRecordA.status, "viewed");
    const firstOpened = invRecordA.first_opened_at;
    assert.ok(firstOpened);
    assert.equal(invRecordA.first_responded_at, null);

    // Repeat link open preserves original first_opened_at
    await callRoute("GET", `/api/v1/procurement/public-form/rfq_1?t=${encodeURIComponent(tokenA)}`);
    assert.equal(invRecordA.first_opened_at, firstOpened);

    // Quote submission via signed token (no vendor_id supplied) sets first_responded_at
    const subA1 = await callRoute("POST", "/api/v1/procurement/quotes", {
      body: sampleQuoteBody("rfq_1", { invite_token: tokenA }),
    });
    assert.equal(subA1.status, 200);
    assert.equal(activeMockDb.state.quotes[0].vendor_id, "vnd_a");
    assert.equal(invRecordA.status, "quoted");
    const firstResponded = invRecordA.first_responded_at;
    assert.ok(firstResponded);

    // Quote revision preserves original first_responded_at
    const subA2 = await callRoute("POST", "/api/v1/procurement/quotes", {
      body: sampleQuoteBody("rfq_1", { invite_token: tokenA, delivery_paise: 85000 }),
    });
    assert.equal(subA2.status, 200);
    assert.equal(invRecordA.first_responded_at, firstResponded);

    // Authenticated Vendor B without invite token resolves vendor server-side
    const vbForm = await callRoute("GET", "/api/v1/procurement/public-form/rfq_1", { token: vendorBTok });
    assert.equal(vbForm.status, 200);
    assert.equal(vbForm.body.can_submit, true);
    assert.equal(vbForm.body.submission_mode, "authenticated_vendor");
    assert.equal(vbForm.body.invited_vendor.id, "vnd_b");

    const subB = await callRoute("POST", "/api/v1/procurement/quotes", {
      token: vendorBTok,
      body: sampleQuoteBody("rfq_1", { delivery_paise: 150000 }),
    });
    assert.equal(subB.status, 200);
    assert.equal(activeMockDb.state.quotes[2].vendor_id, "vnd_b");

    // Compare -> Award -> PO PDF
    const cmpRes = await callRoute("GET", "/api/v1/procurement/quotes/compare/rfq_1", { token: buyerTok });
    assert.equal(cmpRes.status, 200);
    assert.equal(cmpRes.body.quotes_count, 3);

    const awardRes = await callRoute("POST", `/api/v1/procurement/quotes/${subA2.body.quote_id}/award`, {
      token: approverTok,
      body: { notes: "Approved lowest quote" },
    });
    assert.equal(awardRes.status, 200);
    assert.ok(awardRes.body.pdf_url.endsWith("/pdf"));

    const pdfRes = await callRoute("GET", awardRes.body.pdf_url, { token: buyerTok });
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.raw.startsWith("%PDF-1.4"));
  });

  it("degrades safely when Alembic 0006 lifecycle columns are not yet present in PostgreSQL", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: false });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer" });

    const invRes = await callRoute("POST", "/api/v1/procurement/rfqs/rfq_1/invite-links", {
      token: buyerTok,
      body: { vendor_ids: ["vnd_a"], auto_match: false },
    });
    assert.equal(invRes.status, 200);
    const invA = invRes.body.invited_vendors[0];
    assert.equal(invA.first_opened_at, null);
    assert.equal(invA.first_responded_at, null);

    const tokenA = decodeURIComponent(invA.signed_path.split("t=")[1]);
    const openRes = await callRoute("GET", `/api/v1/procurement/public-form/rfq_1?t=${encodeURIComponent(tokenA)}`);
    assert.equal(openRes.status, 200);
    assert.equal(openRes.body.can_submit, true);

    const subRes = await callRoute("POST", "/api/v1/procurement/quotes", {
      body: sampleQuoteBody("rfq_1", { invite_token: tokenA }),
    });
    assert.equal(subRes.status, 200);
    assert.equal(activeMockDb.state.rfq_vendor_invitations[0].status, "quoted");
  });

  it("enforces RFQ detail confidentiality, invite-only access, no name-claim, and RFQ status/deadline guards", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer" });
    const vendorATok = serverAuth.signToken({ sub: "usr_va" });
    const vendorBTok = serverAuth.signToken({ sub: "usr_vb" });
    const spoofTok = serverAuth.signToken({ sub: "usr_spoof" });
    const unverifiedTok = serverAuth.signToken({ sub: "usr_unverified" });

    // Invite Vendor A and Vendor B to rfq_1 (neither is invited to rfq_2)
    const invRes = await callRoute("POST", "/api/v1/procurement/rfqs/rfq_1/invite-links", {
      token: buyerTok,
      body: { vendor_ids: ["vnd_a", "vnd_b"], auto_match: false },
    });
    assert.equal(invRes.status, 200);
    const tokenA = decodeURIComponent(
      invRes.body.invited_vendors.find((x) => x.vendor_id === "vnd_a").signed_path.split("t=")[1]
    );

    // 1-4: Builder sees all invitations; Vendor A sees ONLY Vendor A (never Vendor B's phone/token/details)
    const builderDetail = await callRoute("GET", "/api/v1/procurement/rfqs/rfq_1", { token: buyerTok });
    assert.equal(builderDetail.status, 200);
    assert.equal(builderDetail.body.invited_vendors.length, 2);

    const vaDetail = await callRoute("GET", "/api/v1/procurement/rfqs/rfq_1", { token: vendorATok });
    assert.equal(vaDetail.status, 200);
    assert.equal(vaDetail.body.invited_vendors.length, 1);
    assert.equal(vaDetail.body.invited_vendors[0].vendor_id, "vnd_a");
    assert.ok(vaDetail.body.invited_vendors[0].signed_path.includes("t="));
    const serialized = JSON.stringify(vaDetail.body);
    assert.equal(serialized.includes("vnd_b"), false);
    assert.equal(serialized.includes("9842100002"), false);

    // Vendor A listRfqs returns ONLY invited rfq_1, never uninvited rfq_2
    const vaList = await callRoute("GET", "/api/v1/procurement/rfqs", { token: vendorATok });
    assert.equal(vaList.status, 200);
    assert.deepEqual(vaList.body.map((x) => x.id), ["rfq_1"]);

    // 5-6: Uninvited authenticated Vendor A on rfq_2 -> 403 on detail, 403 on POST, read_only on public-form
    assert.equal((await callRoute("GET", "/api/v1/procurement/rfqs/rfq_2", { token: vendorATok })).status, 403);
    const vaRfq2Form = await callRoute("GET", "/api/v1/procurement/public-form/rfq_2", { token: vendorATok });
    assert.equal(vaRfq2Form.status, 200);
    assert.equal(vaRfq2Form.body.can_submit, false);
    assert.equal(vaRfq2Form.body.submission_mode, "read_only");
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        token: vendorATok,
        body: sampleQuoteBody("rfq_2"),
      })).status,
      403
    );

    // Uninvited token even if validly signed for rfq_2 without an invitation row -> 403
    const orphanToken = serverAuth.signVendorInviteToken("rfq_2", "vnd_a");
    assert.equal(
      (await callRoute("GET", `/api/v1/procurement/public-form/rfq_2?t=${encodeURIComponent(orphanToken)}`)).body.can_submit,
      false
    );
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_2", { invite_token: orphanToken }),
      })).status,
      403
    );

    // Unverified vendor even if invited to rfq_1 cannot submit without signed link -> 403
    activeMockDb.state.rfq_vendor_invitations.push({
      id: "rvi_unv",
      rfq_id: "rfq_1",
      vendor_id: "vnd_unverified",
      status: "invited",
      first_opened_at: null,
      first_responded_at: null,
      created_at: "2026-12-01T10:00:00Z",
      updated_at: "2026-12-01T10:00:00Z",
    });
    assert.equal(
      (await callRoute("GET", "/api/v1/procurement/public-form/rfq_1", { token: unverifiedTok })).body.can_submit,
      false
    );
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        token: unverifiedTok,
        body: sampleQuoteBody("rfq_1"),
      })).status,
      403
    );

    // 7: Spoof org with matching name cannot claim unclaimed legacy directory vendor
    const spoofForm = await callRoute("GET", "/api/v1/procurement/public-form/rfq_1", { token: spoofTok });
    assert.equal(spoofForm.body.can_submit, false);
    assert.equal(spoofForm.body.invited_vendor, null);
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        token: spoofTok,
        body: sampleQuoteBody("rfq_1"),
      })).status,
      403
    );
    assert.equal(activeMockDb.state.vendors.find((v) => v.id === "vnd_unclaimed").org_id, null);

    // 12: Valid open RFQ accepts Vendor B authenticated quote
    const okSub = await callRoute("POST", "/api/v1/procurement/quotes", {
      token: vendorBTok,
      body: sampleQuoteBody("rfq_1"),
    });
    assert.equal(okSub.status, 200);
    assert.equal(activeMockDb.state.quotes.length, 1);

    // 8-11 & 14: Closed, awarded, cancelled, and expired/deadline-passed RFQs reject submissions & preserve quotes
    const rfq1 = activeMockDb.state.rfqs.find((r) => r.id === "rfq_1");
    for (const badStatus of ["closed", "awarded", "cancelled", "expired"]) {
      rfq1.status = badStatus;
      const badForm = await callRoute("GET", `/api/v1/procurement/public-form/rfq_1?t=${encodeURIComponent(tokenA)}`);
      assert.equal(badForm.body.can_submit, false);
      assert.equal(badForm.body.submission_mode, "read_only");
      assert.equal(
        (await callRoute("POST", "/api/v1/procurement/quotes", {
          body: sampleQuoteBody("rfq_1", { invite_token: tokenA }),
        })).status,
        400
      );
      assert.equal(
        (await callRoute("POST", "/api/v1/procurement/quotes", {
          token: vendorATok,
          body: sampleQuoteBody("rfq_1"),
        })).status,
        400
      );
    }

    // Expired deadline check
    rfq1.status = "open";
    rfq1.submission_deadline = "2020-01-01";
    assert.equal(
      (await callRoute("GET", `/api/v1/procurement/public-form/rfq_1?t=${encodeURIComponent(tokenA)}`)).body.can_submit,
      false
    );
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: tokenA }),
      })).status,
      400
    );

    // 13-14: Awarded parent requirement rejects submission & cannot revert status to 'quoted'
    rfq1.submission_deadline = "2026-12-20";
    const req1 = activeMockDb.state.requirements.find((r) => r.id === "req_1");
    req1.status = "awarded";
    assert.equal(
      (await callRoute("POST", "/api/v1/procurement/quotes", {
        body: sampleQuoteBody("rfq_1", { invite_token: tokenA }),
      })).status,
      400
    );
    assert.equal(req1.status, "awarded");
    assert.equal(activeMockDb.state.quotes.length, 1);
  });

  it("Batch 1: enforces authenticated claim, cross-tenant claim isolation, /vendors/me ownership, and real admin verification review", async () => {
    const claimantTok = serverAuth.signToken({ sub: "usr_claimant", role: "vendor_admin", org_id: "org_claimant", email: "claimant@test.in" });
    const unverifiedTok = serverAuth.signToken({ sub: "usr_unverified", role: "vendor_admin", org_id: "org_unverified", email: "unv@test.in" });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer", role: "buyer", org_id: "org_builder", email: "buyer@kbuilders.in" });
    const adminTok = serverAuth.signToken({ sub: "usr_admin", role: "admin", org_id: "org_admin", email: "admin@nanjilbuilds.in" });

    // Unauthenticated claim fails 401
    assert.equal(
      (await callRoute("POST", "/api/v1/vendors/vnd_unclaimed/claim", {
        body: { contact_person: "Anon", phone: "9842100000" },
      })).status,
      401
    );

    // Builder claim fails 403
    assert.equal(
      (await callRoute("POST", "/api/v1/vendors/vnd_unclaimed/claim", {
        token: buyerTok,
        body: { contact_person: "Builder", phone: "9842100000" },
      })).status,
      403
    );

    // Claimant without a vendor gets explicit 404 on /vendors/me (no lazy stub creation!)
    assert.equal(
      (await callRoute("GET", "/api/v1/vendors/me", { token: claimantTok })).status,
      404
    );

    // Unverified vendor gets unmasked own phone on /vendors/me
    const myUnverified = await callRoute("GET", "/api/v1/vendors/me", { token: unverifiedTok });
    assert.equal(myUnverified.status, 200);
    assert.equal(myUnverified.body.phone, "9842100004");

    // Authenticated claimant claims unclaimed directory vendor atomically
    const okClaim = await callRoute("POST", "/api/v1/vendors/vnd_unclaimed/claim", {
      token: claimantTok,
      body: { contact_person: "R. Selvam", phone: "9842199911", whatsapp_opt_in: true },
    });
    assert.equal(okClaim.status, 200);
    assert.equal(okClaim.body.verification_status, "pending");
    assert.equal(okClaim.body.org_id, "org_claimant");

    // Duplicate claim & cross-tenant claim blocked
    assert.equal(
      (await callRoute("POST", "/api/v1/vendors/vnd_unclaimed/claim", {
        token: claimantTok,
        body: { contact_person: "Dup", phone: "9842199911" },
      })).status,
      409
    );
    assert.equal(
      (await callRoute("POST", "/api/v1/vendors/vnd_unclaimed/claim", {
        token: unverifiedTok,
        body: { contact_person: "Hijack", phone: "9842199911" },
      })).status,
      403
    );

    // Non-admin cannot view or review admin verifications
    assert.equal((await callRoute("GET", "/api/v1/admin/verifications", { token: claimantTok })).status, 403);

    // Real admin verification list returns pending claim (no hardcoded [])
    const queue = await callRoute("GET", "/api/v1/admin/verifications?status=pending", { token: adminTok });
    assert.equal(queue.status, 200);
    assert.equal(queue.body.length, 1);
    const verifId = queue.body[0].id;

    // Admin approve updates vendor and records reviewer + timestamp
    const approved = await callRoute("POST", `/api/v1/admin/verifications/${verifId}/review`, {
      token: adminTok,
      body: { decision: "approve", notes: "Verified KYC documents" },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.new_status, "approved");
    assert.equal(approved.body.reviewed_by, "usr_admin");
    assert.ok(approved.body.reviewed_at);
    assert.equal(activeMockDb.state.vendors.find((v) => v.id === "vnd_unclaimed").is_verified, true);
  });

  it("Batch 2: enforces vendor product listing ownership, review gating, deactivation, and builder separation", async () => {
    const vaTok = serverAuth.signToken({ sub: "usr_va", role: "vendor_admin", org_id: "org_va", email: "va@anjaneya.in" });
    const vbTok = serverAuth.signToken({ sub: "usr_vb", role: "vendor_admin", org_id: "org_vb", email: "vb@kumari.in" });
    const adminTok = serverAuth.signToken({ sub: "usr_admin", role: "admin", org_id: "org_admin", email: "admin@nanjilbuilds.in" });

    // Vendor A adds a product listing
    const createRes = await callRoute("POST", "/api/v1/vendors/me/listings", {
      token: vaTok,
      body: {
        material_id: "mat_1",
        product_name: "Ramco OPC 53 Grade",
        brand: "Ramco",
        specification: "IS 12269 Bag",
        unit: "Bags",
        unit_price_inr: 390,
        gst_rate_bps: 2800,
        availability_status: "in_stock",
        min_order_qty: 20,
        delivery_locations: ["Nagercoil", "Kanyakumari"],
      },
    });
    assert.equal(createRes.status, 200);
    assert.equal(createRes.body.listing_status, "pending_review");
    const lid = createRes.body.id;

    // Cross-vendor edit/deactivate blocked (403)
    assert.equal((await callRoute("PUT", `/api/v1/vendors/me/listings/${lid}`, { token: vbTok, body: { brand: "Fake" } })).status, 403);
    assert.equal((await callRoute("POST", `/api/v1/vendors/me/listings/${lid}/deactivate`, { token: vbTok })).status, 403);

    // Pending listing is hidden from builder-facing endpoint until approved
    const beforePub = await callRoute("GET", "/api/v1/catalogue/materials/mat_1/listings");
    assert.equal(beforePub.status, 200);
    assert.equal(beforePub.body.total, 0);

    // Admin approves -> visible in builder-facing approved listings
    const revRes = await callRoute("POST", `/api/v1/admin/listings/${lid}/review`, {
      token: adminTok,
      body: { decision: "approved", notes: "Verified Brand" },
    });
    assert.equal(revRes.status, 200);
    assert.equal(revRes.body.listing_status, "approved");

    const afterPub = await callRoute("GET", "/api/v1/catalogue/materials/mat_1/listings");
    assert.equal(afterPub.body.total, 1);
    assert.equal(afterPub.body.listings[0].brand, "Ramco");

    // Deactivate hides from public
    assert.equal((await callRoute("POST", `/api/v1/vendors/me/listings/${lid}/deactivate`, { token: vaTok })).status, 200);
    const afterDeact = await callRoute("GET", "/api/v1/catalogue/materials/mat_1/listings");
    assert.equal(afterDeact.body.total, 0);
  });

  it("Batch 5: enforces all_eligible distribution, location & verification guards, and keeps invite_only locked", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });
    const vaTok = serverAuth.signToken({ sub: "usr_va", role: "vendor_admin", org_id: "org_va", email: "va@anjaneya.in" });
    const vbTok = serverAuth.signToken({ sub: "usr_vb", role: "vendor_admin", org_id: "org_vb", email: "vb@kumari.in" });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer", role: "buyer", org_id: "org_builder", email: "buyer@kbuilders.in" });
    const adminTok = serverAuth.signToken({ sub: "usr_admin", role: "admin", org_id: "org_admin", email: "admin@nanjilbuilds.in" });

    // Seed an approved listing for vendor A (Nagercoil) on mat_1, and ensure vendor B is in Thuckalay / unapproved on mat_1
    const plA = await callRoute("POST", "/api/v1/vendors/me/listings", {
      token: vaTok,
      body: {
        material_id: "mat_1",
        product_name: "Anjaneya OPC 53",
        brand: "Ramco",
        unit: "Bags",
        unit_price_inr: 395,
        delivery_locations: ["Nagercoil"],
      },
    });
    await callRoute("POST", `/api/v1/admin/listings/${plA.body.id}/review`, {
      token: adminTok,
      body: { decision: "approved" },
    });

    // Mark vendor B verified in Marthandam with NO mat_1 listing/mapping
    activeMockDb.state.vendors.find((v) => v.id === "vnd_b").town = "Marthandam";

    // Mark rfq_1 as all_eligible + Nagercoil (while rfq_2 remains invite_only)
    activeMockDb.state.rfqs[0].eligibility_mode = "all_eligible";
    activeMockDb.state.rfqs[0].eligibility_location = "Nagercoil";
    activeMockDb.state.rfqs[1].eligibility_mode = "invite_only";

    // Builder eligible-vendors endpoint returns only vnd_a
    const eligRes = await callRoute("GET", "/api/v1/procurement/rfqs/rfq_1/eligible-vendors", { token: buyerTok });
    assert.equal(eligRes.status, 200);
    assert.deepEqual(eligRes.body.eligible_vendors.map((x) => x.vendor_id), ["vnd_a"]);

    // Vendor A sees rfq_1 as all_eligible, Vendor B sees nothing
    const vaList = await callRoute("GET", "/api/v1/procurement/rfqs", { token: vaTok });
    assert.ok(vaList.body.some((x) => x.id === "rfq_1" && x.access_type === "all_eligible"));
    assert.ok(!vaList.body.some((x) => x.id === "rfq_2"));
    const vbList = await callRoute("GET", "/api/v1/procurement/rfqs", { token: vbTok });
    assert.equal(vbList.body.length, 0);

    // Vendor B blocked from rfq_1 detail & quote submit
    assert.equal((await callRoute("GET", "/api/v1/procurement/rfqs/rfq_1", { token: vbTok })).status, 403);
    assert.equal(
      (
        await callRoute("POST", "/api/v1/procurement/quotes", {
          token: vbTok,
          body: { rfq_id: "rfq_1", items: [{ material_name: "OPC 53 Cement", quantity: 100, unit: "Bags", unit_price_paise: 39500 }] },
        })
      ).status,
      403
    );

    // Vendor A blocked from invite_only rfq_2
    assert.equal((await callRoute("GET", "/api/v1/procurement/rfqs/rfq_2", { token: vaTok })).status, 403);

    // Vendor A opens public-form & quotes rfq_1 with qty lock intact
    const pf = await callRoute("GET", "/api/v1/procurement/public-form/rfq_1", { token: vaTok });
    assert.equal(pf.status, 200);
    assert.equal(pf.body.can_submit, true);
    assert.equal(pf.body.submission_mode, "eligible_vendor");

    const qRes = await callRoute("POST", "/api/v1/procurement/quotes", {
      token: vaTok,
      body: { rfq_id: "rfq_1", items: [{ material_name: "OPC 53 Cement", quantity: 100, unit: "Bags", unit_price_paise: 39500 }] },
    });
    assert.equal(qRes.status, 200);
    // Single invitation record created (no duplicates)
    assert.equal(
      activeMockDb.state.rfq_vendor_invitations.filter((x) => x.rfq_id === "rfq_1" && x.vendor_id === "vnd_a").length,
      1
    );
  });

  it("Batch 6: enforces PO visibility, monotonic status transitions, partial GRN, over-receipt rejection, invoices & payments", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer", role: "buyer", org_id: "org_builder" });
    const approverTok = serverAuth.signToken({ sub: "usr_approver", role: "approver", org_id: "org_builder" });
    const vaTok = serverAuth.signToken({ sub: "usr_va", role: "vendor_admin", org_id: "org_va" });
    const vbTok = serverAuth.signToken({ sub: "usr_vb", role: "vendor_admin", org_id: "org_vb" });

    // Create PO via invite -> quote -> award
    await callRoute("POST", "/api/v1/procurement/rfqs/rfq_1/invite-links", { token: buyerTok, body: { vendor_ids: ["vnd_a"], auto_match: false } });
    const qRes = await callRoute("POST", "/api/v1/procurement/quotes", { token: vaTok, body: sampleQuoteBody("rfq_1") });
    assert.equal(qRes.status, 200);
    const awRes = await callRoute("POST", `/api/v1/procurement/quotes/${qRes.body.quote_id}/award`, { token: approverTok, body: {} });
    assert.equal(awRes.status, 200);
    const poId = awRes.body.po_id;

    // Vendor A sees PO, Vendor B blocked 403
    assert.equal((await callRoute("GET", "/api/v1/procurement/purchase-orders", { token: vaTok })).body.length, 1);
    assert.equal((await callRoute("GET", `/api/v1/procurement/purchase-orders/${poId}`, { token: vbTok })).status, 403);
    const det = await callRoute("GET", `/api/v1/procurement/purchase-orders/${poId}`, { token: vaTok });
    const poiId = det.body.items[0].id;

    // Vendor acknowledges & sets schedule
    const ack = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/acknowledge`, {
      token: vaTok,
      body: { expected_delivery_date: "2026-12-22", delivery_schedule_notes: "Lot 1 tomorrow" },
    });
    assert.equal(ack.status, 200);
    assert.equal(ack.body.po_status, "acknowledged");

    // Partial GRN (60) -> part_delivered, over-receipt (50 more) -> 400, remaining GRN (40) -> delivered
    const grn1 = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/grn`, {
      token: buyerTok,
      body: { items: [{ purchase_order_item_id: poiId, received_qty: 60, accepted_qty: 60 }] },
    });
    assert.equal(grn1.status, 200);
    assert.equal(grn1.body.po_status, "part_delivered");
    assert.equal(
      (await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/grn`, {
        token: buyerTok,
        body: { items: [{ purchase_order_item_id: poiId, received_qty: 50, accepted_qty: 50 }] },
      })).status,
      400
    );
    const grn2 = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/grn`, {
      token: buyerTok,
      body: { items: [{ purchase_order_item_id: poiId, received_qty: 40, accepted_qty: 40 }] },
    });
    assert.equal(grn2.status, 200);
    assert.equal(grn2.body.po_status, "delivered");

    // Delivered PO cannot transition backwards
    assert.equal(
      (await callRoute("PATCH", `/api/v1/procurement/purchase-orders/${poId}/status`, { token: buyerTok, body: { status: "acknowledged" } })).status,
      400
    );

    // Invoice -> Builder approves -> Payment marks paid
    const inv = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/invoices`, {
      token: vaTok,
      body: { invoice_number: "INV-JS-001", amount_paise: det.body.total_paise },
    });
    assert.equal(inv.status, 200);
    assert.equal(
      (await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/invoices/${inv.body.id}/review`, { token: buyerTok, body: { decision: "approved" } })).status,
      200
    );
    const pay = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/payments`, {
      token: buyerTok,
      body: { invoice_id: inv.body.id, payment_reference: "UTR-JS-1", amount_paise: det.body.total_paise },
    });
    assert.equal(pay.status, 200);
    assert.equal(pay.body.balance_paise, 0);
  });

  it("Batch 13: enforces ₹50k/₹5L approval tiers and records controlled PO revisions", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });
    activeMockDb.state.users.push({
      id: "usr_approver2", org_id: "org_builder", email: "approver2@kbuilders.in",
      full_name: "Approver Two", role: "approver", is_active: true,
    });
    const buyerTok = serverAuth.signToken({ sub: "usr_buyer" });
    const approverTok = serverAuth.signToken({ sub: "usr_approver" });
    const approver2Tok = serverAuth.signToken({ sub: "usr_approver2" });

    const seedQuote = (id, total) => {
      activeMockDb.state.quotes.push({
        id, rfq_id: "rfq_1", vendor_id: "vnd_a", quote_number: `QTE-${id}`,
        status: "submitted", subtotal_paise: total, tax_paise: 0, delivery_paise: 0,
        total_paise: total, payment_terms: "Net 30", notes: null,
        created_at: "2026-12-01T10:10:00Z", updated_at: "2026-12-01T10:10:00Z",
      });
      activeMockDb.state.quote_line_items.push({
        id: `qli_${id}`, quote_id: id, requirement_line_item_id: "rli_1",
        material_name: "OPC 53 Cement", quantity: 100, unit: "Bags",
        unit_price_paise: Math.trunc(total / 100), tax_rate_bps: 0,
        tax_basis_paise: total, tax_source: "vendor_declared", tax_notes: null,
        tax_paise: 0, total_paise: total,
      });
    };

    // ₹50,01,000 (above the ₹5L second tier) requires two distinct approvers.
    seedQuote("qte_tier_high", 50000101);
    const denied = await callRoute("POST", "/api/v1/procurement/quotes/qte_tier_high/award", {
      token: buyerTok, body: { notes: "tier" },
    });
    assert.equal(denied.status, 403);

    const first = await callRoute("POST", "/api/v1/procurement/quotes/qte_tier_high/award", {
      token: approverTok, body: { notes: "first approval" },
    });
    assert.equal(first.status, 200);
    assert.equal(first.body.po_status, "pending_approval");
    assert.equal(first.body.required_approvals, 2);
    const poId = first.body.po_id;

    const duplicate = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/approvals`, {
      token: approverTok, body: { reason: "duplicate" },
    });
    assert.equal(duplicate.status, 400);

    const second = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/approvals`, {
      token: approver2Tok, body: { reason: "second approval" },
    });
    assert.equal(second.status, 200);
    assert.equal(second.body.issued, true);
    assert.equal(second.body.po_status, "issued");

    const approvals = await callRoute("GET", `/api/v1/procurement/purchase-orders/${poId}/approvals`, {
      token: buyerTok,
    });
    assert.equal(approvals.status, 200);
    assert.equal(approvals.body.approvals.length, 2);

    const revised = await callRoute("POST", `/api/v1/procurement/purchase-orders/${poId}/revisions`, {
      token: approverTok,
      body: { reason: "Delivery address correction", delivery_address: "New Site, Nagercoil" },
    });
    assert.equal(revised.status, 200);
    assert.equal(revised.body.revision, 2);

    const revisions = await callRoute("GET", `/api/v1/procurement/purchase-orders/${poId}/revisions`, {
      token: buyerTok,
    });
    assert.equal(revisions.status, 200);
    assert.equal(revisions.body.revisions.length, 2);
  });

  it("Batch 13B: converts units deterministically and enforces graded vendor trust levels", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });
    const adminTok = serverAuth.signToken({ sub: "usr_admin" });

    const units = await callRoute("GET", "/api/v1/catalogue/units");
    assert.equal(units.status, 200);
    assert.ok(units.body.units.some((u) => u.unit === "Kg"));

    const ok = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=1500&from_unit=kg&to_unit=tonnes"
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.body.converted_quantity_value, 1.5);

    const bad = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=1&from_unit=kg&to_unit=litre"
    );
    assert.equal(bad.status, 400);

    const invalid = await callRoute("POST", "/api/v1/admin/vendors/vnd_a/trust-level", {
      token: adminTok,
      body: { trust_level: "diamond" },
    });
    assert.equal(invalid.status, 400);

    const trusted = await callRoute("POST", "/api/v1/admin/vendors/vnd_a/trust-level", {
      token: adminTok,
      body: { trust_level: "preferred" },
    });
    assert.equal(trusted.status, 200);
    assert.equal(trusted.body.trust_level, "preferred");
    assert.equal(trusted.body.is_verified, true);

    const unverified = await callRoute("POST", "/api/v1/admin/vendors/vnd_a/trust-level", {
      token: adminTok,
      body: { trust_level: "unverified" },
    });
    assert.equal(unverified.status, 200);
    assert.equal(unverified.body.is_verified, false);

    const buyerTok = serverAuth.signToken({ sub: "usr_buyer" });
    const denied = await callRoute("POST", "/api/v1/admin/vendors/vnd_a/trust-level", {
      token: buyerTok,
      body: { trust_level: "trusted" },
    });
    assert.equal(denied.status, 403);
  });

  it("Batch 13C: material-aware unit conversion requires confirmation and refuses invented factors", async () => {
    activeMockDb = createMockDb({ lifecycleColumnsPresent: true });

    // Cement 50 kg per bag: without confirmation the original is preserved.
    const pending = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=100&from_unit=Bags&to_unit=Tonnes&material=cement"
    );
    assert.equal(pending.status, 200);
    assert.equal(pending.body.confirmed, false);
    assert.equal(pending.body.requires_confirmation, true);
    assert.equal(pending.body.converted_quantity_value, 100); // untouched

    // With explicit confirmation the 0.05 t/bag factor is applied.
    const confirmed = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=200&from_unit=Bags&to_unit=Tonnes&material=cement&confirmed=true"
    );
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.confirmed, true);
    assert.equal(confirmed.body.converted_quantity_value, 10); // 200 x 0.05
    assert.equal(confirmed.body.from_unit, "Bags");
    assert.equal(confirmed.body.to_unit, "Tonnes");

    // Steel mass conversion (same-dimension) works without confirmation.
    const steel = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=2&from_unit=Tonnes&to_unit=Quintal&material=steel"
    );
    assert.equal(steel.status, 200);
    assert.equal(steel.body.converted_quantity_value, 20);

    // Bricks: explicit Thousand = 1000 pieces, confirmed.
    const bricks = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=2000&from_unit=Nos&to_unit=Thousand&material=bricks&confirmed=true"
    );
    assert.equal(bricks.status, 200);
    assert.equal(bricks.body.converted_quantity_value, 2);

    // Sand Load: no invented tractor-load size -> hard 400 even when confirmed.
    const sand = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=1&from_unit=Load&to_unit=Cft&material=sand&confirmed=true"
    );
    assert.equal(sand.status, 400);
    assert.match(sand.body.detail, /No reliable conversion rule/);

    // Unknown material conversion refused.
    const unknown = await callRoute(
      "GET",
      "/api/v1/catalogue/units/convert?quantity=10&from_unit=Bags&to_unit=Tonnes&material=bauxite"
    );
    assert.equal(unknown.status, 400);
  });
});
