import { NextRequest, NextResponse } from "next/server";
import { runDailyAgentPipeline } from "@/lib/agents/boss";
import { buildVideoProjectFromBatch } from "@/lib/video/types";
import {
  readVideoQueue,
  saveVideoQueue,
  type AutoVideoQueue,
  type AutoVideoRecord,
} from "@/lib/store";

export const dynamic = "force-dynamic";

const DEFAULT_REPO = "pnishad1437-web/socialwala";
const REPO_PATTERN = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;
const REF_PATTERN = /^[a-zA-Z0-9._\/-]+$/;

function getGitHubConfig() {
  const token = process.env.GITHUB_TOKEN?.trim() || "";
  const repo = process.env.GITHUB_REPO?.trim() || DEFAULT_REPO;
  const ref = process.env.GITHUB_REF?.trim() || "main";
  const validRepo = REPO_PATTERN.test(repo) ? repo : DEFAULT_REPO;
  const validRef = REF_PATTERN.test(ref) && !ref.includes("..") ? ref : "main";
  return { token, repo: validRepo, ref: validRef };
}

interface GhRun {
  id: number;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
}

interface GhArtifact {
  id: number;
  name: string;
  expired: boolean;
  size_in_bytes: number;
}

async function fetchLatestRun(token: string, repo: string): Promise<GhRun | null> {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/render-video.yml/runs?per_page=5`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { workflow_runs?: GhRun[] };
  return data.workflow_runs?.[0] || null;
}

async function fetchMp4Artifact(
  token: string,
  repo: string,
  runId: number
): Promise<GhArtifact | null> {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/runs/${runId}/artifacts`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { artifacts?: GhArtifact[] };
  return (
    (data.artifacts || []).find((a) => !a.expired && a.name.includes("socialwala")) ||
    null
  );
}

async function dispatchFastVoxVideo(
  token: string,
  repo: string,
  ref: string,
  dayOffset: number
): Promise<{ ok: boolean; title: string; date: string; caption?: string; message?: string }> {
  const batch = await runDailyAgentPipeline(dayOffset);
  const track = dayOffset % 2 === 0 ? "opportunity" : "tool";
  const project = buildVideoProjectFromBatch(batch, track);

  // Use snappy VOX Collage theme + tighter duration for fast human feel
  const sanitized = {
    schema: "socialwala.video.v2",
    id: `auto-${batch.date}-d${dayOffset}`,
    track: project.track,
    theme: "vox-collage",
    brandHandle: project.brandHandle,
    urlBadge: project.urlBadge,
    youtubeTitle: project.youtubeTitle,
    youtubeTags: project.youtubeTags,
    igCaption: project.igCaption,
    musicEnabled: true,
    sfxEnabled: true,
    scenes: project.scenes.map((s) => ({
      id: s.id,
      label: s.label,
      eyebrow: s.eyebrow,
      headline: s.headline,
      body: s.body,
      chips: (s.chips || []).slice(0, 3),
      spokenLine: s.spokenLine,
      ttsText: s.ttsText || s.spokenLine,
      durationSeconds: Math.max(3, Math.min(6, s.durationSeconds)),
    })),
  };

  const inlineJson = JSON.stringify(sanitized);
  if (Buffer.byteLength(inlineJson, "utf8") > 62 * 1024) {
    return {
      ok: false,
      title: project.youtubeTitle,
      date: batch.date,
      message: "Generated scene JSON exceeded 62KB limit.",
    };
  }

  const ghRes = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/render-video.yml/dispatches`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ref,
        inputs: {
          scene_json_inline: inlineJson,
          voice: "en-IN-NeerjaExpressiveNeural",
        },
      }),
      signal: AbortSignal.timeout(15000),
    }
  );

  if (!ghRes.ok) {
    return {
      ok: false,
      title: project.youtubeTitle,
      date: batch.date,
      message: `GitHub dispatch failed (HTTP ${ghRes.status})`,
    };
  }

  const captionWithLinks = [
    `Every student link you need today — save & open in Chrome:`,
    ``,
    `• Live Events & Hackathons: https://www.devengers.org/events`,
    `• Daily DSA Challenge & 510+ Sheet: https://www.devengers.org/dsa`,
    `• DevCircle Community: https://www.devengers.org/devcircle`,
    `• Campus PYQs & Notes: https://www.devengers.org/campus`,
    `• Project Gallery: https://www.devengers.org/gallery`,
    `• Fresh Jobs & Internships: https://www.devengers.org/jobs`,
    `• Free Private Tools: https://www.webhurry.com/tools`,
    ``,
    `#Devengers #DSA #Hackathons #TechJobs #Webhurry`,
  ].join("\n");

  return { ok: true, title: project.youtubeTitle, date: batch.date, caption: captionWithLinks };
}

