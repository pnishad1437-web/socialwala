import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

const WEBHURRY_THEMES = [
  { bg: "#141517", accent: "#D9F05A", chipBg: "#262930", chipText: "#D9F05A", ink: "#FFFFFF", muted: "#B8BDC7" },
  { bg: "#FFF7E6", accent: "#FF5A00", chipBg: "#141517", chipText: "#FFFFFF", ink: "#141517", muted: "#4A4A4A" },
  { bg: "#0F2942", accent: "#38BDF8", chipBg: "#1A3E61", chipText: "#38BDF8", ink: "#FFFFFF", muted: "#CBD5E1" },
  { bg: "#C1EA08", accent: "#141517", chipBg: "#141517", chipText: "#C1EA08", ink: "#141517", muted: "#26292E" },
  { bg: "#1E1B4B", accent: "#C7BEFA", chipBg: "#312E81", chipText: "#FFFFFF", ink: "#FFFFFF", muted: "#C7D2FE" },
];

const DEVENGERS_THEMES = [
  { bg: "#141517", accent: "#D9F05A", chipBg: "#252830", chipText: "#D9F05A", ink: "#FFFFFF", muted: "#B8BDC7" },
  { bg: "#1D4ED8", accent: "#FDE047", chipBg: "#141517", chipText: "#FDE047", ink: "#FFFFFF", muted: "#DBEAFE" },
  { bg: "#F4F5F2", accent: "#141517", chipBg: "#D9F05A", chipText: "#141517", ink: "#141517", muted: "#4B5563" },
];

function cleanParam(value: string | null, fallback: string, maxLen: number): string {
  const cleaned = (value || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const brand = sp.get("brand")?.toLowerCase() === "devengers" ? "devengers" : "webhurry";
  const dayRaw = Number(sp.get("day") || "1");
  const day = Number.isFinite(dayRaw) && dayRaw > 0 ? Math.min(9999, Math.floor(dayRaw)) : 1;

  const isWebhurry = brand === "webhurry";
  const themes = isWebhurry ? WEBHURRY_THEMES : DEVENGERS_THEMES;
  const theme = themes[(day - 1) % themes.length];

  const slideRaw = Number(sp.get("slide") || "0");
  const totalRaw = Number(sp.get("total") || "0");
  const isCarouselSlide =
    Number.isFinite(slideRaw) &&
    Number.isFinite(totalRaw) &&
    slideRaw >= 1 &&
    totalRaw >= 2 &&
    slideRaw <= totalRaw;
  const slideBadge = isCarouselSlide
    ? `${String(Math.floor(slideRaw)).padStart(2, "0")} / ${String(Math.floor(totalRaw)).padStart(2, "0")}`
    : `DAY ${day}`;

  const tag = cleanParam(
    sp.get("tag"),
    isWebhurry ? "FREE ON-DEVICE TOOL" : "DAILY VERIFIED DROPS",
    36
  ).toUpperCase();

  const title = cleanParam(
    sp.get("title"),
    isWebhurry ? "Stop Uploading Private Files" : "Top Free Tech Opportunities",
    78
  );

  const sub = cleanParam(
    sp.get("sub"),
    isWebhurry
      ? "Runs 100% inside your browser. Zero uploads, zero sign-up, instant results."
      : "Fresh jobs, internships & hackathons — verified free with direct apply links.",
    160
  );

  const footerLeft = isWebhurry ? "webhurry.com" : "devengers.org";
  const footerRight = isCarouselSlide
    ? slideRaw < totalRaw
      ? "SWIPE NEXT →"
      : "SAVE & APPLY · LINKS IN BIO"
    : isWebhurry
    ? "FREE · PRIVATE · NO SIGN-UP"
    : "APPLY BEFORE DEADLINES";

  const titleSize = title.length > 48 ? 72 : title.length > 30 ? 84 : 98;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: theme.bg,
          color: theme.ink,
          padding: "76px 72px",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Top Row */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              backgroundColor: theme.chipBg,
              color: theme.chipText,
              padding: "16px 30px",
              borderRadius: "999px",
              fontSize: 28,
              fontWeight: 800,
              letterSpacing: "1.5px",
            }}
          >
            {tag}
          </div>
          <div
            style={{
              display: "flex",
              color: theme.accent,
              fontSize: 34,
              fontWeight: 900,
              letterSpacing: "1px",
            }}
          >
            {slideBadge}
          </div>
        </div>

        {/* Accent Bar + Giant Title + Subtitle */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "32px",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              width: "120px",
              height: "14px",
              borderRadius: "999px",
              backgroundColor: theme.accent,
            }}
          />
          <div
            style={{
              display: "flex",
              fontSize: titleSize,
              fontWeight: 900,
              lineHeight: 1.04,
              letterSpacing: "-2px",
              color: theme.ink,
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 38,
              fontWeight: 500,
              lineHeight: 1.35,
              color: theme.muted,
            }}
          >
            {sub}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            borderTop: `3px solid ${theme.accent}`,
            paddingTop: "30px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 34,
              fontWeight: 900,
              color: theme.accent,
            }}
          >
            {footerLeft}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 24,
              fontWeight: 700,
              color: theme.muted,
              letterSpacing: "1px",
            }}
          >
            {footerRight}
          </div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
    }
  );
}
