import { NextRequest, NextResponse } from "next/server";
import { LeadStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureDefaults } from "@/lib/crm-service";
import { getDemoNow } from "@/lib/crm-rules";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const config = await ensureDefaults();
    const demoNow = getDemoNow(config.demoClockOffsetMinutes);

    const statusParam = req.nextUrl.searchParams.get("status");
    const searchParam = req.nextUrl.searchParams.get("search")?.trim() || "";
    const dateParam = req.nextUrl.searchParams.get("date")?.trim() || "";

    const [
      statusCountsRaw,
      suppressionCount,
      branches,
      leads,
      appointments,
      messages,
    ] = await Promise.all([
      prisma.lead.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.suppressionEntry.count(),
      prisma.branch.findMany({ orderBy: { name: "asc" } }),
      prisma.lead.findMany({
        where: {
          ...(statusParam && statusParam !== "ALL"
            ? { status: statusParam as LeadStatus }
            : {}),
          ...(searchParam
            ? {
                OR: [
                  { name: { contains: searchParam, mode: "insensitive" } },
                  { phone: { contains: searchParam } },
                ],
              }
            : {}),
        },
        include: {
          appointments: {
            include: { branch: true },
            orderBy: { bookedAt: "desc" },
            take: 1,
          },
          _count: { select: { messages: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.appointment.findMany({
        where: {
          status: { in: ["BOOKED", "ATTENDED", "NO_SHOW"] },
          ...(dateParam ? { slotDate: dateParam } : {}),
        },
        include: {
          lead: true,
          branch: true,
        },
        orderBy: [{ slotDate: "asc" }, { slotTime: "asc" }],
        take: 200,
      }),
      prisma.messageLog.findMany({
        include: {
          lead: { select: { id: true, name: true, phone: true, status: true } },
        },
        orderBy: { scheduledFor: "desc" },
        take: 100,
      }),
    ]);

    const counts: Record<string, number> = {
      NEW: 0,
      BOOKED: 0,
      ATTENDED: 0,
      NO_SHOW: 0,
      NOT_INTERESTED: 0,
      NO_RESPONSE: 0,
    };
    let totalLeads = 0;
    for (const row of statusCountsRaw) {
      counts[row.status] = row._count._all;
      totalLeads += row._count._all;
    }

    return NextResponse.json({
      demoNow: demoNow.toISOString(),
      config,
      counts,
      totalLeads,
      suppressionCount,
      branches,
      leads,
      appointments,
      messages,
    });
  } catch (error) {
    console.error("Dashboard GET error:", error);
    return NextResponse.json(
      { error: "Failed to load dashboard data. Check database connection." },
      { status: 500 }
    );
  }
}
