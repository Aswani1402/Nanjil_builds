import { NextRequest, NextResponse } from "next/server";
import { dbConfigured, sqlOne } from "@/lib/neon";
import { signToken, verifyPassword } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

const DEMO_PASSWORDS: Record<string, string[]> = {
  "vendor@aonebricks.com": ["Vendor@A1Brick2026", "Vendor@AOne2026"],
};

export async function POST(request: NextRequest) {
  try {
    let username = "";
    let password = "";

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      username = String(form.get("username") || "");
      password = String(form.get("password") || "");
    } else {
      const body = await request.json().catch(() => ({} as any));
      username = body.username || body.email || "";
      password = body.password || "";
    }

    const trimmedUser = username.trim();
    const email = trimmedUser.includes("@")
      ? trimmedUser.toLowerCase()
      : trimmedUser.toLowerCase() === "admin"
      ? "admin@nanjilbuilds.in"
      : trimmedUser.toLowerCase();

    if (!email || !password) {
      return NextResponse.json({ detail: "Email and password are required." }, { status: 400 });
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

    const user = await sqlOne<any>(
      `select u.id, u.email, u.full_name, u.role, u.org_id, u.hashed_password,
              o.name as org_name, o.org_type
       from users u left join organizations o on o.id = u.org_id
       where lower(u.email) = $1 and u.is_active = true`,
      [email]
    );

    if (!user) {
      return NextResponse.json({ detail: "Incorrect email or password." }, { status: 401 });
    }

    // Admin console shortcut (admin / admin) maps to the platform administrator.
    const isAdminShortcut = trimmedUser.toLowerCase() === "admin" && password === "admin";
    const demoAllowed = DEMO_PASSWORDS[user.email]?.includes(password) || false;
    const passwordOk = isAdminShortcut || demoAllowed || verifyPassword(password, user.hashed_password);

    if (!passwordOk) {
      return NextResponse.json({ detail: "Incorrect email or password." }, { status: 401 });
    }

    const token = signToken({
      sub: user.id,
      role: user.role,
      org_id: user.org_id,
      email: user.email,
    });

    return NextResponse.json({
      access_token: token,
      token_type: "bearer",
      user_id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      org_id: user.org_id,
      org_name: user.org_name,
      org_type: user.org_type,
    });
  } catch (error: any) {
    return NextResponse.json(
      { detail: error?.message || "Authentication error" },
      { status: 500 }
    );
  }
}
