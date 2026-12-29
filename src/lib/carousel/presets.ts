import type { Brand } from "@/lib/types";

export type CarouselPaletteId =
  | "crumpled-yellow"
  | "grid-orange"
  | "wavy-lime"
  | "cobalt-burst"
  | "neon-tips"
  | "devengers-dark"
  | "webhurry-paper";

export type CarouselPatternId =
  | "graph-grid"
  | "wavy-grid"
  | "paper-texture"
  | "halftone-burst"
  | "dot-grid";

export type CarouselMotifId =
  | "hand-arrow"
  | "circle-arrow"
  | "notebook-strip"
  | "loop-arrow"
  | "starburst"
  | "clean";

export type CarouselLayoutId = "poster-bold" | "vertical-bar" | "clean-card";

export interface CarouselStyleMix {
  palette: CarouselPaletteId;
  pattern: CarouselPatternId;
  motif: CarouselMotifId;
  layout: CarouselLayoutId;
  seed: number;
}

export interface CarouselPaletteDef {
  id: CarouselPaletteId;
  label: string;
  shortLabel: string;
  isDark: boolean;
  bg: string;
  glow: string;
  grid: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentTextOnFill: string;
  accentSoft: string;
  headlineAccent: string;
  headlineAccentItalic: boolean;
  motifColor: string;
  pillBg: string;
  pillText: string;
  pillBorder: string;
  chipBg: string;
  chipBorder: string;
  chipText: string;
  trackBg: string;
  divider: string;
  defaultHandle: Record<Brand, string>;
  displayFont: string;
  bodyFont: string;
  useTipNumberTag?: boolean;
  showHeroCount?: boolean;
  accentCornerBlob?: boolean;
}

const DISPLAY_FONT_STACK =
  '"Anton", "Barlow Condensed", "Impact", "Arial Narrow", sans-serif';
