/**
 * Single server-side source of truth for Google OAuth credentials.
 *
 * Canonical variables: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.
 * NEXT_PUBLIC_GOOGLE_CLIENT_ID is accepted only as an explicit legacy fallback
 * for the client ID. The client secret is never read from NEXT_PUBLIC_* names
 * and is never included in any response.
 */

const CANONICAL_CLIENT_ID_ENV = "GOOGLE_CLIENT_ID";
const LEGACY_CLIENT_ID_ENV = "NEXT_PUBLIC_GOOGLE_CLIENT_ID";
const CLIENT_SECRET_ENV = "GOOGLE_CLIENT_SECRET";

export interface GoogleOAuthConfig {
  configured: boolean;
  clientId: string | null;
  clientSecret: string | null;
  missingVariables: string[];
  legacyClientId: boolean;
}

function readEnv(name: string): string {
  return String(process.env[name] || "").trim();
}

export function readGoogleOAuthConfig(): GoogleOAuthConfig {
  const canonicalClientId = readEnv(CANONICAL_CLIENT_ID_ENV);
  const legacyClientId = readEnv(LEGACY_CLIENT_ID_ENV);
  const clientId = canonicalClientId || legacyClientId || null;
  const clientSecret = readEnv(CLIENT_SECRET_ENV) || null;

  const missingVariables: string[] = [];
  if (!clientId) missingVariables.push(CANONICAL_CLIENT_ID_ENV);
  if (!clientSecret) missingVariables.push(CLIENT_SECRET_ENV);

  return {
    configured: missingVariables.length === 0,
    clientId,
    clientSecret,
    missingVariables,
    legacyClientId: !canonicalClientId && Boolean(legacyClientId),
  };
}

function describeMissing(name: string): string {
  if (name === CANONICAL_CLIENT_ID_ENV) {
    return `${CANONICAL_CLIENT_ID_ENV} (legacy ${LEGACY_CLIENT_ID_ENV} is also accepted)`;
  }
  return name;
}

export function googleOAuthMissingConfigMessage(missingVariables: string[]): string {
  const missing = missingVariables.length > 0 ? missingVariables : [CANONICAL_CLIENT_ID_ENV, CLIENT_SECRET_ENV];
  const labels = missing.map(describeMissing).join(", ");
  return (
    `Google sign-in is not configured yet. Missing server environment variable` +
    `${missing.length > 1 ? "s" : ""}: ${labels}. ` +
    `Add them in Vercel → Project → Settings → Environment Variables for the Production environment, then redeploy. ` +
    `The Google OAuth client must also list the deployment's canonical origin + /api/auth/callback/google as an authorized redirect URI.`
  );
}

export function googleOAuthStatusPayload(config: GoogleOAuthConfig = readGoogleOAuthConfig()) {
  return {
    configured: config.configured,
    missing_variables: config.missingVariables,
    legacy_client_id: config.legacyClientId,
  };
}
