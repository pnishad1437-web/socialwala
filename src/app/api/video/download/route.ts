import { NextRequest, NextResponse } from "next/server";
import zlib from "zlib";
import { readVideoQueue } from "@/lib/store";

export const dynamic = "force-dynamic";

const DEFAULT_REPO = "pnishad1437-web/socialwala";
const REPO_PATTERN = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;

/**
 * Extracts the first .mp4 entry from an in-memory ZIP buffer using Node's
 * built-in zlib (supports stored method 0 and deflated method 8).
 */
function extractMp4FromZip(zipBuf: Buffer): Buffer | null {
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const maxComment = Math.min(zipBuf.length, 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= zipBuf.length - maxComment; i--) {
    if (i >= 0 && zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > zipBuf.length) break;
    if (zipBuf.readUInt32LE(cdOffset) !== 0x02014b50) break;

    const method = zipBuf.readUInt16LE(cdOffset + 10);
    const compressedSize = zipBuf.readUInt32LE(cdOffset + 20);
    const nameLen = zipBuf.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuf.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuf.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(cdOffset + 42);

    const name = zipBuf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString("utf-8");
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (!name.toLowerCase().endsWith(".mp4")) continue;
    if (localHeaderOffset + 30 > zipBuf.length) return null;
    if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;

    const localNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuf.length) return null;

    const rawEntry = zipBuf.subarray(dataStart, dataEnd);
    if (method === 0) return rawEntry;
    if (method === 8) return zlib.inflateRawSync(rawEntry);
    return null;
  }

  return null;
}

export async function GET(req: NextRequest) {
  const token = process.env.GITHUB_TOKEN?.trim();
  const repoRaw = process.env.GITHUB_REPO?.trim() || DEFAULT_REPO;
  const repo = REPO_PATTERN.test(repoRaw) ? repoRaw : DEFAULT_REPO;

  if (!token) {
    return NextResponse.json(
      { error: "GITHUB_TOKEN is not configured." },
      { status: 503 }
    );
  }

  const artifactParam = req.nextUrl.searchParams.get("artifactId");
  const isPreview = req.nextUrl.searchParams.get("preview") === "1";

  const queue = await readVideoQueue();
  const allowedArtifactIds = new Set<number>();
  if (queue.current?.artifactId) allowedArtifactIds.add(queue.current.artifactId);
  if (queue.next?.artifactId) allowedArtifactIds.add(queue.next.artifactId);
  for (const rec of queue.history) {
    if (rec.artifactId) allowedArtifactIds.add(rec.artifactId);
  }

  let artifactId: number | null = null;

  if (artifactParam && /^\d+$/.test(artifactParam)) {
    const candidate = Number(artifactParam);
    if (allowedArtifactIds.has(candidate)) {
      artifactId = candidate;
    } else {
      const metaRes = await fetch(
        `https://api.github.com/repos/${repo}/actions/artifacts/${candidate}`,
        {
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${token}`,
            "X-GitHub-Api-Version": "2022-11-28",
          },
          signal: AbortSignal.timeout(15000),
        }
      );
      if (!metaRes.ok) {
        return NextResponse.json(
          { error: "Requested video artifact not found or not allowed." },
          { status: 403 }
        );
      }
      const meta = (await metaRes.json()) as { name?: string };
      if (meta.name !== "socialwala-video-mp4") {
        return NextResponse.json(
          { error: "Requested artifact is not an allowed Socialwala video." },
          { status: 403 }
        );
      }
      artifactId = candidate;
    }
  } else if (queue.current?.artifactId) {
    artifactId = queue.current.artifactId;
  }

  if (!artifactId) {
    return NextResponse.json(
      { error: "No ready video artifact found yet." },
      { status: 404 }
    );
  }

  const ghRes = await fetch(
    `https://api.github.com/repos/${repo}/actions/artifacts/${artifactId}/zip`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(30000),
    }
  );

  if (!ghRes.ok || !ghRes.body) {
    return NextResponse.json(
      { error: `Could not download video artifact (HTTP ${ghRes.status}).` },
      { status: 502 }
    );
  }

  if (isPreview) {
    const arrayBuf = await ghRes.arrayBuffer();
    const mp4 = extractMp4FromZip(Buffer.from(arrayBuf));
    if (!mp4) {
      return NextResponse.json(
        { error: "Could not extract MP4 preview from artifact." },
        { status: 502 }
      );
    }
    const headers = new Headers();
    headers.set("Content-Type", "video/mp4");
    headers.set("Content-Length", String(mp4.byteLength));
    headers.set("Content-Disposition", 'inline; filename="socialwala-preview.mp4"');
    headers.set("Cache-Control", "private, no-store, max-age=0");
    return new NextResponse(new Uint8Array(mp4), {
      status: 200,
      headers,
    });
  }

  const headers = new Headers();
  headers.set("Content-Type", "application/zip");
  headers.set(
    "Content-Disposition",
    `attachment; filename="socialwala-daily-video-${new Date().toISOString().slice(0, 10)}.zip"`
  );
  headers.set("Cache-Control", "private, no-store, max-age=0");

  return new NextResponse(ghRes.body, {
    status: 200,
    headers,
  });
}
