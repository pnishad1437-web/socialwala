import type { Brand, CarouselSlide } from "@/lib/types";
import {
  CAROUSEL_PALETTES,
  getDefaultBrandMix,
  type CarouselMotifId,
  type CarouselPaletteDef,
  type CarouselPatternId,
  type CarouselStyleMix,
} from "@/lib/carousel/presets";

export const SLIDE_WIDTH = 1080;
export const SLIDE_HEIGHT = 1350;

export type PlatformPreset = "ig" | "linkedin" | "x";

export interface SlideRenderOptions {
  brand: Brand;
  slideIndex: number; // 0-based within displayed set
  totalSlides: number;
  platform?: PlatformPreset;
  customBgDataUrl?: string | null;
  scrimOpacity?: number; // 0 to 0.5
  hideFooter?: boolean;
  styleMix?: CarouselStyleMix;
}

/** Deterministic PRNG (mulberry32) so preview & exported PNG/PDF match identically */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRoundedRect(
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

function truncateSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 0 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1).trimEnd();
  }
  return `${out}…`;
}

function splitLongToken(
  ctx: CanvasRenderingContext2D,
  token: string,
  maxWidth: number
): string[] {
  if (ctx.measureText(token).width <= maxWidth) return [token];
  const parts: string[] = [];
  let chunk = "";
  for (const ch of token) {
    const candidate = chunk + ch;
    if (chunk && ctx.measureText(candidate).width > maxWidth) {
      parts.push(chunk);
      chunk = ch;
    } else {
      chunk = candidate;
    }
  }
  if (chunk) parts.push(chunk);
  return parts;
}

function truncateLastLine(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  maxWidth: number
): string[] {
  const out = [...lines];
  const lastIdx = out.length - 1;
  let last = out[lastIdx] || "";
  if (last.endsWith("…")) return out;
  while (last.length > 0 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  out[lastIdx] = `${last}…`;
  return out;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const paragraphs = text.split("\n");
  const lines: string[] = [];
  let overflowed = false;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const trimmed = paragraphs[pIdx].trim();
    if (!trimmed) {
      if (lines.length < maxLines) {
        lines.push("");
      } else if (paragraphs.slice(pIdx + 1).some((p) => p.trim().length > 0)) {
        overflowed = true;
        break;
      }
      continue;
    }

    const rawWords = trimmed.split(/\s+/);
    const words = rawWords.flatMap((w) => splitLongToken(ctx, w, maxWidth));
    let current = "";

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          if (lines.length >= maxLines - 1) {
            lines.push(current);
            overflowed = true;
            break;
          }
          lines.push(current);
          current = word;
        } else {
          if (lines.length >= maxLines - 1) {
            lines.push(word);
            overflowed = true;
            break;
          }
          lines.push(word);
          current = "";
        }
      }
    }

    if (overflowed) break;

    if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        const hasMoreParagraphs = paragraphs
          .slice(pIdx + 1)
          .some((p) => p.trim().length > 0);
        if (hasMoreParagraphs) {
          overflowed = true;
        }
        break;
      }
    }
  }

  return overflowed ? truncateLastLine(ctx, lines, maxWidth) : lines;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function getSwipeCue(
  slide: CarouselSlide,
  slideIndex: number,
  totalSlides: number,
  platform?: PlatformPreset
): string {
  if (platform === "x" && slideIndex === Math.min(3, totalSlides - 1)) {
    return "Bookmark • Links in bio";
  }
  if (slideIndex === totalSlides - 1) {
    return slide.footer || "SAVE THIS";
  }
  return slide.footer || "SWIPE";
}

/* ============================================================================
 * BACKGROUND PATTERNS (5 distinct procedural styles)
 * ============================================================================ */

