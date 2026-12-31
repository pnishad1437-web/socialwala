"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  FolderArchive,
  ImagePlus,
  Loader2,
  Save,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { Brand, CarouselSlide, DailyBatch } from "@/lib/types";
import { auditCopy } from "@/lib/humanizer";
import {
  CAROUSEL_PALETTES,
  getDailyCarouselMix,
  LAYOUT_OPTIONS,
  MOTIF_OPTIONS,
  PATTERN_OPTIONS,
  PRESET_SHORTCUTS,
  shuffleCarouselMix,
  type CarouselLayoutId,
  type CarouselMotifId,
  type CarouselPatternId,
  type CarouselStyleMix,
} from "@/lib/carousel/presets";
import {
  downloadSingleSlidePng,
  exportSlidesAsPdf,
  exportSlidesAsZip,
  renderSlideToCanvas,
  type PlatformPreset,
} from "@/lib/carousel/renderer";

interface CarouselStudioProps {
  batch: DailyBatch;
  initialBrand?: Brand;
  onSaveSlides: (itemId: string, slides: CarouselSlide[]) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface TemplateConfig {
  bgDataUrl: string | null;
  scrimOpacity: number; // 0 to 0.5
  hideFooter: boolean;
}

const DEFAULT_TEMPLATE: TemplateConfig = {
  bgDataUrl: null,
  scrimOpacity: 0.2,
  hideFooter: false,
};

function storageKey(brand: Brand): string {
  return `socialwala_carousel_tpl_${brand}`;
}

function loadTemplate(brand: Brand): TemplateConfig {
  if (typeof window === "undefined") return DEFAULT_TEMPLATE;
  try {
    const raw = window.localStorage.getItem(storageKey(brand));
    if (!raw) return DEFAULT_TEMPLATE;
    const parsed = JSON.parse(raw) as Partial<TemplateConfig>;
    return {
      bgDataUrl: typeof parsed.bgDataUrl === "string" ? parsed.bgDataUrl : null,
      scrimOpacity:
        typeof parsed.scrimOpacity === "number"
          ? Math.max(0, Math.min(0.5, parsed.scrimOpacity))
          : 0.2,
      hideFooter: Boolean(parsed.hideFooter),
    };
  } catch {
    return DEFAULT_TEMPLATE;
  }
}

function saveTemplate(brand: Brand, cfg: TemplateConfig): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(storageKey(brand), JSON.stringify(cfg));
    return true;
  } catch {
    return false;
  }
}

