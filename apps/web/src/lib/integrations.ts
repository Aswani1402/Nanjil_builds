import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  dbConfigured,
  iso,
  isUniqueViolation,
  money,
  newId,
  num,
  sql,
  sqlOne,
  todayCode,
  yearPrefix,
} from "@/lib/neon";
import { signVendorInviteToken, type SessionUser } from "@/lib/server-auth";
import { getApiBaseUrlDisplay, getPublicBaseUrl } from "@/lib/site-url";
import { awardQuoteCore, PurchaseAwardError } from "@/lib/purchase-award";

const DEFAULT_COMPARISON_WINDOW_MINUTES = 30;

export const RETRY_DELAYS_SECONDS = [60, 300, 1800, 7200, 43200] as const;
const ALLOWED_WEBHOOK_EVENTS = new Set([
  "rfq.created",
  "quote.received",
  "rfq.comparison_ready",
  "rfq.completed",
  "purchase_order.created",
  "purchase_order.status_updated",
]);
const ALL_WEBHOOK_EVENTS = Array.from(ALLOWED_WEBHOOK_EVENTS);
const MAX_COMPARISON_WINDOW_MINUTES = 1440;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 120;
const rateBuckets = new Map<string, number[]>();

export type WebhookTransport = (
  url: string,
  bodyBytes: Buffer,
  headers: Record<string, string>,
  timeoutMs?: number
) => Promise<{ status: number; body: string }>;

const defaultWebhookTransport: WebhookTransport = async (url, bodyBytes, headers, timeoutMs = 5000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: new Uint8Array(bodyBytes),
      signal: controller.signal,
    });
    const text = await resp.text().catch(() => "");
    return { status: resp.status, body: text.slice(0, 512) };
  } finally {
    clearTimeout(timer);
  }
};

let activeWebhookTransport: WebhookTransport = defaultWebhookTransport;

export function setWebhookPostTransport(fn?: WebhookTransport) {
  activeWebhookTransport = fn || defaultWebhookTransport;
}

function getWebhookEncryptionKey(): Buffer {
  const raw = (process.env.INTEGRATION_ENCRYPTION_KEY || "").trim();
  if (raw) {
    return crypto.createHash("sha256").update(raw, "utf8").digest();
  }
  const base =
    (process.env.RFQ_INVITE_SECRET || process.env.JWT_SECRET_KEY || process.env.SECRET_KEY || "").trim() ||
    "nanjilbuilds-dev-ephemeral-webhook-enc-key";
  return crypto.createHmac("sha256", base).update("nanjilbuilds:webhook_secret_enc:v1", "utf8").digest();
}

function keystream(key: Buffer, nonce: Buffer, length: number): Buffer {
  const chunks: Buffer[] = [];
  let total = 0;
  let counter = 0;
  while (total < length) {
    const ctr = Buffer.alloc(4);
    ctr.writeUInt32BE(counter, 0);
    const block = crypto.createHmac("sha256", key).update(Buffer.concat([nonce, ctr])).digest();
    chunks.push(block);
    total += block.length;
    counter += 1;
  }
  return Buffer.concat(chunks).subarray(0, length);
}

export function encryptWebhookSecret(plaintext: string): string {
  const key = getWebhookEncryptionKey();
  const nonce = crypto.randomBytes(16);
  const pt = Buffer.from(plaintext, "utf8");
  const ks = keystream(key, nonce, pt.length);
  const ct = Buffer.alloc(pt.length);
  for (let i = 0; i < pt.length; i++) {
    ct[i] = pt[i] ^ ks[i];
  }
  const tag = crypto.createHmac("sha256", key).update(Buffer.concat([Buffer.from("tag:", "utf8"), nonce, ct])).digest();
  return `enc_v1:${Buffer.concat([nonce, ct, tag]).toString("base64url")}`;
}

export function decryptWebhookSecret(ciphertext: string): string {
  if (!ciphertext.startsWith("enc_v1:")) {
    throw new Error("Unsupported webhook secret encoding");
  }
  const raw = Buffer.from(ciphertext.slice("enc_v1:".length), "base64url");
  if (raw.length < 48) {
    throw new Error("Corrupted webhook secret payload");
  }
  const nonce = raw.subarray(0, 16);
  const ct = raw.subarray(16, raw.length - 32);
  const tag = raw.subarray(raw.length - 32);
  const key = getWebhookEncryptionKey();
  const expectedTag = crypto.createHmac("sha256", key).update(Buffer.concat([Buffer.from("tag:", "utf8"), nonce, ct])).digest();
  if (!crypto.timingSafeEqual(tag, expectedTag)) {
    throw new Error("Webhook secret authentication tag mismatch");
  }
  const ks = keystream(key, nonce, ct.length);
  const pt = Buffer.alloc(ct.length);
  for (let i = 0; i < ct.length; i++) {
    pt[i] = ct[i] ^ ks[i];
  }
  return pt.toString("utf8");
}

function getApiKeyCopyEncryptionKey(): Buffer {
  const raw = (process.env.API_KEY_ENCRYPTION_SECRET || process.env.INTEGRATION_ENCRYPTION_KEY || "").trim();
  if (raw) {
    return crypto.createHash("sha256").update(`nanjilbuilds:api_key_copy:${raw}`, "utf8").digest();
  }
  const base =
    (process.env.RFQ_INVITE_SECRET || process.env.JWT_SECRET_KEY || process.env.SECRET_KEY || "").trim() ||
    "nanjilbuilds-dev-ephemeral-api-key-enc";
  return crypto.createHmac("sha256", base).update("nanjilbuilds:api_key_enc:v1", "utf8").digest();
}

// AES-256-GCM at-rest copy of an active API key, so it can be copied again.
export function encryptApiKeyCopy(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getApiKeyCopyEncryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `akgcm_v1:${Buffer.concat([iv, tag, ct]).toString("base64url")}`;
}

export function decryptApiKeyCopy(encoded: string): string {
  if (!encoded.startsWith("akgcm_v1:")) {
    // Legacy copies written with the webhook secret cipher before AES-GCM.
    return decryptWebhookSecret(encoded);
  }
  const raw = Buffer.from(encoded.slice("akgcm_v1:".length), "base64url");
  if (raw.length < 12 + 16 + 1) throw new Error("Corrupted API key copy payload");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", getApiKeyCopyEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

export function signWebhookPayload(secret: string, timestamp: number, rawBody: Buffer | string): string {
  const bodyBuf = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
  const signed = Buffer.concat([Buffer.from(`${timestamp}.`, "utf8"), bodyBuf]);
  return `sha256=${crypto.createHmac("sha256", secret).update(signed).digest("hex")}`;
}

export function isValidWebhookUrl(rawUrl: string): boolean {
  const u = String(rawUrl || "").trim();
  if (u.startsWith("https://")) return u.length > 10;
  const isProd =
    (process.env.ENVIRONMENT || "").toLowerCase() === "production" ||
    (process.env.VERCEL_ENV || "").toLowerCase() === "production";
  if (!isProd && (u.startsWith("http://localhost") || u.startsWith("http://127.0.0.1"))) {
    return true;
  }
  return false;
}

function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey.trim(), "utf8").digest("hex");
}

function j(data: any, status = 200) {
  return NextResponse.json(data, { status });
}

function errResp(status: number, detail: string) {
  return NextResponse.json({ detail }, { status });
}

function publicBaseUrl(): string {
  return getPublicBaseUrl();
}

function canonicalSortJson(value: any): any {
  if (Array.isArray(value)) return value.map(canonicalSortJson);
  if (value && typeof value === "object") {
    const out: Record<string, any> = {};
    for (const k of Object.keys(value).sort()) {
      out[k] = canonicalSortJson(value[k]);
    }
    return out;
  }
  return value;
}

async function ensureBuilderOrg(user: SessionUser) {
  const org = await sqlOne<any>(`select * from organizations where id = $1`, [user.org_id]);
  if (!org || org.org_type === "vendor") {
    return null;
  }
  return org;
}

async function getOrCreateOrgIntegration(org: any) {
  let intg = await sqlOne<any>(
    `select * from integrations where org_id = $1 order by created_at asc limit 1`,
    [org.id]
  );
  if (!intg) {
    intg = await sqlOne<any>(
      `insert into integrations (id, org_id, provider, display_name, is_enabled, comparison_window_minutes, created_at, updated_at)
       values ($1, $2, 'generic', $3, true, $4, now(), now())
       returning *`,
      [newId("int"), org.id, `${org.name} Builder Integration`, DEFAULT_COMPARISON_WINDOW_MINUTES]
    );
  }
  return intg;
}

async function auditIntegration(action: string, entityType: string, entityId: string, opts: { orgId?: string; userId?: string; details?: any } = {}) {
  await sql(
    `insert into audit_logs (id, org_id, user_id, action, entity_type, entity_id, details, ip_address, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'server', now())`,
    [newId("aud"), opts.orgId || null, opts.userId || null, action, entityType, entityId, JSON.stringify(opts.details || {})]
  ).catch(() => undefined);
}

async function nextSeqCode(prefix: string, table: string, column: string, width: number): Promise<string> {
  try {
    const row = await sqlOne<any>(
      `insert into document_counters (counter_key, last_value, created_at, updated_at)
       values ($1, coalesce((select max(case when substring(${column} from (length($1)+1)) ~ '^[0-9]+$' then substring(${column} from (length($1)+1))::bigint end) from ${table} where ${column} like $2), 0) + 1, now(), now())
       on conflict (counter_key) do update
       set last_value = greatest(document_counters.last_value, coalesce((select max(case when substring(${column} from (length($1)+1)) ~ '^[0-9]+$' then substring(${column} from (length($1)+1))::bigint end) from ${table} where ${column} like $2), 0)) + 1,
           updated_at = now()
       returning last_value`,
      [prefix, `${prefix}%`]
    );
    const val = num(row?.last_value);
    const digits = String(val);
    return `${prefix}${digits.length >= width ? digits : digits.padStart(width, "0")}`;
  } catch {
    const rows = await sql<any>(`select ${column} as code from ${table} where ${column} like $1`, [`${prefix}%`]);
    let max = 0;
    for (const r of rows) {
      const s = String(r.code || "");
      if (s.startsWith(prefix)) {
        const suf = s.slice(prefix.length);
        if (/^\d+$/.test(suf)) max = Math.max(max, parseInt(suf, 10));
      }
    }
    const digits = String(max + 1);
    return `${prefix}${digits.length >= width ? digits : digits.padStart(width, "0")}`;
  }
}

