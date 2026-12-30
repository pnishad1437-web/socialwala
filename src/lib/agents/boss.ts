import crypto from "crypto";
import { fetchDevengersData, DEVENGERS_FEATURES } from "@/lib/fetchers/devengers";
import { fetchWebhurryTools } from "@/lib/fetchers/webhurry";
import { fetchTrends } from "@/lib/fetchers/trends";
import { callGeminiJson, isGeminiConfigured } from "@/lib/agents/gemini";
import { BANNED_AI_PHRASES, auditCopy } from "@/lib/humanizer";
import { appendSeenOpportunities, readSeenOpportunities } from "@/lib/store";
import { sanitizeExternalUrl } from "@/lib/url";
import type {
  AgentTraceStep,
  CarouselSlide,
  ChannelPostItem,
  DailyBatch,
  DevengersFeature,
  DevengersOpportunity,
  LiveSourcesSnapshot,
  TrendTopic,
  WebhurryTool,
} from "@/lib/types";

export async function getLiveSources(): Promise<LiveSourcesSnapshot> {
  const [dev, wh, tr] = await Promise.all([
    fetchDevengersData(),
    fetchWebhurryTools(),
    fetchTrends(),
  ]);

  return {
    fetchedAt: new Date().toISOString(),
    jobs: dev.jobs,
    featuredEvents: dev.featuredEvents,
    events: dev.events,
    devengersFeatures: DEVENGERS_FEATURES,
    webhurryTools: wh.tools,
    trends: tr.trends,
    errors: [...dev.errors, ...wh.errors, ...tr.errors],
  };
}

function getIstDateStr(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function clampText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  if (maxLen <= 1) return clean.slice(0, maxLen);
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > 0 ? sliced.slice(0, lastSpace).trim() : sliced.trim();
  return `${cut}…`;
}

function dayIndex(dateStr: string): number {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return Math.floor(d.getTime() / 86400000);
}

function shortDeadline(iso: string | null): string {
  if (!iso) return "Open now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Open now";
  return d.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  });
}

interface PipelineAIOutput {
  viralScoutHook: string;
  viralScoutFormat: string;
  contextAdapterAngle: string;
  linkedinDevengersPost: string;
  linkedinWebhurryPost: string;
  whatsappDigest: string;
  xPersonalPost: string;
  devengersCarouselSlides: CarouselSlide[];
  webhurryCarouselSlides: CarouselSlide[];
  videoHook: string;
  youtubeTitle: string;
  videoScenes: { time: string; visual: string; voiceover: string }[];
  videoCta: string;
}