const BODY_FONT_STACK =
  '"Plus Jakarta Sans", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export const CAROUSEL_PALETTES: Record<CarouselPaletteId, CarouselPaletteDef> = {
  "crumpled-yellow": {
    id: "crumpled-yellow",
    label: "Yellow Microblog",
    shortLabel: "Yellow",
    isDark: false,
    bg: "#F4D03F",
    glow: "rgba(255, 250, 220, 0.45)",
    grid: "rgba(14, 14, 14, 0.08)",
    cardBg: "#FFFDF5",
    cardBorder: "#0E0E0E",
    textPrimary: "#0E0E0E",
    textSecondary: "#262218",
    textMuted: "#4A4125",
    accent: "#0E0E0E",
    accentTextOnFill: "#F4D03F",
    accentSoft: "rgba(14, 14, 14, 0.1)",
    headlineAccent: "#0E0E0E",
    headlineAccentItalic: false,
    motifColor: "#0E0E0E",
    pillBg: "#0E0E0E",
    pillText: "#F4D03F",
    pillBorder: "#0E0E0E",
    chipBg: "rgba(14, 14, 14, 0.09)",
    chipBorder: "rgba(14, 14, 14, 0.45)",
    chipText: "#0E0E0E",
    trackBg: "rgba(14, 14, 14, 0.16)",
    divider: "rgba(14, 14, 14, 0.2)",
    defaultHandle: { devengers: "@devengers.org", webhurry: "@webhurry.com" },
    displayFont: DISPLAY_FONT_STACK,
    bodyFont: BODY_FONT_STACK,
    useTipNumberTag: false,
    showHeroCount: false,
  },
  "grid-orange": {
    id: "grid-orange",
    label: "Grid Orange",
    shortLabel: "Grid Orange",
    isDark: false,
    bg: "#FFFFFF",
    glow: "rgba(255, 90, 0, 0.07)",
    grid: "#EBEBEB",
    cardBg: "#FFFFFF",
    cardBorder: "#0E0E0E",
    textPrimary: "#0E0E0E",
    textSecondary: "#2E2E2E",
    textMuted: "#6B7280",
    accent: "#FF5A00",
    accentTextOnFill: "#FFFFFF",
    accentSoft: "rgba(255, 90, 0, 0.11)",
    headlineAccent: "#FF5A00",
    headlineAccentItalic: true,
    motifColor: "#0E0E0E",
    pillBg: "#0E0E0E",
    pillText: "#FFFFFF",
    pillBorder: "#0E0E0E",
    chipBg: "rgba(255, 90, 0, 0.1)",
    chipBorder: "rgba(255, 90, 0, 0.45)",
    chipText: "#C2410C",
    trackBg: "rgba(14, 14, 14, 0.12)",
    divider: "rgba(14, 14, 14, 0.14)",
    defaultHandle: { devengers: "@devengers.org", webhurry: "@webhurry.com" },
    displayFont: DISPLAY_FONT_STACK,
    bodyFont: BODY_FONT_STACK,
    useTipNumberTag: false,
    showHeroCount: false,
  },
  "wavy-lime": {
    id: "wavy-lime",
    label: "Wavy Lime",
    shortLabel: "Wavy Lime",
    isDark: false,
    bg: "#C1EA08",
    glow: "rgba(255, 255, 255, 0.24)",
    grid: "rgba(18, 18, 18, 0.13)",
    cardBg: "#F7FFE0",
    cardBorder: "#121212",
    textPrimary: "#121212",
    textSecondary: "#1E240A",
    textMuted: "#364011",
    accent: "#FFFFFF",
    accentTextOnFill: "#121212",
    accentSoft: "rgba(255, 255, 255, 0.45)",
    headlineAccent: "#121212",
    headlineAccentItalic: false,
    motifColor: "#121212",
    pillBg: "#121212",
    pillText: "#C1EA08",
    pillBorder: "#121212",
    chipBg: "#121212",
    chipBorder: "#121212",
    chipText: "#C1EA08",
    trackBg: "rgba(18, 18, 18, 0.18)",
    divider: "rgba(18, 18, 18, 0.22)",
    defaultHandle: { devengers: "@devengers.org", webhurry: "@webhurry.com" },
    displayFont: DISPLAY_FONT_STACK,
    bodyFont: BODY_FONT_STACK,
    useTipNumberTag: false,
    showHeroCount: false,
  },
  "cobalt-burst": {
    id: "cobalt-burst",
    label: "Cobalt Burst",
    shortLabel: "Cobalt",
    isDark: true,
    bg: "#1B5AE8",
    glow: "rgba(230, 211, 74, 0.18)",
    grid: "rgba(255, 255, 255, 0.14)",
    cardBg: "#1448C4",
    cardBorder: "rgba(230, 211, 74, 0.55)",
    textPrimary: "#FFFFFF",
    textSecondary: "#E2EAFF",
    textMuted: "#B8CEFF",
    accent: "#E6D34A",
    accentTextOnFill: "#0E1E4A",
    accentSoft: "rgba(230, 211, 74, 0.2)",
    headlineAccent: "#E6D34A",
    headlineAccentItalic: false,
    motifColor: "#E6D34A",
    pillBg: "#E6D34A",
    pillText: "#0E1E4A",
    pillBorder: "#E6D34A",
    chipBg: "rgba(230, 211, 74, 0.18)",
    chipBorder: "rgba(230, 211, 74, 0.65)",
    chipText: "#FEF08A",
    trackBg: "rgba(255, 255, 255, 0.22)",
    divider: "rgba(255, 255, 255, 0.24)",
    defaultHandle: { devengers: "@devengers.org", webhurry: "@webhurry.com" },
    displayFont: DISPLAY_FONT_STACK,
    bodyFont: BODY_FONT_STACK,
    useTipNumberTag: false,
    showHeroCount: false,
  },
  "neon-tips": {
    id: "neon-tips",
    label: "Neon Tips",
    shortLabel: "Neon Tips",
    isDark: false,
    bg: "#FFFFFF",
    glow: "rgba(198, 255, 0, 0.22)",
    grid: "rgba(14, 14, 14, 0.07)",
    cardBg: "#F7FBE9",
    cardBorder: "#0E0E0E",
    textPrimary: "#0E0E0E",
    textSecondary: "#262B20",
    textMuted: "#55604A",
    accent: "#C6FF00",
    accentTextOnFill: "#0E0E0E",
    accentSoft: "rgba(198, 255, 0, 0.35)",
    headlineAccent: "#567E00",
    headlineAccentItalic: false,
    motifColor: "#89C400",
    pillBg: "#0E0E0E",
    pillText: "#C6FF00",
    pillBorder: "#0E0E0E",
    chipBg: "#0E0E0E",
    chipBorder: "#0E0E0E",
    chipText: "#C6FF00",
    trackBg: "rgba(14, 14, 14, 0.12)",
    divider: "rgba(14, 14, 14, 0.14)",
    defaultHandle: { devengers: "@devengers.org", webhurry: "@webhurry.com" },
    displayFont: DISPLAY_FONT_STACK,
    bodyFont: BODY_FONT_STACK,
    useTipNumberTag: true,
    showHeroCount: true,
    accentCornerBlob: true,
  },
  "devengers-dark": {
    id: "devengers-dark",
    label: "Devengers Dark",
    shortLabel: "Dark",
    isDark: true,
    bg: "#090B10",
    glow: "rgba(27, 42, 74, 0.9)",
    grid: "rgba(148, 163, 184, 0.08)",
    cardBg: "#111622",
    cardBorder: "rgba(34, 211, 238, 0.22)",
    textPrimary: "#F8FAFC",
    textSecondary: "#CBD5E1",
    textMuted: "#94A3B8",
    accent: "#22D3EE",
    accentTextOnFill: "#090B10",
    accentSoft: "rgba(34, 211, 238, 0.12)",
    headlineAccent: "#22D3EE",
    headlineAccentItalic: false,
    motifColor: "#22D3EE",
    pillBg: "rgba(34, 211, 238, 0.12)",
    pillText: "#22D3EE",
    pillBorder: "rgba(34, 211, 238, 0.35)",
    chipBg: "rgba(245, 158, 11, 0.14)",
    chipBorder: "rgba(245, 158, 11, 0.45)",
    chipText: "#FCD34D",
    trackBg: "rgba(255, 255, 255, 0.12)",
    divider: "rgba(148, 163, 184, 0.16)",
    defaultHandle: { devengers: "@devengers.org", webhurry: "@webhurry.com" },
    displayFont: BODY_FONT_STACK,
    bodyFont: BODY_FONT_STACK,
    useTipNumberTag: false,
    showHeroCount: false,
  },
  "webhurry-paper": {
    id: "webhurry-paper",
    label: "Webhurry Paper",
    shortLabel: "Paper",
    isDark: false,
    bg: "#F7F9FC",
    glow: "rgba(37, 99, 235, 0.08)",
    grid: "rgba(15, 23, 42, 0.06)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(15, 23, 42, 0.1)",
    textPrimary: "#0F172A",
    textSecondary: "#334155",
    textMuted: "#64748B",
    accent: "#2563EB",
    accentTextOnFill: "#FFFFFF",
    accentSoft: "rgba(37, 99, 235, 0.09)",
    headlineAccent: "#2563EB",
    headlineAccentItalic: false,
    motifColor: "#2563EB",
    pillBg: "rgba(37, 99, 235, 0.09)",
    pillText: "#2563EB",
    pillBorder: "rgba(37, 99, 235, 0.28)",
    chipBg: "rgba(5, 150, 105, 0.1)",
    chipBorder: "rgba(5, 150, 105, 0.35)",
    chipText: "#059669",
    trackBg: "rgba(15, 23, 42, 0.1)",
    divider: "rgba(15, 23, 42, 0.08)",
    defaultHandle: { devengers: "@devengers.org", webhurry: "@webhurry.com" },
    displayFont: BODY_FONT_STACK,
    bodyFont: BODY_FONT_STACK,
    useTipNumberTag: false,
    showHeroCount: false,
  },
};

