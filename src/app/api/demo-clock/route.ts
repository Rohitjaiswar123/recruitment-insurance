import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ensureDefaults, processDueMessages } from "@/lib/crm-service";

const ClockSchema = z.object({
  action: z.enum(["advance", "reset", "run_due"]),
  minutes: z.number().int().min(1).max(60 * 24 * 365).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ClockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid clock action" }, { status: 400 });
    }

    const config = await ensureDefaults();

    if (parsed.data.action === "reset") {
      await prisma.crmConfig.update({
        where: { id: "default" },
        data: { demoClockOffsetMinutes: 0 },
      });
    } else if (parsed.data.action === "advance") {
      const increment = parsed.data.minutes ?? 60 * 24;
      await prisma.crmConfig.update({
        where: { id: "default" },
        data: {
          demoClockOffsetMinutes: config.demoClockOffsetMinutes + increment,
        },
      });
    }

    const result = await processDueMessages();
    revalidatePath("/");
    return NextResponse.json(result);
  } catch (error) {
    console.error("Demo clock error:", error);
    return NextResponse.json(
      { error: "Failed to run demo clock" },
      { status: 500 }
    );
  }
}
