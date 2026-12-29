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
} as const;

const DATA_DIR = path.join(process.cwd(), ".socialwala-data");
const BATCHES_FILE = path.join(DATA_DIR, "batches.json");
const PUBLISH_LOG_FILE = path.join(DATA_DIR, "publish-log.json");
const REPLY_QUEUE_FILE = path.join(DATA_DIR, "reply-queue.json");
const VIDEO_QUEUE_FILE = path.join(DATA_DIR, "video-queue.json");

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
  const next = [batch, ...batches.filter((b) => b.id !== batch.id)].slice(0, 30);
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
  const next = [entry, ...existing].slice(0, 500);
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
  const trimmed: AutoVideoQueue = {
    current: queue.current,
    next: queue.next,
    history: queue.history.slice(0, 14),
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
