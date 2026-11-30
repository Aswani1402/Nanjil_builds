import { NextRequest, NextResponse } from "next/server";
import { dbConfigured, sql, sqlOne } from "@/lib/neon";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({} as any));
    const phone = String(body.phone || "").replace(/\D/g, "");
    const code = String(body.code || "").trim();
    const apiKey = process.env.FAST2SMS_API_KEY;

    if (!/^[6-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(code)) {
      return NextResponse.json({ detail: "Enter a valid mobile number and 6-digit OTP." }, { status: 400 });
    }

    if (!apiKey && code === "123456") {
      return NextResponse.json({ success: true, verified: true, demo: true });
    }

    if (dbConfigured()) {
      const row = await sqlOne<any>(
        `select code, expires_at from otp_codes where phone = $1`,
        [phone]
      );
      if (row && row.code === code && new Date(row.expires_at).getTime() > Date.now()) {
        await sql(`delete from otp_codes where phone = $1`, [phone]).catch(() => undefined);
        return NextResponse.json({ success: true, verified: true, demo: false });
      }
    }

    return NextResponse.json(
      { detail: "Invalid or expired OTP. Please request a new code." },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json({ detail: error?.message || "OTP verification failed" }, { status: 500 });
  }
}
