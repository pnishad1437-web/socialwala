import { NextRequest, NextResponse } from "next/server";
import { getLiveSources } from "@/lib/agents/boss";
import type { DevengersOpportunity } from "@/lib/types";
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

function shortDeadlineLabel(iso: string | null): string {
  if (!iso) return "Open now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Open now";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
}

function scoreViralAppeal(item: DevengersOpportunity): number {
  let score = 0;
  if (item.isFeatured) score += 40;
  if (/intern/i.test(item.title) || /intern/i.test(item.jobType)) score += 35;
  if (/remote|online/i.test(item.location)) score += 20;
  if (/entry|fresher|all|student|individual/i.test(item.experienceLevel)) score += 18;
  if (/₹|rs|inr|\$|lpa/i.test(item.prizeDescription)) score += 25;
  if (/hack|quiz|ai|dev|software|engineer|analyst|product|design/i.test(item.title)) score += 15;
  return score;
}

async function dispatchFastVoxVideo(
  token: string,
  repo: string,
  ref: string,
  dayOffset: number
): Promise<{ ok: boolean; title: string; date: string; caption?: string; message?: string }> {
  const snapshot = await getLiveSources();
  const dateStr = new Date().toISOString().slice(0, 10);

  // Pick 1 top Internship, 1 top Job, and 1 top Hackathon/Event — rotated daily by dayOffset
  const allJobs = [...snapshot.jobs].sort((a, b) => scoreViralAppeal(b) - scoreViralAppeal(a));
  const internships = allJobs.filter((j) => /intern/i.test(j.title) || /intern/i.test(j.jobType));
  const regularJobs = allJobs.filter((j) => !/intern/i.test(j.title) && !/intern/i.test(j.jobType));
  const eventsPool = [...snapshot.featuredEvents, ...snapshot.events]
    .filter((item, pos, arr) => arr.findIndex((x) => x.id === item.id) === pos)
    .sort((a, b) => scoreViralAppeal(b) - scoreViralAppeal(a));

  const pick = (arr: DevengersOpportunity[], offset: number) =>
    arr.length > 0 ? arr[offset % arr.length] : null;

  const pickedEvent = pick(eventsPool, dayOffset);
  const pickedIntern = pick(internships, dayOffset);
  const pickedJob = pick(regularJobs, dayOffset);

  const selectedRaw = [pickedIntern, pickedJob, pickedEvent].filter(
    (x): x is DevengersOpportunity => Boolean(x)
  );
  for (const extra of [...allJobs, ...eventsPool]) {
    if (selectedRaw.length >= 3) break;
    if (!selectedRaw.some((s) => s.id === extra.id)) selectedRaw.push(extra);
  }

  // Always put Events/Hackathons/Quizzes FIRST, Internship SECOND, and Job LAST
  const typePriority = (item: DevengersOpportunity): number => {
    const cat = (item.category || "").toLowerCase();
    const isIntern = /intern/i.test(item.title) || /intern/i.test(item.jobType);
    if (!isIntern && (cat.includes("hack") || cat.includes("quiz") || cat.includes("event") || cat.includes("comp"))) {
      return 0;
    }
    if (isIntern) return 1;
    return 2;
  };
  const ordered = selectedRaw
    .slice(0, 3)
    .sort((a, b) => typePriority(a) - typePriority(b) || scoreViralAppeal(b) - scoreViralAppeal(a));

  const opportunities = ordered.map((item) => ({
    category:
      /intern/i.test(item.title) || /intern/i.test(item.jobType)
        ? "Internship"
        : item.category || "Job",
    title: item.title,
    organizer: item.organizer,
    location: item.location,
    perk: item.prizeDescription || item.jobType || "Open now",
    deadline: shortDeadlineLabel(item.regDeadline),
    url: item.destinationUrl,
  }));

  const reelTitle = opportunities[0]
    ? `3 Live Drops: ${opportunities[0].title} + 2 more`
    : "3 Live Tech Opportunities Today";

  const sanitized = {
    schema: "socialwala.video.v3",
    id: `drops-${dateStr}-d${dayOffset}`,
    track: "opportunity",
    theme: "editorial-typewriter",
    brandHandle: "@devengers.org",
    urlBadge: "devengers.org/jobs",
    musicEnabled: true,
    sfxEnabled: true,
    opportunities,
    scenes: opportunities.map((o, i) => ({
      id: `opp-${i + 1}`,
      label: o.category,
      eyebrow: `#0${i + 1}`,
      headline: o.title,
      body: `${o.organizer} · ${o.location}`,
      chips: [o.perk, o.deadline],
      spokenLine: o.title,
      durationSeconds: 4.4,
    })),
  };

  const inlineJson = JSON.stringify(sanitized);
  if (Buffer.byteLength(inlineJson, "utf8") > 62 * 1024) {
    return {
      ok: false,
      title: reelTitle,
      date: dateStr,
      message: "Generated opportunity JSON exceeded 62KB limit.",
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
      title: reelTitle,
      date: dateStr,
      message: `GitHub dispatch failed (HTTP ${ghRes.status})`,
    };
  }

  const captionLines = [
    `3 live tech drops — open & apply before deadlines:`,
    ``,
    ...opportunities.map(
      (o, i) =>
        `#${i + 1} [${o.category}] ${o.title} — ${o.organizer} (${o.perk}, closes ${o.deadline})\nApply: ${o.url}`
    ),
    ``,
    `More verified roles: https://www.devengers.org/jobs`,
    `#TechJobs #Internships #Hackathons #Devengers`,
  ];

  return {
    ok: true,
    title: reelTitle,
    date: dateStr,
    caption: captionLines.join("\n"),
  };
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
      style: "3-Part Viral Drops · Typewriter + Cutouts",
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
    style: "3-Part Viral Drops · Typewriter + Cutouts",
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
