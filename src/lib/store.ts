import { promises as fs } from "fs";
import path from "path";
import { Redis } from "@upstash/redis";
import type {
  ChannelPostItem,
  DailyBatch,
  PublishLogEntry,
  ReplyQueueItem,
} from "@/lib/types";

export type StorageBackend = "upstash_redis" | "local_file";

const REDIS_KEYS = {
  batches: "socialwala:batches",
  publishLog: "socialwala:publish_log",
  replyQueue: "socialwala:reply_queue",
  videoQueue: "socialwala:video_queue",
  bossConfig: "socialwala:boss_config",
  bossLog: "socialwala:boss_log",
  seenOpportunities: "socialwala:seen_opportunities",
} as const;

const DATA_DIR = path.join(process.cwd(), ".socialwala-data");
const BATCHES_FILE = path.join(DATA_DIR, "batches.json");
const PUBLISH_LOG_FILE = path.join(DATA_DIR, "publish-log.json");
const REPLY_QUEUE_FILE = path.join(DATA_DIR, "reply-queue.json");
const VIDEO_QUEUE_FILE = path.join(DATA_DIR, "video-queue.json");
const BOSS_CONFIG_FILE = path.join(DATA_DIR, "boss-config.json");
const BOSS_LOG_FILE = path.join(DATA_DIR, "boss-log.json");
const SEEN_FILE = path.join(DATA_DIR, "seen-opportunities.json");

let cachedRedis: Redis | null | undefined;

function hasUpstashEnv(): boolean {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || process.env.KV_REST_API_URL?.trim();
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || process.env.KV_REST_API_TOKEN?.trim();
  return Boolean(url && token);
}

function getRedis(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;
  if (!hasUpstashEnv()) {
    cachedRedis = null;
    return null;
  }
  // Reads UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN (and KV_REST_API_* fallback)
  cachedRedis = Redis.fromEnv();
  return cachedRedis;
}

export function getStorageBackend(): StorageBackend {
  return hasUpstashEnv() ? "upstash_redis" : "local_file";
}

