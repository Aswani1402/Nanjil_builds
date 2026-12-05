import crypto from "crypto";
import { sqlOne } from "@/lib/neon";

const INSECURE_PLACEHOLDER_SECRETS = new Set([
  "nanjilbuilds_super_secure_secret_key_kanyakumari_2026",
  "changeme",
  "secret",
  "test-secret",
  "default-secret",
]);

export class SigningConfigError extends Error {
  status = 500;
  constructor(message = "Server signing secret is not configured.") {
    super(message);
    this.name = "SigningConfigError";
  }
}

function validateSecretValue(raw: string | undefined, label: string): string {
  const val = (raw || "").trim();
  if (!val || val.length < 16 || INSECURE_PLACEHOLDER_SECRETS.has(val)) {
    throw new SigningConfigError(`${label} is missing or invalid on the server.`);
  }
  return val;
}

export function getJwtSigningSecret(): string {
  const raw = process.env.JWT_SECRET_KEY || process.env.SECRET_KEY;
  return validateSecretValue(raw, "Session signing secret");
}

export function getVendorInviteSigningKey(): Buffer {
  const dedicated = (process.env.RFQ_INVITE_SECRET || "").trim();
  if (dedicated) {
    return Buffer.from(validateSecretValue(dedicated, "RFQ invite signing secret"), "utf8");
  }
  const baseSecret = getJwtSigningSecret();
  return crypto.createHmac("sha256", baseSecret).update("nanjilbuilds:rfq_vendor_invite:v1").digest();
}

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface SessionUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  org_id: string;
  org_type: string | null;
  org_name: string | null;
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function signWithKey(data: string, key: string | Buffer): string {
  return crypto.createHmac("sha256", key).update(data).digest("base64url");
}

export function signToken(payload: Record<string, any>, ttlSeconds = TOKEN_TTL_SECONDS): string {
  const secret = getJwtSigningSecret();
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const body = { ...payload, iat: now, exp: now + ttlSeconds };
  const segment = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(body))}`;
  return `${segment}.${signWithKey(segment, secret)}`;
}

const VENDOR_INVITE_TTL_SECONDS = 60 * 60 * 24 * 30;

export function signVendorInviteToken(rfqId: string, vendorId: string): string {
  const key = getVendorInviteSigningKey();
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const body = {
    kind: "vendor_invite",
    rfq_id: rfqId,
    vendor_id: vendorId,
    iat: now,
    exp: now + VENDOR_INVITE_TTL_SECONDS,
  };
  const segment = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(body))}`;
  return `${segment}.${signWithKey(segment, key)}`;
}

export function verifyVendorInviteToken(
  token: string,
  expectedRfqId?: string
): { rfq_id: string; vendor_id: string } | null {
  const key = getVendorInviteSigningKey();
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const segment = `${parts[0]}.${parts[1]}`;
  const expected = signWithKey(segment, key);
  if (expected.length !== parts[2].length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts[2]))) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!payload || payload.kind !== "vendor_invite") return null;
    if (payload.exp && Date.now() / 1000 > payload.exp) return null;
    if (!payload.rfq_id || !payload.vendor_id) return null;
    if (expectedRfqId && payload.rfq_id !== expectedRfqId) return null;
    return {
      rfq_id: String(payload.rfq_id),
      vendor_id: String(payload.vendor_id),
    };
  } catch {
    return null;
  }
}

export function verifyToken(token: string): Record<string, any> | null {
  const secret = getJwtSigningSecret();
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const segment = `${parts[0]}.${parts[1]}`;
  const expected = signWithKey(segment, secret);
  if (expected.length !== parts[2].length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts[2]))) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (payload.exp && Date.now() / 1000 > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const dk = crypto.pbkdf2Sync(password, salt, 600000, 32, "sha256").toString("hex");
  return `pbkdf2:sha256:600000$${salt}$${dk}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored) return false;
  if (stored.startsWith("pbkdf2:sha256:")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const salt = parts[1];
    const expected = parts[2];
    const dk = crypto.pbkdf2Sync(password, salt, 600000, 32, "sha256").toString("hex");
    if (dk.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(dk), Buffer.from(expected));
  }
  const legacy = crypto.createHash("sha256").update(password).digest("hex");
  if (legacy.length !== stored.length) return false;
  return crypto.timingSafeEqual(Buffer.from(legacy), Buffer.from(stored));
}

export async function getAuthUser(request: Request): Promise<SessionUser | null> {
  const header = request.headers.get("authorization") || "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload || !payload.sub) return null;

  const row = await sqlOne<any>(
    `select u.id, u.email, u.full_name, u.role, u.org_id, u.token_version, o.org_type, o.name as org_name
     from users u left join organizations o on o.id = u.org_id
     where u.id = $1 and u.is_active = true`,
    [payload.sub]
  );
  if (!row) return null;

  // Tokens are bound to the user's current token_version. Logout/password change/disable
  // bumps the version and invalidates every previously issued JWT.
  const claimVersion = Number(payload.tv || 0);
  const currentVersion = Number(row.token_version || 0);
  if (claimVersion !== currentVersion) return null;

  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    org_id: row.org_id,
    org_type: row.org_type || null,
    org_name: row.org_name || null,
  };
}

export function isBuilder(user: SessionUser): boolean {
  return user.role === "admin" || user.role === "buyer" || user.role === "approver" || user.org_type === "builder";
}

export function isVendor(user: SessionUser): boolean {
  return user.role === "vendor" || user.role === "vendor_admin" || user.org_type === "vendor";
}