export interface PresetShortcut {
  id: CarouselPaletteId;
  label: string;
  shortLabel: string;
  swatchBg: string;
  swatchAccent: string;
  mix: CarouselStyleMix;
}

export const PRESET_SHORTCUTS: PresetShortcut[] = [
  {
    id: "crumpled-yellow",
    label: "Yellow Microblog",
    shortLabel: "Yellow",
    swatchBg: "#F4D03F",
    swatchAccent: "#0E0E0E",
    mix: {
      palette: "crumpled-yellow",
      pattern: "paper-texture",
      motif: "notebook-strip",
      layout: "poster-bold",
      seed: 101,
    },
  },
  {
    id: "grid-orange",
    label: "Grid Orange",
    shortLabel: "Grid Orange",
    swatchBg: "#FFFFFF",
    swatchAccent: "#FF5A00",
    mix: {
      palette: "grid-orange",
      pattern: "graph-grid",
      motif: "circle-arrow",
      layout: "poster-bold",
      seed: 202,
    },
  },
  {
    id: "wavy-lime",
    label: "Wavy Lime",
    shortLabel: "Wavy Lime",
    swatchBg: "#C1EA08",
    swatchAccent: "#121212",
    mix: {
      palette: "wavy-lime",
      pattern: "wavy-grid",
      motif: "loop-arrow",
      layout: "vertical-bar",
      seed: 303,
    },
  },
  {
    id: "cobalt-burst",
    label: "Cobalt Burst",
    shortLabel: "Cobalt",
    swatchBg: "#1B5AE8",
    swatchAccent: "#E6D34A",
    mix: {
      palette: "cobalt-burst",
      pattern: "halftone-burst",
      motif: "starburst",
      layout: "poster-bold",
      seed: 404,
    },
  },
  {
    id: "neon-tips",
    label: "Neon Tips",
    shortLabel: "Neon Tips",
    swatchBg: "#FFFFFF",
    swatchAccent: "#C6FF00",
    mix: {
      palette: "neon-tips",
      pattern: "dot-grid",
      motif: "loop-arrow",
      layout: "poster-bold",
      seed: 505,
    },
  },
  {
    id: "devengers-dark",
    label: "Devengers Dark",
    shortLabel: "Dark",
    swatchBg: "#090B10",
    swatchAccent: "#22D3EE",
    mix: {
      palette: "devengers-dark",
      pattern: "graph-grid",
      motif: "clean",
      layout: "clean-card",
      seed: 606,
    },
  },
  {
    id: "webhurry-paper",
    label: "Webhurry Paper",
    shortLabel: "Paper",
    swatchBg: "#F7F9FC",
    swatchAccent: "#2563EB",
    mix: {
      palette: "webhurry-paper",
      pattern: "dot-grid",
      motif: "clean",
      layout: "clean-card",
      seed: 707,
    },
  },
];

