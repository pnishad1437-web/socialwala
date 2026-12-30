import crypto from "crypto";
import { auditCopy } from "@/lib/humanizer";
import { publishToChannel, type PublishableChannelId } from "@/lib/publishers";
import {
  appendBossLog,
  readBossConfigStrict,
  updateBatchItem,
  type BossLogEntry,
} from "@/lib/store";
import { sanitizeExternalUrl } from "@/lib/url";
import type { ChannelId, DailyBatch } from "@/lib/types";

const AUTO_PUBLISH_CHANNELS: ReadonlySet<string> = new Set<PublishableChannelId>([
  "linkedin_devengers",
  "linkedin_webhurry",
  "instagram_devengers",
  "instagram_webhurry",
]);

function isAutoPublishChannel(channel: ChannelId): channel is PublishableChannelId {
  return AUTO_PUBLISH_CHANNELS.has(channel);
}

function makeLog(
  date: string,
  channel: string,
  decision: BossLogEntry["decision"],
  checks: string[],
  reason: string,
  externalUrl?: string
): BossLogEntry {
  return {
    id: `boss-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
    date,
    channel,
    decision,
    checks,
    reason,
    externalUrl,
    createdAt: new Date().toISOString(),
  };
}

function buildCarouselUrls(
  batch: DailyBatch,
  item: DailyBatch["items"][number]
): string[] {
  const baseRaw = process.env.SOCIALWALA_URL?.trim() || "https://socialwala.vercel.app";
  const base = baseRaw.replace(/\/+$/, "");
  const dayMatch = item.content.match(/\bDay\s+(\d+)\b/i);
  const day = dayMatch ? dayMatch[1] : "1";

  const slides = (item.carouselSlides || []).slice(0, 10);
  if (slides.length >= 2) {
    const total = slides.length;
    return slides.map((s, idx) => {
      const p = new URLSearchParams({
        brand: "devengers",
        day,
        slide: String(idx + 1),
        total: String(total),
        tag: s.tag || "VERIFIED DROP",
        title: s.headline || "Tech Opportunity",
        sub: s.subhead || s.body || "Verified free opportunity on devengers.org",
      });
      return `${base}/api/poster?${p.toString()}`;
    });
  }

  return [];
}

function buildPosterUrl(batch: DailyBatch, channel: PublishableChannelId): string | undefined {
  if (channel !== "instagram_devengers" && channel !== "instagram_webhurry") {
    return undefined;
  }
  const baseRaw = process.env.SOCIALWALA_URL?.trim() || "https://socialwala.vercel.app";
  const base = baseRaw.replace(/\/+$/, "");
  const dayMatch = batch.items.find((i) => /\bDay\s+(\d+)\b/i.test(i.content))?.content.match(/\bDay\s+(\d+)\b/i);
  const day = dayMatch ? dayMatch[1] : "1";

  const params = new URLSearchParams();
  params.set("day", day);

  if (channel === "instagram_webhurry") {
    params.set("brand", "webhurry");
    params.set("tag", "FREE ON-DEVICE TOOL");
    params.set("title", batch.selectedWebhurryTool?.name || "Free Webhurry Tool");
    params.set(
      "sub",
      batch.selectedWebhurryTool?.description ||
        "Runs privately in your browser — zero uploads, zero sign-up."
    );
  } else {
    params.set("brand", "devengers");
    params.set("tag", "VERIFIED TECH DROPS");
    const count = batch.selectedJobs.length + batch.selectedEvents.length;
    params.set(
      "title",
      count > 0
        ? `${count} Free Jobs & Events Open Now`
        : "Top Free Tech Opportunities"
    );
    const first = batch.selectedJobs[0]?.title || batch.selectedEvents[0]?.title;
    params.set(
      "sub",
      first
        ? `Includes ${first} + direct apply links on devengers.org`
        : "Fresh jobs, internships & hackathons with direct apply links."
    );
  }

  return `${base}/api/poster?${params.toString()}`;
}

export async function runBossSurveillance(batch: DailyBatch): Promise<{
  mode: "autopilot" | "approve_only" | "kill_switch";
  published: number;
  blocked: number;
  skipped: number;
  entries: BossLogEntry[];
}> {
  const entries: BossLogEntry[] = [];
  let config;
  try {
    config = await readBossConfigStrict();
  } catch (err) {
    console.error("runBossSurveillance: readBossConfigStrict failed (failing closed):", err);
    entries.push(
      makeLog(
        batch.date,
        "all",
        "blocked",
        ["kill_switch:FAIL_CLOSED"],
        "Boss config unavailable — failing closed and blocking all automated publishing."
      )
    );
    await appendBossLog(entries);
    return { mode: "kill_switch", published: 0, blocked: 1, skipped: 0, entries };
  }

  const envAutopilot = process.env.AUTOPILOT_MODE?.trim().toLowerCase() === "true";
  const autopilotActive = (config.autopilotEnabled || envAutopilot) && !config.killSwitch;

  if (config.killSwitch) {
    entries.push(
      makeLog(
        batch.date,
        "all",
        "blocked",
        ["kill_switch:ACTIVE"],
        "Emergency kill switch is ON — all automated publishing halted."
      )
    );
    await appendBossLog(entries);
    return { mode: "kill_switch", published: 0, blocked: 1, skipped: 0, entries };
  }

  if (!autopilotActive) {
    entries.push(
      makeLog(
        batch.date,
        "all",
        "awaiting_approval",
        ["mode:APPROVE_ONLY"],
        "Autopilot is OFF — batch saved safely in Approve Queue."
      )
    );
    await appendBossLog(entries);
    return { mode: "approve_only", published: 0, blocked: 0, skipped: batch.items.length, entries };
  }

  let published = 0;
  let blocked = 0;
  let skipped = 0;

  for (const item of batch.items) {
    if (item.channel === "whatsapp_devengers") {
      skipped++;
      entries.push(
        makeLog(
          batch.date,
          item.channel,
          "skipped_manual",
          ["ban_shield:ACTIVE"],
          "WhatsApp Channel stays 1-tap manual to protect your number from bans."
        )
      );
      continue;
    }

    if (item.channel === "x_personal") {
      skipped++;
      entries.push(
        makeLog(
          batch.date,
          item.channel,
          "skipped_manual",
          ["free_tier_shield:ACTIVE"],
          "Personal X stays 1-tap copy & post (X API requires paid Pay-Per-Use credits)."
        )
      );
      continue;
    }

    if (!isAutoPublishChannel(item.channel)) {
      skipped++;
      continue;
    }

    const checks: string[] = [];
    const audit = auditCopy(item.content);
    if (!audit.clean) {
      blocked++;
      entries.push(
        makeLog(
          batch.date,
          item.channel,
          "blocked",
          ["humanizer:FAIL"],
          `Blocked robotic phrasing: ${audit.flagged.slice(0, 3).join(", ")}`
        )
      );
      continue;
    }
    checks.push("humanizer:PASS");

    const invalidLink = item.links.find((l) => !sanitizeExternalUrl(l.url));
    if (invalidLink) {
      blocked++;
      entries.push(
        makeLog(
          batch.date,
          item.channel,
          "blocked",
          [...checks, "urls:FAIL"],
          `Blocked unsafe/invalid link on "${invalidLink.label}".`
        )
      );
      continue;
    }
    checks.push("urls:PASS");

    if (item.channel === "linkedin_devengers" || item.channel === "linkedin_webhurry") {
      checks.push("day_tracker:NOT_REQUIRED");
    } else {
      const hasDayTag = /\bDay\s+\d+\b/i.test(item.content);
      checks.push(hasDayTag ? "day_tracker:PASS" : "day_tracker:WARN");
    }

    const idempotencyKey = `boss-${batch.date}-${item.channel}`;
    const mediaUrls =
      item.channel === "instagram_devengers" ? buildCarouselUrls(batch, item) : [];
    const mediaUrl =
      mediaUrls.length >= 2 ? undefined : buildPosterUrl(batch, item.channel);
    const result = await publishToChannel({
      channel: item.channel,
      content: item.content,
      mediaUrl,
      mediaUrls: mediaUrls.length >= 2 ? mediaUrls : undefined,
      idempotencyKey,
      batchId: batch.id,
      itemId: item.id,
      dryRun: false,
    });

    if (result.status === "published") {
      published++;
      await updateBatchItem(batch.id, item.id, { status: "published" });
      entries.push(
        makeLog(
          batch.date,
          item.channel,
          "auto_published",
          [...checks, "rate_cap:PASS"],
          "Passed all Boss gates and published via official API.",
          result.externalUrl
        )
      );
    } else if (result.status === "not_configured") {
      skipped++;
      entries.push(
        makeLog(
          batch.date,
          item.channel,
          "skipped_unconfigured",
          checks,
          `Waiting for env keys: ${(result.missingEnv || []).join(", ")}`
        )
      );
    } else {
      blocked++;
      entries.push(
        makeLog(
          batch.date,
          item.channel,
          "failed",
          checks,
          result.message || "Blocked or rejected by official API safety guard."
        )
      );
    }
  }

  await appendBossLog(entries);
  return { mode: "autopilot", published, blocked, skipped, entries };
}
