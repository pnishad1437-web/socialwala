import { NextResponse } from "next/server";
import { resetAllTestData } from "@/lib/store";

export const runtime = "nodejs";

/**
 * Clears all old test batches, publish logs, and boss surveillance logs
 * so Socialwala starts fresh from Day 1 (11:59 PM IST reset).
 * Protected by middleware APP_PASSWORD authentication.
 */
export async function POST() {
  try {
    await resetAllTestData();
    return NextResponse.json({
      ok: true,
      message: "All test data cleared. Ready for a fresh start tonight at 11:59 PM IST.",
    });
  } catch (err) {
    console.error("POST /api/reset failed:", err);
    return NextResponse.json({ error: "Failed to reset stored data." }, { status: 500 });
  }
}
