import { createHash, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { runDailyAgentPipeline, getLiveSources } from "@/lib/agents/boss";
import { runBossSurveillance } from "@/lib/boss/supervisor";
import { readBatches, readVideoQueue, saveBatch, saveVideoQueue } from "@/lib/store";
import type { DevengersOpportunity } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MIN_SECRET_LENGTH = 16;
const DEFAULT_REPO = "pnishad1437-web/socialwala";
const REPO_PATTERN = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;
const REF_PATTERN = /^[a-zA-Z0-9._\/-]+$/;

function safeBearerMatch(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader) return false;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return false;
  }

  const provided = parts[1];
  if (!provided) return false;

  const expectedDigest = createHash("sha256").update(expectedSecret, "utf8").digest();
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();

  return timingSafeEqual(expectedDigest, providedDigest);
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

function shortDeadlineLabel(iso: string | null): string {
  if (!iso) return "Open now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Open now";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
}

async function maybeTriggerDailyVideo(dateStr: string): Promise<"dispatched" | "skipped_existing" | "skipped_no_token" | "failed"> {
  const token = process.env.GITHUB_TOKEN?.trim() || "";
  if (!token) return "skipped_no_token";

  const queue = await readVideoQueue();
  if (
    queue.current &&
    queue.current.date === dateStr &&
    (queue.current.status === "generating" || queue.current.status === "ready")
  ) {
    return "skipped_existing";
  }

  const repoRaw = process.env.GITHUB_REPO?.trim() || DEFAULT_REPO;
  const refRaw = process.env.GITHUB_REF?.trim() || "main";
  const repo = REPO_PATTERN.test(repoRaw) ? repoRaw : DEFAULT_REPO;
  const ref = REF_PATTERN.test(refRaw) && !refRaw.includes("..") ? refRaw : "main";

  const snapshot = await getLiveSources();
  const nextOffset = (queue.current?.dayOffset ?? -1) + 1;
  const allJobs = [...snapshot.jobs].sort((a, b) => scoreViralAppeal(b) - scoreViralAppeal(a));
  const internships = allJobs.filter((j) => /intern/i.test(j.title) || /intern/i.test(j.jobType));
  const regularJobs = allJobs.filter((j) => !/intern/i.test(j.title) && !/intern/i.test(j.jobType));
  const eventsPool = [...snapshot.featuredEvents, ...snapshot.events]
    .filter((item, pos, arr) => arr.findIndex((x) => x.id === item.id) === pos)
    .sort((a, b) => scoreViralAppeal(b) - scoreViralAppeal(a));

  const pick = (arr: DevengersOpportunity[], offset: number) =>
    arr.length > 0 ? arr[offset % arr.length] : null;

  const selectedRaw = [
    pick(internships, nextOffset),
    pick(regularJobs, nextOffset),
    pick(eventsPool, nextOffset),
  ].filter((x): x is DevengersOpportunity => Boolean(x));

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

  const inlineJson = JSON.stringify({
    schema: "socialwala.video.v3",
    id: `drops-${dateStr}-d${nextOffset}`,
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
      eyebrow: `0${i + 1}`,
      headline: o.title,
      body: `${o.organizer} · ${o.location}`,
      chips: [o.perk, o.deadline],
      spokenLine: o.title,
      durationSeconds: 4.4,
    })),
  });

  if (Buffer.byteLength(inlineJson, "utf8") > 62 * 1024) return "failed";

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
          voice: "en-IN-PrabhatNeural",
        },
      }),
      signal: AbortSignal.timeout(15000),
    }
  );

  if (!ghRes.ok) return "failed";

  const captionLines = [
    `3 live tech drops — open & apply before deadlines:`,
    ``,
    ...opportunities.map(
      (o, i) =>
        `${i + 1}. [${o.category}] ${o.title} — ${o.organizer} (${o.perk}, closes ${o.deadline})\nApply: ${o.url}`
    ),
    ``,
    `More verified roles: https://www.devengers.org/jobs`,
    `TechJobs · Internships · Hackathons · Devengers`,
  ];

  queue.current = {
    id: `auto-${dateStr}-d${nextOffset}`,
    date: dateStr,
    dayOffset: nextOffset,
    title: opportunities[0] ? `3 Live Drops: ${opportunities[0].title} + 2 more` : "3 Live Tech Opportunities Today",
    style: "3-Part Viral Drops · Typewriter + Cutouts",
    status: "generating",
    caption: captionLines.join("\n"),
    updatedAt: new Date().toISOString(),
  };
  await saveVideoQueue(queue);
  return "dispatched";
}

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim() ?? "";

  if (secret.length < MIN_SECRET_LENGTH) {
    return NextResponse.json(
      {
        error: "CRON_SECRET is not configured (minimum 16 characters required).",
      },
      { status: 503 }
    );
  }

  if (!safeBearerMatch(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const todayIst = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const existingBatches = await readBatches();
  const existingToday = existingBatches.find((b) => b.date === todayIst);

  if (existingToday) {
    // Do NOT regenerate a second batch or burn extra seenOpportunities on the evening run.
    const videoStatus = await maybeTriggerDailyVideo(existingToday.date).catch(
      () => "failed" as const
    );
    return NextResponse.json({
      batchId: existingToday.id,
      date: existingToday.date,
      engine: existingToday.engine,
      itemCount: existingToday.items.length,
      videoStatus,
      reusedExistingBatch: true,
      bossMode: "skipped_already_ran_today",
      bossSummary: null,
    });
  }

  const batch = await runDailyAgentPipeline(0);
  await saveBatch(batch);

  const [videoStatus, bossReport] = await Promise.all([
    maybeTriggerDailyVideo(batch.date).catch(() => "failed" as const),
    runBossSurveillance(batch).catch(() => null),
  ]);

  return NextResponse.json({
    batchId: batch.id,
    date: batch.date,
    engine: batch.engine,
    itemCount: batch.items.length,
    videoStatus,
    bossMode: bossReport?.mode || "approve_only",
    bossSummary: bossReport
      ? {
          published: bossReport.published,
          blocked: bossReport.blocked,
          skipped: bossReport.skipped,
          decisions: bossReport.entries.map((e) => ({
            channel: e.channel,
            decision: e.decision,
            checks: e.checks,
            reason: e.reason,
          })),
        }
      : null,
  });
}