export async function buildRfqComparisonData(rfq: any) {
  const quotes = await sql<any>(
    `select q.*, v.name as vendor_name, v.town as vendor_town, v.is_verified,
            evr.external_vendor_ref
     from quotes q
     left join vendors v on v.id = q.vendor_id
     left join external_vendor_references evr on evr.org_id = $2 and evr.shadow_vendor_id = q.vendor_id
     where q.rfq_id = $1`,
    [rfq.id, rfq.org_id]
  );

  if (quotes.length === 0) {
    return {
      rfq_id: rfq.id,
      rfq_number: rfq.rfq_number,
      revision: num(rfq.revision) || 1,
      status: rfq.status,
      quotes_count: 0,
      suppliers_quoted: [],
      comparison_matrix: [],
      recommendation: null,
    };
  }

  const matrix: any[] = [];
  for (const q of quotes) {
    const lines = await sql<any>(`select * from quote_line_items where quote_id = $1`, [q.id]);
    const lineDict: Record<string, any> = {};
    const lineList: any[] = [];
    for (const li of lines) {
      lineDict[li.material_name] = {
        requirement_line_item_id: li.requirement_line_item_id,
        brand: li.brand || null,
        quantity: num(li.quantity),
        unit: li.unit,
        unit_price_paise: num(li.unit_price_paise),
        unit_price_inr: money(li.unit_price_paise),
        tax_rate_percent: num(li.tax_rate_bps) / 100,
        tax_paise: num(li.tax_paise),
        total_paise: num(li.total_paise),
      };
      lineList.push({
        requirement_line_item_id: li.requirement_line_item_id,
        material: li.material_name,
        brand: li.brand || null,
        requested_quantity: num(li.quantity),
        requested_unit: li.unit,
        quoted_unit_rate_paise: num(li.unit_price_paise),
        gst_percent: num(li.tax_rate_bps) / 100,
        tax_paise: num(li.tax_paise),
        line_total_paise: num(li.total_paise),
      });
    }
    matrix.push({
      quote_id: q.id,
      quote_number: q.quote_number,
      vendor_id: q.vendor_id,
      vendor_name: q.vendor_name || "Unknown",
      vendor_source: q.external_vendor_ref ? "external" : "nanjilbuilds",
      external_vendor_ref: q.external_vendor_ref || null,
      vendor_town: q.vendor_town || "",
      is_verified: Boolean(q.is_verified),
      subtotal_paise: num(q.subtotal_paise),
      tax_paise: num(q.tax_paise),
      delivery_paise: num(q.delivery_paise),
      total_paise: num(q.total_paise),
      total_inr: money(q.total_paise),
      payment_terms: q.payment_terms,
      delivery_timeline: q.delivery_timeline || null,
      valid_until: q.valid_until ? String(q.valid_until) : null,
      submitted_at: iso(q.created_at),
      line_items: lineDict,
      items: lineList,
    });
  }

  matrix.sort((a, b) => a.total_paise - b.total_paise);
  const best = matrix[0];

  return {
    rfq_id: rfq.id,
    rfq_number: rfq.rfq_number,
    revision: num(rfq.revision) || 1,
    status: rfq.status,
    quotes_count: matrix.length,
    suppliers_quoted: matrix.map((m) => m.vendor_name),
    comparison_matrix: matrix,
    recommendation: {
      recommended_quote_id: best.quote_id,
      vendor_name: best.vendor_name,
      lowest_total_inr: best.total_inr,
      reason: "Lowest landed commercial price based on vendor-declared tax rates and local delivery.",
    },
  };
}

async function attemptDelivery(delivery: any, endpoint: any) {
  const attemptNum = num(delivery.attempt_count) + 1;
  let secret: string;
  try {
    secret = decryptWebhookSecret(endpoint.signing_secret_encrypted);
  } catch (err: any) {
    const updated = await sqlOne<any>(
      `update webhook_deliveries
       set attempt_count = $1, status = 'failed_permanent', last_error = $2, updated_at = now()
       where id = $3 returning *`,
      [attemptNum, `Secret decryption error: ${err?.message || "invalid key"}`, delivery.id]
    );
    return updated || delivery;
  }

  const ts = Math.floor(Date.now() / 1000);
  const rawBody = Buffer.from(String(delivery.payload_json || "{}"), "utf8");
  const sig = signWebhookPayload(secret, ts, rawBody);
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": "NanjilBuilds-Webhooks/1.0",
    "X-Nanjil-Event": String(delivery.event_type),
    "X-Nanjil-Event-Id": String(delivery.event_id),
    "X-Nanjil-Timestamp": String(ts),
    "X-Nanjil-Signature": sig,
  };

  let statusCode: number | null = null;
  let errText: string | null = null;
  try {
    const res = await activeWebhookTransport(endpoint.url, rawBody, headers, 5000);
    statusCode = res.status;
    if (statusCode >= 200 && statusCode < 300) {
      return (
        (await sqlOne<any>(
          `update webhook_deliveries
           set attempt_count = $1, status = 'delivered', last_http_status = $2,
               last_error = null, next_retry_at = null, delivered_at = now(), updated_at = now()
           where id = $3 returning *`,
          [attemptNum, statusCode, delivery.id]
        )) || delivery
      );
    }
    errText = `HTTP ${statusCode}: ${String(res.body || "").slice(0, 300)}`;
  } catch (err: any) {
    errText = `${err?.name || "Error"}: ${err?.message || "transport error"}`.slice(0, 400);
  }

  const delayIdx = attemptNum - 1;
  if (delayIdx < RETRY_DELAYS_SECONDS.length) {
    const delaySec = RETRY_DELAYS_SECONDS[delayIdx];
    const nextRetry = new Date(Date.now() + delaySec * 1000).toISOString();
    return (
      (await sqlOne<any>(
        `update webhook_deliveries
         set attempt_count = $1, status = 'retrying', last_http_status = $2,
             last_error = $3, next_retry_at = $4, updated_at = now()
         where id = $5 returning *`,
        [attemptNum, statusCode, errText, nextRetry, delivery.id]
      )) || delivery
    );
  }

  return (
    (await sqlOne<any>(
      `update webhook_deliveries
       set attempt_count = $1, status = 'failed_permanent', last_http_status = $2,
           last_error = $3, next_retry_at = null, updated_at = now()
       where id = $4 returning *`,
      [attemptNum, statusCode, errText, delivery.id]
    )) || delivery
  );
}

