import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { bookAppointment } from "@/lib/crm-service";

const BookingSchema = z.object({
  leadId: z.string().min(1),
  branchId: z.string().min(1),
  slotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format"),
  slotTime: z.string().regex(/^\d{2}:\d{2}$/, "Invalid time format"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = BookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid booking request" },
        { status: 400 }
      );
    }

    const appointment = await bookAppointment(parsed.data);
    revalidatePath("/");
    return NextResponse.json({ appointment }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Booking failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
