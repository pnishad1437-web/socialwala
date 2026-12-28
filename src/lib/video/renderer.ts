import { VideoAudioEngine } from "@/lib/video/audioEngine";
import { getTotalDuration, type VideoProject, type VideoScene, type VideoTheme } from "@/lib/video/types";

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;

// Dual-platform safe box (clears YouTube Shorts right rail + top/bottom UI & IG Reels chrome)
export const SAFE_X = 64;
export const SAFE_W = 852;
export const SAFE_TOP = 220;
export const SAFE_BOTTOM = 1500;

interface ThemePalette {
  bg: string;
  grid: string;
  glow: string;
  glowSecondary: string;
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  highlight: string;
  chipBg: string;
  chipText: string;
  progressTrack: string;
  scrim: string;
  dashedCard?: boolean;
  watermarkColor: string;
}

export const VIDEO_THEMES: Record<VideoTheme, ThemePalette> = {
  cream: {
    bg: "#FAF8F5",
    grid: "rgba(20, 20, 19, 0.045)",
    glow: "rgba(217, 119, 87, 0.22)",
    glowSecondary: "rgba(217, 119, 87, 0.11)",
    cardBg: "#FFFFFF",
    cardBorder: "#E8E3DC",
    cardShadow: "rgba(20, 20, 19, 0.07)",
    ink: "#141413",
    muted: "#57534E",
    accent: "#D97757",
    accentSoft: "rgba(217, 119, 87, 0.13)",
    highlight: "#D97757",
    chipBg: "#F4EFE8",
    chipText: "#44403C",
    progressTrack: "rgba(20, 20, 19, 0.10)",
    scrim: "rgba(250, 248, 245, 0.68)",
    watermarkColor: "rgba(217, 119, 87, 0.06)",
  },
  obsidian: {
    bg: "#0E0F12",
    grid: "rgba(245, 244, 240, 0.04)",
    glow: "rgba(224, 138, 104, 0.20)",
    glowSecondary: "rgba(124, 226, 178, 0.14)",
    cardBg: "#17191E",
    cardBorder: "rgba(245, 244, 240, 0.11)",
    cardShadow: "rgba(0, 0, 0, 0.45)",
    ink: "#F5F4F0",
    muted: "#A1A1AA",
    accent: "#E08A68",
    accentSoft: "rgba(224, 138, 104, 0.16)",
    highlight: "#7CE2B2",
    chipBg: "rgba(245, 244, 240, 0.08)",
    chipText: "#E4E4E7",
    progressTrack: "rgba(245, 244, 240, 0.14)",
    scrim: "rgba(14, 15, 18, 0.66)",
    watermarkColor: "rgba(224, 138, 104, 0.07)",
  },
  chalkboard: {
    bg: "#182A24",
    grid: "rgba(244, 243, 236, 0.045)",
    glow: "rgba(244, 201, 93, 0.16)",
    glowSecondary: "rgba(244, 243, 236, 0.07)",
    cardBg: "#1E342D",
    cardBorder: "rgba(244, 243, 236, 0.34)",
    cardShadow: "rgba(0, 0, 0, 0.40)",
    ink: "#F4F3EC",
    muted: "#C4CFC8",
    accent: "#F4C95D",
    accentSoft: "rgba(244, 201, 93, 0.16)",
    highlight: "#F4C95D",
    chipBg: "rgba(244, 243, 236, 0.10)",
    chipText: "#F4F3EC",
    progressTrack: "rgba(244, 243, 236, 0.16)",
    scrim: "rgba(24, 42, 36, 0.70)",
    dashedCard: true,
    watermarkColor: "rgba(244, 201, 93, 0.07)",
  },
  blueprint: {
    bg: "#0E2240",
    grid: "rgba(56, 189, 248, 0.13)",
    glow: "rgba(56, 189, 248, 0.19)",
    glowSecondary: "rgba(240, 246, 255, 0.08)",
    cardBg: "#122B50",
    cardBorder: "rgba(56, 189, 248, 0.42)",
    cardShadow: "rgba(4, 12, 26, 0.50)",
    ink: "#F0F6FF",
    muted: "#B6D2EE",
    accent: "#38BDF8",
    accentSoft: "rgba(56, 189, 248, 0.18)",
    highlight: "#38BDF8",
    chipBg: "rgba(56, 189, 248, 0.14)",
    chipText: "#F0F6FF",
    progressTrack: "rgba(240, 246, 255, 0.16)",
    scrim: "rgba(14, 34, 64, 0.70)",
    watermarkColor: "rgba(56, 189, 248, 0.08)",
  },
};

