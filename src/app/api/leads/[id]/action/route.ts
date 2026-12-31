import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { applyManualLeadAction } from "@/lib/crm-service";

const ActionSchema = z.object({
  action: z.enum(["ATTENDED", "NO_SHOW", "NOT_INTERESTED"]),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid action" },
        { status: 400 }
      );
    }

    const result = await applyManualLeadAction({
      leadId: id,
      action: parsed.data.action,
    });
    revalidatePath("/");
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update lead";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
