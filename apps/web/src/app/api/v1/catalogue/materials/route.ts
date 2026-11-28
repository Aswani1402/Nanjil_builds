import { NextRequest, NextResponse } from "next/server";
import catalogueData from "@/data/catalogue.json";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.toLowerCase().trim();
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

    if (q) {
      filtered = filtered.filter((m) => {
        const nameMatch = m.name?.toLowerCase().includes(q);
        const specMatch = m.spec?.toLowerCase().includes(q);
        return nameMatch || specMatch;
      });
    }

    const total = filtered.length;
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const items = filtered.slice(startIndex, endIndex);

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
