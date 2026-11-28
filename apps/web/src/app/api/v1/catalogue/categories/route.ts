import { NextResponse } from "next/server";
import catalogueData from "@/data/catalogue.json";

export async function GET() {
  try {
    return NextResponse.json(catalogueData.categories);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