export const PATTERN_OPTIONS: { id: CarouselPatternId; label: string }[] = [
  { id: "graph-grid", label: "Graph Grid" },
  { id: "wavy-grid", label: "Wavy Grid" },
  { id: "paper-texture", label: "Crumpled Paper" },
  { id: "halftone-burst", label: "Halftone Dots" },
  { id: "dot-grid", label: "Dot Grid" },
];

export const MOTIF_OPTIONS: { id: CarouselMotifId; label: string }[] = [
  { id: "hand-arrow", label: "Hand Arrow" },
  { id: "circle-arrow", label: "Circle →" },
  { id: "notebook-strip", label: "Notebook Strip" },
  { id: "loop-arrow", label: "Loop Arrow" },
  { id: "starburst", label: "Starburst" },
  { id: "clean", label: "Minimal" },
];

export const LAYOUT_OPTIONS: { id: CarouselLayoutId; label: string }[] = [
  { id: "poster-bold", label: "Poster Bold" },
  { id: "vertical-bar", label: "Vertical Bar" },
  { id: "clean-card", label: "Clean Card" },
];

const MIX_PALETTES_BY_BRAND: Record<Brand, CarouselPaletteId[]> = {
  devengers: [
    "crumpled-yellow",
    "grid-orange",
    "wavy-lime",
    "cobalt-burst",
    "neon-tips",
    "devengers-dark",
  ],
  webhurry: [
    "grid-orange",
    "neon-tips",
    "cobalt-burst",
    "crumpled-yellow",
    "wavy-lime",
    "webhurry-paper",
  ],
};

const ALL_MIX_PALETTES: CarouselPaletteId[] = [
  "crumpled-yellow",
  "grid-orange",
  "wavy-lime",
  "cobalt-burst",
  "neon-tips",
  "devengers-dark",
  "webhurry-paper",
];

const ALL_PATTERNS: CarouselPatternId[] = [
  "graph-grid",
  "wavy-grid",
  "paper-texture",
  "halftone-burst",
  "dot-grid",
];

