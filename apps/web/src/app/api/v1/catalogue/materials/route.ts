import { NextRequest, NextResponse } from "next/server";
import catalogueData from "@/data/catalogue.json";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.toLowerCase().trim();
    const qVariants = q ? Array.from(new Set([q, q.endsWith("s") ? q.slice(0, -1) : `${q}s`])) : [];
    const category_id = searchParams.get("category_id");
    const subcategory_id = searchParams.get("subcategory_id");
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "30", 10)));

    let filtered = catalogueData.materials;

    if (category_id) {
      filtered = filtered.filter((m) => m.category_id === category_id);
    }

    if (subcategory_id) {
      filtered = filtered.filter((m) => m.subcategory_id === subcategory_id);
    }

    if (qVariants.length > 0) {
      filtered = filtered.filter((m) => {
        const name = (m.name || "").toLowerCase();
        const spec = (m.spec || "").toLowerCase();
        return qVariants.some((variant) => name.includes(variant) || spec.includes(variant));
      });
    }

    const total = filtered.length;
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const subcategoryNames = new Map<string, string>(
      (catalogueData.subcategories || []).map((s: any) => [s.id, s.name] as [string, string])
    );
    const categoryNames = new Map<string, string>(
      (catalogueData.categories || []).map((c: any) => [c.id, c.name] as [string, string])
    );
    const items = filtered.slice(startIndex, endIndex).map((m: any) => ({
      ...m,
      subcategory_name: subcategoryNames.get(m.subcategory_id) || null,
      category_name: categoryNames.get(m.category_id) || null,
    }));

    return NextResponse.json({
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
