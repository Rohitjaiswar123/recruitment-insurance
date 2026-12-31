import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { seedDemoScenario } from "@/lib/crm-service";

export async function POST() {
  try {
    const summary = await seedDemoScenario();
    revalidatePath("/");
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Seed error:", error);
    return NextResponse.json(
      { error: "Failed to seed 500-lead demo scenario" },
      { status: 500 }
    );
  }
}
