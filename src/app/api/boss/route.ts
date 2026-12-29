import { NextRequest, NextResponse } from "next/server";
import { readBossConfig, readBossLog, saveBossConfig } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const [config, log] = await Promise.all([readBossConfig(), readBossLog()]);
  return NextResponse.json({
    config,
    envAutopilot: process.env.AUTOPILOT_MODE?.trim().toLowerCase() === "true",
    log: log.slice(0, 30),
  });
}

export async function PATCH(req: NextRequest) {
  let body: { autopilotEnabled?: boolean; killSwitch?: boolean };
  try {
    body = (await req.json()) as { autopilotEnabled?: boolean; killSwitch?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const patch: { autopilotEnabled?: boolean; killSwitch?: boolean } = {};
  if (typeof body.autopilotEnabled === "boolean") patch.autopilotEnabled = body.autopilotEnabled;
  if (typeof body.killSwitch === "boolean") patch.killSwitch = body.killSwitch;

  const updated = await saveBossConfig(patch);
  return NextResponse.json({ config: updated });
}