async function ensureDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readArray<T>(redisKey: string, filePath: string): Promise<T[]> {
  const redis = getRedis();
  if (redis) {
    try {
      const value = await redis.get<T[]>(redisKey);
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  try {
    await ensureDir();
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeArray<T>(redisKey: string, filePath: string, data: T[]): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.set(redisKey, data);
    return;
  }

  await ensureDir();
  const tmpPath = `${filePath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  await fs.rename(tmpPath, filePath);
}

export async function readBatches(): Promise<DailyBatch[]> {
  return readArray<DailyBatch>(REDIS_KEYS.batches, BATCHES_FILE);
}

export async function saveBatch(batch: DailyBatch): Promise<DailyBatch> {
  const batches = await readBatches();
  // Zero-storage policy: keep only the latest 3 daily batches (older ones auto-delete).
  const next = [batch, ...batches.filter((b) => b.id !== batch.id)].slice(0, 3);
  await writeArray(REDIS_KEYS.batches, BATCHES_FILE, next);
  return batch;
}

export async function updateBatchItem(
  batchId: string,
  itemId: string,
  patch: Partial<Pick<ChannelPostItem, "status" | "content" | "title" | "carouselSlides">>
): Promise<DailyBatch | null> {
  const batches = await readBatches();
  const batchIdx = batches.findIndex((b) => b.id === batchId);
  if (batchIdx === -1) return null;

  const batch = batches[batchIdx];
  const itemIdx = batch.items.findIndex((i) => i.id === itemId);
  if (itemIdx === -1) return null;

  batch.items[itemIdx] = {
    ...batch.items[itemIdx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  batches[batchIdx] = batch;
  await writeArray(REDIS_KEYS.batches, BATCHES_FILE, batches);
  return batch;
}

export async function readPublishLog(): Promise<PublishLogEntry[]> {
  return readArray<PublishLogEntry>(REDIS_KEYS.publishLog, PUBLISH_LOG_FILE);
}

export async function readPublishLogStrict(): Promise<PublishLogEntry[]> {
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<PublishLogEntry[]>(REDIS_KEYS.publishLog);
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value)) {
      throw new Error("Invalid publish log structure in Redis.");
    }
    return value;
  }

  try {
    await ensureDir();
    const raw = await fs.readFile(PUBLISH_LOG_FILE, "utf-8");
    const parsed = JSON.parse(raw) as PublishLogEntry[];
    if (!Array.isArray(parsed)) {
      throw new Error("Invalid publish log JSON structure.");
    }
    return parsed;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

export async function appendPublishLog(entry: PublishLogEntry): Promise<PublishLogEntry> {
  const existing = await readPublishLog();
  // Zero-storage policy: auto-prune publish logs older than 7 days (keeps 7-day dedupe lock intact).
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = existing.filter((e) => {
    const ts = Date.parse(e.createdAt);
    return Number.isFinite(ts) && ts >= sevenDaysAgoMs;
  });
  const next = [entry, ...recent].slice(0, 100);
  await writeArray(REDIS_KEYS.publishLog, PUBLISH_LOG_FILE, next);
  return entry;
}

export async function readReplyQueue(): Promise<ReplyQueueItem[]> {
  return readArray<ReplyQueueItem>(REDIS_KEYS.replyQueue, REPLY_QUEUE_FILE);
}

export async function saveReplyQueue(items: ReplyQueueItem[]): Promise<ReplyQueueItem[]> {
  const trimmed = items.slice(0, 300);
  await writeArray(REDIS_KEYS.replyQueue, REPLY_QUEUE_FILE, trimmed);
  return trimmed;
}

export async function upsertReplyItem(item: ReplyQueueItem): Promise<ReplyQueueItem> {
  const existing = await readReplyQueue();
  const next = [item, ...existing.filter((entry) => entry.id !== item.id)];
  await saveReplyQueue(next);
  return item;
}

export async function updateReplyItem(
  id: string,
  patch: Partial<
    Pick<
      ReplyQueueItem,
      "status" | "pickedTone" | "drafts" | "recommendedTone" | "resourceUrl" | "engine"
    >
  >
): Promise<ReplyQueueItem | null> {
  const existing = await readReplyQueue();
  const idx = existing.findIndex((entry) => entry.id === id);
  if (idx === -1) return null;

  const updated: ReplyQueueItem = {
    ...existing[idx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  existing[idx] = updated;
  await saveReplyQueue(existing);
  return updated;
}

export async function deleteReplyItem(id: string): Promise<boolean> {
  const existing = await readReplyQueue();
  const next = existing.filter((entry) => entry.id !== id);
  if (next.length === existing.length) return false;
  await saveReplyQueue(next);
  return true;
}

export interface AutoVideoRecord {
  id: string;
  date: string;
  dayOffset: number;
  title: string;
  style: string;
  status: "idle" | "generating" | "ready" | "downloaded";
  caption?: string;
  runId?: number;
  artifactId?: number;
  runUrl?: string;
  downloadedAt?: string;
  updatedAt: string;
}

export interface AutoVideoQueue {
  current: AutoVideoRecord | null;
  next: AutoVideoRecord | null;
  history: AutoVideoRecord[];
}

export async function readVideoQueue(): Promise<AutoVideoQueue> {
  const redis = getRedis();
  if (redis) {
    try {
      const value = await redis.get<AutoVideoQueue>(REDIS_KEYS.videoQueue);
      if (value && typeof value === "object") {
        return {
          current: value.current || null,
          next: value.next || null,
          history: Array.isArray(value.history) ? value.history : [],
        };
      }
    } catch {
      return { current: null, next: null, history: [] };
    }
  }

  try {
    await ensureDir();
    const raw = await fs.readFile(VIDEO_QUEUE_FILE, "utf-8");
    const parsed = JSON.parse(raw) as AutoVideoQueue;
    return {
      current: parsed?.current || null,
      next: parsed?.next || null,
      history: Array.isArray(parsed?.history) ? parsed.history : [],
    };
  } catch {
    return { current: null, next: null, history: [] };
  }
}

export async function saveVideoQueue(queue: AutoVideoQueue): Promise<AutoVideoQueue> {
  // Zero-storage policy: do not persist old downloaded videos in history.
  const trimmed: AutoVideoQueue = {
    current: queue.current,
    next: queue.next,
    history: [],
  };
  const redis = getRedis();
  if (redis) {
    await redis.set(REDIS_KEYS.videoQueue, trimmed);
    return trimmed;
  }
  await ensureDir();
  const tmpPath = `${VIDEO_QUEUE_FILE}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(trimmed, null, 2), "utf-8");
  await fs.rename(tmpPath, VIDEO_QUEUE_FILE);
  return trimmed;
}

export interface BossConfig {
  autopilotEnabled: boolean;
  killSwitch: boolean;
  updatedAt: string;
}

export interface BossLogEntry {
  id: string;
  date: string;
  channel: string;
  decision:
    | "auto_published"
    | "blocked"
    | "skipped_unconfigured"
    | "skipped_manual"
    | "failed"
    | "awaiting_approval";
  checks: string[];
  reason: string;
  externalUrl?: string;
  createdAt: string;
}

export async function readBossConfig(): Promise<BossConfig> {
  const fallback: BossConfig = {
    autopilotEnabled: false,
    killSwitch: false,
    updatedAt: new Date().toISOString(),
  };
  const redis = getRedis();
  if (redis) {
    try {
      const value = await redis.get<BossConfig>(REDIS_KEYS.bossConfig);
      if (value && typeof value === "object") {
        return {
          autopilotEnabled: Boolean(value.autopilotEnabled),
          killSwitch: Boolean(value.killSwitch),
          updatedAt: value.updatedAt || fallback.updatedAt,
        };
      }
    } catch {
      return fallback;
    }
  }
  try {
    await ensureDir();
    const raw = await fs.readFile(BOSS_CONFIG_FILE, "utf-8");
    const parsed = JSON.parse(raw) as BossConfig;
    return {
      autopilotEnabled: Boolean(parsed?.autopilotEnabled),
      killSwitch: Boolean(parsed?.killSwitch),
      updatedAt: parsed?.updatedAt || fallback.updatedAt,
    };
  } catch {
    return fallback;
  }
}

export async function readBossConfigStrict(): Promise<BossConfig> {
  const fallback: BossConfig = {
    autopilotEnabled: false,
    killSwitch: false,
    updatedAt: new Date().toISOString(),
  };
  const redis = getRedis();
  if (redis) {
    const value = await redis.get<BossConfig>(REDIS_KEYS.bossConfig);
    if (value === null || value === undefined) return fallback;
    if (typeof value !== "object") {
      throw new Error("Invalid boss config structure in Redis.");
    }
    return {
      autopilotEnabled: Boolean(value.autopilotEnabled),
      killSwitch: Boolean(value.killSwitch),
      updatedAt: value.updatedAt || fallback.updatedAt,
    };
  }
  try {
    await ensureDir();
    const raw = await fs.readFile(BOSS_CONFIG_FILE, "utf-8");
    const parsed = JSON.parse(raw) as BossConfig;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Invalid boss config JSON structure.");
    }
    return {
      autopilotEnabled: Boolean(parsed.autopilotEnabled),
      killSwitch: Boolean(parsed.killSwitch),
      updatedAt: parsed.updatedAt || fallback.updatedAt,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return fallback;
    }
    throw err;
  }
}

