import { NextRequest, NextResponse } from "next/server";
import { dbConfigured, num, sql, sqlOne } from "@/lib/neon";
import { fallbackMaterials } from "@/lib/public-fallback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams: fallbackParams } = new URL(request.url);
    if (!dbConfigured()) {
      return NextResponse.json(fallbackMaterials(fallbackParams));
    }
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";
    const qVariants = q
      ? Array.from(new Set([q, q.toLowerCase().endsWith("s") ? q.slice(0, -1) : `${q}s`]))
      : [];
    const category_id = searchParams.get("category_id")?.trim() || "";
    const subcategory_id = searchParams.get("subcategory_id")?.trim() || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "30", 10)));

    const params: any[] = [];
    const where: string[] = ["m.is_active = true"];

    if (category_id) {
      params.push(category_id);
      where.push(`m.category_id = $${params.length}`);
    }
    if (subcategory_id) {
      params.push(subcategory_id);
      where.push(`m.subcategory_id = $${params.length}`);
    }
    if (qVariants.length > 0) {
      const orClauses: string[] = [];
      for (const variant of qVariants) {
        params.push(`%${variant}%`);
        const p = `$${params.length}`;
        orClauses.push(
          `(m.name ilike ${p} or coalesce(m.spec, '') ilike ${p} or coalesce(m.material_code, '') ilike ${p} or coalesce(m.grade_variant, '') ilike ${p} or exists (select 1 from material_aliases ma where ma.material_id = m.id and ma.alias_name ilike ${p}))`
        );
      }
      where.push(`(${orClauses.join(" or ")})`);
    }

    const whereSql = `where ${where.join(" and ")}`;
    const totalRow = await sqlOne<any>(
      `select count(*)::int as total from materials m ${whereSql}`,
      params
    );
    const total = num(totalRow?.total);
    if (total === 0 && !q && !category_id && !subcategory_id) {
      console.warn("[catalogue] materials source is empty; using bundled public fallback");
      return NextResponse.json(fallbackMaterials(fallbackParams));
    }

    const listParams = [...params, limit, (page - 1) * limit];
    const rows = await sql<any>(
      `select m.id, m.material_code, m.name, m.category_id, m.subcategory_id, m.unit, m.spec, m.grade_variant,
              s.name as subcategory_name, c.name as category_name
       from materials m
       left join material_subcategories s on s.id = m.subcategory_id
       left join material_categories c on c.id = m.category_id
       ${whereSql}
       order by m.name asc
       limit $${listParams.length - 1} offset $${listParams.length}`,
      listParams
    );

    const matIds = rows.map((r) => r.id);
    const aliasMap = new Map<string, string[]>();
    if (matIds.length > 0) {
      const aliasPlaceholders = matIds.map((_, idx) => `$${idx + 1}`).join(", ");
      const aliasRows = await sql<any>(
        `select material_id, alias_name from material_aliases where material_id in (${aliasPlaceholders}) order by alias_name asc`,
        matIds
      );
      for (const a of aliasRows) {
        const list = aliasMap.get(a.material_id) || [];
        list.push(a.alias_name);
        aliasMap.set(a.material_id, list);
      }
    }

    const items = rows.map((m) => ({
      id: m.id,
      material_code: m.material_code,
      name: m.name,
      category_id: m.category_id,
      subcategory_id: m.subcategory_id,
      category_name: m.category_name || null,
      subcategory_name: m.subcategory_name || null,
      unit: m.unit,
      spec: m.spec,
      grade_variant: m.grade_variant,
      aliases: aliasMap.get(m.id) || [],
    }));

    return NextResponse.json({
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    });
  } catch {
    const { searchParams } = new URL(request.url);
    return NextResponse.json(fallbackMaterials(searchParams));
  }
}
