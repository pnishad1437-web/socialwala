#!/usr/bin/env python3
"""
Fast ~25.5s zero-voice Socialwala Reel Renderer (1080x1920 H.264/AAC MP4).
Composites the owner's real uploaded Devengers anime/meme/collage posters
with smooth zoompan motion, prominent direct apply links, rhythmic music bed,
and layered pop-up / whoosh / sub-hit / chime sound effects.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import subprocess
import tempfile
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH = 1080
HEIGHT = 1920
ASSETS_DIR = Path(__file__).resolve().parent / "assets"


def load_font(size: int, weight: str = "bold") -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if weight == "light":
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-ExtraLight.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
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


def fit_cover_9_16(src: Image.Image, bg_color: tuple[int, int, int] = (14, 15, 18)) -> Image.Image:
    """Place portrait/square artwork crisply onto a 1080x1920 editorial frame."""
    canvas = Image.new("RGB", (WIDTH, HEIGHT), bg_color)
    sw, sh = src.size
    ratio = sw / max(1, sh)

    if ratio < 0.85:
        # Tall poster (e.g., A4 webp): fill full vertical frame cleanly
        scale = max(WIDTH / sw, HEIGHT / sh)
        nw, nh = int(sw * scale), int(sh * scale)
        resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
        left = (nw - WIDTH) // 2
        top = (nh - HEIGHT) // 2
        canvas.paste(resized.crop((left, top, left + WIDTH, top + HEIGHT)), (0, 0))
    else:
        # Square poster (e.g., DSA anime 1:1): bold centered hero with matching sampled tint bg
        avg_px = src.resize((1, 1)).getpixel((0, 0))
        if isinstance(avg_px, tuple) and len(avg_px) >= 3:
            dark_bg = (max(10, avg_px[0] // 3), max(10, avg_px[1] // 3), max(10, avg_px[2] // 3))
            canvas = Image.new("RGB", (WIDTH, HEIGHT), dark_bg)
        target_w = WIDTH - 64
        scale = target_w / sw
        nw, nh = int(sw * scale), int(sh * scale)
        resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
        x = (WIDTH - nw) // 2
        y = (HEIGHT - nh) // 2 - 40
        # Bold offset editorial shadow behind square poster
        draw = ImageDraw.Draw(canvas)
        draw.rounded_rectangle([x + 14, y + 14, x + nw + 14, y + nh + 14], radius=28, fill=(10, 10, 12))
        mask = Image.new("L", (nw, nh), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, nw, nh], radius=28, fill=255)
        canvas.paste(resized, (x, y), mask)

    return canvas


def draw_link_pill(draw: ImageDraw.ImageDraw, label: str, url: str) -> None:
    """High-contrast bottom pill inside IG/YT safe zone showing exact apply/open link."""
    f_lbl = load_font(26, "bold")
    f_url = load_font(34, "bold")

    clean_url = url.replace("https://", "").replace("http://", "").replace("www.", "")
    if len(clean_url) > 34:
        clean_url = clean_url[:31] + "..."

    pw = WIDTH - 140
    ph = 128
    px = 70
    py = 1480 - ph  # Sits cleanly above YT Shorts / IG Reels bottom chrome

    # Solid black offset shadow + crisp white/lime pill
    draw.rounded_rectangle([px + 8, py + 8, px + pw + 8, py + ph + 8], radius=28, fill=(10, 10, 12))
    draw.rounded_rectangle([px, py, px + pw, py + ph], radius=28, fill=(217, 240, 90), outline=(14, 15, 18), width=4)

    draw.text((px + 34, py + 18), label.upper(), fill=(20, 20, 19), font=f_lbl)
    draw.text((px + 34, py + 58), clean_url, fill=(10, 10, 12), font=f_url)

    # Right dark circle arrow
    cx, cy, cr = px + pw - 60, py + ph // 2, 34
    draw.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(14, 15, 18))
    draw.line([(cx - 14, cy), (cx + 12, cy)], fill=(217, 240, 90), width=5)
    draw.line([(cx + 2, cy - 11), (cx + 13, cy)], fill=(217, 240, 90), width=5)
    draw.line([(cx + 2, cy + 11), (cx + 13, cy)], fill=(217, 240, 90), width=5)


def draw_hook_frame(headline: str, out_path: Path) -> None:
    img = Image.new("RGB", (WIDTH, HEIGHT), (240, 84, 35))
    draw = ImageDraw.Draw(img)
    wrapped = textwrap.wrap(headline, width=15)[:3]
    f_light = load_font(92, "light")
    f_heavy = load_font(104, "heavy")
    lines = [(ln, f_heavy if i == len(wrapped) - 1 else f_light) for i, ln in enumerate(wrapped)]
    heights = [text_size(draw, t, f)[1] for t, f in lines]
    y = HEIGHT // 2 - (sum(heights) + 28 * (len(lines) - 1)) // 2
    for (t, f), h in zip(lines, heights):
        w, _ = text_size(draw, t, f)
        draw.text(((WIDTH - w) // 2, y), t, fill=(255, 255, 255), font=f)
        y += h + 28
    img.save(out_path, "PNG")


def draw_cta_frame(domain: str, out_path: Path) -> None:
    img = Image.new("RGB", (WIDTH, HEIGHT), (217, 240, 90))
    draw = ImageDraw.Draw(img)
    f_l = load_font(82, "light")
    f_b = load_font(104, "heavy")
    lines = [("Links in caption", f_l), ("COPY & APPLY", f_b), (domain, f_l)]
    heights = [text_size(draw, t, f)[1] for t, f in lines]
    y = HEIGHT // 2 - (sum(heights) + 28 * (len(lines) - 1)) // 2
    for (t, f), h in zip(lines, heights):
        w, _ = text_size(draw, t, f)
        draw.text(((WIDTH - w) // 2, y), t, fill=(14, 15, 18), font=f)
        y += h + 28
    img.save(out_path, "PNG")


def build_asset_frame(asset_rel: str, pill_label: str, pill_url: str, out_path: Path) -> None:
    asset_path = ASSETS_DIR / asset_rel
    if asset_path.exists():
        src = Image.open(asset_path).convert("RGB")
        canvas = fit_cover_9_16(src)
    else:
        canvas = Image.new("RGB", (WIDTH, HEIGHT), (16, 18, 22))
    draw = ImageDraw.Draw(canvas)
    draw_link_pill(draw, pill_label, pill_url)
    canvas.save(out_path, "PNG")


def generate_sfx_wavs(tmp_dir: Path) -> dict[str, Path]:
    """Synthesize crisp, real-feeling motion-graphic SFX via FFmpeg lavfi."""
    sfx: dict[str, Path] = {}

    # 1. Whoosh sweep (transition cut)
    whoosh = tmp_dir / "whoosh.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "anoisesrc=color=pink:amplitude=0.75:sample_rate=44100:duration=0.25",
            "-af", "bandpass=f=1500:width_type=h:w=950,afade=t=in:st=0:d=0.05,afade=t=out:st=0.07:d=0.18,volume=0.45",
            "-ar", "44100", "-ac", "2", str(whoosh),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    sfx["whoosh"] = whoosh

    # 2. Pop-up blip (rising crisp bubble/UI pop)
    pop = tmp_dir / "pop.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "aevalsrc=exprs='0.55*sin(2*PI*(320+980*t)*t)*exp(-22*t)':s=44100:d=0.14",
            "-af", "volume=0.65",
            "-ar", "44100", "-ac", "2", str(pop),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    sfx["pop"] = pop

    # 3. Sub-hit / bass drop (hook & CTA punch)
    hit = tmp_dir / "hit.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "aevalsrc=exprs='0.75*sin(2*PI*(130*exp(-6*t))*t)*exp(-5.5*t)':s=44100:d=0.42",
            "-af", "lowpass=f=240,volume=0.7",
            "-ar", "44100", "-ac", "2", str(hit),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    sfx["hit"] = hit

    # 4. Bright chime ding (meme/feature reveal)
    ding = tmp_dir / "ding.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "aevalsrc=exprs='0.35*(sin(2*PI*1046.5*t)+0.5*sin(2*PI*1567.98*t))*exp(-8*t)':s=44100:d=0.38",
            "-af", "volume=0.55",
            "-ar", "44100", "-ac", "2", str(ding),
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    sfx["ding"] = ding

    return sfx


async def render_project(input_path: Path, output_path: Path, _voice: str) -> None:
    project = json.loads(input_path.read_text(encoding="utf-8"))
    music_enabled = bool(project.get("musicEnabled", True))
    sfx_enabled = bool(project.get("sfxEnabled", True))

    url_badge = str(project.get("urlBadge") or "devengers.org").replace("https://", "").replace("www.", "").split("/")[0]
    hook_text = (project.get("scenes") or [{}])[0].get("headline") or "Still applying\nthe old way?"

    output_path.parent.mkdir(parents=True, exist_ok=True)
    (output_path.parent / "captions.vtt").write_text("WEBVTT\n\n", encoding="utf-8")

    # Fast, punchy ~25.5s reel sequence using ALL 9 real uploaded posters/memes
    shots = [
        ("hook", "", "", "", 2.4, ["hit", "pop"]),
        ("asset", "memes/1.webp", "LIVE EVENTS & HACKATHONS", "devengers.org/events", 3.0, ["whoosh", "pop"]),
        ("asset", "dsa/1.jpg", "DAILY DSA CHALLENGE", "devengers.org/dsa", 2.9, ["whoosh", "ding"]),
        ("asset", "memes/6.webp", "DSA GRIND + MEMES", "devengers.org/dsa", 2.8, ["whoosh", "pop"]),
        ("asset", "memes/4.webp", "DEVCIRCLE NETWORK", "devengers.org/devcircle", 2.9, ["whoosh", "pop"]),
        ("asset", "dsa/2.jpg", "510+ FREE DSA SHEET", "devengers.org/dsa", 2.8, ["whoosh", "ding"]),
        ("asset", "memes/3.webp", "CAMPUS PYQs & NOTES", "devengers.org/campus", 2.9, ["whoosh", "pop"]),
        ("asset", "memes/5.webp", "PROJECT GALLERY", "devengers.org/gallery", 2.9, ["whoosh", "ding"]),
        ("cta", "", "", "", 2.9, ["hit", "ding"]),
    ]

    with tempfile.TemporaryDirectory(prefix="socialwala_vid_") as tmp:
        tmp_dir = Path(tmp)
        segment_paths: list[Path] = []
        sfx_events: list[tuple[float, str]] = []
        cumulative = 0.0

        for idx, (kind, rel, label, url, dur, cues) in enumerate(shots):
            png_path = tmp_dir / f"shot_{idx}.png"
            seg_mp4 = tmp_dir / f"shot_{idx}.mp4"
            frames = int(round(dur * 30))

            if kind == "hook":
                draw_hook_frame(hook_text, png_path)
            elif kind == "cta":
                draw_cta_frame(url_badge, png_path)
            else:
                build_asset_frame(rel, label, url, png_path)

            # Fast energetic push-in zoom so every frame feels alive
            vf = (
                f"zoompan=z='min(zoom+0.0008,1.07)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
                f"d={frames}:s=1080x1920:fps=30,format=yuv420p"
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-loop", "1", "-i", str(png_path),
                    "-t", f"{dur:.2f}", "-vf", vf,
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
                    "-pix_fmt", "yuv420p", "-r", "30", "-an", str(seg_mp4),
                ],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            segment_paths.append(seg_mp4)
            for cue_i, cue_name in enumerate(cues):
                sfx_events.append((cumulative + cue_i * 0.16, cue_name))
            cumulative += dur

        concat_list = tmp_dir / "concat.txt"
        concat_list.write_text("\n".join(f"file '{p.as_posix()}'" for p in segment_paths), encoding="utf-8")
        raw_concat = tmp_dir / "concat_video.mp4"
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_list), "-c", "copy", str(raw_concat)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )

        total_dur = max(1.0, cumulative)

        if not music_enabled and not sfx_enabled:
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
            # Subtle upbeat rhythmic pulse bed (zero voiceover)
            pad_expr = (
                "0.16*sin(2*PI*174.61*t)+0.10*sin(2*PI*220.0*t)+"
                "0.08*sin(2*PI*261.63*t)+0.06*sin(2*PI*329.63*t)*(0.5+0.5*sin(2*PI*2.2*t))"
            )
            inputs += ["-f", "lavfi", "-i", f"aevalsrc=exprs='{pad_expr}':s=44100:d={total_dur:.3f}"]
            filter_parts.append(
                f"[{next_idx}:a]lowpass=f=1200,volume=0.22,"
                f"afade=t=in:st=0:d=0.3,afade=t=out:st={fade_out_start:.3f}:d=1.1,"
                f"aformat=sample_rates=44100:channel_layouts=stereo[music]"
            )
            mix_labels.append("[music]")
            next_idx += 1

        if sfx_enabled:
            sfx_files = generate_sfx_wavs(tmp_dir)
            for s_idx, (ts, name) in enumerate(sfx_events):
                delay_ms = max(0, int(round(ts * 1000)))
                inputs += ["-i", str(sfx_files[name])]
                lbl = f"sfx{s_idx}"
                filter_parts.append(
                    f"[{next_idx}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                    f"adelay={delay_ms}|{delay_ms}[{lbl}]"
                )
                mix_labels.append(f"[{lbl}]")
                next_idx += 1

        if len(mix_labels) == 1:
            audio_map = mix_labels[0]
        else:
            filter_parts.append(
                f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=0:normalize=0[aout]"
            )
            audio_map = "[aout]"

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
    parser = argparse.ArgumentParser(description="Render fast ~25.5s meme/illustration 9:16 MP4.")
    parser.add_argument("--input", required=True, help="Path to scene JSON file.")
    parser.add_argument("--output", required=True, help="Path to output MP4 file.")
    parser.add_argument("--voice", default="none", help="Unused in zero-voice illustration mode.")
    args = parser.parse_args()
    asyncio.run(render_project(Path(args.input), Path(args.output), args.voice))


if __name__ == "__main__":
    main()
