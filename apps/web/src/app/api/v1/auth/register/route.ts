import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = (body.email || "").trim().toLowerCase();
    const fullName = (body.full_name || "").trim();
    const role = body.org_type === "vendor" ? "vendor" : "builder";

    if (!email || !fullName) {
      return NextResponse.json({ detail: "Email and full name are required." }, { status: 400 });
    }

    const userId = "usr_" + Math.random().toString(36).substring(2, 9);
    const orgId = "org_" + Math.random().toString(36).substring(2, 9);

    return NextResponse.json({
      access_token: "nb_token_reg_sess_" + Date.now(),
      token_type: "bearer",
      user_id: userId,
      email: email,
      full_name: fullName,
      role: role === "vendor" ? "vendor_admin" : "buyer",
      org_id: orgId,
      org_name: body.org_name || `${fullName} Organization`,
      org_type: role,
    });
  } catch (error: any) {
    return NextResponse.json({ detail: error.message || "Registration error" }, { status: 500 });
  }
}
