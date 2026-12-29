import { NextRequest, NextResponse } from "next/server";
import { resetAllTestData } from "@/lib/store";

export const runtime = "nodejs";

/**
 * Clears old test batches and boss surveillance logs (preserving publishLog by default
 * so the 7-day duplicate lock & rate caps survive). Requires { confirm: "RESET" }.
 * Protected by middleware APP_PASSWORD authentication + CSRF checks.
 */
export async function POST(req: NextRequest) {
  try {
    let body: { confirm?: unknown; clearPublishLog?: unknown } = {};
    try {
      body = (await req.json()) as { confirm?: unknown; clearPublishLog?: unknown };
    } catch {
      return NextResponse.json(
        { error: 'Confirmation required. Send JSON body { "confirm": "RESET" }.' },
        { status: 400 }
      );
    }

    if (body?.confirm !== "RESET") {
      return NextResponse.json(
        { error: 'Confirmation required. Send JSON body { "confirm": "RESET" }.' },
        { status: 400 }
      );
    }

    const clearPublishLog = body.clearPublishLog === true;
    await resetAllTestData({ clearPublishLog });
    return NextResponse.json({
      ok: true,
      message: clearPublishLog
        ? "All test data and publish logs cleared. Ready for a fresh start."
        : "Test batches and boss logs cleared (publishLog preserved for safety).",
    });
  } catch (err) {
    console.error("POST /api/reset failed:", err);
    return NextResponse.json({ error: "Failed to reset stored data." }, { status: 500 });
  }
}
