import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  dbConfigured,
  iso,
  money,
  newId,
  nextSequential,
  nextSequential3,
  num,
  sql,
  sqlOne,
  todayCode,
  yearPrefix,
} from "@/lib/neon";
import {
  getAuthUser,
  isBuilder,
  isVendor,
  signVendorInviteToken,
  verifyVendorInviteToken,
  type SessionUser,
} from "@/lib/server-auth";
import { buildPurchaseOrderPdf } from "@/lib/po-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function fail(status: number, message: string): never {
  throw new HttpError(status, message);
}

function json(data: any, status = 200) {
  return NextResponse.json(data, { status });
}

async function requireUser(req: NextRequest): Promise<SessionUser> {
  const user = await getAuthUser(req);
  if (!user) fail(401, "Could not validate credentials");
  return user;
}

function requireRole(user: SessionUser, allowed: string[]) {
  if (user.role !== "admin" && !allowed.includes(user.role)) {
    fail(403, `Operation not permitted for role: ${user.role}`);
  }
}

function requireBuilder(user: SessionUser) {
  if (!isBuilder(user)) {
    fail(403, "This action is reserved for builder accounts. Please sign in as a builder.");
  }
}

function inClause(values: any[], params: any[]): string {
  return values
    .map((value) => {
      params.push(value);
      return `$${params.length}`;
    })
    .join(", ");
}