export async function emitIntegrationEventBestEffort(opts: {
  orgId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  /** Deterministic event id (e.g. for a scheduled job) so retried dispatches dedupe. */
  eventId?: string;
  rfq?: any;
  reqRow?: any;
  quote?: any;
  po?: any;
  extraData?: Record<string, any>;
}): Promise<string[]> {
  const deliveryIds: string[] = [];
  if (!dbConfigured()) return deliveryIds;

  try {
    const integrations = await sql<any>(
      `select * from integrations where org_id = $1 and is_enabled = true`,
      [opts.orgId]
    );
    for (const intg of integrations) {
      const endpoints = await sql<any>(
        `select * from webhook_endpoints where integration_id = $1 and is_enabled = true`,
        [intg.id]
      );
      for (const ep of endpoints) {
        let subscribed: string[] = [];
        try {
          subscribed = JSON.parse(ep.subscribed_events || "[]");
        } catch {
          subscribed = [];
        }
        if (opts.eventType !== "webhook.test" && !subscribed.includes(opts.eventType)) {
          continue;
        }

        const evtId = opts.eventId || `evt_${crypto.randomBytes(12).toString("hex")}`;
        const body: Record<string, any> = {
          event: opts.eventType,
          event_id: evtId,
          timestamp: new Date().toISOString(),
        };

        if (opts.eventType === "rfq.created" && opts.rfq) {
          const invs = await sql<any>(
            `select i.vendor_id, v.name as vendor_name, evr.external_vendor_ref
             from rfq_vendor_invitations i
             left join vendors v on v.id = i.vendor_id
             left join external_vendor_references evr on evr.org_id = $2 and evr.shadow_vendor_id = i.vendor_id
             where i.rfq_id = $1`,
            [opts.rfq.id, opts.rfq.org_id]
          );
          const base = publicBaseUrl();
          body.builder_reference = opts.reqRow?.external_id || null;
          body.nanjil_requirement_id = opts.reqRow?.requirement_code || opts.rfq.requirement_id;
          body.requirement_id = opts.rfq.requirement_id;
          body.nanjil_rfq_id = opts.rfq.rfq_number;
          body.rfq_id = opts.rfq.id;
          body.revision = num(opts.rfq.revision) || 1;
          body.quote_links = invs.map((inv) => {
            const tok = signVendorInviteToken(opts.rfq.id, inv.vendor_id);
            const signedPath = `/quote/${opts.rfq.id}?t=${encodeURIComponent(tok)}`;
            return {
              vendor_source: inv.external_vendor_ref ? "external" : "nanjilbuilds",
              vendor_ref: inv.external_vendor_ref || inv.vendor_id,
              vendor_id: inv.vendor_id,
              vendor_name: inv.vendor_name || "Supplier",
              signed_path: signedPath,
              url: `${base}${signedPath}`,
            };
          });
        } else if (opts.eventType === "quote.received" && opts.rfq && opts.quote) {
          const v = await sqlOne<any>(`select name from vendors where id = $1`, [opts.quote.vendor_id]);
          const ext = await sqlOne<any>(
            `select external_vendor_ref from external_vendor_references where org_id = $1 and shadow_vendor_id = $2`,
            [opts.rfq.org_id, opts.quote.vendor_id]
          );
          const qLines = await sql<any>(`select * from quote_line_items where quote_id = $1`, [opts.quote.id]);
          const comp = await buildRfqComparisonData(opts.rfq);
          body.builder_reference = opts.reqRow?.external_id || null;
          body.nanjil_requirement_id = opts.reqRow?.requirement_code || opts.rfq.requirement_id;
          body.nanjil_rfq_id = opts.rfq.rfq_number;
          body.rfq_id = opts.rfq.id;
          body.revision = num(opts.rfq.revision) || 1;
          body.quote = {
            quote_id: opts.quote.quote_number,
            id: opts.quote.id,
            quote_number: opts.quote.quote_number,
            vendor: {
              vendor_id: opts.quote.vendor_id,
              vendor_ref: ext?.external_vendor_ref || opts.quote.vendor_id,
              vendor_source: ext ? "external" : "nanjilbuilds",
              name: v?.name || "Supplier",
            },
            items: qLines.map((li) => ({
              requirement_line_item_id: li.requirement_line_item_id,
              material: li.material_name,
              brand: li.brand || null,
              requested_quantity: num(li.quantity),
              requested_unit: li.unit,
              quoted_unit_rate_paise: num(li.unit_price_paise),
              gst_percent: num(li.tax_rate_bps) / 100,
              tax_paise: num(li.tax_paise),
              line_amount_paise: num(li.tax_basis_paise),
              line_total_paise: num(li.total_paise),
            })),
            subtotal_paise: num(opts.quote.subtotal_paise),
            gst_amount_paise: num(opts.quote.tax_paise),
            delivery_charges_paise: num(opts.quote.delivery_paise),
            delivery_timeline: opts.quote.delivery_timeline || null,
            payment_terms: opts.quote.payment_terms,
            total_amount_paise: num(opts.quote.total_paise),
            currency: "INR",
            submitted_at: iso(opts.quote.created_at) || new Date().toISOString(),
          };
          body.comparison_summary = {
            quotes_count: comp.quotes_count,
            recommendation: comp.recommendation,
            ranked_quotes: comp.comparison_matrix.map((m) => ({
              quote_id: m.quote_id,
              quote_number: m.quote_number,
              vendor_name: m.vendor_name,
              external_vendor_ref: m.external_vendor_ref,
              total_paise: m.total_paise,
              delivery_paise: m.delivery_paise,
              delivery_timeline: m.delivery_timeline,
            })),
          };
        } else if (opts.eventType === "rfq.completed" || opts.eventType === "rfq.comparison_ready") {
          const comp = await buildRfqComparisonData(opts.rfq);
          body.builder_reference = opts.reqRow?.external_id || null;
          body.nanjil_requirement_id = opts.reqRow?.requirement_code || opts.rfq.requirement_id;
          body.nanjil_rfq_id = opts.rfq.rfq_number;
          body.rfq_id = opts.rfq.id;
          body.revision = num(opts.rfq.revision) || 1;
          body.comparison_window_minutes = num(intg.comparison_window_minutes);
          body.comparison = comp;
        } else if (
          (opts.eventType === "purchase_order.created" || opts.eventType === "purchase_order.status_updated") &&
          opts.po
        ) {
          const poRow = opts.po;
          const poRfq =
            opts.rfq ||
            (poRow.rfq_id ? await sqlOne<any>(`select * from rfqs where id = $1`, [poRow.rfq_id]) : null);
          const reqRow =
            opts.reqRow ||
            (poRfq?.requirement_id
              ? await sqlOne<any>(`select * from requirements where id = $1`, [poRfq.requirement_id])
              : null);
          const vendor = await sqlOne<any>(`select * from vendors where id = $1`, [poRow.vendor_id]);
          const ext = await sqlOne<any>(
            `select external_vendor_ref from external_vendor_references where org_id = $1 and shadow_vendor_id = $2`,
            [poRow.org_id, poRow.vendor_id]
          );
          const poItems = await sql<any>(
            `select * from purchase_order_items where purchase_order_id = $1 order by created_at asc`,
            [poRow.id]
          );
          body.builder_reference = reqRow?.external_id || null;
          body.nanjil_requirement_id = reqRow?.requirement_code || poRfq?.requirement_id || null;
          body.nanjil_rfq_id = poRfq?.rfq_number || null;
          body.rfq_id = poRow.rfq_id;
          body.quote_id = poRow.quote_id;
          body.po_id = poRow.id;
          body.po_number = poRow.po_number;
          body.status = poRow.status;
          body.vendor = {
            vendor_id: poRow.vendor_id,
            vendor_ref: ext?.external_vendor_ref || poRow.vendor_id,
            vendor_source: ext ? "external" : "nanjilbuilds",
            name: vendor?.name || "Supplier",
          };
          body.subtotal_paise = num(poRow.subtotal_paise);
          body.tax_paise = num(poRow.tax_paise);
          body.delivery_paise = num(poRow.delivery_paise);
          body.total_paise = num(poRow.total_paise);
          body.total_inr = money(poRow.total_paise);
          body.delivery_address = poRow.delivery_address || null;
          body.expected_delivery_date = iso(poRow.expected_delivery_date);
          body.pdf_url = poRow.pdf_url || `/api/v1/procurement/purchase-orders/${poRow.id}/pdf`;
          body.items = poItems.map((it) => ({
            material_name: it.material_name,
            quantity: num(it.quantity),
            unit: it.unit,
            unit_price_paise: num(it.unit_price_paise),
            tax_rate_bps: num(it.tax_rate_bps),
            total_paise: num(it.total_paise),
          }));
          if (opts.eventType === "purchase_order.status_updated") {
            body.previous_status = opts.extraData?.previous_status || null;
            body.new_status = opts.extraData?.new_status || poRow.status;
          }
        }

        if (opts.extraData) Object.assign(body, opts.extraData);

        const existingDelivery = await sqlOne<any>(
          `select * from webhook_deliveries where webhook_endpoint_id = $1 and event_id = $2 limit 1`,
          [ep.id, evtId]
        );
        if (existingDelivery) {
          deliveryIds.push(existingDelivery.id);
          continue;
        }

        const deliv = await sqlOne<any>(
          `insert into webhook_deliveries
            (id, webhook_endpoint_id, integration_id, org_id, event_id, event_type, entity_type, entity_id,
             payload_json, attempt_count, status, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, 'pending', now(), now())
           returning *`,
          [
            newId("whd"),
            ep.id,
            intg.id,
            opts.orgId,
            evtId,
            opts.eventType,
            opts.entityType,
            opts.entityId,
            JSON.stringify(body),
          ]
        );
        if (deliv) {
          await attemptDelivery(deliv, ep);
          deliveryIds.push(deliv.id);
        }
      }
    }
  } catch {
    // Non-blocking best-effort delivery: domain mutations never roll back on downstream failures
  }
  return deliveryIds;
}

/* --------------------- Delayed Comparison Window --------------------- */

export function resolveComparisonWindowMinutes(intg: any, rfq?: any): number {
  const rawOverride = rfq?.comparison_window_minutes;
  if (rawOverride !== undefined && rawOverride !== null && String(rawOverride).trim() !== "") {
    const override = Math.trunc(num(rawOverride));
    if (Number.isFinite(override) && override >= 0) {
      return Math.min(override, MAX_COMPARISON_WINDOW_MINUTES);
    }
  }
  const rawDefault = intg?.comparison_window_minutes;
  const base =
    rawDefault === undefined || rawDefault === null || String(rawDefault).trim() === ""
      ? DEFAULT_COMPARISON_WINDOW_MINUTES
      : Math.trunc(num(rawDefault));
  return Math.min(Math.max(base, 0), MAX_COMPARISON_WINDOW_MINUTES);
}

/**
 * Schedule (or, on early close, advance) the delayed comparison-ready webhook.
 * The window is 30 minutes by default, may be overridden per RFQ, and 0 means
 * "send immediately" (the caller then emits rfq.comparison_ready directly).
 */
export async function scheduleComparisonWindowIfConfigured(
  orgId: string,
  rfq: any,
  options: { startNow?: boolean } = {}
): Promise<any[]> {
  const scheduled: any[] = [];
  if (!dbConfigured() || !rfq) return scheduled;
  try {
    const integrations = await sql<any>(
      `select * from integrations where org_id = $1 and is_enabled = true`,
      [orgId]
    );
    for (const intg of integrations) {
      const existing = await sqlOne<any>(
        `select * from webhook_scheduled_jobs
         where integration_id = $1 and rfq_id = $2 and event_type = 'rfq.comparison_ready'
           and status in ('pending', 'dispatched')
         limit 1`,
        [intg.id, rfq.id]
      );
      if (existing) {
        if (existing.status === "pending" && options.startNow) {
          const advanced = await sqlOne<any>(
            `update webhook_scheduled_jobs
             set scheduled_for = now(), updated_at = now()
             where id = $1 and status = 'pending' returning *`,
            [existing.id]
          );
          scheduled.push({
            job_id: advanced?.id || existing.id,
            scheduled_for: iso(advanced?.scheduled_for) || iso(existing.scheduled_for),
            status: advanced?.status || existing.status,
          });
          continue;
        }
        scheduled.push({
          job_id: existing.id,
          scheduled_for: iso(existing.scheduled_for),
          status: existing.status,
        });
        continue;
      }
      const win = resolveComparisonWindowMinutes(intg, rfq);
      if (win <= 0) continue;
      const job = await sqlOne<any>(
        `insert into webhook_scheduled_jobs
          (id, org_id, integration_id, rfq_id, event_type, scheduled_for, status, created_at, updated_at)
         values ($1, $2, $3, $4, 'rfq.comparison_ready', now() + ($5 || ' minutes')::interval, 'pending', now(), now())
         returning *`,
        [newId("whj"), orgId, intg.id, rfq.id, String(win)]
      );
      if (job) {
        scheduled.push({
          job_id: job.id,
          scheduled_for: iso(job.scheduled_for),
          status: job.status,
        });
      }
    }
  } catch {
    // Optional scheduling support: if the 0015 migration is not present yet we
    // fall back to immediate comparison delivery at the call site.
  }
  return scheduled;
}

