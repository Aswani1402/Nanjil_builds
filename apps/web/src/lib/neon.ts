import crypto from "crypto";

const CONNECTION_STRING: string | undefined = [
  process.env.DATABASE_URL,
  process.env.POSTGRES_URL,
  process.env.DATABASE_URL_UNPOOLED,
  process.env.POSTGRES_URL_NON_POOLING,
  process.env.NEON_DATABASE_URL,
  process.env.NEON_POSTGRES_URL,
].find((v): v is string => typeof v === "string" && v.trim().length > 0);

export function dbConfigured(): boolean {
  return Boolean(CONNECTION_STRING);
}

function sqlEndpoint(): string {
  const raw = CONNECTION_STRING as string;
  const withProto = /^postgres(ql)?:\/\//.test(raw) ? raw : `postgresql://${raw}`;
  const url = new URL(withProto);
  return `https://${url.host}/sql`;
}

export async function sql<T = any>(query: string, params: any[] = []): Promise<T[]> {
  if (!CONNECTION_STRING) {
    throw new Error(
      "Database is not configured on the server. Add DATABASE_URL (Neon Postgres) to the deployment environment."
    );
  }

  // Reads are safe to retry; writes are executed once to avoid duplicate inserts.
  const isRead = /^\s*(select|with)\b/i.test(query);
  const maxAttempts = isRead ? 3 : 1;
  let lastError: unknown = new Error("Database request failed");

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch(sqlEndpoint(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Neon-Connection-String": CONNECTION_STRING,
          "Neon-Array-Mode": "false",
        },
        body: JSON.stringify({ query, params }),
        cache: "no-store",
      });

      const text = await res.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { message: text };
      }

      if (res.ok && !data.message) {
        return (data.rows || []) as T[];
      }

      lastError = new Error(data.message || `Database request failed (HTTP ${res.status})`);
      const retryable = res.status >= 500 || res.status === 429;
      if (!retryable || attempt === maxAttempts - 1) {
        throw lastError;
      }
    } catch (error: any) {
      lastError = error;
      if (attempt === maxAttempts - 1) throw error;
    }

    await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }

  throw lastError;
}

export async function sqlOne<T = any>(query: string, params: any[] = []): Promise<T | null> {
  const rows = await sql<T>(query, params);
  return rows.length > 0 ? rows[0] : null;
}

export function num(value: any): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return value;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function iso(value: any): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const s = String(value);
  return s.includes("T") ? s : s.replace(" ", "T");
}

export function money(paise: any): string {
  const value = num(paise) / 100;
  return `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function ulid(): string {
  let millis = Date.now();
  let time = "";
  for (let i = 0; i < 10; i++) {
    time = B32[millis % 32] + time;
    millis = Math.floor(millis / 32);
  }
  const bytes = crypto.randomBytes(16);
  let rand = "";
  for (let i = 0; i < 16; i++) {
    rand += B32[bytes[i] % 32];
  }
  return time + rand;
}

export function newId(prefix: string): string {
  return `${prefix}_${ulid()}`.slice(0, 36);
}

export function todayCode(prefix: string): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${prefix}-${y}${m}${d}-`;
}

export function yearPrefix(prefix: string): string {
  return `${prefix}-${new Date().getUTCFullYear()}-`;
}

export async function nextSequential(prefix: string, table: string, column: string): Promise<string> {
  const rows = await sql<Record<string, any>>(
    `select ${column} as code from ${table} where ${column} like $1`,
    [`${prefix}%`]
  );
  let max = 0;
  for (const row of rows) {
    const value = String(row.code || "");
    const n = parseInt(value.split("-").pop() || "0", 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

export async function nextSequential3(prefix: string, table: string, column: string): Promise<string> {
  const rows = await sql<Record<string, any>>(
    `select ${column} as code from ${table} where ${column} like $1`,
    [`${prefix}%`]
  );
  let max = 0;
  for (const row of rows) {
    const value = String(row.code || "");
    const n = parseInt(value.split("-").pop() || "0", 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}
