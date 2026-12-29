#!/usr/bin/env python3
"""
Socialwala 3-Part Viral Opportunity Countdown Reel (1080x1920 H.264/AAC MP4).
- Picks 3 real opportunities (Jobs / Internships / Hackathons) passed in JSON.
- Exact structure:
  Hook -> (#1 Suspense -> #1 Typewriter Reveal & Details)
       -> (#2 Suspense -> #2 Typewriter Reveal & Details)
       -> (#3 Suspense -> #3 Typewriter Reveal & Details)
       -> Save/Links CTA
- Real frame-by-frame typewriter animation with blinking cursor + tilted corner cutout stickers.
- Zero AI voiceover: mechanical typing clicks + whoosh cuts + pop-up blips + sub-hit bass drops.
"""

from __future__ import annotations

import argparse
import asyncio
import datetime
import json
import os
import re
import subprocess
import tempfile
import textwrap
import urllib.error
import urllib.request
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont

WIDTH = 1080
HEIGHT = 1920
ASSETS_DIR = Path(__file__).resolve().parent / "assets"

DAILY_TEMPLATES = [
    {
        "name": "Editorial Warm",
        "hook_bg": (14, 15, 18),
        "hook_accent": (217, 240, 90),
        "detail_bg": (245, 244, 240),
        "detail_grid": (230, 228, 222),
        "detail_card": (255, 255, 255),
        "detail_card_border": (224, 222, 214),
        "detail_ink": (16, 17, 20),
        "detail_pill_bg": (217, 240, 90),
        "detail_pill_ink": (14, 15, 18),
        "cta_bg": (217, 240, 90),
        "cta_ink": (14, 15, 18),
        "parts": [
            {"bg": (240, 84, 35), "ink": (255, 255, 255), "accent": (217, 240, 90)},
            {"bg": (27, 90, 232), "ink": (255, 255, 255), "accent": (246, 222, 78)},
            {"bg": (18, 19, 22), "ink": (255, 255, 255), "accent": (217, 240, 90)},
        ],
    },
    {
        "name": "Cyber Dark",
        "hook_bg": (10, 12, 18),
        "hook_accent": (34, 211, 238),
        "detail_bg": (14, 17, 24),
        "detail_grid": (28, 34, 48),
        "detail_card": (24, 28, 40),
        "detail_card_border": (46, 56, 78),
        "detail_ink": (244, 246, 252),
        "detail_pill_bg": (34, 211, 238),
        "detail_pill_ink": (10, 12, 18),
        "cta_bg": (34, 211, 238),
        "cta_ink": (10, 12, 18),
        "parts": [
            {"bg": (109, 40, 217), "ink": (255, 255, 255), "accent": (34, 211, 238)},
            {"bg": (15, 118, 110), "ink": (255, 255, 255), "accent": (217, 240, 90)},
            {"bg": (24, 24, 38), "ink": (255, 255, 255), "accent": (244, 114, 182)},
        ],
    },
    {
        "name": "Poster Lime",
        "hook_bg": (193, 234, 8),
        "hook_accent": (18, 19, 22),
        "detail_bg": (255, 255, 255),
        "detail_grid": (236, 236, 236),
        "detail_card": (247, 248, 244),
        "detail_card_border": (20, 20, 19),
        "detail_ink": (14, 15, 18),
        "detail_pill_bg": (193, 234, 8),
        "detail_pill_ink": (14, 15, 18),
        "cta_bg": (14, 15, 18),
        "cta_ink": (193, 234, 8),
        "parts": [
            {"bg": (193, 234, 8), "ink": (14, 15, 18), "accent": (14, 15, 18)},
            {"bg": (255, 90, 0), "ink": (255, 255, 255), "accent": (255, 255, 255)},
            {"bg": (16, 17, 20), "ink": (255, 255, 255), "accent": (193, 234, 8)},
        ],
    },
    {
        "name": "Cobalt Studio",
        "hook_bg": (27, 90, 232),
        "hook_accent": (244, 208, 63),
        "detail_bg": (241, 245, 255),
        "detail_grid": (220, 228, 248),
        "detail_card": (255, 255, 255),
        "detail_card_border": (198, 212, 244),
        "detail_ink": (15, 23, 42),
        "detail_pill_bg": (244, 208, 63),
        "detail_pill_ink": (15, 23, 42),
        "cta_bg": (244, 208, 63),
        "cta_ink": (15, 23, 42),
        "parts": [
            {"bg": (27, 90, 232), "ink": (255, 255, 255), "accent": (244, 208, 63)},
            {"bg": (185, 28, 28), "ink": (255, 255, 255), "accent": (255, 255, 255)},
            {"bg": (244, 208, 63), "ink": (15, 23, 42), "accent": (15, 23, 42)},
        ],
    },
    {
        "name": "Warm Cream",
        "hook_bg": (24, 56, 46),
        "hook_accent": (230, 184, 76),
        "detail_bg": (250, 246, 238),
        "detail_grid": (234, 227, 214),
        "detail_card": (255, 255, 255),
        "detail_card_border": (224, 214, 198),
        "detail_ink": (20, 20, 19),
        "detail_pill_bg": (217, 119, 87),
        "detail_pill_ink": (255, 255, 255),
        "cta_bg": (24, 56, 46),
        "cta_ink": (250, 246, 238),
        "parts": [
            {"bg": (217, 119, 87), "ink": (255, 255, 255), "accent": (250, 246, 238)},
            {"bg": (24, 56, 46), "ink": (255, 255, 255), "accent": (230, 184, 76)},
            {"bg": (230, 184, 76), "ink": (20, 20, 19), "accent": (20, 20, 19)},
        ],
    },
]