export async function dispatchDueComparisonJobs(
  user: SessionUser | null,
  options: { force?: boolean; orgId?: string | null; limit?: number } = {}
) {
  const force = Boolean(options.force);
  const orgId = options.orgId !== undefined ? options.orgId : user && user.role !== "admin" ? user.org_id : null;
  const params: any[] = [];
  let where = `status = 'pending'`;
  if (orgId) {
    params.push(orgId);
    where += ` and org_id = $${params.length}`;
  }
  if (!force) {
    where += ` and scheduled_for <= now()`;
  }
  const limit = Math.min(Math.max(1, Math.trunc(num(options.limit) || 100)), 500);
  params.push(limit);
  const jobs = await sql<any>(
    `select * from webhook_scheduled_jobs where ${where} order by scheduled_for asc limit $${params.length}`,
    params
  );
  const dispatched: any[] = [];
  for (const job of jobs) {
    // Claim-first: only the worker that flips pending -> dispatched emits the event.
    const claimed = await sqlOne<any>(
      `update webhook_scheduled_jobs
       set status = 'dispatched', dispatched_at = now(), updated_at = now()
       where id = $1 and status = 'pending' returning *`,
      [job.id]
    );
    if (!claimed) continue;

    const rfq = await sqlOne<any>(`select * from rfqs where id = $1`, [job.rfq_id]);
    const reqRow = rfq?.requirement_id
      ? await sqlOne<any>(`select * from requirements where id = $1`, [rfq.requirement_id])
      : null;
    let deliveryIds: string[] = [];
    if (rfq) {
      deliveryIds = await emitIntegrationEventBestEffort({
        orgId: job.org_id,
        eventType: job.event_type,
        entityType: "rfq",
        entityId: rfq.id,
        eventId: `evt_job_${job.id}`,
        rfq,
        reqRow,
        extraData: {
          scheduled_job_id: job.id,
          scheduled_for: iso(job.scheduled_for),
        },
      });
    }
    const updated = await sqlOne<any>(
      `update webhook_scheduled_jobs
       set delivery_ids_json = $1, updated_at = now()
       where id = $2 returning *`,
      [JSON.stringify(deliveryIds), job.id]
    );
    dispatched.push({
      job_id: job.id,
      rfq_id: job.rfq_id,
      delivery_ids: deliveryIds,
      dispatched_at: iso(updated?.dispatched_at || claimed.dispatched_at) || new Date().toISOString(),
    });
  }
  return dispatched;
}

/**
 * Re-attempt webhook deliveries whose retry backoff has elapsed. Safe to call
 * from a Vercel Cron job: delivery rows are only advanced by the transport
 * attempt itself and each event carries a stable event id for receiver dedupe.
 */
export async function retryDueWebhookDeliveries(limit = 50) {
  const max = Math.min(Math.max(1, Math.trunc(num(limit) || 50)), 200);
  const due = await sql<any>(
    `select * from webhook_deliveries
     where status = 'retrying' and next_retry_at is not null and next_retry_at <= now()
     order by next_retry_at asc limit $1`,
    [max]
  );
  const results: any[] = [];
  for (const delivery of due) {
    const ep = await sqlOne<any>(`select * from webhook_endpoints where id = $1`, [delivery.webhook_endpoint_id]);
    if (!ep || !ep.is_enabled) {
      await sql(
        `update webhook_deliveries
         set status = 'failed_permanent', last_error = 'Webhook endpoint disabled or removed', updated_at = now()
         where id = $1`,
        [delivery.id]
      );
      results.push({ id: delivery.id, status: "failed_permanent" });
      continue;
    }
    const updated = await attemptDelivery(delivery, ep);
    results.push({
      id: updated.id,
      status: updated.status,
      attempt_count: num(updated.attempt_count),
      next_retry_at: iso(updated.next_retry_at),
    });
  }
  return results;
}

export async function handleCronDispatch(req: NextRequest) {
  const expected = String(process.env.CRON_SECRET || "").trim();
  if (!expected) {
    return errResp(503, "CRON_SECRET is not configured on the server; scheduled integration dispatch is disabled.");
  }
  const authHeader = req.headers.get("authorization") || "";
  const provided = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : String(req.headers.get("x-cron-secret") || "").trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return errResp(401, "Invalid cron credentials.");
  }

  const jobs = await dispatchDueComparisonJobs(null, { force: false, orgId: null, limit: 200 });
  const retries = await retryDueWebhookDeliveries(100);
  return j({
    status: "success",
    dispatched_count: jobs.length,
    retried_deliveries: retries.length,
    jobs,
    retries,
    ran_at: new Date().toISOString(),
  });
}

/* --------------------- Builder Portal Config Endpoints --------------------- */

export async function getIntegrationConfig(user: SessionUser) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required for integration settings.");
  const intg = await getOrCreateOrgIntegration(org);

  const [creds, endpoints, deliveries, recentReqs] = await Promise.all([
    sql<any>(`select * from integration_credentials where org_id = $1 order by created_at desc`, [org.id]),
    sql<any>(`select * from webhook_endpoints where integration_id = $1 order by created_at desc`, [intg.id]),
    sql<any>(`select * from webhook_deliveries where org_id = $1 order by created_at desc limit 50`, [org.id]),
    sql<any>(
      `select * from requirements where org_id = $1 and (integration_id is not null or external_id is not null)
       order by created_at desc limit 20`,
      [org.id]
    ),
  ]);

  const rfqRows: any[] = [];
  for (const r of recentReqs) {
    const rfqs = await sql<any>(`select * from rfqs where requirement_id = $1 order by revision desc`, [r.id]);
    for (const q of rfqs) {
      const cnt = await sqlOne<any>(`select count(*)::int as c from quotes where rfq_id = $1`, [q.id]);
      rfqRows.push({
        requirement_id: r.id,
        requirement_code: r.requirement_code,
        builder_reference: r.external_id,
        source: r.source,
        rfq_id: q.id,
        rfq_number: q.rfq_number,
        revision: num(q.revision) || 1,
        status: q.status,
        quotes_count: num(cnt?.c),
        created_at: iso(q.created_at),
      });
    }
  }

  return j({
    organization: { id: org.id, name: org.name, org_type: org.org_type },
    api: {
      ...getApiBaseUrlDisplay(),
      inbound_endpoints: [
        { method: "POST", path: "/integrations/requirements", description: "Create a purchase requirement and RFQ." },
        { method: "GET", path: "/integrations/requirements/{ref}", description: "Fetch a requirement by NanjilBuilds or builder reference." },
        { method: "GET", path: "/integrations/rfqs/{ref}", description: "Fetch an RFQ with signed vendor quote links." },
        { method: "POST", path: "/integrations/rfqs/{ref}/revise", description: "Create the next RFQ revision." },
        { method: "GET", path: "/integrations/rfqs/{ref}/quotes", description: "Fetch quotations and the comparison matrix." },
        { method: "POST", path: "/integrations/rfqs/{ref}/selection", description: "Select a quotation and create the Purchase Order." },
      ],
    },
    integration: {
      id: intg.id,
      provider: intg.provider,
      display_name: intg.display_name,
      is_enabled: Boolean(intg.is_enabled),
      comparison_window_minutes: resolveComparisonWindowMinutes(intg),
      default_comparison_window_minutes: DEFAULT_COMPARISON_WINDOW_MINUTES,
      created_at: iso(intg.created_at),
    },
    api_keys: creds.map((c) => {
      const isActive = Boolean(c.is_active) && !c.revoked_at;
      let apiKey: string | null = null;
      if (isActive && c.api_key_encrypted) {
        try {
          apiKey = decryptApiKeyCopy(c.api_key_encrypted);
        } catch {
          apiKey = null;
        }
      }
      return {
        id: c.id,
        key_prefix: c.key_prefix || c.client_id,
        label: c.key_label || null,
        api_key: apiKey,
        is_active: isActive,
        created_at: iso(c.created_at),
        last_used_at: iso(c.last_used_at),
        revoked_at: iso(c.revoked_at),
      };
    }),
    webhooks: endpoints.map((ep) => {
      let events: string[] = [];
      try {
        events = JSON.parse(ep.subscribed_events || "[]");
      } catch {
        events = [];
      }
      return {
        id: ep.id,
        url: ep.url,
        secret_prefix: ep.secret_prefix,
        subscribed_events: events,
        is_enabled: Boolean(ep.is_enabled),
        updated_at: iso(ep.updated_at),
      };
    }),
    recent_deliveries: deliveries.map((d) => ({
      id: d.id,
      event_id: d.event_id,
      event_type: d.event_type,
      entity_type: d.entity_type,
      entity_id: d.entity_id,
      status: d.status,
      attempt_count: num(d.attempt_count),
      last_http_status: d.last_http_status === null ? null : num(d.last_http_status),
      last_error: d.last_error,
      next_retry_at: iso(d.next_retry_at),
      delivered_at: iso(d.delivered_at),
      created_at: iso(d.created_at),
    })),
    recent_integration_rfqs: rfqRows,
    documentation: {
      base_path: "/api/v1/integrations",
      auth_header: "Authorization: Bearer <API_KEY>",
      webhook_signature_header: "X-Nanjil-Signature: sha256=<hmac_sha256(secret, '{timestamp}.{raw_body}')>",
      events: ALL_WEBHOOK_EVENTS,
    },
  });
}

export async function updateIntegrationConfig(user: SessionUser, body: any) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required.");
  const intg = await getOrCreateOrgIntegration(org);

  const updates: string[] = [];
  const params: any[] = [];
  if (body.display_name !== undefined && String(body.display_name).trim()) {
    params.push(String(body.display_name).trim());
    updates.push(`display_name = $${params.length}`);
  }
  if (body.provider !== undefined && String(body.provider).trim()) {
    params.push(String(body.provider).trim().toLowerCase().slice(0, 50));
    updates.push(`provider = $${params.length}`);
  }
  if (body.is_enabled !== undefined) {
    params.push(Boolean(body.is_enabled));
    updates.push(`is_enabled = $${params.length}`);
  }
  if (body.comparison_window_minutes !== undefined) {
    const minutes = Math.trunc(num(body.comparison_window_minutes));
    if (minutes < 0 || minutes > MAX_COMPARISON_WINDOW_MINUTES) {
      return errResp(422, `comparison_window_minutes must be between 0 and ${MAX_COMPARISON_WINDOW_MINUTES}.`);
    }
    params.push(minutes);
    updates.push(`comparison_window_minutes = $${params.length}`);
  }
  if (updates.length > 0) {
    updates.push(`updated_at = now()`);
    params.push(intg.id);
    const updated = await sqlOne<any>(
      `update integrations set ${updates.join(", ")} where id = $${params.length} returning *`,
      params
    );
    await auditIntegration("INTEGRATION_CONFIG_UPDATED", "integration", intg.id, {
      orgId: org.id,
      userId: user.id,
      details: body,
    });
    return j({
      id: updated.id,
      provider: updated.provider,
      display_name: updated.display_name,
      is_enabled: Boolean(updated.is_enabled),
      comparison_window_minutes: num(updated.comparison_window_minutes),
    });
  }
  return j({
    id: intg.id,
    provider: intg.provider,
    display_name: intg.display_name,
    is_enabled: Boolean(intg.is_enabled),
    comparison_window_minutes: num(intg.comparison_window_minutes),
  });
}

