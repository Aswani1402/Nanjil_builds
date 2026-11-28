function getApiBaseUrl(): string {
  // 1. Client-side browser runtime
  if (typeof window !== "undefined") {
    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    const envUrl = process.env.NEXT_PUBLIC_API_URL;

    // If running on production (e.g. *.vercel.app) and envUrl is localhost or not set, use same-origin relative "/api/v1"
    if (!isLocalhost && (!envUrl || envUrl.includes("127.0.0.1") || envUrl.includes("localhost"))) {
      return "/api/v1";
    }

    return envUrl || (isLocalhost ? "http://127.0.0.1:8000/api/v1" : "/api/v1");
  }

  // 2. Server-side runtime (functions / SSR)
  if (process.env.API_URL) {
    const internalUrl = process.env.API_URL.replace(/\/$/, "");
    return internalUrl.endsWith("/api/v1") ? internalUrl : `${internalUrl}/api/v1`;
  }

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