function drawBackgroundPattern(
  ctx: CanvasRenderingContext2D,
  pattern: CarouselPatternId,
  palette: CarouselPaletteDef,
  seed: number
) {
  const rng = createRng(seed * 97 + 13);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(
    SLIDE_WIDTH * 0.86,
    SLIDE_HEIGHT * 0.08,
    20,
    SLIDE_WIDTH * 0.86,
    SLIDE_HEIGHT * 0.08,
    620
  );
  glow.addColorStop(0, palette.glow);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);

  switch (pattern) {
    case "graph-grid": {
      ctx.save();
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = palette.id === "grid-orange" ? 1.5 : 1;
      const step = palette.id === "grid-orange" ? 54 : 64;
      for (let x = 0; x <= SLIDE_WIDTH; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, SLIDE_HEIGHT);
        ctx.stroke();
      }
      for (let y = 0; y <= SLIDE_HEIGHT; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(SLIDE_WIDTH, y);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case "wavy-grid": {
      ctx.save();
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 2;
      const step = 68;
      const amp = 10;
      const freq = 0.011;
      const phase = rng() * Math.PI * 2;

      // Wavy horizontal lines
      for (let y = -step; y <= SLIDE_HEIGHT + step; y += step) {
        ctx.beginPath();
        for (let x = 0; x <= SLIDE_WIDTH; x += 24) {
          const wy = y + Math.sin(x * freq + phase + y * 0.01) * amp;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }

      // Wavy vertical lines
      for (let x = -step; x <= SLIDE_WIDTH + step; x += step) {
        ctx.beginPath();
        for (let y = 0; y <= SLIDE_HEIGHT; y += 24) {
          const wx = x + Math.sin(y * freq + phase + x * 0.01) * amp;
          if (y === 0) ctx.moveTo(wx, y);
          else ctx.lineTo(wx, y);
        }
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case "paper-texture": {
      ctx.save();
      // Faceted soft paper crease polygons
      for (let i = 0; i < 16; i++) {
        const cx = rng() * SLIDE_WIDTH;
        const cy = rng() * SLIDE_HEIGHT;
        const r = 160 + rng() * 280;
        const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
        const alphaLight = palette.isDark ? 0.045 : 0.14;
        const alphaDark = palette.isDark ? 0.08 : 0.065;
        grad.addColorStop(0, `rgba(255,255,255,${alphaLight})`);
        grad.addColorStop(0.5, "rgba(0,0,0,0)");
        grad.addColorStop(1, `rgba(0,0,0,${alphaDark})`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx + (rng() - 0.5) * r, cy - r * 0.7);
        ctx.lineTo(cx + r * 0.85, cy + (rng() - 0.5) * r * 0.5);
        ctx.lineTo(cx + (rng() - 0.5) * r * 0.6, cy + r * 0.8);
        ctx.lineTo(cx - r * 0.8, cy + (rng() - 0.5) * r * 0.6);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp crumpled crease lines
      for (let i = 0; i < 14; i++) {
        const x1 = rng() * SLIDE_WIDTH;
        const y1 = rng() * SLIDE_HEIGHT;
        const angle = rng() * Math.PI * 2;
        const len = 180 + rng() * 440;
        const x2 = x1 + Math.cos(angle) * len;
        const y2 = y1 + Math.sin(angle) * len;
        const mx = (x1 + x2) / 2 + (rng() - 0.5) * 60;
        const my = (y1 + y2) / 2 + (rng() - 0.5) * 60;

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(mx, my, x2, y2);
        ctx.strokeStyle = palette.isDark
          ? "rgba(255,255,255,0.05)"
          : "rgba(0,0,0,0.055)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x1 + 2, y1 + 2);
        ctx.quadraticCurveTo(mx + 2, my + 2, x2 + 2, y2 + 2);
        ctx.strokeStyle = palette.isDark
          ? "rgba(0,0,0,0.08)"
          : "rgba(255,255,255,0.18)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Subtle paper grain specks
      ctx.fillStyle = palette.isDark
        ? "rgba(255,255,255,0.035)"
        : "rgba(0,0,0,0.04)";
      for (let i = 0; i < 240; i++) {
        const gx = rng() * SLIDE_WIDTH;
        const gy = rng() * SLIDE_HEIGHT;
        ctx.fillRect(gx, gy, 2, 2);
      }
      ctx.restore();
      break;
    }

    case "halftone-burst": {
      ctx.save();
      const dotColor = palette.isDark
        ? "rgba(230, 211, 74, 0.22)"
        : palette.id === "grid-orange"
          ? "rgba(255, 90, 0, 0.16)"
          : "rgba(14, 14, 14, 0.12)";
      ctx.fillStyle = dotColor;

      // Top-left halftone cluster
      const drawCluster = (ox: number, oy: number, radius: number, step: number) => {
        for (let x = ox - radius; x <= ox + radius; x += step) {
          for (let y = oy - radius; y <= oy + radius; y += step) {
            const dist = Math.hypot(x - ox, y - oy);
            if (dist < radius) {
              const dotR = Math.max(1.2, (1 - dist / radius) * 7.5);
              ctx.beginPath();
              ctx.arc(x, y, dotR, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      };

      drawCluster(SLIDE_WIDTH - 40, 140, 240, 28);
      drawCluster(60, SLIDE_HEIGHT - 160, 210, 28);

      // Crisp zigzag corner accent marks (signature cobalt-burst detail)
      const drawZigzag = (zx: number, zy: number, segs: number, amp: number, len: number, color: string) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 0; i <= segs; i++) {
          const px = zx + i * len;
          const py = zy + (i % 2 === 0 ? -amp : amp);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      };

      const zigColor = palette.isDark
        ? "rgba(255, 255, 255, 0.35)"
        : "rgba(14, 14, 14, 0.2)";
      drawZigzag(76, SLIDE_HEIGHT - 220, 5, 11, 20, zigColor);
      drawZigzag(SLIDE_WIDTH - 210, 210, 5, 10, 18, palette.motifColor);
      ctx.restore();
      break;
    }

    case "dot-grid":
    default: {
      ctx.save();
      ctx.fillStyle = palette.grid;
      const step = 48;
      for (let x = 32; x < SLIDE_WIDTH; x += step) {
        for (let y = 32; y < SLIDE_HEIGHT; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    }
  }

  // Optional neon corner leaf/blob accent (signature neon-tips look)
  if (palette.accentCornerBlob) {
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(SLIDE_WIDTH, 0);
    ctx.lineTo(SLIDE_WIDTH, 220);
    ctx.bezierCurveTo(SLIDE_WIDTH - 40, 140, SLIDE_WIDTH - 190, 120, SLIDE_WIDTH - 240, 0);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, SLIDE_HEIGHT);
    ctx.lineTo(0, SLIDE_HEIGHT - 160);
    ctx.bezierCurveTo(90, SLIDE_HEIGHT - 120, 140, SLIDE_HEIGHT - 40, 220, SLIDE_HEIGHT);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/* ============================================================================
 * DECORATIVE MOTIFS (5 distinct Canva-inspired elements + clean)
 * ============================================================================ */

function drawStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  fillColor: string,
  strokeColor?: string
) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawHandDrawnArrow(
  ctx: CanvasRenderingContext2D,
  color: string,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  lineWidth = 6
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();

  const angle = Math.atan2(y2 - cy, x2 - cx);
  const headLen = 22;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - 0.52), y2 - headLen * Math.sin(angle - 0.52));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle + 0.52), y2 - headLen * Math.sin(angle + 0.52));
  ctx.stroke();
  ctx.restore();
}

function drawLoopArrow(
  ctx: CanvasRenderingContext2D,
  color: string,
  startX: number,
  startY: number
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Smooth playful loop curving toward bottom-right swipe cue
  ctx.beginPath();
  ctx.moveTo(startX - 180, startY - 12);
  ctx.bezierCurveTo(
    startX - 80,
    startY - 68,
    startX - 40,
    startY + 46,
    startX - 96,
    startY + 34
  );
  ctx.bezierCurveTo(
    startX - 130,
    startY + 24,
    startX - 88,
    startY - 46,
    startX,
    startY + 4
  );
  ctx.stroke();

  // Arrowhead pointing right
  ctx.beginPath();
  ctx.moveTo(startX, startY + 4);
  ctx.lineTo(startX - 24, startY - 14);
  ctx.moveTo(startX, startY + 4);
  ctx.lineTo(startX - 20, startY + 24);
  ctx.stroke();
  ctx.restore();
}

function drawCircleArrowButton(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  palette: CarouselPaletteDef
) {
  ctx.save();
  // Crisp outer black/contrast ring + accent fill (iconic Grid Orange look)
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = palette.isDark ? "#FFFFFF" : "#0E0E0E";
  ctx.stroke();

  // Inner bold arrow →
  const arrowColor = palette.accentTextOnFill;
  ctx.strokeStyle = arrowColor;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const span = radius * 0.44;
  ctx.beginPath();
  ctx.moveTo(cx - span, cy);
  ctx.lineTo(cx + span, cy);
  ctx.moveTo(cx + span * 0.22, cy - span * 0.62);
  ctx.lineTo(cx + span, cy);
  ctx.lineTo(cx + span * 0.22, cy + span * 0.62);
  ctx.stroke();
  ctx.restore();
}

function drawNotebookStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.save();
  // Soft drop shadow for paper lift
  ctx.shadowColor = "rgba(0, 0, 0, 0.16)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;

  // Torn top edge polygon
  ctx.beginPath();
  ctx.moveTo(x, y + 10);
  const teeth = 18;
  const toothW = w / teeth;
  for (let i = 0; i < teeth; i++) {
    const tx = x + i * toothW;
    const peakY = i % 2 === 0 ? y - 4 : y + 10;
    ctx.lineTo(tx + toothW / 2, peakY);
    ctx.lineTo(tx + toothW, y + 8);
  }
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();

  ctx.fillStyle = "#FFFDF4";
  ctx.fill();
  ctx.restore();

  // Border outline
  ctx.save();
  ctx.strokeStyle = "#0E0E0E";
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y + 10, w, h - 10);

  // Horizontal lined notebook rules
  ctx.strokeStyle = "rgba(59, 130, 246, 0.22)";
  ctx.lineWidth = 1.5;
  for (let ly = y + 54; ly < y + h - 20; ly += 42) {
    ctx.beginPath();
    ctx.moveTo(x + 28, ly);
    ctx.lineTo(x + w - 28, ly);
    ctx.stroke();
  }

  // Red notebook margin line
  ctx.strokeStyle = "rgba(239, 68, 68, 0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 56, y + 12);
  ctx.lineTo(x + 56, y + h - 4);
  ctx.stroke();

  // Simple metallic paperclip hint at top-right
  const pcx = x + w - 72;
  const pcy = y - 16;
  ctx.strokeStyle = "#1F2937";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.roundRect(pcx, pcy, 24, 62, 12);
  ctx.stroke();
  ctx.strokeStyle = "#9CA3AF";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pcx + 5, pcy + 10, 14, 42, 7);
  ctx.stroke();
  ctx.restore();
}

function drawSlideMotifBehindHeadline(
  ctx: CanvasRenderingContext2D,
  motif: CarouselMotifId,
  palette: CarouselPaletteDef,
  isCover: boolean
) {
  if (motif === "starburst") {
    drawStarburst(
      ctx,
      isCover ? SLIDE_WIDTH - 190 : SLIDE_WIDTH - 150,
      isCover ? 340 : 280,
      isCover ? 118 : 88,
      isCover ? 66 : 50,
      12,
      palette.accent,
      palette.id === "grid-orange" || palette.id === "crumpled-yellow"
        ? "#0E0E0E"
        : undefined
    );
  }
}

function drawSlideMotifFooter(
  ctx: CanvasRenderingContext2D,
  motif: CarouselMotifId,
  palette: CarouselPaletteDef,
  isLast: boolean,
  hideFooter: boolean
) {
  if (motif === "clean" || hideFooter) return;
  const footerY = SLIDE_HEIGHT - 96;

  if (motif === "hand-arrow" && !isLast) {
    drawHandDrawnArrow(
      ctx,
      palette.motifColor,
      SLIDE_WIDTH - 340,
      footerY - 82,
      SLIDE_WIDTH - 245,
      footerY - 122,
      SLIDE_WIDTH - 140,
      footerY - 58,
      6
    );
  } else if (motif === "loop-arrow" && !isLast) {
    drawLoopArrow(ctx, palette.motifColor, SLIDE_WIDTH - 120, footerY - 94);
  } else if (motif === "circle-arrow") {
    drawCircleArrowButton(ctx, SLIDE_WIDTH - 120, footerY - 6, 42, palette);
  } else if (motif === "notebook-strip" && !isLast) {
    drawHandDrawnArrow(
      ctx,
      palette.motifColor,
      SLIDE_WIDTH - 310,
      footerY - 68,
      SLIDE_WIDTH - 220,
      footerY - 102,
      SLIDE_WIDTH - 132,
      footerY - 52,
      5.5
    );
  }
}

/* ============================================================================
 * DUAL-TONE HEADLINE RENDERER
 * Highlights the final word in `palette.headlineAccent` (bold italic pop!)
 * for poster-bold & vertical-bar microblog templates.
 * ============================================================================ */

interface StyledWord {
  text: string;
  accent: boolean;
}

function drawStyledHeadline(
  ctx: CanvasRenderingContext2D,
  rawHeadline: string,
  x: number,
  startY: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  maxLines: number,
  palette: CarouselPaletteDef,
  uppercase: boolean,
  enableDualTone: boolean
): number {
  const cleanText = (uppercase ? rawHeadline.toUpperCase() : rawHeadline).trim();
  if (!cleanText) return startY;

  const makeFont = (accent: boolean) => {
    const italic = accent && palette.headlineAccentItalic ? "italic " : "";
    const weight = palette.displayFont.includes("Anton") ? "400" : "900";
    return `${italic}${weight} ${fontSize}px ${palette.displayFont}`;
  };

  const rawWords = cleanText.split(/\s+/);
  const accentIdx =
    enableDualTone && rawWords.length >= 2 ? rawWords.length - 1 : -1;

  const styledWords: StyledWord[] = rawWords.flatMap((w, idx) => {
    const isAccent = idx === accentIdx;
    ctx.font = makeFont(isAccent);
    const parts = splitLongToken(ctx, w, maxWidth);
    return parts.map((p) => ({ text: p, accent: isAccent }));
  });

  // Word-wrap while preserving accent flags
  const lines: StyledWord[][] = [];
  let currentLine: StyledWord[] = [];
  let currentW = 0;

  for (let i = 0; i < styledWords.length; i++) {
    const sw = styledWords[i];
    ctx.font = makeFont(sw.accent);
    const spaceW = currentLine.length > 0 ? ctx.measureText(" ").width : 0;
    const wordW = ctx.measureText(sw.text).width;

    if (currentLine.length > 0 && currentW + spaceW + wordW > maxWidth) {
      lines.push(currentLine);
      if (lines.length >= maxLines) {
        // Append ellipsis to last word on truncated final line, re-measuring to stay within maxWidth
        const lastLine = lines[lines.length - 1];
        const prefixW = lastLine.slice(0, -1).reduce((acc, item, idx) => {
          ctx.font = makeFont(item.accent);
          return acc + ctx.measureText(item.text).width + (idx < lastLine.length - 1 ? ctx.measureText(" ").width : 0);
        }, 0);
        const lastWord = lastLine[lastLine.length - 1];
        ctx.font = makeFont(lastWord.accent);
        const base = lastWord.text.replace(/[.,;:!?]+$/, "");
        let trimmed = base;
        while (trimmed.length > 0 && prefixW + ctx.measureText(`${trimmed}…`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1).trimEnd();
        }
        lastWord.text = `${trimmed}…`;
        currentLine = [];
        break;
      }
      currentLine = [sw];
      currentW = wordW;
    } else {
      currentLine.push(sw);
      currentW += spaceW + wordW;
    }
  }
  if (currentLine.length > 0 && lines.length < maxLines) {
    lines.push(currentLine);
  }

  let cursorY = startY;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";

  for (const line of lines) {
    let cursorX = x;
    for (let i = 0; i < line.length; i++) {
      const sw = line[i];
      const useAccent = sw.accent && palette.headlineAccent !== palette.textPrimary;
      ctx.font = makeFont(sw.accent);
      ctx.fillStyle = useAccent ? palette.headlineAccent : palette.textPrimary;
      ctx.fillText(sw.text, cursorX, cursorY);
      const rendered = i < line.length - 1 ? `${sw.text} ` : sw.text;
      cursorX += ctx.measureText(rendered).width;
    }
    cursorY += lineHeight;
  }

  return cursorY;
}

/* ============================================================================
 * MAIN SLIDE RENDERER (1080×1350)
 * ============================================================================ */

export async function renderSlideToCanvas(
  canvas: HTMLCanvasElement,
  slide: CarouselSlide,
  options: SlideRenderOptions
): Promise<void> {
  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font readiness fails
    }
  }

  canvas.width = SLIDE_WIDTH;
  canvas.height = SLIDE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const mix = options.styleMix ?? getDefaultBrandMix(options.brand);
  const palette = CAROUSEL_PALETTES[mix.palette];
  const marginX = 80;
  const marginTop = 82;
  const marginBottom = 96;
  const contentWidth = SLIDE_WIDTH - marginX * 2;
  const isCover = options.slideIndex === 0;
  const isLast = options.slideIndex === options.totalSlides - 1;
  const scrimOpacity = Math.max(0, Math.min(0.5, options.scrimOpacity ?? 0));
  const handle = palette.defaultHandle[options.brand];

  // 1. Base Background
  ctx.clearRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);

  if (options.customBgDataUrl) {
    try {
      const bgImg = await loadImage(options.customBgDataUrl);
      const scale = Math.max(
        SLIDE_WIDTH / bgImg.width,
        SLIDE_HEIGHT / bgImg.height
      );
      const drawW = bgImg.width * scale;
      const drawH = bgImg.height * scale;
      const drawX = (SLIDE_WIDTH - drawW) / 2;
      const drawY = (SLIDE_HEIGHT - drawH) / 2;
      ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);

      if (scrimOpacity > 0) {
        ctx.fillStyle = palette.isDark
          ? `rgba(9, 11, 16, ${scrimOpacity})`
          : `rgba(255, 255, 255, ${scrimOpacity})`;
        ctx.fillRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);
      }
    } catch {
      drawBackgroundPattern(ctx, mix.pattern, palette, mix.seed);
    }
  } else {
    drawBackgroundPattern(ctx, mix.pattern, palette, mix.seed);
  }

  // 2. Top Progress Bar
  const progressY = marginTop;
  const progressH = 7;
  drawRoundedRect(ctx, marginX, progressY, contentWidth, progressH, 4);
  ctx.fillStyle = palette.trackBg;
  ctx.fill();

  const ratio =
    options.totalSlides > 0 ? (options.slideIndex + 1) / options.totalSlides : 1;
  const activeW = Math.max(28, contentWidth * ratio);
  drawRoundedRect(ctx, marginX, progressY, activeW, progressH, 4);
  ctx.fillStyle =
    palette.id === "neon-tips" ? "#0E0E0E" : palette.accent;
  ctx.fill();

  // 3. Top Header Row: Tag Pill + Slide Counter
  const headerY = progressY + 32;
  const rawTagText = (() => {
    if (palette.useTipNumberTag && !isCover && !isLast) {
      return `TIP ${padTwo(options.slideIndex)}`;
    }
    return (
      slide.tag ||
      (isCover
        ? `${options.brand.toUpperCase()} DROP`
        : isLast
          ? "SAVE THIS"
          : options.brand.toUpperCase())
    ).toUpperCase();
  })();

  ctx.font = `800 22px ${palette.bodyFont}`;
  const tagPadX = 24;
  const tagH = 46;
  const maxTagW = contentWidth - 180;
  const tagText = truncateSingleLine(ctx, rawTagText, maxTagW - tagPadX * 2);
  const tagMetrics = ctx.measureText(tagText);
  const tagW = Math.min(maxTagW, tagMetrics.width + tagPadX * 2);

  drawRoundedRect(ctx, marginX, headerY, tagW, tagH, 23);
  ctx.fillStyle = palette.pillBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.pillBorder;
  ctx.stroke();

  ctx.fillStyle = palette.pillText;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(tagText, marginX + tagPadX, headerY + tagH / 2 + 1);

  // Slide counter (01 / 06)
  const counterText = `${padTwo(options.slideIndex + 1)} / ${padTwo(
    options.totalSlides
  )}`;
  ctx.font = `700 24px ${palette.bodyFont}`;
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = "right";
  ctx.fillText(counterText, SLIDE_WIDTH - marginX, headerY + tagH / 2 + 1);

  // 4. Decorative motif tucked behind headline (e.g., Cobalt Burst starburst)
  if (!options.customBgDataUrl) {
    drawSlideMotifBehindHeadline(ctx, mix.motif, palette, isCover);
  }

  // 5. Layout Branch
  const bodyTop = headerY + tagH + 48;
  const footerReserved = options.hideFooter ? marginBottom : marginBottom + 88;
  const areaBottom = SLIDE_HEIGHT - footerReserved;

  const isPoster = mix.layout === "poster-bold";
  const isVerticalBar = mix.layout === "vertical-bar";

  if (isPoster || isVerticalBar) {
    let cursorY = isCover ? bodyTop + 26 : bodyTop + 14;

    // Optional giant bold hero count (06) on Cover for Neon Tips
    if (isCover && palette.showHeroCount) {
      const heroNum = padTwo(options.totalSlides);
      ctx.save();
      ctx.font = `400 184px ${palette.displayFont}`;
      ctx.fillStyle = "#0E0E0E";
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillText(heroNum, marginX, cursorY - 22);

      // Lime underline highlight swatch under the hero number
      const numW = ctx.measureText(heroNum).width;
      ctx.fillStyle = palette.accent;
      ctx.fillRect(marginX, cursorY + 144, Math.min(numW, 240), 18);

      // Small label beside hero number
      ctx.font = `800 26px ${palette.bodyFont}`;
      ctx.fillStyle = palette.textMuted;
      ctx.fillText("TIPS TO", marginX + numW + 26, cursorY + 56);
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText("BOOKMARK NOW", marginX + numW + 26, cursorY + 92);
      ctx.restore();

      cursorY += 196;
    }

    // Headline (Giant bold condensed uppercase!)
    const headlineSize = isCover ? (palette.showHeroCount ? 84 : 106) : 84;
    const headlineLineH = isCover ? (palette.showHeroCount ? 92 : 112) : 92;
    cursorY = drawStyledHeadline(
      ctx,
      slide.headline || "",
      marginX,
      cursorY,
      contentWidth - (mix.motif === "starburst" ? (isCover ? 220 : 140) : 0),
      headlineSize,
      headlineLineH,
      isCover ? 4 : 3,
      palette,
      true,
      true
    );

    // Optional Subhead
    if (slide.subhead && slide.subhead.trim()) {
      cursorY += 22;
      ctx.font = `700 32px ${palette.bodyFont}`;
      ctx.fillStyle =
        palette.id === "grid-orange"
          ? "#FF5A00"
          : palette.id === "cobalt-burst"
            ? "#E6D34A"
            : palette.id === "neon-tips"
              ? "#4B6F00"
              : palette.textSecondary;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      const subLines = wrapTextLines(ctx, slide.subhead.trim(), contentWidth, 2);
      for (const line of subLines) {
        ctx.fillText(line, marginX, cursorY);
        cursorY += 44;
      }
    }

    // Divider or notebook-strip container for body copy
    const effectiveMetaChip =
      slide.metaChip?.trim() ||
      (options.brand === "webhurry" ? "On-Device · Free" : "");

    const bodyStartY = cursorY + 34;
    const chipSpace = effectiveMetaChip ? 104 : 32;
    const bodyMaxH = Math.max(150, areaBottom - bodyStartY - chipSpace);

    if (mix.motif === "notebook-strip" && (isCover || bodyMaxH >= 200)) {
      // Torn lined-notebook paper panel + paperclip hint!
      const stripH = Math.min(360, Math.max(0, areaBottom - bodyStartY - chipSpace - 16));
      if (stripH >= 120) {
        drawNotebookStrip(ctx, marginX, bodyStartY, contentWidth, stripH);

        if (slide.body && slide.body.trim()) {
          ctx.save();
          ctx.font = `600 31px ${palette.bodyFont}`;
          ctx.fillStyle = "#18181B";
          ctx.textBaseline = "top";
          ctx.textAlign = "left";
          const bodyLines = wrapTextLines(
            ctx,
            slide.body.trim(),
            contentWidth - 130,
            Math.max(2, Math.floor((stripH - 64) / 44))
          );
          let ly = bodyStartY + 40;
          for (const line of bodyLines) {
            if (line === "") ly += 18;
            else {
              ctx.fillText(line, marginX + 82, ly);
              ly += 44;
            }
          }
          ctx.restore();
        }
      }
    } else if (isVerticalBar && !isCover) {
      // Signature Wavy Lime inner-slide layout: crisp thick left vertical bar
      const barW = 12;
      const barColor = palette.id === "wavy-lime" ? "#FFFFFF" : palette.accent;
      ctx.fillStyle = barColor;
      drawRoundedRect(ctx, marginX, bodyStartY, barW, Math.min(340, bodyMaxH), 6);
      ctx.fill();

      if (slide.body && slide.body.trim()) {
        ctx.font = `600 34px ${palette.bodyFont}`;
        ctx.fillStyle = palette.textPrimary;
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        const bodyLines = wrapTextLines(
          ctx,
          slide.body.trim(),
          contentWidth - 52,
          Math.max(2, Math.floor(bodyMaxH / 48))
        );
        let ly = bodyStartY + 4;
        for (const line of bodyLines) {
          if (line === "") ly += 20;
          else {
            ctx.fillText(line, marginX + 42, ly);
            ly += 48;
          }
        }
      }
    } else {
      // Clean editorial poster divider + bold body copy
      ctx.fillStyle = palette.divider;
      ctx.fillRect(marginX, bodyStartY, 120, 6);

      if (slide.body && slide.body.trim()) {
        ctx.font = `500 33px ${palette.bodyFont}`;
        ctx.fillStyle = palette.textSecondary;
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        const bodyLines = wrapTextLines(
          ctx,
          slide.body.trim(),
          contentWidth,
          Math.max(2, Math.floor((bodyMaxH - 28) / 48))
        );
        let ly = bodyStartY + 34;
        for (const line of bodyLines) {
          if (line === "") ly += 20;
          else {
            ctx.fillText(line, marginX, ly);
            ly += 48;
          }
        }
      }
    }

    // Meta chip pinned above footer
    if (effectiveMetaChip) {
      ctx.font = `700 24px ${palette.bodyFont}`;
      const chipPadX = 24;
      const chipH = 52;
      const chipText = truncateSingleLine(
        ctx,
        effectiveMetaChip,
        contentWidth - chipPadX * 2
      );
      const chipMetrics = ctx.measureText(chipText);
      const chipW = Math.min(contentWidth, chipMetrics.width + chipPadX * 2);
      const chipY = areaBottom - chipH - 12;

      drawRoundedRect(ctx, marginX, chipY, chipW, chipH, 14);
      ctx.fillStyle = palette.chipBg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.chipBorder;
      ctx.stroke();

      ctx.fillStyle = palette.chipText;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(chipText, marginX + chipPadX, chipY + chipH / 2 + 1);
    }
  } else {
    /* -------------------- CLEAN-CARD LAYOUT (Devengers Dark / Webhurry Paper / Custom BG) -------------------- */
    const cardTop = bodyTop;
    const cardBottom = areaBottom;
    const cardH = Math.max(460, cardBottom - cardTop);

    ctx.save();
    if (!palette.isDark) {
      ctx.shadowColor = "rgba(15, 23, 42, 0.08)";
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 14;
    }
    ctx.fillStyle = options.customBgDataUrl
      ? palette.isDark
        ? "rgba(17, 22, 34, 0.8)"
        : "rgba(255, 255, 255, 0.9)"
      : palette.cardBg;
    drawRoundedRect(ctx, marginX, cardTop, contentWidth, cardH, 32);
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = palette.id === "devengers-dark" || palette.id === "webhurry-paper" ? 2 : 3;
    ctx.strokeStyle = palette.cardBorder;
    drawRoundedRect(ctx, marginX, cardTop, contentWidth, cardH, 32);
    ctx.stroke();

    // Accent bar inside card
    drawRoundedRect(ctx, marginX + 56, cardTop + 48, 72, 7, 4);
    ctx.fillStyle = palette.accent;
    ctx.fill();

    const innerX = marginX + 56;
    const innerW = contentWidth - 112;
    let cursorY = cardTop + 92;

    const headlineSize = isCover ? 66 : 56;
    const headlineLineH = isCover ? 78 : 68;
    const isCondensed = palette.displayFont.includes("Anton");

    cursorY = drawStyledHeadline(
      ctx,
      slide.headline || "",
      innerX,
      cursorY,
      innerW,
      isCondensed ? headlineSize + 10 : headlineSize,
      isCondensed ? headlineLineH + 6 : headlineLineH,
      4,
      palette,
      isCondensed,
      isCondensed
    );

    if (slide.subhead && slide.subhead.trim()) {
      cursorY += 20;
      ctx.font = `600 32px ${palette.bodyFont}`;
      ctx.fillStyle =
        palette.id === "neon-tips" ? "#4B6F00" : palette.accent;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      const subLines = wrapTextLines(ctx, slide.subhead.trim(), innerW, 2);
      for (const line of subLines) {
        ctx.fillText(line, innerX, cursorY);
        cursorY += 42;
      }
    }

    cursorY += 28;
    ctx.fillStyle = palette.divider;
    ctx.fillRect(innerX, cursorY, innerW, 2);
    cursorY += 32;

    const effectiveMetaChip =
      slide.metaChip?.trim() ||
      (options.brand === "webhurry" ? "On-Device · Free" : "");

    if (slide.body && slide.body.trim()) {
      ctx.font = `400 32px ${palette.bodyFont}`;
      ctx.fillStyle = palette.textSecondary;
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      const remainingForBody = Math.max(
        120,
        cardBottom - cursorY - (effectiveMetaChip ? 136 : 64)
      );
      const maxBodyLines = Math.max(2, Math.floor(remainingForBody / 46));
      const bodyLines = wrapTextLines(
        ctx,
        slide.body.trim(),
        innerW,
        Math.min(7, maxBodyLines)
      );
      for (const line of bodyLines) {
        if (line === "") cursorY += 20;
        else {
          ctx.fillText(line, innerX, cursorY);
          cursorY += 46;
        }
      }
    }

    if (effectiveMetaChip) {
      ctx.font = `700 24px ${palette.bodyFont}`;
      const chipPadX = 24;
      const chipH = 52;
      const chipText = truncateSingleLine(
        ctx,
        effectiveMetaChip,
        innerW - chipPadX * 2
      );
      const chipMetrics = ctx.measureText(chipText);
      const chipW = Math.min(innerW, chipMetrics.width + chipPadX * 2);
      const chipY = cardBottom - chipH - 48;

      drawRoundedRect(ctx, innerX, chipY, chipW, chipH, 14);
      ctx.fillStyle = palette.chipBg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.chipBorder;
      ctx.stroke();

      ctx.fillStyle = palette.chipText;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(chipText, innerX + chipPadX, chipY + chipH / 2 + 1);
    }
  }

  // 6. Decorative footer motif (arrows / circle button)
  if (!options.customBgDataUrl) {
    drawSlideMotifFooter(ctx, mix.motif, palette, isLast, Boolean(options.hideFooter));
  }

  // 7. Footer
  if (!options.hideFooter) {
    const footerY = SLIDE_HEIGHT - marginBottom;
    ctx.textBaseline = "middle";

    // Handle on left
    ctx.font = `700 26px ${palette.bodyFont}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = "left";
    ctx.fillText(handle, marginX, footerY);

    // Swipe cue on right (skip text cue when circle-arrow button occupies corner)
    if (mix.motif !== "circle-arrow" || options.customBgDataUrl) {
      const cue = getSwipeCue(
        slide,
        options.slideIndex,
        options.totalSlides,
        options.platform
      );

      if (palette.id === "neon-tips") {
        // Signature crisp black pill footer button for Neon Tips
        ctx.font = `800 22px ${palette.bodyFont}`;
        const pillText = isLast ? cue.toUpperCase() : `${cue.toUpperCase()} →`;
        const tw = ctx.measureText(pillText).width;
        const pw = tw + 44;
        const ph = 48;
        drawRoundedRect(ctx, SLIDE_WIDTH - marginX - pw, footerY - ph / 2, pw, ph, 24);
        ctx.fillStyle = "#0E0E0E";
        ctx.fill();
        ctx.fillStyle = "#C6FF00";
        ctx.textAlign = "center";
        ctx.fillText(pillText, SLIDE_WIDTH - marginX - pw / 2, footerY + 1);
      } else {
        ctx.font = `700 24px ${palette.bodyFont}`;
        ctx.fillStyle =
          palette.id === "wavy-lime" ? "#121212" : palette.accent;
        ctx.textAlign = "right";
        const cueLabel =
          isLast || cue.includes("→") ? cue : `${cue} →`;
        ctx.fillText(cueLabel, SLIDE_WIDTH - marginX, footerY);
      }
    }
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas export failed"));
      },
      "image/png",
      1
    );
  });
}

export async function downloadSingleSlidePng(
  slide: CarouselSlide,
  options: SlideRenderOptions,
  filename?: string
): Promise<void> {
  const canvas = document.createElement("canvas");
  await renderSlideToCanvas(canvas, slide, options);
  const blob = await canvasToBlob(canvas);
  const name =
    filename ||
    `${options.brand}-slide-${padTwo(options.slideIndex + 1)}.png`;
  triggerDownload(blob, name);
}

export async function exportSlidesAsPdf(
  slides: CarouselSlide[],
  options: Omit<SlideRenderOptions, "slideIndex" | "totalSlides">,
  filename?: string
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: [SLIDE_WIDTH, SLIDE_HEIGHT],
    compress: true,
  });

  const canvas = document.createElement("canvas");
  for (let i = 0; i < slides.length; i++) {
    await renderSlideToCanvas(canvas, slides[i], {
      ...options,
      platform: "linkedin",
      slideIndex: i,
      totalSlides: slides.length,
    });
    const dataUrl = canvas.toDataURL("image/png", 1);
    if (i > 0) pdf.addPage([SLIDE_WIDTH, SLIDE_HEIGHT], "portrait");
    pdf.addImage(
      dataUrl,
      "PNG",
      0,
      0,
      SLIDE_WIDTH,
      SLIDE_HEIGHT,
      undefined,
      "FAST"
    );
  }

  pdf.save(filename || `${options.brand}-carousel-linkedin.pdf`);
}

export async function exportSlidesAsZip(
  slides: CarouselSlide[],
  options: Omit<SlideRenderOptions, "slideIndex" | "totalSlides">,
  filename?: string
): Promise<void> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const canvas = document.createElement("canvas");

  for (let i = 0; i < slides.length; i++) {
    await renderSlideToCanvas(canvas, slides[i], {
      ...options,
      slideIndex: i,
      totalSlides: slides.length,
    });
    const blob = await canvasToBlob(canvas);
    zip.file(`${options.brand}-slide-${padTwo(i + 1)}.png`, blob);
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  const suffix = options.platform === "x" ? "x-top4" : "ig";
  triggerDownload(
    zipBlob,
    filename || `${options.brand}-carousel-${suffix}.zip`
  );
}
