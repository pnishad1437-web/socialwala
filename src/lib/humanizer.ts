/**
 * Humanizer Guardrail — flags robotic AI clichés and leaked meta instructions
 * so every public caption and carousel slide sounds like a sharp Indian tech senior.
 */

export const BANNED_AI_PHRASES: readonly string[] = [
  "game-changer",
  "game changer",
  "unlock",
  "supercharge",
  "level up",
  "in today's fast-paced world",
  "revolutionize",
  "seamless",
  "elevate",
  "smart builders",
  "dive in",
  "delve",
  "empower",
  "curated fresh",
  "transform",
  "look no further",
  "the problem",
  "the fix",
  "no day 1/2/3 filler",
  "great post",
  "thanks for sharing",
  "feel free to reach out",
  "hope this helps",
  "spot on",
  "well said",
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface HumanizerAuditResult {
  clean: boolean;
  flagged: string[];
}

export function auditCopy(text: string): HumanizerAuditResult {
  if (!text || !text.trim()) {
    return { clean: true, flagged: [] };
  }

  const normalized = text.toLowerCase();
  const flagged: string[] = [];

  for (const phrase of BANNED_AI_PHRASES) {
    const pattern = new RegExp(`\\b${escapeRegex(phrase.toLowerCase())}\\b`, "i");
    if (pattern.test(normalized)) {
      flagged.push(phrase);
    }
  }

  return {
    clean: flagged.length === 0,
    flagged,
  };
}
