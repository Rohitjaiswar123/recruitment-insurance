import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureDefaults } from "@/lib/crm-service";
import { getDemoNow, getUpcomingBranchDates } from "@/lib/crm-rules";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const config = await ensureDefaults();
    const demoNow = getDemoNow(config.demoClockOffsetMinutes);

    const lead = await prisma.lead.findUnique({
      where: { id },
      include: {
        appointments: {
          where: { status: { in: ["BOOKED", "ATTENDED"] } },
          include: { branch: true },
          orderBy: { bookedAt: "desc" },
          take: 1,
        },
        messages: {
          orderBy: { scheduledFor: "asc" },
        },
      },
    });

    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const suppressed = await prisma.suppressionEntry.findUnique({
      where: { phone: lead.phone },
    });

    const branches = await prisma.branch.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });

    const existingAppointments = await prisma.appointment.groupBy({
      by: ["branchId", "slotDate", "slotTime"],
      where: { status: { in: ["BOOKED", "ATTENDED"] } },
      _count: { _all: true },
    });

    const bookedMap = new Map<string, number>();
    for (const row of existingAppointments) {
      bookedMap.set(`${row.branchId}|${row.slotDate}|${row.slotTime}`, row._count._all);
    }

    const branchAvailability = branches.map((branch) => {
      const activeDays = branch.activeDays as number[];
      const timeSlots = branch.timeSlots as string[];
      const dates = getUpcomingBranchDates(activeDays, demoNow, 21);

      return {
        id: branch.id,
        name: branch.name,
        address: branch.address,
        slotCapacity: branch.slotCapacity,
        isPlaceholder: branch.isPlaceholder,
        activeDays,
        dates: dates.map((date) => ({
          date,
          slots: timeSlots.map((time) => {
            const booked = bookedMap.get(`${branch.id}|${date}|${time}`) || 0;
            return {
              time,
              booked,
              remaining: Math.max(0, branch.slotCapacity - booked),
            };
          }),
        })),
      };
    });

    return NextResponse.json({
      lead,
      isSuppressed: Boolean(suppressed),
      branches: branchAvailability,
      demoNow: demoNow.toISOString(),
    });
  } catch (error) {
    console.error("Lead GET error:", error);
    return NextResponse.json(
      { error: "Failed to load booking details" },
      { status: 500 }
    );
  }
}
