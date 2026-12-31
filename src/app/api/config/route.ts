import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ensureDefaults } from "@/lib/crm-service";

const ConfigPatchSchema = z.object({
  config: z
    .object({
      noResponseFirstReminderDays: z.number().int().min(1).max(60).optional(),
      noResponseSecondReminderDays: z.number().int().min(1).max(60).optional(),
      secondReminderMode: z
        .enum(["FROM_INITIAL", "AFTER_FIRST_REMINDER"])
        .optional(),
      recurringFollowupIntervalDays: z.number().int().min(1).max(60).optional(),
      maxRecurringFollowups: z.number().int().min(0).max(20).optional(),
      weeklyNurturingEnabled: z.boolean().optional(),
      weeklyNurturingWeeks: z.number().int().min(1).max(52).optional(),
      noShowFollowupDays: z.number().int().min(1).max(90).optional(),
    })
    .optional(),
  branch: z
    .object({
      id: z.string(),
      name: z.string().min(2),
      address: z.string().min(2),
      activeDays: z.array(z.number().int().min(0).max(6)).min(1),
      timeSlots: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1),
      slotCapacity: z.number().int().min(1).max(100),
      isPlaceholder: z.boolean().optional(),
    })
    .optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    await ensureDefaults();
    const body = await req.json();
    const parsed = ConfigPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid config payload" },
        { status: 400 }
      );
    }

    if (parsed.data.config) {
      await prisma.crmConfig.update({
        where: { id: "default" },
        data: parsed.data.config,
      });
    }

    if (parsed.data.branch) {
      const { id, ...rest } = parsed.data.branch;
      await prisma.branch.update({
        where: { id },
        data: rest,
      });
    }

    const [config, branches] = await Promise.all([
      prisma.crmConfig.findUnique({ where: { id: "default" } }),
      prisma.branch.findMany({ orderBy: { name: "asc" } }),
    ]);

    revalidatePath("/");
    return NextResponse.json({ config, branches });
  } catch (error) {
    console.error("Config PATCH error:", error);
    return NextResponse.json(
      { error: "Failed to save configuration" },
      { status: 500 }
    );
  }
}
