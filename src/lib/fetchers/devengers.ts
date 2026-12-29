import type { DevengersFeature, DevengersOpportunity } from "@/lib/types";
import { sanitizeExternalUrl } from "@/lib/url";

const BASE_URL = process.env.DEVENGERS_BASE_URL || "https://www.devengers.org";

export const DEVENGERS_FEATURES: DevengersFeature[] = [
  {
    slug: "dsa",
    name: "DSA Streak & 510+ Sheet",
    tagline: "Daily Problem of the Day (POTD) and a structured 0-to-Hero interview preparation sheet.",
    url: `${BASE_URL}/dsa`,
  },
  {
    slug: "devcircle",
    name: "DevCircle Community",
    tagline: "Connect with engineering students, builders, and hackathon teammates across India.",
    url: `${BASE_URL}/devcircle`,
  },
  {
    slug: "events",
    name: "Events & Live Hackathons",
    tagline: "Verified hackathons, technical quizzes, and developer competitions with real prizes.",
    url: `${BASE_URL}/events`,
  },
  {
    slug: "jobs",
    name: "Daily Jobs & Internships Board",
    tagline: "Fresh remote and India-based tech roles synced daily with direct apply links.",
    url: `${BASE_URL}/jobs`,
  },
  {
    slug: "campus",
    name: "Campus PYQs & Subject Notes",
    tagline: "Official IIT, NIT, and university previous year question papers and study notes.",
    url: `${BASE_URL}/campus`,
  },
  {
    slug: "learn",
    name: "Free CS Courses & Roadmaps",
    tagline: "Weekly curated computer science roadmaps and free learning tracks for students.",
    url: `${BASE_URL}/learn`,
  },
  {
    slug: "gallery",
    name: "Community Project Gallery",
    tagline: "Showcase student builds, hackathon winners, and real-world engineering projects.",
    url: `${BASE_URL}/gallery`,
  },
  {
    slug: "refer-rank",
    name: "Refer Rank Leaderboard",
    tagline: "Invite builders, climb the live leaderboard, and win Mac gadgets and official goodies.",
    url: `${BASE_URL}/refer-rank`,
  },
  {
    slug: "certificates",
    name: "Certificate Verification Portal",
    tagline: "Instant verification for official Devengers hackathon, quiz, and event certificates.",
    url: `${BASE_URL}/certificates`,
  },
];

interface RawDevengersEvent {
  id?: string;
  title?: string;
  short_description?: string;
  category?: string;
  organizer?: string;
  location?: string;
  job_type?: string;
  experience_level?: string;
  prize_description?: string;
  reg_deadline?: string | null;
  destination_url?: string;
  is_featured?: number | boolean;
  tags?: string;
  source?: string;
}

function mapEvent(raw: RawDevengersEvent, fallbackFeatured = false): DevengersOpportunity | null {
  if (!raw.id || !raw.title || !raw.destination_url) return null;
  const safeUrl = sanitizeExternalUrl(raw.destination_url);
  if (!safeUrl) return null;
  return {
    id: String(raw.id),
    title: raw.title.trim(),
    shortDescription: (raw.short_description || "").trim(),
    category: (raw.category || "Events").trim(),
    organizer: (raw.organizer || "Devengers").trim(),
    location: (raw.location || "Online").trim(),
    jobType: (raw.job_type || "Online").trim(),
    experienceLevel: (raw.experience_level || "All").trim(),
    prizeDescription: (raw.prize_description || "").trim(),
    regDeadline: raw.reg_deadline || null,
    destinationUrl: safeUrl,
    isFeatured: Boolean(raw.is_featured) || fallbackFeatured,
    tags: (raw.tags || "").trim(),
    source: (raw.source || "devengers").trim(),
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Socialwala/1.0 (+https://www.devengers.org)" },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchDevengersData(): Promise<{
  jobs: DevengersOpportunity[];
  featuredEvents: DevengersOpportunity[];
  events: DevengersOpportunity[];
  errors: string[];
}> {
  const errors: string[] = [];
  let jobs: DevengersOpportunity[] = [];
  let featuredEvents: DevengersOpportunity[] = [];
  let events: DevengersOpportunity[] = [];

  const [jobsRes, featuredRes, eventsRes] = await Promise.allSettled([
    fetchJson<{ events?: RawDevengersEvent[] }>(`${BASE_URL}/api/events?category=Jobs&limit=25`),
    fetchJson<{ featured?: RawDevengersEvent[] }>(`${BASE_URL}/api/events/featured`),
    fetchJson<{ events?: RawDevengersEvent[] }>(`${BASE_URL}/api/events?limit=25`),
  ]);

  if (jobsRes.status === "fulfilled") {
    jobs = (jobsRes.value.events || [])
      .map((e) => mapEvent(e))
      .filter((e): e is DevengersOpportunity => Boolean(e));
  } else {
    errors.push(`devengers jobs: ${jobsRes.reason?.message || "fetch failed"}`);
  }

  if (featuredRes.status === "fulfilled") {
    featuredEvents = (featuredRes.value.featured || [])
      .map((e) => mapEvent(e, true))
      .filter((e): e is DevengersOpportunity => Boolean(e));
  } else {
    errors.push(`devengers featured: ${featuredRes.reason?.message || "fetch failed"}`);
  }

  if (eventsRes.status === "fulfilled") {
    events = (eventsRes.value.events || [])
      .map((e) => mapEvent(e))
      .filter((e): e is DevengersOpportunity => Boolean(e))
      .filter((e) => e.category.toLowerCase() !== "jobs");
  } else {
    errors.push(`devengers events: ${eventsRes.reason?.message || "fetch failed"}`);
  }

  return { jobs, featuredEvents, events, errors };
}
