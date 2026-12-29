import type { TrendTopic } from "@/lib/types";
import { sanitizeExternalUrl } from "@/lib/url";

interface HNItem {
  id: number;
  title?: string;
  url?: string;
  score?: number;
}

const TECH_TOPIC_RE =
  /\b(ai|llm|gpt|claude|gemini|openai|anthropic|python|javascript|typescript|react|next\.?js|rust|go|linux|git|github|open[- ]source|api|cloud|docker|kubernetes|database|sql|postgres|redis|security|browser|chrome|android|ios|app|dev|developer|coding|code|programming|software|startup|job|hiring|intern|tool|cli|pdf|web|css|html|wasm|model|agent|mcp)\b/i;

export async function fetchTrends(): Promise<{ trends: TrendTopic[]; errors: string[] }> {
  const errors: string[] = [];
  const trends: TrendTopic[] = [];

  try {
    const idsRes = await fetch("https://hacker-news.firebaseio.com/v0/topstories.json", {
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(8000),
    });
    if (!idsRes.ok) throw new Error(`HN HTTP ${idsRes.status}`);
    const ids = (await idsRes.json()) as number[];
    const topIds = ids.slice(0, 25);

    const items = await Promise.allSettled(
      topIds.map(async (id) => {
        const res = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        return (await res.json()) as HNItem;
      })
    );

    for (const r of items) {
      if (r.status === "fulfilled" && r.value?.title && TECH_TOPIC_RE.test(r.value.title)) {
        const safeUrl =
          sanitizeExternalUrl(r.value.url) ||
          `https://news.ycombinator.com/item?id=${r.value.id}`;
        trends.push({
          id: `hn-${r.value.id}`,
          title: r.value.title,
          url: safeUrl,
          score: r.value.score || 0,
          source: "hackernews",
        });
        if (trends.length >= 10) break;
      }
    }
  } catch (err) {
    errors.push(`trends: ${err instanceof Error ? err.message : "fetch failed"}`);
  }

  if (trends.length === 0) {
    trends.push({
      id: "fallback-ai-tools",
      title: "Free open-source AI & developer tools students are bookmarking right now",
      url: "https://github.com/trending",
      score: 100,
      source: "github_trending",
    });
  }

  return { trends: trends.sort((a, b) => b.score - a.score), errors };
}
