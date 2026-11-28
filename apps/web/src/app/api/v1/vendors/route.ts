import { NextRequest, NextResponse } from "next/server";
import vendorsData from "@/data/vendors.json";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.toLowerCase().trim();
    const town = searchParams.get("town")?.toLowerCase().trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10)));

    let filtered = vendorsData.vendors;

    if (town) {
      filtered = filtered.filter((v) => v.town?.toLowerCase().includes(town));
    }

    if (q) {
      filtered = filtered.filter((v) => {
        return (
          v.name?.toLowerCase().includes(q) ||
          v.address?.toLowerCase().includes(q) ||
          v.products_summary?.toLowerCase().includes(q)
        );
      });
    }

    const total = filtered.length;
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const items = filtered.slice(startIndex, endIndex);

    return NextResponse.json({
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
      items,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