PART_PALETTES = DAILY_TEMPLATES[0]["parts"]


def pick_daily_template(project: dict) -> tuple[dict, int]:
    """Rotate deterministically through 5 distinct video templates every single day."""
    today_idx = datetime.datetime.utcnow().timetuple().tm_yday
    id_str = str(project.get("id") or "")
    # Extract dayOffset suffix (-dN) if present so back-to-back renders also rotate templates
    m = re.search(r"-d(\d+)$", id_str)
    offset = int(m.group(1)) if m else 0
    idx = (today_idx + offset) % len(DAILY_TEMPLATES)
    return DAILY_TEMPLATES[idx], idx


def load_font(size: int, style: str = "bold") -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    display_font = ASSETS_DIR / "fonts" / "Anton-Regular.ttf"
    if style == "display" and display_font.exists():
        return ImageFont.truetype(str(display_font), size=size)
    if style == "mono":
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf",
            "/System/Library/Fonts/Supplemental/Courier New Bold.ttf",
        ]
    elif style == "light":
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/System/Library/Fonts/Supplemental/Arial.ttf",
        ]
    else:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def text_size(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont) -> tuple[int, int]:
    bbox = draw.textbbox((0, 0), text, font=font)
    return bbox[2] - bbox[0], bbox[3] - bbox[1]