export async function GET() {
  const { token, repo } = getGitHubConfig();
  const queue: AutoVideoQueue = await readVideoQueue();
  const configured = Boolean(token);

  if (!configured) {
    return NextResponse.json({
      configured: false,
      repo,
      queue,
      actionsUrl: `https://github.com/${repo}/actions/workflows/render-video.yml`,
    });
  }

  // Sync status from GitHub Actions whenever current/next is generating or queue is empty
  let changed = false;
  const latestRun = await fetchLatestRun(token, repo).catch(() => null);

  if (latestRun) {
    const isComplete = latestRun.status === "completed" && latestRun.conclusion === "success";
    const artifact = isComplete
      ? await fetchMp4Artifact(token, repo, latestRun.id).catch(() => null)
      : null;

    const target = queue.current;
    if (!target || target.status === "downloaded") {
      // Promote latest finished video if user has nothing ready yet
      if (isComplete && artifact && (!target || target.runId !== latestRun.id)) {
        queue.current = {
          id: `run-${latestRun.id}`,
          date: latestRun.created_at.slice(0, 10),
          dayOffset: (target?.dayOffset ?? -1) + 1,
          title: "Daily Auto Video (VOX Collage)",
          style: "VOX Collage · Fast +18%",
          status: "ready",
          runId: latestRun.id,
          artifactId: artifact.id,
          runUrl: latestRun.html_url,
          updatedAt: new Date().toISOString(),
        };
        changed = true;
      }
    } else if (target.status === "generating") {
      if (isComplete && artifact) {
        target.status = "ready";
        target.runId = latestRun.id;
        target.artifactId = artifact.id;
        target.runUrl = latestRun.html_url;
        target.updatedAt = new Date().toISOString();
        changed = true;
      } else if (latestRun.status === "completed" && latestRun.conclusion !== "success") {
        target.status = "idle";
        target.runUrl = latestRun.html_url;
        target.updatedAt = new Date().toISOString();
        changed = true;
      } else {
        target.runId = latestRun.id;
        target.runUrl = latestRun.html_url;
        changed = true;
      }
    }
  }

  if (changed) {
    await saveVideoQueue(queue);
  }

  return NextResponse.json({
    configured: true,
    repo,
    queue,
    actionsUrl: `https://github.com/${repo}/actions/workflows/render-video.yml`,
  });
}

export async function POST(req: NextRequest) {
  const { token, repo, ref } = getGitHubConfig();
  if (!token) {
    return NextResponse.json(
      { error: "GITHUB_TOKEN is not configured on this server." },
      { status: 503 }
    );
  }

  let body: { action?: "start" | "downloaded" };
  try {
    body = (await req.json()) as { action?: "start" | "downloaded" };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const queue = await readVideoQueue();
  const action = body.action || "start";
  const now = new Date().toISOString();

  if (action === "downloaded") {
    const prev = queue.current;
    if (prev) {
      const doneRecord: AutoVideoRecord = {
        ...prev,
        status: "downloaded",
        downloadedAt: now,
        updatedAt: now,
      };
      queue.history = [doneRecord, ...queue.history.filter((h) => h.id !== doneRecord.id)].slice(0, 14);
    }

    // Automatically start tomorrow's video in the endless daily loop!
    const nextOffset = (prev?.dayOffset ?? 0) + 1;
    const dispatched = await dispatchFastVoxVideo(token, repo, ref, nextOffset);
    queue.current = {
      id: `auto-${dispatched.date}-d${nextOffset}`,
      date: dispatched.date,
      dayOffset: nextOffset,
      title: dispatched.title,
      style: "Meme & Illustration Reel · ~25s · Pop/Whoosh SFX",
      status: dispatched.ok ? "generating" : "idle",
      caption: dispatched.caption,
      updatedAt: now,
    };
    await saveVideoQueue(queue);

    return NextResponse.json({
      ok: dispatched.ok,
      loopStarted: dispatched.ok,
      message: dispatched.ok
        ? "Downloaded! Tomorrow's video is now auto-generating in the background."
        : dispatched.message || "Downloaded, but could not auto-start tomorrow's video.",
      queue,
    });
  }

  // action === "start"
  const nextOffset = queue.current ? queue.current.dayOffset : 0;
  const dispatched = await dispatchFastVoxVideo(token, repo, ref, nextOffset);
  if (!dispatched.ok) {
    return NextResponse.json(
      { ok: false, message: dispatched.message || "Could not start render." },
      { status: 502 }
    );
  }

  queue.current = {
    id: `auto-${dispatched.date}-d${nextOffset}`,
    date: dispatched.date,
    dayOffset: nextOffset,
    title: dispatched.title,
    style: "Meme & Illustration Reel · ~25s · Pop/Whoosh SFX",
    status: "generating",
    caption: dispatched.caption,
    updatedAt: now,
  };
  await saveVideoQueue(queue);

  return NextResponse.json({
    ok: true,
    message: "Generating today's fast VOX Collage video (~90 seconds). You'll be notified when ready!",
    queue,
  });
}