function buildDeterministicOutput(params: {
  dayNum: number;
  now: Date;
  jobs: DevengersOpportunity[];
  events: DevengersOpportunity[];
  devFeature: DevengersFeature;
  whTool: WebhurryTool;
  trend: TrendTopic;
}): PipelineAIOutput {
  const { dayNum: dayNumber, now, jobs, events, devFeature, whTool, trend } = params;

  const jobLines = jobs
    .map(
      (j, i) =>
        `${i + 1}. ${j.title} — ${j.organizer} (${j.location}, ${j.jobType})\n   Deadline: ${shortDeadline(
          j.regDeadline
        )} | Apply: ${j.destinationUrl}`
    )
    .join("\n");

  const eventLines = events
    .map(
      (e, i) =>
        `${i + 1}. ${e.title} (${e.category}${
          e.prizeDescription ? ` • Prize: ${e.prizeDescription}` : ""
        })\n   Register: ${e.destinationUrl}`
    )
    .join("\n");

  const topJob = jobs[0];
  const topEvent = events[0];

  const devengersCarouselSlides: CarouselSlide[] = [
    {
      slideNumber: 1,
      tag: `${jobs.length} LIVE ROLES`,
      headline: `${jobs.length} tech roles open right now (links inside)`,
      subhead: `Deadlines as early as ${shortDeadline(topJob?.regDeadline ?? null)} · Verified from devengers.org`,
      body: events.length > 0
        ? `Plus ${events.length} active hackathon${events.length === 1 ? "" : "s"} & events worth bookmarking this week.`
        : `Direct application links — zero aggregator spam.`,
      metaChip: topJob ? `Next close: ${shortDeadline(topJob.regDeadline)}` : "Updated today",
      footer: "Swipe →",
    },
    ...jobs.slice(0, 3).map((j, idx) => ({
      slideNumber: idx + 2,
      tag: j.jobType || "ROLE",
      headline: j.title,
      subhead: `${j.organizer} · ${j.location}`,
      body: j.experienceLevel
        ? `Level: ${j.experienceLevel}. Direct application link is pinned in the caption and on devengers.org/jobs.`
        : `Apply directly via devengers.org/jobs before registrations shut.`,
      metaChip: `Closes ${shortDeadline(j.regDeadline)}`,
      footer: "Swipe →",
    })),
    {
      slideNumber: 5,
      tag: topEvent ? topEvent.category.toUpperCase() : "COMMUNITY",
      headline: topEvent ? topEvent.title : devFeature.name,
      subhead: topEvent ? `Hosted by ${topEvent.organizer}` : "Devengers Daily Pick",
      body: topEvent
        ? topEvent.prizeDescription
          ? `Prize pool: ${topEvent.prizeDescription}. Registrations close ${shortDeadline(topEvent.regDeadline)}.`
          : `Open for students and developers. Check details on devengers.org/events.`
        : devFeature.tagline,
      metaChip: topEvent
        ? topEvent.prizeDescription || `Closes ${shortDeadline(topEvent.regDeadline)}`
        : "Free access",
      footer: "Swipe →",
    },
    {
      slideNumber: 6,
      tag: "SAVE + FREE TOOL",
      headline: `Bookmark this before deadlines slip`,
      subhead: `Bonus utility: ${whTool.name} on webhurry.com`,
      body: `${whTool.description}\nNo login, no file upload — runs right inside your browser.`,
      metaChip: "On-Device · Free",
      footer: "Save this",
    },
  ];

  const webhurryCarouselSlides: CarouselSlide[] = [
    {
      slideNumber: 1,
      tag: whTool.category.toUpperCase(),
      headline: `Still uploading personal docs to random sites?`,
      subhead: `Try ${whTool.name} — runs 100% in your browser.`,
      body: `Zero account walls. Zero watermarks. Zero server uploads.`,
      metaChip: "On-Device · Free",
      footer: "Swipe →",
    },
    {
      slideNumber: 2,
      tag: "WHY IT HURTS",
      headline: `One 10-second task shouldn't cost your privacy`,
      subhead: `Resumes, hall tickets, ID proofs — too sensitive for random servers.`,
      body: `Most free sites force sign-ups, throttle downloads, or silently store files on unknown servers.`,
      metaChip: "0 bytes uploaded",
      footer: "Swipe →",
    },
    {
      slideNumber: 3,
      tag: "ON-DEVICE PAYOFF",
      headline: `${whTool.name}`,
      subhead: `Built to finish the job in seconds`,
      body: whTool.description,
      metaChip: "Instant · No login",
      footer: "Swipe →",
    },
    {
      slideNumber: 4,
      tag: "EXAM & PLACEMENTS",
      headline: `Built for last-minute form deadlines`,
      subhead: `Works on phone & laptop — even on slow hostel Wi-Fi.`,
      body: `• Prep resumes, admit cards & marksheets fast\n• Keep sensitive student docs offline\n• Clean output with zero watermarks`,
      metaChip: "Student-tested",
      footer: "Swipe →",
    },
    {
      slideNumber: 5,
      tag: "BOOKMARK IT",
      headline: `Keep webhurry.com in your browser bar`,
      subhead: `50+ free private tools · Open anytime`,
      body: `Direct link: ${whTool.url}\nShare with a friend who's filling exam or placement forms this week.`,
      metaChip: "Free forever",
      footer: "Save this",
    },
  ];

  const formattedDate = now.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const devHooks = [
    `Plot twist: most students don't miss great tech roles because of skill.\n\nThey miss them because they find the link 5 days too late.`,
    `You don't need 10 more job portals.\n\nYou just need 3 verified links before everyone else sees them.`,
    `Unpopular opinion: applying to 200 random posts won't beat applying early to 3 real ones.`,
    `Everyone waits for referrals in their DMs.\n\nMeanwhile, fresh verified openings are closing silently tonight.`,
    `Stop scrolling past fake hiring posts and dead links.\n\nHere's what's actually open right now:`,
  ];
  const whHooks = [
    `Plot twist: you're uploading your resume and ID to random servers just to finish a 10-second task.`,
    `Most "free" online tools aren't free.\n\nThey charge you with your data and ad popups.`,
    `Wait — why are we still creating accounts just to convert a single file?`,
    `One bookmark that quietly saves you every placement and exam week:`,
  ];
  const devHook = devHooks[(dayNumber - 1) % devHooks.length];
  const whHook = whHooks[(dayNumber - 1) % whHooks.length];

  const linkedinDevengersPost = [
    devHook,
    ``,
    `Here are today's verified drops (${formattedDate}) — save this before deadlines close:`,
    ``,
    `— Open Jobs & Internships`,
    ``,
    ...(jobs.length > 0
      ? jobs.map(
          (j) =>
            `→ ${j.title} @ ${j.organizer}\n  ${j.location} · Closes ${shortDeadline(j.regDeadline)}\n  ${j.destinationUrl}`
        )
      : [`→ Browse live roles: https://www.devengers.org/jobs`]),
    ``,
    `— Hackathons & Events`,
    ``,
    ...(events.length > 0
      ? events.map(
          (e) =>
            `→ ${e.title}${e.prizeDescription ? ` (${e.prizeDescription})` : ""}\n  ${e.destinationUrl}`
        )
      : [`→ Explore events: https://www.devengers.org/events`]),
    ``,
    `— Free Tool Pick (Webhurry)`,
    `${whTool.name} — ${whTool.description}`,
    `${whTool.url}`,
    ``,
    `Which one are you applying to first? Drop it below so I know what to bring more of.`,
    ``,
    `#TechJobs #Internships #Hackathons #SoftwareEngineering #Devengers #Students #CareerGrowth`,
  ].join("\n");

  const linkedinWebhurryPost = [
    whHook,
    ``,
    `Meet ${whTool.name} (${whTool.category}) on Webhurry.`,
    ``,
    `${whTool.description}`,
    ``,
    `• 100% free — no hidden plan`,
    `• Runs on your device (zero uploads)`,
    `• No sign-up, no email wall`,
    `• Works fast on mobile & desktop`,
    ``,
    `Try it here: ${whTool.url}`,
    `All 50+ tools: https://www.webhurry.com/tools`,
    ``,
    `Bookmark this before your next deadline at 11:55 PM. You'll thank yourself later.`,
    ``,
    `#Webhurry #FreeTools #PrivacyFirst #NoSignUp #Productivity #Students #Developers #TechHacks`,
  ].join("\n");

  const waJobsMessage = [
    `*JOBS & INTERNSHIPS*`,
    `_${formattedDate}_`,
    ``,
    ...(jobs.length > 0
      ? jobs.flatMap((j) => [
          `*${j.title}*`,
          `${j.organizer} · ${j.location}`,
          `Deadline: ${shortDeadline(j.regDeadline)}`,
          `${j.destinationUrl}`,
          ``,
        ])
      : [`Fresh roles updating soon.`, ``]),
    `For more opportunities, visit https://www.devengers.org`,
  ].join("\n");

  const waEventsMessage = [
    `*HACKATHONS & OPPORTUNITIES*`,
    `_${formattedDate}_`,
    ``,
    ...(events.length > 0
      ? events.flatMap((e) => [
          `*${e.title}*`,
          e.prizeDescription ? `Prize: ${e.prizeDescription}` : `Free registration`,
          `Deadline: ${shortDeadline(e.regDeadline)}`,
          `${e.destinationUrl}`,
          ``,
        ])
      : [`New hackathons & quizzes updating soon.`, ``]),
    `*Free Tool:* ${whTool.name}`,
    `${whTool.url}`,
    ``,
    `For more opportunities, visit https://www.devengers.org`,
  ].join("\n");

  const whatsappDigest = `${waJobsMessage}\n\n===WHATSAPP_EVENTS===\n\n${waEventsMessage}`;

  const xPersonalPost = (() => {
    if (!topJob) {
      return clampText(
        `Day ${dayNumber}: Live tech jobs & hackathons updated on https://www.devengers.org/jobs #TechJobs #Devengers`,
        275
      );
    }
    const urlPart = `\nApply: ${topJob.destinationUrl}`;
    const footerPart = `\n\nMore: https://www.devengers.org/jobs\n#TechJobs #Internships`;
    const prefix = `Day ${dayNumber}: ${topJob.title} at ${topJob.organizer} (${topJob.location}). Closes ${shortDeadline(
      topJob.regDeadline
    )}.`;
    const fullWithFooter = `${prefix}${urlPart}${footerPart}`;
    if (fullWithFooter.length <= 275) return fullWithFooter;

    const fullWithoutFooter = `${prefix}${urlPart}`;
    if (fullWithoutFooter.length <= 275) return fullWithoutFooter;

    const prefixBudget = Math.max(20, 275 - urlPart.length);
    return `${clampText(prefix, prefixBudget)}${urlPart}`;
  })();

  return {
    viralScoutHook: `High-save checklist + on-device privacy angle tied to today's trend: "${trend.title}".`,
    viralScoutFormat: "Clean 4:5 value carousel + 36s motion-graphic vertical short.",
    contextAdapterAngle: `Pair verified openings from devengers.org with Webhurry's private browser utility (${whTool.name}) for immediate utility.`,
    linkedinDevengersPost,
    linkedinWebhurryPost,
    whatsappDigest,
    xPersonalPost,
    devengersCarouselSlides,
    webhurryCarouselSlides,
    videoHook: `${jobs.length} live tech roles and 1 browser tool worth bookmarking today.`,
    youtubeTitle: clampText(`Free Private Tool (${whTool.name}) + Live Tech Jobs | Devengers`, 100),
    videoScenes: [
      {
        time: "0:00-0:04",
        visual: `Dark sleek kinetic title card: "${jobs.length} roles + 1 free tool" with subtle grid.`,
        voiceover: `Quick drop — ${jobs.length} open tech roles and one free tool that never uploads your files.`,
      },
      {
        time: "0:04-0:12",
        visual: `Floating UI card showcasing trending topic: "${trend.title}".`,
        voiceover: `Quick pulse check on "${trend.title}" — and more importantly, here are the practical links worth acting on today.`,
      },
      {
        time: "0:12-0:21",
        visual: `Webhurry card highlighting ${whTool.name} — badge: "Free · On-Device · No Uploads".`,
        voiceover: `First up is ${whTool.name} on Webhurry. It runs right in your browser, so your files never leave your device.`,
      },
      {
        time: "0:21-0:31",
        visual: `Rapid card stack of ${jobs.slice(0, 2).map((j) => `${j.title} @ ${j.organizer}`).join(" + ")} and ${topEvent?.title || "Devengers events"}.`,
        voiceover: `On Devengers right now: ${topJob ? `${topJob.title} at ${topJob.organizer}` : "fresh engineering roles"}${topEvent ? `, plus ${topEvent.title}` : ""}.`,
      },
      {
        time: "0:31-0:36",
        visual: `Clean end card: devengers.org & webhurry.com with "Links in description & bio".`,
        voiceover: `Direct links are in the description. Save this before deadlines close.`,
      },
    ],
    videoCta: `Links pinned in the description: devengers.org/jobs & ${whTool.url}`,
  };
}

