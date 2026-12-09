import { NextResponse } from "next/server";
import { dbConfigured, num, sql } from "@/lib/neon";
import { fallbackCategories } from "@/lib/public-fallback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!dbConfigured()) {
      return NextResponse.json(fallbackCategories());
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
    if (rows.length === 0) {
      console.warn("[catalogue] categories source is empty; using bundled public fallback");
      return NextResponse.json(fallbackCategories());
    }
    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        material_count: num(r.material_count),
        subcategory_count: num(r.subcategory_count),
      }))
    );
  } catch {
    return NextResponse.json(fallbackCategories());
  }
}
