import crypto from "crypto";
import { appendPublishLog, readPublishLogStrict } from "@/lib/store";
import type {
  ChannelConnectionStatus,
  ChannelId,
  PublishLogEntry,
  SafetyMode,
} from "@/lib/types";

export interface ChannelPolicy {
  channel: PublishableChannelId;
  label: string;
  mode: SafetyMode;
  dailyCap: number;
  cooldownMinutes: number;
  requiredEnv: readonly string[];
  manualOnly?: boolean;
}

export type PublishableChannelId =
  | "linkedin_devengers"
  | "linkedin_webhurry"
  | "x_personal"
  | "instagram_devengers"
  | "instagram_webhurry"
  | "whatsapp_devengers";

export const CHANNEL_POLICIES: Record<PublishableChannelId, ChannelPolicy> = {
  linkedin_devengers: {
    channel: "linkedin_devengers",
    label: "LinkedIn — Devengers Page",
    mode: "official_api",
    dailyCap: 1,
    cooldownMinutes: 480,
    requiredEnv: ["LINKEDIN_ACCESS_TOKEN", "LINKEDIN_DEVENGERS_PAGE_ID"],
  },
  linkedin_webhurry: {
    channel: "linkedin_webhurry",
    label: "LinkedIn — Webhurry Page",
    mode: "official_api",
    dailyCap: 1,
    cooldownMinutes: 480,
    requiredEnv: ["LINKEDIN_ACCESS_TOKEN", "LINKEDIN_WEBHURRY_PAGE_ID"],
  },
  x_personal: {
    channel: "x_personal",
    label: "X (Twitter) — Personal",
    mode: "one_tap_share",
    dailyCap: 6,
    cooldownMinutes: 45,
    requiredEnv: [],
    manualOnly: true,
  },
  instagram_devengers: {
    channel: "instagram_devengers",
    label: "Instagram — Devengers",
    mode: "official_api",
    dailyCap: 2,
    cooldownMinutes: 360,
    requiredEnv: ["META_IG_ACCESS_TOKEN", "META_IG_DEVENGERS_ID"],
  },
  instagram_webhurry: {
    channel: "instagram_webhurry",
    label: "Instagram — Webhurry",
    mode: "official_api",
    dailyCap: 2,
    cooldownMinutes: 360,
    requiredEnv: ["META_IG_ACCESS_TOKEN", "META_IG_WEBHURRY_ID"],
  },
  whatsapp_devengers: {
    channel: "whatsapp_devengers",
    label: "WhatsApp — Devengers Channel",
    mode: "one_tap_share",
    dailyCap: 2,
    cooldownMinutes: 180,
    requiredEnv: [],
    manualOnly: true,
  },
};

export const PUBLISHABLE_CHANNELS = Object.keys(CHANNEL_POLICIES) as PublishableChannelId[];

export function isPublishableChannel(value: unknown): value is PublishableChannelId {
  return typeof value === "string" && value in CHANNEL_POLICIES;
}

function getMissingEnv(envKeys: readonly string[], channel?: PublishableChannelId): string[] {
  return envKeys.filter((key) => {
    if (
      key === "META_IG_ACCESS_TOKEN" &&
      channel === "instagram_webhurry" &&
      process.env.META_IG_WEBHURRY_TOKEN?.trim()
    ) {
      return false;
    }
    return !process.env[key]?.trim();
  });
}

function normalizeLinkedInOrgUrn(raw: string): { ok: true; urn: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "LinkedIn organization URN is empty." };
  }
  if (trimmed.toLowerCase().startsWith("urn:li:person:")) {
    return {
      ok: false,
      error: "Personal LinkedIn posting is strictly blocked. Only urn:li:organization:... is allowed.",
    };
  }
  const urn = trimmed.startsWith("urn:li:") ? trimmed : `urn:li:organization:${trimmed}`;
  if (!urn.startsWith("urn:li:organization:")) {
    return {
      ok: false,
      error: "Invalid LinkedIn author URN. Only urn:li:organization:... is allowed.",
    };
  }
  const orgId = urn.slice("urn:li:organization:".length);
  if (!/^[a-zA-Z0-9_-]+$/.test(orgId)) {
    return {
      ok: false,
      error: "Malformed LinkedIn organization ID.",
    };
  }
  return { ok: true, urn };
}

function isValidHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    // Block IPv6 literals (e.g., [::1], [fe80::1])
    if (host.startsWith("[") || host.includes(":")) return false;
    // Block IPv4 literals (e.g., 127.0.0.1, 10.0.0.1, 169.254.169.254)
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