const PAID_FEE_RE =
  /\b(registration\s*fee|entry\s*fee|paid\s*registration|ticket\s*price|pay\s*to\s*(?:register|join|apply|participate)|paid\s*course|paid\s*bootcamp|paid\s*webinar|paid\s*training|₹\s*[1-9]\d*\s*(?:fee|only|\/-)|rs\.?\s*[1-9]\d*\s*fee)\b/i;

const VIRAL_KEYWORD_WEIGHTS: Array<[RegExp, number]> = [
  [/\b(google|microsoft|amazon|meta|apple|nvidia|adobe|atlassian|uber|stripe|openai|github|flipkart|razorpay|zomato|swiggy|cred)\b/i, 5],
  [/\b(hackathon|fellowship|scholarship|open[- ]source|gsoc|grant)\b/i, 4],
  [/\b(intern|internship|stipend|prize|remote|global|quiz|competition|challenge)\b/i, 3],
  [/\b(ai|ml|web|cloud|fullstack|backend|frontend|data|analyst|product|design|ui\/ux|marketing|content|operations|community|non[- ]tech)\b/i, 2],
  [/\b(free|beginner|student|fresher)\b/i, 2],
];

function opportunitySeenKeys(item: DevengersOpportunity): string[] {
  const keys = [`id:${item.id.trim().toLowerCase()}`];
  const cleanUrl = sanitizeExternalUrl(item.destinationUrl);
  if (cleanUrl) keys.push(`url:${cleanUrl.replace(/\/+$/, "").toLowerCase()}`);
  return keys;
}