async function audit(action: string, entityType: string, entityId: string, opts: {
  orgId?: string | null;
  userId?: string | null;
  details?: any;
} = {}) {
  await sql(
    `insert into audit_logs (id, org_id, user_id, action, entity_type, entity_id, details, ip_address, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
    [
      newId("aud"),
      opts.orgId || null,
      opts.userId || null,
      action,
      entityType,
      entityId,
      JSON.stringify(opts.details || {}),
      "server",
    ]
  );
}

/* ----------------------------- Vendors ----------------------------- */

async function listVendors(req: NextRequest) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const town = (url.searchParams.get("town") || "").trim();
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));

  const params: any[] = [];
  const where: string[] = [];
  if (q) {
    params.push(`%${q}%`);
    where.push(`(v.name ilike $${params.length} or v.address ilike $${params.length} or v.products_summary ilike $${params.length})`);
  }
  if (town) {
    params.push(`%${town}%`);
    where.push(`v.town ilike $${params.length}`);
  }
  const whereSql = where.length ? `where ${where.join(" and ")}` : "";

  const totalRow = await sqlOne<any>(`select count(*)::int as total from vendors v ${whereSql}`, params);
  const listParams = [...params, limit, (page - 1) * limit];
  const rows = await sql<any>(
    `select v.* from vendors v ${whereSql} order by v.id limit $${listParams.length - 1} offset $${listParams.length}`,
    listParams
  );

  const total = num(totalRow?.total);
  return json({
    total,
    page,
    limit,
    pages: Math.ceil(total / limit),
    items: rows.map((v) => ({
      id: v.id,
      name: v.name,
      phone: v.is_verified ? v.phone : String(v.phone || "").slice(0, 4) + "******",
      contact_person: v.contact_person,
      address: v.address,
      town: v.town,
      pincode: v.pincode,
      district: v.district,
      products_summary: v.products_summary,
      is_verified: v.is_verified,
      verification_status: v.verification_status,
      whatsapp_opt_in: v.whatsapp_opt_in,
    })),
  });
}

async function resolveVendorForUser(user: SessionUser) {
  let vendor = await sqlOne<any>(`select * from vendors where org_id = $1 order by created_at asc limit 1`, [user.org_id]);
  if (!vendor && user.org_name) {
    const cleanName = user.org_name.replace(/\s+(Vendor Group|Group)$/i, "").trim();
    vendor = await sqlOne<any>(`select * from vendors where lower(name) = lower($1) limit 1`, [cleanName]);
    if (vendor && !vendor.org_id) {
      vendor = await sqlOne<any>(
        `update vendors set org_id = $1, updated_at = now() where id = $2 returning *`,
        [user.org_id, vendor.id]
      );
    }
  }
  if (!vendor && user.role === "admin") {
    vendor = await sqlOne<any>(`select * from vendors order by is_verified desc, id asc limit 1`);
  }
  if (!vendor) {
    const userRow = await sqlOne<any>(`select phone, full_name, email from users where id = $1`, [user.id]);
    const displayName = (user.org_name || user.full_name || "Registered Supplier").trim();
    vendor = await sqlOne<any>(
      `insert into vendors (id, org_id, name, phone, contact_person, address, town, pincode, district, state, products_summary, is_verified, verification_status, whatsapp_opt_in, created_at, updated_at)
       values ($1, $2, $3, $4, $5, 'Nagercoil, Kanyakumari District', 'Nagercoil', '629001', 'Kanyakumari', 'Tamil Nadu', 'Construction Materials Supplier', false, 'pending', true, now(), now())
       returning *`,
      [
        newId("vnd"),
        user.org_id,
        displayName,
        userRow?.phone || "9842100000",
        user.full_name || userRow?.full_name || displayName,
      ]
    );
  }
  return vendor;
}

async function getMyVendor(user: SessionUser) {
  const vendor = await resolveVendorForUser(user);
  return getVendor(vendor.id);
}

async function updateMyVendor(user: SessionUser, body: any) {
  const vendor = await resolveVendorForUser(user);
  return updateVendor(vendor.id, body);
}

async function listMyVendorQuotes(user: SessionUser) {
  const vendor = await resolveVendorForUser(user);
  const rows = await sql<any>(
    `select q.*, r.rfq_number, r.title as rfq_title, req.requirement_code, p.name as project_name
     from quotes q
     left join rfqs r on r.id = q.rfq_id
     left join requirements req on req.id = r.requirement_id
     left join projects p on p.id = req.project_id
     where q.vendor_id = $1
     order by q.created_at desc`,
    [vendor.id]
  );
  return json(
    rows.map((q) => ({
      id: q.id,
      quote_number: q.quote_number,
      rfq_id: q.rfq_id,
      rfq_number: q.rfq_number || null,
      rfq_title: q.rfq_title || null,
      requirement_code: q.requirement_code || null,
      project_name: q.project_name || null,
      status: q.status,
      subtotal_paise: num(q.subtotal_paise),
      tax_paise: num(q.tax_paise),
      delivery_paise: num(q.delivery_paise),
      total_paise: num(q.total_paise),
      total_inr: money(q.total_paise),
      payment_terms: q.payment_terms,
      valid_until: iso(q.valid_until),
      created_at: iso(q.created_at),
    }))
  );
}

async function getVendor(id: string) {
  const v = await sqlOne<any>(`select * from vendors where id = $1`, [id]);
  if (!v) fail(404, "Vendor not found");
  const cats = await sql<any>(
    `select category_name, subcategory_name from vendor_categories where vendor_id = $1`,
    [id]
  );
  return json({
    id: v.id,
    name: v.name,
    phone: v.phone,
    contact_person: v.contact_person,
    address: v.address,
    town: v.town,
    pincode: v.pincode,
    district: v.district,
    state: v.state,
    products_summary: v.products_summary,
    source_url: v.source_url,
    is_verified: v.is_verified,
    verification_status: v.verification_status,
    whatsapp_opt_in: v.whatsapp_opt_in,
    categories: cats.map((c) => ({ category: c.category_name, subcategory: c.subcategory_name })),
  });
}

async function updateVendor(id: string, body: any) {
  const v = await sqlOne<any>(`select id from vendors where id = $1`, [id]);
  if (!v) fail(404, "Vendor not found");

  const columns: Record<string, string> = {
    name: "name",
    contact_person: "contact_person",
    phone: "phone",
    address: "address",
    town: "town",
    pincode: "pincode",
    products_summary: "products_summary",
    whatsapp_opt_in: "whatsapp_opt_in",
  };

  const params: any[] = [];
  const sets: string[] = [];
  for (const [key, column] of Object.entries(columns)) {
    if (body[key] !== undefined && body[key] !== null) {
      params.push(typeof body[key] === "string" ? body[key].trim() : body[key]);
      sets.push(`${column} = $${params.length}`);
    }
  }
  if (sets.length === 0) {
    return getVendor(id);
  }
  sets.push(`updated_at = now()`);
  params.push(id);
  const updated = await sqlOne<any>(
    `update vendors set ${sets.join(", ")} where id = $${params.length} returning *`,
    params
  );
  return json({
    status: "success",
    message: "Vendor profile updated successfully",
    vendor: {
      id: updated.id,
      name: updated.name,
      contact_person: updated.contact_person,
      phone: updated.phone,
      address: updated.address,
      town: updated.town,
      pincode: updated.pincode,
      products_summary: updated.products_summary,
      whatsapp_opt_in: updated.whatsapp_opt_in,
      is_verified: updated.is_verified,
    },
  });
}

async function claimVendor(id: string, body: any) {
  const v = await sqlOne<any>(`select id from vendors where id = $1`, [id]);
  if (!v) fail(404, "Vendor not found");
  const updated = await sqlOne<any>(
    `update vendors
     set contact_person = $1, phone = $2, whatsapp_opt_in = $3, verification_status = 'pending', updated_at = now()
     where id = $4 returning id, verification_status, whatsapp_opt_in`,
    [
      String(body.contact_person || "").trim(),
      String(body.phone || "").trim(),
      body.whatsapp_opt_in !== false,
      id,
    ]
  );
  await audit("VENDOR_CLAIM_SUBMITTED", "vendor", id, { details: body });
  return json({
    status: "success",
    message: "Vendor claim submitted for administrative verification.",
    vendor_id: updated.id,
    verification_status: updated.verification_status,
    whatsapp_opt_in: updated.whatsapp_opt_in,
  });
}

/* ---------------------------- Catalogue ---------------------------- */

async function materialDetail(id: string) {
  const m = await sqlOne<any>(
    `select m.id, m.name, m.spec, m.unit,
            c.id as category_id, c.name as category_name,
            s.id as subcategory_id, s.name as subcategory_name
     from materials m
     left join material_categories c on c.id = m.category_id
     left join material_subcategories s on s.id = m.subcategory_id
     where m.id = $1`,
    [id]
  );
  if (!m) fail(404, "Material not found");
  return json({
    id: m.id,
    name: m.name,
    spec: m.spec,
    unit: m.unit,
    category: { id: m.category_id, name: m.category_name },
    subcategory: { id: m.subcategory_id, name: m.subcategory_name },
    subcategory_name: m.subcategory_name,
  });
}

async function materialVendors(id: string) {
  const m = await sqlOne<any>(
    `select m.id, m.name, m.spec,
            s.name as subcategory_name
     from materials m
     left join material_subcategories s on s.id = m.subcategory_id
     where m.id = $1`,
    [id]
  );
  if (!m) fail(404, "Material not found");

  const subcategory = String(m.subcategory_name || "").trim();
  const keywords = Array.from(
    new Set(
      (String(m.name || "").match(/[a-zA-Z0-9]+/g) || [])
        .map((w) => w.toLowerCase())
        .filter((w) => w.length >= 4 && !["unit", "standard", "grade", "with", "from", "size", "type"].includes(w))
    )
  ).slice(0, 5);

  const matched = new Map<string, { vendor: any; types: string[]; explanations: string[] }>();

  function addVendor(vendor: any, type: string, explanation: string) {
    const existing = matched.get(vendor.id);
    if (!existing) {
      matched.set(vendor.id, { vendor, types: [type], explanations: [explanation] });
    } else {
      if (!existing.types.includes(type)) existing.types.push(type);
      if (!existing.explanations.includes(explanation)) existing.explanations.push(explanation);
    }
  }

  if (subcategory && subcategory !== "General") {
    const rows = await sql<any>(
      `select v.* from vendors v
       join vendor_categories vc on vc.vendor_id = v.id
       where lower(vc.subcategory_name) = lower($1)`,
      [subcategory]
    );
    for (const v of rows) addVendor(v, "subcategory_match", `Matches catalogue subcategory '${subcategory}'`);

    const aliasRows = await sql<any>(
      `select v.* from vendors v
       join vendor_aliases a on a.vendor_id = v.id
       where lower(a.subcategory_name) = lower($1) or lower(a.alias_target) like lower($2)`,
      [subcategory, `%${subcategory}%`]
    );
    for (const v of aliasRows) addVendor(v, "alias_match", `Cross-referenced via catalog alias`);
  }

  if (keywords.length > 0) {
    const params: any[] = [];
    const conditions = keywords.map((kw) => {
      params.push(`%${kw}%`);
      return `v.products_summary ilike $${params.length}`;
    });
    const rows = await sql<any>(
      `select v.* from vendors v where ${conditions.join(" or ")}`,
      params
    );
    for (const v of rows) {
      const hits = keywords.filter((kw) => String(v.products_summary || "").toLowerCase().includes(kw));
      if (hits.length > 0) {
        addVendor(v, "keyword_candidate", `Products summary mentions: ${hits.join(", ")}`);
      }
    }
  }

  function score(item: { vendor: any; types: string[] }) {
    let s = 0;
    if (item.types.includes("subcategory_match")) s += 10;
    if (item.types.includes("alias_match")) s += 5;
    if (item.types.includes("keyword_candidate")) s += 2;
    if (item.vendor.is_verified) s += 1;
    return -s;
  }

  const vendors = Array.from(matched.values())
    .sort(score)
    .map((item) => ({
      vendor_id: item.vendor.id,
      name: item.vendor.name,
      town: item.vendor.town,
      district: item.vendor.district,
      state: item.vendor.state,
      pincode: item.vendor.pincode,
      verification_status: item.vendor.verification_status,
      is_verified: item.vendor.is_verified,
      products_summary: item.vendor.products_summary,
      match_type: item.types[0],
      match_types: item.types,
      match_explanation: item.explanations.join("; "),
      phone_masked: item.vendor.is_verified
        ? item.vendor.phone
        : String(item.vendor.phone || "").slice(0, 4) + "******",
    }));

  return json({
    material_id: m.id,
    material_name: m.name,
    subcategory_name: subcategory,
    total_matched: vendors.length,
    vendors,
  });
}

/* ----------------------------- Projects ---------------------------- */

async function listProjects(user: SessionUser) {
  const isAdmin = user.role === "admin";
  const params: any[] = isAdmin ? [] : [user.org_id];
  const whereSql = isAdmin ? "" : "where p.org_id = $1";
  const rows = await sql<any>(
    `select p.*, o.name as org_name,
            (select count(*)::int from requirements r where r.project_id = p.id) as requirements_count,
            (select count(*)::int from purchase_orders po where po.project_id = p.id) as pos_count
     from projects p
     left join organizations o on o.id = p.org_id
     ${whereSql}
     order by p.created_at desc`,
    params
  );
  return json(
    rows.map((p) => ({
      id: p.id,
      name: p.name,
      project_code: p.project_code,
      org_name: p.org_name || null,
      site_address: p.site_address,
      town: p.town,
      pincode: p.pincode,
      budget_paise: num(p.budget_paise),
      budget_inr: money(p.budget_paise),
      status: p.status,
      requirements_count: num(p.requirements_count),
      pos_count: num(p.pos_count),
      created_at: iso(p.created_at),
    }))
  );
}

async function nextProjectCode(): Promise<string> {
  const prefix = yearPrefix("NB");
  const rows = await sql<any>(
    `select project_code from projects where project_code like $1`,
    [`${prefix}%`]
  );
  let max = 0;
  for (const row of rows) {
    const n = parseInt(String(row.project_code).split("-").pop() || "0", 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

async function createProject(user: SessionUser, body: any) {
  const name = String(body.name || "").trim();
  const siteAddress = String(body.site_address || "").trim();
  if (!name || !siteAddress) fail(400, "Project name and site address are required.");

  let budgetPaise = 0;
  if (body.budget_paise !== undefined && body.budget_paise !== null && body.budget_paise !== "") {
    budgetPaise = Math.round(num(body.budget_paise));
  } else if (body.budget_inr !== undefined && body.budget_inr !== null && body.budget_inr !== "") {
    budgetPaise = Math.round(num(body.budget_inr) * 100);
  }

  const providedCode = body.project_code ? String(body.project_code).trim() : "";
  let created: any = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = providedCode && attempt === 0 ? providedCode : await nextProjectCode();
    try {
      created = await sqlOne<any>(
        `insert into projects (id, org_id, name, project_code, site_address, town, pincode, budget_paise, status, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, 'active', now(), now())
         returning *`,
        [
          newId("prj"),
          user.org_id,
          name,
          code,
          siteAddress,
          String(body.town || "Nagercoil").trim(),
          String(body.pincode || "629001").trim(),
          budgetPaise,
        ]
      );
      break;
    } catch (error: any) {
      if (providedCode) fail(400, "Project code already exists");
      if (attempt === 4) throw error;
    }
  }

  await audit("PROJECT_CREATED", "project", created.id, { orgId: user.org_id, userId: user.id });
  return json({
    id: created.id,
    name: created.name,
    project_code: created.project_code,
    town: created.town,
    pincode: created.pincode,
    status: created.status,
  });
}

async function projectDetail(user: SessionUser, id: string) {
  const isAdmin = user.role === "admin";
  const p = isAdmin
    ? await sqlOne<any>(`select * from projects where id = $1`, [id])
    : await sqlOne<any>(`select * from projects where id = $1 and org_id = $2`, [id, user.org_id]);
  if (!p) fail(404, "Project not found or not accessible");

  const requirements = await sql<any>(
    `select r.id, r.title, r.status, r.source, r.delivery_date,
            (select count(*)::int from requirement_line_items rli where rli.requirement_id = r.id) as items_count
     from requirements r where r.project_id = $1 order by r.created_at desc`,
    [p.id]
  );
  const pos = await sql<any>(
    `select po.id, po.po_number, po.total_paise, po.status, v.name as vendor_name
     from purchase_orders po left join vendors v on v.id = po.vendor_id
     where po.project_id = $1`,
    [p.id]
  );

  return json({
    id: p.id,
    name: p.name,
    project_code: p.project_code,
    site_address: p.site_address,
    town: p.town,
    pincode: p.pincode,
    budget_paise: num(p.budget_paise),
    budget_inr: money(p.budget_paise),
    status: p.status,
    created_at: iso(p.created_at),
    requirements: requirements.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      source: r.source,
      delivery_date: iso(r.delivery_date),
      items_count: num(r.items_count),
    })),
    rfqs: [],
    purchase_orders: pos.map((po) => ({
      id: po.id,
      po_number: po.po_number,
      total_inr: money(po.total_paise),
      status: po.status,
      vendor_name: po.vendor_name || "Supplier",
    })),
  });
}

async function updateProject(user: SessionUser, id: string, body: any) {
  const p = await sqlOne<any>(
    `select * from projects where id = $1 and org_id = $2`,
    [id, user.org_id]
  );
  if (!p) fail(404, "Project not found or not accessible");

  const params: any[] = [];
  const sets: string[] = [];
  for (const key of ["name", "site_address", "town", "pincode", "status"]) {
    if (body[key] !== undefined && body[key] !== null) {
      params.push(String(body[key]).trim());
      sets.push(`${key} = $${params.length}`);
    }
  }
  if (body.budget_inr !== undefined && body.budget_inr !== null) {
    params.push(Math.round(num(body.budget_inr) * 100));
    sets.push(`budget_paise = $${params.length}`);
  } else if (body.budget_paise !== undefined && body.budget_paise !== null) {
    params.push(Math.round(num(body.budget_paise)));
    sets.push(`budget_paise = $${params.length}`);
  }
  if (sets.length === 0) return json({ id: p.id, name: p.name, project_code: p.project_code, status: p.status });
  sets.push("updated_at = now()");
  params.push(id);
  const updated = await sqlOne<any>(
    `update projects set ${sets.join(", ")} where id = $${params.length} returning *`,
    params
  );
  await audit("PROJECT_UPDATED", "project", id, { orgId: user.org_id, userId: user.id });
  return json({
    id: updated.id,
    name: updated.name,
    project_code: updated.project_code,
    status: updated.status,
    budget_paise: num(updated.budget_paise),
    budget_inr: money(updated.budget_paise),
  });
}

/* --------------------------- Requirements -------------------------- */

async function resolveProject(user: SessionUser, projectId: string | undefined, deliveryAddress: string) {
  if (projectId && projectId.trim()) {
    const project =
      user.role === "admin"
        ? await sqlOne<any>(`select id from projects where id = $1`, [projectId.trim()])
        : await sqlOne<any>(`select id from projects where id = $1 and org_id = $2`, [projectId.trim(), user.org_id]);
    if (!project) fail(404, "Project not found or owned by your organization");
    return project.id;
  }

  let direct = await sqlOne<any>(
    `select id from projects where org_id = $1 and project_code like 'PRJ-DIRECT%' limit 1`,
    [user.org_id]
  );
  if (!direct) {
    const id = newId("prj");
    const suffix = user.org_id.replace(/[^a-zA-Z0-9]/g, "").slice(-8).toUpperCase() || "ORG";
    const directCode = `PRJ-DIRECT-${suffix}`;
    direct = await sqlOne<any>(
      `insert into projects (id, org_id, name, project_code, site_address, town, pincode, budget_paise, status, created_at, updated_at)
       values ($1, $2, 'Direct Requisitions (No Project)', $3, $4, 'Nagercoil', '629001', 0, 'active', now(), now())
       returning id`,
      [id, user.org_id, directCode, deliveryAddress || "Kanyakumari District"]
    );
  }
  return direct.id;
}

async function ensureRfqForRequirement(requirement: any, lineItems: any[]) {
  const existingRfq = await sqlOne<any>(
    `select * from rfqs where requirement_id = $1 order by created_at desc limit 1`,
    [requirement.id]
  );
  if (existingRfq) return existingRfq;

  if (!lineItems || lineItems.length === 0) return null;

  const title =
    lineItems.length > 1
      ? `RFQ: ${requirement.title} (${lineItems.length} items)`
      : `RFQ: ${requirement.title || lineItems[0].material_name}`;

  let rfq: any = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const rfqNumber = await nextSequential(yearPrefix("RFQ-NGL"), "rfqs", "rfq_number");
    try {
      rfq = await sqlOne<any>(
        `insert into rfqs (id, org_id, requirement_id, rfq_number, title, status, submission_deadline, delivery_address, instructions, created_at, updated_at)
         values ($1, $2, $3, $4, $5, 'open', $6, $7, $8, now(), now())
         returning *`,
        [
          newId("rfq"),
          requirement.org_id,
          requirement.id,
          rfqNumber,
          title,
          requirement.delivery_date || null,
          requirement.delivery_address || null,
          "Please submit your unit rate, GST %, delivery charges, and expected delivery timeline.",
        ]
      );
      break;
    } catch (error: any) {
      if (attempt === 4) throw error;
    }
  }

  for (const item of lineItems) {
    await sql(
      `insert into rfq_line_items (id, rfq_id, requirement_line_item_id) values ($1, $2, $3) on conflict do nothing`,
      [newId("rli"), rfq.id, item.id]
    );
    await sql(
      `insert into active_rfq_line_item_claims (requirement_line_item_id, rfq_id, created_at) values ($1, $2, now()) on conflict do nothing`,
      [item.id, rfq.id]
    );
  }

  await sql(
    `update requirements set status = 'rfq_created', updated_at = now() where id = $1 and status in ('draft', 'submitted')`,
    [requirement.id]
  );

  return rfq;
}

async function createRequirement(user: SessionUser, body: any) {
  const title = String(body.title || "").trim();
  const deliveryAddress = String(body.delivery_address || "").trim();
  const items = Array.isArray(body.items) ? body.items : [];
  if (!title) fail(400, "Requirement title is required");
  if (!deliveryAddress) fail(400, "Delivery address is required");
  if (items.length === 0) fail(400, "Requirement must contain at least one material line item");

  const projectId = await resolveProject(user, body.project_id, deliveryAddress);
  const deliveryDate = body.delivery_date ? String(body.delivery_date) : null;

  const processed: any[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const quantity = Math.trunc(num(item.quantity));
    const unit = String(item.unit || "").trim();
    if (quantity <= 0) fail(400, `Line item #${i + 1} quantity must be greater than zero`);
    if (!unit) fail(400, `Line item #${i + 1} unit is required`);

    let materialName = String(item.material_name || "").trim();
    let subcategoryName = String(item.subcategory_name || "General").trim() || "General";
    let materialId = item.material_id ? String(item.material_id) : null;

    if (materialId) {
      const mat = await sqlOne<any>(
        `select m.name, s.name as subcategory_name from materials m
         left join material_subcategories s on s.id = m.subcategory_id
         where m.id = $1`,
        [materialId]
      );
      if (!mat) fail(400, `Invalid material ID: '${materialId}' not found in catalogue`);
      if (!materialName) materialName = mat.name;
      if (subcategoryName === "General" && mat.subcategory_name) subcategoryName = mat.subcategory_name;
    } else {
      materialId = null;
    }

    if (!materialName) fail(400, `Line item #${i + 1} material name is required`);

    processed.push({
      material_id: materialId,
      material_name: materialName,
      subcategory_name: subcategoryName,
      quantity,
      unit,
      target_price_paise: item.target_price_paise ?? null,
      spec_notes: item.spec_notes ? String(item.spec_notes).trim() : null,
    });
  }

  let requirement: any = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = await nextSequential3(todayCode("REQ"), "requirements", "requirement_code");
    try {
      requirement = await sqlOne<any>(
        `insert into requirements
          (id, requirement_code, org_id, project_id, title, source, external_id, status, delivery_address, delivery_date, created_by, created_at, updated_at)
         values ($1, $2, $3, $4, $5, 'portal', null, 'rfq_created', $6, $7, $8, now(), now())
         returning *`,
        [newId("req"), code, user.org_id, projectId, title, deliveryAddress, deliveryDate, user.id]
      );
      break;
    } catch (error: any) {
      if (attempt === 4) throw error;
    }
  }

  const insertedItems: any[] = [];
  for (const item of processed) {
    const rliId = newId("rli");
    await sql(
      `insert into requirement_line_items
        (id, requirement_id, material_id, material_name, subcategory_name, quantity, unit, target_price_paise, spec_notes)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        rliId,
        requirement.id,
        item.material_id,
        item.material_name,
        item.subcategory_name,
        item.quantity,
        item.unit,
        item.target_price_paise,
        item.spec_notes,
      ]
    );
    insertedItems.push({ id: rliId, ...item });
  }

  // Automatically create RFQ & shareable vendor form link right on requirement submission
  const rfq = await ensureRfqForRequirement(requirement, insertedItems);

  await audit("REQUIREMENT_CREATED", "requirement", requirement.id, {
    orgId: user.org_id,
    userId: user.id,
    details: {
      requirement_code: requirement.requirement_code,
      items_count: processed.length,
      project_id: projectId,
      rfq_number: rfq?.rfq_number || null,
    },
  });

  return json({
    status: "success",
    requirement_id: requirement.id,
    requirement_code: requirement.requirement_code,
    title: requirement.title,
    items_count: processed.length,
    rfq_id: rfq?.id || null,
    rfq_number: rfq?.rfq_number || null,
    vendor_form_path: rfq ? `/quote/${rfq.id}` : `/quote/${requirement.id}`,
  });
}

async function listRequirements(user: SessionUser, projectId: string | null) {
  const isAdmin = user.role === "admin";
  const params: any[] = [];
  const where: string[] = [];
  if (!isAdmin) {
    params.push(user.org_id);
    where.push(`r.org_id = $${params.length}`);
  }
  if (projectId) {
    params.push(projectId);
    where.push(`r.project_id = $${params.length}`);
  }
  const whereSql = where.length ? `where ${where.join(" and ")}` : "";
  const rows = await sql<any>(
    `select r.*, p.name as project_name, p.project_code, o.name as org_name,
            (select count(*)::int from requirement_line_items rli where rli.requirement_id = r.id) as items_count,
            (select rfq.id from rfqs rfq where rfq.requirement_id = r.id order by rfq.created_at desc limit 1) as rfq_id,
            (select rfq.rfq_number from rfqs rfq where rfq.requirement_id = r.id order by rfq.created_at desc limit 1) as rfq_number,
            (select count(*)::int from quotes q join rfqs rfq on rfq.id = q.rfq_id where rfq.requirement_id = r.id) as quotes_count
     from requirements r
     left join projects p on p.id = r.project_id
     left join organizations o on o.id = r.org_id
     ${whereSql}
     order by r.created_at desc`,
    params
  );
  return json(
    rows.map((r) => ({
      id: r.id,
      requirement_code: r.requirement_code || r.id,
      project_id: r.project_id,
      project_name: r.project_name || "Unassigned Project",
      project_code: r.project_code || "",
      org_name: r.org_name || null,
      title: r.title,
      source: r.source,
      status: r.status,
      items_count: num(r.items_count),
      rfq_id: r.rfq_id || null,
      rfq_number: r.rfq_number || null,
      quotes_count: num(r.quotes_count),
      vendor_form_path: r.rfq_id ? `/quote/${r.rfq_id}` : `/quote/${r.id}`,
      delivery_address: r.delivery_address,
      delivery_date: iso(r.delivery_date),
      created_at: iso(r.created_at),
    }))
  );
}

async function requirementDetail(user: SessionUser, id: string) {
  const isAdmin = user.role === "admin";
  let r = isAdmin
    ? await sqlOne<any>(
        `select r.*, p.name as project_name, p.project_code
         from requirements r left join projects p on p.id = r.project_id
         where r.id = $1`,
        [id]
      )
    : await sqlOne<any>(
        `select r.*, p.name as project_name, p.project_code
         from requirements r left join projects p on p.id = r.project_id
         where r.id = $1 and r.org_id = $2`,
        [id, user.org_id]
      );
  if (!r) {
    r = isAdmin
      ? await sqlOne<any>(
          `select r.*, p.name as project_name, p.project_code
           from requirements r left join projects p on p.id = r.project_id
           where r.requirement_code = $1`,
          [id]
        )
      : await sqlOne<any>(
          `select r.*, p.name as project_name, p.project_code
           from requirements r left join projects p on p.id = r.project_id
           where r.requirement_code = $1 and r.org_id = $2`,
          [id, user.org_id]
        );
  }
  if (!r) fail(404, "Requirement not found or not accessible");

  const items = await sql<any>(
    `select rli.*, rfq.id as active_rfq_id, rfq.rfq_number as active_rfq_number, rfq.title as active_rfq_title
     from requirement_line_items rli
     left join rfq_line_items rfi on rfi.requirement_line_item_id = rli.id
     left join rfqs rfq on rfq.id = rfi.rfq_id
     where rli.requirement_id = $1
     order by rli.id`,
    [r.id]
  );

  let rfq = await sqlOne<any>(
    `select id, rfq_number, status from rfqs where requirement_id = $1 order by created_at desc limit 1`,
    [r.id]
  );
  if (!rfq && items.length > 0) {
    rfq = await ensureRfqForRequirement(r, items);
  }
  const quotesCountRow = rfq
    ? await sqlOne<any>(`select count(*)::int as c from quotes where rfq_id = $1`, [rfq.id])
    : null;
  const invitations = rfq
    ? await sql<any>(
        `select i.id as invitation_id, i.status, i.created_at, i.updated_at,
                v.id as vendor_id, v.name as vendor_name, v.town, v.phone, v.is_verified
         from rfq_vendor_invitations i
         join vendors v on v.id = i.vendor_id
         where i.rfq_id = $1
         order by i.updated_at desc`,
        [rfq.id]
      )
    : [];

  return json({
    id: r.id,
    requirement_code: r.requirement_code || r.id,
    title: r.title,
    source: r.source,
    external_id: r.external_id,
    status: rfq && r.status === "submitted" ? "rfq_created" : r.status,
    project_id: r.project_id,
    project_name: r.project_name || "Unassigned Project",
    project_code: r.project_code || "",
    delivery_address: r.delivery_address,
    delivery_date: iso(r.delivery_date),
    created_at: iso(r.created_at),
    rfq_id: rfq?.id || null,
    rfq_number: rfq?.rfq_number || null,
    rfq_status: rfq?.status || null,
    quotes_count: num(quotesCountRow?.c),
    vendor_form_path: rfq ? `/quote/${rfq.id}` : `/quote/${r.id}`,
    invited_vendors: rfq
      ? invitations.map((inv) => ({
          invitation_id: inv.invitation_id,
          vendor_id: inv.vendor_id,
          vendor_name: inv.vendor_name,
          town: inv.town,
          phone: inv.phone,
          is_verified: Boolean(inv.is_verified),
          status: inv.status,
          invited_at: iso(inv.created_at),
          updated_at: iso(inv.updated_at),
          signed_path: `/quote/${rfq.id}?t=${encodeURIComponent(signVendorInviteToken(rfq.id, inv.vendor_id))}`,
        }))
      : [],
    items: items.map((it) => ({
      id: it.id,
      material_id: it.material_id,
      material_name: it.material_name,
      subcategory_name: it.subcategory_name,
      quantity: num(it.quantity),
      unit: it.unit,
      target_price_paise: it.target_price_paise === null ? null : num(it.target_price_paise),
      spec_notes: it.spec_notes,
      active_rfq_id: it.active_rfq_id || rfq?.id || null,
      active_rfq_number: it.active_rfq_number || rfq?.rfq_number || null,
      active_rfq_title: it.active_rfq_title || null,
      is_in_active_rfq: Boolean(it.active_rfq_id || rfq?.id),
    })),
  });
}

async function matchVendors(user: SessionUser, requirementId: string, body: any) {
  let requirement = await sqlOne<any>(
    `select id from requirements where id = $1 and org_id = $2`,
    [requirementId, user.org_id]
  );
  if (!requirement) {
    requirement = await sqlOne<any>(
      `select id from requirements where requirement_code = $1 and org_id = $2`,
      [requirementId, user.org_id]
    );
  }
  if (!requirement) fail(404, "Requirement not found or access denied");

  const lineItemIds: string[] = Array.isArray(body.line_item_ids) ? body.line_item_ids : [];
  if (lineItemIds.length === 0) fail(400, "At least one line item ID must be provided for matching");

  const params: any[] = [requirement.id];
  const placeholders = inClause(lineItemIds, params);
  const items = await sql<any>(
    `select * from requirement_line_items where requirement_id = $1 and id in (${placeholders})`,
    params
  );
  if (items.length !== lineItemIds.length) fail(400, "One or more line items were not found in this requirement");

  const subcats = new Set<string>();
  const keywords = new Set<string>();
  for (const item of items) {
    if (item.subcategory_name && item.subcategory_name !== "General") subcats.add(String(item.subcategory_name).trim());
    for (const w of String(item.material_name || "").match(/[a-zA-Z0-9]+/g) || []) {
      if (w.length >= 4 && !["unit", "standard", "grade", "with", "from", "size", "type"].includes(w.toLowerCase())) {
        keywords.add(w.toLowerCase());
      }
    }
  }

  const matched = new Map<string, { vendor: any; types: string[]; explanations: string[] }>();
  const add = (vendor: any, type: string, explanation: string) => {
    const existing = matched.get(vendor.id);
    if (!existing) matched.set(vendor.id, { vendor, types: [type], explanations: [explanation] });
    else {
      if (!existing.types.includes(type)) existing.types.push(type);
      if (!existing.explanations.includes(explanation)) existing.explanations.push(explanation);
    }
  };

  for (const subcat of subcats) {
    const rows = await sql<any>(
      `select v.* from vendors v join vendor_categories vc on vc.vendor_id = v.id
       where lower(vc.subcategory_name) = lower($1)`,
      [subcat]
    );
    for (const v of rows) add(v, "subcategory_match", `Matches catalogue subcategory '${subcat}'`);

    const aliasRows = await sql<any>(
      `select v.* from vendors v join vendor_aliases a on a.vendor_id = v.id
       where lower(a.subcategory_name) = lower($1) or lower(a.alias_target) like lower($2)`,
      [subcat, `%${subcat}%`]
    );
    for (const v of aliasRows) add(v, "alias_match", `Cross-referenced via alias '${subcat}'`);
  }

  const kwList = Array.from(keywords).slice(0, 5);
  if (kwList.length > 0) {
    const params2: any[] = [];
    const conditions = kwList.map((kw) => {
      params2.push(`%${kw}%`);
      return `v.products_summary ilike $${params2.length}`;
    });
    const rows = await sql<any>(`select v.* from vendors v where ${conditions.join(" or ")}`, params2);
    for (const v of rows) {
      const hits = kwList.filter((kw) => String(v.products_summary || "").toLowerCase().includes(kw));
      if (hits.length > 0) add(v, "keyword_candidate", `Products summary mentions: ${hits.join(", ")}`);
    }
  }

  const rank = (item: { vendor: any; types: string[] }) => {
    let s = 0;
    if (item.types.includes("subcategory_match")) s += 10;
    if (item.types.includes("alias_match")) s += 5;
    if (item.types.includes("keyword_candidate")) s += 2;
    if (item.vendor.is_verified) s += 1;
    return -s;
  };

  const vendors = Array.from(matched.values())
    .sort(rank)
    .map((item) => ({
      vendor_id: item.vendor.id,
      name: item.vendor.name,
      town: item.vendor.town,
      district: item.vendor.district,
      state: item.vendor.state,
      pincode: item.vendor.pincode,
      verification_status: item.vendor.verification_status,
      is_verified: item.vendor.is_verified,
      products_summary: item.vendor.products_summary,
      match_type: item.types[0],
      match_types: item.types,
      match_explanation: item.explanations.join("; "),
      phone_masked: item.vendor.is_verified
        ? item.vendor.phone
        : String(item.vendor.phone || "").slice(0, 4) + "******",
    }));

  return json({
    requirement_id: requirement.id,
    line_item_ids: lineItemIds,
    matched_count: vendors.length,
    vendors,
  });
}

/* ------------------------------- RFQs ------------------------------ */

async function listRfqs(user: SessionUser) {
  let rows: any[] = [];
  let myVendorId: string | null = null;
  if (isVendor(user)) {
    const myVendor = await resolveVendorForUser(user);
    myVendorId = myVendor.id;
    rows = await sql<any>(
      `select r.*,
              req.requirement_code,
              p.name as project_name,
              inv.status as my_invitation_status,
              (select count(*)::int from rfq_line_items x where x.rfq_id = r.id) as line_items_count,
              (select count(*)::int from rfq_vendor_invitations x where x.rfq_id = r.id) as invites_count,
              (select count(*)::int from quotes x where x.rfq_id = r.id) as quotes_count
       from rfqs r
       left join requirements req on req.id = r.requirement_id
       left join projects p on p.id = req.project_id
       left join rfq_vendor_invitations inv on inv.rfq_id = r.id and inv.vendor_id = $1
       where r.status in ('issued','active','submitted','open')
       order by (case when inv.id is not null then 0 else 1 end), r.created_at desc`,
      [myVendorId]
    );
  } else if (user.role === "admin") {
    rows = await sql<any>(
      `select r.*, req.requirement_code, p.name as project_name,
              (select count(*)::int from rfq_line_items x where x.rfq_id = r.id) as line_items_count,
              (select count(*)::int from rfq_vendor_invitations x where x.rfq_id = r.id) as invites_count,
              (select count(*)::int from quotes x where x.rfq_id = r.id) as quotes_count
       from rfqs r left join requirements req on req.id = r.requirement_id
       left join projects p on p.id = req.project_id
       order by r.created_at desc`
    );
  } else {
    rows = await sql<any>(
      `select r.*, req.requirement_code, p.name as project_name,
              (select count(*)::int from rfq_line_items x where x.rfq_id = r.id) as line_items_count,
              (select count(*)::int from rfq_vendor_invitations x where x.rfq_id = r.id) as invites_count,
              (select count(*)::int from quotes x where x.rfq_id = r.id) as quotes_count
       from rfqs r left join requirements req on req.id = r.requirement_id
       left join projects p on p.id = req.project_id
       where r.org_id = $1
       order by r.created_at desc`,
      [user.org_id]
    );
  }

  return json(
    rows.map((r) => ({
      id: r.id,
      rfq_number: r.rfq_number,
      title: r.title || `RFQ ${r.rfq_number}`,
      requirement_id: r.requirement_id,
      requirement_code: r.requirement_code || null,
      project_name: r.project_name || null,
      status: r.status,
      invitation_status: r.my_invitation_status || null,
      vendor_form_path: myVendorId
        ? `/quote/${r.id}?t=${encodeURIComponent(signVendorInviteToken(r.id, myVendorId))}`
        : `/quote/${r.id}`,
      line_items_count: num(r.line_items_count),
      invites_count: num(r.invites_count),
      quotes_count: num(r.quotes_count),
      submission_deadline: iso(r.submission_deadline),
      delivery_address: r.delivery_address,
      created_at: iso(r.created_at),
    }))
  );
}

async function rfqDetail(user: SessionUser, id: string) {
  let rfq = await sqlOne<any>(`select * from rfqs where id = $1`, [id]);
  if (!rfq) rfq = await sqlOne<any>(`select * from rfqs where rfq_number = $1`, [id]);
  if (!rfq) fail(404, "RFQ not found or access denied");
  if (!isVendor(user) && user.role !== "admin" && rfq.org_id !== user.org_id) {
    fail(404, "RFQ not found or access denied");
  }

  const req = await sqlOne<any>(
    `select r.*, p.name as project_name, p.project_code
     from requirements r left join projects p on p.id = r.project_id
     where r.id = $1`,
    [rfq.requirement_id]
  );

  const items = await sql<any>(
    `select rfi.id as rfq_line_item_id, rli.*
     from rfq_line_items rfi join requirement_line_items rli on rli.id = rfi.requirement_line_item_id
     where rfi.rfq_id = $1`,
    [rfq.id]
  );

  const invitations = await sql<any>(
    `select i.id as invitation_id, i.status, i.created_at, v.id as vendor_id, v.name as vendor_name,
            v.town, v.is_verified
     from rfq_vendor_invitations i join vendors v on v.id = i.vendor_id
     where i.rfq_id = $1`,
    [rfq.id]
  );

  const quotesCount = await sqlOne<any>(`select count(*)::int as c from quotes where rfq_id = $1`, [rfq.id]);

  const formatted = items.map((it) => ({
    rfq_line_item_id: it.rfq_line_item_id,
    requirement_line_item_id: it.id,
    material_id: it.material_id,
    material_name: it.material_name,
    subcategory_name: it.subcategory_name,
    quantity: num(it.quantity),
    unit: it.unit,
    target_price_paise: it.target_price_paise === null ? null : num(it.target_price_paise),
    spec_notes: it.spec_notes,
  }));

  return json({
    id: rfq.id,
    rfq_number: rfq.rfq_number,
    title: rfq.title || `RFQ ${rfq.rfq_number}`,
    status: rfq.status,
    requirement_id: rfq.requirement_id,
    requirement_code: req?.requirement_code || null,
    project_name: req?.project_name || null,
    project_code: req?.project_code || null,
    submission_deadline: iso(rfq.submission_deadline),
    delivery_address: rfq.delivery_address || req?.delivery_address || null,
    instructions: rfq.instructions,
    created_at: iso(rfq.created_at),
    line_items: formatted,
    items: formatted,
    invited_vendors: invitations.map((i) => ({
      invitation_id: i.invitation_id,
      vendor_id: i.vendor_id,
      vendor_name: i.vendor_name,
      town: i.town,
      is_verified: i.is_verified,
      status: i.status,
      invited_at: iso(i.created_at),
    })),
    invites_count: invitations.length,
    line_items_count: formatted.length,
    quotes_count: num(quotesCount?.c),
  });
}

async function createRfq(user: SessionUser, body: any) {
  let requirement = await sqlOne<any>(
    `select * from requirements where id = $1 and org_id = $2`,
    [String(body.requirement_id || ""), user.org_id]
  );
  if (!requirement) {
    requirement = await sqlOne<any>(
      `select * from requirements where requirement_code = $1 and org_id = $2`,
      [String(body.requirement_id || ""), user.org_id]
    );
  }
  if (!requirement) fail(404, "Requirement not found or access denied");

  let lineItems: any[] = [];
  if (Array.isArray(body.line_item_ids) && body.line_item_ids.length > 0) {
    const params: any[] = [requirement.id];
    const placeholders = inClause(body.line_item_ids, params);
    lineItems = await sql<any>(
      `select * from requirement_line_items where requirement_id = $1 and id in (${placeholders})`,
      params
    );
    if (lineItems.length !== body.line_item_ids.length) {
      fail(400, "One or more selected line items were not found in this requirement");
    }
  } else {
    lineItems = await sql<any>(
      `select * from requirement_line_items where requirement_id = $1`,
      [requirement.id]
    );
    if (lineItems.length === 0) fail(400, "Requirement contains no line items to create an RFQ");
  }

  const ids = lineItems.map((it) => it.id);
  const claimParams: any[] = [];
  const claimPlaceholders = inClause(ids, claimParams);
  const conflicts = await sql<any>(
    `select c.requirement_line_item_id, r.rfq_number
     from active_rfq_line_item_claims c join rfqs r on r.id = c.rfq_id
     where c.requirement_line_item_id in (${claimPlaceholders})`,
    claimParams
  );
  if (conflicts.length > 0) {
    fail(
      400,
      `Cannot create RFQ: One or more selected materials already have an active open RFQ: ${conflicts
        .map((c) => `${c.requirement_line_item_id} in ${c.rfq_number}`)
        .join("; ")}`
    );
  }

  const title =
    body.title && String(body.title).trim()
      ? String(body.title).trim()
      : lineItems.length > 1
      ? `RFQ for ${lineItems[0].material_name} (+${lineItems.length - 1} items)`
      : `RFQ for ${lineItems[0].material_name}`;
  const deliveryAddress =
    body.delivery_address && String(body.delivery_address).trim()
      ? String(body.delivery_address).trim()
      : requirement.delivery_address;
  const deadline = body.submission_deadline ? String(body.submission_deadline) : null;

  let rfq: any = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const rfqNumber = await nextSequential(yearPrefix("RFQ-NGL"), "rfqs", "rfq_number");
    try {
      rfq = await sqlOne<any>(
        `insert into rfqs (id, org_id, requirement_id, rfq_number, title, status, submission_deadline, delivery_address, instructions, created_at, updated_at)
         values ($1, $2, $3, $4, $5, 'open', $6, $7, $8, now(), now())
         returning *`,
        [
          newId("rfq"),
          user.org_id,
          requirement.id,
          rfqNumber,
          title,
          deadline,
          deliveryAddress,
          body.instructions ? String(body.instructions).trim() : null,
        ]
      );
      break;
    } catch (error: any) {
      if (attempt === 4) throw error;
    }
  }

  for (const item of lineItems) {
    await sql(
      `insert into rfq_line_items (id, rfq_id, requirement_line_item_id) values ($1, $2, $3)`,
      [newId("rli"), rfq.id, item.id]
    );
    await sql(
      `insert into active_rfq_line_item_claims (requirement_line_item_id, rfq_id, created_at) values ($1, $2, now())`,
      [item.id, rfq.id]
    );
  }

  const invited: string[] = Array.isArray(body.vendor_ids) ? Array.from(new Set(body.vendor_ids)) : [];
  for (const vendorId of invited) {
    const exists = await sqlOne<any>(`select id from vendors where id = $1`, [vendorId]);
    if (exists) {
      await sql(
        `insert into rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at)
         values ($1, $2, $3, 'invited', now(), now())`,
        [newId("rvi"), rfq.id, vendorId]
      );
    }
  }

  await sql(`update requirements set status = 'rfq_created', updated_at = now() where id = $1`, [requirement.id]);
  await audit("RFQ_CREATED", "rfq", rfq.id, {
    orgId: user.org_id,
    userId: user.id,
    details: { rfq_number: rfq.rfq_number, line_items_count: lineItems.length, invited_vendors_count: invited.length },
  });

  return json({
    status: "success",
    rfq_id: rfq.id,
    rfq_number: rfq.rfq_number,
    title: rfq.title,
    line_items_count: lineItems.length,
    invited_vendors_count: invited.length,
    submission_deadline: iso(rfq.submission_deadline),
  });
}

async function inviteVendorsForRfq(user: SessionUser, rfqId: string, body: any) {
  let rfq = await sqlOne<any>(`select * from rfqs where id = $1 or rfq_number = $1`, [rfqId]);
  if (!rfq) {
    const reqRow = await sqlOne<any>(`select * from requirements where id = $1 or requirement_code = $1`, [rfqId]);
    if (reqRow) {
      const reqItems = await sql<any>(`select * from requirement_line_items where requirement_id = $1`, [reqRow.id]);
      rfq = await ensureRfqForRequirement(reqRow, reqItems);
    }
  }
  if (!rfq) fail(404, "RFQ not found");
  if (user.role !== "admin" && rfq.org_id !== user.org_id) {
    fail(403, "Access denied to invite vendors for this RFQ");
  }

  let vendorIds: string[] = Array.isArray(body.vendor_ids)
    ? Array.from(new Set(body.vendor_ids.map((x: any) => String(x).trim()).filter(Boolean)))
    : [];

  if (vendorIds.length === 0 && body.auto_match !== false) {
    const lineItems = await sql<any>(
      `select rli.subcategory_name, rli.material_name
       from rfq_line_items rfi
       join requirement_line_items rli on rli.id = rfi.requirement_line_item_id
       where rfi.rfq_id = $1`,
      [rfq.id]
    );
    const subcats = lineItems.map((it) => String(it.subcategory_name || "").trim()).filter((s) => s && s !== "General");
    if (subcats.length > 0) {
      const p: any[] = [];
      const ph = inClause(subcats.map((s) => s.toLowerCase()), p);
      const matched = await sql<any>(
        `select distinct v.id, v.is_verified from vendors v
         left join vendor_categories vc on vc.vendor_id = v.id
         where lower(vc.subcategory_name) in (${ph})
         order by v.is_verified desc, v.id asc limit 8`,
        p
      );
      vendorIds = matched.map((v) => v.id);
    }
    if (vendorIds.length === 0) {
      const fallback = await sql<any>(
        `select id from vendors order by is_verified desc, id asc limit 5`
      );
      vendorIds = fallback.map((v) => v.id);
    }
  }

  for (const vid of vendorIds) {
    const exists = await sqlOne<any>(`select id from vendors where id = $1`, [vid]);
    if (!exists) continue;
    await sql(
      `insert into rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at)
       values ($1, $2, $3, 'invited', now(), now())
       on conflict (rfq_id, vendor_id) do nothing`,
      [newId("rvi"), rfq.id, vid]
    );
  }

  const invitations = await sql<any>(
    `select i.id as invitation_id, i.status, i.created_at, i.updated_at,
            v.id as vendor_id, v.name as vendor_name, v.town, v.phone, v.is_verified
     from rfq_vendor_invitations i
     join vendors v on v.id = i.vendor_id
     where i.rfq_id = $1
     order by i.updated_at desc`,
    [rfq.id]
  );

  await audit("RFQ_VENDOR_LINKS_GENERATED", "rfq", rfq.id, {
    orgId: rfq.org_id,
    userId: user.id,
    details: { invited_count: invitations.length },
  });

  return json({
    rfq_id: rfq.id,
    rfq_number: rfq.rfq_number,
    invited_vendors: invitations.map((inv) => ({
      invitation_id: inv.invitation_id,
      vendor_id: inv.vendor_id,
      vendor_name: inv.vendor_name,
      town: inv.town,
      phone: inv.phone,
      is_verified: Boolean(inv.is_verified),
      status: inv.status,
      invited_at: iso(inv.created_at),
      updated_at: iso(inv.updated_at),
      signed_path: `/quote/${rfq.id}?t=${encodeURIComponent(signVendorInviteToken(rfq.id, inv.vendor_id))}`,
    })),
  });
}

/* ------------------------------ Quotes ----------------------------- */

async function publicQuoteForm(id: string, reqUrl?: string) {
  let rfq = await sqlOne<any>(`select * from rfqs where id = $1`, [id]);
  if (!rfq) rfq = await sqlOne<any>(`select * from rfqs where rfq_number = $1`, [id]);

  let req: any = null;
  if (!rfq) {
    req = await sqlOne<any>(`select * from requirements where id = $1`, [id]);
    if (!req) req = await sqlOne<any>(`select * from requirements where requirement_code = $1`, [id]);
    if (!req) fail(404, "Vendor quote form not found");
    const reqItems = await sql<any>(`select * from requirement_line_items where requirement_id = $1 order by id`, [req.id]);
    rfq = await ensureRfqForRequirement(req, reqItems);
    if (!rfq) fail(400, "This requirement has no material items to quote.");
  } else {
    req = await sqlOne<any>(`select * from requirements where id = $1`, [rfq.requirement_id]);
  }

  let invitedVendor: any = null;
  let tokenError: string | null = null;
  let prefillRates: Record<string, { unit_price_inr: number; tax_rate_bps: number; source_quote: string }> = {};
  let lastPaymentTerms: string | null = null;
  let lastDeliveryPaise = 0;

  if (reqUrl) {
    const tokenParam = new URL(reqUrl).searchParams.get("t");
    if (tokenParam) {
      const verified = verifyVendorInviteToken(tokenParam, rfq.id);
      if (verified) {
        const vRow = await sqlOne<any>(`select * from vendors where id = $1`, [verified.vendor_id]);
        if (vRow) {
          invitedVendor = {
            id: vRow.id,
            name: vRow.name,
            town: vRow.town,
            phone: vRow.phone,
            contact_person: vRow.contact_person || vRow.name,
            is_verified: Boolean(vRow.is_verified),
            locked: true,
          };

          await sql(
            `insert into rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at)
             values ($1, $2, $3, 'viewed', now(), now())
             on conflict (rfq_id, vendor_id) do update
             set status = case when rfq_vendor_invitations.status = 'invited' then 'viewed' else rfq_vendor_invitations.status end,
                 updated_at = now()`,
            [newId("rvi"), rfq.id, vRow.id]
          );

          await audit("RFQ_VENDOR_LINK_OPENED", "rfq", rfq.id, {
            orgId: rfq.org_id,
            details: { vendor_id: vRow.id, vendor_name: vRow.name },
          });

          const lastQuote = await sqlOne<any>(
            `select id, payment_terms, delivery_paise from quotes where vendor_id = $1 order by created_at desc limit 1`,
            [vRow.id]
          );
          if (lastQuote) {
            lastPaymentTerms = lastQuote.payment_terms || null;
            lastDeliveryPaise = num(lastQuote.delivery_paise);
          }

          const pastLines = await sql<any>(
            `select qli.material_name, qli.unit_price_paise, qli.tax_rate_bps, q.quote_number
             from quote_line_items qli
             join quotes q on q.id = qli.quote_id
             where q.vendor_id = $1 and qli.unit_price_paise > 0
             order by q.created_at desc
             limit 60`,
            [vRow.id]
          );
          for (const pl of pastLines) {
            const key = String(pl.material_name || "").trim().toLowerCase();
            if (key && !prefillRates[key]) {
              prefillRates[key] = {
                unit_price_inr: Number((num(pl.unit_price_paise) / 100).toFixed(2)),
                tax_rate_bps: num(pl.tax_rate_bps) || 1800,
                source_quote: pl.quote_number,
              };
            }
          }
        }
      } else {
        tokenError = "Vendor invitation link signature could not be verified or has expired. You can still select your store below.";
      }
    }
  }

  const project = req?.project_id
    ? await sqlOne<any>(`select id, name, project_code, town from projects where id = $1`, [req.project_id])
    : null;
  const org = rfq.org_id
    ? await sqlOne<any>(`select name from organizations where id = $1`, [rfq.org_id])
    : null;

  const items = await sql<any>(
    `select rfi.id as rfq_line_item_id, rli.*
     from rfq_line_items rfi
     join requirement_line_items rli on rli.id = rfi.requirement_line_item_id
     where rfi.rfq_id = $1
     order by rli.id`,
    [rfq.id]
  );

  const quotesCount = await sqlOne<any>(`select count(*)::int as c from quotes where rfq_id = $1`, [rfq.id]);
  const vendorsList = await sql<any>(
    `select id, name, town, phone, contact_person, is_verified from vendors order by is_verified desc, name asc limit 100`
  );

  return json({
    rfq_id: rfq.id,
    rfq_number: rfq.rfq_number,
    title: rfq.title || req?.title || `RFQ ${rfq.rfq_number}`,
    status: rfq.status,
    requirement_id: req?.id || rfq.requirement_id,
    requirement_code: req?.requirement_code || rfq.requirement_id,
    project_name: project?.name || "Direct Requirement",
    project_code: project?.project_code || "",
    builder_org_name: org?.name || "NanjilBuilds Builder",
    submission_deadline: iso(rfq.submission_deadline),
    delivery_address: rfq.delivery_address || req?.delivery_address || "",
    instructions: rfq.instructions || "Please submit unit rates, GST %, and delivery timeline.",
    existing_quotes_count: num(quotesCount?.c),
    invited_vendor: invitedVendor,
    token_warning: tokenError,
    last_payment_terms: lastPaymentTerms,
    last_delivery_inr: Number((lastDeliveryPaise / 100).toFixed(2)),
    line_items: items.map((it) => {
      const prefill = prefillRates[String(it.material_name || "").trim().toLowerCase()] || null;
      return {
        rfq_line_item_id: it.rfq_line_item_id,
        requirement_line_item_id: it.id,
        material_id: it.material_id,
        material_name: it.material_name,
        subcategory_name: it.subcategory_name || "General",
        quantity: num(it.quantity),
        unit: it.unit,
        spec_notes: it.spec_notes,
        prefill_unit_price_inr: prefill?.unit_price_inr ?? null,
        prefill_tax_rate_bps: prefill?.tax_rate_bps ?? null,
        prefill_source_quote: prefill?.source_quote ?? null,
      };
    }),
    vendors: vendorsList.map((v) => ({
      id: v.id,
      name: v.name,
      town: v.town,
      phone: v.phone,
      contact_person: v.contact_person,
      is_verified: Boolean(v.is_verified),
    })),
  });
}

async function submitQuote(body: any) {
  const ref = String(body.rfq_id || "").trim();
  let rfq = await sqlOne<any>(`select * from rfqs where id = $1`, [ref]);
  if (!rfq) rfq = await sqlOne<any>(`select * from rfqs where rfq_number = $1`, [ref]);
  if (!rfq) {
    let req = await sqlOne<any>(`select * from requirements where id = $1 or requirement_code = $1`, [ref]);
    if (req) {
      const reqItems = await sql<any>(`select * from requirement_line_items where requirement_id = $1`, [req.id]);
      rfq = await ensureRfqForRequirement(req, reqItems);
    }
  }
  if (!rfq) fail(404, "RFQ not found");

  let vendor: any = null;
  if (body.invite_token) {
    const verified = verifyVendorInviteToken(String(body.invite_token), rfq.id);
    if (!verified) fail(403, "Invalid or expired vendor invitation signature.");
    vendor = await sqlOne<any>(`select * from vendors where id = $1`, [verified.vendor_id]);
    if (!vendor) fail(404, "Invited vendor record not found");
  }
  if (!vendor && body.vendor_id && body.vendor_id !== "custom") {
    vendor = await sqlOne<any>(`select * from vendors where id = $1`, [String(body.vendor_id)]);
    if (!vendor) {
      vendor = await sqlOne<any>(`select * from vendors where name ilike $1`, [`%${String(body.vendor_id)}%`]);
    }
  }
  if (!vendor && body.vendor_name && String(body.vendor_name).trim()) {
    const vName = String(body.vendor_name).trim();
    const vPhone = String(body.vendor_phone || "0000000000").trim();
    const vTown = String(body.vendor_town || "Nagercoil").trim() || "Nagercoil";
    const vContact = String(body.vendor_contact_person || vName).trim();
    vendor = await sqlOne<any>(`select * from vendors where lower(name) = lower($1) limit 1`, [vName]);
    if (!vendor) {
      vendor = await sqlOne<any>(
        `insert into vendors (id, name, phone, contact_person, address, town, pincode, district, state, products_summary, is_verified, verification_status, whatsapp_opt_in, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, '629001', 'Kanyakumari', 'Tamil Nadu', 'Direct RFQ Form Submission', false, 'pending', false, now(), now())
         returning *`,
        [newId("vnd"), vName, vPhone, vContact, `${vTown}, Kanyakumari District`, vTown]
      );
    }
  }
  if (!vendor) fail(400, "Please choose your store from the directory or enter your business name.");

  const lines = Array.isArray(body.items) ? body.items : [];
  if (lines.length === 0) fail(400, "At least one quote line item is required");

  const countRow = await sqlOne<any>(`select count(*)::int as c from quotes`);
  const quoteNumber = `QTE-NGL-${new Date().getFullYear()}-${String(num(countRow?.c) + 1).padStart(4, "0")}`;

  let subtotal = 0;
  let tax = 0;
  let pricedCount = 0;
  const calculated = lines.map((item: any) => {
    const quantity = Math.trunc(num(item.quantity));
    if (quantity <= 0) fail(400, `Quantity for ${item.material_name || "item"} must be greater than zero.`);
    const unitPrice =
      item.unit_price_paise !== undefined && item.unit_price_paise !== null
        ? Math.trunc(num(item.unit_price_paise))
        : Math.round(num(item.unit_price_inr) * 100);
    if (unitPrice > 0) pricedCount++;
    const bps = Math.trunc(num(item.tax_rate_bps));
    const lineSubtotal = quantity * unitPrice;
    const lineTax = Math.floor((lineSubtotal * bps) / 10000);
    subtotal += lineSubtotal;
    tax += lineTax;
    return {
      material_name: String(item.material_name || "Material"),
      requirement_line_item_id: item.requirement_line_item_id || null,
      quantity,
      unit: String(item.unit || "Unit"),
      unit_price_paise: unitPrice,
      tax_rate_bps: bps,
      tax_basis_paise: lineSubtotal,
      tax_source: item.tax_source || "vendor_declared",
      tax_notes: item.tax_notes || null,
      tax_paise: lineTax,
      total_paise: lineSubtotal + lineTax,
    };
  });
  if (pricedCount === 0) fail(400, "Enter a unit rate greater than Rs. 0 for at least one material item.");

  const delivery =
    body.delivery_paise !== undefined && body.delivery_paise !== null
      ? Math.trunc(num(body.delivery_paise))
      : Math.round(num(body.delivery_inr) * 100);
  const total = subtotal + tax + delivery;

  const quote = await sqlOne<any>(
    `insert into quotes (id, rfq_id, vendor_id, quote_number, status, subtotal_paise, tax_paise, delivery_paise, total_paise, valid_until, payment_terms, notes, created_at, updated_at)
     values ($1, $2, $3, $4, 'submitted', $5, $6, $7, $8, $9, $10, $11, now(), now())
     returning *`,
    [
      newId("qte"),
      rfq.id,
      vendor.id,
      quoteNumber,
      subtotal,
      tax,
      delivery,
      total,
      body.valid_until ? String(body.valid_until) : null,
      body.payment_terms || "30 days net",
      body.notes || null,
    ]
  );

  for (const line of calculated) {
    await sql(
      `insert into quote_line_items
        (id, quote_id, requirement_line_item_id, material_name, quantity, unit, unit_price_paise, tax_rate_bps, tax_basis_paise, tax_source, tax_notes, tax_paise, total_paise)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        newId("qli"),
        quote.id,
        line.requirement_line_item_id,
        line.material_name,
        line.quantity,
        line.unit,
        line.unit_price_paise,
        line.tax_rate_bps,
        line.tax_basis_paise,
        line.tax_source,
        line.tax_notes,
        line.tax_paise,
        line.total_paise,
      ]
    );
  }

  await sql(
    `insert into rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at)
     values ($1, $2, $3, 'quoted', now(), now())
     on conflict (rfq_id, vendor_id) do update set status = 'quoted', updated_at = now()`,
    [newId("rvi"), rfq.id, vendor.id]
  );
  await sql(`update requirements set status = 'quoted', updated_at = now() where id = $1`, [rfq.requirement_id]);
  await audit("QUOTE_SUBMITTED", "quote", quote.id, { orgId: rfq.org_id, details: { total_paise: total, vendor_id: vendor.id } });

  return json({
    status: "success",
    id: quote.id,
    quote_id: quote.id,
    quote_number: quote.quote_number,
    subtotal_paise: subtotal,
    tax_paise: tax,
    delivery_paise: delivery,
    total_paise: total,
    total_inr: money(total),
    payment_terms: quote.payment_terms,
  });
}

