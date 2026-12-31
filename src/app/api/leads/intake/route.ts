import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ingestLead } from "@/lib/crm-service";

const IntakeSchema = z.object({
  name: z.string().min(2, "Name is required"),
  phone: z.string().min(8, "Valid phone number is required"),
  campaignGeo: z.enum(["THANE_10KM", "PAN_INDIA"]),
  audienceCategory: z.enum(["HOUSEWIFE_35_PLUS", "RETIRED"]),
  source: z.string().optional(),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = IntakeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid lead payload" },
        { status: 400 }
      );
    }

    const result = await ingestLead(parsed.data);
    revalidatePath("/");
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Lead intake error:", error);
    return NextResponse.json(
      { error: "Failed to ingest lead" },
      { status: 500 }
    );
  }
}
