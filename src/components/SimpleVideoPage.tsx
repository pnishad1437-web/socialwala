"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  CheckCircle2,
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
            body: data.queue.current?.title || "Tap to download your VOX Collage MP4.",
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
                  "Fast editorial illustration reel (~13s) — zero AI voice, bold color blocks, smooth push-in zoom & music/SFX."}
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
              <button
                onClick={handleDownloadAndLoop}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-full bg-[#D9F05A] px-6 py-3 text-sm font-semibold text-[#141517] hover:bg-[#c8e044] disabled:opacity-60 transition"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Download Today&apos;s Video
              </button>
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
              onClick={() => void loadStatus(false)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-3 text-xs font-medium text-white/80 hover:bg-white/10 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </section>

        {/* Lavender Accent Card — Auto Loop */}
        <section className="lg:col-span-4 rounded-[28px] bg-[#C7BEFA] text-[#141517] p-6 flex flex-col justify-between shadow-sm">
          <div className="space-y-2">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#141517]/10">
              <Repeat className="h-4 w-4" />
            </div>
            <h3 className="text-lg font-semibold tracking-tight">Automatic Daily Loop</h3>
            <p className="text-xs leading-relaxed text-[#141517]/75">
              Download today&apos;s video → Socialwala automatically starts rendering tomorrow&apos;s
              fast VOX Collage MP4 → you get notified when it&apos;s ready.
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
          <p className="text-lg font-semibold text-[#141517]">Editorial Illustration</p>
          <p className="text-xs text-neutral-500">
            Zero AI voice · Bold color blocks + 3-panel triptych · Fast ~13s cuts + music &amp; SFX
          </p>
        </section>

        <section className="lg:col-span-8 rounded-[24px] bg-white border border-black/5 p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#141517]">Recent Videos</h3>
            <span className="rounded-full bg-[#D9F05A] px-2.5 py-0.5 text-[11px] font-semibold text-[#141517]">
              {queue.history.length} saved
            </span>
          </div>
          {queue.history.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Your downloaded videos will appear here automatically.
            </p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {queue.history.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-center justify-between py-2.5 gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#141517] truncate">{item.title}</p>
                    <p className="text-[11px] text-neutral-500">{item.date}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-semibold text-[#141517] shrink-0">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    Downloaded
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