async function issueIntegrationApiKey(org: any, intg: any, userId: string, label?: string) {
  const keyMode = (process.env.INTEGRATION_KEY_MODE || process.env.NANJIL_INTEGRATION_KEY_MODE || '').trim().toLowerCase();
  const isLiveKeyMode = keyMode === 'live' || process.env.VERCEL_ENV === 'production';
  const keyPrefixEnv = isLiveKeyMode ? 'nb_live_' : 'nb_test_';
  const rawKey = keyPrefixEnv + crypto.randomBytes(24).toString('base64url');
  const keyPrefix = rawKey.slice(0, 16);
  const keyHash = hashApiKey(rawKey);
  // Keep an AES-256-GCM encrypted copy (separate server-side secret) so the
  // builder can copy an active key again without regenerating it.
  const encryptedKey = encryptApiKeyCopy(rawKey);
  const keyLabel = label ? String(label).trim().slice(0, 100) || null : null;

  const cred = await sqlOne<any>(
    `insert into integration_credentials
      (id, org_id, integration_id, integration_name, client_id, secret_key, key_prefix, api_key_hash, api_key_encrypted, key_label, created_by, is_active, created_at, updated_at)
     values ($1, $2, $3, $4, $5, '[bearer_hashed_only]', $6, $7, $8, $9, $10, true, now(), now())
     returning *`,
    [newId("icr"), org.id, intg.id, intg.provider, `key_${crypto.randomBytes(8).toString("hex")}`, keyPrefix, keyHash, encryptedKey, keyLabel, userId]
  );

  await auditIntegration("INTEGRATION_KEY_CREATED", "integration_credential", cred.id, {
    orgId: org.id,
    userId,
    details: { key_prefix: keyPrefix, label: label || "" },
  });

  return { cred, rawKey, keyPrefix };
}

export async function createIntegrationApiKey(user: SessionUser, body: any) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required.");
  const intg = await getOrCreateOrgIntegration(org);

  const { cred, rawKey, keyPrefix } = await issueIntegrationApiKey(org, intg, user.id, body?.label);

  return j({
    id: cred.id,
    key_prefix: keyPrefix,
    api_key: rawKey,
    created_at: iso(cred.created_at),
    warning: "You can copy this key again while it is active.",
  });
}

export async function regenerateIntegrationApiKey(user: SessionUser, keyId: string) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required.");
  const intg = await getOrCreateOrgIntegration(org);

  const existing = await sqlOne<any>(
    `select * from integration_credentials where id = $1 and org_id = $2`,
    [keyId, org.id]
  );
  if (!existing) return errResp(404, "API key not found");

  const revoked = await sqlOne<any>(
    `update integration_credentials
     set is_active = false, revoked_at = now(), updated_at = now()
     where id = $1 and org_id = $2 and is_active = true
     returning *`,
    [keyId, org.id]
  );
  const { cred, rawKey, keyPrefix } = await issueIntegrationApiKey(org, intg, user.id, `Rotated ${existing.key_prefix || existing.client_id}`);

  await auditIntegration("INTEGRATION_KEY_REGENERATED", "integration_credential", cred.id, {
    orgId: org.id,
    userId: user.id,
    details: {
      previous_key_id: keyId,
      previous_key_prefix: existing.key_prefix || existing.client_id,
      previous_key_revoked: Boolean(revoked),
    },
  });

  return j({
    id: cred.id,
    key_prefix: keyPrefix,
    api_key: rawKey,
    created_at: iso(cred.created_at),
    replaced_key_id: keyId,
    replaced_key_revoked: Boolean(revoked),
    warning: "You can copy this key again while it is active. The previous key has been revoked.",
  });
}

export async function revokeIntegrationApiKey(user: SessionUser, keyId: string) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required.");
  const updated = await sqlOne<any>(
    `update integration_credentials
     set is_active = false, revoked_at = now(), updated_at = now()
     where id = $1 and org_id = $2
     returning *`,
    [keyId, org.id]
  );
  if (!updated) return errResp(404, "API key not found");
  await auditIntegration("INTEGRATION_KEY_REVOKED", "integration_credential", keyId, {
    orgId: org.id,
    userId: user.id,
    details: { key_prefix: updated.key_prefix || updated.client_id },
  });
  return j({ status: "revoked", id: updated.id });
}

export async function configureIntegrationWebhook(user: SessionUser, body: any) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required.");
  const intg = await getOrCreateOrgIntegration(org);

  const cleanUrl = String(body?.url || "").trim();
  if (!isValidWebhookUrl(cleanUrl)) {
    return errResp(422, "Webhook URL must be a valid HTTPS endpoint.");
  }

  const rawEvents = Array.isArray(body?.subscribed_events) ? body.subscribed_events : [];
  let events = rawEvents.filter((e: any) => ALLOWED_WEBHOOK_EVENTS.has(String(e)));
  if (events.length === 0) events = ALL_WEBHOOK_EVENTS;
  const isEnabled = body?.is_enabled !== false;

  const existing = await sqlOne<any>(`select * from webhook_endpoints where integration_id = $1 limit 1`, [intg.id]);
  let plaintextSecret: string | null = null;
  let ep: any;

  if (!existing) {
    plaintextSecret = `whsec_${crypto.randomBytes(24).toString("hex")}`;
    ep = await sqlOne<any>(
      `insert into webhook_endpoints
        (id, integration_id, org_id, url, signing_secret_encrypted, secret_prefix, subscribed_events, is_enabled, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now(), now())
       returning *`,
      [
        newId("whe"),
        intg.id,
        org.id,
        cleanUrl,
        encryptWebhookSecret(plaintextSecret),
        plaintextSecret.slice(0, 14),
        JSON.stringify(events),
        isEnabled,
      ]
    );
  } else {
    if (body?.rotate_secret) {
      plaintextSecret = `whsec_${crypto.randomBytes(24).toString("hex")}`;
      ep = await sqlOne<any>(
        `update webhook_endpoints
         set url = $1, subscribed_events = $2, is_enabled = $3,
             signing_secret_encrypted = $4, secret_prefix = $5, updated_at = now()
         where id = $6 returning *`,
        [cleanUrl, JSON.stringify(events), isEnabled, encryptWebhookSecret(plaintextSecret), plaintextSecret.slice(0, 14), existing.id]
      );
    } else {
      ep = await sqlOne<any>(
        `update webhook_endpoints
         set url = $1, subscribed_events = $2, is_enabled = $3, updated_at = now()
         where id = $4 returning *`,
        [cleanUrl, JSON.stringify(events), isEnabled, existing.id]
      );
    }
  }

  await auditIntegration("WEBHOOK_ENDPOINT_UPDATED", "webhook_endpoint", ep.id, {
    orgId: org.id,
    userId: user.id,
    details: { url: cleanUrl, events, is_enabled: isEnabled, rotated: Boolean(plaintextSecret) },
  });

  const resp: any = {
    id: ep.id,
    url: ep.url,
    secret_prefix: ep.secret_prefix,
    subscribed_events: events,
    is_enabled: Boolean(ep.is_enabled),
  };
  if (plaintextSecret) resp.signing_secret = plaintextSecret;
  return j(resp);
}

export async function testIntegrationWebhook(user: SessionUser) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required.");
  const intg = await getOrCreateOrgIntegration(org);
  const ep = await sqlOne<any>(`select * from webhook_endpoints where integration_id = $1 and is_enabled = true limit 1`, [intg.id]);
  if (!ep) return errResp(400, "No enabled webhook endpoint configured for this organisation.");

  const ids = await emitIntegrationEventBestEffort({
    orgId: org.id,
    eventType: "webhook.test",
    entityType: "integration",
    entityId: intg.id,
    extraData: { message: "NanjilBuilds test webhook delivery" },
  });
  const deliv = ids.length > 0 ? await sqlOne<any>(`select * from webhook_deliveries where id = $1`, [ids[0]]) : null;
  return j({
    status: deliv?.status || "skipped",
    delivery_id: deliv?.id || null,
    http_status: deliv?.last_http_status === null || deliv?.last_http_status === undefined ? null : num(deliv.last_http_status),
    error: deliv?.last_error || null,
  });
}

export async function retryIntegrationWebhookDelivery(user: SessionUser, deliveryId: string) {
  const org = await ensureBuilderOrg(user);
  if (!org) return errResp(403, "Builder or administrator organization required.");
  const deliv = await sqlOne<any>(`select * from webhook_deliveries where id = $1 and org_id = $2`, [deliveryId, org.id]);
  if (!deliv) return errResp(404, "Webhook delivery record not found");
  const ep = await sqlOne<any>(`select * from webhook_endpoints where id = $1`, [deliv.webhook_endpoint_id]);
  if (!ep) return errResp(404, "Webhook endpoint no longer exists");
  const updated = await attemptDelivery(deliv, ep);
  await auditIntegration("WEBHOOK_DELIVERY_RETRIED", "webhook_delivery", updated.id, {
    orgId: org.id,
    userId: user.id,
    details: { status: updated.status, attempt_count: num(updated.attempt_count) },
  });
  return j({
    id: updated.id,
    status: updated.status,
    attempt_count: num(updated.attempt_count),
    last_http_status: updated.last_http_status === null ? null : num(updated.last_http_status),
    last_error: updated.last_error || null,
  });
}

/* ------------------ Machine-to-Machine Builder API ------------------ */

