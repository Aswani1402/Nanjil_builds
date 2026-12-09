import { NextRequest, NextResponse } from "next/server";
import { dbConfigured, newId, sql, sqlOne } from "@/lib/neon";
import crypto from "crypto";
import { getJwtSigningSecret, hashPassword, signToken } from "@/lib/server-auth";

export const GOOGLE_STATE_COOKIE_NAME = "nb_google_oauth_state";
const GOOGLE_STATE_COOKIE = GOOGLE_STATE_COOKIE_NAME;
const GOOGLE_STATE_TTL_SECONDS = 10 * 60;

function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production" ||
    String(process.env.VERCEL_TARGET_ENV || "").toLowerCase() === "production"
  );
}

function normalizeConfiguredOrigin(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (isProductionRuntime() && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function trustedForwardedOrigin(request: NextRequest): string | null {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")
    .map((value) => value.trim())
    .find(Boolean);
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")
    .map((value) => value.trim().toLowerCase())
    .find(Boolean);
  if (!forwardedHost || !["http", "https"].includes(forwardedProto || "")) return null;
  if (isProductionRuntime() && forwardedProto !== "https") return null;
  try {
    const url = new URL(`${forwardedProto}://${forwardedHost}`);
    return url.origin;
  } catch {
    return null;
  }
}

export function getGoogleOAuthOrigin(request: NextRequest): string {
  const configuredOrigin =
    normalizeConfiguredOrigin(process.env.GOOGLE_OAUTH_ORIGIN) ||
    normalizeConfiguredOrigin(process.env.NEXT_PUBLIC_APP_URL) ||
    normalizeConfiguredOrigin(process.env.NEXT_PUBLIC_SITE_URL) ||
    normalizeConfiguredOrigin(process.env.APP_URL);
  if (configuredOrigin) return configuredOrigin;

  const forwarded = trustedForwardedOrigin(request);
  if (forwarded) return forwarded;

  const url = new URL(request.url);
  // Google Cloud Console registered http://localhost:3000/api/auth/callback/google
  if (url.hostname === "127.0.0.1") {
    return `${url.protocol}//localhost${url.port ? `:${url.port}` : ""}`;
  }
  return url.origin;
}

function stateSigningKey(): Buffer {
  return crypto
    .createHmac("sha256", getJwtSigningSecret())
    .update("nanjilbuilds:google_oauth_state:v2")
    .digest();
}

function signGoogleState(payload: Record<string, any>): string {
  const segment = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", stateSigningKey()).update(segment).digest("base64url");
  return `${segment}.${signature}`;
}

export type GoogleOAuthState = {
  role: "builder" | "vendor";
  next: string;
  nonce: string;
  exp: number;
};

export function sanitizeGoogleNextPath(raw: unknown): string {
  const value = String(raw || "").trim();
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "";
  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return "";
  try {
    const parsed = new URL(value, "https://nanjilbuilds.invalid");
    if (parsed.origin !== "https://nanjilbuilds.invalid") return "";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "";
  }
}

export function createGoogleOAuthState(role: "builder" | "vendor", nextRaw?: string | null): string {
  const now = Math.floor(Date.now() / 1000);
  return signGoogleState({
    kind: "google_oauth_state",
    role,
    next: sanitizeGoogleNextPath(nextRaw),
    nonce: crypto.randomBytes(24).toString("base64url"),
    iat: now,
    exp: now + GOOGLE_STATE_TTL_SECONDS,
  });
}

export function verifyGoogleOAuthState(
  stateRaw: string | null,
  cookieState: string | null
): GoogleOAuthState | null {
  if (!stateRaw || !cookieState) return null;
  const cookieBuf = Buffer.from(cookieState);
  const stateBuf = Buffer.from(stateRaw);
  if (cookieBuf.length !== stateBuf.length || !crypto.timingSafeEqual(cookieBuf, stateBuf)) return null;
  const parts = stateRaw.split(".");
  if (parts.length !== 2) return null;
  const [segment, signature] = parts;
  const expected = crypto.createHmac("sha256", stateSigningKey()).update(segment).digest("base64url");
  const expectedBuf = Buffer.from(expected);
  const suppliedBuf = Buffer.from(signature);
  if (expectedBuf.length !== suppliedBuf.length || !crypto.timingSafeEqual(expectedBuf, suppliedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
    if (payload.kind !== "google_oauth_state") return null;
    if (!payload.nonce || typeof payload.nonce !== "string") return null;
    if (!payload.exp || Date.now() / 1000 > Number(payload.exp)) return null;
    return {
      role: payload.role === "vendor" ? "vendor" : "builder",
      next: sanitizeGoogleNextPath(payload.next),
      nonce: String(payload.nonce),
      exp: Number(payload.exp),
    };
  } catch {
    return null;
  }
}

export function googleStateCookieOptions(request: NextRequest) {
  const origin = getGoogleOAuthOrigin(request);
  const secure = origin.startsWith("https://") || isProductionRuntime();
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/api",
    maxAge: GOOGLE_STATE_TTL_SECONDS,
  };
}

export function clearGoogleStateCookie(response: NextResponse, request: NextRequest) {
  const options = googleStateCookieOptions(request);
  response.cookies.set(GOOGLE_STATE_COOKIE, "", { ...options, maxAge: 0, expires: new Date(0) });
  return response;
}

export function getGoogleRedirectUri(request: NextRequest): string {
  return `${getGoogleOAuthOrigin(request)}/api/auth/callback/google`;
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "org";
}

export async function handleGoogleCallback(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error");
  const origin = getGoogleOAuthOrigin(request);
  const redirectUri = getGoogleRedirectUri(request);
  const cookieState = request.cookies.get(GOOGLE_STATE_COOKIE)?.value || null;
  const verifiedState = verifyGoogleOAuthState(url.searchParams.get("state"), cookieState);
  const role = verifiedState?.role || "builder";
  const nextPath = verifiedState?.next || "";
  const authUrl = (errorCode: string) => {
    const params = new URLSearchParams({ error: errorCode });
    if (role === "vendor") params.set("role", "vendor");
    if (nextPath) params.set("next", nextPath);
    return `${origin}/auth?${params.toString()}`;
  };
  const fail = (errorCode: string) => clearGoogleStateCookie(NextResponse.redirect(authUrl(errorCode)), request);

  if (oauthError) {
    return fail(oauthError === "access_denied" ? "google_cancelled" : "google_failed");
  }
  if (!verifiedState) {
    return fail("google_state_invalid");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!code || !clientId || !clientSecret) {
    return fail("google_unavailable");
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
    });
    const tokenData: any = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      return fail("google_token");
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile: any = await profileRes.json();
    const email = String(profile.email || "").toLowerCase();
    if (!profileRes.ok || !email) {
      return fail("google_profile");
    }

    let user: any = null;

    if (dbConfigured()) {
      user = await sqlOne<any>(
        `select u.id, u.email, u.full_name, u.role, u.org_id, u.token_version, o.name as org_name, o.org_type
         from users u left join organizations o on o.id = u.org_id
         where lower(u.email) = $1 and u.is_active = true`,
        [email]
      );

      if (!user) {
        const orgId = newId("org");
        const userId = newId("usr");
        const fullName = String(profile.name || email.split("@")[0]);
        const newRole = role === "vendor" ? "vendor_admin" : "buyer";
        const orgName = `${fullName} ${role === "vendor" ? "Vendor Group" : "Builder Group"}`;
        const slug = `${slugify(fullName)}-${orgId.slice(-6).toLowerCase()}`;

        await sql(
          `insert into organizations (id, name, slug, org_type, is_active, created_at, updated_at)
           values ($1, $2, $3, $4, true, now(), now())`,
          [orgId, orgName, slug, role]
        );
        await sql(
          `insert into users (id, org_id, email, phone, hashed_password, full_name, role, is_active, is_verified, token_version, created_at, updated_at)
           values ($1, $2, $3, null, $4, $5, $6, true, true, 0, now(), now())`,
          [userId, orgId, email, hashPassword(newId("gp")), fullName, newRole]
        );

        user = {
          id: userId,
          email,
          full_name: fullName,
          role: newRole,
          org_id: orgId,
          org_name: orgName,
          org_type: role,
        };
      }
    } else {
      // Never mint a fabricated database session. Production Google sign-in
      // is fail-closed until DATABASE_URL is configured for the deployment.
      return fail("google_database_unavailable");
    }

    const token = signToken({ sub: user.id, role: user.role, org_id: user.org_id, email: user.email, tv: Number(user.token_version || 0) });
    const payload = Buffer.from(
      JSON.stringify({
        access_token: token,
        token_type: "bearer",
        user_id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        org_id: user.org_id,
        org_name: user.org_name,
        org_type: user.org_type,
      })
    ).toString("base64url");

    const nextQuery = nextPath ? `&next=${encodeURIComponent(nextPath)}` : "";
    return clearGoogleStateCookie(
      NextResponse.redirect(`${origin}/auth/complete?payload=${payload}${nextQuery}`),
      request
    );
  } catch {
    return fail("google_failed");
  }
}
