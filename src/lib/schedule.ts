import { sanitizeExternalUrl } from "@/lib/url";
import type { ChannelId } from "@/lib/types";

export type ScheduleMode = "auto" | "one_tap";

export interface ViralIstScheduleEntry {
  channel: ChannelId;
  timeIst: string;
  label: string;
  mode: ScheduleMode;
  rationale: string;
  actionHint: string;
  targetUrl?: string;
}

export const VIRAL_IST_SCHEDULE: ViralIstScheduleEntry[] = [
  {
    channel: "linkedin_devengers",
    timeIst: "8:30 AM IST",
    label: "LinkedIn — Devengers",
    mode: "one_tap",
    rationale: "Morning college/commute LinkedIn peak (Tue–Thu strongest)",
    actionHint: "1-Tap Copy + Open Devengers Page",
    targetUrl: "https://www.linkedin.com/company/officialdevengers/",
  },
  {
    channel: "linkedin_webhurry",
    timeIst: "9:00 AM IST",
    label: "LinkedIn — Webhurry",
    mode: "one_tap",
    rationale: "Staggered 30m after Devengers to avoid cannibalizing reach",
    actionHint: "1-Tap Copy + Open Webhurry Page",
    targetUrl: "https://www.linkedin.com/company/officialwebhurry/",
  },
  {
    channel: "whatsapp_devengers",
    timeIst: "9:00 AM IST",
    label: "WhatsApp — Devengers",
    mode: "one_tap",
    rationale: "Text-only morning opportunity drop",
    actionHint: "Text Only · Open Devengers Channel",
    targetUrl: "https://whatsapp.com/channel/0029Vb8m2ZzHAdNWqpVR9A25",
  },
  {
    channel: "instagram_devengers",
    timeIst: "12:30 PM IST",
    label: "Instagram — Devengers",
    mode: "auto",
    rationale: "Midday lunch/break carousel scroll",
    actionHint: "Auto via Graph API / Carousel Studio",
  },
  {
    channel: "instagram_webhurry",
    timeIst: "1:00 PM IST",
    label: "Instagram — Webhurry",
    mode: "auto",
    rationale: "Staggered midday tool carousel",
    actionHint: "Auto via Graph API / Carousel Studio",
  },
  {
    channel: "youtube_devengers",
    timeIst: "5:30 PM IST",
    label: "YouTube — Devengers Shorts",
    mode: "auto",
    rationale: "Auto-uploads ~1.5h before 6:30–9:30 PM IST Shorts peak so YouTube indexes in time",
    actionHint: "Auto-render & upload",
  },
  {
    channel: "x_personal",
    timeIst: "8:30 PM IST",
    label: "X — @devkishannishad",
    mode: "one_tap",
    rationale: "Text + links ONLY (no carousel) during peak evening tech X hours",
    actionHint: "Text + Links Only",
    targetUrl: "https://x.com/devkishannishad",
  },
];

export const SCHEDULE_BY_CHANNEL: Record<ChannelId, ViralIstScheduleEntry> =
  Object.fromEntries(
    VIRAL_IST_SCHEDULE.map((entry) => [entry.channel, entry])
  ) as Record<ChannelId, ViralIstScheduleEntry>;

function sanitizeLinkedInSlug(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || "").trim();
  if (/^[a-zA-Z0-9-]+$/.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

export function getLinkedInCompanyUrl(brand: "devengers" | "webhurry"): string {
  const configured =
    brand === "devengers"
      ? process.env.NEXT_PUBLIC_LINKEDIN_DEVENGERS_ORG_ID
      : process.env.NEXT_PUBLIC_LINKEDIN_WEBHURRY_ORG_ID;
  const fallback = brand === "devengers" ? "officialdevengers" : "officialwebhurry";
  const slug = sanitizeLinkedInSlug(configured, fallback);
  return (
    sanitizeExternalUrl(`https://www.linkedin.com/company/${slug}/`) ||
    `https://www.linkedin.com/company/${fallback}/`
  );
}

const X_MAX_CHARS = 280;

export function buildXIntentUrl(
  content: string,
  links?: { label: string; url: string }[]
): string {
  const raw = (content || "").trim();

  // Identify the primary safe link to preserve intact during truncation.
  const firstProvidedLink = links
    ?.map((l) => sanitizeExternalUrl(l.url))
    .find((u): u is string => Boolean(u));
  const matchedUrl = raw.match(/https?:\/\/[^\s)]+/)?.[0];
  const primaryLink = firstProvidedLink || sanitizeExternalUrl(matchedUrl);

  let tweetText = raw;

  if (tweetText.length > X_MAX_CHARS) {
    if (primaryLink && primaryLink.length < X_MAX_CHARS - 10) {
      // Remove duplicate occurrence of the primary link from body before truncating.
      const bodyWithoutLink = raw
        .replace(primaryLink, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      const suffix = `\n\n${primaryLink}`;
      const budget = X_MAX_CHARS - suffix.length - 1; // 1 char for ellipsis
      const truncatedBody = bodyWithoutLink.slice(0, Math.max(0, budget)).trimEnd();
      tweetText = truncatedBody ? `${truncatedBody}…${suffix}` : primaryLink;
    } else {
      tweetText = `${raw.slice(0, X_MAX_CHARS - 1).trimEnd()}…`;
    }
  } else if (primaryLink && !tweetText.includes(primaryLink)) {
    const suffix = `\n\n${primaryLink}`;
    if (tweetText.length + suffix.length <= X_MAX_CHARS) {
      tweetText = `${tweetText}${suffix}`;
    } else {
      const budget = X_MAX_CHARS - suffix.length - 1;
      const truncatedBody = tweetText.slice(0, Math.max(0, budget)).trimEnd();
      tweetText = truncatedBody ? `${truncatedBody}…${suffix}` : primaryLink;
    }
  }

  return (
    sanitizeExternalUrl(
      `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}`
    ) || "https://x.com/intent/tweet"
  );
}

export const WHATSAPP_CHANNEL_URL =
  "https://whatsapp.com/channel/0029Vb8m2ZzHAdNWqpVR9A25";

export const WHATSAPP_SPLIT_MARKER = "===WHATSAPP_EVENTS===";

export function splitWhatsAppDigest(content: string): {
  jobsMessage: string;
  eventsMessage: string | null;
} {
  const raw = (content || "").trim();
  if (!raw.includes(WHATSAPP_SPLIT_MARKER)) {
    return { jobsMessage: raw, eventsMessage: null };
  }
  const [jobsPart, ...rest] = raw.split(WHATSAPP_SPLIT_MARKER);
  const eventsPart = rest.join("\n").trim();
  return {
    jobsMessage: (jobsPart || "").trim(),
    eventsMessage: eventsPart || null,
  };
}

export function buildWhatsAppShareUrl(_content: string): string {
  return (
    sanitizeExternalUrl(WHATSAPP_CHANNEL_URL) ||
    "https://whatsapp.com/channel/0029Vb8m2ZzHAdNWqpVR9A25"
  );
}
