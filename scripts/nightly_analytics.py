#!/usr/bin/env python3
"""
Nightly 11:30 PM IST Self-Upgrade Analytics Engine for Socialwala.
Fetches real stats from Instagram Graph API v21.0 and YouTube Data API v3,
calculates engagement/like rates, and logs winning formats/keywords for tomorrow.
Zero extra dependencies (stdlib urllib only). Zero secret printing.
"""

from __future__ import annotations

import datetime
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def fetch_json(url: str, headers: dict[str, str] | None = None, data: bytes | None = None, method: str = "GET") -> dict:
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_ig_stats(label: str, ig_id: str, token: str) -> dict | None:
    if not ig_id or not token:
        return None
    try:
        query = urllib.parse.urlencode(
            {
                "fields": "id,caption,media_type,like_count,comments_count,timestamp",
                "limit": "10",
                "access_token": token,
            }
        )
        url = f"https://graph.facebook.com/v21.0/{urllib.parse.quote(ig_id)}/media?{query}"
        data = fetch_json(url)
        items = data.get("data") or []
        if not items:
            return {"account": label, "posts": 0, "total_likes": 0, "total_comments": 0}
        total_likes = sum(int(i.get("like_count") or 0) for i in items)
        total_comments = sum(int(i.get("comments_count") or 0) for i in items)
        top = max(items, key=lambda i: int(i.get("like_count") or 0) + 2 * int(i.get("comments_count") or 0))
        top_caption = (top.get("caption") or "").splitlines()[0][:100]
        return {
            "account": label,
            "posts": len(items),
            "total_likes": total_likes,
            "total_comments": total_comments,
            "avg_likes": round(total_likes / len(items), 1),
            "top_type": top.get("media_type", "IMAGE"),
            "top_hook": top_caption,
            "top_likes": int(top.get("like_count") or 0),
        }
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            err_json = json.loads(exc.read().decode("utf-8", errors="replace"))
            e = err_json.get("error") or {}
            if e.get("message"):
                detail = f" — {str(e['message'])[:140]} (code {e.get('code')})"
        except Exception:
            pass
        print(f"IG stats skipped for {label}: HTTP {exc.code}{detail}", file=sys.stderr)
        return None
    except Exception as exc:
        print(f"IG stats skipped for {label}: {exc}", file=sys.stderr)
        return None


def generate_gemini_upgrades(stats_summary: str, gemini_key: str) -> str | None:
    if not gemini_key:
        return None
    try:
        model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash").strip()
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model)}:generateContent"
        prompt = (
            "You are Socialwala's nightly growth strategist for two Indian student/developer brands: "
            "Devengers (devengers.org — free jobs, internships, hackathons) and Webhurry (webhurry.com — free on-device tools). "
            "Based on the latest stats below, write 3 concise, concrete, high-ROI improvements for tomorrow's posts, hooks, hashtags, and format. "
            "Use bullet points. No fluff.\n\n"
            f"{stats_summary}"
        )
        body = json.dumps(
            {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.4, "maxOutputTokens": 400},
            }
        ).encode("utf-8")
        data = fetch_json(
            url,
            headers={"Content-Type": "application/json", "x-goog-api-key": gemini_key},
            data=body,
            method="POST",
        )
        candidates = data.get("candidates") or []
        if not candidates:
            return None
        parts = (candidates[0].get("content") or {}).get("parts") or []
        text = "".join(str(p.get("text") or "") for p in parts).strip()
        return text or None
    except Exception as exc:
        print(f"Gemini self-upgrade skipped: {exc}", file=sys.stderr)
        return None