function isOpportunityExpired(deadline: string | undefined | null, todayIst: string): boolean {
  if (!deadline) return false;
  const raw = deadline.trim();
  if (!raw || /rolling|tbd|open|soon/i.test(raw)) return false;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return false;
  return getIstDateStr(new Date(parsed)) < todayIst;
}

function isEligibleOpportunity(item: DevengersOpportunity, todayIst: string): boolean {
  if (!item.title || item.title.trim().length < 4) return false;
  if (!item.organizer || item.organizer.trim().length < 2) return false;
  if (!sanitizeExternalUrl(item.destinationUrl)) return false;
  if (isOpportunityExpired(item.regDeadline, todayIst)) return false;
  const blob = `${item.title} ${item.organizer} ${item.category || ""} ${item.prizeDescription || ""} ${item.shortDescription || ""} ${item.tags || ""} ${item.location || ""}`;
  if (PAID_FEE_RE.test(blob)) return false;
  return true;
}

function viralHelpfulnessScore(item: DevengersOpportunity): number {
  const blob = `${item.title} ${item.organizer} ${item.category || ""} ${item.prizeDescription || ""} ${item.shortDescription || ""} ${item.tags || ""} ${item.location || ""}`;
  let score = 0;
  for (const [re, weight] of VIRAL_KEYWORD_WEIGHTS) {
    if (re.test(blob)) score += weight;
  }
  return score;
}

