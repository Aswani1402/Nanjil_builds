import { NextRequest, NextResponse } from "next/server";
import { tryGetGoogleOAuthOrigin } from "@/lib/google-oauth";
import { googleOAuthMissingConfigMessage, googleOAuthStatusPayload } from "@/lib/google-oauth-config";

export const dynamic = "force-dynamic";

/**
 * Reports whether the server-side Google OAuth configuration used by the start
 * route is complete. Returns variable names only — never credential values.
 */
export async function GET(request: NextRequest) {
  const status = googleOAuthStatusPayload();
  const originResolution = tryGetGoogleOAuthOrigin(request);
  const originConfigured = !("error" in originResolution);
  const message = status.configured
    ? originConfigured
      ? undefined
      : "error" in originResolution
        ? originResolution.error
        : undefined
    : googleOAuthMissingConfigMessage(status.missing_variables);
  return NextResponse.json(
    {
      ...status,
      origin_configured: originConfigured,
      canonical_redirect_uri: originConfigured
        ? `${originResolution.origin}/api/auth/callback/google`
        : null,
      ...(message ? { message } : {}),
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
