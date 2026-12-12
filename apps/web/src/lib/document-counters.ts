import { num, sql, sqlOne } from "@/lib/neon";

let countersTableCache: boolean | null = null;

export async function hasDocumentCountersTable(): Promise<boolean> {
  if (countersTableCache === true) return true;
  try {
    const row = await sqlOne<any>(
      `select count(*)::int as c from information_schema.tables where table_name = 'document_counters'`
    );
    const exists = num(row?.c) > 0;
    if (exists) countersTableCache = true;
    return exists;
  } catch {
    return false;
  }
}

export function resetDocumentCountersCache() {
  countersTableCache = null;
}

async function maxSuffixForPrefix(prefix: string, table: string, column: string): Promise<number> {
  const rows = await sql<Record<string, any>>(
    `select ${column} as code from ${table} where ${column} like $1`,
    [`${prefix}%`]
  );
  let max = 0;
  for (const row of rows) {
    const value = String(row.code || "");
    if (!value.startsWith(prefix)) continue;
    const suffix = value.slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const n = parseInt(suffix, 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}

export async function allocateSequential(prefix: string, table: string, column: string, width = 4): Promise<string> {
  const floorVal = await maxSuffixForPrefix(prefix, table, column);
  if (await hasDocumentCountersTable()) {
    try {
      const row = await sqlOne<{ last_value: any }>(
        `insert into document_counters (counter_key, last_value, created_at, updated_at)
         values ($1, $2::bigint + 1, now(), now())
         on conflict (counter_key) do update
         set last_value = greatest(document_counters.last_value, $2::bigint) + 1,
             updated_at = now()
         returning last_value`,
        [prefix, floorVal],
        { readOnly: false }
      );
      if (row && row.last_value !== undefined) {
        return `${prefix}${String(num(row.last_value)).padStart(width, "0")}`;
      }
    } catch (error: any) {
      const msg = String(error?.message || "").toLowerCase();
      if (!msg.includes("document_counters")) throw error;
      countersTableCache = null;
    }
  }
  return `${prefix}${String(floorVal + 1).padStart(width, "0")}`;
}

export async function nextSequential(prefix: string, table: string, column: string): Promise<string> {
  return allocateSequential(prefix, table, column, 4);
}

export async function nextSequential3(prefix: string, table: string, column: string): Promise<string> {
  return allocateSequential(prefix, table, column, 3);
}
