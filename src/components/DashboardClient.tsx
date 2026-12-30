"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  MessageCircle,
  MessageSquareReply,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import CarouselStudio from "@/components/CarouselStudio";
import DailyQuestBoard from "@/components/DailyQuestBoard";
import { InstallAppBanner } from "@/components/InstallAppBanner";
import ReplyQueue from "@/components/ReplyQueue";
import SimpleVideoPage from "@/components/SimpleVideoPage";
import { auditCopy } from "@/lib/humanizer";
import {
  SCHEDULE_BY_CHANNEL,
  VIRAL_IST_SCHEDULE,
  buildWhatsAppShareUrl,
  buildXIntentUrl,
  getLinkedInCompanyUrl,
} from "@/lib/schedule";
import { sanitizeExternalUrl } from "@/lib/url";
import type {
  ApprovalStatus,
  Brand,
  CarouselSlide,
  ChannelConnectionStatus,
  ChannelId,
  ChannelPostItem,
  DailyBatch,
  LiveSourcesSnapshot,
  PublishLogEntry,
} from "@/lib/types";

type TabId = "today" | "replies" | "carousel" | "video" | "sources" | "agents" | "settings";

const STATUS_BADGE: Record<ApprovalStatus, { label: string; cls: string }> = {
  pending_approval: {
    label: "Needs Approval",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
  },
  approved: {
    label: "Approved",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  published: {
    label: "Published",
    cls: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  rejected: {
    label: "Skipped",
    cls: "bg-neutral-100 text-neutral-600 border-neutral-200",
  },
};

const SAFETY_BADGE: Record<string, string> = {
  official_api: "Official API (Safe)",
  one_tap_share: "1-Tap Share (Zero Ban Risk)",
  phase_2_carousel: "Carousel Studio Ready",
  phase_4_video: "Video Script Ready",
};

export default function DashboardClient() {
  const [tab, setTab] = useState<TabId>("today");
  const [studioBrand, setStudioBrand] = useState<Brand>("devengers");
  const [batches, setBatches] = useState<DailyBatch[]>([]);
  const [activeBatch, setActiveBatch] = useState<DailyBatch | null>(null);
  const [sources, setSources] = useState<LiveSourcesSnapshot | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [loadingSources, setLoadingSources] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [rotateOffset, setRotateOffset] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [connections, setConnections] = useState<ChannelConnectionStatus[]>([]);
  const [publishLog, setPublishLog] = useState<PublishLogEntry[]>([]);
  const [storageBackend, setStorageBackend] = useState<"upstash_redis" | "local_file" | null>(null);
  const [bossConfig, setBossConfig] = useState<{ autopilotEnabled: boolean; killSwitch: boolean }>({
    autopilotEnabled: false,
    killSwitch: false,
  });
  const [bossLog, setBossLog] = useState<
    { id: string; date: string; channel: string; decision: string; reason: string }[]
  >([]);
  const [bossSaving, setBossSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showFullDetails, setShowFullDetails] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [publishingItemId, setPublishingItemId] = useState<string | null>(null);
  const [publishFeedback, setPublishFeedback] = useState<
    Record<string, { status: string; message: string; missingEnv?: string[]; externalUrl?: string }>
  >({});

  const showToast = useCallback((msg: string, durationMs = 2600) => {
    setToast(msg);
    setTimeout(() => setToast(null), durationMs);
  }, []);

  const fetchBatches = useCallback(async () => {
    try {
      const res = await fetch("/api/batches");
      const data = (await res.json()) as {
        geminiConfigured: boolean;
        batches: DailyBatch[];
      };
      setGeminiConfigured(data.geminiConfigured);
      setBatches(data.batches || []);
      if (data.batches?.length > 0) {
        setActiveBatch(data.batches[0]);
      }
    } catch {
      showToast("Could not load saved batches");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const fetchSources = useCallback(async () => {
    setLoadingSources(true);
    try {
      const res = await fetch("/api/sources");
      const data = (await res.json()) as LiveSourcesSnapshot;
      setSources(data);
    } catch {
      showToast("Could not reach live sources");
    } finally {
      setLoadingSources(false);
    }
  }, [showToast]);

  const fetchConnections = useCallback(async () => {
    try {
      const res = await fetch("/api/connections");
      if (!res.ok) return;
      const data = (await res.json()) as {
        storage?: "upstash_redis" | "local_file";
        connections: ChannelConnectionStatus[];
        publishLog: PublishLogEntry[];
      };
      if (data.storage) setStorageBackend(data.storage);
      setConnections(data.connections || []);
      setPublishLog(data.publishLog || []);
    } catch {
      // non-blocking
    }
  }, []);

  const fetchBoss = useCallback(async () => {
    try {
      const res = await fetch("/api/boss");
      if (!res.ok) return;
      const data = (await res.json()) as {
        config?: { autopilotEnabled: boolean; killSwitch: boolean };
        log?: { id: string; date: string; channel: string; decision: string; reason: string }[];
      };
      if (data.config) setBossConfig(data.config);
      if (data.log) setBossLog(data.log);
    } catch {
      // non-blocking
    }
  }, []);

  const updateBoss = async (patch: { autopilotEnabled?: boolean; killSwitch?: boolean }) => {
    setBossSaving(true);
    try {
      const res = await fetch("/api/boss", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as {
        config: { autopilotEnabled: boolean; killSwitch: boolean };
      };
      setBossConfig(data.config);
      showToast(
        patch.killSwitch !== undefined
          ? data.config.killSwitch
            ? "Kill Switch ON — all auto-posting halted"
            : "Kill Switch released"
          : data.config.autopilotEnabled
          ? "Boss Autopilot ON (configured channels only)"
          : "Switched back to Approve Mode"
      );
      void fetchBoss();
    } catch {
      showToast("Could not update Boss Robot");
    } finally {
      setBossSaving(false);
    }
  };

  useEffect(() => {
    fetchBatches();
    fetchSources();
    fetchConnections();
    fetchBoss();
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotificationsEnabled(Notification.permission === "granted");
    }
  }, [fetchBatches, fetchSources, fetchConnections, fetchBoss]);

  useEffect(() => {
    if (!activeBatch || !notificationsEnabled) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;

    const REMINDER_SLOTS: { time: string; channel: ChannelId; title: string }[] = [
      {
        time: "08:30",
        channel: "linkedin_devengers",
        title: "LinkedIn · Devengers",
      },
      {
        time: "09:00",
        channel: "linkedin_webhurry",
        title: "LinkedIn · Webhurry",
      },
      {
        time: "09:00",
        channel: "whatsapp_devengers",
        title: "WhatsApp Channel",
      },
      {
        time: "20:30",
        channel: "x_personal",
        title: "Personal X",
      },
    ];

    const checkIstReminders = () => {
      if (Notification.permission !== "granted") return;
      const nowIst = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());

      for (const slot of REMINDER_SLOTS) {
        if (nowIst !== slot.time) continue;
        const item = activeBatch.items.find((i) => i.channel === slot.channel);
        if (!item || item.status === "approved" || item.status === "published") {
          continue;
        }
        const storageKey = `socialwala_notified_${activeBatch.date}_${slot.channel}`;
        try {
          if (localStorage.getItem(storageKey)) continue;
          localStorage.setItem(storageKey, "1");
        } catch {
          // ignore storage errors
        }
        let directUrl = "/";
        let notifBody = "Tap to open directly and post.";
        let actionTitle = "Open App →";
        if (slot.channel === "linkedin_devengers") {
          directUrl = getLinkedInCompanyUrl("devengers");
          notifBody = "Devengers post ready — tap below to open LinkedIn.";
          actionTitle = "Open LinkedIn →";
        } else if (slot.channel === "linkedin_webhurry") {
          directUrl = getLinkedInCompanyUrl("webhurry");
          notifBody = "Webhurry static poster ready — tap below to open LinkedIn.";
          actionTitle = "Open LinkedIn →";
        } else if (slot.channel === "whatsapp_devengers") {
          directUrl = buildWhatsAppShareUrl(item.content);
          notifBody = "2 clean drops ready — tap below to open WhatsApp Channel.";
          actionTitle = "Open WhatsApp →";
        } else if (slot.channel === "x_personal") {
          directUrl = buildXIntentUrl(item.content, item.links);
          notifBody = "Text + apply links ready — tap below to open X.";
          actionTitle = "Open X →";
        }

        const notifOptions: NotificationOptions & {
          actions?: Array<{ action: string; title: string }>;
        } = {
          body: notifBody,
          icon: "/icons/icon-192.webp",
          badge: "/icons/icon-192.webp",
          tag: `socialwala-${activeBatch.date}-${slot.channel}`,
          data: { url: directUrl },
          actions: [{ action: "open", title: actionTitle }],
        };

        if ("serviceWorker" in navigator) {
          void navigator.serviceWorker.ready
            .then((reg) =>
              reg.showNotification(`Socialwala · ${slot.title} (${slot.time} IST)`, notifOptions)
            )
            .catch(() => {
              const n = new Notification(`Socialwala · ${slot.title} (${slot.time} IST)`, notifOptions);
              n.onclick = () => {
                window.open(directUrl, "_blank", "noopener,noreferrer");
                n.close();
              };
            });
        } else {
          const n = new Notification(`Socialwala · ${slot.title} (${slot.time} IST)`, notifOptions);
          n.onclick = () => {
            window.open(directUrl, "_blank", "noopener,noreferrer");
            n.close();
          };
        }
      }
    };

    checkIstReminders();
    const timer = window.setInterval(checkIstReminders, 60_000);
    return () => window.clearInterval(timer);
  }, [activeBatch, notificationsEnabled]);

  const handleGenerate = async (nextOffset = 0) => {
    setGenerating(true);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offset: nextOffset }),
      });
      if (!res.ok) throw new Error("Failed");
      const batch = (await res.json()) as DailyBatch;
      setActiveBatch(batch);
      setBatches((prev) => [batch, ...prev.filter((b) => b.id !== batch.id)]);
      setRotateOffset(nextOffset);
      setTab("today");
      showToast(`Generated 7 deliverables (${batch.engine === "gemini" ? "Gemini AI" : "Live Data"})`);

      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
        new Notification("Socialwala: Daily Batch Ready", {
          body: "7 posts from devengers.org & webhurry.com are waiting for your 1-tap approval.",
        });
      }
    } catch {
      showToast("Failed to run agents. Check connection.");
    } finally {
      setGenerating(false);
    }
  };

  const handleUpdateItem = async (
    itemId: string,
    patch: Partial<Pick<ChannelPostItem, "status" | "content" | "carouselSlides">>
  ) => {
    if (!activeBatch) return;
    try {
      const res = await fetch(`/api/batches/${activeBatch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, ...patch }),
      });
      if (!res.ok) throw new Error("Update failed");
      const updated = (await res.json()) as DailyBatch;
      setActiveBatch(updated);
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      if (patch.status) {
        showToast(`Marked as ${STATUS_BADGE[patch.status].label}`);
      } else if (patch.carouselSlides) {
        showToast("Saved carousel slides");
      } else {
        showToast("Saved edit");
      }
    } catch {
      showToast("Could not update item");
    }
  };

  const handleSaveCarouselSlides = async (itemId: string, slides: CarouselSlide[]) => {
    if (!activeBatch) return;
    const res = await fetch(`/api/batches/${activeBatch.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, carouselSlides: slides }),
    });
    if (!res.ok) throw new Error("Failed to save carousel slides");
    const updated = (await res.json()) as DailyBatch;
    setActiveBatch(updated);
    setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const openInStudio = (brand: Brand) => {
    setStudioBrand(brand);
    setTab("carousel");
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast("Copied to clipboard");
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCopyAndOpen = async (
    id: string,
    text: string,
    url: string,
    toastMsg: string,
    durationMs = 4500
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard may be blocked in some browsers; still open target safely.
    }
    showToast(toastMsg, durationMs);
    const safeUrl = sanitizeExternalUrl(url);
    if (safeUrl) {
      window.open(safeUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handlePublish = async (item: ChannelPostItem, dryRun: boolean) => {
    if (!activeBatch) return;
    setPublishingItemId(`${item.id}:${dryRun ? "dry" : "live"}`);
    try {
      const idempotencyKey = dryRun
        ? `dry:${activeBatch.id}:${item.id}:${Date.now()}`
        : `pub:${activeBatch.id}:${item.id}`;

      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: item.channel,
          content: item.content,
          idempotencyKey,
          batchId: activeBatch.id,
          itemId: item.id,
          dryRun,
        }),
      });

      const data = (await res.json()) as {
        status?: string;
        message?: string;
        error?: string;
        missingEnv?: string[];
        externalUrl?: string;
      };

      const msg = data.message || data.error || "Unknown publish response";
      const status = data.status || (res.ok ? "ok" : "failed");

      setPublishFeedback((prev) => ({
        ...prev,
        [item.id]: {
          status,
          message: msg,
          missingEnv: data.missingEnv,
          externalUrl: data.externalUrl,
        },
      }));

      if (status === "published") {
        showToast("Published via official API!");
        await fetchBatches();
      } else if (status === "dry_run") {
        showToast("Preflight check complete");
      } else if (status === "not_configured") {
        showToast("Channel env vars not configured yet");
      } else {
        showToast(msg);
      }

      await fetchConnections();
    } catch {
      showToast("Publish request failed");
    } finally {
      setPublishingItemId(null);
    }
  };

  const enableNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("Browser notifications not supported here");
      return;
    }
    const perm = await Notification.requestPermission();
    const granted = perm === "granted";
    setNotificationsEnabled(granted);
    showToast(granted ? "Approve notifications enabled!" : "Permission denied");
  };

  const handleQuestCopyAndOpen = (
    channel: ChannelId,
    content: string,
    links: ChannelPostItem["links"]
  ) => {
    if (channel === "linkedin_devengers") {
      void handleCopyAndOpen(
        channel,
        content,
        getLinkedInCompanyUrl("devengers"),
        "Devengers text copied! In LinkedIn app, switch to Devengers → tap Post → Paste & attach today's PDF carousel.",
        5000
      );
    } else if (channel === "linkedin_webhurry") {
      void handleCopyAndOpen(
        channel,
        content,
        getLinkedInCompanyUrl("webhurry"),
        "Webhurry text copied! In LinkedIn app, switch to Webhurry → tap Post → Paste & attach today's PDF carousel.",
        5000
      );
    } else if (channel === "whatsapp_devengers") {
      void handleCopyAndOpen(
        channel,
        content,
        buildWhatsAppShareUrl(content),
        "Text copied! Opening Devengers WhatsApp Channel — just Paste & Send.",
        3200
      );
    } else if (channel === "x_personal") {
      void handleCopyAndOpen(
        channel,
        content,
        buildXIntentUrl(content, links),
        "X post copied (text + links only — no carousel). Opening X composer (trimmed to 280 chars if needed).",
        4000
      );
    }
  };

  const getDayNumber = (dateStr: string): number => {
    const startUtc = Date.UTC(2026, 11, 29); // 2026-12-29 = Day 1
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!match) return 1;
    const currentUtc = Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3])
    );
    const diffDays = Math.floor((currentUtc - startUtc) / 86_400_000);
    return Math.max(1, diffDays + 1);
  };

  const handleLock = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // redirect anyway
    }
    window.location.href = "/login";
  };

  const handleResetData = async () => {
    const confirmed = window.confirm(
      "Clear all test batches, publish logs, and boss logs for a fresh start?"
    );
    if (!confirmed) return;

    setResetting(true);
    try {
      const res = await fetch("/api/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "RESET" }),
      });
      if (!res.ok) throw new Error("Reset failed");

      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith("socialwala_notified_")) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((key) => localStorage.removeItem(key));
      } catch {
        // ignore storage errors
      }

      setActiveBatch(null);
      setBatches([]);
      setBossLog([]);
      setPublishFeedback({});
      await Promise.all([fetchBatches(), fetchBoss(), fetchConnections()]);
      showToast("Fresh start ready! Next auto-run: 11:59 PM IST.", 4000);
    } catch {
      showToast("Could not clear test data. Try again.");
    } finally {
      setResetting(false);
    }
  };

  const pendingCount = activeBatch
    ? activeBatch.items.filter((i) => i.status === "pending_approval").length
    : 0;
  const approvedCount = activeBatch
    ? activeBatch.items.filter((i) => i.status === "approved" || i.status === "published").length
    : 0;

  const navItems = [
    ["today", "Approve Queue", "Today", Bell],
    ["video", "Daily Video", "Video", Video],
    ["carousel", "Carousel", "Carousel", ImageIcon],
    ["replies", "Replies", "Replies", MessageSquareReply],
    ["sources", "Live Sources", "Sources", Layers],
    ["agents", "Agent Pipeline", "Agents", Bot],
    ["settings", "Safety & Settings", "Safety", ShieldCheck],
  ] as const;

  const activeTitle = navItems.find(([id]) => id === tab)?.[1] || "Overview";

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#ECEEEB] text-[#141517] flex pb-20 md:pb-0">
      {/* Desktop Dark Charcoal Sidebar (Flux / Nixtio style) */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-[#141517] text-white p-4 sticky top-0 h-screen justify-between">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#D9F05A] text-[#141517] font-black text-sm">
              S
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight text-white">
                socialwala
              </h1>
              <p className="text-[10px] text-white/45">Private Workspace</p>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1">
            {navItems.map(([id, label, , Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`w-full flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-white text-[#141517] shadow-sm"
                      : "text-white/65 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {label}
                  </span>
                  {id === "today" && pendingCount > 0 && (
                    <span className="rounded-full bg-[#D9F05A] px-2 py-0.5 text-[11px] font-bold text-[#141517]">
                      {pendingCount}
                    </span>
                  )}
                  {id === "video" && (
                    <span className="rounded-full bg-[#D9F05A] px-2 py-0.5 text-[10px] font-bold text-[#141517]">
                      Auto
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Lime Highlight Card */}
        <div className="rounded-[24px] bg-[#D9F05A] text-[#141517] p-4 space-y-2.5">
          <div>
            <p className="text-sm font-bold leading-tight">Auto Video Loop</p>
            <p className="text-[11px] text-[#141517]/70 mt-0.5">
              Fast VOX Collage MP4 ready every day.
            </p>
          </div>
          <button
            onClick={() => setTab("video")}
            className="w-full rounded-full bg-[#141517] py-2 text-xs font-semibold text-white hover:bg-[#23252a] transition"
          >
            Open Daily Video
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Light Top Header */}
        <header className="sticky top-0 z-30 bg-[#ECEEEB]/90 backdrop-blur-md border-b border-black/5">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 md:px-6 py-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="md:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#141517] text-[#D9F05A] font-black text-sm">
                S
              </div>
              <div className="min-w-0">
                <h2 className="text-lg md:text-2xl font-bold tracking-tight text-[#141517] truncate">
                  {activeTitle}
                </h2>
                <p className="text-[11px] text-neutral-500 truncate">
                  Devengers &amp; Webhurry • Approve Mode
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLock}
                title="Lock app (Sign out)"
                aria-label="Lock workspace"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-white border border-black/10 text-[#141517] hover:bg-neutral-100 transition shadow-sm"
              >
                <Lock className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleGenerate(rotateOffset + 1)}
                disabled={generating}
                aria-label="Generate new batch"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#141517] px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#23252a] disabled:opacity-60 transition shadow-sm"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D9F05A]" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#D9F05A]" />
                )}
                <span className="sm:hidden">
                  {generating ? "..." : "New"}
                </span>
                <span className="hidden sm:inline">
                  {generating ? "Running..." : activeBatch ? "New Batch" : "Run Agents"}
                </span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl overflow-x-hidden px-4 md:px-6 py-5 space-y-5">
          {/* Status Summary Strip (hidden on Today tab so DailyQuestBoard sits above the fold) */}
          {(tab === "sources" || tab === "agents" || tab === "settings") && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard
                label="Pending Approval"
                value={String(pendingCount)}
                sub="1-tap queue"
                accent="text-[#141517]"
                badge={pendingCount > 0 ? "Needs tap" : undefined}
              />
              <StatCard
                label="Approved / Live"
                value={String(approvedCount)}
                sub={activeBatch ? `${activeBatch.date}` : "No batch yet"}
                accent="text-[#141517]"
              />
              <StatCard
                label="Devengers Live"
                value={sources ? `${sources.jobs.length}J / ${sources.featuredEvents.length + sources.events.length}E` : "—"}
                sub="devengers.org API"
                accent="text-cyan-700"
              />
              <StatCard
                label="Webhurry Tools"
                value={sources ? String(sources.webhurryTools.length) : "—"}
                sub="webhurry.com sitemap"
                accent="text-indigo-700"
              />
            </div>
          )}

        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-black/5 bg-white py-16 text-neutral-500 shadow-sm">
            <Loader2 className="h-6 w-6 animate-spin mb-2 text-[#141517]" />
            <p className="text-sm font-medium">Loading Socialwala...</p>
          </div>
        ) : tab === "today" ? (
          !activeBatch ? (
            <div className="rounded-3xl border border-dashed border-black/15 bg-white p-8 text-center shadow-sm">
              <Sparkles className="mx-auto h-8 w-8 text-[#141517] mb-3" />
              <h2 className="text-lg font-bold text-[#141517]">No daily batch generated yet</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-neutral-600">
                Tap <strong>Generate Today&apos;s Content</strong> to fetch live jobs &amp; events from{" "}
                <span className="font-semibold text-cyan-700">devengers.org</span> and pick a daily tool from{" "}
                <span className="font-semibold text-indigo-700">webhurry.com</span>.
              </p>
              <button
                onClick={() => handleGenerate(0)}
                disabled={generating}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#141517] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#23252a] transition"
              >
                {generating ? <Loader2 className="h-4 w-4 animate-spin text-[#D9F05A]" /> : <Sparkles className="h-4 w-4 text-[#D9F05A]" />}
                Generate Today&apos;s Content
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <InstallAppBanner />
              <DailyQuestBoard
                batch={activeBatch}
                dayNumber={getDayNumber(activeBatch.date)}
                autopilotEnabled={bossConfig.autopilotEnabled}
                killSwitch={bossConfig.killSwitch}
                onToggleAutopilot={() => void updateBoss({ autopilotEnabled: !bossConfig.autopilotEnabled })}
                onMarkDone={(itemId) => void handleUpdateItem(itemId, { status: "approved" })}
                onCopyAndOpen={handleQuestCopyAndOpen}
                onEnableNotifications={() => void enableNotifications()}
                notificationsEnabled={notificationsEnabled}
                showFullDetails={showFullDetails}
                onToggleFullDetails={() => setShowFullDetails((prev) => !prev)}
              />

              {showFullDetails && (
                <>
              {/* Today's Viral IST Schedule Card */}
              <section className="rounded-[24px] border border-black/5 bg-[#141517] text-white p-4 sm:p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#D9F05A] text-[#141517]">
                      <Clock className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-white leading-tight">
                        Today&apos;s Viral IST Schedule
                      </h3>
                      <p className="text-[11px] text-white/60">
                        Optimal Indian tech &amp; student reach windows
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                    <span className="rounded-full bg-[#D9F05A] text-[#141517] px-2 py-0.5">
                      Auto
                    </span>
                    <span className="rounded-full bg-[#C7BEFA] text-[#141517] px-2 py-0.5">
                      1-Tap
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {VIRAL_IST_SCHEDULE.map((slot) => (
                    <div
                      key={slot.channel}
                      className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#D9F05A]">
                          {slot.timeIst}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            slot.mode === "auto"
                              ? "bg-[#D9F05A] text-[#141517]"
                              : "bg-[#C7BEFA] text-[#141517]"
                          }`}
                        >
                          {slot.mode === "auto" ? "Auto" : "1-Tap"}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-white">{slot.label}</p>
                      <p className="text-[10px] leading-snug text-white/60">
                        {slot.rationale}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="rounded-xl bg-white/[0.06] px-3 py-2 text-[11px] text-white/75 leading-relaxed">
                  <strong className="text-[#D9F05A]">LinkedIn mobile note:</strong>{" "}
                  LinkedIn blocks external pre-filled company page composers, so 1-tap copies
                  your exact text and opens the page — switch to the company page, tap{" "}
                  <strong>Post</strong>, paste, and attach today&apos;s PDF carousel.
                </p>
              </section>

              {/* Batch Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-3xl border border-black/5 bg-white p-4 shadow-sm">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#141517]">Daily Batch • {activeBatch.date}</span>
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                      {activeBatch.engine === "gemini" ? "Gemini AI" : "Live Data Engine"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-600">
                    Devengers: <span className="font-semibold text-[#141517]">{activeBatch.selectedDevengersFeature.name}</span> •
                    Webhurry: <span className="font-semibold text-[#141517]">{activeBatch.selectedWebhurryTool.name}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span>{batches.length} saved batch{batches.length === 1 ? "" : "es"}</span>
                </div>
              </div>

              {/* Channel Cards */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {activeBatch.items.map((item) => {
                  const statusMeta = STATUS_BADGE[item.status];
                  const isEditing = editingItemId === item.id;
                  const copyAudit = auditCopy(item.content);
                  const canOpenStudio = Boolean(
                    (item.carouselSlides && item.carouselSlides.length > 0) ||
                      item.reusesCarouselFrom
                  );
                  return (
                    <article
                      key={item.id}
                      className="flex flex-col rounded-3xl border border-black/5 bg-white p-4 sm:p-5 space-y-3 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                item.brand === "devengers"
                                  ? "bg-cyan-100 text-cyan-800"
                                  : "bg-indigo-100 text-indigo-800"
                              }`}
                            >
                              {item.brand}
                            </span>
                            <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-700 uppercase">
                              {SCHEDULE_BY_CHANNEL[item.channel]?.timeIst || item.scheduleSlot}
                            </span>
                            <span
                              title={
                                copyAudit.clean
                                  ? "No banned AI phrases found"
                                  : `Flagged: ${copyAudit.flagged.join(", ")}`
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                                copyAudit.clean
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-amber-200 bg-amber-50 text-amber-800"
                              }`}
                            >
                              {copyAudit.clean ? (
                                <CheckCircle2 className="h-2.5 w-2.5" />
                              ) : (
                                <AlertTriangle className="h-2.5 w-2.5" />
                              )}
                              {copyAudit.clean ? "Human" : `${copyAudit.flagged.length} flag`}
                            </span>
                            <span className="text-[10px] text-neutral-500">
                              {SAFETY_BADGE[item.safetyMode]}
                            </span>
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold text-[#141517]">{item.label}</h3>
                          <p className="text-xs text-neutral-600">{item.title}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusMeta.cls}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      {item.reusesCarouselFrom && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-[11px] text-cyan-900">
                          <span>
                            Reuses carousel from <strong>{item.reusesCarouselFrom.replace("_", " ")}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => openInStudio(item.brand)}
                            className="shrink-0 font-semibold text-cyan-800 hover:underline"
                          >
                            Open in Studio →
                          </button>
                        </div>
                      )}

                      {/* Editable Post Content */}
                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            rows={8}
                            className="w-full rounded-2xl border border-indigo-300 bg-[#F5F6F4] p-3 text-xs leading-relaxed text-[#141517] focus:border-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9F05A]"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => setEditingItemId(null)}
                              className="min-h-[38px] rounded-xl border border-black/10 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={async () => {
                                await handleUpdateItem(item.id, { content: editDraft });
                                setEditingItemId(null);
                              }}
                              className="min-h-[38px] rounded-xl bg-[#141517] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#23252a]"
                            >
                              Save Text
                            </button>
                          </div>
                        </div>
                      ) : (
                        <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-black/5 bg-[#F5F6F4] p-3 text-xs leading-relaxed text-[#141517] font-sans">
                          {item.content}
                        </pre>
                      )}

                      {/* Carousel Slide Preview */}
                      {item.carouselSlides && item.carouselSlides.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold text-neutral-600">
                            Carousel Slides ({item.carouselSlides.length})
                          </p>
                          <div className="flex gap-2 overflow-x-auto pb-1">
                            {item.carouselSlides.map((s) => (
                              <div
                                key={s.slideNumber}
                                className="min-w-[180px] rounded-2xl border border-black/5 bg-[#F5F6F4] p-3 shrink-0"
                              >
                                <span className="text-[10px] font-bold text-indigo-700">
                                  Slide {s.slideNumber}
                                </span>
                                <p className="mt-0.5 text-xs font-semibold text-[#141517] line-clamp-2">
                                  {s.headline}
                                </p>
                                <p className="mt-1 text-[10px] text-neutral-600 line-clamp-3">
                                  {s.body}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Webhurry Static Poster Preview (LinkedIn & Instagram) */}
                      {(item.channel === "linkedin_webhurry" ||
                        item.channel === "instagram_webhurry") &&
                        activeBatch.selectedWebhurryTool && (() => {
                          const posterUrl = `/api/poster?${new URLSearchParams({
                            brand: "webhurry",
                            day: String(getDayNumber(activeBatch.date)),
                            tag: "FREE ON-DEVICE TOOL",
                            title: activeBatch.selectedWebhurryTool.name,
                            sub: activeBatch.selectedWebhurryTool.description,
                          }).toString()}`;
                          return (
                            <div className="space-y-2 rounded-2xl border border-black/5 bg-[#F5F6F4] p-3">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] font-semibold text-neutral-700">
                                  Static Poster (1080×1350 PNG · No Carousel)
                                </p>
                                <a
                                  href={posterUrl}
                                  download={`webhurry-poster-${activeBatch.date}.png`}
                                  className="inline-flex min-h-[34px] items-center rounded-xl bg-[#141517] px-3 py-1 text-[11px] font-bold text-[#D9F05A] hover:bg-[#23252a] transition shrink-0"
                                >
                                  Download PNG
                                </a>
                              </div>
                              <img
                                src={posterUrl}
                                alt={`${activeBatch.selectedWebhurryTool.name} static poster`}
                                className="mx-auto max-h-[340px] w-auto rounded-xl border border-black/10 shadow-sm"
                              />
                            </div>
                          );
                        })()}

                      {/* Video Script Preview */}
                      {item.videoScript && (
                        <div className="rounded-2xl border border-black/5 bg-[#F5F6F4] p-3 space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                            <Video className="h-3.5 w-3.5" />
                            9:16 Video Script ({item.videoScript.durationSeconds}s)
                          </div>
                          <div className="space-y-1.5">
                            {item.videoScript.scenes.map((sc, i) => (
                              <div key={i} className="text-[11px] text-neutral-700">
                                <span className="font-mono font-semibold text-cyan-700">{sc.time}</span> —{" "}
                                {sc.voiceover}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 3-Agent Notes */}
                      <div className="rounded-2xl bg-[#F5F6F4] px-3 py-2 text-[11px] text-neutral-600 space-y-0.5">
                        <p>
                          <strong className="text-[#141517]">Scout:</strong> {item.viralScoutNote}
                        </p>
                        <p>
                          <strong className="text-[#141517]">Adapter:</strong> {item.contextAdapterNote}
                        </p>
                      </div>

                      {/* Action Buttons */}
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                        {item.status !== "approved" && item.status !== "published" && (
                          <button
                            onClick={() => handleUpdateItem(item.id, { status: "approved" })}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </button>
                        )}
                        {item.status === "approved" && item.safetyMode === "official_api" && (
                          <>
                            <button
                              type="button"
                              disabled={publishingItemId !== null}
                              onClick={() => handlePublish(item, false)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition"
                            >
                              {publishingItemId === `${item.id}:live` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              Publish
                            </button>
                            <button
                              type="button"
                              disabled={publishingItemId !== null}
                              onClick={() => handlePublish(item, true)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-cyan-200 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 disabled:opacity-50 transition"
                            >
                              {publishingItemId === `${item.id}:dry` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <ShieldCheck className="h-3.5 w-3.5" />
                              )}
                              Preflight
                            </button>
                          </>
                        )}
                        {item.status === "approved" && (
                          <button
                            onClick={() => handleUpdateItem(item.id, { status: "published" })}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 transition"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Posted
                          </button>
                        )}
                        <button
                          onClick={() => handleCopy(item.id, item.content)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-black/10 bg-[#F5F6F4] px-3 py-1.5 text-xs font-medium text-[#141517] hover:bg-neutral-200 transition"
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy
                        </button>
                        {item.channel === "linkedin_devengers" && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyAndOpen(
                                item.id,
                                item.content,
                                getLinkedInCompanyUrl("devengers"),
                                "Devengers text copied! In LinkedIn app, switch to Devengers → tap Post → Paste & attach today's PDF carousel.",
                                5000
                              )
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-cyan-200 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 transition"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Copy &amp; Open Devengers
                          </button>
                        )}
                        {item.channel === "linkedin_webhurry" && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyAndOpen(
                                item.id,
                                item.content,
                                getLinkedInCompanyUrl("webhurry"),
                                "Webhurry text copied! In LinkedIn app, switch to Webhurry → tap Post → Paste & attach today's PDF carousel.",
                                5000
                              )
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 transition"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Copy &amp; Open Webhurry
                          </button>
                        )}
                        {item.channel === "x_personal" && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyAndOpen(
                                item.id,
                                item.content,
                                buildXIntentUrl(item.content, item.links),
                                "X post copied (text + links only — no carousel). Opening X composer (trimmed to 280 chars if needed).",
                                4000
                              )
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-black/15 bg-neutral-100 px-2.5 py-1.5 text-xs font-semibold text-[#141517] hover:bg-neutral-200 transition"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open X (Text + Links Only)
                          </button>
                        )}
                        {item.channel === "whatsapp_devengers" && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyAndOpen(
                                item.id,
                                item.content,
                                buildWhatsAppShareUrl(item.content),
                                "Text copied! Opening Devengers WhatsApp Channel — just Paste & Send.",
                                3200
                              )
                            }
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Open WhatsApp (Text Only)
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setEditingItemId(item.id);
                            setEditDraft(item.content);
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-black/10 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 transition"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        {item.channel === "youtube_devengers" && (
                          <button
                            type="button"
                            onClick={() => setTab("video")}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 transition"
                          >
                            <Video className="h-3 w-3" />
                            Open in Video Studio
                          </button>
                        )}
                        {canOpenStudio && (
                          <button
                            type="button"
                            onClick={() => openInStudio(item.brand)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-cyan-200 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-100 transition"
                          >
                            <ImageIcon className="h-3 w-3" />
                            Open in Studio
                          </button>
                        )}
                        {item.status !== "rejected" && (
                          <button
                            onClick={() => handleUpdateItem(item.id, { status: "rejected" })}
                            className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-xl text-neutral-400 hover:bg-rose-50 hover:text-rose-600 transition"
                            title="Skip this item"
                            aria-label="Skip this item"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {publishFeedback[item.id] && (
                        <div
                          className={`rounded-xl border px-3 py-2 text-[11px] ${
                            publishFeedback[item.id].status === "published"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : publishFeedback[item.id].status === "dry_run"
                              ? "border-cyan-200 bg-cyan-50 text-cyan-800"
                              : publishFeedback[item.id].status === "not_configured"
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : "border-rose-200 bg-rose-50 text-rose-800"
                          }`}
                        >
                          <p className="font-medium">{publishFeedback[item.id].message}</p>
                          {publishFeedback[item.id].missingEnv?.length ? (
                            <p className="mt-0.5 text-[10px] opacity-80">
                              Missing env: {publishFeedback[item.id].missingEnv!.join(", ")}
                            </p>
                          ) : null}
                          {publishFeedback[item.id].externalUrl && (
                            <a
                              href={sanitizeExternalUrl(publishFeedback[item.id].externalUrl) || "#"}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex items-center gap-1 underline"
                            >
                              View live post <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
                </>
              )}
            </div>
          )
        ) : tab === "replies" ? (
          <ReplyQueue onNotify={showToast} />
        ) : tab === "carousel" ? (
          !activeBatch ? (
            <div className="rounded-2xl border border-dashed border-[#2a3856] bg-[#111827]/70 p-8 text-center">
              <ImageIcon className="mx-auto h-8 w-8 text-cyan-400 mb-3" />
              <h2 className="text-lg font-semibold">No carousel deck yet</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
                Run your daily agents first to load Devengers &amp; Webhurry 1080×1350 slides into the studio.
              </p>
              <button
                onClick={() => handleGenerate(0)}
                disabled={generating}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition"
              >
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Generate Today&apos;s Content
              </button>
            </div>
          ) : (
            <CarouselStudio
              batch={activeBatch}
              initialBrand={studioBrand}
              onSaveSlides={handleSaveCarouselSlides}
              onNotify={showToast}
            />
          )
        ) : tab === "video" ? (
          <SimpleVideoPage onNotify={showToast} />
        ) : tab === "sources" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Live Data Feeds</h2>
              <button
                onClick={fetchSources}
                disabled={loadingSources}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a3856] bg-[#111827] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1a2234]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingSources ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {sources?.errors?.length ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {sources.errors.join(" • ")}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-cyan-300">
                  devengers.org — Jobs ({sources?.jobs.length || 0})
                </h3>
                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {sources?.jobs.slice(0, 12).map((j) => (
                    <a
                      key={j.id}
                      href={sanitizeExternalUrl(j.destinationUrl) || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start justify-between gap-2 rounded-xl border border-[#1a2234] bg-[#0b0f19] p-3 hover:border-cyan-500/40 transition"
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">{j.title}</p>
                        <p className="text-[11px] text-slate-400">
                          {j.organizer} • {j.location} • {j.jobType}
                        </p>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    </a>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
                  webhurry.com — Tools ({sources?.webhurryTools.length || 0})
                </h3>
                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {sources?.webhurryTools.slice(0, 20).map((t) => (
                    <a
                      key={t.slug}
                      href={sanitizeExternalUrl(t.url) || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start justify-between gap-2 rounded-xl border border-[#1a2234] bg-[#0b0f19] p-3 hover:border-indigo-500/40 transition"
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">{t.name}</p>
                        <p className="text-[11px] text-slate-400 line-clamp-1">{t.description}</p>
                      </div>
                      <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {t.category}
                      </span>
                    </a>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                  devengers.org — Featured &amp; Events
                </h3>
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {[...(sources?.featuredEvents || []), ...(sources?.events || [])]
                    .slice(0, 10)
                    .map((e) => (
                      <a
                        key={e.id}
                        href={sanitizeExternalUrl(e.destinationUrl) || "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-start justify-between gap-2 rounded-xl border border-[#1a2234] bg-[#0b0f19] p-3 hover:border-emerald-500/40 transition"
                      >
                        <div>
                          <p className="text-xs font-semibold text-white">
                            {e.isFeatured ? "⭐ " : ""}
                            {e.title}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {e.category} • {e.organizer}
                            {e.prizeDescription ? ` • ${e.prizeDescription}` : ""}
                          </p>
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      </a>
                    ))}
                </div>
              </section>

              <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-300">
                  Viral Scout — Live Tech Trends
                </h3>
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {sources?.trends.map((tr) => (
                    <a
                      key={tr.id}
                      href={sanitizeExternalUrl(tr.url) || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start justify-between gap-2 rounded-xl border border-[#1a2234] bg-[#0b0f19] p-3 hover:border-amber-500/40 transition"
                    >
                      <p className="text-xs text-slate-200">{tr.title}</p>
                      <span className="shrink-0 text-[10px] text-amber-300">▲ {tr.score}</span>
                    </a>
                  ))}
                </div>
              </section>
            </div>
          </div>
        ) : tab === "agents" ? (
          <div className="rounded-[28px] border border-black/5 bg-white p-5 sm:p-6 space-y-4 shadow-sm">
            <h2 className="text-base font-bold text-[#141517]">
              Multi-Agent Pipeline Trace (Boss → Manager → 3-Agent Review)
            </h2>
            {!activeBatch ? (
              <p className="text-xs text-neutral-500">Run Daily Agents to inspect the live trace.</p>
            ) : (
              <ol className="space-y-3">
                {activeBatch.trace.map((step, i) => (
                  <li
                    key={i}
                    className="rounded-2xl border border-black/5 bg-[#F5F6F4] p-4 flex items-start gap-3"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#141517] text-xs font-bold text-[#D9F05A]">
                      {i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#141517]">{step.agent} Agent</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            step.status === "completed"
                              ? "bg-[#D9F05A] text-[#141517]"
                              : "bg-[#C7BEFA] text-[#141517]"
                          }`}
                        >
                          {step.status === "completed" ? "live" : "template fallback"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-neutral-600 break-words">{step.summary}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Boss Surveillance Robot Control Card */}
            <section className="lg:col-span-2 rounded-[28px] bg-[#17181B] text-white p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-[#D9F05A]">
                      <Bot className="h-4 w-4" />
                    </span>
                    <h2 className="text-base font-bold text-white">Boss Surveillance Robot</h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        bossConfig.killSwitch
                          ? "bg-rose-500 text-white"
                          : bossConfig.autopilotEnabled
                          ? "bg-[#D9F05A] text-[#141517]"
                          : "bg-[#C7BEFA] text-[#141517]"
                      }`}
                    >
                      {bossConfig.killSwitch
                        ? "KILLED / HALTED"
                        : bossConfig.autopilotEnabled
                        ? "AUTOPILOT ON"
                        : "APPROVE MODE"}
                    </span>
                  </div>
                  <p className="text-xs text-white/70 max-w-2xl">
                    Monitors every daily run through 5 safety checks (natural writing, verified
                    links, Day N tracker, rate caps &amp; duplicate lock). Personal LinkedIn is
                    always blocked, and WhatsApp stays 1-tap manual.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => updateBoss({ autopilotEnabled: !bossConfig.autopilotEnabled })}
                    disabled={bossSaving}
                    className={`rounded-full px-4 py-2 text-xs font-bold transition disabled:opacity-60 ${
                      bossConfig.autopilotEnabled
                        ? "bg-white text-[#141517] hover:bg-neutral-200"
                        : "bg-[#D9F05A] text-[#141517] hover:bg-[#c8e044]"
                    }`}
                  >
                    {bossConfig.autopilotEnabled ? "Switch to Approve Mode" : "Turn ON Autopilot"}
                  </button>
                  <button
                    onClick={() => updateBoss({ killSwitch: !bossConfig.killSwitch })}
                    disabled={bossSaving}
                    className={`rounded-full px-4 py-2 text-xs font-bold transition disabled:opacity-60 ${
                      bossConfig.killSwitch
                        ? "bg-emerald-500 text-[#0b0f19] hover:bg-emerald-400"
                        : "bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30"
                    }`}
                  >
                    {bossConfig.killSwitch ? "Resume System" : "Emergency Kill Switch"}
                  </button>
                </div>
              </div>

              {bossLog.length > 0 && (
                <div className="pt-3 border-t border-white/10 space-y-1.5">
                  <p className="text-[11px] font-semibold text-white/60">Recent Boss Decisions</p>
                  <ul className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {bossLog.slice(0, 6).map((entry) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2 text-[11px]"
                      >
                        <span className="text-white/90">
                          <strong className="text-[#D9F05A]">{entry.channel}</strong> — {entry.reason}
                        </span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/70">
                          {entry.decision}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section className="rounded-3xl border border-black/5 bg-white p-5 sm:p-6 space-y-4 shadow-sm">
              <h2 className="text-sm font-bold text-[#141517] flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-600" />
                Approve Notification Mode
              </h2>
              <p className="text-xs text-neutral-600">
                Nothing publishes automatically without your tap. Enable browser/PWA notifications to
                get pinged whenever a daily batch is ready.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={enableNotifications}
                  className="inline-flex min-h-[42px] items-center rounded-2xl bg-[#141517] px-4 py-2 text-xs font-semibold text-white hover:bg-[#23252a] transition"
                >
                  Enable Push / Browser Notifications
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetData()}
                  disabled={resetting}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 transition"
                >
                  {resetting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  {resetting ? "Clearing..." : "Fresh Start (Clear Test Data)"}
                </button>
              </div>
              <div className="pt-3 border-t border-black/5 text-xs space-y-1.5 text-neutral-600">
                <p>
                  <strong className="text-[#141517]">Gemini API Key:</strong>{" "}
                  {geminiConfigured ? (
                    <span className="font-medium text-emerald-700">Connected (AI mode active)</span>
                  ) : (
                    <span className="font-medium text-amber-700">
                      Not set — add GEMINI_API_KEY in .env.local (running live data engine)
                    </span>
                  )}
                </p>
                <p>
                  <strong className="text-[#141517]">Storage Backend:</strong>{" "}
                  {storageBackend === "upstash_redis" ? (
                    <span className="font-medium text-emerald-700">
                      Upstash Redis (Persistent across cold starts)
                    </span>
                  ) : (
                    <span className="font-medium text-amber-700">
                      Local JSON file (add UPSTASH_REDIS_REST_URL &amp; TOKEN on Vercel)
                    </span>
                  )}
                </p>
              </div>
            </section>

            <section className="rounded-3xl border border-black/5 bg-white p-5 sm:p-6 space-y-3 shadow-sm">
              <h2 className="text-sm font-bold text-[#141517] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Account Safety Matrix
              </h2>
              <ul className="space-y-2 text-xs text-neutral-700">
                <li>✅ <strong className="text-[#141517]">Devengers LinkedIn Page:</strong> Official API (org URN only)</li>
                <li>✅ <strong className="text-[#141517]">Webhurry LinkedIn Page:</strong> Official API (org URN only)</li>
                <li>🚫 <strong className="text-[#141517]">Personal LinkedIn:</strong> Blocked at API layer — never connected</li>
                <li>✅ <strong className="text-[#141517]">WhatsApp Channel:</strong> 1-Tap Copy &amp; Open (zero ban risk)</li>
                <li>✅ <strong className="text-[#141517]">Devengers &amp; Webhurry IG:</strong> Official Graph API v21.0</li>
                <li>✅ <strong className="text-[#141517]">YouTube (Devengers):</strong> Daily 9:16 video</li>
                <li>✅ <strong className="text-[#141517]">Personal X:</strong> Official X API v2 + safe rate caps</li>
              </ul>
            </section>

            <section className="rounded-3xl border border-black/5 bg-white p-5 sm:p-6 space-y-3 lg:col-span-2 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#141517] flex items-center gap-2">
                  <Send className="h-4 w-4 text-cyan-700" />
                  Channel Connections &amp; Safe Rate Limits
                </h2>
                <button
                  type="button"
                  onClick={fetchConnections}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-black/10 bg-[#F5F6F4] px-3 py-1.5 text-xs font-medium text-[#141517] hover:bg-neutral-200 transition"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {connections.map((conn) => (
                  <div
                    key={conn.channel}
                    className="rounded-2xl border border-black/5 bg-[#F5F6F4] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#141517]">{conn.label}</p>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          conn.configured
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        {conn.configured ? "Ready" : "Env missing"}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-600">
                      Cap: <strong className="text-[#141517]">{conn.todayCount}/{conn.dailyCap}</strong> today ·
                      Cooldown: <strong className="text-[#141517]">{Math.round(conn.cooldownMinutes / 60 * 10) / 10}h</strong>
                    </p>
                    {conn.missingEnv.length > 0 && (
                      <p className="text-[10px] text-amber-800 break-all">
                        Missing: {conn.missingEnv.join(", ")}
                      </p>
                    )}
                    {conn.nextAllowedAt && (
                      <p className="text-[10px] text-neutral-500">
                        Next allowed: {new Date(conn.nextAllowedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                ))}
              </div>
              {publishLog.length > 0 && (
                <div className="pt-3 border-t border-black/5 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                    Recent Publish / Preflight Log
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {publishLog.slice(0, 8).map((entry) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F6F4] px-3 py-2 text-[11px] text-[#141517]"
                      >
                        <span className="font-semibold">{entry.channel}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            entry.status === "published"
                              ? "bg-emerald-100 text-emerald-800"
                              : entry.status === "dry_run"
                              ? "bg-cyan-100 text-cyan-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {entry.status}
                        </span>
                        <span className="text-[10px] text-neutral-500">
                          {new Date(entry.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Always-visible Download / Install App Card at the bottom of Safety & Settings */}
            <section className="lg:col-span-2">
              <InstallAppBanner alwaysShow />
            </section>
          </div>
        )}
      </main>
      </div>

      {/* Mobile Dark Floating Bottom Nav */}
      <nav className="fixed bottom-0 inset-x-0 z-30 flex md:hidden items-center justify-around bg-[#141517] border-t border-white/10 pt-1.5 px-1 pb-[env(safe-area-inset-bottom)]">
        {(
          [
            ["today", "Today", Bell],
            ["video", "Video", Video],
            ["carousel", "Carousel", ImageIcon],
            ["replies", "Replies", MessageSquareReply],
            ["sources", "Sources", Layers],
            ["settings", "Safety", ShieldCheck],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex min-h-[44px] flex-1 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-medium leading-none transition ${
              tab === id ? "bg-white text-[#141517]" : "text-white/60"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate max-w-full">{label}</span>
          </button>
        ))}
      </nav>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100vw-2rem)] max-w-sm text-center rounded-2xl bg-[#141517] border border-white/15 px-4 py-2.5 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
  badge,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
  badge?: string;
}) {
  return (
    <div className="rounded-[24px] border border-black/5 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-neutral-500">{label}</p>
        {badge && (
          <span className="rounded-full bg-[#D9F05A] px-2 py-0.5 text-[10px] font-bold text-[#141517]">
            {badge}
          </span>
        )}
      </div>
      <p className={`mt-1.5 text-2xl font-bold tracking-tight ${accent}`}>{value}</p>
      <p className="mt-0.5 text-[10px] text-neutral-400">{sub}</p>
    </div>
  );
}
