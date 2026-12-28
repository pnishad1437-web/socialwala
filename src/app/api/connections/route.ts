import { NextResponse } from "next/server";
import { getConnectionsStatus } from "@/lib/publishers";
import { getStorageBackend, readPublishLog } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const publishLog = await readPublishLog();
  const connections = getConnectionsStatus(publishLog);

  return NextResponse.json({
    storage: getStorageBackend(),
    connections,
    publishLog: publishLog.slice(0, 50),
  });
}