async function authenticateIntegrationRequest(req: NextRequest): Promise<{ cred: any; intg: any; orgId: string } | NextResponse> {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return errResp(401, "Missing or invalid Authorization: Bearer <API_KEY> header.");
  }
  const rawKey = authHeader.slice(7).trim();
  if (!rawKey || rawKey.length < 16) {
    return errResp(401, "Invalid API key format.");
  }

  const keyHash = hashApiKey(rawKey);
  const cred = await sqlOne<any>(`select * from integration_credentials where api_key_hash = $1`, [keyHash]);
  if (!cred || !cred.is_active || cred.revoked_at) {
    return errResp(401, "API key is invalid or revoked.");
  }

  const intg = cred.integration_id
    ? await sqlOne<any>(`select * from integrations where id = $1`, [cred.integration_id])
    : await sqlOne<any>(`select * from integrations where org_id = $1`, [cred.org_id]);

  if (!intg || !intg.is_enabled) {
    return errResp(403, "Integration is disabled for this organisation.");
  }

  const now = Date.now();
  const bucket = (rateBuckets.get(cred.id) || []).filter((ts) => now - ts <= RATE_WINDOW_MS);
  if (bucket.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(cred.id, bucket);
    return errResp(429, "Rate limit exceeded.");
  }
  bucket.push(now);
  rateBuckets.set(cred.id, bucket);

  await sql(`update integration_credentials set last_used_at = now() where id = $1`, [cred.id]).catch(() => undefined);
  return { cred, intg, orgId: cred.org_id };
}

async function resolveProjectForOrg(orgId: string, projectInput: any, projectCode: string | undefined, deliveryLocation: string) {
  const candidates = [projectCode, projectInput?.code, projectInput?.id]
    .map((c) => String(c || "").trim())
    .filter(Boolean);
  for (const c of candidates) {
    const p = await sqlOne<any>(
      `select * from projects where org_id = $1 and (project_code = $2 or id = $2)`,
      [orgId, c]
    );
    if (p) return p;
  }
  if (projectInput && (projectInput.code || projectInput.name)) {
    const code = String(projectInput.code || `PRJ-${crypto.randomBytes(3).toString("hex").toUpperCase()}`).trim().slice(0, 50);
    return sqlOne<any>(
      `insert into projects (id, org_id, name, project_code, site_address, town, pincode, budget_paise, status, created_at, updated_at)
       values ($1, $2, $3, $4, $5, 'Nagercoil', '629001', 0, 'active', now(), now())
       returning *`,
      [newId("prj"), orgId, String(projectInput.name || code).slice(0, 255), code, deliveryLocation.slice(0, 255)]
    );
  }
  const direct = await sqlOne<any>(`select * from projects where org_id = $1 and project_code = 'PRJ-DIRECT'`, [orgId]);
  if (direct) return direct;
  return sqlOne<any>(
    `insert into projects (id, org_id, name, project_code, site_address, town, pincode, budget_paise, status, created_at, updated_at)
     values ($1, $2, 'Direct Requisitions (No Project)', 'PRJ-DIRECT', $3, 'Nagercoil', '629001', 0, 'active', now(), now())
     returning *`,
    [newId("prj"), orgId, deliveryLocation || "Kanyakumari District"]
  );
}

async function resolveCatalogRef(item: any) {
  let matId: string | null = null;
  let svcId: string | null = null;
  let resolvedName = String(item.material || item.material_name || "").trim();
  let resolvedSubcat = String(item.subcategory_name || "General").trim() || "General";

  const matRef = String(item.material_id || item.material_code || "").trim();
  if (matRef) {
    const mat = await sqlOne<any>(
      `select m.*, s.name as subcat_name from materials m
       left join material_subcategories s on s.id = m.subcategory_id
       where m.id = $1 or m.material_code = $1`,
      [matRef]
    );
    if (mat) {
      matId = mat.id;
      if (!resolvedName) resolvedName = mat.name;
      if (resolvedSubcat === "General" && mat.subcat_name) resolvedSubcat = mat.subcat_name;
    }
  }

  const svcRef = String(item.service_id || item.service_code || "").trim();
  if (svcRef) {
    const svc = await sqlOne<any>(
      `select s.*, sc.name as cat_name from services s
       left join service_categories sc on sc.id = s.service_category_id
       where s.id = $1 or s.service_code = $1 or s.slug = $1`,
      [svcRef]
    );
    if (svc) {
      svcId = svc.id;
      if (!resolvedName) resolvedName = svc.name;
      if (resolvedSubcat === "General" && svc.cat_name) resolvedSubcat = svc.cat_name;
    }
  }

  if (!matId && !svcId && resolvedName) {
    const exact = await sqlOne<any>(
      `select m.*, s.name as subcat_name from materials m
       left join material_subcategories s on s.id = m.subcategory_id
       where lower(m.name) = lower($1) limit 1`,
      [resolvedName]
    );
    if (exact) {
      matId = exact.id;
      if (resolvedSubcat === "General" && exact.subcat_name) resolvedSubcat = exact.subcat_name;
    } else {
      const alias = await sqlOne<any>(
        `select m.*, s.name as subcat_name from material_aliases ma
         join materials m on m.id = ma.material_id
         left join material_subcategories s on s.id = m.subcategory_id
         where lower(ma.alias_name) = lower($1) limit 1`,
        [resolvedName]
      );
      if (alias) {
        matId = alias.id;
        if (resolvedSubcat === "General" && alias.subcat_name) resolvedSubcat = alias.subcat_name;
      }
    }
  }

  return { matId, svcId, resolvedName: resolvedName || "Construction Item", resolvedSubcat };
}

async function resolveOrCreateExternalVendor(orgId: string, intgId: string, extIn: any): Promise<string | null> {
  const ref = String(extIn?.vendor_ref || "").trim();
  const name = String(extIn?.name || ref || "External Supplier").trim();
  const hint = extIn?.contact_hint ? String(extIn.contact_hint).trim() : null;
  if (!ref) return null;

  const existing = await sqlOne<any>(
    `select * from external_vendor_references where org_id = $1 and external_vendor_ref = $2`,
    [orgId, ref]
  );
  if (existing?.shadow_vendor_id) return existing.shadow_vendor_id;

  const shadow = await sqlOne<any>(
    `insert into vendors
      (id, org_id, name, phone, contact_person, address, town, pincode, district, state, products_summary,
       is_verified, verification_status, whatsapp_opt_in, is_active, is_public_directory, lead_origin,
       duplicate_review_status, created_at, updated_at)
     values ($1, $2, $3, $4, $3, 'Builder External Vendor', 'Nagercoil', '629001', 'Kanyakumari', 'Tamil Nadu',
             'Builder-supplied external vendor contact', false, 'unverified', false, true, false,
             'builder_external', 'clear', now(), now())
     returning id`,
    [newId("vnd"), orgId, name.slice(0, 255), (hint || "0000000000").slice(0, 50)]
  );

  await sql(
    `insert into external_vendor_references
      (id, org_id, integration_id, external_vendor_ref, vendor_name, contact_hint, shadow_vendor_id, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, now(), now())`,
    [newId("evr"), orgId, intgId, ref.slice(0, 128), name.slice(0, 255), hint?.slice(0, 255) || null, shadow.id]
  );
  return shadow.id;
}

