#!/usr/bin/env python3
"""
Fast, zero-voice, editorial 1080x1920 H.264/AAC MP4 renderer for Socialwala.
Inspired by clean bold color-block, poster-impact, and magazine-triptych reels.
Zero AI voiceover — crisp motion cuts + minimal vector illustrations + optional music/SFX.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import tempfile
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH = 1080
HEIGHT = 1920


def load_font(size: int, weight: str = "bold") -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if weight == "light":
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-ExtraLight.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/System/Library/Fonts/Supplemental/Arial.ttf",
        ]
    elif weight == "heavy":
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "/System/Library/Fonts/Supplemental/Impact.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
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


def draw_centered_lines(
    draw: ImageDraw.ImageDraw,
    lines: list[tuple[str, ImageFont.ImageFont, tuple[int, int, int]]],
    center_y: int,
    line_gap: int = 22,
) -> None:
    heights = [text_size(draw, txt, fnt)[1] for txt, fnt, _ in lines]
    total_h = sum(heights) + line_gap * max(0, len(lines) - 1)
    y = center_y - total_h // 2
    for (txt, fnt, color), h in zip(lines, heights):
        w, _ = text_size(draw, txt, fnt)
        draw.text(((WIDTH - w) // 2, y), txt, fill=color, font=fnt)
        y += h + line_gap


def draw_minimal_illustration(
    draw: ImageDraw.ImageDraw, kind: str, cx: int, cy: int, size: int, color: tuple[int, int, int]
) -> None:
    r = size // 2
    if kind == "briefcase":
        # Clean minimalist briefcase outline
        draw.rounded_rectangle([cx - r, cy - int(r * 0.65), cx + r, cy + int(r * 0.75)], radius=18, outline=color, width=10)
        draw.rounded_rectangle([cx - int(r * 0.42), cy - r, cx + int(r * 0.42), cy - int(r * 0.5)], radius=10, outline=color, width=10)
        draw.line([(cx - r, cy - int(r * 0.05)), (cx + r, cy - int(r * 0.05))], fill=color, width=8)
        draw.rounded_rectangle([cx - 18, cy - 22, cx + 18, cy + 20], radius=6, fill=color)
    elif kind == "bolt":
        pts = [
            (cx + int(r * 0.15), cy - r),
            (cx - int(r * 0.65), cy + int(r * 0.1)),
            (cx - int(r * 0.05), cy + int(r * 0.1)),
            (cx - int(r * 0.2), cy + r),
            (cx + int(r * 0.65), cy - int(r * 0.12)),
            (cx + int(r * 0.05), cy - int(r * 0.12)),
        ]
        draw.polygon(pts, fill=color)
    elif kind == "shield":
        pts = [
            (cx, cy - r),
            (cx + int(r * 0.85), cy - int(r * 0.62)),
            (cx + int(r * 0.72), cy + int(r * 0.32)),
            (cx, cy + r),
            (cx - int(r * 0.72), cy + int(r * 0.32)),
            (cx - int(r * 0.85), cy - int(r * 0.62)),
        ]
        draw.polygon(pts, outline=color, width=10)
        draw.line(
            [
                (cx - int(r * 0.32), cy + 4),
                (cx - int(r * 0.05), cy + int(r * 0.3)),
                (cx + int(r * 0.38), cy - int(r * 0.22)),
            ],
            fill=color,
            width=12,
        )
    elif kind == "starburst":
        for i in range(12):
            ang = math.radians(i * 30)
            x1 = cx + int(math.cos(ang) * r * 0.26)
            y1 = cy + int(math.sin(ang) * r * 0.26)
            x2 = cx + int(math.cos(ang) * r)
            y2 = cy + int(math.sin(ang) * r)
            draw.line([(x1, y1), (x2, y2)], fill=color, width=18)
    elif kind == "arrow":
        draw.line([(cx - r, cy), (cx + r - 12, cy)], fill=color, width=16)
        draw.line([(cx + int(r * 0.28), cy - int(r * 0.58)), (cx + r, cy)], fill=color, width=16)
        draw.line([(cx + int(r * 0.28), cy + int(r * 0.58)), (cx + r, cy)], fill=color, width=16)


def draw_scene_color_block(scene: dict, output_path: Path) -> None:
    """Reference 1: Pure vibrant vermilion canvas + mixed light/bold white headline."""
    img = Image.new("RGB", (WIDTH, HEIGHT), (240, 84, 35))
    draw = ImageDraw.Draw(img)

    headline = str(scene.get("headline") or "Still doing it\nthe old way?").strip()
    wrapped = textwrap.wrap(headline, width=16)[:3]
    font_light = load_font(96, "light")
    font_bold = load_font(104, "heavy")

    lines = []
    for i, line in enumerate(wrapped):
        is_last = i == len(wrapped) - 1
        lines.append((line, font_bold if is_last else font_light, (255, 255, 255)))

    draw_centered_lines(draw, lines, center_y=HEIGHT // 2, line_gap=26)
    img.save(output_path, "PNG")


def draw_scene_poster_impact(scene: dict, project: dict, output_path: Path) -> None:
    """Reference 2: Deep editorial charcoal + giant white uppercase impact type + minimal mark."""
    img = Image.new("RGB", (WIDTH, HEIGHT), (16, 18, 22))
    draw = ImageDraw.Draw(img)

    # Subtle ambient geometric halo rings (no cheesy gradients/boxes)
    cx, cy = WIDTH // 2, HEIGHT // 2 + 120
    draw.ellipse([cx - 380, cy - 380, cx + 380, cy + 380], outline=(38, 42, 50), width=4)
    draw.ellipse([cx - 250, cy - 250, cx + 250, cy + 250], outline=(48, 54, 64), width=3)

    headline = str(scene.get("headline") or "LIVE NOW").upper().strip()
    wrapped = textwrap.wrap(headline, width=11)[:3]
    font_big = load_font(138, "heavy")
    lines = [(line, font_big, (255, 255, 255)) for line in wrapped]
    draw_centered_lines(draw, lines, center_y=640, line_gap=18)

    # Minimal white lightning illustration below headline
    draw_minimal_illustration(draw, "bolt", WIDTH // 2, 1140, 220, (217, 240, 90))

    # Wide-tracked clean brand footer
    brand = str(project.get("urlBadge") or "DEVENGERS.ORG").upper().replace("HTTPS://", "").replace("WWW.", "")
    brand_main = brand.split("/")[0]
    f_brand = load_font(56, "heavy")
    f_sub = load_font(30, "light")
    draw_centered_lines(
        draw,
        [
            (brand_main, f_brand, (255, 255, 255)),
            (" ".join(list("DAILY DROP")), f_sub, (185, 190, 200)),
        ],
        center_y=1640,
        line_gap=18,
    )
    img.save(output_path, "PNG")


def draw_scene_triptych(scene: dict, project: dict, output_path: Path) -> None:
    """Reference 3: Clean off-white magazine layout + 3 vibrant flat illustration panels."""
    img = Image.new("RGB", (WIDTH, HEIGHT), (245, 245, 243))
    draw = ImageDraw.Draw(img)

    brand = str(project.get("brandHandle") or "devengers.org").lstrip("@")
    f_kicker = load_font(42, "heavy")
    f_title = load_font(112, "heavy")
    f_sub = load_font(44, "light")

    kw, _ = text_size(draw, brand, f_kicker)
    draw.text(((WIDTH - kw) // 2, 225), brand, fill=(14, 14, 14), font=f_kicker)

    headline = str(scene.get("headline") or "Fresh Picks").strip()
    wrapped = textwrap.wrap(headline, width=13)[:2]
    draw_centered_lines(
        draw,
        [(ln, f_title, (14, 14, 14)) for ln in wrapped],
        center_y=470,
        line_gap=12,
    )

    eyebrow = str(scene.get("eyebrow") or "OPPORTUNITIES").upper()
    ew, _ = text_size(draw, eyebrow, f_sub)
    draw.text(((WIDTH - ew) // 2, 710), eyebrow, fill=(32, 32, 32), font=f_sub)

    # 3 vibrant flat color-block panels side by side
    # Left crimson, Center sunny yellow (taller hero), Right tangerine
    draw.rectangle([0, 995, 260, 1525], fill=(168, 36, 44))
    draw.rectangle([260, 860, 820, 1595], fill=(246, 222, 78))
    draw.rectangle([820, 995, WIDTH, 1525], fill=(241, 106, 46))

    # Crisp flat vector illustrations inside each panel
    draw_minimal_illustration(draw, "briefcase", 130, 1260, 120, (255, 244, 240))
    draw_minimal_illustration(draw, "bolt", 540, 1225, 230, (20, 20, 19))
    draw_minimal_illustration(draw, "shield", 950, 1260, 120, (255, 244, 240))

    # Clean bottom micro line
    chips = [str(c) for c in (scene.get("chips") or []) if c][:2]
    if chips:
        foot = "   ·   ".join(chips).upper()
        f_foot = load_font(32, "bold")
        fw, _ = text_size(draw, foot, f_foot)
        draw.text(((WIDTH - fw) // 2, 1690), foot, fill=(40, 40, 40), font=f_foot)

    img.save(output_path, "PNG")


def draw_scene_cobalt_burst(scene: dict, output_path: Path) -> None:
    """Clean electric cobalt frame with golden starburst illustration."""
    img = Image.new("RGB", (WIDTH, HEIGHT), (27, 90, 232))
    draw = ImageDraw.Draw(img)

    draw_minimal_illustration(draw, "starburst", WIDTH - 190, 380, 220, (230, 211, 74))
    draw_minimal_illustration(draw, "starburst", 170, 1460, 160, (230, 211, 74))

    headline = str(scene.get("headline") or "Built Free.\nZero Uploads.").strip()
    wrapped = textwrap.wrap(headline, width=14)[:3]
    font_h = load_font(104, "heavy")
    draw_centered_lines(
        draw,
        [(ln, font_h, (255, 255, 255)) for ln in wrapped],
        center_y=860,
        line_gap=20,
    )

    body = str(scene.get("body") or "").strip()
    if body:
        b_lines = textwrap.wrap(body, width=28)[:2]
        f_b = load_font(44, "light")
        draw_centered_lines(
            draw,
            [(ln, f_b, (232, 240, 255)) for ln in b_lines],
            center_y=1180,
            line_gap=16,
        )

    img.save(output_path, "PNG")


def draw_scene_lime_cta(scene: dict, project: dict, output_path: Path) -> None:
    """Sharp electric lime closing card that loops cleanly back into Scene 1."""
    img = Image.new("RGB", (WIDTH, HEIGHT), (217, 240, 90))
    draw = ImageDraw.Draw(img)

    url = str(project.get("urlBadge") or "devengers.org").replace("https://", "").replace("www.", "").split("/")[0]
    f_light = load_font(86, "light")
    f_bold = load_font(112, "heavy")

    draw_centered_lines(
        draw,
        [
            ("Save this for later", f_light, (20, 20, 19)),
            (url, f_bold, (20, 20, 19)),
        ],
        center_y=840,
        line_gap=26,
    )
    draw_minimal_illustration(draw, "arrow", WIDTH // 2, 1140, 180, (20, 20, 19))

    img.save(output_path, "PNG")


def render_editorial_frame(
    scene: dict,
    scene_index: int,
    project: dict,
    output_path: Path,
) -> None:
    style = scene_index % 5
    if style == 0:
        draw_scene_color_block(scene, output_path)
    elif style == 1:
        draw_scene_poster_impact(scene, project, output_path)
    elif style == 2:
        draw_scene_triptych(scene, project, output_path)
    elif style == 3:
        draw_scene_cobalt_burst(scene, output_path)
    else:
        draw_scene_lime_cta(scene, project, output_path)


def ffprobe_duration(path: Path) -> float:
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return max(1.0, float(res.stdout.strip()))


async def render_project(input_path: Path, output_path: Path, _voice: str) -> None:
    project = json.loads(input_path.read_text(encoding="utf-8"))
    scenes = (project.get("scenes") or [])[:5]
    if not scenes:
        raise ValueError("Scene JSON contains no scenes.")

    music_enabled = bool(project.get("musicEnabled", True))
    sfx_enabled = bool(project.get("sfxEnabled", True))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    vtt_out = output_path.parent / "captions.vtt"

    # Zero voiceover: clean minimalist visual reel (fast ~12.5s total)
    vtt_out.write_text("WEBVTT\n\n", encoding="utf-8")

    with tempfile.TemporaryDirectory(prefix="socialwala_vid_") as tmp:
        tmp_dir = Path(tmp)
        segment_paths: list[Path] = []
        cut_timestamps: list[float] = []
        cumulative = 0.0

        # Snappy visual cut durations (2.2s - 2.8s each)
        durations = [2.2, 2.5, 3.0, 2.5, 2.4]

        for idx, scene in enumerate(scenes):
            png_path = tmp_dir / f"scene_{idx}.png"
            seg_mp4 = tmp_dir / f"scene_{idx}.mp4"
            dur = durations[idx % len(durations)]
            frames = int(round(dur * 30))

            render_editorial_frame(scene, idx, project, png_path)

            # Subtle smooth studio push-in zoom (1.0 -> 1.05) — alive, never static!
            zoom_expr = f"min(zoom+0.0007,1.06)"
            vf = (
                f"zoompan=z='{zoom_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
                f"d={frames}:s=1080x1920:fps=30,format=yuv420p"
            )

            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-loop",
                    "1",
                    "-i",
                    str(png_path),
                    "-t",
                    f"{dur:.2f}",
                    "-vf",
                    vf,
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "21",
                    "-pix_fmt",
                    "yuv420p",
                    "-r",
                    "30",
                    "-an",
                    str(seg_mp4),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            segment_paths.append(seg_mp4)
            if idx > 0:
                cut_timestamps.append(cumulative)
            cumulative += dur

        concat_list = tmp_dir / "concat.txt"
        concat_list.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in segment_paths),
            encoding="utf-8",
        )
        raw_concat = tmp_dir / "concat_video.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(concat_list),
                "-c",
                "copy",
                str(raw_concat),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        total_dur = max(1.0, cumulative)

        # Optional subtle copyright-free music bed + crisp cut whoosh SFX (ZERO voiceover)
        if not music_enabled and not (sfx_enabled and cut_timestamps):
            subprocess.run(
                ["ffmpeg", "-y", "-i", str(raw_concat), "-c", "copy", "-movflags", "+faststart", str(output_path)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return

        inputs = ["-i", str(raw_concat)]
        filter_parts: list[str] = []
        mix_labels: list[str] = []
        next_idx = 1

        if music_enabled:
            fade_out_start = max(0.2, total_dur - 1.2)
            # Soft warm rhythmic pulse bed (zero voiceover)
            pad_expr = (
                "0.18*sin(2*PI*174.61*t)+0.11*sin(2*PI*220.0*t)+"
                "0.09*sin(2*PI*261.63*t)+0.06*sin(2*PI*329.63*t)*"
                "(0.5+0.5*sin(2*PI*2.0*t))"
            )
            inputs += [
                "-f",
                "lavfi",
                "-i",
                f"aevalsrc=exprs='{pad_expr}':s=44100:d={total_dur:.3f}",
            ]
            filter_parts.append(
                f"[{next_idx}:a]lowpass=f=1100,volume=0.22,"
                f"afade=t=in:st=0:d=0.4,afade=t=out:st={fade_out_start:.3f}:d=1.1,"
                f"aformat=sample_rates=44100:channel_layouts=stereo[music]"
            )
            mix_labels.append("[music]")
            next_idx += 1

        if sfx_enabled and cut_timestamps:
            whoosh_wav = tmp_dir / "cut_whoosh.wav"
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "anoisesrc=color=pink:amplitude=0.7:sample_rate=44100:duration=0.26",
                    "-af",
                    "bandpass=f=1400:width_type=h:w=900,"
                    "afade=t=in:st=0:d=0.05,afade=t=out:st=0.07:d=0.19,volume=0.35",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    str(whoosh_wav),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            for c_idx, ts in enumerate(cut_timestamps):
                delay_ms = max(0, int(round(ts * 1000)))
                inputs += ["-i", str(whoosh_wav)]
                lbl = f"sfx{c_idx}"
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
                "ffmpeg",
                "-y",
                *inputs,
                "-filter_complex",
                ";".join(filter_parts),
                "-map",
                "0:v",
                "-map",
                audio_map,
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-ar",
                "44100",
                "-ac",
                "2",
                "-shortest",
                "-movflags",
                "+faststart",
                str(output_path),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Render fast zero-voice editorial 9:16 MP4.")
    parser.add_argument("--input", required=True, help="Path to scene JSON file.")
    parser.add_argument("--output", required=True, help="Path to output MP4 file.")
    parser.add_argument("--voice", default="none", help="Unused in zero-voice illustration mode.")
    args = parser.parse_args()

    import asyncio

    asyncio.run(render_project(Path(args.input), Path(args.output), args.voice))


if __name__ == "__main__":
    main()
