import type { DailyBatch } from "@/lib/types";

export type VideoTheme = "cream" | "obsidian" | "chalkboard" | "blueprint";
export type VideoTrack = "opportunity" | "tool" | "repo";

export interface VideoScene {
  id: string;
  label: string;
  eyebrow: string;
  headline: string;
  body: string;
  chips?: string[];
  spokenLine: string;
  ttsText?: string;
  durationSeconds: number;
  bgImageDataUrl?: string;
  approved?: boolean;
}

export interface VideoProject {
  id: string;
  track: VideoTrack;
  theme: VideoTheme;
  scenes: VideoScene[];
  youtubeTitle: string;
  youtubeTags: string[];
  igCaption: string;
  brandHandle: string;
  urlBadge: string;
  musicEnabled?: boolean;
  sfxEnabled?: boolean;
  globalBgDataUrl?: string;
}

function compact(text: string | undefined | null, maxLen: number): string {
  const cleaned = (text || "").replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

const TRAILING_PREPOSITIONS = /\s+(at|for|of|in|with|to)$/i;

function shortTitle(text: string | undefined | null, maxLen: number): string {
  const cleaned = (text || "").replace(/\s+/g, " ").trim();
  let result = cleaned;
  if (cleaned.length > maxLen) {
    const cut = cleaned.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(" ");
    result = (lastSpace > 18 ? cut.slice(0, lastSpace) : cut).trimEnd();
  }
  // Strip dangling trailing prepositions
  while (TRAILING_PREPOSITIONS.test(result)) {
    result = result.replace(TRAILING_PREPOSITIONS, "").trimEnd();
  }
  return result;
}

function shortUrlLabel(url: string | undefined | null, fallback: string): string {
  if (!url) return fallback;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "");
    const combined = `${host}${path}`;
    return combined.length <= 36 ? combined : host;
  } catch {
    return fallback;
  }
}

function hostnameOf(url: string | undefined | null, fallback: string): string {
  if (!url) return fallback;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return fallback;
  }
}

export function getTotalDuration(project: Pick<VideoProject, "scenes">): number {
  return project.scenes.reduce((sum, s) => sum + Math.max(1, s.durationSeconds), 0);
}

