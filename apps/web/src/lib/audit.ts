import { newId, sql } from "@/lib/neon";

export async function audit(
  action: string,
  entityType: string,
  entityId: string,
  opts: { orgId?: string | null; userId?: string | null; details?: any } = {}
): Promise<void> {
  await sql(
    `insert into audit_logs (id, org_id, user_id, action, entity_type, entity_id, details, ip_address, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
    [
      newId("aud"),
      opts.orgId || null,
      opts.userId || null,
      action,
      entityType,
      entityId,
      JSON.stringify(opts.details || {}),
      "server",
    ]
  );
}
