"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Repeat,
  Sparkles,
  Video,
} from "lucide-react";
import type { AutoVideoQueue } from "@/lib/store";

interface SimpleVideoPageProps {
  onNotify: (msg: string) => void;
}

export default function SimpleVideoPage({ onNotify }: SimpleVideoPageProps) {
  const [queue, setQueue] = useState<AutoVideoQueue>({
    current: null,
    next: null,
    history: [],
  });
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const prevStatusRef = useRef<string | null>(null);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/video/auto", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        configured: boolean;
        queue: AutoVideoQueue;
      };
      setConfigured(data.configured);
      setQueue(data.queue);

      const newStatus = data.queue.current?.status || null;
      if (
        prevStatusRef.current === "generating" &&
        newStatus === "ready" &&
        typeof window !== "undefined"
      ) {
        onNotify("Today's video is ready to download!");
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("Socialwala: Daily Video Ready", {
            body: data.queue.current?.title || "Tap to download today's daily reel.",
          });
        }
      }
      prevStatusRef.current = newStatus;
    } catch {
      if (!silent) onNotify("Could not check video status");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadStatus(false);
  }, [loadStatus]);

  // Auto-poll every 20s while a video is rendering in the background
  useEffect(() => {
    if (queue.current?.status !== "generating") return;
    const timer = setInterval(() => {
      void loadStatus(true);
    }, 20000);
    return () => clearInterval(timer);
  }, [queue.current?.status, loadStatus]);

  const handleStart = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/video/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; queue?: AutoVideoQueue };
      if (data.queue) setQueue(data.queue);
      onNotify(data.message || (data.ok ? "Rendering started!" : "Could not start render."));
    } catch {
      onNotify("Could not start video render");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAndLoop = async () => {
    const artifactId = queue.current?.artifactId;
    if (!artifactId) {
      onNotify("Video is still preparing — wait a moment.");
      return;
    }
    setBusy(true);
    try {
      // Trigger direct file download from our secure proxy
      const a = document.createElement("a");
      a.href = `/api/video/download?artifactId=${artifactId}`;
      a.download = `socialwala-daily-video-${queue.current?.date || "today"}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      // Immediately start generating tomorrow's video in the endless loop!
      const res = await fetch("/api/video/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "downloaded" }),
      });
      const data = (await res.json()) as { message?: string; queue?: AutoVideoQueue };
      if (data.queue) setQueue(data.queue);
      onNotify(data.message || "Downloaded! Tomorrow's video started automatically.");
    } catch {
      onNotify("Download failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const enableNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      onNotify("Notifications not supported on this browser");
      return;
    }
    const perm = await Notification.requestPermission();
    onNotify(perm === "granted" ? "You'll be notified when each video is ready!" : "Permission denied");
  };

  const DEFAULT_CAPTION = [
    "Every student link you need today — save & open in Chrome:",
    "",
    "• Live Events & Hackathons: https://www.devengers.org/events",
    "• Daily DSA Challenge & 510+ Sheet: https://www.devengers.org/dsa",
    "• DevCircle Community: https://www.devengers.org/devcircle",
    "• Campus PYQs & Notes: https://www.devengers.org/campus",
    "• Project Gallery: https://www.devengers.org/gallery",
    "• Fresh Jobs & Internships: https://www.devengers.org/jobs",
    "• Free Private Tools: https://www.webhurry.com/tools",
    "",
    "#Devengers #DSA #Hackathons #TechJobs #Webhurry",
  ].join("\n");

  const activeCaption = queue.current?.caption || DEFAULT_CAPTION;

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(activeCaption);
      setCopiedCaption(true);
      onNotify("Caption with all links copied — ready to paste!");
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      onNotify("Could not copy automatically — select text below.");
    }
  };

  const current = queue.current;
  const status = current?.status || "idle";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Hero Dark Card — Today's Auto Video */}
        <section className="lg:col-span-8 rounded-[28px] bg-[#17181B] text-white p-6 sm:p-7 flex flex-col justify-between min-h-[270px] shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-[#D9F05A]">
                  <Video className="h-4 w-4" />
                </span>
                <span className="text-xs font-medium text-white/60">Daily Auto Video</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-tight">
                {loading
                  ? "Checking today's video…"
                  : status === "ready"
                  ? "Today's video is ready"
                  : status === "generating"
                  ? "Generating your video…"
                  : "No video ready yet"}
              </h2>
              <p className="text-sm text-white/65 max-w-lg">
                {current?.title ||
                  "Daily short-form reel with live details, cutout stickers & crisp SFX."}
              </p>
            </div>

            <span
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                status === "ready"
                  ? "bg-[#D9F05A] text-[#141517]"
                  : status === "generating"
                  ? "bg-[#C7BEFA] text-[#141517]"
                  : "bg-white/10 text-white/80"
              }`}
            >
              {status === "ready"
                ? "Ready"
                : status === "generating"
                ? "Rendering"
                : "Idle"}
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {status === "ready" ? (
              <>
                <button
                  onClick={() => setShowPreview((prev) => !prev)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#141517] hover:bg-neutral-100 transition"
                >
                  <Video className="h-4 w-4" />
                  {showPreview ? "Hide Preview" : "Preview Video"}
                </button>
                <button
                  onClick={handleDownloadAndLoop}
                  disabled={busy}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#D9F05A] px-6 py-3 text-sm font-semibold text-[#141517] hover:bg-[#c8e044] disabled:opacity-60 transition"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Download Today&apos;s Video
                </button>
              </>
            ) : status === "generating" ? (
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm font-medium text-white">
                <Loader2 className="h-4 w-4 animate-spin text-[#C7BEFA]" />
                Auto-rendering (~90 sec)…
              </div>
            ) : (
              <button
                onClick={handleStart}
                disabled={busy || !configured}
                className="inline-flex items-center gap-2 rounded-full bg-[#D9F05A] px-6 py-3 text-sm font-semibold text-[#141517] hover:bg-[#c8e044] disabled:opacity-60 transition"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Generate Today&apos;s Video
              </button>
            )}

            <button
              onClick={handleCopyCaption}
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#141517] px-4 py-3 text-xs font-semibold hover:bg-neutral-100 transition"
            >
              {copiedCaption ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedCaption ? "Copied Links!" : "Copy Caption + Links"}
            </button>

            <button
              onClick={() => void loadStatus(false)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-3 text-xs font-medium text-white/80 hover:bg-white/10 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>

          {showPreview && status === "ready" && queue.current?.artifactId && (
            <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-black">
              <video
                src={`/api/video/download?artifactId=${queue.current.artifactId}&preview=1`}
                controls
                playsInline
                preload="metadata"
                className="mx-auto max-h-[520px] w-full object-contain"
              />
            </div>
          )}
        </section>

        {/* Lavender Accent Card — Auto Loop */}
        <section className="lg:col-span-4 rounded-[28px] bg-[#C7BEFA] text-[#141517] p-6 flex flex-col justify-between shadow-sm">
          <div className="space-y-2">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#141517]/10">
              <Repeat className="h-4 w-4" />
            </div>
            <h3 className="text-lg font-semibold tracking-tight">Automatic Daily Loop</h3>
            <p className="text-xs leading-relaxed text-[#141517]/75">
              Download today&apos;s video → Socialwala automatically queues tomorrow&apos;s
              reel → you get pinged when it&apos;s ready.
            </p>
          </div>

          <button
            onClick={enableNotifications}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#141517] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#23252a] transition"
          >
            <Bell className="h-3.5 w-3.5 text-[#D9F05A]" />
            Notify Me When Ready
          </button>
        </section>
      </div>

      {/* Style & Recent Downloads */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="lg:col-span-4 rounded-[24px] bg-white border border-black/5 p-5 space-y-2 shadow-sm">
          <p className="text-xs font-medium text-neutral-500">Active Auto Style</p>
          <p className="text-lg font-semibold text-[#141517]">Daily Typewriter Reel</p>
          <p className="text-xs text-neutral-500">
            Fresh jobs &amp; events · Direct apply links · Cutout stickers &amp; SFX
          </p>
          <div className="pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-[#141517]">Caption Links (Chrome Ready)</span>
              <button
                type="button"
                onClick={handleCopyCaption}
                className="inline-flex min-h-[40px] items-center rounded-lg px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                {copiedCaption ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl bg-neutral-100 p-2.5 text-[10px] leading-relaxed text-neutral-700 font-sans">
              {activeCaption}
            </pre>
          </div>
        </section>

        <section className="lg:col-span-8 rounded-[24px] bg-white border border-black/5 p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#141517]">Zero-Storage Cleanup</h3>
            <span className="rounded-full bg-[#D9F05A] px-2.5 py-0.5 text-[11px] font-semibold text-[#141517]">
              0 old saved
            </span>
          </div>
          <p className="text-xs leading-relaxed text-neutral-600">
            Old videos are no longer stored in history. Temporary MP4 &amp; audio files are
            deleted right after uploading to YouTube Shorts, and GitHub artifacts auto-expire
            after 1 day so your storage stays near <strong>0 MB</strong> forever.
          </p>
        </section>
      </div>
    </div>
  );
}