// Cache decoded background images so Ken Burns zoom stays silky smooth at 30fps
const bgImageCache = new Map<string, HTMLImageElement>();

function getCachedBgImage(dataUrl: string | undefined): HTMLImageElement | null {
  if (!dataUrl || typeof Image === "undefined") return null;
  const cached = bgImageCache.get(dataUrl);
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null;
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = dataUrl;
  bgImageCache.set(dataUrl, img);
  // Keep cache bounded
  if (bgImageCache.size > 16) {
    const firstKey = bgImageCache.keys().next().value;
    if (firstKey) bgImageCache.delete(firstKey);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export async function preloadProjectImages(project: VideoProject): Promise<void> {
  if (typeof Image === "undefined") return;
  const urls = new Set<string>();
  if (project.globalBgDataUrl) urls.add(project.globalBgDataUrl);
  for (const s of project.scenes) {
    if (s.bgImageDataUrl) urls.add(s.bgImageDataUrl);
  }
  await Promise.all(
    Array.from(urls).map(
      (url) =>
        new Promise<void>((resolve) => {
          const existing = bgImageCache.get(url);
          if (existing && existing.complete) {
            resolve();
            return;
          }
          const img = existing ?? new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve();
          img.onerror = () => resolve();
          if (!existing) {
            bgImageCache.set(url, img);
            img.src = url;
          }
        })
    )
  );
}

const SANS_FONT = '"Inter", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const SERIF_FONT = '"Newsreader", "Georgia", "Times New Roman", serif';
const MONO_FONT = '"JetBrains Mono", "SFMono-Regular", ui-monospace, monospace';

/**
 * Exact cubic-bezier(0.22, 1, 0.36, 1) ease-out curve.
 */
export function easeOutQuinticBezier(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  // Fast numerical solve for cubic-bezier(0.22, 1, 0.36, 1)
  const cx = 3 * 0.22;
  const bx = 3 * (0.36 - 0.22) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * 1;
  const by = 3 * (1 - 1) - cy;
  const ay = 1 - cy - by;

  let u = x;
  for (let i = 0; i < 6; i++) {
    const xGuess = ((ax * u + bx) * u + cx) * u - x;
    const dx = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(dx) < 1e-6) break;
    u -= xGuess / dx;
  }
  u = Math.max(0, Math.min(1, u));
  return ((ay * u + by) * u + cy) * u;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}…`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const paragraphs = text.split(/\n+/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let current = truncateToWidth(ctx, words[0], maxWidth);
    for (let i = 1; i < words.length; i++) {
      const nextWord = truncateToWidth(ctx, words[i], maxWidth);
      const candidate = `${current} ${nextWord}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = nextWord;
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length < maxLines && current) {
      lines.push(truncateToWidth(ctx, current, maxWidth));
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

export interface ActiveSceneInfo {
  scene: VideoScene;
  sceneIndex: number;
  sceneStartTime: number;
  sceneElapsed: number;
  sceneProgress: number;
}

export function getActiveSceneAtTime(project: VideoProject, timeSeconds: number): ActiveSceneInfo {
  const total = getTotalDuration(project);
  const t = Math.max(0, Math.min(total - 0.0001, timeSeconds));
  let acc = 0;

  for (let i = 0; i < project.scenes.length; i++) {
    const scene = project.scenes[i];
    const dur = Math.max(1, scene.durationSeconds);
    if (t < acc + dur || i === project.scenes.length - 1) {
      const elapsed = Math.max(0, t - acc);
      return {
        scene,
        sceneIndex: i,
        sceneStartTime: acc,
        sceneElapsed: elapsed,
        sceneProgress: Math.max(0, Math.min(1, elapsed / dur)),
      };
    }
    acc += dur;
  }

  const first = project.scenes[0];
  return {
    scene: first,
    sceneIndex: 0,
    sceneStartTime: 0,
    sceneElapsed: 0,
    sceneProgress: 0,
  };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  theme: VideoTheme,
  timeSeconds: number,
  bgImage: HTMLImageElement | null,
  sceneProgress: number
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // Subtle 48px grid (with blueprint major lines every 192px)
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= VIDEO_WIDTH; x += 48) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, VIDEO_HEIGHT);
  }
  for (let y = 0; y <= VIDEO_HEIGHT; y += 48) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(VIDEO_WIDTH, y + 0.5);
  }
  ctx.stroke();

  if (theme === "blueprint") {
    ctx.strokeStyle = "rgba(56, 189, 248, 0.24)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 0; x <= VIDEO_WIDTH; x += 192) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, VIDEO_HEIGHT);
    }
    for (let y = 0; y <= VIDEO_HEIGHT; y += 192) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(VIDEO_WIDTH, y + 0.5);
    }
    ctx.stroke();
  }

  // Optional custom B-roll background with smooth Ken Burns slow-zoom (1.0 -> 1.08)
  if (bgImage) {
    ctx.save();
    const zoom = 1.0 + Math.max(0, Math.min(1, sceneProgress)) * 0.08;
    const imgAspect = bgImage.naturalWidth / bgImage.naturalHeight;
    const canvasAspect = VIDEO_WIDTH / VIDEO_HEIGHT;
    let drawW = VIDEO_WIDTH;
    let drawH = VIDEO_HEIGHT;
    if (imgAspect > canvasAspect) {
      drawW = VIDEO_HEIGHT * imgAspect;
    } else {
      drawH = VIDEO_WIDTH / imgAspect;
    }
    const scaledW = drawW * zoom;
    const scaledH = drawH * zoom;
    const dx = (VIDEO_WIDTH - scaledW) / 2;
    const dy = (VIDEO_HEIGHT - scaledH) / 2;
    ctx.drawImage(bgImage, dx, dy, scaledW, scaledH);

    // Readable scrim overlay so foreground card and captions always pop
    ctx.fillStyle = palette.scrim;
    ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
    ctx.restore();
  }

  // Drifting glow micro-life (smooth sine orbits)
  const gx1 = VIDEO_WIDTH * 0.5 + Math.sin(timeSeconds * 0.35) * 210;
  const gy1 = 620 + Math.cos(timeSeconds * 0.27) * 140;
  const grad1 = ctx.createRadialGradient(gx1, gy1, 40, gx1, gy1, 560);
  grad1.addColorStop(0, palette.glow);
  grad1.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad1;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  const gx2 = VIDEO_WIDTH * 0.28 + Math.cos(timeSeconds * 0.22) * 170;
  const gy2 = 1320 + Math.sin(timeSeconds * 0.31) * 120;
  const grad2 = ctx.createRadialGradient(gx2, gy2, 30, gx2, gy2, 480);
  grad2.addColorStop(0, palette.glowSecondary);
  grad2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad2;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
}

