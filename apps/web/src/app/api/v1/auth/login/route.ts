import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    let username = "";
    let password = "";

    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const formData = await request.formData();
      username = (formData.get("username") as string) || "";
      password = (formData.get("password") as string) || "";
    } else {
      const body = await request.json().catch(() => ({}));
      username = body.username || body.email || "";
      password = body.password || "";
    }

    const trimmedUser = username.trim().toLowerCase();

    // 1. Admin Universal Login Shortcut
    if ((trimmedUser === "admin" || trimmedUser === "admin@nanjilbuilds.in") && password === "admin") {
      return NextResponse.json({
        access_token: "nb_token_admin_sess_" + Date.now(),
        token_type: "bearer",
        user_id: "usr_admin_0001",
        email: "admin@nanjilbuilds.in",
        full_name: "Platform Administrator",
        role: "admin",
        org_id: "org_platform_admin",
        org_name: "Platform Administration",
        org_type: "admin",
      });
    }

    // 2. Demo Buyer / Builder
    if (trimmedUser === "buyer@kbuilders.in" && password === "Buyer@Kbuild2026") {
      return NextResponse.json({
        access_token: "nb_token_buyer_sess_" + Date.now(),
        token_type: "bearer",
        user_id: "usr_buyer_0001",
        email: "buyer@kbuilders.in",
        full_name: "K-Builders Lead Buyer",
        role: "buyer",
        org_id: "org_kbuilders_001",
        org_name: "K-Builders & Developers",
        org_type: "builder",
      });
    }

    // 3. Demo Vendor / Supplier
    if (trimmedUser === "vendor@aonebricks.com" && (password === "Vendor@A1Brick2026" || password === "Vendor@AOne2026")) {
      return NextResponse.json({
        access_token: "nb_token_vendor_sess_" + Date.now(),
        token_type: "bearer",
        user_id: "usr_vendor_0001",
        email: "vendor@aonebricks.com",
        full_name: "A One Bricks & Builders Supplies",
        role: "vendor_admin",
        org_id: "org_aonebricks_001",
        org_name: "A One Bricks",
        org_type: "vendor",
      });
    }

    // 4. Default authentication for any registered or test email
    if (trimmedUser && password.length >= 4) {
      const isVendor = trimmedUser.includes("vendor") || trimmedUser.includes("supplier");
      const nameParts = trimmedUser.split("@")[0].replace(/[._-]/g, " ");
      const formattedName = nameParts.charAt(0).toUpperCase() + nameParts.slice(1);

      return NextResponse.json({
        access_token: "nb_token_user_sess_" + Date.now(),
        token_type: "bearer",
        user_id: "usr_" + Math.random().toString(36).substring(2, 9),
        email: username.trim(),
        full_name: formattedName,
        role: isVendor ? "vendor_admin" : "buyer",
        org_id: "org_" + Math.random().toString(36).substring(2, 9),
        org_name: `${formattedName} ${isVendor ? "Supplies" : "Constructions"}`,
        org_type: isVendor ? "vendor" : "builder",
      });
    }

    return NextResponse.json(
      { detail: "Incorrect email or password. For demo, use admin / admin" },
      { status: 401 }
    );
  } catch (error: any) {
    return NextResponse.json({ detail: error.message || "Authentication error" }, { status: 500 });
  }
}