export async function handleInboundRequirement(req: NextRequest, body: any) {
  const auth = await authenticateIntegrationRequest(req);
  if (auth instanceof Response) return auth;
  const { intg, orgId } = auth;

  const idemKey = String(req.headers.get("idempotency-key") || "").trim();
  if (!idemKey) return errResp(422, "Idempotency-Key header is required.");

  const builderRef = String(body?.builder_reference || "").trim();
  if (!builderRef) return errResp(422, "builder_reference is required.");
  const delivLoc = String(body?.delivery_location || "").trim();
  if (!delivLoc) return errResp(422, "delivery_location is required.");
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) return errResp(422, "At least one material or service item is required.");

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const hasRef = Boolean(String(it?.material || it?.material_name || it?.material_id || it?.material_code || it?.service_id || it?.service_code || "").trim());
    if (!hasRef) return errResp(422, `Item #${i + 1}: material name or code is required.`);
    if (Math.trunc(num(it?.quantity)) <= 0) return errResp(422, `Item #${i + 1}: quantity must be greater than zero.`);
    if (!String(it?.unit || "").trim()) return errResp(422, `Item #${i + 1}: unit is required.`);
  }

  const reqHash = crypto.createHash("sha256").update(JSON.stringify(canonicalSortJson(body)), "utf8").digest("hex");

  const existingIdem = await sqlOne<any>(
    `select * from inbound_idempotency_records where integration_id = $1 and idempotency_key = $2`,
    [intg.id, idemKey]
  );
  if (existingIdem) {
    if (existingIdem.request_hash !== reqHash) {
      return errResp(409, "Idempotency-Key reused with a different request payload.");
    }
    const stored = JSON.parse(existingIdem.response_body || "{}");
    return j({ detail: "Duplicate idempotency key; returning existing requirement.", duplicate: true, ...stored }, 200);
  }

  const existingExt = await sqlOne<any>(
    `select * from requirements where org_id = $1 and external_id = $2`,
    [orgId, builderRef]
  );
  if (existingExt) {
    const existingRfq = await sqlOne<any>(
      `select * from rfqs where requirement_id = $1 order by revision desc limit 1`,
      [existingExt.id]
    );
    return j(
      {
        detail: "Duplicate builder_reference; returning existing requirement.",
        duplicate: true,
        nanjil_requirement_id: existingExt.requirement_code || existingExt.id,
        requirement_id: existingExt.id,
        nanjil_rfq_id: existingRfq?.rfq_number || null,
        rfq_id: existingRfq?.id || null,
        status: existingExt.status,
      },
      409
    );
  }

  const project = await resolveProjectForOrg(orgId, body?.project, body?.project_code, delivLoc);
  const orgUser = await sqlOne<any>(`select * from users where org_id = $1 order by created_at asc limit 1`, [orgId]);
  if (!orgUser) return errResp(422, "No active user account exists in the builder organisation.");

  const reqTitle = String(body?.title || "").trim() || `${String(intg.provider).toUpperCase()} Indent ${builderRef}`;
  let newReq: any = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const reqCode = await nextSeqCode(todayCode("REQ"), "requirements", "requirement_code", 3);
    try {
      newReq = await sqlOne<any>(
        `insert into requirements
          (id, requirement_code, org_id, project_id, title, source, integration_id, external_id, status,
           delivery_address, delivery_date, created_by, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, 'rfq_created', $9, $10, $11, now(), now())
         returning *`,
        [
          newId("req"),
          reqCode,
          orgId,
          project.id,
          reqTitle.slice(0, 255),
          intg.provider,
          intg.id,
          builderRef,
          delivLoc,
          body?.required_by ? String(body.required_by) : null,
          orgUser.id,
        ]
      );
      break;
    } catch (error: any) {
      if (isUniqueViolation(error, ["requirement_code", "ix_requirements_requirement_code"]) && attempt < 9) continue;
      throw error;
    }
  }

  const lineItems: any[] = [];
  for (const item of items) {
    const ref = await resolveCatalogRef(item);
    const rliId = newId("rli");
    await sql(
      `insert into requirement_line_items
        (id, requirement_id, material_id, service_id, material_name, subcategory_name, quantity, unit, spec_notes)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        rliId,
        newReq.id,
        ref.matId,
        ref.svcId,
        ref.resolvedName.slice(0, 255),
        ref.resolvedSubcat.slice(0, 255),
        Math.trunc(num(item.quantity)),
        String(item.unit).trim().slice(0, 50),
        String(item.specifications || item.spec_notes || "").trim() || null,
      ]
    );
    lineItems.push({ id: rliId });
  }

  let newRfq: any = null;
  const rfqWindowRaw = body?.comparison_window_minutes;
  const rfqWindow =
    rfqWindowRaw !== undefined && rfqWindowRaw !== null && String(rfqWindowRaw).trim() !== ""
      ? Math.min(Math.max(0, Math.trunc(num(rfqWindowRaw))), MAX_COMPARISON_WINDOW_MINUTES)
      : null;
  const insertRfq = async (rfqNum: string, withWindow: boolean) =>
    withWindow
      ? sqlOne<any>(
          `insert into rfqs
            (id, org_id, requirement_id, rfq_number, revision, title, status, submission_deadline, delivery_address, instructions, comparison_window_minutes, created_at, updated_at)
           values ($1, $2, $3, $4, 1, $5, 'open', $6, $7, $8, $9, now(), now())
           returning *`,
          [
            newId("rfq"),
            orgId,
            newReq.id,
            rfqNum,
            `RFQ: ${reqTitle}`.slice(0, 255),
            body?.submission_deadline || body?.required_by || null,
            delivLoc,
            String(body?.instructions || "Please submit unit rates, GST %, and delivery timeline.").trim(),
            rfqWindow,
          ]
        )
      : sqlOne<any>(
          `insert into rfqs
            (id, org_id, requirement_id, rfq_number, revision, title, status, submission_deadline, delivery_address, instructions, created_at, updated_at)
           values ($1, $2, $3, $4, 1, $5, 'open', $6, $7, $8, now(), now())
           returning *`,
          [
            newId("rfq"),
            orgId,
            newReq.id,
            rfqNum,
            `RFQ: ${reqTitle}`.slice(0, 255),
            body?.submission_deadline || body?.required_by || null,
            delivLoc,
            String(body?.instructions || "Please submit unit rates, GST %, and delivery timeline.").trim(),
          ]
        );
  for (let attempt = 0; attempt < 10; attempt++) {
    const rfqNum = await nextSeqCode(yearPrefix("RFQ-NGL"), "rfqs", "rfq_number", 4);
    try {
      newRfq = rfqWindow !== null ? await insertRfq(rfqNum, true).catch((err: any) => {
        const msg = String(err?.message || "").toLowerCase();
        if (msg.includes("comparison_window_minutes") || msg.includes("no such column")) {
          return insertRfq(rfqNum, false);
        }
        throw err;
      }) : await insertRfq(rfqNum, false);
      break;
    } catch (error: any) {
      if (isUniqueViolation(error, ["rfq_number", "ix_rfqs_rfq_number"]) && attempt < 9) continue;
      throw error;
    }
  }

  for (const rli of lineItems) {
    await sql(`insert into rfq_line_items (id, rfq_id, requirement_line_item_id) values ($1, $2, $3)`, [newId("rfl"), newRfq.id, rli.id]);
    await sql(`insert into active_rfq_line_item_claims (id, requirement_line_item_id, rfq_id, created_at) values ($1, $2, $3, now())`, [newId("arc"), rli.id, newRfq.id]);
  }

  const invitedIds = new Set<string>();
  for (const vid of Array.isArray(body?.nanjil_vendor_ids) ? body.nanjil_vendor_ids : []) {
    const v = await sqlOne<any>(`select id from vendors where id = $1 and is_active = true and is_public_directory = true`, [String(vid).trim()]);
    if (v && !invitedIds.has(v.id)) {
      invitedIds.add(v.id);
      await sql(
        `insert into rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at)
         values ($1, $2, $3, 'invited', now(), now()) on conflict (rfq_id, vendor_id) do nothing`,
        [newId("rvi"), newRfq.id, v.id]
      );
    }
  }
  for (const extIn of Array.isArray(body?.external_vendors) ? body.external_vendors : []) {
    const svid = await resolveOrCreateExternalVendor(orgId, intg.id, extIn);
    if (svid && !invitedIds.has(svid)) {
      invitedIds.add(svid);
      await sql(
        `insert into rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at)
         values ($1, $2, $3, 'invited', now(), now()) on conflict (rfq_id, vendor_id) do nothing`,
        [newId("rvi"), newRfq.id, svid]
      );
    }
  }

  const respPayload = {
    nanjil_requirement_id: newReq.requirement_code,
    requirement_id: newReq.id,
    nanjil_rfq_id: newRfq.rfq_number,
    rfq_id: newRfq.id,
    revision: 1,
    status: "rfq_created",
    invited_vendors_count: invitedIds.size,
  };

  await sql(
    `insert into inbound_idempotency_records
      (id, integration_id, org_id, idempotency_key, request_hash, entity_type, entity_id, response_status, response_body, created_at, updated_at)
     values ($1, $2, $3, $4, $5, 'requirement', $6, 200, $7, now(), now())`,
    [newId("iir"), intg.id, orgId, idemKey, reqHash, newReq.id, JSON.stringify(respPayload)]
  );

  await auditIntegration("INTEGRATION_REQUIREMENT_CREATED", "requirement", newReq.id, {
    orgId,
    details: { builder_reference: builderRef, rfq_number: newRfq.rfq_number, invited: invitedIds.size },
  });

  await emitIntegrationEventBestEffort({
    orgId,
    eventType: "rfq.created",
    entityType: "rfq",
    entityId: newRfq.id,
    rfq: newRfq,
    reqRow: newReq,
  });

  // Start the quotation window for this RFQ (30 minutes by default or the
  // per-RFQ/integration override). A durable scheduled job is processed later
  // by the cron worker; nothing is kept in process memory.
  await scheduleComparisonWindowIfConfigured(orgId, newRfq);

  return j(respPayload, 200);
}

export async function handleReviseRfq(req: NextRequest, rfqRef: string, body: any) {
  const auth = await authenticateIntegrationRequest(req);
  if (auth instanceof Response) return auth;
  const { orgId } = auth;

  const oldRfq = await sqlOne<any>(
    `select * from rfqs where org_id = $1 and (id = $2 or rfq_number = $2)`,
    [orgId, rfqRef]
  );
  if (!oldRfq) return errResp(404, "RFQ not found");
  if (["awarded", "cancelled"].includes(String(oldRfq.status || "").toLowerCase())) {
    return errResp(400, `Cannot create a new revision for RFQ in status '${oldRfq.status}'.`);
  }

  const reqRow = await sqlOne<any>(`select * from requirements where id = $1`, [oldRfq.requirement_id]);
  if (!reqRow) return errResp(404, "Parent requirement not found");

  await sql(`update rfqs set status = 'closed', updated_at = now() where id = $1`, [oldRfq.id]);
  await sql(`delete from active_rfq_line_item_claims where rfq_id = $1`, [oldRfq.id]);

  let newItemIds: string[] = [];
  if (Array.isArray(body?.items) && body.items.length > 0) {
    for (const item of body.items) {
      if (Math.trunc(num(item?.quantity)) <= 0) return errResp(422, "Revised line items require positive quantity.");
      const ref = await resolveCatalogRef(item);
      const rliId = newId("rli");
      await sql(
        `insert into requirement_line_items
          (id, requirement_id, material_id, service_id, material_name, subcategory_name, quantity, unit, spec_notes)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          rliId,
          reqRow.id,
          ref.matId,
          ref.svcId,
          ref.resolvedName.slice(0, 255),
          ref.resolvedSubcat.slice(0, 255),
          Math.trunc(num(item.quantity)),
          String(item.unit || "Unit").trim().slice(0, 50),
          String(item.specifications || item.spec_notes || "").trim() || null,
        ]
      );
      newItemIds.push(rliId);
    }
  } else {
    const oldLines = await sql<any>(`select requirement_line_item_id from rfq_line_items where rfq_id = $1`, [oldRfq.id]);
    newItemIds = oldLines.map((l) => l.requirement_line_item_id);
  }

  const rfqNum = await nextSeqCode(yearPrefix("RFQ-NGL"), "rfqs", "rfq_number", 4);
  const newRevision = (num(oldRfq.revision) || 1) + 1;
  const windowRaw = body?.comparison_window_minutes !== undefined ? body.comparison_window_minutes : oldRfq.comparison_window_minutes;
  const rfqWindow =
    windowRaw !== undefined && windowRaw !== null && String(windowRaw).trim() !== ""
      ? Math.min(Math.max(0, Math.trunc(num(windowRaw))), MAX_COMPARISON_WINDOW_MINUTES)
      : null;
  const revisionParams = [
    newId("rfq"),
    orgId,
    reqRow.id,
    rfqNum,
    newRevision,
    oldRfq.id,
    String(body?.title || oldRfq.title || "").slice(0, 255),
    body?.submission_deadline || oldRfq.submission_deadline || null,
    body?.delivery_location || oldRfq.delivery_address || null,
    body?.instructions || oldRfq.instructions || null,
  ];
  let newRfq: any;
  const insertRevision = (withWindow: boolean) =>
    withWindow
      ? sqlOne<any>(
          `insert into rfqs
            (id, org_id, requirement_id, rfq_number, revision, parent_rfq_id, title, status, submission_deadline, delivery_address, instructions, comparison_window_minutes, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, 'open', $8, $9, $10, $11, now(), now())
           returning *`,
          [...revisionParams, rfqWindow]
        )
      : sqlOne<any>(
          `insert into rfqs
            (id, org_id, requirement_id, rfq_number, revision, parent_rfq_id, title, status, submission_deadline, delivery_address, instructions, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, 'open', $8, $9, $10, now(), now())
           returning *`,
          revisionParams
        );
  if (rfqWindow !== null) {
    newRfq = await insertRevision(true).catch((err: any) => {
      const msg = String(err?.message || "").toLowerCase();
      if (msg.includes("comparison_window_minutes") || msg.includes("no such column")) {
        return insertRevision(false);
      }
      throw err;
    });
  } else {
    newRfq = await insertRevision(false);
  }

  for (const rliId of newItemIds) {
    await sql(`insert into rfq_line_items (id, rfq_id, requirement_line_item_id) values ($1, $2, $3)`, [newId("rfl"), newRfq.id, rliId]);
    await sql(`insert into active_rfq_line_item_claims (id, requirement_line_item_id, rfq_id, created_at) values ($1, $2, $3, now())`, [newId("arc"), rliId, newRfq.id]);
  }

  const oldInvs = await sql<any>(`select vendor_id, status from rfq_vendor_invitations where rfq_id = $1`, [oldRfq.id]);
  for (const inv of oldInvs) {
    if (inv.status !== "declined") {
      await sql(
        `insert into rfq_vendor_invitations (id, rfq_id, vendor_id, status, created_at, updated_at)
         values ($1, $2, $3, 'invited', now(), now()) on conflict (rfq_id, vendor_id) do nothing`,
        [newId("rvi"), newRfq.id, inv.vendor_id]
      );
    }
  }

  await emitIntegrationEventBestEffort({
    orgId,
    eventType: "rfq.created",
    entityType: "rfq",
    entityId: newRfq.id,
    rfq: newRfq,
    reqRow,
  });

  await scheduleComparisonWindowIfConfigured(orgId, newRfq);

  return j({
    status: "revised",
    previous_rfq_id: oldRfq.id,
    rfq_id: newRfq.id,
    nanjil_rfq_id: newRfq.rfq_number,
    revision: newRevision,
  });
}