export async function saveBossConfig(patch: Partial<Pick<BossConfig, "autopilotEnabled" | "killSwitch">>): Promise<BossConfig> {
  const current = await readBossConfig();
  const next: BossConfig = {
    autopilotEnabled: patch.autopilotEnabled ?? current.autopilotEnabled,
    killSwitch: patch.killSwitch ?? current.killSwitch,
    updatedAt: new Date().toISOString(),
  };
  const redis = getRedis();
  if (redis) {
    await redis.set(REDIS_KEYS.bossConfig, next);
    return next;
  }
  await ensureDir();
  const tmpPath = `${BOSS_CONFIG_FILE}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(next, null, 2), "utf-8");
  await fs.rename(tmpPath, BOSS_CONFIG_FILE);
  return next;
}

export async function readBossLog(): Promise<BossLogEntry[]> {
  return readArray<BossLogEntry>(REDIS_KEYS.bossLog, BOSS_LOG_FILE);
}

export async function appendBossLog(entries: BossLogEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const existing = await readBossLog();
  // Zero-storage policy: keep only latest 30 surveillance entries.
  const next = [...entries, ...existing].slice(0, 30);
  await writeArray(REDIS_KEYS.bossLog, BOSS_LOG_FILE, next);
}

export async function readSeenOpportunities(): Promise<string[]> {
  return readArray<string>(REDIS_KEYS.seenOpportunities, SEEN_FILE);
}

export async function appendSeenOpportunities(keys: string[]): Promise<void> {
  const cleaned = keys.map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (cleaned.length === 0) return;
  const existing = await readSeenOpportunities();
  const deduped = Array.from(new Set([...cleaned, ...existing])).slice(0, 500);
  await writeArray(REDIS_KEYS.seenOpportunities, SEEN_FILE, deduped);
}

/**
 * Wipes test batches, seen opportunities, and boss surveillance logs (preserving
 * publishLog by default so the 7-day duplicate lock and daily rate caps survive)
 * and appends an audit entry.
 */
export async function resetAllTestData(options?: { clearPublishLog?: boolean }): Promise<void> {
  const clearPublishLog = options?.clearPublishLog === true;
  const now = new Date().toISOString();
  const auditEntry: BossLogEntry = {
    id: `boss-reset-${Date.now()}`,
    date: now.slice(0, 10),
    channel: "all",
    decision: "skipped_manual",
    checks: [clearPublishLog ? "manual_reset:FULL" : "manual_reset:SAFE"],
    reason: clearPublishLog
      ? "Manual reset cleared batches, seen list, boss logs, and publish logs."
      : "Manual reset cleared batches, seen list, and boss logs (publishLog preserved for dedupe/rate-cap safety).",
    createdAt: now,
  };
  const tasks: Promise<void>[] = [
    writeArray(REDIS_KEYS.batches, BATCHES_FILE, []),
    writeArray(REDIS_KEYS.seenOpportunities, SEEN_FILE, []),
    saveVideoQueue({ current: null, next: null, history: [] }).then(() => undefined),
    writeArray(REDIS_KEYS.bossLog, BOSS_LOG_FILE, [auditEntry]),
  ];
  if (clearPublishLog) {
    tasks.push(writeArray(REDIS_KEYS.publishLog, PUBLISH_LOG_FILE, []));
  }
  await Promise.all(tasks);
}