const COMPATIBLE_MOTIFS: Record<CarouselPaletteId, CarouselMotifId[]> = {
  "crumpled-yellow": ["notebook-strip", "hand-arrow", "circle-arrow", "loop-arrow", "starburst"],
  "grid-orange": ["circle-arrow", "hand-arrow", "loop-arrow", "starburst", "notebook-strip"],
  "wavy-lime": ["loop-arrow", "hand-arrow", "starburst", "circle-arrow"],
  "cobalt-burst": ["starburst", "hand-arrow", "loop-arrow", "circle-arrow"],
  "neon-tips": ["loop-arrow", "circle-arrow", "starburst", "hand-arrow"],
  "devengers-dark": ["clean", "circle-arrow", "hand-arrow", "starburst"],
  "webhurry-paper": ["clean", "circle-arrow", "notebook-strip", "hand-arrow"],
};

const COMPATIBLE_LAYOUTS: Record<CarouselPaletteId, CarouselLayoutId[]> = {
  "crumpled-yellow": ["poster-bold", "vertical-bar", "clean-card"],
  "grid-orange": ["poster-bold", "vertical-bar", "clean-card"],
  "wavy-lime": ["vertical-bar", "poster-bold", "clean-card"],
  "cobalt-burst": ["poster-bold", "vertical-bar", "clean-card"],
  "neon-tips": ["poster-bold", "vertical-bar", "clean-card"],
  "devengers-dark": ["clean-card", "vertical-bar", "poster-bold"],
  "webhurry-paper": ["clean-card", "poster-bold", "vertical-bar"],
};

/** Deterministic FNV-1a 32-bit hash for stable daily combos */
function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Generates a fresh, visually-balanced mix-and-match carousel style
 * deterministically from `dateStr + brand`, so every calendar day
 * automatically ships a new look (and never matches yesterday).
 */
export function getDailyCarouselMix(brand: Brand, dateStr: string): CarouselStyleMix {
  const safeDate = (dateStr || "").trim() || new Date().toISOString().slice(0, 10);
  const seed = hashString(`${safeDate}::${brand}`);

  const palettePool = MIX_PALETTES_BY_BRAND[brand];
  // Use a day-index rotation for palette so consecutive days never repeat the same palette
  const dayNum = Math.floor(Date.parse(`${safeDate}T00:00:00Z`) / 86_400_000);
  const brandOffset = brand === "webhurry" ? 3 : 0;
  const paletteIdx = Number.isFinite(dayNum)
    ? Math.abs(dayNum + brandOffset) % palettePool.length
    : seed % palettePool.length;
  const palette = palettePool[paletteIdx];

  const pattern = ALL_PATTERNS[(seed >>> 4) % ALL_PATTERNS.length];
  const motifPool = COMPATIBLE_MOTIFS[palette];
  const motif = motifPool[(seed >>> 9) % motifPool.length];
  const layoutPool = COMPATIBLE_LAYOUTS[palette];
  const layout = layoutPool[(seed >>> 13) % layoutPool.length];

  return {
    palette,
    pattern,
    motif,
    layout,
    seed: (seed % 9999) + 1,
  };
}

/**
 * Shuffles into a fresh visually-compatible combo guaranteed to differ
 * from `current`.
 */
export function shuffleCarouselMix(current: CarouselStyleMix): CarouselStyleMix {
  const otherPalettes = ALL_MIX_PALETTES.filter((p) => p !== current.palette);
  const palette = otherPalettes[Math.floor(Math.random() * otherPalettes.length)];

  const patternCandidates = ALL_PATTERNS.filter((p) => p !== current.pattern);
  const pattern = patternCandidates[Math.floor(Math.random() * patternCandidates.length)];

  const motifPool = COMPATIBLE_MOTIFS[palette];
  const filteredMotifs = motifPool.filter((m) => m !== current.motif);
  const motifSource = filteredMotifs.length > 0 ? filteredMotifs : motifPool;
  const motif = motifSource[Math.floor(Math.random() * motifSource.length)];

  const layoutPool = COMPATIBLE_LAYOUTS[palette];
  const layout = layoutPool[Math.floor(Math.random() * layoutPool.length)];

  const nextSeed = ((current.seed + 37 + Math.floor(Math.random() * 500)) % 9999) + 1;

  return {
    palette,
    pattern,
    motif,
    layout,
    seed: nextSeed,
  };
}

export function getDefaultBrandMix(brand: Brand): CarouselStyleMix {
  const presetId: CarouselPaletteId = brand === "devengers" ? "devengers-dark" : "webhurry-paper";
  const found = PRESET_SHORTCUTS.find((p) => p.id === presetId);
  return found ? { ...found.mix } : PRESET_SHORTCUTS[0].mix;
}
