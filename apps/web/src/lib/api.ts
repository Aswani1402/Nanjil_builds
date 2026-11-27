function getApiBaseUrl(): string {
  // 1. Server-side runtime (functions / SSR): use internal Vercel service binding if injected
  if (typeof window === "undefined" && process.env.API_URL) {
    const internalUrl = process.env.API_URL.replace(/\/$/, "");
    return internalUrl.endsWith("/api/v1") ? internalUrl : `${internalUrl}/api/v1`;
  }
  // 2. Client-side browser runtime: use same-origin relative path /api/v1 or explicit public URL
  if (typeof window !== "undefined") {
    return process.env.NEXT_PUBLIC_API_URL || "/api/v1";
  }
  // 3. Local fallback for development without Vercel bindings
  return process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1";
}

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