def fetch_yt_stats(client_id: str, client_secret: str, refresh_token: str) -> dict | None:
    if not (client_id and client_secret and refresh_token):
        return None
    try:
        payload = urllib.parse.urlencode(
            {
                "client_id": client_id,
                "client_secret": client_secret,
                "refresh_token": refresh_token,
                "grant_type": "refresh_token",
            }
        ).encode("utf-8")
        tok = fetch_json(
            "https://oauth2.googleapis.com/token",
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            data=payload,
            method="POST",
        )
        access_token = tok.get("access_token")
        if not access_token:
            return None
        headers = {"Authorization": f"Bearer {access_token}"}

        # Search channel's latest uploaded videos
        ch = fetch_json(
            "https://www.googleapis.com/youtube/v3/channels?part=contentDetails,statistics&mine=true",
            headers=headers,
        )
        channels = ch.get("items") or []
        if not channels:
            return None
        uploads_id = channels[0]["contentDetails"]["relatedPlaylists"]["uploads"]
        pl = fetch_json(
            f"https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId={urllib.parse.quote(uploads_id)}&maxResults=10",
            headers=headers,
        )
        video_ids = [
            it["contentDetails"]["videoId"]
            for it in (pl.get("items") or [])
            if it.get("contentDetails", {}).get("videoId")
        ]
        if not video_ids:
            return {"videos": 0, "total_views": 0, "total_likes": 0, "like_rate_pct": 0.0}

        vids = fetch_json(
            f"https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id={','.join(video_ids)}",
            headers=headers,
        )
        vitems = vids.get("items") or []
        total_views = sum(int(v.get("statistics", {}).get("viewCount") or 0) for v in vitems)
        total_likes = sum(int(v.get("statistics", {}).get("likeCount") or 0) for v in vitems)
        total_comments = sum(int(v.get("statistics", {}).get("commentCount") or 0) for v in vitems)
        like_rate = round((total_likes / total_views) * 100, 2) if total_views > 0 else 0.0
        top = max(vitems, key=lambda v: int(v.get("statistics", {}).get("viewCount") or 0))
        return {
            "videos": len(vitems),
            "total_views": total_views,
            "total_likes": total_likes,
            "total_comments": total_comments,
            "like_rate_pct": like_rate,
            "top_title": (top.get("snippet", {}).get("title") or "")[:100],
            "top_views": int(top.get("statistics", {}).get("viewCount") or 0),
        }
    except urllib.error.HTTPError as exc:
        print(f"YT stats skipped: HTTP {exc.code}", file=sys.stderr)
        return None
    except Exception as exc:
        print(f"YT stats skipped: {exc}", file=sys.stderr)
        return None


def main() -> int:
    ist_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5, minutes=30)))
    report_lines = [
        f"## Socialwala Nightly Analytics — {ist_now.strftime('%B %d, %Y %I:%M %p IST')}",
        "",
    ]

    ig_token = os.environ.get("META_IG_ACCESS_TOKEN", "").strip()
    ig_dev = fetch_ig_stats("Devengers IG", os.environ.get("META_IG_DEVENGERS_ID", "").strip(), ig_token)
    ig_wh = fetch_ig_stats("Webhurry IG", os.environ.get("META_IG_WEBHURRY_ID", "").strip(), ig_token)
    yt = fetch_yt_stats(
        os.environ.get("YOUTUBE_CLIENT_ID", "").strip(),
        os.environ.get("YOUTUBE_CLIENT_SECRET", "").strip(),
        os.environ.get("YOUTUBE_REFRESH_TOKEN", "").strip(),
    )

    for entry in (ig_dev, ig_wh):
        if entry:
            report_lines.append(
                f"- **{entry['account']}**: {entry['posts']} posts | {entry['total_likes']} likes (avg {entry.get('avg_likes', 0)}) | {entry['total_comments']} comments | Top format: `{entry.get('top_type', 'N/A')}` | Best hook: _{entry.get('top_hook', '')}_"
            )
    if yt:
        report_lines.append(
            f"- **YouTube Shorts**: {yt['videos']} videos | {yt['total_views']} views | {yt['total_likes']} likes (**{yt['like_rate_pct']}% like rate**) | {yt['total_comments']} comments | Top video: _{yt.get('top_title', '')}_ ({yt.get('top_views', 0)} views)"
        )

    if len(report_lines) == 2:
        report_lines.append("- No analytics API stats returned yet — verify `META_IG_ACCESS_TOKEN` matches Vercel exactly.")
    else:
        gemini_tips = generate_gemini_upgrades(
            "\n".join(report_lines),
            os.environ.get("GEMINI_API_KEY", "").strip(),
        )
        if gemini_tips:
            report_lines.extend(["", "### Gemini Self-Upgrade Recommendations for Tomorrow", gemini_tips])

    summary = "\n".join(report_lines)
    print(summary)

    gh_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if gh_summary:
        with open(gh_summary, "a", encoding="utf-8") as fh:
            fh.write(summary + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
