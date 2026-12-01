import { NextRequest, NextResponse } from "next/server";
import { getGoogleRedirectUri } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.json({
      configured: false,
      message:
        "Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to your deployment environment (Vercel) and register /api/auth/callback/google as an authorized redirect URI.",
    });
  }

  const role = request.nextUrl.searchParams.get("role") === "vendor" ? "vendor" : "builder";
  const next = request.nextUrl.searchParams.get("next") || "";
  const state = next && next.startsWith("/") ? `${role}|${next}` : role;
  const redirectUri = getGoogleRedirectUri(request);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    state,
    prompt: "select_account",
  });

  return NextResponse.json({
    configured: true,
    redirect_uri: redirectUri,
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  });
}