export async function runDailyAgentPipeline(offset = 0): Promise<DailyBatch> {
  const now = new Date();
  const dateStr = getIstDateStr(now);
  const dayNum = Math.max(1, dayIndex(dateStr) - dayIndex("2026-12-29") + 1);
  const idx = dayIndex(dateStr) + Math.max(0, offset);
  const trace: AgentTraceStep[] = [];

  trace.push({
    agent: "Boss",
    status: "completed",
    summary: `Started daily orchestration for ${dateStr} IST (Day ${dayNum}, Approve Notification mode enabled, personal LinkedIn excluded).`,
    timestamp: new Date().toISOString(),
  });

  const [snapshot, seenList] = await Promise.all([
    getLiveSources(),
    readSeenOpportunities(),
  ]);
  const seenSet = new Set(seenList.map((k) => k.toLowerCase()));

  const filterFreshAndScore = (list: DevengersOpportunity[]) => {
    const valid = list.filter((item) => isEligibleOpportunity(item, dateStr));
    const unseen = valid.filter(
      (item) => !opportunitySeenKeys(item).some((k) => seenSet.has(k))
    );
    const sorted = [...unseen].sort(
      (a, b) => viralHelpfulnessScore(b) - viralHelpfulnessScore(a)
    );
    return {
      picked: sorted,
      filteredOut: list.length - valid.length,
      repeatedOut: valid.length - unseen.length,
    };
  };

  const jobPool = filterFreshAndScore(snapshot.jobs);
  const jobs = jobPool.picked.slice(0, 3);
  const jobIds = new Set(jobs.map((j) => j.id));

  const combinedEvents = [...snapshot.featuredEvents, ...snapshot.events]
    .filter((item) => !jobIds.has(item.id))
    .filter((item, pos, arr) => arr.findIndex((x) => x.id === item.id) === pos);
  const eventPool = filterFreshAndScore(combinedEvents);
  const events = eventPool.picked.slice(0, 2);

  // Persist chosen opportunity IDs/URLs immediately so future days never repeat them.
  await appendSeenOpportunities([...jobs, ...events].flatMap(opportunitySeenKeys));

  const devFeature = snapshot.devengersFeatures[idx % snapshot.devengersFeatures.length];
  const whTool = snapshot.webhurryTools[idx % snapshot.webhurryTools.length];
  const trend = snapshot.trends[idx % snapshot.trends.length];

  trace.push({
    agent: "Manager",
    status: "completed",
    summary: `Picked ${jobs.length} fresh viral jobs & ${events.length} events (blocked ${jobPool.filteredOut + eventPool.filteredOut} expired/paid/invalid & ${jobPool.repeatedOut + eventPool.repeatedOut} repeats); ${snapshot.webhurryTools.length} Webhurry tools; ${snapshot.trends.length} live trends.`,
    timestamp: new Date().toISOString(),
  });

  let engine: "gemini" | "fallback" = "fallback";
  let aiOutput: PipelineAIOutput | null = null;

  if (isGeminiConfigured()) {
    const prompt = `
You are a 3-agent social media pipeline (1. Viral Scout, 2. Context Adapter, 3. Post Creator) for two Indian developer/student brands:
- Devengers (https://www.devengers.org) — engineering community, daily jobs, internships, hackathons, DSA streaks, PYQs.
- Webhurry (https://www.webhurry.com) — 50+ free, private, on-device PDF, AI, Image, Exam, OCR tools.

STRICT RULES:
- Write like a sharp, helpful Indian tech senior — direct, concrete, zero fluff, zero meta instructions in captions.
- NEVER use any of these banned phrases: ${BANNED_AI_PHRASES.join(", ")}.
- NEVER connect or reference personal LinkedIn for posting.
- LINKEDIN POSTS (linkedinDevengersPost & linkedinWebhurryPost): Do NOT write "Day ${dayNum}" anywhere in LinkedIn posts! Start BOTH LinkedIn posts with a short, scroll-stopping, plot-twist hook line, leave generous blank lines (\\n\\n) between sections, and include strong hashtags.
- WHATSAPP (whatsappDigest): Split into EXACTLY TWO clean, airy, short messages separated by the exact line "===WHATSAPP_EVENTS===". Message 1 = *JOBS & INTERNSHIPS* only. Message 2 = *HACKATHONS & OPPORTUNITIES* only. Put blank lines between items so it is easy to read on mobile. END BOTH messages with ONLY this link line: "For more opportunities, visit https://www.devengers.org".
- X & Instagram captions may still use "Day ${dayNum}" near the start.
- HARD RULES: NEVER promote expired opportunities, NEVER invent info, NEVER promote paid registration/course/entry fees (free opportunities only; paid stipends/salaries are great). Prioritize the most viral & helpful tech (and helpful non-tech) opportunities.
- Include the EXACT links provided below. Never invent fake URLs.
- Use @webhurry.com and @devengers.org handles consistently.
- Keep copy authentic, high save/share value.
- X post MUST be <= 275 characters and preserve the full apply URL intact (no carousel prompt — text + links only).
- youtubeTitle MUST be <= 100 characters.
- Return valid JSON matching the exact schema requested.

TODAY'S DATA:
Jobs: ${JSON.stringify(jobs)}
Events: ${JSON.stringify(events)}
Devengers Feature: ${JSON.stringify(devFeature)}
Webhurry Tool: ${JSON.stringify(whTool)}
Trending Topic: ${JSON.stringify(trend)}

Return JSON with keys:
{
  "viralScoutHook": string,
  "viralScoutFormat": string,
  "contextAdapterAngle": string,
  "linkedinDevengersPost": string,
  "linkedinWebhurryPost": string,
  "whatsappDigest": string,
  "xPersonalPost": string,
  "devengersCarouselSlides": [{ "slideNumber": number, "tag": string, "headline": string, "subhead": string, "body": string, "metaChip": string, "footer": string }],
  "webhurryCarouselSlides": [{ "slideNumber": number, "tag": string, "headline": string, "subhead": string, "body": string, "metaChip": string, "footer": string }],
  "videoHook": string,
  "youtubeTitle": string,
  "videoScenes": [{ "time": string, "visual": string, "voiceover": string }],
  "videoCta": string
}
`.trim();

    aiOutput = await callGeminiJson<PipelineAIOutput>(prompt);
    if (aiOutput?.linkedinDevengersPost && aiOutput?.linkedinWebhurryPost) {
      engine = "gemini";
    }
  }

  const rawOutput =
    aiOutput && engine === "gemini"
      ? aiOutput
      : buildDeterministicOutput({ dayNum, now, jobs, events, devFeature, whTool, trend });

  const stripLeadingDay = (text: string) =>
    text.replace(/^\s*Day\s+\d+[^\n]*\n+/i, "").trim();

  const output: PipelineAIOutput = {
    ...rawOutput,
    linkedinDevengersPost: stripLeadingDay(rawOutput.linkedinDevengersPost),
    linkedinWebhurryPost: stripLeadingDay(rawOutput.linkedinWebhurryPost),
    youtubeTitle: clampText(rawOutput.youtubeTitle || `Day ${dayNum}: Devengers Daily Drop`, 100),
  };

  const combinedGeneratedCopy = [
    output.linkedinDevengersPost,
    output.linkedinWebhurryPost,
    output.whatsappDigest,
    output.xPersonalPost,
    output.videoHook,
    output.youtubeTitle,
    output.videoCta,
    ...output.videoScenes.map((sc) => sc.voiceover),
    ...output.devengersCarouselSlides.flatMap((s) => [s.tag || "", s.headline, s.subhead || "", s.body, s.metaChip || ""]),
    ...output.webhurryCarouselSlides.flatMap((s) => [s.tag || "", s.headline, s.subhead || "", s.body, s.metaChip || ""]),
  ].join("\n");
  const humanizerAudit = auditCopy(combinedGeneratedCopy);

  trace.push({
    agent: "Viral Scout",
    status: engine === "gemini" ? "completed" : "fallback",
    summary: output.viralScoutHook,
    timestamp: new Date().toISOString(),
  });
  trace.push({
    agent: "Context Adapter",
    status: engine === "gemini" ? "completed" : "fallback",
    summary: output.contextAdapterAngle,
    timestamp: new Date().toISOString(),
  });
  trace.push({
    agent: "Post Creator",
    status: engine === "gemini" ? "completed" : "fallback",
    summary: `Generated 7 channel deliverables (${engine === "gemini" ? "Gemini AI" : "live data template engine"}) · Humanizer: ${
      humanizerAudit.clean
        ? "0 flagged phrases"
        : `${humanizerAudit.flagged.length} flagged (${humanizerAudit.flagged.join(", ")})`
    } — awaiting your 1-tap approval.`,
    timestamp: new Date().toISOString(),
  });

  const ts = new Date().toISOString();
  const idPrefix = `${dateStr}-${crypto.randomBytes(3).toString("hex")}`;

  const commonLinks = [
    ...jobs.map((j) => ({ label: j.title, url: j.destinationUrl })),
    ...events.map((e) => ({ label: e.title, url: e.destinationUrl })),
  ];

  const igDevCaption = `Day ${dayNum} — ${jobs.length} live tech openings + ${events.length} events + ${whTool.name} (free browser tool from @webhurry.com).\n\nDirect apply links are in bio and devengers.org/jobs.\n\n#Devengers #TechJobs #Internships #Hackathons #EngineeringStudents #FreeTools`;
  const igWhCaption = `Day ${dayNum} — Stop uploading resumes and IDs to random websites.\n\n${whTool.name} on Webhurry runs entirely in your browser — free, instant, no sign-up.\n\nOpen: ${whTool.url}\n\n#Webhurry #FreeTools #PDFTools #Privacy #Students`;

  const items: ChannelPostItem[] = [
    {
      id: `${idPrefix}-li-dev`,
      channel: "linkedin_devengers",
      brand: "devengers",
      label: "LinkedIn — Devengers Page",
      scheduleSlot: "morning",
      safetyMode: "official_api",
      reusesCarouselFrom: "instagram_devengers",
      title: `Daily Jobs, Events + ${devFeature.name} + ${whTool.name}`,
      content: output.linkedinDevengersPost,
      hashtags: ["#Devengers", "#TechJobs", "#Internships", "#Hackathons", "#Webhurry"],
      links: [...commonLinks, { label: devFeature.name, url: devFeature.url }, { label: whTool.name, url: whTool.url }],
      viralScoutNote: output.viralScoutHook,
      contextAdapterNote: output.contextAdapterAngle,
      status: "pending_approval",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `${idPrefix}-li-wh`,
      channel: "linkedin_webhurry",
      brand: "webhurry",
      label: "LinkedIn — Webhurry Page",
      scheduleSlot: "morning",
      safetyMode: "official_api",
      title: `Static Poster: ${whTool.name}`,
      content: output.linkedinWebhurryPost,
      hashtags: [
        "#Webhurry",
        "#FreeTools",
        "#PrivacyFirst",
        "#Productivity",
        "#NoSignUp",
        "#Students",
        "#Developers",
        "#TechHacks",
      ],
      links: [
        { label: whTool.name, url: whTool.url },
        {
          label: "Static Poster (PNG)",
          url: `https://socialwala.vercel.app/api/poster?brand=webhurry&day=${dayNum}&title=${encodeURIComponent(whTool.name)}&sub=${encodeURIComponent(whTool.description)}`,
        },
        { label: "All Tools", url: "https://www.webhurry.com/tools" },
      ],
      viralScoutNote: "Bold single static poster (title font + 1 Webhurry feature + hashtags).",
      contextAdapterNote: `Shared identically on Webhurry LinkedIn & Instagram (no carousel).`,
      status: "pending_approval",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `${idPrefix}-wa-dev`,
      channel: "whatsapp_devengers",
      brand: "devengers",
      label: "WhatsApp Channel — Devengers",
      scheduleSlot: "morning",
      safetyMode: "one_tap_share",
      title: `Daily Jobs & Events Digest (${jobs.length} jobs, ${events.length} events)`,
      content: output.whatsappDigest,
      hashtags: [],
      links: commonLinks,
      viralScoutNote: "Short scannable digest formatted for WhatsApp bolding and quick taps.",
      contextAdapterNote: "1-Tap Copy & Open Channel — zero bot risk to your WhatsApp number.",
      status: "pending_approval",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `${idPrefix}-x-personal`,
      channel: "x_personal",
      brand: "devengers",
      label: "X (Twitter) — Personal Account",
      scheduleSlot: "morning",
      safetyMode: "one_tap_share",
      title: "Daily Job / Internship Drop",
      content: output.xPersonalPost,
      hashtags: ["#TechJobs", "#Internships", "#Devengers"],
      links: jobs[0] ? [{ label: jobs[0].title, url: jobs[0].destinationUrl }] : [],
      viralScoutNote: "Hook-first <=280 char post built for bookmarks and reposts.",
      contextAdapterNote: "Text + links only (no carousel) via safe 1-tap share.",
      status: "pending_approval",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `${idPrefix}-ig-dev`,
      channel: "instagram_devengers",
      brand: "devengers",
      label: "Instagram — Devengers Carousel",
      scheduleSlot: "morning",
      safetyMode: "phase_2_carousel",
      title: `Morning Carousel (${output.devengersCarouselSlides.length} slides) — Reused on LinkedIn & X`,
      content: igDevCaption,
      hashtags: ["#Devengers", "#TechJobs", "#Internships", "#Hackathons"],
      links: commonLinks,
      carouselSlides: output.devengersCarouselSlides,
      viralScoutNote: "Clean 4:5 value carousel reused across IG, LinkedIn & X.",
      contextAdapterNote: "Ready for Carousel Studio PDF/ZIP export (personal LinkedIn not connected).",
      status: "pending_approval",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `${idPrefix}-ig-wh`,
      channel: "instagram_webhurry",
      brand: "webhurry",
      label: "Instagram — Webhurry Static Poster",
      scheduleSlot: "morning",
      safetyMode: "official_api",
      title: `Static Poster: ${whTool.name}`,
      content: igWhCaption,
      hashtags: [
        "#Webhurry",
        "#FreeTools",
        "#PrivacyFirst",
        "#NoSignUp",
        "#Students",
        "#Developers",
        "#OnlineTools",
        "#TechHacks",
      ],
      links: [
        { label: whTool.name, url: whTool.url },
        {
          label: "Static Poster (PNG)",
          url: `https://socialwala.vercel.app/api/poster?brand=webhurry&day=${dayNum}&title=${encodeURIComponent(whTool.name)}&sub=${encodeURIComponent(whTool.description)}`,
        },
      ],
      viralScoutNote: "Bold single static poster (auto-published via Graph API — no carousel).",
      contextAdapterNote: "Matches Webhurry LinkedIn Page poster + hashtags 1-for-1.",
      status: "pending_approval",
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `${idPrefix}-yt-dev`,
      channel: "youtube_devengers",
      brand: "devengers",
      label: "YouTube Shorts + IG Evening Reel",
      scheduleSlot: "evening",
      safetyMode: "phase_4_video",
      title: output.youtubeTitle,
      content: `${output.videoHook}\n\nFeatured Tool: ${whTool.name} (${whTool.url})\nLive Jobs & Events: https://www.devengers.org/jobs\n\n${output.videoCta}`,
      hashtags: ["#Shorts", "#Devengers", "#FreeTools", "#TechJobs", "#GitHub"],
      links: [{ label: whTool.name, url: whTool.url }, { label: "Devengers Jobs", url: "https://www.devengers.org/jobs" }],
      videoScript: {
        hook: output.videoHook,
        durationSeconds: 36,
        scenes: output.videoScenes,
        cta: output.videoCta,
        youtubeTitle: output.youtubeTitle,
        youtubeTags: [
          "devengers",
          "webhurry",
          "free tools",
          "tech jobs",
          "internships",
          ...(trend.source === "github_trending" || /github|open[- ]source/i.test(`${trend.title} ${output.youtubeTitle}`)
            ? ["github repos"]
            : []),
          "ai tools",
        ],
      },
      viralScoutNote: "Claude-style sleek motion-graphic 9:16 format with 3-second hook.",
      contextAdapterNote: "Evening cross-post: YouTube Shorts (Devengers) + Instagram Reels (Devengers).",
      status: "pending_approval",
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  return {
    id: `batch-${idPrefix}`,
    date: dateStr,
    createdAt: ts,
    engine,
    selectedJobs: jobs,
    selectedEvents: events,
    selectedDevengersFeature: devFeature,
    selectedWebhurryTool: whTool,
    selectedTrend: trend,
    trace,
    items,
  };
}
