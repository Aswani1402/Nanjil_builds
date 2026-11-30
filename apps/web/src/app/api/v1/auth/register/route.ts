import { NextRequest, NextResponse } from "next/server";
import { dbConfigured, newId, sql, sqlOne } from "@/lib/neon";
import { hashPassword, signToken } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "org";
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({} as any));
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim();
    const password = String(body.password || "");
    const phone = body.phone ? String(body.phone).trim() : null;
    const orgType = body.org_type === "vendor" ? "vendor" : "builder";

    if (!email || !fullName) {
      return NextResponse.json({ detail: "Email and full name are required." }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ detail: "Please enter a valid email address." }, { status: 400 });
    }
    if (password.length < 4) {
      return NextResponse.json({ detail: "Password must be at least 4 characters." }, { status: 400 });
    }
    if (!dbConfigured()) {
      return NextResponse.json(
        {
          detail:
            "Server database is not configured. Add DATABASE_URL (your Neon Postgres connection string) to the deployment environment.",
        },
        { status: 503 }
      );
    }

    const existing = await sqlOne<any>(`select id from users where lower(email) = $1`, [email]);
    if (existing) {
      return NextResponse.json(
        { detail: "An account with this email already exists. Please sign in instead." },
        { status: 409 }
      );
    }

    const orgId = newId("org");
    const userId = newId("usr");
    const role = orgType === "vendor" ? "vendor_admin" : "buyer";
    const orgName = `${fullName} ${orgType === "vendor" ? "Vendor Group" : "Builder Group"}`;
    const slug = `${slugify(fullName)}-${orgId.slice(-6).toLowerCase()}`;

    await sql(
      `insert into organizations (id, name, slug, org_type, is_active, created_at, updated_at)
       values ($1, $2, $3, $4, true, now(), now())`,
      [orgId, orgName, slug, orgType]
    );

    await sql(
      `insert into users (id, org_id, email, phone, hashed_password, full_name, role, is_active, is_verified, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, true, false, now(), now())`,
      [userId, orgId, email, phone, hashPassword(password), fullName, role]
    );

    const token = signToken({ sub: userId, role, org_id: orgId, email });

    return NextResponse.json({
      access_token: token,
      token_type: "bearer",
      user_id: userId,
      email,
      full_name: fullName,
      role,
      org_id: orgId,
      org_name: orgName,
      org_type: orgType,
    });
  } catch (error: any) {
    return NextResponse.json(
      { detail: error?.message || "Registration error" },
      { status: 500 }
    );
  }
}
