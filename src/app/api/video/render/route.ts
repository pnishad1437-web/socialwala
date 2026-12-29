import { NextResponse } from "next/server";

const MAX_PAYLOAD_BYTES = 250 * 1024; // 250KB request limit
const MAX_GITHUB_INPUT_BYTES = 62 * 1024; // Safe under GitHub workflow_dispatch 65KB limit
const DEFAULT_REPO = "pnishad1437-web/socialwala";
const REPO_PATTERN = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;
const REF_PATTERN = /^[a-zA-Z0-9._\/-]+$/;
const ALLOWED_VOICES = new Set(["en-IN-NeerjaExpressiveNeural", "en-IN-PrabhatNeural"]);

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_PAYLOAD_BYTES) {
      return NextResponse.json(
        { status: "error", message: "Payload too large (max 250KB)." },
        { status: 413 }
      );
    }

    let body: { project?: Record<string, unknown>; voice?: string };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { status: "error", message: "Invalid JSON body." },
        { status: 400 }
      );
    }

    const project = body?.project;
    if (!project || typeof project !== "object" || !Array.isArray(project.scenes) || project.scenes.length === 0) {
      return NextResponse.json(
        { status: "error", message: "Missing valid project.scenes array." },
        { status: 400 }
      );
    }

    // Strip any inline base64 image data URLs so workflow_dispatch stays safely under GitHub's 65KB limit
    const sanitizedScenes = (project.scenes as Record<string, unknown>[]).map((s) => ({
      id: typeof s.id === "string" ? s.id : "",
      label: typeof s.label === "string" ? s.label : "Scene",
      eyebrow: typeof s.eyebrow === "string" ? s.eyebrow : "",
      headline: typeof s.headline === "string" ? s.headline : "",
      body: typeof s.body === "string" ? s.body : "",
      chips: Array.isArray(s.chips) ? s.chips.filter((c) => typeof c === "string").slice(0, 4) : [],
      spokenLine: typeof s.spokenLine === "string" ? s.spokenLine : "",
      ttsText: typeof s.ttsText === "string" ? s.ttsText : (typeof s.spokenLine === "string" ? s.spokenLine : ""),
      durationSeconds: typeof s.durationSeconds === "number" ? Math.max(1, Math.min(30, s.durationSeconds)) : 6,
    }));

    const sanitizedPayload = {
      schema: "socialwala.video.v2",
      id: typeof project.id === "string" ? project.id : `video-${Date.now()}`,
      track: typeof project.track === "string" ? project.track : "opportunity",
      theme: typeof project.theme === "string" ? project.theme : "cream",
      brandHandle: typeof project.brandHandle === "string" ? project.brandHandle : "@devengers.org",
      urlBadge: typeof project.urlBadge === "string" ? project.urlBadge : "devengers.org",
      youtubeTitle: typeof project.youtubeTitle === "string" ? project.youtubeTitle : "",
      youtubeTags: Array.isArray(project.youtubeTags) ? project.youtubeTags.filter((t) => typeof t === "string") : [],
      igCaption: typeof project.igCaption === "string" ? project.igCaption : "",
      musicEnabled: typeof project.musicEnabled === "boolean" ? project.musicEnabled : true,
      sfxEnabled: typeof project.sfxEnabled === "boolean" ? project.sfxEnabled : true,
      scenes: sanitizedScenes,
    };

    const inlineJson = JSON.stringify(sanitizedPayload);
    if (Buffer.byteLength(inlineJson, "utf8") > MAX_GITHUB_INPUT_BYTES) {
      return NextResponse.json(
        { status: "error", message: "Sanitized scene JSON exceeds GitHub Actions input limit (62KB)." },
        { status: 413 }
      );
    }

    const token = process.env.GITHUB_TOKEN?.trim();
    const repo = process.env.GITHUB_REPO?.trim() || DEFAULT_REPO;
    if (!REPO_PATTERN.test(repo)) {
      return NextResponse.json(
        { status: "error", message: "Invalid GITHUB_REPO configuration (expected owner/repo)." },
        { status: 500 }
      );
    }
    const ref = process.env.GITHUB_REF?.trim() || "main";
    if (!REF_PATTERN.test(ref) || ref.includes("..")) {
      return NextResponse.json(
        { status: "error", message: "Invalid GITHUB_REF configuration." },
        { status: 500 }
      );
    }
    const actionsUrl = `https://github.com/${repo}/actions/workflows/render-video.yml`;

    if (!token) {
      return NextResponse.json(
        {
          status: "not_configured",
          missingEnv: ["GITHUB_TOKEN"],
          actionsUrl,
          message: "Set GITHUB_TOKEN on Vercel to enable 1-click MP4 rendering. Download the Scene JSON and run the workflow manually in the meantime.",
        },
        { status: 200 }
      );
    }

    const requestedVoice =
      typeof body.voice === "string" && ALLOWED_VOICES.has(body.voice)
        ? body.voice
        : "en-IN-NeerjaExpressiveNeural";

    const ghRes = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/render-video.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ref,
          inputs: {
            scene_json_inline: inlineJson,
            voice: requestedVoice,
          },
        }),
      }
    );

    if (ghRes.status === 204) {
      return NextResponse.json({
        status: "dispatched",
        actionsUrl,
        voice: requestedVoice,
      });
    }

    return NextResponse.json(
      {
        status: "error",
        message: `GitHub dispatch failed (HTTP ${ghRes.status})`,
        actionsUrl,
      },
      { status: 502 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ status: "error", message }, { status: 500 });
  }
}
