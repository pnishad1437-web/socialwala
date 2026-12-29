import { NextRequest, NextResponse } from "next/server";
import { readVideoQueue } from "@/lib/store";

export const dynamic = "force-dynamic";

const DEFAULT_REPO = "pnishad1437-web/socialwala";
const REPO_PATTERN = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;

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
