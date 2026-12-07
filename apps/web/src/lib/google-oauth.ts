import { NextRequest, NextResponse } from "next/server";
import { dbConfigured, newId, sql, sqlOne } from "@/lib/neon";
import { hashPassword, signToken } from "@/lib/server-auth";

export function getGoogleOAuthOrigin(request: NextRequest): string {
  const configuredOrigin =
    process.env.GOOGLE_OAUTH_ORIGIN ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.APP_URL;
  if (configuredOrigin) {
    try {
      return new URL(configuredOrigin).origin;
    } catch {
      // Fall through to the request-derived origin below.
    }
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host");
  if (host && forwardedProto) {
    return `${forwardedProto}://${host}`;
  }

  const url = new URL(request.url);
  // Google Cloud Console registered http://localhost:3000/api/auth/callback/google
  if (url.hostname === "127.0.0.1") {
    return `${url.protocol}//localhost${url.port ? `:${url.port}` : ""}`;
  }
  return url.origin;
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
  const stateRaw = url.searchParams.get("state") || "builder";
  const [rolePart, nextPart] = stateRaw.split("|");
  const role = rolePart === "vendor" ? "vendor" : "builder";
  const nextPath = nextPart && nextPart.startsWith("/") ? nextPart : "";
  const origin = getGoogleOAuthOrigin(request);
  const redirectUri = getGoogleRedirectUri(request);

  if (oauthError) {
    return NextResponse.redirect(`${origin}/auth?error=${encodeURIComponent(oauthError)}`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!code || !clientId || !clientSecret) {
    return NextResponse.redirect(`${origin}/auth?error=google_unavailable`);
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
      return NextResponse.redirect(
        `${origin}/auth?error=${encodeURIComponent(tokenData.error_description || tokenData.error || "google_token")}`
      );
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile: any = await profileRes.json();
    const email = String(profile.email || "").toLowerCase();
    if (!profileRes.ok || !email) {
      return NextResponse.redirect(`${origin}/auth?error=google_profile`);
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
          `insert into users (id, org_id, email, phone, hashed_password, full_name, role, is_active, is_verified, created_at, updated_at)
           values ($1, $2, $3, null, $4, $5, $6, true, true, now(), now())`,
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
      const fullName = String(profile.name || email.split("@")[0]);
      // Never elevate to platform admin from an external identity provider assertion.
      // Admin accounts must be provisioned and authenticated through the admin flow.
      const userRole = role === "vendor" ? "vendor_admin" : "buyer";
      const orgType = role;

      user = {
        id: "usr_g_" + Math.random().toString(36).substring(2, 9),
        email,
        full_name: fullName,
        role: userRole,
        org_id: "org_g_" + Math.random().toString(36).substring(2, 9),
        org_name: `${fullName} ${orgType.charAt(0).toUpperCase() + orgType.slice(1)} Group`,
        org_type: orgType,
      };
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
    return NextResponse.redirect(`${origin}/auth/complete?payload=${payload}${nextQuery}`);
  } catch (err: any) {
    return NextResponse.redirect(
      `${origin}/auth?error=${encodeURIComponent(err?.message || "google_failed")}`
    );
  }
}