async function compareQuotes(user: SessionUser, rfqId: string) {
  let rfq = await sqlOne<any>(`select * from rfqs where id = $1`, [rfqId]);
  if (!rfq) rfq = await sqlOne<any>(`select * from rfqs where rfq_number = $1`, [rfqId]);
  if (!rfq) fail(404, "RFQ not found");
  if (user.role !== "admin" && rfq.org_id !== user.org_id) fail(404, "RFQ not found");

  const quotes = await sql<any>(
    `select q.*, v.name as vendor_name, v.town as vendor_town, v.is_verified
     from quotes q left join vendors v on v.id = q.vendor_id
     where q.rfq_id = $1`,
    [rfq.id]
  );

  if (quotes.length === 0) {
    return json({ rfq_id: rfq.id, quotes_count: 0, comparison_matrix: [], recommendation: null });
  }

  const matrix: any[] = [];
  for (const q of quotes) {
    const lines = await sql<any>(`select * from quote_line_items where quote_id = $1`, [q.id]);
    const lineItems: Record<string, any> = {};
    for (const li of lines) {
      lineItems[li.material_name] = {
        unit_price_paise: num(li.unit_price_paise),
        unit_price_inr: money(li.unit_price_paise),
        tax_rate_percent: num(li.tax_rate_bps) / 100,
        total_paise: num(li.total_paise),
      };
    }
    matrix.push({
      quote_id: q.id,
      quote_number: q.quote_number,
      vendor_name: q.vendor_name || "Unknown",
      vendor_town: q.vendor_town || "",
      is_verified: Boolean(q.is_verified),
      subtotal_paise: num(q.subtotal_paise),
      tax_paise: num(q.tax_paise),
      delivery_paise: num(q.delivery_paise),
      total_paise: num(q.total_paise),
      total_inr: money(q.total_paise),
      payment_terms: q.payment_terms,
      line_items: lineItems,
    });
  }

  matrix.sort((a, b) => a.total_paise - b.total_paise);
  const best = matrix[0];

  return json({
    rfq_id: rfq.id,
    rfq_number: rfq.rfq_number,
    quotes_count: quotes.length,
    suppliers_quoted: matrix.map((q) => q.vendor_name),
    comparison_matrix: matrix,
    recommendation: {
      recommended_quote_id: best.quote_id,
      vendor_name: best.vendor_name,
      lowest_total_inr: best.total_inr,
      reason: "Lowest landed commercial price based on vendor-declared tax rates and local delivery.",
    },
  });
}

