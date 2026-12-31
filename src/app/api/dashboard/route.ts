import { NextRequest, NextResponse } from "next/server";
import { getDashboardData } from "@/lib/crm-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const data = await getDashboardData({
      status: req.nextUrl.searchParams.get("status") ?? undefined,
      search: req.nextUrl.searchParams.get("search") ?? undefined,
      date: req.nextUrl.searchParams.get("date") ?? undefined,
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error("Dashboard GET error:", error);
    return NextResponse.json(
      { error: "Failed to load dashboard data. Check database connection." },
      { status: 500 }
    );
  }
}