function SlideCanvasPreview({
  slide,
  brand,
  slideIndex,
  totalSlides,
  platform,
  template,
  styleMix,
  selected,
  onSelect,
}: {
  slide: CarouselSlide;
  brand: Brand;
  slideIndex: number;
  totalSlides: number;
  platform: PlatformPreset;
  template: TemplateConfig;
  styleMix: CarouselStyleMix;
  selected: boolean;
  onSelect: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    const offscreen = document.createElement("canvas");
    renderSlideToCanvas(offscreen, slide, {
      brand,
      slideIndex,
      totalSlides,
      platform,
      styleMix,
      customBgDataUrl: template.bgDataUrl,
      scrimOpacity: template.scrimOpacity,
      hideFooter: template.hideFooter,
    })
      .then(() => {
        if (cancelled) return;
        canvas.width = offscreen.width;
        canvas.height = offscreen.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(offscreen, 0, 0);
      })
      .catch(() => {
        // Keep last drawn frame
      });

    return () => {
      cancelled = true;
    };
  }, [slide, brand, slideIndex, totalSlides, platform, template, styleMix]);

  const combinedText = [slide.tag, slide.headline, slide.subhead, slide.body, slide.metaChip]
    .filter(Boolean)
    .join(" ");
  const audit = auditCopy(combinedText);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative snap-start shrink-0 w-[260px] sm:w-[290px] rounded-2xl border p-2 text-left transition ${
        selected
          ? "border-cyan-400 bg-cyan-500/10 ring-2 ring-cyan-400/30"
          : "border-[#243047] bg-[#0e1422] hover:border-slate-500"
      }`}
    >
      <div className="relative overflow-hidden rounded-xl bg-black aspect-[4/5]">
        <canvas
          ref={canvasRef}
          className="h-full w-full block"
        />
        {!audit.clean && (
          <span
            title={`Flagged: ${audit.flagged.join(", ")}`}
            className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow"
          >
            <AlertTriangle className="h-3 w-3" />
            {audit.flagged.length}
          </span>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold text-slate-200">
          Slide {String(slideIndex + 1).padStart(2, "0")}
        </span>
        <span
          className={`text-[10px] font-medium ${
            selected ? "text-cyan-300" : "text-slate-500 group-hover:text-slate-300"
          }`}
        >
          {selected ? "Editing" : "Tap to edit"}
        </span>
      </div>
    </button>
  );
}

export default function CarouselStudio({
  batch,
  initialBrand = "devengers",
  onSaveSlides,
  onNotify,
}: CarouselStudioProps) {
  const [brand, setBrand] = useState<Brand>(initialBrand);
  const [platform, setPlatform] = useState<PlatformPreset>("ig");
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [exporting, setExporting] = useState<"pdf" | "ig" | "x" | "single" | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [templates, setTemplates] = useState<Record<Brand, TemplateConfig>>({
    devengers: DEFAULT_TEMPLATE,
    webhurry: DEFAULT_TEMPLATE,
  });

  // Daily Mix & Match Canva-Style Engine state (one fresh deterministic look per brand/day)
  const [styleMixes, setStyleMixes] = useState<Record<Brand, CarouselStyleMix>>(() => ({
    devengers: getDailyCarouselMix("devengers", batch.date),
    webhurry: getDailyCarouselMix("webhurry", batch.date),
  }));
  const [showFineTune, setShowFineTune] = useState(false);

  // Refresh daily mixes when batch date changes
  useEffect(() => {
    setStyleMixes({
      devengers: getDailyCarouselMix("devengers", batch.date),
      webhurry: getDailyCarouselMix("webhurry", batch.date),
    });
  }, [batch.date]);

  // Sync brand if parent changes initialBrand via "Open in Studio"
  useEffect(() => {
    setBrand(initialBrand);
    setSelectedIndex(0);
  }, [initialBrand]);

  // Load saved Canva templates from localStorage on mount
  useEffect(() => {
    setTemplates({
      devengers: loadTemplate("devengers"),
      webhurry: loadTemplate("webhurry"),
    });
  }, []);

  const targetItem = useMemo(() => {
    const channel = brand === "devengers" ? "instagram_devengers" : "instagram_webhurry";
    return batch.items.find((i) => i.channel === channel) || null;
  }, [batch.items, brand]);

  const [draftSlides, setDraftSlides] = useState<CarouselSlide[]>([]);

  useEffect(() => {
    setDraftSlides(targetItem?.carouselSlides ? targetItem.carouselSlides.map((s) => ({ ...s })) : []);
    setSelectedIndex(0);
    setDirty(false);
  }, [targetItem?.id, targetItem?.carouselSlides]);

  const displayedSlides = useMemo(() => {
    if (platform === "x") return draftSlides.slice(0, 4);
    return draftSlides;
  }, [draftSlides, platform]);

  const safeSelectedIndex = Math.min(selectedIndex, Math.max(0, displayedSlides.length - 1));
  const activeSlide = displayedSlides[safeSelectedIndex] || null;
  const activeTemplate = templates[brand];
  const activeMix = styleMixes[brand];
  const activePalette = CAROUSEL_PALETTES[activeMix.palette];
  const dailyMixForBrand = useMemo(
    () => getDailyCarouselMix(brand, batch.date),
    [brand, batch.date]
  );
  const isDailyMixActive =
    activeMix.palette === dailyMixForBrand.palette &&
    activeMix.pattern === dailyMixForBrand.pattern &&
    activeMix.motif === dailyMixForBrand.motif &&
    activeMix.layout === dailyMixForBrand.layout;

  const updateMix = useCallback(
    (next: CarouselStyleMix) => {
      setStyleMixes((prev) => ({ ...prev, [brand]: next }));
    },
    [brand]
  );

  const handleShuffleMix = useCallback(() => {
    const next = shuffleCarouselMix(styleMixes[brand]);
    updateMix(next);
    const pal = CAROUSEL_PALETTES[next.palette];
    onNotify(`Shuffled → ${pal.label} · ${next.pattern} · ${next.motif}`);
  }, [brand, onNotify, styleMixes, updateMix]);

  const updateTemplate = useCallback(
    (patch: Partial<TemplateConfig>): boolean => {
      const nextCfg = { ...templates[brand], ...patch };
      const persisted = saveTemplate(brand, nextCfg);
      setTemplates((prev) => ({ ...prev, [brand]: nextCfg }));
      return persisted;
    },
    [brand, templates]
  );

  const handleUploadBg = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onNotify("Please select a PNG or image file");
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      onNotify("File is over 3.5 MB — it may not persist in browser storage. Consider a smaller PNG.");
    }
    const reader = new FileReader();
    reader.onerror = () => {
      onNotify("Could not read the selected image file");
    };
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const persisted = updateTemplate({ bgDataUrl: reader.result });
        if (persisted) {
          onNotify(`Saved Canva background for ${brand}`);
        } else {
          onNotify("Image applied for this session, but too large to save — upload a smaller PNG.");
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSlideFieldChange = (
    field: keyof Pick<CarouselSlide, "tag" | "headline" | "subhead" | "body" | "metaChip" | "footer">,
    value: string
  ) => {
    if (!activeSlide) return;
    setDraftSlides((prev) =>
      prev.map((s, idx) => (idx === safeSelectedIndex ? { ...s, [field]: value } : s))
    );
    setDirty(true);
  };

  const handleSave = async () => {
    if (!targetItem) return;
    setSaving(true);
    try {
      await onSaveSlides(targetItem.id, draftSlides);
      setDirty(false);
      onNotify("Saved carousel slide edits");
    } catch {
      onNotify("Could not save slide edits");
    } finally {
      setSaving(false);
    }
  };

  const activeSlideAudit = useMemo(() => {
    if (!activeSlide) return { clean: true, flagged: [] as string[] };
    const text = [
      activeSlide.tag,
      activeSlide.headline,
      activeSlide.subhead,
      activeSlide.body,
      activeSlide.metaChip,
    ]
      .filter(Boolean)
      .join(" ");
    return auditCopy(text);
  }, [activeSlide]);

  const deckAudit = useMemo(() => {
    const text = draftSlides
      .map((s) => [s.tag, s.headline, s.subhead, s.body, s.metaChip].filter(Boolean).join(" "))
      .join(" ");
    return auditCopy(text);
  }, [draftSlides]);

  const handleExportPdf = async () => {
    if (!draftSlides.length) return;
    setExporting("pdf");
    try {
      await exportSlidesAsPdf(
        draftSlides,
        {
          brand,
          platform: "linkedin",
          styleMix: activeMix,
          customBgDataUrl: activeTemplate.bgDataUrl,
          scrimOpacity: activeTemplate.scrimOpacity,
          hideFooter: activeTemplate.hideFooter,
        },
        `${brand}-${batch.date}-linkedin.pdf`
      );
      onNotify("Exported LinkedIn PDF (1080×1350)");
    } catch {
      onNotify("PDF export failed");
    } finally {
      setExporting(null);
    }
  };

  const handleExportZip = async (targetPlatform: "ig" | "x") => {
    const slidesToExport = targetPlatform === "x" ? draftSlides.slice(0, 4) : draftSlides;
    if (!slidesToExport.length) return;
    setExporting(targetPlatform);
    try {
      await exportSlidesAsZip(
        slidesToExport,
        {
          brand,
          platform: targetPlatform,
          styleMix: activeMix,
          customBgDataUrl: activeTemplate.bgDataUrl,
          scrimOpacity: activeTemplate.scrimOpacity,
          hideFooter: activeTemplate.hideFooter,
        },
        `${brand}-${batch.date}-${targetPlatform === "x" ? "x-top4" : "ig"}.zip`
      );
      onNotify(
        targetPlatform === "x"
          ? "Exported X Top 4 PNG ZIP"
          : `Exported ${slidesToExport.length} IG PNGs ZIP`
      );
    } catch {
      onNotify("ZIP export failed");
    } finally {
      setExporting(null);
    }
  };

  const handleExportSingle = async () => {
    if (!activeSlide) return;
    setExporting("single");
    try {
      await downloadSingleSlidePng(
        activeSlide,
        {
          brand,
          platform,
          styleMix: activeMix,
          slideIndex: safeSelectedIndex,
          totalSlides: displayedSlides.length,
          customBgDataUrl: activeTemplate.bgDataUrl,
          scrimOpacity: activeTemplate.scrimOpacity,
          hideFooter: activeTemplate.hideFooter,
        },
        `${brand}-${batch.date}-slide-${String(safeSelectedIndex + 1).padStart(2, "0")}.png`
      );
      onNotify(`Downloaded slide ${safeSelectedIndex + 1} PNG`);
    } catch {
      onNotify("PNG export failed");
    } finally {
      setExporting(null);
    }
  };

  if (brand === "webhurry" && batch.selectedWebhurryTool) {
    const dayOneMs = Date.parse("2026-12-29T00:00:00Z");
    const curMs = Date.parse(`${batch.date}T00:00:00Z`);
    const dayNum = Number.isFinite(curMs)
      ? Math.max(1, Math.round((curMs - dayOneMs) / 86_400_000) + 1)
      : 1;
    const posterUrl = `/api/poster?${new URLSearchParams({
      brand: "webhurry",
      day: String(dayNum),
      tag: "FREE ON-DEVICE TOOL",
      title: batch.selectedWebhurryTool.name,
      sub: batch.selectedWebhurryTool.description,
    }).toString()}`;

    return (
      <div className="space-y-4">
        {/* Brand Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1f2a40] bg-[#111827] p-4">
          <div className="flex rounded-xl border border-[#2a3856] bg-[#0b0f19] p-1">
            {(["devengers", "webhurry"] as Brand[]).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBrand(b)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                  brand === b
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {b}
              </button>
            ))}
          </div>
          <span className="rounded-full bg-[#D9F05A] px-3 py-1 text-[11px] font-bold text-[#141517]">
            Static Poster · No Carousel
          </span>
        </div>

        {/* Webhurry Static Poster Card */}
        <div className="rounded-3xl border border-black/5 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#141517]">
                {batch.selectedWebhurryTool.name} — Static Poster
              </h3>
              <p className="text-xs text-neutral-500">
                1080×1350 PNG · Used on both Webhurry Instagram (auto-posted) and LinkedIn Page.
              </p>
            </div>
            <a
              href={posterUrl}
              download={`webhurry-poster-${batch.date}.png`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#141517] px-5 py-2.5 text-xs font-bold text-[#D9F05A] hover:bg-[#23252a] transition shrink-0"
            >
              <Download className="h-4 w-4" />
              Download Poster (PNG)
            </a>
          </div>
          <div className="flex justify-center rounded-2xl bg-[#F5F6F4] p-4">
            <img
              src={posterUrl}
              alt={`${batch.selectedWebhurryTool.name} static poster`}
              className="max-h-[540px] w-auto rounded-2xl border border-black/10 shadow-md"
            />
          </div>
        </div>
      </div>
    );
  }

  if (!targetItem || draftSlides.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#2a3856] bg-[#111827]/70 p-8 text-center">
        <p className="text-sm text-slate-300">
          No carousel slides found in this batch. Run a new batch to populate Devengers &amp; Webhurry decks.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1f2a40] bg-[#111827] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {/* Brand Switcher */}
          <div className="inline-flex rounded-xl border border-[#243047] bg-[#0b0f19] p-1">
            {(["devengers", "webhurry"] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => {
                  setBrand(b);
                  setSelectedIndex(0);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  brand === b
                    ? b === "devengers"
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                      : "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                {b === "devengers" ? "Devengers Carousel" : "Webhurry Carousel"}
              </button>
            ))}
          </div>

          {/* Platform Filter Pills */}
          <div className="inline-flex rounded-xl border border-[#243047] bg-[#0b0f19] p-1">
            {(
              [
                ["ig", `IG (All ${draftSlides.length})`],
                ["linkedin", "LinkedIn (PDF)"],
                ["x", "X (Top 4)"],
              ] as const
            ).map(([p, label]) => (
              <button
                key={p}
                type="button"
                onClick={() => setPlatform(p)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  platform === p
                    ? "bg-slate-700/70 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Deck Humanizer Status + Save */}
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              deckAudit.clean
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
            title={
              deckAudit.clean
                ? "Zero banned AI clichés detected"
                : `Flagged: ${deckAudit.flagged.join(", ")}`
            }
          >
            {deckAudit.clean ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {deckAudit.clean ? "Humanizer Clean" : `${deckAudit.flagged.length} Flagged`}
          </span>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !dirty}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-45 transition"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : dirty ? (
              <Save className="h-3.5 w-3.5" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {dirty ? "Save Edits" : "Saved"}
          </button>
        </div>
      </div>

      {/* Webhurry Static Poster View (No Carousel — Download PNG for LinkedIn) */}
      {brand === "webhurry" && batch.selectedWebhurryTool && (() => {
        const dayOneMs = Date.parse("2026-12-29T00:00:00Z");
        const curMs = Date.parse(`${batch.date}T00:00:00Z`);
        const dayNum = Number.isFinite(curMs)
          ? Math.max(1, Math.round((curMs - dayOneMs) / 86_400_000) + 1)
          : 1;
        const posterUrl = `/api/poster?${new URLSearchParams({
          brand: "webhurry",
          day: String(dayNum),
          tag: "FREE ON-DEVICE TOOL",
          title: batch.selectedWebhurryTool.name,
          sub: batch.selectedWebhurryTool.description,
        }).toString()}`;
        return (
          <div className="rounded-3xl border border-black/5 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#141517]">
                  Webhurry Static Poster (No Carousel)
                </h3>
                <p className="text-xs text-neutral-500">
                  Used on both Webhurry Instagram (auto-posted) and LinkedIn Page (1080×1350 PNG).
                </p>
              </div>
              <a
                href={posterUrl}
                download={`webhurry-poster-${batch.date}.png`}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#141517] px-5 py-2.5 text-xs font-bold text-[#D9F05A] hover:bg-[#23252a] transition shrink-0"
              >
                <Download className="h-4 w-4" />
                Download Poster (PNG)
              </a>
            </div>
            <div className="flex justify-center rounded-2xl bg-[#F5F6F4] p-4">
              <img
                src={posterUrl}
                alt={`${batch.selectedWebhurryTool.name} static poster`}
                className="max-h-[520px] w-auto rounded-2xl border border-black/10 shadow-md"
              />
            </div>
          </div>
        );
      })()}

      {/* Daily Mix & Match Canva-Style Engine Bar */}
      <div className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 via-orange-500 to-lime-400 text-slate-950 shadow">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                Daily Mix &amp; Match Style
                <span className="ml-2 rounded-full border border-[#2a3856] bg-[#0b0f19] px-2 py-0.5 text-[10px] font-medium text-cyan-300">
                  {activePalette.label}
                </span>
              </p>
              <p className="text-[10px] text-slate-400 truncate">
                Pattern: <span className="text-slate-200">{activeMix.pattern}</span> · Motif:{" "}
                <span className="text-slate-200">{activeMix.motif}</span> · Layout:{" "}
                <span className="text-slate-200">{activeMix.layout}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShuffleMix}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow hover:brightness-105 active:scale-[0.98] transition"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle Look
            </button>

            <button
              type="button"
              onClick={() => setShowFineTune((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                showFineTune
                  ? "border-cyan-400/50 bg-cyan-500/10 text-cyan-300"
                  : "border-[#243047] bg-[#0b0f19] text-slate-300 hover:text-white"
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              Fine-Tune
              {showFineTune ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        {/* Template Preset Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              updateMix(dailyMixForBrand);
              onNotify(`Applied today's Daily Mix for ${brand}`);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
              isDailyMixActive
                ? "border-cyan-400 bg-cyan-500/15 text-cyan-200"
                : "border-[#243047] bg-[#0b0f19] text-slate-300 hover:border-slate-500"
            }`}
          >
            <Sparkles className="h-3 w-3 text-amber-300" />
            Daily Mix
          </button>

          {PRESET_SHORTCUTS.map((preset) => {
            const isSelected =
              !isDailyMixActive &&
              activeMix.palette === preset.mix.palette &&
              activeMix.pattern === preset.mix.pattern &&
              activeMix.motif === preset.mix.motif &&
              activeMix.layout === preset.mix.layout;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  updateMix({ ...preset.mix });
                  onNotify(`Switched to ${preset.label}`);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  isSelected
                    ? "border-white/70 bg-slate-800 text-white ring-1 ring-white/30"
                    : "border-[#243047] bg-[#0b0f19] text-slate-300 hover:border-slate-500 hover:text-white"
                }`}
              >
                <span
                  className="inline-flex h-3 w-3 items-center justify-center rounded-full border border-white/25"
                  style={{ backgroundColor: preset.swatchBg }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: preset.swatchAccent }}
                  />
                </span>
                {preset.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Collapsible Fine-Tune Mix Row */}
        {showFineTune && (
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#1f2a40] bg-[#0b0f19] p-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Background Pattern
              </span>
              <select
                value={activeMix.pattern}
                onChange={(e) =>
                  updateMix({
                    ...activeMix,
                    pattern: e.target.value as CarouselPatternId,
                  })
                }
                className="w-full rounded-lg border border-[#243047] bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {PATTERN_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Decorative Motif
              </span>
              <select
                value={activeMix.motif}
                onChange={(e) =>
                  updateMix({
                    ...activeMix,
                    motif: e.target.value as CarouselMotifId,
                  })
                }
                className="w-full rounded-lg border border-[#243047] bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {MOTIF_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Slide Layout
              </span>
              <select
                value={activeMix.layout}
                onChange={(e) =>
                  updateMix({
                    ...activeMix,
                    layout: e.target.value as CarouselLayoutId,
                  })
                }
                className="w-full rounded-lg border border-[#243047] bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {LAYOUT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {/* Horizontal Scroll-Snap Live Canvas Preview */}
      <div className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>
            Live 1080×1350 (4:5) Canvas Preview — tap any slide to edit inline
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {displayedSlides.length} slide{displayedSlides.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory">
          {displayedSlides.map((slide, idx) => (
            <SlideCanvasPreview
              key={`${brand}-${idx}-${slide.slideNumber}`}
              slide={slide}
              brand={brand}
              slideIndex={idx}
              totalSlides={displayedSlides.length}
              platform={platform}
              template={activeTemplate}
              styleMix={activeMix}
              selected={idx === safeSelectedIndex}
              onSelect={() => setSelectedIndex(idx)}
            />
          ))}
        </div>
      </div>

      {/* Editor + Canva Pro Template Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Inline Slide Editor */}
        <section className="lg:col-span-2 rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Edit Slide {String(safeSelectedIndex + 1).padStart(2, "0")} ({brand})
            </h3>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                activeSlideAudit.clean
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              {activeSlideAudit.clean ? (
                <>
                  <CheckCircle2 className="h-3 w-3" />
                  Clean copy
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3 w-3" />
                  Flagged: {activeSlideAudit.flagged.join(", ")}
                </>
              )}
            </span>
          </div>

          {activeSlide && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Tag Pill</span>
                  <span>{(activeSlide.tag || "").length}/24</span>
                </div>
                <input
                  type="text"
                  value={activeSlide.tag || ""}
                  onChange={(e) => handleSlideFieldChange("tag", e.target.value)}
                  placeholder="e.g. INTERNSHIP / ON-DEVICE"
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Meta Chip (Deadline / Badge)</span>
                  <span>{(activeSlide.metaChip || "").length}/32</span>
                </div>
                <input
                  type="text"
                  value={activeSlide.metaChip || ""}
                  onChange={(e) => handleSlideFieldChange("metaChip", e.target.value)}
                  placeholder="e.g. Closes 15 Jan / On-Device · Free"
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <label className="sm:col-span-2 space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Headline</span>
                  <span
                    className={
                      activeSlide.headline.length > 68 ? "text-amber-300" : "text-slate-500"
                    }
                  >
                    {activeSlide.headline.length}/68
                  </span>
                </div>
                <input
                  type="text"
                  value={activeSlide.headline}
                  onChange={(e) => handleSlideFieldChange("headline", e.target.value)}
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs font-semibold text-white focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <label className="sm:col-span-2 space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Subhead (Organizer · Location / Hook)</span>
                  <span>{(activeSlide.subhead || "").length}/80</span>
                </div>
                <input
                  type="text"
                  value={activeSlide.subhead || ""}
                  onChange={(e) => handleSlideFieldChange("subhead", e.target.value)}
                  placeholder="e.g. Acme Labs · Bengaluru"
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <label className="sm:col-span-2 space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Body Copy</span>
                  <span
                    className={
                      activeSlide.body.length > 180 ? "text-amber-300" : "text-slate-500"
                    }
                  >
                    {activeSlide.body.length}/180
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={activeSlide.body}
                  onChange={(e) => handleSlideFieldChange("body", e.target.value)}
                  className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs leading-relaxed text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
              </label>
            </div>
          )}
        </section>

        {/* Canva Pro Custom Template Panel */}
        <section className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Canva Pro Template</h3>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Upload a 1080×1350 PNG background for <strong>{brand}</strong> (saved locally in browser).
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              handleUploadBg(e.target.files?.[0] || null);
              e.target.value = "";
            }}
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2a3856] bg-[#0b0f19] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1a2234] transition"
            >
              <ImagePlus className="h-3.5 w-3.5 text-cyan-300" />
              {activeTemplate.bgDataUrl ? "Replace PNG" : "Upload PNG"}
            </button>
            {activeTemplate.bgDataUrl && (
              <button
                type="button"
                onClick={() => {
                  updateTemplate({ bgDataUrl: null });
                  onNotify(`Cleared template for ${brand}`);
                }}
                className="inline-flex items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/20 transition"
                title="Clear custom background"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Scrim Slider */}
          <label className="block space-y-1.5">
            <div className="flex justify-between text-[11px] text-slate-300">
              <span>Background Scrim</span>
              <span className="font-mono text-cyan-300">
                {Math.round(activeTemplate.scrimOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={Math.round(activeTemplate.scrimOpacity * 100)}
              onChange={(e) =>
                updateTemplate({ scrimOpacity: Number(e.target.value) / 100 })
              }
              className="w-full accent-cyan-400"
            />
          </label>

          {/* Hide Footer Toggle */}
          <label className="flex items-center justify-between gap-2 rounded-xl border border-[#1f2a40] bg-[#0b0f19] px-3 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-slate-200">Hide Built-in Footer</p>
              <p className="text-[10px] text-slate-500">Use when your Canva PNG already has a footer</p>
            </div>
            <input
              type="checkbox"
              checked={activeTemplate.hideFooter}
              onChange={(e) => updateTemplate({ hideFooter: e.target.checked })}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>
        </section>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#1f2a40] bg-[#111827] p-4">
        <button
          type="button"
          onClick={handleExportPdf}
          disabled={exporting !== null}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition"
        >
          {exporting === "pdf" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileText className="h-3.5 w-3.5" />
          )}
          Export PDF (LinkedIn)
        </button>

        <button
          type="button"
          onClick={() => handleExportZip("ig")}
          disabled={exporting !== null}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition"
        >
          {exporting === "ig" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FolderArchive className="h-3.5 w-3.5" />
          )}
          Export PNGs (IG ZIP)
        </button>

        <button
          type="button"
          onClick={() => handleExportZip("x")}
          disabled={exporting !== null}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2a3856] bg-[#161e30] px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-[#1e2940] disabled:opacity-50 transition"
        >
          {exporting === "x" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FolderArchive className="h-3.5 w-3.5" />
          )}
          Top 4 (X ZIP)
        </button>

        <button
          type="button"
          onClick={handleExportSingle}
          disabled={exporting !== null || !activeSlide}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[#2a3856] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition"
        >
          {exporting === "single" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          Slide {String(safeSelectedIndex + 1).padStart(2, "0")} PNG
        </button>
      </div>
    </div>
  );
}
