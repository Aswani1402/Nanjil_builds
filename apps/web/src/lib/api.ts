export function getApiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;

  // Honour an explicitly configured remote API (e.g. a separately hosted backend).
  if (envUrl && /^https?:\/\//.test(envUrl) && !/localhost|127\.0\.0\.1/.test(envUrl)) {
    return envUrl.replace(/\/$/, "");
  }

  // Default: same-origin Next.js API routes.
  if (typeof window !== "undefined") {
    return "/api/v1";
  }

  return "http://localhost:3000/api/v1";
}

export const API_BASE_URL = getApiBaseUrl();

export async function fetchApi<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const base = getApiBaseUrl().replace(/\/$/, "");
  const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = `${base}${path}`;
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let errorDetail = "API request failed";
    try {
      const errJson = await res.json();
      errorDetail = errJson.detail || JSON.stringify(errJson);
    } catch (e) {
      errorDetail = await res.text();
    }
    throw new Error(errorDetail);
  }
  return res.json();
}

export function getStoredToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("nb_token") || "";
}