export function buildVideoProjectFromBatch(
  batch: DailyBatch,
  track: VideoTrack = "opportunity"
): VideoProject {
  const job1 = batch.selectedJobs[0];
  const job2 = batch.selectedJobs[1];
  const event1 = batch.selectedEvents[0];
  const tool = batch.selectedWebhurryTool;
  const trend = batch.selectedTrend;
  const feature = batch.selectedDevengersFeature;

  const jobUrl = job1?.destinationUrl || "https://devengers.org/opportunities";
  const toolUrl = tool?.url || "https://webhurry.com";
  const trendUrl = trend?.url || "https://github.com/trending";
  const trendHost = hostnameOf(trendUrl, "github.com");

  if (track === "tool") {
    const toolName = compact(tool?.name || "Webhurry Utility", 42);
    const toolDesc = compact(
      tool?.description || "Fast browser utility that runs locally with zero uploads.",
      130
    );
    const toolCategory = compact(tool?.category || "Browser Tool", 22);

    const scenes: VideoScene[] = [
      {
        id: "scene-1",
        label: "Hook",
        eyebrow: "PRIVATE BROWSER TOOL",
        headline: shortTitle(`Stop uploading files for ${toolName}`, 52),
        body: "Most free sites send your file to a random server. This one runs right inside your tab.",
        chips: ["Zero Signup", "Runs Locally"],
        spokenLine: `Stop uploading sensitive files just to use ${toolName}. This runs straight in your browser.`,
        durationSeconds: 7,
      },
      {
        id: "scene-2",
        label: "Why",
        eyebrow: "THE CATCH",
        headline: "Free online tools are rarely free",
        body: "Rate limits, watermarks, login walls, and server storage on files you only needed to edit for ten seconds.",
        chips: ["No Login Wall", "No Watermark"],
        spokenLine: "Most free web utilities hit you with watermarks, login walls, or upload limits after one click.",
        durationSeconds: 7,
      },
      {
        id: "scene-3",
        label: "Tool",
        eyebrow: toolCategory.toUpperCase(),
        headline: toolName,
        body: toolDesc,
        chips: [toolCategory, "webhurry.com"],
        spokenLine: `Try ${toolName} on Webhurry. Open it, drop your input, get the output immediately.`,
        durationSeconds: 7,
      },
      {
        id: "scene-4",
        label: "Bonus",
        eyebrow: "ALSO LIVE TODAY",
        headline: shortTitle(job1?.title || event1?.title || feature.name, 52),
        body: compact(
          job1
            ? `${job1.organizer} · ${job1.location} · ${job1.jobType}`
            : event1
            ? `${event1.organizer} · ${event1.prizeDescription || event1.category}`
            : feature.tagline,
          120
        ),
        chips: ["devengers.org", job1?.jobType || "Live"],
        spokenLine: job1
          ? `And if you are applying this week, ${job1.organizer} is hiring for ${shortTitle(job1.title, 36)} on Devengers.`
          : `Check ${feature.name} on Devengers too while you are at it.`,
        durationSeconds: 8,
      },
      {
        id: "scene-5",
        label: "CTA",
        eyebrow: "BOOKMARK THIS",
        headline: "Save this link for your next build",
        body: `Open ${shortUrlLabel(toolUrl, "webhurry.com")} directly. No account needed.`,
        chips: ["webhurry.com", "devengers.org"],
        spokenLine: "Bookmark webhurry.com for fast private tools and follow Devengers for daily dev drops.",
        durationSeconds: 6,
      },
    ];

    const youtubeTitle = compact(`${toolName} — Free & Private in Your Browser`, 60);
    return {
      id: `video-${batch.id}-tool`,
      track: "tool",
      theme: "obsidian",
      scenes,
      youtubeTitle,
      youtubeTags: [
        "webhurry",
        "dev tools",
        "productivity",
        "browser tools",
        "developers india",
        "shorts",
      ],
      igCaption: [
        `Most free utility sites make you upload private files or create an account.`,
        `${toolName} runs right in your browser: ${toolUrl}`,
        job1 ? `Bonus live role: ${job1.title} at ${job1.organizer} (${jobUrl})` : "",
        `#webhurry #devengers #devtools #indiandevs #webdev`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      brandHandle: "@webhurry",
      urlBadge: "webhurry.com",
    };
  }

  if (track === "repo") {
    const trendTitle = compact(trend?.title || "Open source tool worth checking", 56);
    const scoreChip = trend?.score ? `${trend.score} pts` : "Trending";
    const sourceChip = trend?.source === "github_trending" ? "GitHub" : "Hacker News";

    const scenes: VideoScene[] = [
      {
        id: "scene-1",
        label: "Hook",
        eyebrow: `${sourceChip.toUpperCase()} PICK`,
        headline: "Devs are quietly starring this today",
        body: trendTitle,
        chips: [sourceChip, scoreChip],
        spokenLine: "Here's what it actually solves.",
        durationSeconds: 6,
      },
      {
        id: "scene-2",
        label: "What",
        eyebrow: "WHAT IT IS",
        headline: shortTitle(trendTitle, 52),
        body: `It's blowing up on ${trendHost} right now — worth a two-minute look.`,
        chips: [trendHost, "Free / Open"],
        spokenLine: `It's blowing up on ${trendHost} right now — worth a two-minute look.`,
        durationSeconds: 7,
      },
      {
        id: "scene-3",
        label: "Bonus",
        eyebrow: "BONUS TOOL",
        headline: shortTitle(tool?.name || "Webhurry Utility", 48),
        body: compact(
          tool?.description || "Quick browser utility worth keeping pinned next to your repo tab.",
          120
        ),
        chips: ["webhurry.com", tool?.category || "Utility"],
        spokenLine: `Bonus tab worth pinning today: ${tool?.name || "Webhurry"} runs right inside your browser.`,
        durationSeconds: 7,
      },
      {
        id: "scene-4",
        label: "Roles",
        eyebrow: "HIRING RIGHT NOW",
        headline: shortTitle(job1?.title || event1?.title || feature.name, 52),
        body: compact(
          job1
            ? `${job1.organizer} (${job1.location}) · plus ${job2 ? shortTitle(job2.title, 40) : "more live listings"}`
            : event1
            ? `${event1.organizer} · ${event1.prizeDescription || "Open registrations"}`
            : feature.tagline,
          126
        ),
        chips: ["devengers.org", job1?.jobType || "Verified"],
        spokenLine: job1
          ? `Meanwhile, ${job1.organizer} just listed ${shortTitle(job1.title, 34)}. Full apply link is live on Devengers.`
          : "Fresh roles and hackathons just went live on Devengers.",
        durationSeconds: 8,
      },
      {
        id: "scene-5",
        label: "CTA",
        eyebrow: "LINKS IN BIO",
        headline: "Save it before it leaves your feed",
        body: `Source: ${trendHost} · Roles: devengers.org · Tools: webhurry.com`,
        chips: ["devengers.org", "webhurry.com"],
        spokenLine: "Save this for your weekend build session. Links are on devengers.org and webhurry.com.",
        durationSeconds: 6,
      },
    ];

    const youtubeTitle = compact(`${shortTitle(trendTitle, 44)} | Dev Pick`, 60);
    return {
      id: `video-${batch.id}-repo`,
      track: "repo",
      theme: "obsidian",
      scenes,
      youtubeTitle,
      youtubeTags: [
        "open source",
        "github",
        "programming",
        "software engineering",
        "devengers",
        "shorts",
      ],
      igCaption: [
        `Today's builder pick (${sourceChip}, ${scoreChip}):`,
        `${trendTitle}\n${trendUrl}`,
        job1 ? `Live hiring link: ${job1.title} — ${jobUrl}` : "",
        `#opensource #github #devengers #developers #coding`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      brandHandle: "@devengers.org",
      urlBadge: "devengers.org",
    };
  }

  // Default track: "opportunity" (Editorial Cream Claude-style)
  const mainTitle = shortTitle(job1?.title || event1?.title || "Fresh Tech Roles Live", 52);
  const mainOrg = compact(job1?.organizer || event1?.organizer || "Devengers", 30);
  const mainMeta = job1
    ? `${job1.location || "Remote / India"} · ${job1.jobType || "Full-time"}`
    : event1?.prizeDescription || event1?.category || "Verified listing";

  const secondHeadline = shortTitle(
    event1?.title || job2?.title || feature.name,
    52
  );
  const secondBody = event1
    ? compact(
        `${event1.organizer} · ${event1.prizeDescription || event1.category}${event1.regDeadline ? ` · Ends ${event1.regDeadline}` : ""}`,
        126
      )
    : job2
    ? compact(`${job2.organizer} · ${job2.location} · ${job2.jobType}`, 126)
    : compact(feature.tagline, 126);

  const hasSecondDrop = Boolean(event1 || job2);
  const scenes: VideoScene[] = [
    {
      id: "scene-1",
      label: "Hook",
      eyebrow: "DEVENGERS RADAR",
      headline: "Stop scrolling job boards at midnight",
      body: hasSecondDrop
        ? "Two real tech drops are live right now. No ghost listings, no broken links."
        : "Fresh live tech drops are open right now. No ghost listings, no broken links.",
      chips: ["Verified Links", "Apply Direct"],
      spokenLine: hasSecondDrop
        ? "Stop scrolling dead job boards at midnight. Here are two verified tech drops open right now."
        : "Stop scrolling dead job boards at midnight. Here are live tech drops open right now.",
      durationSeconds: 6,
    },
    {
      id: "scene-2",
      label: "Role",
      eyebrow: job1 ? "OPEN ROLE" : "FEATURED DROP",
      headline: mainTitle,
      body: `${mainOrg} — ${mainMeta}. Apply directly through the original listing page.`,
      chips: [mainOrg, job1?.jobType || "Live"],
      spokenLine: `First up: ${mainTitle} at ${mainOrg}. Direct link is live, no middleman forms.`,
      durationSeconds: 7,
    },
    {
      id: "scene-3",
      label: "Event",
      eyebrow: event1 ? "HACKATHON / EVENT" : "MORE HIRING",
      headline: secondHeadline,
      body: secondBody,
      chips: [event1?.category || job2?.jobType || "Open", "devengers.org"],
      spokenLine: event1
        ? `Second: ${shortTitle(event1.title, 38)} hosted by ${compact(event1.organizer, 24)}. Worth bookmarking before registration closes.`
        : `Also open today: ${secondHeadline}. Check eligibility and send your application early.`,
      durationSeconds: 7,
    },
    {
      id: "scene-4",
      label: "Tool",
      eyebrow: "PREP FASTER",
      headline: shortTitle(tool?.name || "Webhurry Utility", 48),
      body: compact(
        tool?.description || "Quick browser helper on webhurry.com before you hit submit.",
        120
      ),
      chips: ["Free Tool", "webhurry.com"],
      spokenLine: `Before you hit submit, ${tool?.name || "Webhurry"} saves you a few minutes right from your browser tab.`,
      durationSeconds: 8,
    },
    {
      id: "scene-5",
      label: "CTA",
      eyebrow: "APPLY DIRECT",
      headline: "Every link lives on devengers.org",
      body: `${shortUrlLabel(jobUrl, "devengers.org")}\nSave this so you actually apply tonight.`,
      chips: ["devengers.org", "webhurry.com"],
      spokenLine: "Head to devengers.org for the direct apply links. Save this video so you actually apply tonight.",
      durationSeconds: 6,
    },
  ];

  const youtubeTitle = compact(`${mainTitle} + Live Tech Drops`, 60);

  return {
    id: `video-${batch.id}-opportunity`,
    track: "opportunity",
    theme: "cream",
    scenes,
    youtubeTitle,
    youtubeTags: [
      "tech jobs india",
      "software developer jobs",
      "hackathons",
      "devengers",
      "coding careers",
      "shorts",
    ],
    igCaption: [
      `Live right now on devengers.org:`,
      `1. ${mainTitle} — ${mainOrg}\n${jobUrl}`,
      event1 ? `2. ${event1.title} — ${event1.organizer}\n${event1.destinationUrl}` : "",
      `Prep tool: ${tool?.name || "Webhurry"} — ${toolUrl}`,
      `#devengers #techjobs #hackathons #indiandevs #webhurry`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    brandHandle: "@devengers.org",
    urlBadge: "devengers.org",
  };
}