export function computeContentHash(content: string): string {
  const normalized = content.replace(/\s+/g, " ").trim().toLowerCase();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function getUtcDayKey(iso: string): string {
  return iso.slice(0, 10);
}

function getChannelStats(channel: ChannelId, policy: ChannelPolicy, logs: PublishLogEntry[]) {
  const todayKey = getUtcDayKey(new Date().toISOString());
  const publishedLogs = logs.filter((entry) => entry.channel === channel && entry.status === "published");
  const todayCount = publishedLogs.filter((entry) => getUtcDayKey(entry.createdAt) === todayKey).length;

  let nextAllowedAt: string | null = null;
  if (publishedLogs.length > 0) {
    const latestMs = Math.max(...publishedLogs.map((entry) => Date.parse(entry.createdAt)).filter(Number.isFinite));
    if (Number.isFinite(latestMs)) {
      const cooldownEndMs = latestMs + policy.cooldownMinutes * 60_000;
      if (cooldownEndMs > Date.now()) {
        nextAllowedAt = new Date(cooldownEndMs).toISOString();
      }
    }
  }

  if (todayCount >= policy.dailyCap) {
    const tomorrow = new Date();
    tomorrow.setUTCHours(24, 0, 0, 0);
    const tomorrowIso = tomorrow.toISOString();
    if (!nextAllowedAt || Date.parse(tomorrowIso) > Date.parse(nextAllowedAt)) {
      nextAllowedAt = tomorrowIso;
    }
  }

  return { todayCount, nextAllowedAt };
}

export function getConnectionsStatus(logs: PublishLogEntry[]): ChannelConnectionStatus[] {
  return PUBLISHABLE_CHANNELS.map((channelId) => {
    const policy = CHANNEL_POLICIES[channelId];
    const missingEnv = getMissingEnv(policy.requiredEnv, channelId);
    const configured = policy.manualOnly ? true : missingEnv.length === 0;
    const { todayCount, nextAllowedAt } = getChannelStats(channelId, policy, logs);

    return {
      channel: policy.channel,
      label: policy.label,
      mode: policy.mode,
      configured,
      missingEnv,
      dailyCap: policy.dailyCap,
      cooldownMinutes: policy.cooldownMinutes,
      todayCount,
      nextAllowedAt,
    };
  });
}

export interface PublishRequestParams {
  channel: PublishableChannelId;
  content: string;
  idempotencyKey: string;
  batchId?: string;
  itemId?: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  dryRun?: boolean;
}

export interface PublishResult {
  httpStatus: number;
  status: "published" | "dry_run" | "not_configured" | "blocked" | "duplicate" | "rate_limited" | "failed";
  channel: PublishableChannelId;
  message: string;
  missingEnv?: string[];
  externalId?: string;
  externalUrl?: string;
  nextAllowedAt?: string | null;
  logEntry?: PublishLogEntry;
  preflight?: {
    dailyCap: number;
    todayCount: number;
    cooldownMinutes: number;
    contentHash: string;
    configured: boolean;
    missingEnv: string[];
  };
}

function makeLogId(): string {
  return `pub-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
}

async function publishLinkedInOrg(params: {
  orgUrn: string;
  token: string;
  content: string;
}): Promise<{ ok: true; externalId: string; externalUrl?: string } | { ok: false; error: string }> {
  const version = process.env.LINKEDIN_API_VERSION?.trim() || "202501";
  const res = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.token}`,
      "Content-Type": "application/json",
      "LinkedIn-Version": version,
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: params.orgUrn,
      commentary: params.content,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    return { ok: false, error: `LinkedIn API error (HTTP ${res.status})` };
  }

  const restliId = res.headers.get("x-restli-id") || `li-${Date.now()}`;
  return {
    ok: true,
    externalId: restliId,
    externalUrl: restliId.startsWith("urn:li:")
      ? `https://www.linkedin.com/feed/update/${encodeURIComponent(restliId)}/`
      : undefined,
  };
}

async function publishX(params: {
  token: string;
  content: string;
}): Promise<{ ok: true; externalId: string; externalUrl?: string } | { ok: false; error: string }> {
  const res = await fetch("https://api.twitter.com/2/tweets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text: params.content,
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    return { ok: false, error: `X API error (HTTP ${res.status})` };
  }

  const data = (await res.json()) as { data?: { id?: string } };
  const tweetId = data.data?.id;
  if (!tweetId) {
    return { ok: false, error: "X API returned success without a tweet ID." };
  }

  return {
    ok: true,
    externalId: tweetId,
    externalUrl: `https://x.com/i/web/status/${tweetId}`,
  };
}

