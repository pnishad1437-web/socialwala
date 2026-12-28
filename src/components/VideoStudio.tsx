"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  ImagePlus,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Video,
  Volume2,
} from "lucide-react";
import type { DailyBatch } from "@/lib/types";
import { auditCopy } from "@/lib/humanizer";
import { speakScenePreview, stopSpeechPreview } from "@/lib/video/audioEngine";
import {
  buildVideoProjectFromBatch,
  getTotalDuration,
  type VideoProject,
  type VideoScene,
  type VideoTheme,
  type VideoTrack,
} from "@/lib/video/types";
import {
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  buildSceneJsonDownload,
  downloadVideoBlob,
  exportVideoWebM,
  getActiveSceneAtTime,
  preloadProjectImages,
  renderVideoFrame,
} from "@/lib/video/renderer";

interface VideoStudioProps {
  batch: DailyBatch;
  onNotify: (msg: string) => void;
}

const TRACK_OPTIONS: { id: VideoTrack; label: string }[] = [
  { id: "opportunity", label: "Opportunity" },
  { id: "tool", label: "Private Tool" },
  { id: "repo", label: "Free Repo" },
];

const THEME_OPTIONS: { id: VideoTheme; label: string; dot: string }[] = [
  { id: "cream", label: "Cream", dot: "bg-[#FAF8F5] border-[#D97757]" },
  { id: "obsidian", label: "Obsidian", dot: "bg-[#0E0F12] border-[#7CE2B2]" },
  { id: "chalkboard", label: "Chalkboard", dot: "bg-[#182A24] border-[#F4C95D]" },
  { id: "blueprint", label: "Blueprint", dot: "bg-[#0E2240] border-[#38BDF8]" },
];

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image format."));
      img.onload = () => {
        const maxDim = 1080;
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable for image compression."));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export default function VideoStudio({ batch, onNotify }: VideoStudioProps) {
  const [track, setTrack] = useState<VideoTrack>("opportunity");
  const [project, setProject] = useState<VideoProject>(() =>
    buildVideoProjectFromBatch(batch, "opportunity")
  );
  const [selectedSceneIdx, setSelectedSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [voicePreview, setVoicePreview] = useState(false);
  const [tagsDraft, setTagsDraft] = useState(() => project.youtubeTags.join(", "));
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [mp4Rendering, setMp4Rendering] = useState(false);
  const [mp4Status, setMp4Status] = useState<{
    type: "dispatched" | "not_configured" | "error";
    message: string;
    actionsUrl?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const timeRef = useRef<number>(0);
  const lastBatchIdRef = useRef<string>(batch.id);
  const lastSpokenSceneRef = useRef<number>(-1);

  const musicEnabled = project.musicEnabled ?? true;
  const sfxEnabled = project.sfxEnabled ?? true;

  useEffect(() => {
    timeRef.current = currentTime;
  }, [currentTime]);

  // Sync project only when batch ID changes
  useEffect(() => {
    if (lastBatchIdRef.current !== batch.id) {
      lastBatchIdRef.current = batch.id;
      const fresh = buildVideoProjectFromBatch(batch, track);
      setProject(fresh);
      setTagsDraft(fresh.youtubeTags.join(", "));
      setSelectedSceneIdx(0);
      setCurrentTime(0);
      setIsPlaying(false);
    }
  }, [batch, track]);

  const totalDuration = useMemo(() => getTotalDuration(project), [project]);

  const sceneStartTimes = useMemo(() => {
    const starts: number[] = [];
    let acc = 0;
    for (const scene of project.scenes) {
      starts.push(acc);
      acc += Math.max(1, scene.durationSeconds);
    }
    return starts;
  }, [project.scenes]);

  // Draw frame whenever project, time, or safe-zone toggle changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== VIDEO_WIDTH) canvas.width = VIDEO_WIDTH;
    if (canvas.height !== VIDEO_HEIGHT) canvas.height = VIDEO_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderVideoFrame(ctx, project, currentTime, { showSafeZones });
  }, [project, currentTime, showSafeZones]);

  // Smooth playback loop
  useEffect(() => {
    if (!isPlaying) {
      lastTsRef.current = null;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = (now: number) => {
      if (lastTsRef.current === null) {
        lastTsRef.current = now;
      }
      const dt = Math.min(0.1, (now - lastTsRef.current) / 1000);
      lastTsRef.current = now;

      const next = timeRef.current + dt;
      if (next >= totalDuration) {
        timeRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }

      timeRef.current = next;
      setCurrentTime(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, totalDuration]);

  // Keep active pill indicator synced when playing
  const activePlayScene = useMemo(
    () => getActiveSceneAtTime(project, currentTime).sceneIndex,
    [project, currentTime]
  );

  // Live Indian English voiceover preview during playback
  useEffect(() => {
    if (!isPlaying || !voicePreview) {
      if (!isPlaying) {
        lastSpokenSceneRef.current = -1;
        stopSpeechPreview();
      }
      return;
    }
    if (lastSpokenSceneRef.current !== activePlayScene) {
      lastSpokenSceneRef.current = activePlayScene;
      const sc = project.scenes[activePlayScene];
      if (sc?.spokenLine) {
        speakScenePreview(sc.spokenLine, true);
      }
    }
  }, [isPlaying, voicePreview, activePlayScene, project.scenes]);

  // Stop speech when unmounting
  useEffect(() => {
    return () => {
      stopSpeechPreview();
    };
  }, []);

  const acceptedCount = useMemo(
    () => project.scenes.filter((s) => s.approved).length,
    [project.scenes]
  );

  const selectedScene = project.scenes[selectedSceneIdx] || project.scenes[0];

  const sceneAudit = useMemo(
    () =>
      auditCopy(
        `${selectedScene.headline} ${selectedScene.body} ${selectedScene.spokenLine}`
      ),
    [selectedScene.headline, selectedScene.body, selectedScene.spokenLine]
  );

  const spokenWords = useMemo(
    () => countWords(selectedScene.spokenLine),
    [selectedScene.spokenLine]
  );

  const handleTrackSwitch = useCallback(
    (nextTrack: VideoTrack) => {
      setTrack(nextTrack);
      const fresh = buildVideoProjectFromBatch(batch, nextTrack);
      setProject((prev) => ({ ...fresh, theme: prev.theme }));
      setTagsDraft(fresh.youtubeTags.join(", "));
      setSelectedSceneIdx(0);
      setCurrentTime(0);
      setIsPlaying(false);
      onNotify(`Loaded ${TRACK_OPTIONS.find((t) => t.id === nextTrack)?.label} track`);
    },
    [batch, onNotify]
  );

  const handleThemeSwitch = useCallback((nextTheme: VideoTheme) => {
    setProject((prev) => ({ ...prev, theme: nextTheme }));
  }, []);

  const handleToggleMusic = useCallback(() => {
    setProject((prev) => ({ ...prev, musicEnabled: !(prev.musicEnabled ?? true) }));
  }, []);

  const handleToggleSfx = useCallback(() => {
    setProject((prev) => ({ ...prev, sfxEnabled: !(prev.sfxEnabled ?? true) }));
  }, []);

  const handleToggleVoicePreview = useCallback(() => {
    setVoicePreview((prev) => {
      const next = !prev;
      if (!next) {
        stopSpeechPreview();
      } else {
        onNotify("Voice preview enabled (en-IN browser voice on play)");
      }
      return next;
    });
  }, [onNotify]);

  const handleResetFromBatch = useCallback(() => {
    stopSpeechPreview();
    const fresh = buildVideoProjectFromBatch(batch, track);
    setProject(fresh);
    setTagsDraft(fresh.youtubeTags.join(", "));
    setSelectedSceneIdx(0);
    setCurrentTime(0);
    setIsPlaying(false);
    setExportError(null);
    setMp4Status(null);
    onNotify("Reset video from today's batch");
  }, [batch, track, onNotify]);

  const updateScene = useCallback(
    (
      index: number,
      patch: Partial<
        Pick<VideoScene, "headline" | "body" | "spokenLine" | "bgImageDataUrl" | "approved">
      >
    ) => {
      setProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s, i) => (i === index ? { ...s, ...patch } : s)),
      }));
    },
    []
  );

  const handleToggleSceneApproved = useCallback((index: number) => {
    setProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s, i) =>
        i === index ? { ...s, approved: !s.approved } : s
      ),
    }));
  }, []);

  const handleUploadBgImage = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      try {
        const dataUrl = await compressImageToDataUrl(file);
        setProject((prev) => {
          const next: VideoProject = {
            ...prev,
            scenes: prev.scenes.map((s, i) =>
              i === selectedSceneIdx ? { ...s, bgImageDataUrl: dataUrl } : s
            ),
          };
          void preloadProjectImages(next).then(() => {
            const canvas = canvasRef.current;
            const ctx = canvas?.getContext("2d");
            if (ctx) renderVideoFrame(ctx, next, timeRef.current, { showSafeZones });
          });
          return next;
        });
        onNotify(`Added B-roll image to Scene ${selectedSceneIdx + 1}`);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : "Image upload failed");
      }
    },
    [selectedSceneIdx, showSafeZones, onNotify]
  );

  const handleApplyBgToAll = useCallback(() => {
    const activeUrl = project.scenes[selectedSceneIdx]?.bgImageDataUrl || project.globalBgDataUrl;
    if (!activeUrl) return;
    setProject((prev) => ({
      ...prev,
      globalBgDataUrl: activeUrl,
      scenes: prev.scenes.map((s) => ({ ...s, bgImageDataUrl: activeUrl })),
    }));
    onNotify("Applied B-roll image to all 5 scenes");
  }, [project.scenes, project.globalBgDataUrl, selectedSceneIdx, onNotify]);

  const handleClearSceneBg = useCallback(() => {
    setProject((prev) => ({
      ...prev,
      globalBgDataUrl:
        prev.globalBgDataUrl === prev.scenes[selectedSceneIdx]?.bgImageDataUrl
          ? undefined
          : prev.globalBgDataUrl,
      scenes: prev.scenes.map((s, i) =>
        i === selectedSceneIdx ? { ...s, bgImageDataUrl: undefined } : s
      ),
    }));
    onNotify(`Cleared B-roll on Scene ${selectedSceneIdx + 1}`);
  }, [selectedSceneIdx, onNotify]);

  const handleSelectScene = useCallback(
    (index: number) => {
      setSelectedSceneIdx(index);
      const jumpTime = sceneStartTimes[index] ?? 0;
      setCurrentTime(jumpTime + 0.35);
      setIsPlaying(false);
    },
    [sceneStartTimes]
  );

  const handleCopy = useCallback(
    async (key: string, text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        onNotify(`Copied ${label}`);
        setTimeout(() => setCopiedKey(null), 1600);
      } catch {
        onNotify("Clipboard permission blocked");
      }
    },
    [onNotify]
  );

  const handleExportWebM = async () => {
    stopSpeechPreview();
    setIsPlaying(false);
    setExportError(null);
    setExporting(true);
    setExportPct(0);
    try {
      const result = await exportVideoWebM(project, (pct) => setExportPct(pct));
      downloadVideoBlob(result.blob, result.filename);
      onNotify(
        result.hasAudio
          ? `Exported ${result.filename} (with audio!)`
          : `Exported ${result.filename} (video-only fallback)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "WebM export failed.";
      setExportError(msg);
      onNotify(msg);
    } finally {
      setExporting(false);
    }
  };

  const handleRenderMp4 = async () => {
    setMp4Rendering(true);
    setMp4Status(null);
    try {
      // Strip inline base64 images before sending to API route
      const lightweightProject = {
        ...project,
        globalBgDataUrl: undefined,
        scenes: project.scenes.map((s) => ({
          ...s,
          bgImageDataUrl: undefined,
        })),
      };

      const res = await fetch("/api/video/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project: lightweightProject,
          voice: "en-IN-NeerjaExpressiveNeural",
        }),
      });
      const data = await res.json();

      if (data.status === "dispatched") {
        setMp4Status({
          type: "dispatched",
          message: "GitHub Actions render started! Edge-TTS voiceover + ambient bed + cut whoosh SFX will be ready in ~2 min.",
          actionsUrl: data.actionsUrl,
        });
        onNotify("Dispatched MP4 + Voiceover workflow on GitHub Actions");
      } else if (data.status === "not_configured") {
        const bundle = buildSceneJsonDownload(project);
        bundle.download();
        setMp4Status({
          type: "not_configured",
          message:
            "GITHUB_TOKEN isn't set on Vercel yet, so Scene JSON was downloaded instead. Upload it in GitHub Actions to render MP4 + Edge-TTS.",
          actionsUrl: data.actionsUrl,
        });
        onNotify("Downloaded Scene JSON (set GITHUB_TOKEN for 1-click MP4)");
      } else {
        setMp4Status({
          type: "error",
          message: data.message || "Could not dispatch MP4 render workflow.",
          actionsUrl: data.actionsUrl,
        });
        onNotify(data.message || "MP4 dispatch failed");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error calling /api/video/render.";
      setMp4Status({ type: "error", message: msg });
      onNotify(msg);
    } finally {
      setMp4Rendering(false);
    }
  };

  const handleExportJson = () => {
    const bundle = buildSceneJsonDownload(project);
    bundle.download();
    onNotify(`Downloaded ${bundle.filename}`);
  };

  const titleLen = project.youtubeTitle.length;
  const parsedTags = tagsDraft
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4">
      {/* Preset Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1f2a40] bg-[#111827] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white mr-1">
            <Video className="h-4 w-4 text-indigo-400" />
            9:16 Studio
          </span>
          <div className="flex items-center gap-1 rounded-xl border border-[#243047] bg-[#0b0f19] p-1">
            {TRACK_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleTrackSwitch(opt.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  track === opt.id
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#243047] bg-[#0b0f19] p-1">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleThemeSwitch(opt.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  project.theme === opt.id
                    ? "bg-slate-800 text-white border border-slate-600/60"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full border ${opt.dot}`} />
                {opt.label}
              </button>
            ))}
          </div>

          {/* Audio Controls */}
          <div className="flex items-center gap-1 rounded-xl border border-[#243047] bg-[#0b0f19] p-1">
            <button
              type="button"
              onClick={handleToggleMusic}
              title="Copyright-free ambient synth bed"
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                musicEnabled
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "text-slate-500 hover:text-slate-300 border border-transparent"
              }`}
            >
              <Music className="h-3 w-3" />
              Music
            </button>
            <button
              type="button"
              onClick={handleToggleSfx}
              title="Cut whoosh + sub-hit + chip pop SFX"
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                sfxEnabled
                  ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                  : "text-slate-500 hover:text-slate-300 border border-transparent"
              }`}
            >
              <Volume2 className="h-3 w-3" />
              Cut SFX
            </button>
            <button
              type="button"
              onClick={handleToggleVoicePreview}
              title="Preview spoken lines using browser en-IN voice"
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                voicePreview
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                  : "text-slate-500 hover:text-slate-300 border border-transparent"
              }`}
            >
              <Mic className="h-3 w-3" />
              Voice Preview
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetFromBatch}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2a3856] bg-[#0b0f19] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#1a2234] transition"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset from Today&apos;s Batch
        </button>
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Live 9:16 Preview */}
        <div className="lg:col-span-5 flex flex-col items-center gap-3 rounded-2xl border border-[#1f2a40] bg-[#111827] p-4">
          <div className="w-full max-w-[250px] sm:max-w-[320px] aspect-[9/16] overflow-hidden rounded-2xl border border-[#2a3856] bg-black shadow-2xl">
            <canvas
              ref={canvasRef}
              width={VIDEO_WIDTH}
              height={VIDEO_HEIGHT}
              className="h-full w-full block object-contain"
            />
          </div>

          {/* Scrubber with Scene Markers */}
          <div className="w-full max-w-[250px] sm:max-w-[320px] space-y-2">
            <div className="relative flex items-center">
              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.05}
                value={currentTime}
                aria-label="Video timeline scrubber"
                onChange={(e) => {
                  setIsPlaying(false);
                  const val = parseFloat(e.target.value);
                  setCurrentTime(val);
                  const idx = getActiveSceneAtTime(project, val).sceneIndex;
                  setSelectedSceneIdx(idx);
                }}
                className="w-full accent-indigo-500 cursor-pointer h-1.5 rounded-lg bg-[#243047]"
              />
            </div>

            {/* Scene marker ticks */}
            <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-slate-400">
              <span>{currentTime.toFixed(1)}s</span>
              <div className="flex items-center gap-1">
                {project.scenes.map((sc, i) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleSelectScene(i)}
                    className={`rounded px-1.5 py-0.5 transition ${
                      activePlayScene === i
                        ? "bg-indigo-500/30 text-indigo-200 font-bold"
                        : "bg-[#0b0f19] text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <span>{totalDuration.toFixed(0)}s</span>
            </div>

            {/* Playback & Safe Zone Controls */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (currentTime >= totalDuration - 0.1) setCurrentTime(0);
                  setIsPlaying((p) => !p);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? "Pause" : "Play Preview"}
              </button>

              <button
                type="button"
                onClick={() => setShowSafeZones((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  showSafeZones
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-[#2a3856] bg-[#0b0f19] text-slate-300 hover:bg-[#1a2234]"
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Safe Zones
              </button>
            </div>
          </div>
        </div>

        {/* Right: Scene Editor, Metadata Pack, Dual Export */}
        <div className="lg:col-span-7 space-y-4">
          {/* 5-Pill Scene Editor */}
          <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {project.scenes.map((sc, idx) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleSelectScene(idx)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      selectedSceneIdx === idx
                        ? "bg-indigo-600 text-white shadow"
                        : sc.approved
                        ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20"
                        : "bg-[#0b0f19] text-slate-400 border border-[#243047] hover:text-slate-200"
                    }`}
                  >
                    {sc.approved ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <span>{idx + 1}</span>
                    )}
                    <span className="hidden sm:inline text-[10px] opacity-90">{sc.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleToggleSceneApproved(selectedSceneIdx)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                    selectedScene.approved
                      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      : "border-[#2a3856] bg-[#0b0f19] text-slate-300 hover:border-emerald-500/40"
                  }`}
                >
                  <Check className="h-3 w-3" />
                  {selectedScene.approved ? "Accepted" : "Accept Scene"}
                  <span className="opacity-60">({acceptedCount}/5)</span>
                </button>
                <span className="rounded-md bg-[#0b0f19] border border-[#243047] px-2 py-0.5 text-[10px] font-mono text-slate-300">
                  {spokenWords}w · {selectedScene.durationSeconds}s
                </span>
                <span
                  title={
                    sceneAudit.clean
                      ? "No banned AI phrases detected"
                      : `Flagged: ${sceneAudit.flagged.join(", ")}`
                  }
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                    sceneAudit.clean
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  }`}
                >
                  {sceneAudit.clean ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )}
                  {sceneAudit.clean ? "Human" : `${sceneAudit.flagged.length} flag`}
                </span>
              </div>
            </div>

            {!sceneAudit.clean && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                Avoid AI clichés: <strong>{sceneAudit.flagged.join(", ")}</strong>
              </div>
            )}

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Headline
                </span>
                <input
                  type="text"
                  value={selectedScene.headline}
                  onChange={(e) => updateScene(selectedSceneIdx, { headline: e.target.value })}
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-sm text-white focus:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Card Body
                </span>
                <textarea
                  rows={2}
                  value={selectedScene.body}
                  onChange={(e) => updateScene(selectedSceneIdx, { body: e.target.value })}
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs leading-relaxed text-slate-100 focus:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Spoken Line (Animated Captions + Edge-TTS)
                </span>
                <textarea
                  rows={2}
                  value={selectedScene.spokenLine}
                  onChange={(e) => updateScene(selectedSceneIdx, { spokenLine: e.target.value })}
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs leading-relaxed text-slate-100 focus:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </label>

              {/* Custom B-Roll / Image Upload */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadBgImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a3856] bg-[#111827] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-[#1a2234] transition"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-cyan-300" />
                    {selectedScene.bgImageDataUrl ? "Replace B-Roll" : "Upload Image / B-Roll"}
                  </button>
                  {selectedScene.bgImageDataUrl && (
                    <>
                      <button
                        type="button"
                        onClick={handleApplyBgToAll}
                        className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/20 transition"
                      >
                        Apply to all 5
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSceneBg}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/20 transition"
                      >
                        <Trash2 className="h-3 w-3" />
                        Clear
                      </button>
                    </>
                  )}
                </div>
                <span className="text-[10px] text-slate-500">
                  {selectedScene.bgImageDataUrl ? "Ken Burns slow-zoom active" : "Optional background"}
                </span>
              </div>
            </div>
          </section>

          {/* Metadata Pack */}
          <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                Metadata Pack (Shorts &amp; Reels)
              </h3>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    "all-meta",
                    `TITLE:\n${project.youtubeTitle}\n\nTAGS:\n${tagsDraft}\n\nIG CAPTION:\n${project.igCaption}`,
                    "full metadata pack"
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#2a3856] bg-[#0b0f19] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#1a2234]"
              >
                {copiedKey === "all-meta" ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                Copy All
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">YouTube Shorts Title</span>
                <span className={titleLen > 60 ? "text-rose-400 font-semibold" : "text-slate-500"}>
                  {titleLen}/60
                </span>
              </div>
              <input
                type="text"
                value={project.youtubeTitle}
                onChange={(e) =>
                  setProject((prev) => ({ ...prev, youtubeTitle: e.target.value }))
                }
                className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs text-white focus:border-cyan-500/50 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">Tags (comma-ready)</span>
                <button
                  type="button"
                  onClick={() => handleCopy("tags", tagsDraft, "tags")}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                >
                  {copiedKey === "tags" ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy
                </button>
              </div>
              <input
                type="text"
                value={tagsDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setTagsDraft(raw);
                  setProject((prev) => ({
                    ...prev,
                    youtubeTags: raw
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean),
                  }));
                }}
                className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500/50 focus:outline-none"
              />
              <p className="text-[10px] text-slate-500">{parsedTags.length} tags ready</p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium">IG Reels Caption</span>
                <button
                  type="button"
                  onClick={() => handleCopy("ig", project.igCaption, "IG caption")}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                >
                  {copiedKey === "ig" ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy
                </button>
              </div>
              <textarea
                rows={4}
                value={project.igCaption}
                onChange={(e) =>
                  setProject((prev) => ({ ...prev, igCaption: e.target.value }))
                }
                className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] p-2.5 text-xs leading-relaxed text-slate-200 focus:border-cyan-500/50 focus:outline-none"
              />
            </div>
          </section>

          {/* Export Bar */}
          <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={exporting || mp4Rendering}
                onClick={handleExportWebM}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-500 disabled:opacity-60 transition"
              >
                {exporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {exporting ? `Rendering WebM… ${exportPct}%` : "Export Video (WebM + Audio)"}
              </button>

              <button
                type="button"
                disabled={exporting || mp4Rendering}
                onClick={handleRenderMp4}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 transition"
              >
                {mp4Rendering ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
                {mp4Rendering ? "Dispatching…" : "Render MP4 + Voiceover"}
              </button>

              <button
                type="button"
                disabled={exporting}
                onClick={handleExportJson}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#2a3856] bg-[#0b0f19] px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-[#1a2234] disabled:opacity-50 transition"
              >
                <FileJson className="h-4 w-4 text-cyan-300" />
                JSON
              </button>
            </div>

            {exporting && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0b0f19]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-150"
                  style={{ width: `${exportPct}%` }}
                />
              </div>
            )}

            {exportError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                {exportError}
              </div>
            )}

            {mp4Status && (
              <div
                className={`rounded-xl border px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                  mp4Status.type === "dispatched"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : mp4Status.type === "not_configured"
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                }`}
              >
                <span>{mp4Status.message}</span>
                {mp4Status.actionsUrl && (
                  <a
                    href={mp4Status.actionsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                  >
                    Open Actions
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              WebM exports instantly in-browser with Web Audio music &amp; cut SFX.{" "}
              <strong className="text-slate-200">Render MP4 + Voiceover</strong> triggers{" "}
              <code className="rounded bg-[#0b0f19] px-1.5 py-0.5 text-[10px] text-cyan-300">
                render-video.yml
              </code>{" "}
              on GitHub Actions (free Edge-TTS + ambient pad + cut whoosh SFX).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
