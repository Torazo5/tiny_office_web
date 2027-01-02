import { NextResponse } from "next/server";
import { getCrateRows } from "@/lib/crate-data";

/** The whole crate. The home page is served with the first few records and fetches this right after. */
export async function GET() {
  try {
    return NextResponse.json(await getCrateRows(), {
      headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" },
    });
  } catch {
    return NextResponse.json({ error: "Catalog unavailable." }, { status: 503 });
  }
}