function drawSafeZoneOverlay(ctx: CanvasRenderingContext2D) {
  ctx.save();
  // Translucent danger zones outside the dual-platform safe box
  ctx.fillStyle = "rgba(239, 68, 68, 0.14)";
  // Top bar
  ctx.fillRect(0, 0, VIDEO_WIDTH, SAFE_TOP);
  // Bottom bar
  ctx.fillRect(0, SAFE_BOTTOM, VIDEO_WIDTH, VIDEO_HEIGHT - SAFE_BOTTOM);
  // Left gutter
  ctx.fillRect(0, SAFE_TOP, SAFE_X, SAFE_BOTTOM - SAFE_TOP);
  // Right rail (YouTube Shorts + IG buttons)
  ctx.fillRect(SAFE_X + SAFE_W, SAFE_TOP, VIDEO_WIDTH - (SAFE_X + SAFE_W), SAFE_BOTTOM - SAFE_TOP);

  // Dashed safe border
  ctx.strokeStyle = "rgba(16, 185, 129, 0.85)";
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(SAFE_X, SAFE_TOP, SAFE_W, SAFE_BOTTOM - SAFE_TOP);
  ctx.setLineDash([]);

  // Labels
  ctx.font = `700 22px ${MONO_FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillText("TOP UI DANGER ZONE (0..220)", SAFE_X + 12, 190);
  ctx.fillText("BOTTOM UI / CAPTION DANGER (1500..1920)", SAFE_X + 12, 1542);
  ctx.fillStyle = "rgba(16, 185, 129, 0.95)";
  ctx.fillText("SAFE BOX 852×1280", SAFE_X + 12, SAFE_TOP + 34);
  ctx.restore();
}

function drawCaptions(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  sceneProgress: number,
  palette: ThemePalette
) {
  const words = scene.spokenLine.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const activeWordIdx = Math.min(words.length - 1, Math.floor(sceneProgress * words.length * 1.03));
  const captionTop = 1208;
  const captionMaxW = SAFE_W - 24;
  const captionCenterX = SAFE_X + SAFE_W / 2;

  ctx.save();
  ctx.font = `700 40px ${SANS_FONT}`;
  const spaceW = ctx.measureText(" ").width * 1.15;

  // Group into balanced lines that fit safe width
  const lines: { text: string; wordIndex: number; width: number }[][] = [];
  let currentLine: { text: string; wordIndex: number; width: number }[] = [];
  let currentWidth = 0;

  for (let i = 0; i < words.length; i++) {
    const w = ctx.measureText(words[i]).width;
    const nextW = currentLine.length === 0 ? w : currentWidth + spaceW + w;
    if (nextW > captionMaxW && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [{ text: words[i], wordIndex: i, width: w }];
      currentWidth = w;
    } else {
      currentLine.push({ text: words[i], wordIndex: i, width: w });
      currentWidth = nextW;
    }
  }
  if (currentLine.length > 0) lines.push(currentLine);

  // Show a sliding window of max 3 lines around the active word
  const activeLineIdx = Math.max(
    0,
    lines.findIndex((line) => line.some((token) => token.wordIndex === activeWordIdx))
  );
  const maxVisible = 3;
  let startLine = Math.max(0, activeLineIdx - 1);
  if (startLine + maxVisible > lines.length) {
    startLine = Math.max(0, lines.length - maxVisible);
  }
  const visibleLines = lines.slice(startLine, startLine + maxVisible);

  // Caption container pill backdrop
  const lineHeight = 58;
  const boxH = visibleLines.length * lineHeight + 36;
  const boxY = Math.min(1440 - boxH, captionTop);

  ctx.fillStyle = palette.cardBg;
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  roundedRectPath(ctx, SAFE_X, boxY, SAFE_W, boxH, 28);
  ctx.fill();
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  visibleLines.forEach((line, li) => {
    const totalLineW =
      line.reduce((acc, item) => acc + item.width, 0) + spaceW * Math.max(0, line.length - 1);
    let cursorX = captionCenterX - totalLineW / 2;
    const y = boxY + 18 + li * lineHeight + lineHeight / 2;

    for (const token of line) {
      const isActive = token.wordIndex === activeWordIdx;
      const isPast = token.wordIndex < activeWordIdx;

      if (isActive) {
        ctx.save();
        ctx.fillStyle = palette.accentSoft;
        roundedRectPath(ctx, cursorX - 10, y - 24, token.width + 20, 48, 12);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = isActive
        ? palette.accent
        : isPast
        ? palette.ink
        : palette.muted;
      ctx.fillText(token.text, cursorX, y);
      cursorX += token.width + spaceW;
    }
  });

  ctx.restore();
}

export function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  project: VideoProject,
  timeSeconds: number,
  options?: { showSafeZones?: boolean }
) {
  const palette = VIDEO_THEMES[project.theme] || VIDEO_THEMES.cream;
  const totalDuration = Math.max(1, getTotalDuration(project));
  const clampedTime = Math.max(0, Math.min(totalDuration, timeSeconds));
  const { scene, sceneIndex, sceneElapsed, sceneProgress } = getActiveSceneAtTime(
    project,
    clampedTime
  );

  // Never blank on frame 0: start entrance progress at 0.35 on the opening frame
  const rawEnter = sceneIndex === 0 && sceneElapsed < 0.01 ? 0.38 : Math.min(1, sceneElapsed / 0.55);
  const enter = easeOutQuinticBezier(rawEnter);

  // Subtle exit drift in the last 0.28s of a scene (never fully blank)
  const exitWindow = 0.28;
  const timeLeft = Math.max(0, scene.durationSeconds - sceneElapsed);
  const isLastScene = sceneIndex === project.scenes.length - 1;
  const exitFactor =
    !isLastScene && timeLeft < exitWindow ? 0.85 + 0.15 * (timeLeft / exitWindow) : 1;

  const bgImage = getCachedBgImage(scene.bgImageDataUrl || project.globalBgDataUrl);
  drawBackground(ctx, palette, project.theme, clampedTime, bgImage, sceneProgress);

  // 1) Top progress bar (y: 228)
  const barY = 228;
  const barH = 7;
  const segmentGap = 10;
  const segCount = Math.max(1, project.scenes.length);
  const segW = (SAFE_W - segmentGap * (segCount - 1)) / segCount;

  for (let i = 0; i < segCount; i++) {
    const sx = SAFE_X + i * (segW + segmentGap);
    ctx.fillStyle = palette.progressTrack;
    roundedRectPath(ctx, sx, barY, segW, barH, 4);
    ctx.fill();

    let fillRatio = 0;
    if (i < sceneIndex) fillRatio = 1;
    else if (i === sceneIndex) fillRatio = sceneProgress;

    if (fillRatio > 0) {
      ctx.fillStyle = palette.accent;
      roundedRectPath(ctx, sx, barY, Math.max(6, segW * fillRatio), barH, 4);
      ctx.fill();
    }
  }

  // 2) Eyebrow + handle row (y: 254)
  ctx.save();
  ctx.textBaseline = "top";
  ctx.font = `700 24px ${MONO_FONT}`;
  ctx.fillStyle = palette.accent;
  const eyebrowText = `${String(sceneIndex + 1).padStart(2, "0")} / ${String(segCount).padStart(2, "0")}  ·  ${scene.eyebrow}`;
  ctx.fillText(eyebrowText, SAFE_X, 260);

  ctx.textAlign = "right";
  ctx.font = `600 24px ${SANS_FONT}`;
  ctx.fillStyle = palette.muted;
  ctx.fillText(project.brandHandle, SAFE_X + SAFE_W, 260);
  ctx.restore();

  // 3) Kinetic Card Stage (y: 340..1160)
  const stageY = 340;
  const stageH = 820;
  const cardSlideY = stageY + (1 - enter) * 44;

  ctx.save();
  ctx.globalAlpha = Math.max(0.2, enter * exitFactor);

  // Soft shadow
  ctx.save();
  ctx.shadowColor = palette.cardShadow;
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = palette.cardBg;
  roundedRectPath(ctx, SAFE_X, cardSlideY, SAFE_W, stageH, 36);
  ctx.fill();
  ctx.restore();

  // Card border (subtle dashed chalk border for chalkboard theme)
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = palette.dashedCard ? 3.5 : 2.5;
  if (palette.dashedCard) {
    ctx.setLineDash([14, 10]);
  }
  roundedRectPath(ctx, SAFE_X, cardSlideY, SAFE_W, stageH, 36);
  ctx.stroke();
  if (palette.dashedCard) {
    ctx.setLineDash([]);
  }

  // Clip inside card for clean mask-up reveal
  ctx.save();
  roundedRectPath(ctx, SAFE_X, cardSlideY, SAFE_W, stageH, 36);
  ctx.clip();

  // Accent top bar inside card
  ctx.fillStyle = palette.accent;
  ctx.fillRect(SAFE_X, cardSlideY, SAFE_W, 10);

  // Subtle decorative scene index watermark in top-right of card
  ctx.font = `800 180px ${project.theme === "cream" || project.theme === "chalkboard" ? SERIF_FONT : SANS_FONT}`;
  ctx.fillStyle = palette.watermarkColor;
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  ctx.fillText(String(sceneIndex + 1).padStart(2, "0"), SAFE_X + SAFE_W - 36, cardSlideY + 12);

  // Inner content padding
  const padX = 56;
  const innerX = SAFE_X + padX;
  const innerW = SAFE_W - padX * 2;

  // Scene pill label
  const pillY = cardSlideY + 62;
  ctx.font = `700 22px ${MONO_FONT}`;
  const pillText = scene.label.toUpperCase();
  const pillW = ctx.measureText(pillText).width + 38;
  ctx.fillStyle = palette.accentSoft;
  roundedRectPath(ctx, innerX, pillY, pillW, 44, 22);
  ctx.fill();
  ctx.fillStyle = palette.accent;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(pillText, innerX + 19, pillY + 23);

  // Headline (mask-up reveal)
  const headlineBaseY = cardSlideY + 148;
  const headlineReveal = easeOutQuinticBezier(Math.min(1, sceneIndex === 0 && sceneElapsed < 0.01 ? 0.55 : sceneElapsed / 0.6));
  const headlineFont =
    project.theme === "cream" || project.theme === "chalkboard"
      ? `700 66px ${SERIF_FONT}`
      : `800 60px ${SANS_FONT}`;
  ctx.font = headlineFont;
  const headlineLines = wrapText(ctx, scene.headline, innerW, 3);
  const headlineLH = project.theme === "cream" || project.theme === "chalkboard" ? 78 : 74;

  ctx.fillStyle = palette.ink;
  ctx.textBaseline = "top";
  headlineLines.forEach((line, idx) => {
    const lineOffset = (1 - headlineReveal) * (24 + idx * 8);
    ctx.fillText(line, innerX, headlineBaseY + idx * headlineLH + lineOffset);
  });

  // Accent divider rule
  const ruleY = headlineBaseY + headlineLines.length * headlineLH + 28;
  ctx.fillStyle = palette.accent;
  roundedRectPath(ctx, innerX, ruleY, Math.max(24, 110 * headlineReveal), 6, 3);
  ctx.fill();

  // Body text (cap maxLines to avoid colliding with chips row)
  const bodyY = ruleY + 38;
  const maxBodyLines = headlineLines.length >= 3 ? 3 : 4;
  ctx.font = `500 35px ${SANS_FONT}`;
  ctx.fillStyle = palette.muted;
  const bodyLines = wrapText(ctx, scene.body, innerW, maxBodyLines);
  bodyLines.forEach((line, idx) => {
    ctx.fillText(line, innerX, bodyY + idx * 50);
  });

  // Optional chips row near bottom of card
  const chips = (scene.chips || []).filter(Boolean).slice(0, 3);
  if (chips.length > 0) {
    const chipY = cardSlideY + stageH - 166;
    let cx = innerX;
    ctx.font = `600 24px ${MONO_FONT}`;
    ctx.textBaseline = "middle";
    for (const chip of chips) {
      const tw = ctx.measureText(chip).width;
      const cw = tw + 38;
      if (cx + cw > innerX + innerW) break;
      ctx.fillStyle = palette.chipBg;
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 1.5;
      roundedRectPath(ctx, cx, chipY, cw, 52, 26);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = palette.highlight === palette.accent ? palette.chipText : palette.highlight;
      ctx.fillText(chip, cx + 19, chipY + 27);
      cx += cw + 14;
    }
  }

  // Footer URL badge inside card
  const footerY = cardSlideY + stageH - 76;
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(innerX, footerY - 18);
  ctx.lineTo(innerX + innerW, footerY - 18);
  ctx.stroke();

  ctx.font = `600 24px ${MONO_FONT}`;
  ctx.fillStyle = palette.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const rightCta = "SAVE FOR LATER ↗";
  const rightCtaW = ctx.measureText(rightCta).width;
  const safeBadgeText = truncateToWidth(ctx, project.urlBadge, innerW - rightCtaW - 28);
  ctx.fillText(safeBadgeText, innerX, footerY + 14);

  ctx.textAlign = "right";
  ctx.fillStyle = palette.muted;
  ctx.fillText(rightCta, innerX + innerW, footerY + 14);

  ctx.restore(); // clip
  ctx.restore(); // alpha

  // 4) Word-by-word animated captions (y: 1200..1440)
  drawCaptions(ctx, scene, sceneProgress, palette);

  // 5) Optional safe zone guide overlay (preview only — forced false during export)
  if (options?.showSafeZones) {
    drawSafeZoneOverlay(ctx);
  }
}

export function pickSupportedMimeType(hasAudio = false): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = hasAudio
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ]
    : [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

export async function exportVideoWebM(
  project: VideoProject,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; mimeType: string; filename: string; hasAudio: boolean }> {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("Your browser does not support MediaRecorder video export. Try Chrome or Edge.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = VIDEO_WIDTH;
  canvas.height = VIDEO_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context for export.");
  }

  if (typeof canvas.captureStream !== "function") {
    throw new Error("This browser does not support canvas.captureStream().");
  }

  // Preload custom B-roll images before recording starts
  await preloadProjectImages(project);

  const totalDuration = Math.max(1, getTotalDuration(project));
  const fps = 30;
  const frameIntervalMs = 1000 / fps;
  const totalFrames = Math.ceil(totalDuration * fps);

  let wakeLock: WakeLockSentinel | null = null;
  try {
    if ("wakeLock" in navigator && typeof navigator.wakeLock?.request === "function") {
      wakeLock = await navigator.wakeLock.request("screen");
    }
  } catch {
    // Non-blocking: Wake Lock is best-effort
  }

  const wantsAudio = (project.musicEnabled ?? true) || (project.sfxEnabled ?? true);
  let audioEngine: VideoAudioEngine | null = null;
  let audioTrack: MediaStreamTrack | null = null;

  if (wantsAudio) {
    try {
      audioEngine = new VideoAudioEngine({
        musicEnabled: project.musicEnabled ?? true,
        sfxEnabled: project.sfxEnabled ?? true,
        volume: 0.85,
      });
      audioTrack = audioEngine.getAudioTrack();
    } catch {
      audioEngine = null;
      audioTrack = null;
    }
  }

  const hasAudio = Boolean(audioTrack);
  const mimeType = pickSupportedMimeType(hasAudio) || pickSupportedMimeType(false);
  if (!mimeType) {
    audioEngine?.dispose();
    throw new Error("No supported WebM codec found in this browser. Try Chrome, Brave, or Edge.");
  }

  const canvasStream = canvas.captureStream(fps);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  if (audioTrack) {
    combinedTracks.push(audioTrack);
  }
  const stream = new MediaStream(combinedTracks);
  const chunks: BlobPart[] = [];

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 4_500_000,
    });
  } catch {
    recorder = new MediaRecorder(stream);
  }

  const actualMime = recorder.mimeType || mimeType;

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      reject(new Error("MediaRecorder encountered an encoding error."));
    };
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: actualMime }));
    };
  });

  try {
    // Draw frame 0 first so the stream starts with a crisp non-blank frame
    renderVideoFrame(ctx, project, 0, { showSafeZones: false });
    recorder.start(250);

    // Schedule real ambient bed + cut whoosh SFX + chip pops right as recording begins
    if (audioEngine && hasAudio) {
      audioEngine.scheduleProjectAudio(project);
    }

    const startWall = performance.now();

    for (let frame = 0; frame <= totalFrames; frame++) {
      const targetTimeSec = Math.min(totalDuration, frame / fps);
      // Force showSafeZones: false during export
      renderVideoFrame(ctx, project, targetTimeSec, { showSafeZones: false });

      if (onProgress) {
        onProgress(Math.min(99, Math.round((frame / totalFrames) * 100)));
      }

      const targetWall = startWall + (frame + 1) * frameIntervalMs;
      const waitMs = Math.max(0, targetWall - performance.now());
      if (waitMs > 1) {
        await new Promise((r) => setTimeout(r, waitMs));
      } else {
        await new Promise((r) => requestAnimationFrame(() => r(undefined)));
      }
    }

    recorder.stop();
    const blob = await done;
    onProgress?.(100);

    const safeTrack = project.track.replace(/[^a-z0-9_-]/gi, "");
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `socialwala-${safeTrack}-${project.theme}-${dateStamp}.webm`;

    return { blob, mimeType: actualMime, filename, hasAudio };
  } finally {
    try {
      audioEngine?.dispose();
    } catch {
      // ignore
    }
    try {
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
    } catch {
      // ignore
    }
    try {
      canvasStream.getTracks().forEach((t) => t.stop());
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    if (wakeLock) {
      try {
        await wakeLock.release();
      } catch {
        // ignore
      }
    }
  }
}

export function downloadVideoBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function buildSceneJsonDownload(project: VideoProject): {
  filename: string;
  json: string;
  download: () => void;
} {
  const payload = {
    schema: "socialwala.video.v1",
    id: project.id,
    track: project.track,
    theme: project.theme,
    brandHandle: project.brandHandle,
    urlBadge: project.urlBadge,
    youtubeTitle: project.youtubeTitle,
    youtubeTags: project.youtubeTags,
    igCaption: project.igCaption,
    scenes: project.scenes.map((s) => ({
      id: s.id,
      label: s.label,
      eyebrow: s.eyebrow,
      headline: s.headline,
      body: s.body,
      chips: s.chips || [],
      spokenLine: s.spokenLine,
      ttsText: s.ttsText || s.spokenLine,
      durationSeconds: s.durationSeconds,
    })),
  };

  const json = JSON.stringify(payload, null, 2);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `socialwala-${project.track}-scenes-${dateStamp}.json`;

  return {
    filename,
    json,
    download: () => {
      const blob = new Blob([json], { type: "application/json" });
      downloadVideoBlob(blob, filename);
    },
  };
}
