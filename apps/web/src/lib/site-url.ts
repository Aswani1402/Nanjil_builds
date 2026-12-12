const LOCAL_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export type UrlConfigStatus = "configured" | "local" | "preview" | "unconfigured";

export interface UrlConfiguration {
  status: UrlConfigStatus;
  origin: string | null;
  api_base_url: string | null;
}

function normalizeOrigin(raw: string | undefined): string | null {
  const value = String(raw || "").trim();
  if (!value) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  return url.origin;
}

function explicitOrigin(): string | null {
  return normalizeOrigin(process.env.PUBLIC_APP_URL) || normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
}

function runningOnVercel(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
}

function isStrictProduction(): boolean {
  return process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production";
}

function resolve(): UrlConfiguration {
  const explicit = explicitOrigin();
  const looksLocal = explicit ? LOCAL_ORIGIN_RE.test(explicit) : false;

  if (explicit) {
    if (looksLocal) {
      if (runningOnVercel() || isStrictProduction()) {
        return { status: "unconfigured", origin: null, api_base_url: null };
      }
      return { status: "local", origin: explicit, api_base_url: `${explicit}/api/v1` };
    }
    return { status: "configured", origin: explicit, api_base_url: `${explicit}/api/v1` };
  }

  if (process.env.VERCEL_ENV === "production") {
    const productionOrigin = normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
    if (productionOrigin) {
      return { status: "configured", origin: productionOrigin, api_base_url: `${productionOrigin}/api/v1` };
    }
    return { status: "unconfigured", origin: null, api_base_url: null };
  }

  const deploymentOrigin = normalizeOrigin(process.env.VERCEL_URL);
  if (deploymentOrigin) {
    return { status: "preview", origin: deploymentOrigin, api_base_url: `${deploymentOrigin}/api/v1` };
  }

  if (!isStrictProduction()) {
    const port = String(process.env.PORT || "3000").trim() || "3000";
    const local = `http://localhost:${port}`;
    return { status: "local", origin: local, api_base_url: `${local}/api/v1` };
  }

  return { status: "unconfigured", origin: null, api_base_url: null };
}

export function getUrlConfiguration(): UrlConfiguration {
  return resolve();
}

/**
 * Canonical origin for links embedded in outbound webhook payloads and signed
 * vendor invitations. Preview deployments fall back to their own deployment URL
 * so links remain usable; an unknown production origin returns an empty string
 * rather than a guessed public domain.
 */
export function getPublicBaseUrl(): string {
  return resolve().origin || "";
}

export function getCanonicalApiBaseUrl(): string | null {
  return resolve().api_base_url;
}

export function getApiBaseUrlDisplay(): { status: UrlConfigStatus; api_base_url: string | null } {
  const cfg = resolve();
  return { status: cfg.status, api_base_url: cfg.api_base_url };
}