def paste_cutout_sticker(
    canvas: Image.Image, asset_rel: str, cx: int, cy: int, max_size: int, angle: float
) -> None:
    """Paste a tiny tilted framed cutout sticker (not a full-screen banner!)."""
    path = ASSETS_DIR / asset_rel
    if not path.exists():
        return
    try:
        src = Image.open(path).convert("RGBA")
        # Crop center square so it acts as a crisp badge cutout
        sw, sh = src.size
        side = min(sw, sh)
        crop = src.crop(((sw - side) // 2, (sh - side) // 2, (sw + side) // 2, (sh + side) // 2))
        crop = crop.resize((max_size, max_size), Image.Resampling.LANCZOS)

        # White sticker border + dark offset drop
        pad = 12
        sticker = Image.new("RGBA", (max_size + pad * 2, max_size + pad * 2), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sticker)
        sd.rounded_rectangle(
            [0, 0, max_size + pad * 2 - 1, max_size + pad * 2 - 1],
            radius=28,
            fill=(255, 255, 255, 255),
            outline=(14, 15, 18, 255),
            width=4,
        )
        mask = Image.new("L", (max_size, max_size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, max_size, max_size], radius=18, fill=255)
        sticker.paste(crop, (pad, pad), mask)

        rotated = sticker.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        canvas.paste(rotated, (cx - rotated.width // 2, cy - rotated.height // 2), rotated)
    except Exception:
        pass


def draw_hook_frame(text_slice: str, cursor_on: bool, tpl: dict | None = None) -> Image.Image:
    t = tpl or DAILY_TEMPLATES[0]
    hook_bg = t["hook_bg"]
    hook_accent = t["hook_accent"]
    is_light_bg = (hook_bg[0] * 0.299 + hook_bg[1] * 0.587 + hook_bg[2] * 0.114) > 150
    hook_ink = (14, 15, 18) if is_light_bg else (255, 255, 255)
    tag_ink = (255, 255, 255) if (hook_accent[0] * 0.299 + hook_accent[1] * 0.587 + hook_accent[2] * 0.114) < 120 else (14, 15, 18)

    img = Image.new("RGB", (WIDTH, HEIGHT), hook_bg)
    draw = ImageDraw.Draw(img)

    f_tag = load_font(30, "mono")
    f_big = load_font(92, "bold")
    f_sub = load_font(38, "light")

    # Small crisp top live tag
    draw.rounded_rectangle([84, 280, 390, 342], radius=31, fill=hook_accent)
    draw.text((116, 294), "3 LIVE DROPS", fill=tag_ink, font=f_tag)

    display = text_slice + ("|" if cursor_on else "")
    wrapped = textwrap.wrap(display, width=14)[:4]
    y = 660
    for ln in wrapped:
        draw.text((84, y), ln, fill=hook_ink, font=f_big)
        y += 116

    draw.text((84, 1340), "Wait till you see 01 ->", fill=hook_accent, font=f_sub)
    return img


def draw_suspense_frame(rank: int, category: str, teaser: str, pal: dict) -> Image.Image:
    img = Image.new("RGB", (WIDTH, HEIGHT), pal["bg"])
    draw = ImageDraw.Draw(img)

    f_num = load_font(440, "display")
    f_cat = load_font(38, "mono")
    f_tease = load_font(46, "bold")

    # Tall premium display number with NO '#' symbol
    num_str = f"{rank:02d}"
    nb0 = draw.textbbox((0, 0), num_str, font=f_num)
    nw = nb0[2] - nb0[0]
    nh = nb0[3] - nb0[1]
    nx = (WIDTH - nw) // 2 - nb0[0]
    ny = 490 - nb0[1]
    draw.text((nx, ny), num_str, fill=pal["accent"], font=f_num)

    # Measure exact rendered bottom pixel so text NEVER overlaps the number
    exact_bottom = 490 + nh

    cat_str = category.upper()[:22]
    cb0 = draw.textbbox((0, 0), cat_str, font=f_cat)
    cw = cb0[2] - cb0[0]
    ch = cb0[3] - cb0[1]
    cat_y = exact_bottom + 76
    # Subtle pill frame behind category
    pad_x, pad_y = 34, 14
    draw.rounded_rectangle(
        [(WIDTH - cw) // 2 - pad_x, cat_y - pad_y, (WIDTH + cw) // 2 + pad_x, cat_y + ch + pad_y],
        radius=999,
        outline=pal["ink"],
        width=3,
    )
    draw.text(((WIDTH - cw) // 2 - cb0[0], cat_y - cb0[1]), cat_str, fill=pal["ink"], font=f_cat)

    t_lines = textwrap.wrap(teaser, width=22)[:2]
    ty = cat_y + ch + 74
    for ln in t_lines:
        tw, _ = text_size(draw, ln, f_tease)
        draw.text(((WIDTH - tw) // 2, ty), ln, fill=pal["ink"], font=f_tease)
        ty += 66

    return img


def draw_detail_typed_frame(
    rank: int,
    item: dict,
    pal: dict,
    progress: float,
    cursor_on: bool,
    sticker_rel: str,
    tpl: dict | None = None,
) -> Image.Image:
    """Progressive typewriter reveal of the REAL opportunity details + corner cutout sticker."""
    t = tpl or DAILY_TEMPLATES[0]
    img = Image.new("RGB", (WIDTH, HEIGHT), t["detail_bg"])
    draw = ImageDraw.Draw(img)

    # Subtle 54px editorial grid
    for x in range(0, WIDTH + 1, 54):
        draw.line([(x, 0), (x, HEIGHT)], fill=t["detail_grid"], width=1)
    for y in range(0, HEIGHT + 1, 54):
        draw.line([(0, y), (WIDTH, y)], fill=t["detail_grid"], width=1)

    # Top rank bar
    f_badge = load_font(30, "mono")
    f_title = load_font(68, "bold")
    f_meta = load_font(36, "light")
    f_mono = load_font(30, "mono")
    f_url = load_font(30, "mono")

    draw.rounded_rectangle([72, 236, 390, 300], radius=32, fill=pal["bg"])
    cat_label = f"{rank:02d}  {str(item.get('category', 'DROP')).upper()[:12]}"
    draw.text((100, 251), cat_label, fill=pal["ink"], font=f_badge)

    # Title typewriter reveal (0%..58% of progress)
    full_title = str(item.get("title") or "Live Opportunity").strip()
    t_frac = min(1.0, progress / 0.58)
    shown_title = full_title[: max(1, int(round(len(full_title) * t_frac)))]
    if t_frac < 1.0 and cursor_on:
        shown_title += "|"
    t_lines = textwrap.wrap(shown_title, width=18)[:4]
    y = 370
    for ln in t_lines:
        draw.text((72, y), ln, fill=t["detail_ink"], font=f_title)
        y += 86

    # Crisp accent divider
    y += 18
    draw.rectangle([72, y, 220, y + 10], fill=pal["bg"])
    y += 42

    # Details reveal (45%..90% of progress)
    details = [
        f"ORG      :  {str(item.get('organizer') or 'Verified')[:24]}",
        f"LOCATION :  {str(item.get('location') or 'Online')[:24]}",
        f"PERK/PAY :  {str(item.get('perk') or 'Open now')[:24]}",
        f"DEADLINE :  {str(item.get('deadline') or 'Apply fast')[:24]}",
    ]
    if progress >= 0.45:
        d_frac = min(1.0, (progress - 0.45) / 0.45)
        full_block = "\n".join(details)
        shown_chars = max(1, int(round(len(full_block) * d_frac)))
        shown_lines = full_block[:shown_chars].split("\n")
        for i, ln in enumerate(shown_lines):
            suffix = "|" if (d_frac < 1.0 and i == len(shown_lines) - 1 and cursor_on) else ""
            draw.rounded_rectangle([72, y - 6, WIDTH - 72, y + 54], radius=14, fill=t["detail_card"], outline=t["detail_card_border"], width=2)
            draw.text((98, y + 8), ln + suffix, fill=t["detail_ink"], font=f_mono)
            y += 74

    # Small tilted corner meme/anime cutout badge (fun artifact, NOT a full ad banner!)
    if progress >= 0.35:
        paste_cutout_sticker(img, sticker_rel, WIDTH - 196, 1210, 210, angle=-7 if rank % 2 else 7)

    # Prominent Apply Link Pill (cleanly inside safe zone)
    clean_url = str(item.get("url") or "devengers.org/jobs").replace("https://", "").replace("http://", "").replace("www.", "")
    if len(clean_url) > 32:
        clean_url = clean_url[:29] + "..."
    px, py, pw, ph = 72, 1365, WIDTH - 144, 118
    draw.rounded_rectangle([px + 8, py + 8, px + pw + 8, py + ph + 8], radius=24, fill=(14, 15, 18))
    draw.rounded_rectangle([px, py, px + pw, py + ph], radius=24, fill=t["detail_pill_bg"], outline=(14, 15, 18), width=4)
    draw.text((px + 30, py + 16), "APPLY LINK (ALSO IN CAPTION)", fill=t["detail_pill_ink"], font=load_font(22, "bold"))
    draw.text((px + 30, py + 54), clean_url, fill=t["detail_pill_ink"], font=f_url)

    return img


def draw_cta_frame(tpl: dict | None = None) -> Image.Image:
    t = tpl or DAILY_TEMPLATES[0]
    img = Image.new("RGB", (WIDTH, HEIGHT), t["cta_bg"])
    draw = ImageDraw.Draw(img)
    f_l = load_font(76, "light")
    f_b = load_font(104, "bold")
    lines = [("All 3 apply links", f_l), ("IN CAPTION", f_b), ("Save before deadlines", f_l)]
    heights = [text_size(draw, txt, f)[1] for txt, f in lines]
    y = HEIGHT // 2 - (sum(heights) + 30 * (len(lines) - 1)) // 2
    for (txt, f), h in zip(lines, heights):
        w, _ = text_size(draw, txt, f)
        draw.text(((WIDTH - w) // 2, y), txt, fill=t["cta_ink"], font=f)
        y += h + 30
    return img


def encode_sequence_to_mp4(frames_dir: Path, fps: int, out_mp4: Path) -> None:
    subprocess.run(
        [
            "ffmpeg", "-y", "-framerate", str(fps),
            "-i", str(frames_dir / "frame_%04d.png"),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
            "-pix_fmt", "yuv420p", "-r", "30", "-an",
            str(out_mp4),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def generate_sfx_wavs(tmp_dir: Path) -> dict[str, Path]:
    sfx: dict[str, Path] = {}

    def make(name: str, src: str, af: str) -> None:
        p = tmp_dir / f"{name}.wav"
        subprocess.run(
            ["ffmpeg", "-y", "-f", "lavfi", "-i", src, "-af", af, "-ar", "44100", "-ac", "2", str(p)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        sfx[name] = p

    # 1. Three pitch-varied mechanical keyboard tactile clacks (Cherry MX style, natural non-robotic typing)
    make("key_low", "anoisesrc=color=white:amplitude=0.7:sample_rate=44100:duration=0.042",
         "bandpass=f=1850:width_type=h:w=1100,afade=t=in:st=0:d=0.002,afade=t=out:st=0.006:d=0.036,volume=0.34")
    make("key_mid", "anoisesrc=color=white:amplitude=0.7:sample_rate=44100:duration=0.038",
         "bandpass=f=2450:width_type=h:w=1250,afade=t=in:st=0:d=0.002,afade=t=out:st=0.005:d=0.033,volume=0.32")
    make("key_hi", "anoisesrc=color=white:amplitude=0.65:sample_rate=44100:duration=0.034",
         "bandpass=f=3100:width_type=h:w=1400,afade=t=in:st=0:d=0.002,afade=t=out:st=0.004:d=0.030,volume=0.30")
    # 2. Screen-change sliding swoosh (smooth air-slide Doppler feel for card transitions)
    make("slide", "anoisesrc=color=pink:amplitude=0.9:sample_rate=44100:duration=0.34",
         "bandpass=f=950:width_type=h:w=700,afade=t=in:st=0:d=0.08,afade=t=out:st=0.11:d=0.23,volume=0.46")
    # 3. Crisp transition whoosh
    make("whoosh", "anoisesrc=color=pink:amplitude=0.8:sample_rate=44100:duration=0.24",
         "bandpass=f=1800:width_type=h:w=1100,afade=t=in:st=0:d=0.04,afade=t=out:st=0.06:d=0.18,volume=0.38")
    # 4. Pop-up blip (UI card / sticker entrance)
    make("pop", "aevalsrc=exprs='0.52*sin(2*PI*(360+1040*t)*t)*exp(-24*t)':s=44100:d=0.13", "volume=0.48")
    # 5. Sub-hit bass punch (weight on Hook / 01-02-03 / CTA without drowning voice)
    make("hit", "aevalsrc=exprs='0.75*sin(2*PI*(122*exp(-6*t))*t)*exp(-5.4*t)':s=44100:d=0.42", "lowpass=f=220,volume=0.46")
    # 6. Bright chime ding (apply link ready cue)
    make("ding", "aevalsrc=exprs='0.34*(sin(2*PI*1046.5*t)+0.5*sin(2*PI*1567.98*t))*exp(-8*t)':s=44100:d=0.36", "volume=0.34")

    return sfx


_VOICE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{8,64}$")


DEFAULT_FREE_ELEVENLABS_VOICE = "nPczCjzI2devNBz1zQrb"  # Brian (smooth premade multilingual v2 voice for Hinglish)
BACKUP_FREE_ELEVENLABS_VOICE = "pNInz6obpgDQGcFmaJgB"   # Adam (premade backup)


async def synthesize_voice_mp3(text: str, out_path: Path, edge_voice: str = "en-IN-PrabhatNeural") -> str | None:
    """
    Permanent 3-layer voice fallback so a video NEVER renders silently:
      1. Owner's configured ELEVENLABS_VOICE_ID
      2. ElevenLabs free premade voice (Adam) on 402 paid_plan_required
      3. Free Edge-TTS Indian English neural voice (+18% fast cadence)
    """
    # Use native Indian English male Edge-TTS with energetic viral Shorts prosody (+18% rate, +4Hz pitch)
    try:
        comm = edge_tts.Communicate(text=text, voice="en-IN-PrabhatNeural", rate="+18%", pitch="+4Hz")
        await comm.save(str(out_path))
        if out_path.exists() and out_path.stat().st_size > 512:
            print(f"Voice OK: Edge-TTS (en-IN-PrabhatNeural +18% +4Hz, {out_path.stat().st_size} bytes)")
            return "edge-tts:en-IN-PrabhatNeural"
    except Exception as exc:
        print(f"Edge-TTS Indian English failed: {type(exc).__name__}")

    # Backup: ElevenLabs (Brian -> Adam -> custom)
    api_key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    raw_voice_id = os.environ.get("ELEVENLABS_VOICE_ID", "")
    voice_id = re.sub(r"[^a-zA-Z0-9_-]", "", raw_voice_id)

    if api_key:
        # Default directly to Brian (premade free API voice, crisp on eleven_multilingual_v2 Hinglish)
        candidates: list[str] = [DEFAULT_FREE_ELEVENLABS_VOICE, BACKUP_FREE_ELEVENLABS_VOICE]
        if voice_id and _VOICE_ID_RE.match(voice_id) and voice_id not in candidates:
            candidates.append(voice_id)

        for vid in candidates:
            url = f"https://api.elevenlabs.io/v1/text-to-speech/{vid}"
            for model_id in ("eleven_multilingual_v2", "eleven_turbo_v2_5"):
                payload = json.dumps({
                    "text": text,
                    "model_id": model_id,
                    "voice_settings": {
                        "stability": 0.45,
                        "similarity_boost": 0.80,
                        "style": 0.25,
                        "use_speaker_boost": True,
                    },
                }).encode("utf-8")
                req = urllib.request.Request(
                    url,
                    data=payload,
                    method="POST",
                    headers={
                        "xi-api-key": api_key,
                        "Content-Type": "application/json",
                        "Accept": "audio/mpeg",
                    },
                )
                try:
                    with urllib.request.urlopen(req, timeout=30) as resp:
                        audio = resp.read()
                        if len(audio) > 512:
                            out_path.write_bytes(audio)
                            label = (
                                "premade-brian"
                                if vid == DEFAULT_FREE_ELEVENLABS_VOICE
                                else "premade-adam"
                                if vid == BACKUP_FREE_ELEVENLABS_VOICE
                                else "custom"
                            )
                            print(f"Voice OK: ElevenLabs {label} ({model_id}, {len(audio)} bytes)")
                            return f"elevenlabs:{label}"
                except urllib.error.HTTPError as exc:
                    detail = ""
                    try:
                        detail = exc.read().decode("utf-8", errors="ignore")[:160].replace(api_key, "[redacted]")
                    except Exception:
                        pass
                    print(f"ElevenLabs HTTPError {exc.code} ({vid}/{model_id}): {detail}")
                    if exc.code in (401, 403):
                        break
                    if exc.code == 402:
                        # Skip straight to next voice candidate (e.g., free premade voice)
                        break
                except (urllib.error.URLError, TimeoutError, OSError) as exc:
                    print(f"ElevenLabs error ({vid}/{model_id}): {type(exc).__name__}")
                    break

    return None


def ffprobe_duration(path: Path) -> float:
    try:
        res = subprocess.run(
            [
                "ffprobe", "-v", "error", "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1", str(path),
            ],
            check=True, capture_output=True, text=True,
        )
        return max(0.5, float(res.stdout.strip()))
    except Exception:
        return 3.5


def speed_up_audio(src: Path, dst: Path, tempo: float = 1.04) -> Path:
    """Polish voiceover with crisp studio presence EQ + gentle compression & subtle tempo punch."""
    try:
        af = (
            f"atempo={tempo:.2f},"
            "highpass=f=85,"
            "equalizer=f=3200:t=q:w=1.4:g=3.0,"
            "acompressor=threshold=-16dB:ratio=2.5:attack=5:release=60"
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(src),
                "-af", af,
                "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "3",
                str(dst),
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        if dst.exists() and dst.stat().st_size > 512:
            return dst
    except Exception:
        pass
    return src


def humanize_perk_for_speech(perk: str) -> str:
    """Turn stiff currency strings into natural spoken Indian English."""
    raw = str(perk or "").strip()
    if not raw:
        return ""
    lower = raw.lower()
    if any(skip in lower for skip in ("ctc disclosed", "open now", "full time", "online", "competitive")):
        return ""

    # "$125,000 - $135,000 USD / year" -> "125 to 135K dollars a year"
    range_usd = re.search(r"\$\s*([\d,]+)\s*[-–to]+\s*\$?\s*([\d,]+)", raw)
    if range_usd:
        n1 = int(range_usd.group(1).replace(",", ""))
        n2 = int(range_usd.group(2).replace(",", ""))
        if n1 >= 1000 and n2 >= 1000:
            v1 = f"{n1 // 1000}" if n1 % 1000 == 0 else f"{n1 / 1000:.1f}"
            v2 = f"{n2 // 1000}" if n2 % 1000 == 0 else f"{n2 / 1000:.1f}"
            suffix = " a year" if "year" in lower or "/yr" in lower else ""
            return f"{v1} to {v2}K dollars{suffix}"

    # "$25,000 Prize Pool" -> "25K dollars in prizes"
    single_usd = re.search(r"\$\s*([\d,]+)", raw)
    if single_usd:
        n = int(single_usd.group(1).replace(",", ""))
        label = f"{n // 1000}K" if n >= 1000 and n % 1000 == 0 else (f"{n / 1000:.1f}K" if n >= 1000 else str(n))
        return f"{label} dollars in prizes" if "prize" in lower else f"{label} dollars"

    # "₹25,000" / "₹1,50,000" -> "25 thousand rupees" / "1.5 lakh rupees"
    single_inr = re.search(r"(?:₹|rs\.?|inr)\s*([\d,]+)", raw, re.I)
    if single_inr:
        n = int(single_inr.group(1).replace(",", ""))
        if n >= 100000:
            lakhs = n / 100000
            val = f"{int(lakhs)}" if n % 100000 == 0 else f"{lakhs:.1f}"
            return f"{val} lakh rupees"
        if n >= 1000:
            th = n / 1000
            val = f"{int(th)}" if n % 1000 == 0 else f"{th:.1f}"
            return f"{val} thousand rupees"
        return f"{n} rupees"

    return raw.replace("USD", "dollars").replace("INR", "rupees").replace("/", " per ")


def build_natural_spoken_script(opp: dict, rank: int = 1) -> str:
    """Natural Indian English script strictly synced to on-screen rank (01/02/03)."""
    cat = str(opp.get("category") or "").lower()
    title = str(opp.get("title") or "this opening").strip()
    org = str(opp.get("organizer") or "a top team").strip()
    loc = str(opp.get("location") or "online").strip()
    spoken_perk = humanize_perk_for_speech(str(opp.get("perk") or ""))
    deadline = str(opp.get("deadline") or "soon").strip()

    openers = {1: "First up", 2: "Second", 3: "And finally"}
    lead = openers.get(rank, f"Number {rank}")

    if "hack" in cat or "quiz" in cat or "event" in cat or "comp" in cat:
        kind = "a quiz" if "quiz" in cat else "a hackathon"
        prize_part = f", with {spoken_perk}" if spoken_perk else ""
        return (
            f"{lead}, {kind}: {title}, happening {loc}{prize_part}. "
            f"Registration is free, so apply before {deadline}."
        )
    if "intern" in cat or "intern" in title.lower():
        offer_part = f", offering {spoken_perk}" if spoken_perk else ""
        return (
            f"{lead}, an internship at {org} for {title}, based in {loc}{offer_part}. "
            f"Applications close on {deadline}."
        )
    pkg_part = f", offering {spoken_perk}" if spoken_perk else ""
    return (
        f"{lead}, a job opening for {title} at {org}, {loc}{pkg_part}. "
        f"Don't miss the deadline on {deadline}."
    )


async def render_project(input_path: Path, output_path: Path, edge_voice: str) -> None:
    project = json.loads(input_path.read_text(encoding="utf-8"))
    music_enabled = bool(project.get("musicEnabled", True))
    sfx_enabled = bool(project.get("sfxEnabled", True))

    opportunities = project.get("opportunities") or []
    if not opportunities:
        # Fallback cleanly from scenes if called via legacy JSON
        scenes = project.get("scenes") or []
        opportunities = [
            {
                "category": s.get("label", "DROP"),
                "title": s.get("headline", "Live Opportunity"),
                "organizer": project.get("brandHandle", "Devengers"),
                "location": "Online / Remote",
                "perk": (s.get("chips") or ["Open now"])[0],
                "deadline": "Apply soon",
                "url": project.get("urlBadge", "https://www.devengers.org/jobs"),
            }
            for s in scenes[:3]
        ]
    opportunities = opportunities[:3]

    daily_tpl, tpl_idx = pick_daily_template(project)
    print(f"Daily Video Template: {daily_tpl['name']} (#{tpl_idx + 1}/{len(DAILY_TEMPLATES)})")
    all_stickers = ["memes/6.webp", "dsa/1.jpg", "memes/5.webp", "memes/4.webp", "dsa/2.jpg", "memes/3.webp", "dsa/3.jpg"]
    stickers = [all_stickers[(tpl_idx + i * 2) % len(all_stickers)] for i in range(3)]

    output_path.parent.mkdir(parents=True, exist_ok=True)
    (output_path.parent / "captions.vtt").write_text("WEBVTT\n\n", encoding="utf-8")

    with tempfile.TemporaryDirectory(prefix="socialwala_reel_") as tmp:
        tmp_dir = Path(tmp)
        segment_paths: list[Path] = []
        sfx_events: list[tuple[float, str]] = []
        voice_events: list[tuple[float, Path]] = []
        cumulative = 0.0
        fps = 12  # Crisp snappy typewriter cadence, super fast encode

        # Permanent 3-layer voiceover: Adam -> custom ElevenLabs -> Edge-TTS (+18%)
        edge_choice = edge_voice if edge_voice and edge_voice != "none" else "en-IN-PrabhatNeural"

        # 1. Hook — jump straight into the #1 viral opportunity / hackathon (zero slow intro!)
        top_opp = opportunities[0]
        top_perk_spoken = humanize_perk_for_speech(str(top_opp.get("perk") or ""))
        top_cat = str(top_opp.get("category") or "Opportunity").strip()
        top_title = str(top_opp.get("title") or "This opening").strip()

        if top_perk_spoken:
            hook_spoken = f"STOP scrolling! {top_perk_spoken} up for grabs — {top_title} is LIVE right now, plus two more drops!"
            hook_text = f"{top_perk_spoken.upper()}\n+ 2 live drops!"
        else:
            hook_spoken = f"STOP scrolling! {top_cat} alert — {top_title} is LIVE right now, plus two more drops!"
            hook_text = f"{top_cat.upper()} ALERT\n+ 2 live drops!"

        hook_vo_raw = tmp_dir / "vo_hook_raw.mp3"
        hook_vo_fast = tmp_dir / "vo_hook.mp3"
        hook_has_vo = await synthesize_voice_mp3(hook_spoken, hook_vo_raw, edge_choice)
        hook_audio_path = speed_up_audio(hook_vo_raw, hook_vo_fast, 1.04) if hook_has_vo else None
        hook_dur = (ffprobe_duration(hook_audio_path) + 0.22) if hook_audio_path else 2.4
        if hook_audio_path:
            voice_events.append((0.06, hook_audio_path))

        hook_dir = tmp_dir / "seg_hook"
        hook_dir.mkdir()
        hook_frames = max(12, int(round(hook_dur * fps)))
        for f_idx in range(hook_frames):
            frac = min(1.0, (f_idx + 1) / max(1, hook_frames - 6))
            shown = hook_text[: max(1, int(round(len(hook_text) * frac)))]
            draw_hook_frame(shown, cursor_on=(f_idx % 4 < 2), tpl=daily_tpl).save(hook_dir / f"frame_{f_idx:04d}.png")
        hook_mp4 = tmp_dir / "seg_hook.mp4"
        encode_sequence_to_mp4(hook_dir, fps, hook_mp4)
        segment_paths.append(hook_mp4)
        sfx_events.append((0.0, "hit"))
        key_cycle = ("key_low", "key_mid", "key_hi", "key_mid")
        for k in range(10):
            ts_k = 0.10 + k * 0.11
            if ts_k < hook_dur - 0.25:
                sfx_events.append((ts_k, key_cycle[k % len(key_cycle)]))
        cumulative += hook_dur

        # 2. Three-part countdown: Suspense -> Typewriter Reveal + Details (duration strictly synced to voice!)
        for idx, opp in enumerate(opportunities):
            rank = idx + 1
            pal = daily_tpl["parts"][idx % len(daily_tpl["parts"])]
            sticker_rel = stickers[idx % len(stickers)]

            # 2a. Quick punchy suspense card (1.05s — energetic, zero dead air!)
            susp_dur = 1.05
            susp_dir = tmp_dir / f"seg_susp_{rank}"
            susp_dir.mkdir()
            susp_img = draw_suspense_frame(
                rank,
                str(opp.get("category") or "Opportunity"),
                f"{opp.get('location') or 'Online'} • {opp.get('perk') or 'Verified'}",
                pal,
            )
            susp_frames = max(8, int(round(susp_dur * fps)))
            for f_idx in range(susp_frames):
                susp_img.save(susp_dir / f"frame_{f_idx:04d}.png")
            susp_mp4 = tmp_dir / f"seg_susp_{rank}.mp4"
            encode_sequence_to_mp4(susp_dir, fps, susp_mp4)
            segment_paths.append(susp_mp4)
            sfx_events.append((cumulative, "slide"))
            sfx_events.append((cumulative + 0.06, "hit"))
            cumulative += susp_dur

            # 2b. Synthesize & speed up this opportunity's natural creator voiceover FIRST
            opp_vo_raw = tmp_dir / f"vo_opp_{rank}_raw.mp3"
            opp_vo_fast = tmp_dir / f"vo_opp_{rank}.mp3"
            spoken = build_natural_spoken_script(opp, rank)
            opp_has_vo = await synthesize_voice_mp3(spoken, opp_vo_raw, edge_choice)
            opp_audio_path = speed_up_audio(opp_vo_raw, opp_vo_fast, 1.04) if opp_has_vo else None
            det_dur = max(4.2, (ffprobe_duration(opp_audio_path) + 0.30)) if opp_audio_path else 4.6

            det_dir = tmp_dir / f"seg_det_{rank}"
            det_dir.mkdir()
            det_frames = max(24, int(round(det_dur * fps)))
            for f_idx in range(det_frames):
                prog = min(1.0, (f_idx + 1) / max(1, int(det_frames * 0.72)))
                draw_detail_typed_frame(rank, opp, pal, prog, cursor_on=(f_idx % 4 < 2), sticker_rel=sticker_rel, tpl=daily_tpl).save(
                    det_dir / f"frame_{f_idx:04d}.png"
                )
            det_mp4 = tmp_dir / f"seg_det_{rank}.mp4"
            encode_sequence_to_mp4(det_dir, fps, det_mp4)
            segment_paths.append(det_mp4)
            sfx_events.append((cumulative, "slide"))
            sfx_events.append((cumulative + 0.05, "pop"))
            # Producer-style realistic mechanical keyboard typing burst during typewriter reveal
            key_cycle = ("key_low", "key_mid", "key_hi", "key_mid")
            for k in range(12):
                ts_k = cumulative + 0.14 + k * 0.13
                if ts_k < cumulative + det_dur * 0.62:
                    sfx_events.append((ts_k, key_cycle[(k + rank) % len(key_cycle)]))
            sfx_events.append((cumulative + det_dur * 0.66, "ding"))
            if opp_audio_path:
                voice_events.append((cumulative + 0.08, opp_audio_path))
            cumulative += det_dur

        # 3. Closing CTA — strictly synced to its voiceover!
        cta_vo_raw = tmp_dir / "vo_cta_raw.mp3"
        cta_vo_fast = tmp_dir / "vo_cta.mp3"
        cta_has_vo = await synthesize_voice_mp3(
            "That's all for today! Follow for more daily opportunities.",
            cta_vo_raw,
            edge_choice,
        )
        cta_audio_path = speed_up_audio(cta_vo_raw, cta_vo_fast, 1.04) if cta_has_vo else None
        cta_dur = max(2.4, (ffprobe_duration(cta_audio_path) + 0.35)) if cta_audio_path else 2.4

        cta_dir = tmp_dir / "seg_cta"
        cta_dir.mkdir()
        cta_img = draw_cta_frame(tpl=daily_tpl)
        for f_idx in range(max(12, int(round(cta_dur * fps)))):
            cta_img.save(cta_dir / f"frame_{f_idx:04d}.png")
        cta_mp4 = tmp_dir / "seg_cta.mp4"
        encode_sequence_to_mp4(cta_dir, fps, cta_mp4)
        segment_paths.append(cta_mp4)
        sfx_events.append((cumulative, "slide"))
        sfx_events.append((cumulative + 0.08, "hit"))
        sfx_events.append((cumulative + 0.22, "ding"))
        if cta_audio_path:
            voice_events.append((cumulative + 0.08, cta_audio_path))
        cumulative += cta_dur

        # Concat all video segments
        concat_list = tmp_dir / "concat.txt"
        concat_list.write_text("\n".join(f"file '{p.as_posix()}'" for p in segment_paths), encoding="utf-8")
        raw_concat = tmp_dir / "concat_video.mp4"
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_list), "-c", "copy", str(raw_concat)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )

        total_dur = max(1.0, cumulative)

        if not music_enabled and not sfx_enabled and not voice_events:
            subprocess.run(
                ["ffmpeg", "-y", "-i", str(raw_concat), "-c", "copy", "-movflags", "+faststart", str(output_path)],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            return

        inputs = ["-i", str(raw_concat)]
        filter_parts: list[str] = []
        mix_labels: list[str] = []
        next_idx = 1

        if music_enabled:
            fade_out_start = max(0.2, total_dur - 1.2)
            pad_expr = (
                "0.14*sin(2*PI*174.61*t)+0.09*sin(2*PI*220.0*t)+"
                "0.07*sin(2*PI*261.63*t)+0.05*sin(2*PI*329.63*t)*(0.5+0.5*sin(2*PI*2.4*t))"
            )
            inputs += ["-f", "lavfi", "-i", f"aevalsrc=exprs='{pad_expr}':s=44100:d={total_dur:.3f}"]
            filter_parts.append(
                f"[{next_idx}:a]lowpass=f=1100,volume=0.14,"
                f"afade=t=in:st=0:d=0.3,afade=t=out:st={fade_out_start:.3f}:d=1.1,"
                f"aformat=sample_rates=44100:channel_layouts=stereo[music]"
            )
            mix_labels.append("[music]")
            next_idx += 1

        if sfx_enabled:
            sfx_files = generate_sfx_wavs(tmp_dir)
            # Keep total ffmpeg inputs safe while including all key/slide/hit/ding cues
            for s_idx, (ts, name) in enumerate(sfx_events[:80]):
                delay_ms = max(0, int(round(ts * 1000)))
                inputs += ["-i", str(sfx_files[name])]
                lbl = f"sfx{s_idx}"
                filter_parts.append(
                    f"[{next_idx}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                    f"adelay={delay_ms}|{delay_ms}[{lbl}]"
                )
                mix_labels.append(f"[{lbl}]")
                next_idx += 1

        # Optional cloned ElevenLabs voiceover layered cleanly above music/SFX
        for v_idx, (ts, vo_path) in enumerate(voice_events):
            delay_ms = max(0, int(round(ts * 1000)))
            inputs += ["-i", str(vo_path)]
            lbl = f"vo{v_idx}"
            filter_parts.append(
                f"[{next_idx}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume=1.45,adelay={delay_ms}|{delay_ms}[{lbl}]"
            )
            mix_labels.append(f"[{lbl}]")
            next_idx += 1

        audio_map = (
            mix_labels[0]
            if len(mix_labels) == 1
            else "[aout]"
        )
        if len(mix_labels) > 1:
            filter_parts.append(
                f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=0:normalize=0[aout]"
            )

        subprocess.run(
            [
                "ffmpeg", "-y", *inputs,
                "-filter_complex", ";".join(filter_parts),
                "-map", "0:v", "-map", audio_map,
                "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
                "-ar", "44100", "-ac", "2", "-shortest", "-movflags", "+faststart",
                str(output_path),
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Render 3-part suspense typewriter opportunity reel.")
    parser.add_argument("--input", required=True, help="Path to scene JSON file.")
    parser.add_argument("--output", required=True, help="Path to output MP4 file.")
    parser.add_argument("--voice", default="none", help="Unused in zero-voice mode.")
    args = parser.parse_args()
    asyncio.run(render_project(Path(args.input), Path(args.output), args.voice))


if __name__ == "__main__":
    main()
