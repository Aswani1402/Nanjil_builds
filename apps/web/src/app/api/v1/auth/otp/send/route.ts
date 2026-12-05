import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { dbConfigured, sql } from "@/lib/neon";
import { canSendOtp, recordOtpSent } from "@/lib/otp-store";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({} as any));
    const phone = String(body.phone || "").replace(/\D/g, "");

    if (!/^[6-9]\d{9}$/.test(phone)) {
      return NextResponse.json(
        { detail: "Enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    if (!canSendOtp(phone)) {
      return NextResponse.json(
        { detail: "Too many verification code requests. Please try again later." },
        { status: 429 }
      );
    }

    const apiKey = process.env.FAST2SMS_API_KEY;
    const demo = !apiKey;
    // Random code in every mode. There is no fixed bypass code.
    const code = String(crypto.randomInt(100000, 999999));

    if (dbConfigured()) {
      await sql(
        `create table if not exists otp_codes (
           phone varchar(20) primary key,
           code varchar(6) not null,
           expires_at timestamptz not null,
           created_at timestamptz not null default now()
         )`
      ).catch(() => undefined);
      await sql(
        `insert into otp_codes (phone, code, expires_at, created_at)
         values ($1, $2, now() + interval '10 minutes', now())
         on conflict (phone) do update set code = excluded.code, expires_at = excluded.expires_at, created_at = now()`,
        [phone, code]
      ).catch(() => undefined);
    } else {
      recordOtpSent(phone, code);
    }

    let sent = false;
    if (apiKey) {
      try {
        const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
          method: "POST",
          headers: {
            authorization: apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            route: "q",
            message: `Your NanjilBuilds verification code is ${code}. Valid for 10 minutes. Do not share this code.`,
            numbers: phone,
            flash: 0,
          }),
        });
        sent = res.ok;
      } catch {
        sent = false;
      }
    }

    return NextResponse.json({
      success: true,
      sent,
      demo,
      // Mock delivery only: the code is returned for local testing, never sent externally.
      demo_code: demo ? code : undefined,
      message: demo
        ? "SMS provider is not configured. Use the demo OTP shown below."
        : sent
        ? `OTP sent to +91 ${phone}.`
        : "Could not send the OTP right now. Please try again.",
    });
  } catch (error: any) {
    return NextResponse.json({ detail: error?.message || "OTP send failed" }, { status: 500 });
  }
}
