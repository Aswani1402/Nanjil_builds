import { NextResponse } from "next/server";
import { dbConfigured, num, sql } from "@/lib/neon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!dbConfigured()) {
      return NextResponse.json({ error: "Database connection is not configured" }, { status: 503 });
    }
    const rows = await sql<any>(
      `select c.id, c.name, c.slug,
              count(distinct m.id)::int as material_count,
              count(distinct s.id)::int as subcategory_count
       from material_categories c
       left join material_subcategories s on s.category_id = c.id
       left join materials m on m.category_id = c.id and m.is_active = true
       group by c.id, c.name, c.slug
       order by c.name asc`
    );
    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        material_count: num(r.material_count),
        subcategory_count: num(r.subcategory_count),
      }))
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to load categories" }, { status: 500 });
  }
}