async function awardQuote(user: SessionUser, quoteId: string, body: any) {
  const quote = await sqlOne<any>(`select * from quotes where id = $1`, [quoteId]);
  if (!quote) fail(404, "Quote not found");

  const rfq = await sqlOne<any>(`select * from rfqs where id = $1`, [quote.rfq_id]);
  if (!rfq) fail(404, "RFQ not found");
  if (user.role !== "admin" && rfq.org_id !== user.org_id) {
    fail(404, "RFQ not found or not owned by user organization");
  }
  if (quote.status === "awarded") fail(400, "This quotation has already been awarded.");

  const requirement = await sqlOne<any>(`select * from requirements where id = $1`, [rfq.requirement_id]);
  if (!requirement) fail(404, "Linked requirement not found");
  const project = await sqlOne<any>(`select * from projects where id = $1`, [requirement.project_id]);

  const countRow = await sqlOne<any>(`select count(*)::int as c from purchase_orders`);
  const poNumber = `PO-NGL-${new Date().getFullYear()}-${String(num(countRow?.c) + 1).padStart(4, "0")}`;

  const poId = newId("po");
  const poPdfUrl = `/api/v1/procurement/purchase-orders/${poId}/pdf`;

  const po = await sqlOne<any>(
    `insert into purchase_orders
      (id, org_id, project_id, rfq_id, quote_id, vendor_id, po_number, status, subtotal_paise, tax_paise, delivery_paise, total_paise, delivery_date, delivery_address, payment_terms, notes, pdf_url, created_by, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'issued', $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, now(), now())
     returning *`,
    [
      poId,
      rfq.org_id,
      project?.id || requirement.project_id,
      rfq.id,
      quote.id,
      quote.vendor_id,
      poNumber,
      num(quote.subtotal_paise),
      num(quote.tax_paise),
      num(quote.delivery_paise),
      num(quote.total_paise),
      requirement.delivery_date,
      requirement.delivery_address,
      quote.payment_terms,
      body.notes || quote.notes || null,
      poPdfUrl,
      user.id,
    ]
  );

  const quoteLines = await sql<any>(`select * from quote_line_items where quote_id = $1`, [quote.id]);
  for (const li of quoteLines) {
    await sql(
      `insert into purchase_order_items
        (id, purchase_order_id, quote_line_item_id, material_name, quantity, unit, unit_price_paise, tax_rate_bps, tax_basis_paise, tax_source, tax_notes, tax_paise, total_paise)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        newId("poi"),
        po.id,
        li.id,
        li.material_name,
        li.quantity,
        li.unit,
        li.unit_price_paise,
        li.tax_rate_bps,
        li.tax_basis_paise,
        li.tax_source,
        li.tax_notes,
        li.tax_paise,
        li.total_paise,
      ]
    );
  }

  await sql(`update quotes set status = 'awarded', updated_at = now() where id = $1`, [quote.id]);
  await sql(`update rfqs set status = 'awarded', updated_at = now() where id = $1`, [rfq.id]);
  await sql(`update requirements set status = 'awarded', updated_at = now() where id = $1`, [requirement.id]);
  await audit("QUOTE_AWARDED_PO_ISSUED", "purchase_order", po.id, {
    orgId: user.org_id,
    userId: user.id,
    details: { po_number: po.po_number, total_paise: num(po.total_paise) },
  });

  return json({
    status: "success",
    po_id: po.id,
    po_number: po.po_number,
    vendor_id: po.vendor_id,
    pdf_url: po.pdf_url || poPdfUrl,
    total_paise: num(po.total_paise),
    total_inr: money(po.total_paise),
  });
}

async function listPurchaseOrders(user: SessionUser) {
  const isAdmin = user.role === "admin";
  let params: any[] = [];
  let whereSql = "";
  if (isAdmin) {
    whereSql = "";
  } else if (isVendor(user)) {
    const vendor = await resolveVendorForUser(user);
    params = [vendor.id];
    whereSql = "where po.vendor_id = $1";
  } else {
    params = [user.org_id];
    whereSql = "where po.org_id = $1";
  }
  const rows = await sql<any>(
    `select po.*, v.name as vendor_name, v.phone as vendor_phone, v.town as vendor_town,
            p.name as project_name, p.project_code,
            rfq.rfq_number, req.requirement_code, req.title as requirement_title
     from purchase_orders po
     left join vendors v on v.id = po.vendor_id
     left join projects p on p.id = po.project_id
     left join rfqs rfq on rfq.id = po.rfq_id
     left join requirements req on req.id = rfq.requirement_id
     ${whereSql}
     order by po.created_at desc`,
    params
  );
  return json(
    rows.map((po) => ({
      id: po.id,
      po_number: po.po_number,
      rfq_id: po.rfq_id,
      rfq_number: po.rfq_number || null,
      requirement_code: po.requirement_code || null,
      requirement_title: po.requirement_title || null,
      project_id: po.project_id,
      project_name: po.project_name || "Direct Order",
      project_code: po.project_code || "",
      vendor_name: po.vendor_name || "Unknown",
      vendor_phone: po.vendor_phone || "",
      vendor_town: po.vendor_town || "",
      status: po.status,
      pdf_url: po.pdf_url || `/api/v1/procurement/purchase-orders/${po.id}/pdf`,
      total_paise: num(po.total_paise),
      total_inr: money(po.total_paise),
      delivery_address: po.delivery_address,
      delivery_date: iso(po.delivery_date),
      created_at: iso(po.created_at),
    }))
  );
}

async function downloadPurchaseOrderPdf(user: SessionUser, poId: string) {
  const po = await sqlOne<any>(
    `select po.*, o.name as buyer_org_name,
            p.name as project_name, p.project_code,
            rfq.rfq_number, q.quote_number,
            v.name as vendor_name, v.contact_person as vendor_contact,
            v.phone as vendor_phone, v.town as vendor_town, v.address as vendor_address
     from purchase_orders po
     left join organizations o on o.id = po.org_id
     left join projects p on p.id = po.project_id
     left join rfqs rfq on rfq.id = po.rfq_id
     left join quotes q on q.id = po.quote_id
     left join vendors v on v.id = po.vendor_id
     where po.id = $1 or po.po_number = $1`,
    [poId]
  );
  if (!po) fail(404, "Purchase Order not found");

  if (user.role !== "admin") {
    if (isVendor(user)) {
      const myVendor = await resolveVendorForUser(user);
      if (po.vendor_id !== myVendor.id) fail(403, "Access denied to this Purchase Order");
    } else if (po.org_id !== user.org_id) {
      fail(403, "Access denied to this Purchase Order");
    }
  }

  const items = await sql<any>(
    `select * from purchase_order_items where purchase_order_id = $1 order by id`,
    [po.id]
  );

  const pdfBuffer = buildPurchaseOrderPdf({
    po_number: po.po_number,
    status: po.status,
    issued_date: (iso(po.created_at) || new Date().toISOString()).split("T")[0],
    delivery_date: po.delivery_date ? (iso(po.delivery_date) || "").split("T")[0] : null,
    delivery_address: po.delivery_address || "",
    payment_terms: po.payment_terms || "Immediate on delivery",
    notes: po.notes || null,
    buyer_org_name: po.buyer_org_name || "NanjilBuilds Builder",
    project_name: po.project_name || "Direct Project",
    project_code: po.project_code || null,
    rfq_number: po.rfq_number || null,
    quote_number: po.quote_number || null,
    vendor_name: po.vendor_name || "Supplier",
    vendor_contact: po.vendor_contact || null,
    vendor_phone: po.vendor_phone || null,
    vendor_town: po.vendor_town || null,
    vendor_address: po.vendor_address || null,
    subtotal_paise: num(po.subtotal_paise),
    tax_paise: num(po.tax_paise),
    delivery_paise: num(po.delivery_paise),
    total_paise: num(po.total_paise),
    items: items.map((it) => ({
      material_name: it.material_name,
      quantity: num(it.quantity),
      unit: it.unit,
      unit_price_paise: num(it.unit_price_paise),
      tax_rate_bps: num(it.tax_rate_bps),
      tax_paise: num(it.tax_paise),
      total_paise: num(it.total_paise),
    })),
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${po.po_number}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

async function updatePurchaseOrderStatus(user: SessionUser, poId: string, body: any) {
  const allowed = ["issued", "acknowledged", "part_delivered", "delivered", "cancelled"];
  const nextStatus = String(body.status || "").trim().toLowerCase();
  if (!allowed.includes(nextStatus)) {
    fail(400, `Invalid PO status. Must be one of: ${allowed.join(", ")}`);
  }
  const isAdmin = user.role === "admin";
  const po = isAdmin
    ? await sqlOne<any>(`select * from purchase_orders where id = $1 or po_number = $1`, [poId])
    : await sqlOne<any>(`select * from purchase_orders where (id = $1 or po_number = $1) and org_id = $2`, [poId, user.org_id]);
  if (!po) fail(404, "Purchase Order not found or not accessible");

  const updated = await sqlOne<any>(
    `update purchase_orders set status = $1, notes = coalesce($2, notes), updated_at = now() where id = $3 returning *`,
    [nextStatus, body.notes ? String(body.notes) : null, po.id]
  );
  await audit("PO_STATUS_UPDATED", "purchase_order", po.id, {
    orgId: user.org_id,
    userId: user.id,
    details: { po_number: po.po_number, status: nextStatus },
  });
  return json({ id: updated.id, po_number: updated.po_number, status: updated.status });
}

async function purchaseManagementSummary(user: SessionUser) {
  const isAdmin = user.role === "admin";
  const params: any[] = isAdmin ? [] : [user.org_id];
  const orgWhere = isAdmin ? "" : "where r.org_id = $1";
  const poWhere = isAdmin ? "" : "where po.org_id = $1";
  const projWhere = isAdmin ? "" : "where p.org_id = $1";

  const [projects, requirements, pos] = await Promise.all([
    sql<any>(
      `select p.*, (select count(*)::int from requirements r where r.project_id = p.id) as requirements_count,
              (select count(*)::int from purchase_orders po where po.project_id = p.id) as pos_count
       from projects p ${projWhere} order by p.created_at desc`,
      params
    ),
    sql<any>(
      `select r.*, p.name as project_name, p.project_code, o.name as org_name,
              (select count(*)::int from requirement_line_items rli where rli.requirement_id = r.id) as items_count,
              rfq.id as rfq_id, rfq.rfq_number, rfq.status as rfq_status,
              (select count(*)::int from quotes q where q.rfq_id = rfq.id) as quotes_count
       from requirements r
       left join projects p on p.id = r.project_id
       left join organizations o on o.id = r.org_id
       left join lateral (
         select id, rfq_number, status from rfqs where requirement_id = r.id order by created_at desc limit 1
       ) rfq on true
       ${orgWhere}
       order by r.created_at desc`,
      params
    ),
    sql<any>(
      `select po.*, v.name as vendor_name, v.town as vendor_town, v.phone as vendor_phone,
              p.name as project_name, p.project_code,
              rfq.rfq_number, req.id as requirement_id, req.requirement_code, req.title as requirement_title
       from purchase_orders po
       left join vendors v on v.id = po.vendor_id
       left join projects p on p.id = po.project_id
       left join rfqs rfq on rfq.id = po.rfq_id
       left join requirements req on req.id = rfq.requirement_id
       ${poWhere}
       order by po.created_at desc`,
      params
    ),
  ]);

  const rfqIds = requirements.map((r) => r.rfq_id).filter(Boolean);
  let quotesByRfq = new Map<string, any[]>();
  if (rfqIds.length > 0) {
    const qParams: any[] = [];
    const ph = inClause(rfqIds, qParams);
    const quoteRows = await sql<any>(
      `select q.id, q.rfq_id, q.quote_number, q.status, q.total_paise, q.payment_terms, q.created_at,
              v.name as vendor_name, v.town as vendor_town
       from quotes q
       left join vendors v on v.id = q.vendor_id
       where q.rfq_id in (${ph})
       order by q.total_paise asc`,
      qParams
    );
    for (const q of quoteRows) {
      const arr = quotesByRfq.get(q.rfq_id) || [];
      arr.push({
        id: q.id,
        quote_number: q.quote_number,
        status: q.status,
        vendor_name: q.vendor_name || "Vendor",
        vendor_town: q.vendor_town || "",
        total_paise: num(q.total_paise),
        total_inr: money(q.total_paise),
        payment_terms: q.payment_terms,
        created_at: iso(q.created_at),
      });
      quotesByRfq.set(q.rfq_id, arr);
    }
  }

  return json({
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      project_code: p.project_code,
      site_address: p.site_address,
      town: p.town,
      status: p.status,
      requirements_count: num(p.requirements_count),
      pos_count: num(p.pos_count),
    })),
    requirements: requirements.map((r) => ({
      id: r.id,
      requirement_code: r.requirement_code || r.id,
      project_id: r.project_id,
      project_name: r.project_name || "Direct Requirement",
      project_code: r.project_code || "",
      org_name: r.org_name || null,
      title: r.title,
      source: r.source,
      status: r.status,
      items_count: num(r.items_count),
      delivery_address: r.delivery_address,
      delivery_date: iso(r.delivery_date),
      created_at: iso(r.created_at),
      rfq_id: r.rfq_id || null,
      rfq_number: r.rfq_number || null,
      rfq_status: r.rfq_status || null,
      vendor_form_path: r.rfq_id ? `/quote/${r.rfq_id}` : `/quote/${r.id}`,
      quotes_count: num(r.quotes_count),
      quotes: r.rfq_id ? quotesByRfq.get(r.rfq_id) || [] : [],
    })),
    purchase_orders: pos.map((po) => ({
      id: po.id,
      po_number: po.po_number,
      rfq_id: po.rfq_id,
      rfq_number: po.rfq_number || null,
      requirement_id: po.requirement_id || null,
      requirement_code: po.requirement_code || null,
      requirement_title: po.requirement_title || null,
      project_id: po.project_id,
      project_name: po.project_name || "Direct Order",
      project_code: po.project_code || "",
      vendor_name: po.vendor_name || "Supplier",
      vendor_town: po.vendor_town || "",
      vendor_phone: po.vendor_phone || "",
      status: po.status,
      pdf_url: po.pdf_url || `/api/v1/procurement/purchase-orders/${po.id}/pdf`,
      total_paise: num(po.total_paise),
      total_inr: money(po.total_paise),
      delivery_address: po.delivery_address,
      delivery_date: iso(po.delivery_date),
      created_at: iso(po.created_at),
    })),
  });
}

async function builderMetrics(user: SessionUser) {
  const isAdmin = user.role === "admin";
  const p = isAdmin ? [] : [user.org_id];
  const f = isAdmin ? "" : "where org_id = $1";
  const fAnd = isAdmin ? "" : "and org_id = $1";
  const fAlias = isAdmin ? "" : "where r.org_id = $1";
  const [activeProjects, purchaseRequests, rfqsAwaiting, quotesReceived, comparisonPending, approvalsPending, posIssued, deliveriesPending, recentLogs, recentReqs] =
    await Promise.all([
      sqlOne<any>(`select count(*)::int c from projects where status = 'active' ${fAnd}`, p),
      sqlOne<any>(`select count(*)::int c from requirements ${f}`, p),
      sqlOne<any>(`select count(*)::int c from rfqs where status = 'open' ${fAnd}`, p),
      sqlOne<any>(`select count(*)::int c from quotes q join rfqs r on r.id = q.rfq_id ${fAlias}`, p),
      sqlOne<any>(`select count(*)::int c from rfqs r where r.status = 'open' ${isAdmin ? "" : "and r.org_id = $1"} and exists (select 1 from quotes q where q.rfq_id = r.id)`, p),
      sqlOne<any>(`select count(*)::int c from quotes q join rfqs r on r.id = q.rfq_id where q.status = 'submitted' ${isAdmin ? "" : "and r.org_id = $1"}`, p),
      sqlOne<any>(`select count(*)::int c from purchase_orders where status = 'issued' ${fAnd}`, p),
      sqlOne<any>(`select count(*)::int c from purchase_orders where status in ('issued','acknowledged','part_delivered') ${fAnd}`, p),
      sql<any>(`select id, action, entity_type, created_at from audit_logs ${isAdmin ? "" : "where user_id = $1"} order by created_at desc limit 6`, isAdmin ? [] : [user.id]),
      sql<any>(`select id, project_id, title, source, status, created_at from requirements ${f} order by created_at desc limit 5`, p),
    ]);

  return json({
    metrics: {
      active_projects: num(activeProjects?.c),
      purchase_requests: num(purchaseRequests?.c),
      rfqs_awaiting: num(rfqsAwaiting?.c),
      quotes_received: num(quotesReceived?.c),
      comparison_pending: num(comparisonPending?.c),
      approvals_pending: num(approvalsPending?.c),
      pos_issued: num(posIssued?.c),
      deliveries_pending: num(deliveriesPending?.c),
    },
    recent_requests: recentReqs.map((r) => ({
      id: r.id,
      project_id: r.project_id,
      title: r.title,
      source: r.source,
      status: r.status,
      items_count: 1,
      created_at: iso(r.created_at),
    })),
    recent_activity: recentLogs.map((l) => ({
      id: l.id,
      action: l.action,
      entity_type: l.entity_type,
      timestamp: iso(l.created_at),
    })),
  });
}

/* ------------------------------ Amal ------------------------------- */

async function amalIndent(user: SessionUser, body: any) {
  const externalId = String(body.external_indent_id || "").trim();
  const projectCode = String(body.project_code || "").trim();
  const title = String(body.title || "").trim();
  const siteAddress = String(body.site_address || "").trim();
  const items = Array.isArray(body.items) ? body.items : [];
  if (!externalId || !projectCode || !title || !siteAddress) fail(400, "All header fields are required.");

  const existing = await sqlOne<any>(
    `select id, requirement_code from requirements where external_id = $1 and source = 'amal' and org_id = $2`,
    [externalId, user.org_id]
  );
  if (existing) {
    return json({
      status: "success",
      requirement_id: existing.id,
      requirement_code: existing.requirement_code,
      duplicate: true,
    });
  }

  let project = await sqlOne<any>(
    `select id from projects where project_code = $1 and org_id = $2`,
    [projectCode, user.org_id]
  );
  if (!project) {
    project = await sqlOne<any>(`select id from projects where org_id = $1 and project_code = 'PRJ-DIRECT'`, [user.org_id]);
  }
  if (!project) {
    project = await sqlOne<any>(
      `insert into projects (id, org_id, name, project_code, site_address, town, pincode, budget_paise, status, created_at, updated_at)
       values ($1, $2, 'Direct Requisitions (No Project)', 'PRJ-DIRECT', $3, 'Nagercoil', '629001', 0, 'active', now(), now())
       returning id`,
      [newId("prj"), user.org_id, siteAddress || "Kanyakumari District"]
    );
  }

  const code = await nextSequential3(todayCode("REQ"), "requirements", "requirement_code");
  const requirement = await sqlOne<any>(
    `insert into requirements
      (id, requirement_code, org_id, project_id, title, source, external_id, status, delivery_address, delivery_date, created_by, created_at, updated_at)
     values ($1, $2, $3, $4, $5, 'amal', $6, 'submitted', $7, $8, $9, now(), now())
     returning *`,
    [
      newId("req"),
      code,
      user.org_id,
      project.id,
      title,
      externalId,
      siteAddress,
      body.delivery_date ? String(body.delivery_date) : null,
      user.id,
    ]
  );

  for (const item of items) {
    await sql(
      `insert into requirement_line_items
        (id, requirement_id, material_id, material_name, subcategory_name, quantity, unit, target_price_paise, spec_notes)
       values ($1, $2, null, $3, $4, $5, $6, null, $7)`,
      [
        newId("rli"),
        requirement.id,
        String(item.material_name || "Material"),
        String(item.category_hint || "General"),
        Math.trunc(num(item.quantity)) || 1,
        String(item.unit || "Unit"),
        item.spec ? String(item.spec) : null,
      ]
    );
  }

  await sql(
    `insert into amal_sync_logs (id, external_indent_id, requirement_id, status, payload, created_at, updated_at)
     values ($1, $2, $3, 'processed', $4, now(), now())`,
    [newId("aml"), externalId, requirement.id, JSON.stringify(body)]
  ).catch(() => undefined);

  await audit("AMAL_INDENT_INGESTED", "requirement", requirement.id, {
    orgId: user.org_id,
    userId: user.id,
    details: { external_indent_id: externalId },
  });

  return json({
    status: "success",
    requirement_id: requirement.id,
    requirement_code: requirement.requirement_code,
    items_count: items.length,
  });
}

/* ------------------------------- Admin ----------------------------- */

async function adminOverview(req: NextRequest) {
  const [materials, categories, subcategories, vendors, verified, rfqs, quotes, pos] = await Promise.all([
    sqlOne<any>(`select count(*)::int c from materials`),
    sqlOne<any>(`select count(*)::int c from material_categories`),
    sqlOne<any>(`select count(*)::int c from material_subcategories`),
    sqlOne<any>(`select count(*)::int c from vendors`),
    sqlOne<any>(`select count(*)::int c from vendors where is_verified = true`),
    sqlOne<any>(`select count(*)::int c from rfqs`),
    sqlOne<any>(`select count(*)::int c from quotes`),
    sqlOne<any>(`select count(*)::int c from purchase_orders`),
  ]);
  return json({
    catalogue: {
      materials: num(materials?.c),
      categories: num(categories?.c),
      subcategories: num(subcategories?.c),
    },
    vendors: {
      total_directory_records: num(vendors?.c),
      verified_records: num(verified?.c),
    },
    procurement: {
      rfqs: num(rfqs?.c),
      quotes: num(quotes?.c),
      purchase_orders: num(pos?.c),
    },
  });
}

async function adminAuditLogs() {
  const rows = await sql<any>(`select * from audit_logs order by created_at desc limit 200`);
  return json(
    rows.map((l) => ({
      id: l.id,
      action: l.action,
      entity_type: l.entity_type,
      entity_id: l.entity_id,
      details: l.details,
      created_at: iso(l.created_at),
    }))
  );
}

async function adminVendors(req: NextRequest) {
  const limit = Math.min(500, Math.max(1, parseInt(new URL(req.url).searchParams.get("limit") || "100", 10)));
  const rows = await sql<any>(`select * from vendors order by name limit $1`, [limit]);
  return json({
    vendors: rows.map((v) => ({
      id: v.id,
      name: v.name,
      town: v.town,
      phone: v.phone,
      is_verified: v.is_verified,
      verification_status: v.verification_status,
    })),
  });
}

async function adminBuilders() {
  const rows = await sql<any>(
    `select o.id as org_id, o.name as org_name, u.id, u.email, u.full_name, u.role,
            (select count(*)::int from projects p where p.org_id = o.id) as projects_count,
            (select count(*)::int from requirements r where r.org_id = o.id) as requirements_count
     from organizations o join users u on u.org_id = o.id
     where o.org_type = 'builder'
     order by o.name`
  );
  return json(
    rows.map((r) => ({
      id: r.id,
      org_id: r.org_id,
      full_name: r.full_name,
      email: r.email,
      role: r.role,
      projects_count: num(r.projects_count),
      requirements_count: num(r.requirements_count),
    }))
  );
}

async function toggleVerify(vendorId: string) {
  const v = await sqlOne<any>(`select id, is_verified from vendors where id = $1`, [vendorId]);
  if (!v) fail(404, "Vendor not found");
  const next = !v.is_verified;
  const updated = await sqlOne<any>(
    `update vendors set is_verified = $1, verification_status = $2, updated_at = now() where id = $3
     returning id, is_verified, verification_status`,
    [next, next ? "verified" : "unverified", vendorId]
  );
  await audit("VENDOR_VERIFICATION_TOGGLED", "vendor", vendorId, { details: { is_verified: next } });
  return json({ id: updated.id, is_verified: updated.is_verified, verification_status: updated.verification_status });
}

async function addMaterial(body: any) {
  const name = String(body.name || "").trim();
  const categoryId = String(body.category_id || "").trim();
  if (!name || !categoryId) fail(400, "Material name and category are required");

  const category = await sqlOne<any>(`select id, name from material_categories where id = $1`, [categoryId]);
  if (!category) fail(400, "Invalid category");

  let subcategory = await sqlOne<any>(
    `select id from material_subcategories where category_id = $1 order by id limit 1`,
    [categoryId]
  );
  if (!subcategory) {
    subcategory = await sqlOne<any>(
      `insert into material_subcategories (id, category_id, name, slug, created_at, updated_at)
       values ($1, $2, 'General', $3, now(), now()) returning id`,
      [newId("sub"), categoryId, `general-${Date.now()}`]
    );
  }

  const material = await sqlOne<any>(
    `insert into materials (id, category_id, subcategory_id, name, spec, unit, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, now(), now()) returning id, name`,
    [newId("mat"), categoryId, subcategory.id, name, body.spec ? String(body.spec) : null, body.unit || "Unit"]
  );
  return json({ id: material.id, name: material.name });
}

/* ---------------------------- Dispatcher --------------------------- */

async function dispatch(req: NextRequest, path: string[]) {
  const method = req.method.toUpperCase();
  const [p0, p1, p2, p3] = path;

  if (!dbConfigured()) {
    return json(
      {
        detail:
          "Server database is not configured. Add DATABASE_URL (your Neon Postgres connection string) to the deployment environment.",
      },
      503
    );
  }

  if (p0 === "vendors") {
    if (!p1) {
      if (method === "GET") return listVendors(req);
    }
    if (p1 === "me") {
      const user = await requireUser(req);
      if (!p2 && method === "GET") return getMyVendor(user);
      if (!p2 && (method === "PUT" || method === "PATCH")) return updateMyVendor(user, await req.json().catch(() => ({})));
      if (p2 === "quotes" && method === "GET") return listMyVendorQuotes(user);
    }
    if (p1 && !p2) {
      if (method === "GET") return getVendor(p1);
      if (method === "PUT" || method === "PATCH") return updateVendor(p1, await req.json().catch(() => ({})));
    }
    if (p1 && p2 === "claim" && method === "POST") {
      return claimVendor(p1, await req.json().catch(() => ({})));
    }
  }

  if (p0 === "catalogue" && p1 === "materials" && p2) {
    if (p3 === "vendors" && method === "GET") return materialVendors(p2);
    if (!p3 && method === "GET") return materialDetail(p2);
  }

  if (p0 === "projects") {
    const user = await requireUser(req);
    if (!p1) {
      if (method === "GET") return listProjects(user);
      if (method === "POST") return createProject(user, await req.json().catch(() => ({})));
    }
    if (p1) {
      if (method === "GET") return projectDetail(user, p1);
      if (method === "PATCH" || method === "PUT") return updateProject(user, p1, await req.json().catch(() => ({})));
    }
  }

  if (p0 === "procurement") {
    if (p1 === "builder" && p2 === "metrics" && method === "GET") {
      const user = await requireUser(req);
      requireBuilder(user);
      return builderMetrics(user);
    }

    if (p1 === "requirements") {
      if (!p2) {
        const user = await requireUser(req);
        if (method === "GET") return listRequirements(user, new URL(req.url).searchParams.get("project_id"));
        if (method === "POST") {
          requireBuilder(user);
          return createRequirement(user, await req.json().catch(() => ({})));
        }
      }
      if (p2 && p3 === "match-vendors" && method === "POST") {
        const user = await requireUser(req);
        return matchVendors(user, p2, await req.json().catch(() => ({})));
      }
      if (p2 && !p3 && method === "GET") {
        const user = await requireUser(req);
        return requirementDetail(user, p2);
      }
    }

    if (p1 === "rfqs") {
      if (!p2) {
        const user = await requireUser(req);
        if (method === "GET") return listRfqs(user);
        if (method === "POST") {
          requireBuilder(user);
          return createRfq(user, await req.json().catch(() => ({})));
        }
      }
      if (p2 && p3 === "invite-links" && method === "POST") {
        const user = await requireUser(req);
        requireBuilder(user);
        return inviteVendorsForRfq(user, p2, await req.json().catch(() => ({})));
      }
      if (p2 && p3 === "quotes" && method === "GET") {
        const user = await requireUser(req);
        return compareQuotes(user, p2);
      }
      if (p2 && !p3 && method === "GET") {
        const user = await requireUser(req);
        return rfqDetail(user, p2);
      }
    }

    if (p1 === "quotes") {
      if (!p2 && method === "POST") {
        return submitQuote(await req.json().catch(() => ({})));
      }
      if (p2 === "compare" && p3 && method === "GET") {
        const user = await requireUser(req);
        return compareQuotes(user, p3);
      }
      if (p2 && p3 === "award" && method === "POST") {
        const user = await requireUser(req);
        requireBuilder(user);
        return awardQuote(user, p2, await req.json().catch(() => ({})));
      }
    }

    if (p1 === "purchase-management" && !p2 && method === "GET") {
      const user = await requireUser(req);
      requireBuilder(user);
      return purchaseManagementSummary(user);
    }

    if (p1 === "public-form" && p2 && !p3 && method === "GET") {
      return publicQuoteForm(p2, req.url);
    }

    if (p1 === "purchase-orders") {
      if (!p2 && method === "GET") {
        const user = await requireUser(req);
        return listPurchaseOrders(user);
      }
      if (p2 && p3 === "pdf" && method === "GET") {
        const user = await requireUser(req);
        return downloadPurchaseOrderPdf(user, p2);
      }
      if (p2 && p3 === "status" && (method === "PATCH" || method === "POST")) {
        const user = await requireUser(req);
        requireBuilder(user);
        return updatePurchaseOrderStatus(user, p2, await req.json().catch(() => ({})));
      }
    }
  }

  if (p0 === "amal" && p1 === "webhook" && p2 === "indent" && method === "POST") {
    const user = await requireUser(req);
    return amalIndent(user, await req.json().catch(() => ({})));
  }

  if (p0 === "admin") {
    const user = await requireUser(req);
    if (user.role !== "admin") fail(403, "Administrator access required");
    if (p1 === "overview" && method === "GET") return adminOverview(req);
    if (p1 === "audit-logs" && method === "GET") return adminAuditLogs();
    if (p1 === "vendors" && !p2 && method === "GET") return adminVendors(req);
    if (p1 === "vendors" && p2 && p3 === "toggle-verify" && method === "POST") return toggleVerify(p2);
    if (p1 === "builders" && method === "GET") return adminBuilders();
    if (p1 === "materials" && method === "POST") return addMaterial(await req.json().catch(() => ({})));
    if (p1 === "verifications" && method === "GET") return json([]);
  }

  return json({ detail: `Unknown endpoint: ${method} /${path.join("/")}` }, 404);
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await ctx.params;
    return await dispatch(req, path || []);
  } catch (error: any) {
    const status = error instanceof HttpError ? error.status : 500;
    return json({ detail: error?.message || "Server error" }, status);
  }
}

export async function GET(req: NextRequest, ctx: any) {
  return handle(req, ctx);
}
export async function POST(req: NextRequest, ctx: any) {
  return handle(req, ctx);
}
export async function PUT(req: NextRequest, ctx: any) {
  return handle(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: any) {
  return handle(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: any) {
  return handle(req, ctx);
}