export async function handleIntegrationGetRequirement(req: NextRequest, reqRef: string) {
  const auth = await authenticateIntegrationRequest(req);
  if (auth instanceof Response) return auth;
  const { orgId } = auth;

  const row = await sqlOne<any>(
    `select * from requirements where org_id = $1 and (id = $2 or requirement_code = $2 or external_id = $2)`,
    [orgId, reqRef]
  );
  if (!row) return errResp(404, "Requirement not found");
  const rfqs = await sql<any>(`select * from rfqs where requirement_id = $1 order by revision desc`, [row.id]);
  return j({
    requirement_id: row.id,
    nanjil_requirement_id: row.requirement_code,
    builder_reference: row.external_id,
    title: row.title,
    status: row.status,
    rfqs: rfqs.map((q) => ({
      rfq_id: q.id,
      nanjil_rfq_id: q.rfq_number,
      revision: num(q.revision) || 1,
      status: q.status,
    })),
  });
}

export async function handleIntegrationGetRfq(req: NextRequest, rfqRef: string) {
  const auth = await authenticateIntegrationRequest(req);
  if (auth instanceof Response) return auth;
  const { orgId } = auth;

  const rfq = await sqlOne<any>(
    `select * from rfqs where org_id = $1 and (id = $2 or rfq_number = $2)`,
    [orgId, rfqRef]
  );
  if (!rfq) return errResp(404, "RFQ not found");
  const invs = await sql<any>(
    `select i.vendor_id, v.name as vendor_name, evr.external_vendor_ref
     from rfq_vendor_invitations i
     left join vendors v on v.id = i.vendor_id
     left join external_vendor_references evr on evr.org_id = $2 and evr.shadow_vendor_id = i.vendor_id
     where i.rfq_id = $1`,
    [rfq.id, orgId]
  );
  const base = publicBaseUrl();
  return j({
    rfq_id: rfq.id,
    nanjil_rfq_id: rfq.rfq_number,
    revision: num(rfq.revision) || 1,
    parent_rfq_id: rfq.parent_rfq_id || null,
    status: rfq.status,
    title: rfq.title,
    quote_links: invs.map((inv) => {
      const tok = signVendorInviteToken(rfq.id, inv.vendor_id);
      const signedPath = `/quote/${rfq.id}?t=${encodeURIComponent(tok)}`;
      return {
        vendor_source: inv.external_vendor_ref ? "external" : "nanjilbuilds",
        vendor_ref: inv.external_vendor_ref || inv.vendor_id,
        vendor_id: inv.vendor_id,
        vendor_name: inv.vendor_name || "Supplier",
        signed_path: signedPath,
        url: `${base}${signedPath}`,
      };
    }),
  });
}

export async function handleIntegrationGetRfqQuotes(req: NextRequest, rfqRef: string) {
  const auth = await authenticateIntegrationRequest(req);
  if (auth instanceof Response) return auth;
  const { orgId } = auth;

  const rfq = await sqlOne<any>(
    `select * from rfqs where org_id = $1 and (id = $2 or rfq_number = $2)`,
    [orgId, rfqRef]
  );
  if (!rfq) return errResp(404, "RFQ not found");
  return j(await buildRfqComparisonData(rfq));
}

export async function handleIntegrationSelectQuotation(req: NextRequest, rfqRef: string, body: any) {
  const auth = await authenticateIntegrationRequest(req);
  if (auth instanceof Response) return auth;
  const { cred, orgId } = auth;

  const idemKey = String(req.headers.get("idempotency-key") || "").trim();
  const requestHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalSortJson({ rfq: rfqRef, body })), "utf8")
    .digest("hex");

  if (idemKey) {
    const existingIdem = await sqlOne<any>(
      `select * from inbound_idempotency_records where integration_id = $1 and idempotency_key = $2`,
      [cred.integration_id, idemKey]
    );
    if (existingIdem) {
      if (existingIdem.request_hash !== requestHash) {
        return errResp(409, "Idempotency-Key reused with a different request payload.");
      }
      const stored = JSON.parse(existingIdem.response_body || "{}");
      return j({ detail: "Duplicate idempotency key; returning the existing selection.", duplicate: true, ...stored }, 200);
    }
  }

  const rfq = await sqlOne<any>(
    `select * from rfqs where org_id = $1 and (id = $2 or rfq_number = $2)`,
    [orgId, rfqRef]
  );
  if (!rfq) return errResp(404, "RFQ not found");

  const quoteRef = String(
    body?.quotation_reference || body?.quote_reference || body?.quotation_id || body?.quote_id || body?.quote_number || ""
  ).trim();
  if (!quoteRef) return errResp(422, "quotation_reference (NanjilBuilds quote number or quote id) is required.");

  const quote = await sqlOne<any>(
    `select * from quotes where (id = $1 or quote_number = $1) and rfq_id = $2`,
    [quoteRef, rfq.id]
  );
  if (!quote) return errResp(404, "Quotation not found for this RFQ.");

  const existingPo = await sqlOne<any>(
    `select id, po_number, status from purchase_orders
     where org_id = $1 and (quote_id = $2 or (rfq_id = $3 and lower(status) <> 'cancelled'))
     order by created_at asc limit 1`,
    [orgId, quote.id, rfq.id]
  );
  if (existingPo) {
    return j(
      {
        detail: "A Purchase Order already exists for this RFQ or quotation.",
        status: "already_awarded",
        po_id: existingPo.id,
        po_number: existingPo.po_number,
        po_status: existingPo.status,
        nanjil_rfq_id: rfq.rfq_number,
        quotation_reference: quote.quote_number,
      },
      409
    );
  }

  let actorUserId = cred.created_by ? String(cred.created_by) : "";
  if (actorUserId) {
    const actor = await sqlOne<any>(
      `select id from users where id = $1 and org_id = $2 and is_active = true`,
      [actorUserId, orgId]
    );
    if (!actor) actorUserId = "";
  }
  if (!actorUserId) {
    const fallback = await sqlOne<any>(
      `select id from users where org_id = $1 and is_active = true order by created_at asc limit 1`,
      [orgId]
    );
    actorUserId = fallback?.id ? String(fallback.id) : "";
  }
  if (!actorUserId) return errResp(422, "No active user account exists in the builder organisation.");

  let awarded: any;
  try {
    awarded = await awardQuoteCore({
      quoteId: quote.id,
      actorUserId,
      actorOrgId: orgId,
      isAdmin: false,
      notes: body?.notes ? String(body.notes) : null,
      creditFirstApproval: false,
    });
  } catch (error: any) {
    if (error instanceof PurchaseAwardError) return errResp(error.status, error.message);
    throw error;
  }

  const respPayload = {
    ...awarded,
    rfq_id: rfq.id,
    nanjil_rfq_id: rfq.rfq_number,
    quotation_reference: quote.quote_number,
    quotation_id: quote.id,
    vendor_id: quote.vendor_id,
    requires_manual_approval: awarded.po_status === "pending_approval",
  };

  if (idemKey) {
    await sql(
      `insert into inbound_idempotency_records
        (id, integration_id, org_id, idempotency_key, request_hash, entity_type, entity_id, response_status, response_body, created_at, updated_at)
       values ($1, $2, $3, $4, $5, 'purchase_order', $6, 200, $7, now(), now())`,
      [newId("iir"), cred.integration_id, orgId, idemKey, requestHash, awarded.po_id, JSON.stringify(respPayload)]
    );
  }

  await auditIntegration("INTEGRATION_QUOTATION_SELECTED", "purchase_order", awarded.po_id, {
    orgId,
    userId: actorUserId,
    details: {
      rfq_number: rfq.rfq_number,
      quote_number: quote.quote_number,
      po_number: awarded.po_number,
      po_status: awarded.po_status,
      required_approvals: awarded.required_approvals,
      source: "builder_api",
    },
  });

  try {
    const poRow = await sqlOne<any>(`select * from purchase_orders where id = $1`, [awarded.po_id]);
    const reqRow = rfq.requirement_id
      ? await sqlOne<any>(`select * from requirements where id = $1`, [rfq.requirement_id])
      : null;
    if (poRow) {
      await emitIntegrationEventBestEffort({
        orgId,
        eventType: "purchase_order.created",
        entityType: "purchase_order",
        entityId: poRow.id,
        rfq,
        reqRow,
        po: poRow,
      });
    }
  } catch {
    // Outbound integration events are best-effort and must never block a selection.
  }

  return j(respPayload, 200);
}
