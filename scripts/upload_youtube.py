#!/usr/bin/env python3
"""
Zero-dependency YouTube Shorts auto-uploader for Socialwala.
Uses official YouTube Data API v3 resumable upload with OAuth2 refresh token.
Costs 1,600 free quota units per upload (10,000 free units/day on Google Cloud).
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

VALID_PRIVACY = {"unlisted", "public", "private"}


def get_access_token(client_id: str, client_secret: str, refresh_token: str) -> str:
    payload = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    token = data.get("access_token")
    if not token:
        raise RuntimeError("Google OAuth response did not include access_token.")
    return token


def truncate_clean(text: str, max_len: int) -> str:
    text = " ".join(text.split()).strip()
    if len(text) <= max_len:
        return text
    if max_len <= 1:
        return text[:max_len]
    cut = text[: max_len - 1].rsplit(" ", 1)[0].strip()
    if not cut:
        cut = text[: max_len - 1].strip()
    return f"{cut}…"


def build_metadata(scenes_path: Path, privacy: str) -> dict:
    # Day 1 = 2026-12-29
    day_one = datetime.date(2026, 12, 29)
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5, minutes=30))).date()
    day_num = max(1, (today - day_one).days + 1)

    date_label = today.strftime("%B %d, %Y")
    items_lines: list[str] = []
    default_tags = [
        "Shorts",
        "Devengers",
        "Webhurry",
        "TechJobs",
        "Internships",
        "Hackathons",
        "Developers",
    ]
    tags = list(default_tags)
    title = f"Day {day_num}: Top 3 Dev Opportunities ({date_label}) #Shorts"

    if scenes_path.is_file():
        try:
            payload = json.loads(scenes_path.read_text(encoding="utf-8"))
            is_v2 = payload.get("schema") == "socialwala.video.v2"

            if is_v2:
                raw_title = str(payload.get("youtubeTitle") or "").strip()
                if raw_title:
                    title = truncate_clean(raw_title, 100)
                raw_tags = payload.get("youtubeTags")
                if isinstance(raw_tags, list):
                    cleaned_tags = [str(t).strip() for t in raw_tags if str(t).strip()]
                    if cleaned_tags:
                        tags = cleaned_tags[:15]
                raw_scenes = payload.get("scenes") or []
                for idx, scene in enumerate(raw_scenes[:5], start=1):
                    if not isinstance(scene, dict):
                        continue
                    headline = str(scene.get("headline") or scene.get("title") or "").strip()
                    body = str(scene.get("body") or "").strip()
                    if headline and body:
                        items_lines.append(f"{idx}. {headline} — {truncate_clean(body, 140)}")
                    elif headline:
                        items_lines.append(f"{idx}. {headline}")
                    elif body:
                        items_lines.append(f"{idx}. {truncate_clean(body, 140)}")
            else:
                raw_items = payload.get("items") or payload.get("opportunities") or payload.get("scenes") or []
                for idx, item in enumerate(raw_items[:3], start=1):
                    if not isinstance(item, dict):
                        continue
                    label = str(item.get("title") or item.get("heading") or "").strip()
                    url = str(item.get("url") or item.get("link") or "").strip()
                    if label and url.startswith(("https://", "http://")):
                        items_lines.append(f"{idx}. {label}\n   Apply: {url}")
                    elif label:
                        items_lines.append(f"{idx}. {label}")
        except Exception as exc:
            print(f"Warning: could not parse {scenes_path} for description ({exc})", file=sys.stderr)

    if len(title) > 100:
        title = truncate_clean(f"Day {day_num}: Top 3 Opportunities #Shorts", 100)

    desc_parts = [
        f"Day {day_num} — Top 3 developer opportunities for {date_label}:",
        "",
    ]
    if items_lines:
        desc_parts.extend(items_lines)
        desc_parts.append("")
    desc_parts.extend(
        [
            "More daily jobs, internships & hackathons: https://www.devengers.org",
            "Free on-device web tools: https://www.webhurry.com",
            "Daily WhatsApp Channel: https://whatsapp.com/channel/0029Vb8m2ZzHAdNWqpVR9A25",
            "",
            "#Shorts #Devengers #Webhurry #Coding #Hackathons #Internships #TechJobs",
        ]
    )

    return {
        "snippet": {
            "title": title,
            "description": "\n".join(desc_parts)[:5000],
            "tags": tags,
            "categoryId": "28",  # Science & Technology
            "defaultLanguage": "en",
        },
        "status": {
            "privacyStatus": privacy,
            "selfDeclaredMadeForKids": False,
        },
    }


def upload_video(video_path: Path, metadata: dict, access_token: str) -> str:
    video_bytes = video_path.read_bytes()
    init_body = json.dumps(metadata).encode("utf-8")

    init_req = urllib.request.Request(
        "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
        data=init_body,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": str(len(video_bytes)),
            "X-Upload-Content-Type": "video/mp4",
        },
        method="POST",
    )

    with urllib.request.urlopen(init_req, timeout=60) as init_resp:
        upload_url = init_resp.headers.get("Location")
    if not upload_url:
        raise RuntimeError("YouTube resumable upload did not return a Location header.")

    put_req = urllib.request.Request(
        upload_url,
        data=video_bytes,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "video/mp4",
            "Content-Length": str(len(video_bytes)),
        },
        method="PUT",
    )

    with urllib.request.urlopen(put_req, timeout=180) as put_resp:
        result = json.loads(put_resp.read().decode("utf-8"))

    video_id = result.get("id")
    if not video_id:
        raise RuntimeError("YouTube upload finished without returning a video ID.")
    return f"https://youtube.com/shorts/{video_id}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Upload Socialwala MP4 to YouTube Shorts")
    parser.add_argument("--video", required=True, help="Path to rendered MP4 file")
    parser.add_argument("--scenes", default="out/scenes.json", help="Path to scenes JSON")
    parser.add_argument("--privacy", default="", help="unlisted, public, or private")
    args = parser.parse_args()

    client_id = os.environ.get("YOUTUBE_CLIENT_ID", "").strip()
    client_secret = os.environ.get("YOUTUBE_CLIENT_SECRET", "").strip()
    refresh_token = os.environ.get("YOUTUBE_REFRESH_TOKEN", "").strip()

    if not client_id or not client_secret or not refresh_token:
        print("YouTube upload skipped: YOUTUBE_CLIENT_ID / SECRET / REFRESH_TOKEN not all set.")
        return 0

    privacy = (args.privacy or os.environ.get("YOUTUBE_PRIVACY_STATUS", "unlisted")).strip().lower()
    if privacy not in VALID_PRIVACY:
        privacy = "unlisted"

    video_path = Path(args.video)
    if not video_path.is_file():
        print(f"Error: video file not found: {video_path}", file=sys.stderr)
        return 1

    try:
        access_token = get_access_token(client_id, client_secret, refresh_token)
        metadata = build_metadata(Path(args.scenes), privacy)
        url = upload_video(video_path, metadata, access_token)
        print(f"Uploaded YouTube Short ({privacy}): {url}")
        summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary_path:
            with open(summary_path, "a", encoding="utf-8") as fh:
                fh.write(f"### YouTube Short Uploaded ({privacy})\n- URL: {url}\n- Title: {metadata['snippet']['title']}\n")
        return 0
    except urllib.error.HTTPError as exc:
        err_code = exc.code
        err_status = ""
        err_message = ""
        try:
            raw_body = exc.read().decode("utf-8", errors="replace")
            parsed = json.loads(raw_body)
            err_obj = parsed.get("error") if isinstance(parsed, dict) else None
            if isinstance(err_obj, dict):
                err_code = err_obj.get("code", exc.code)
                err_status = str(err_obj.get("status", "")).strip()
                err_message = str(err_obj.get("message", "")).strip()[:200]
        except Exception:
            pass
        details = ", ".join(
            part
            for part in [
                f"code={err_code}",
                f"status={err_status}" if err_status else "",
                f"message={err_message}" if err_message else "",
            ]
            if part
        )
        print(f"YouTube API HTTP {exc.code} ({details})", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"YouTube upload failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