async function createAndParseIgContainer(
  graphBase: string,
  igUserId: string,
  params: URLSearchParams
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const createRes = await fetch(`${graphBase}/${encodeURIComponent(igUserId)}/media`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    signal: AbortSignal.timeout(25000),
  });

  if (!createRes.ok) {
    let detail = "";
    try {
      const errBody = (await createRes.json()) as {
        error?: { message?: string; code?: number; error_subcode?: number };
      };
      const code = errBody.error?.code;
      const subcode = errBody.error?.error_subcode;
      const msg = (errBody.error?.message || "").slice(0, 180);
      detail = msg ? ` — ${msg}${code ? ` (code ${code}${subcode ? `/${subcode}` : ""})` : ""}` : "";
    } catch {
      detail = "";
    }
    return { ok: false, error: `Instagram container error (HTTP ${createRes.status})${detail}` };
  }

  const createData = (await createRes.json()) as { id?: string };
  if (!createData.id) {
    return { ok: false, error: "Instagram did not return a creation container ID." };
  }
  return { ok: true, id: createData.id };
}

async function pollIgContainer(
  graphBase: string,
  creationId: string,
  token: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  let lastStatus = "UNKNOWN";
  for (let attempt = 0; attempt < 6; attempt++) {
    const statusRes = await fetch(
      `${graphBase}/${encodeURIComponent(creationId)}?fields=status_code`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
      }
    );
    if (statusRes.ok) {
      const statusData = (await statusRes.json()) as { status_code?: string };
      lastStatus = statusData.status_code || "UNKNOWN";
      if (lastStatus === "FINISHED") return { ok: true };
      if (lastStatus === "ERROR" || lastStatus === "EXPIRED") {
        return { ok: false, error: `Instagram media container failed with status ${lastStatus}.` };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return {
    ok: false,
    error: `Instagram media container not ready after polling (last status: ${lastStatus}).`,
  };
}

async function publishInstagram(params: {
  igUserId: string;
  token: string;
  caption: string;
  mediaUrl?: string;
  mediaUrls?: string[];
}): Promise<{ ok: true; externalId: string; externalUrl?: string } | { ok: false; error: string }> {
  const graphBase = "https://graph.facebook.com/v21.0";
  const carouselUrls = (params.mediaUrls || []).slice(0, 10);
  let creationId: string;

  if (carouselUrls.length >= 2) {
    // Official Instagram Carousel Album flow
    const childIds: string[] = [];
    for (const slideUrl of carouselUrls) {
      const childBody = new URLSearchParams({
        image_url: slideUrl,
        is_carousel_item: "true",
        access_token: params.token,
      });
      const childRes = await createAndParseIgContainer(graphBase, params.igUserId, childBody);
      if (!childRes.ok) return childRes;
      const pollChild = await pollIgContainer(graphBase, childRes.id, params.token);
      if (!pollChild.ok) return pollChild;
      childIds.push(childRes.id);
    }

    const parentBody = new URLSearchParams({
      media_type: "CAROUSEL",
      children: childIds.join(","),
      caption: params.caption,
      access_token: params.token,
    });
    const parentRes = await createAndParseIgContainer(graphBase, params.igUserId, parentBody);
    if (!parentRes.ok) return parentRes;
    creationId = parentRes.id;
  } else {
    const singleUrl = carouselUrls[0] || params.mediaUrl;
    if (!singleUrl) {
      return { ok: false, error: "Instagram publishing requires at least one image URL." };
    }
    const createBody = new URLSearchParams({
      image_url: singleUrl,
      caption: params.caption,
      access_token: params.token,
    });
    const singleRes = await createAndParseIgContainer(graphBase, params.igUserId, createBody);
    if (!singleRes.ok) return singleRes;
    creationId = singleRes.id;
  }

  const readyCheck = await pollIgContainer(graphBase, creationId, params.token);
  if (!readyCheck.ok) return readyCheck;

  // Final Step: Publish container
  const publishBody = new URLSearchParams({
    creation_id: creationId,
    access_token: params.token,
  });

  const publishRes = await fetch(`${graphBase}/${encodeURIComponent(params.igUserId)}/media_publish`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: publishBody.toString(),
    signal: AbortSignal.timeout(20000),
  });

  if (!publishRes.ok) {
    let detail = "";
    try {
      const errBody = (await publishRes.json()) as {
        error?: { message?: string; code?: number; error_subcode?: number };
      };
      const code = errBody.error?.code;
      const subcode = errBody.error?.error_subcode;
      const msg = (errBody.error?.message || "").slice(0, 180);
      detail = msg ? ` — ${msg}${code ? ` (code ${code}${subcode ? `/${subcode}` : ""})` : ""}` : "";
    } catch {
      detail = "";
    }
    return { ok: false, error: `Instagram publish error (HTTP ${publishRes.status})${detail}` };
  }

  const publishData = (await publishRes.json()) as { id?: string };
  const mediaId = publishData.id;
  if (!mediaId) {
    return { ok: false, error: "Instagram publish succeeded without returning a media ID." };
  }

  return {
    ok: true,
    externalId: mediaId,
  };
}

export async function publishToChannel(params: PublishRequestParams): Promise<PublishResult> {
  const policy = CHANNEL_POLICIES[params.channel];
  const content = params.content.trim();
  const idempotencyKey = params.idempotencyKey.trim();

  if (!content) {
    return {
      httpStatus: 400,
      status: "failed",
      channel: params.channel,
      message: "Post content cannot be empty.",
    };
  }

  if (policy.manualOnly) {
    return {
      httpStatus: 400,
      status: "blocked",
      channel: params.channel,
      message: "WhatsApp Channel uses safe 1-tap manual share only (no automated API posting).",
    };
  }

  const isLinkedIn = params.channel === "linkedin_devengers" || params.channel === "linkedin_webhurry";
  const isInstagram = params.channel === "instagram_devengers" || params.channel === "instagram_webhurry";

  const validMediaUrls = (params.mediaUrls || []).filter(isValidHttpsUrl);
  const hasValidMedia =
    validMediaUrls.length > 0 || Boolean(params.mediaUrl && isValidHttpsUrl(params.mediaUrl));

  if (isInstagram && !hasValidMedia) {
    return {
      httpStatus: 400,
      status: "failed",
      channel: params.channel,
      message: "Instagram publishing requires a valid public https:// mediaUrl.",
    };
  }

  let logs: PublishLogEntry[];
  try {
    logs = await readPublishLogStrict();
  } catch {
    return {
      httpStatus: 503,
      status: "failed",
      channel: params.channel,
      message: "Safety log unavailable — refusing to publish (fail-closed).",
    };
  }
  const contentHash = computeContentHash(content);
  const missingEnv = getMissingEnv(policy.requiredEnv, params.channel);
  const configured = missingEnv.length === 0;
  const { todayCount, nextAllowedAt } = getChannelStats(params.channel, policy, logs);

  // Org-URN-only guard (runs even during dryRun if page ID env is set)
  let resolvedOrgUrn: string | null = null;
  if (isLinkedIn) {
    const pageEnvKey =
      params.channel === "linkedin_devengers"
        ? "LINKEDIN_DEVENGERS_PAGE_ID"
        : "LINKEDIN_WEBHURRY_PAGE_ID";
    const rawOrgValue = process.env[pageEnvKey]?.trim();
    if (rawOrgValue) {
      const check = normalizeLinkedInOrgUrn(rawOrgValue);
      if (!check.ok) {
        return {
          httpStatus: 403,
          status: "blocked",
          channel: params.channel,
          message: check.error,
        };
      }
      resolvedOrgUrn = check.urn;
    }
  }

  // Idempotency key deduplication
  const existingByKey = logs.find(
    (entry) =>
      entry.idempotencyKey === idempotencyKey &&
      entry.channel === params.channel &&
      entry.status === "published"
  );
  if (existingByKey) {
    return {
      httpStatus: 409,
      status: "duplicate",
      channel: params.channel,
      message: "Already published with this idempotency key.",
      externalId: existingByKey.externalId,
      externalUrl: existingByKey.externalUrl,
      logEntry: existingByKey,
    };
  }

  // 7-day exact content hash deduplication lock
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const duplicateContent = logs.find(
    (entry) =>
      entry.channel === params.channel &&
      entry.status === "published" &&
      entry.contentHash === contentHash &&
      Date.parse(entry.createdAt) >= sevenDaysAgoMs
  );
  if (duplicateContent) {
    return {
      httpStatus: 409,
      status: "duplicate",
      channel: params.channel,
      message: "Blocked by 7-day duplicate content lock (same text already published to this channel).",
      logEntry: duplicateContent,
    };
  }

  // Daily cap check
  if (todayCount >= policy.dailyCap) {
    return {
      httpStatus: 429,
      status: "rate_limited",
      channel: params.channel,
      message: `Daily cap reached (${todayCount}/${policy.dailyCap}) for ${policy.label}.`,
      nextAllowedAt,
    };
  }

  // Cooldown check
  if (nextAllowedAt && Date.parse(nextAllowedAt) > Date.now()) {
    return {
      httpStatus: 429,
      status: "rate_limited",
      channel: params.channel,
      message: `Cooldown active for ${policy.label}. Next allowed after ${nextAllowedAt}.`,
      nextAllowedAt,
    };
  }

  // Dry-run preflight mode (zero external API calls)
  if (params.dryRun) {
    const entry = await appendPublishLog({
      id: makeLogId(),
      idempotencyKey,
      channel: params.channel,
      batchId: params.batchId,
      itemId: params.itemId,
      contentHash,
      status: "dry_run",
      createdAt: new Date().toISOString(),
    });

    return {
      httpStatus: 200,
      status: "dry_run",
      channel: params.channel,
      message: configured
        ? `Preflight passed for ${policy.label}. Ready to publish via official API.`
        : `Preflight checks passed (caps, cooldown, dedupe), but missing env: ${missingEnv.join(", ")}.`,
      missingEnv: configured ? undefined : missingEnv,
      logEntry: entry,
      preflight: {
        dailyCap: policy.dailyCap,
        todayCount,
        cooldownMinutes: policy.cooldownMinutes,
        contentHash,
        configured,
        missingEnv,
      },
    };
  }

  // Honest not_configured response — never fake a published post
  if (!configured) {
    return {
      httpStatus: 200,
      status: "not_configured",
      channel: params.channel,
      message: `${policy.label} is not configured yet. Set missing env vars server-side to publish.`,
      missingEnv,
    };
  }

  // Execute real official API call
  let apiResult:
    | { ok: true; externalId: string; externalUrl?: string }
    | { ok: false; error: string };

  try {
    if (isLinkedIn) {
      if (!resolvedOrgUrn) {
        return {
          httpStatus: 403,
          status: "blocked",
          channel: params.channel,
          message: "LinkedIn organization URN is required. Personal posting is blocked.",
        };
      }
      apiResult = await publishLinkedInOrg({
        orgUrn: resolvedOrgUrn,
        token: process.env.LINKEDIN_ACCESS_TOKEN!.trim(),
        content,
      });
    } else if (params.channel === "x_personal") {
      apiResult = await publishX({
        token: process.env.X_USER_ACCESS_TOKEN!.trim(),
        content,
      });
    } else {
      const igEnvKey =
        params.channel === "instagram_devengers"
          ? "META_IG_DEVENGERS_ID"
          : "META_IG_WEBHURRY_ID";
      const igToken =
        params.channel === "instagram_webhurry"
          ? (process.env.META_IG_WEBHURRY_TOKEN?.trim() || process.env.META_IG_ACCESS_TOKEN!.trim())
          : process.env.META_IG_ACCESS_TOKEN!.trim();
      apiResult = await publishInstagram({
        igUserId: process.env[igEnvKey]!.trim(),
        token: igToken,
        caption: content,
        mediaUrl: params.mediaUrl,
        mediaUrls: validMediaUrls.length >= 2 ? validMediaUrls : undefined,
      });
    }
  } catch (err) {
    console.error(`publishToChannel(${params.channel}) network error:`, err);
    apiResult = { ok: false, error: "Network error calling official API." };
  }

  if (!apiResult.ok) {
    const entry = await appendPublishLog({
      id: makeLogId(),
      idempotencyKey,
      channel: params.channel,
      batchId: params.batchId,
      itemId: params.itemId,
      contentHash,
      status: "failed",
      error: apiResult.error,
      createdAt: new Date().toISOString(),
    });

    return {
      httpStatus: 502,
      status: "failed",
      channel: params.channel,
      message: apiResult.error,
      logEntry: entry,
    };
  }

  const entry = await appendPublishLog({
    id: makeLogId(),
    idempotencyKey,
    channel: params.channel,
    batchId: params.batchId,
    itemId: params.itemId,
    contentHash,
    status: "published",
    externalId: apiResult.externalId,
    externalUrl: apiResult.externalUrl,
    createdAt: new Date().toISOString(),
  });

  return {
    httpStatus: 200,
    status: "published",
    channel: params.channel,
    message: `Published to ${policy.label} via official API.`,
    externalId: apiResult.externalId,
    externalUrl: apiResult.externalUrl,
    logEntry: entry,
  };
}
