#!/usr/bin/env python3
"""
Free 1080x1920 H.264/AAC MP4 renderer for Socialwala.
Uses edge-tts (zero API key) + Pillow + FFmpeg.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import subprocess
import tempfile
import textwrap
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont

WIDTH = 1080
HEIGHT = 1920
SAFE_X = 64
SAFE_W = 852
SAFE_TOP = 220

THEMES = {
    "vox-collage": {
        "bg": (242, 236, 220),
        "grid": (222, 214, 196),
        "card": (255, 253, 247),
        "border": (20, 20, 19),
        "ink": (20, 20, 19),
        "muted": (72, 68, 60),
        "accent": (217, 72, 59),
        "highlight": (217, 240, 90),
        "chip_bg": (235, 242, 76),
    },
    "cream": {
        "bg": (250, 248, 245),
        "grid": (235, 231, 224),
        "card": (255, 255, 255),
        "border": (232, 227, 220),
        "ink": (20, 20, 19),
        "muted": (87, 83, 78),
        "accent": (217, 119, 87),
        "chip_bg": (244, 239, 232),
    },
    "obsidian": {
        "bg": (14, 15, 18),
        "grid": (30, 32, 38),
        "card": (23, 25, 30),
        "border": (48, 52, 62),
        "ink": (245, 244, 240),
        "muted": (161, 161, 170),
        "accent": (224, 138, 104),
        "chip_bg": (38, 42, 52),
    },
    "chalkboard": {
        "bg": (24, 42, 36),
        "grid": (34, 58, 50),
        "card": (30, 52, 45),
        "border": (110, 128, 118),
        "ink": (244, 243, 236),
        "muted": (196, 207, 200),
        "accent": (244, 201, 93),
        "chip_bg": (42, 68, 59),
    },
    "blueprint": {
        "bg": (14, 34, 64),
        "grid": (28, 66, 112),
        "card": (18, 43, 80),
        "border": (56, 189, 248),
        "ink": (240, 246, 255),
        "muted": (182, 210, 238),
        "accent": (56, 189, 248),
        "chip_bg": (24, 58, 102),
    },
}


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def draw_scene_png(
    scene: dict,
    scene_index: int,
    total_scenes: int,
    project: dict,
    output_path: Path,
) -> None:
    theme_name = project.get("theme", "vox-collage")
    p = THEMES.get(theme_name, THEMES["vox-collage"])
    is_vox = theme_name == "vox-collage"

    img = Image.new("RGB", (WIDTH, HEIGHT), p["bg"])
    draw = ImageDraw.Draw(img)

    # Subtle 48px editorial grid
    for x in range(0, WIDTH + 1, 48):
        draw.line([(x, 0), (x, HEIGHT)], fill=p["grid"], width=1)
    for y in range(0, HEIGHT + 1, 48):
        draw.line([(0, y), (WIDTH, y)], fill=p["grid"], width=1)

    font_mono_sm = load_font(22, bold=True)
    font_headline = load_font(58, bold=True)
    font_body = load_font(34, bold=False)
    font_caption = load_font(38, bold=True)
    font_chip = load_font(22, bold=True)
    font_bg_word = load_font(180, bold=True)

    # VOX Collage: giant bold background word behind the main card ("word behind the head" motion vibe)
    if is_vox:
        bg_word = str(scene.get("label", "DAILY")).upper().split()[0][:8]
        bg_word_color = (224, 216, 198)
        draw.text((SAFE_X - 18, 252), bg_word, fill=bg_word_color, font=font_bg_word)
        # Highlighter block behind top-right corner
        draw.rounded_rectangle([SAFE_X + SAFE_W - 140, 290, SAFE_X + SAFE_W + 24, 386], radius=12, fill=p.get("highlight", (217, 240, 90)))

    # Top progress bar
    seg_gap = 10
    seg_w = (SAFE_W - seg_gap * (total_scenes - 1)) / max(1, total_scenes)
    for i in range(total_scenes):
        sx = SAFE_X + i * (seg_w + seg_gap)
        color = p["accent"] if i <= scene_index else p["border"]
        draw.rounded_rectangle([sx, 228, sx + seg_w, 236], radius=4, fill=color)

    # Eyebrow + handle
    eyebrow = f"{scene_index + 1:02d} / {total_scenes:02d}  ·  {scene.get('eyebrow', '')}"
    draw.text((SAFE_X, 260), eyebrow, fill=p["accent"], font=font_mono_sm)
    handle = project.get("brandHandle", "@devengers.org")
    draw.text((SAFE_X + SAFE_W - 220, 260), handle, fill=p["muted"], font=font_mono_sm)

    # Main kinetic card (y: 340..1160) with bold offset ink shadow in VOX Collage mode
    card_top = 340
    card_bottom = 1160
    if is_vox:
        draw.rounded_rectangle(
            [SAFE_X + 12, card_top + 12, SAFE_X + SAFE_W + 12, card_bottom + 12],
            radius=32,
            fill=(20, 20, 19),
        )
    draw.rounded_rectangle(
        [SAFE_X, card_top, SAFE_X + SAFE_W, card_bottom],
        radius=36 if not is_vox else 32,
        fill=p["card"],
        outline=p["border"],
        width=4 if is_vox else 3,
    )
    draw.rectangle([SAFE_X + 24, card_top, SAFE_X + SAFE_W - 24, card_top + 12], fill=p["accent"])
    if is_vox:
        # Masking tape strip centered on top edge
        tape_x = SAFE_X + SAFE_W // 2 - 90
        draw.rounded_rectangle([tape_x, card_top - 22, tape_x + 180, card_top + 18], radius=4, fill=(235, 228, 202), outline=(196, 188, 162), width=2)

    inner_x = SAFE_X + 56
    # Pill
    label = str(scene.get("label", "SCENE")).upper()
    draw.rounded_rectangle([inner_x, card_top + 60, inner_x + 210, card_top + 104], radius=22, fill=p["chip_bg"])
    draw.text((inner_x + 22, card_top + 70), label, fill=p["accent"], font=font_chip)

    # Headline
    headline = str(scene.get("headline", ""))
    h_lines = textwrap.wrap(headline, width=22)[:3]
    y_cursor = card_top + 148
    for line in h_lines:
        draw.text((inner_x, y_cursor), line, fill=p["ink"], font=font_headline)
        y_cursor += 72

    # Accent divider
    y_cursor += 20
    draw.rounded_rectangle([inner_x, y_cursor, inner_x + 110, y_cursor + 7], radius=3, fill=p["accent"])
    y_cursor += 38

    # Body
    body = str(scene.get("body", ""))
    b_lines = textwrap.wrap(body, width=36)[:5]
    for line in b_lines:
        draw.text((inner_x, y_cursor), line, fill=p["muted"], font=font_body)
        y_cursor += 48

    # Chips
    chips = [str(c) for c in (scene.get("chips") or []) if c][:3]
    cx = inner_x
    chip_y = card_bottom - 166
    for chip in chips:
        cw = max(140, len(chip) * 14 + 42)
        if cx + cw > SAFE_X + SAFE_W - 40:
            break
        draw.rounded_rectangle([cx, chip_y, cx + cw, chip_y + 52], radius=26, fill=p["chip_bg"], outline=p["border"], width=2)
        draw.text((cx + 20, chip_y + 13), chip, fill=p["ink"], font=font_chip)
        cx += cw + 14

    # Card footer
    draw.line([(inner_x, card_bottom - 90), (SAFE_X + SAFE_W - 56, card_bottom - 90)], fill=p["border"], width=2)
    draw.text((inner_x, card_bottom - 66), project.get("urlBadge", "devengers.org"), fill=p["ink"], font=font_mono_sm)
    draw.text((SAFE_X + SAFE_W - 240, card_bottom - 66), "SAVE / APPLY", fill=p["muted"], font=font_mono_sm)

    # Bottom caption pill (y: 1210..1440)
    spoken = str(scene.get("spokenLine", ""))
    c_lines = textwrap.wrap(spoken, width=32)[:3]
    cap_top = 1212
    cap_h = max(140, len(c_lines) * 52 + 48)
    draw.rounded_rectangle(
        [SAFE_X, cap_top, SAFE_X + SAFE_W, cap_top + cap_h],
        radius=28,
        fill=p["card"],
        outline=p["border"],
        width=2,
    )
    cy = cap_top + 26
    for line in c_lines:
        draw.text((SAFE_X + 36, cy), line, fill=p["ink"], font=font_caption)
        cy += 50

    img.save(output_path, "PNG")


async def synthesize_scene_tts(text: str, voice: str, mp3_path: Path, vtt_path: Path) -> None:
    # Fast, punchy, energetic cadence (+18% kills lazy AI pacing!)
    communicate = edge_tts.Communicate(text=text, voice=voice, rate="+18%", pitch="+0Hz")
    submaker = edge_tts.SubMaker()
    with open(mp3_path, "wb") as audio_file:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_file.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                submaker.feed(chunk)
    vtt_text = submaker.get_srt()
    vtt_path.write_text(vtt_text, encoding="utf-8")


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


_SRT_TIMECODE_RE = re.compile(
    r"^(\d{2}):(\d{2}):(\d{2}),(\d{3})\s+-->\s+(\d{2}):(\d{2}):(\d{2}),(\d{3})(.*)$"
)


def _format_vtt_timestamp(total_ms: int) -> str:
    ms = max(0, total_ms)
    hours, rem = divmod(ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    seconds, millis = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}.{millis:03d}"


def srt_to_vtt_cues(srt_text: str, offset_seconds: float) -> list[str]:
    """Convert SRT subtitle text to valid WebVTT cues shifted by offset_seconds."""
    offset_ms = int(round(max(0.0, offset_seconds) * 1000))
    cues: list[str] = []
    blocks = re.split(r"\r?\n\r?\n+", srt_text.strip())

    for block in blocks:
        lines = [line.rstrip() for line in block.splitlines() if line.strip()]
        if not lines:
            continue
        # Strip leading numeric SRT cue index
        if lines[0].strip().isdigit():
            lines = lines[1:]
        if not lines:
            continue

        match = _SRT_TIMECODE_RE.match(lines[0].strip())
        if not match:
            continue

        h1, m1, s1, ms1, h2, m2, s2, ms2, tail = match.groups()
        start_ms = ((int(h1) * 3600 + int(m1) * 60 + int(s1)) * 1000 + int(ms1)) + offset_ms
        end_ms = ((int(h2) * 3600 + int(m2) * 60 + int(s2)) * 1000 + int(ms2)) + offset_ms
        time_line = f"{_format_vtt_timestamp(start_ms)} --> {_format_vtt_timestamp(end_ms)}{tail}"

        cue_text = "\n".join(lines[1:]).strip()
        if not cue_text:
            continue
        cues.append(f"{time_line}\n{cue_text}")

    return cues


async def render_project(input_path: Path, output_path: Path, voice: str) -> None:
    project = json.loads(input_path.read_text(encoding="utf-8"))
    scenes = project.get("scenes") or []
    if not scenes:
        raise ValueError("Scene JSON contains no scenes.")

    music_enabled = bool(project.get("musicEnabled", True))
    sfx_enabled = bool(project.get("sfxEnabled", True))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    vtt_out = output_path.parent / "captions.vtt"

    with tempfile.TemporaryDirectory(prefix="socialwala_vid_") as tmp:
        tmp_dir = Path(tmp)
        segment_paths: list[Path] = []
        vtt_blocks: list[str] = ["WEBVTT", ""]
        cumulative_offset = 0.0
        cut_timestamps: list[float] = []

        for idx, scene in enumerate(scenes):
            png_path = tmp_dir / f"scene_{idx}.png"
            mp3_path = tmp_dir / f"scene_{idx}.mp3"
            seg_vtt = tmp_dir / f"scene_{idx}.srt"
            seg_mp4 = tmp_dir / f"scene_{idx}.mp4"

            draw_scene_png(scene, idx, len(scenes), project, png_path)
            tts_text = (scene.get("ttsText") or scene.get("spokenLine") or scene.get("headline") or "").strip()
            await synthesize_scene_tts(tts_text, voice, mp3_path, seg_vtt)

            audio_dur = ffprobe_duration(mp3_path)
            # Tight cut with minimal dead air so the video feels fast and human
            target_dur = max(audio_dur + 0.14, 2.8)

            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-loop",
                    "1",
                    "-i",
                    str(png_path),
                    "-i",
                    str(mp3_path),
                    "-t",
                    f"{target_dur:.2f}",
                    "-vf",
                    "scale=1080:1920",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "22",
                    "-r",
                    "30",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    "-af",
                    "apad",
                    "-shortest",
                    str(seg_mp4),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            segment_paths.append(seg_mp4)
            vtt_blocks.append(f"NOTE scene {idx + 1}: {scene.get('label', '')}")
            vtt_blocks.append("")
            for cue in srt_to_vtt_cues(seg_vtt.read_text(encoding="utf-8"), cumulative_offset):
                vtt_blocks.append(cue)
                vtt_blocks.append("")
            cumulative_offset += ffprobe_duration(seg_mp4)
            if idx < len(scenes) - 1:
                cut_timestamps.append(cumulative_offset)

        concat_file = tmp_dir / "concat.txt"
        concat_file.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in segment_paths),
            encoding="utf-8",
        )

        raw_concat_mp4 = tmp_dir / "raw_concat.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(concat_file),
                "-c",
                "copy",
                str(raw_concat_mp4),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        total_dur = max(1.0, cumulative_offset)

        # Mix Edge-TTS voiceover with FFmpeg-synthesized copyright-free ambient pad & cut whoosh SFX
        if music_enabled or (sfx_enabled and cut_timestamps):
            ffmpeg_cmd = ["ffmpeg", "-y", "-i", str(raw_concat_mp4)]
            filter_parts: list[str] = ["[0:a]volume=1.0[vo]"]
            mix_labels: list[str] = ["[vo]"]
            input_idx = 1

            if music_enabled:
                # Warm low-volume ambient pad (A3/C4/E4 gentle sine blend, lowpass filtered + fade in/out)
                fade_out_start = max(0.5, total_dur - 1.5)
                ffmpeg_cmd += [
                    "-f",
                    "lavfi",
                    "-t",
                    f"{total_dur:.2f}",
                    "-i",
                    (
                        "aevalsrc=0.05*sin(2*PI*174.61*t)"
                        "+0.04*sin(2*PI*220.0*t)"
                        "+0.03*sin(2*PI*261.63*t)"
                        "+0.025*sin(2*PI*329.63*t)*(0.85+0.15*sin(2*PI*0.25*t))"
                        ":s=44100:d="
                        f"{total_dur:.2f}"
                    ),
                ]
                filter_parts.append(
                    f"[{input_idx}:a]lowpass=f=680,"
                    f"afade=t=in:st=0:d=1.0,"
                    f"afade=t=out:st={fade_out_start:.2f}:d=1.4,"
                    f"aformat=sample_rates=44100:channel_layouts=stereo,"
                    f"volume=0.35[amb]"
                )
                mix_labels.append("[amb]")
                input_idx += 1

            if sfx_enabled and cut_timestamps:
                # Synthesize one crisp bandpass whoosh WAV and schedule it at every scene transition
                whoosh_wav = tmp_dir / "whoosh.wav"
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-f",
                        "lavfi",
                        "-i",
                        "anoisesrc=d=0.32:c=pink:r=44100:a=0.35",
                        "-af",
                        "bandpass=f=900:width_type=h:w=1100,afade=t=in:st=0:d=0.05,afade=t=out:st=0.08:d=0.24,aformat=sample_rates=44100:channel_layouts=stereo",
                        str(whoosh_wav),
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                for cut_i, ts in enumerate(cut_timestamps):
                    delay_ms = max(0, int(round((ts - 0.08) * 1000)))
                    ffmpeg_cmd += ["-i", str(whoosh_wav)]
                    lbl = f"[sfx{cut_i}]"
                    filter_parts.append(
                        f"[{input_idx}:a]adelay={delay_ms}|{delay_ms},volume=0.55{lbl}"
                    )
                    mix_labels.append(lbl)
                    input_idx += 1

            amix_inputs = "".join(mix_labels)
            filter_parts.append(
                f"{amix_inputs}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=0:normalize=0[aout]"
            )
            ffmpeg_cmd += [
                "-filter_complex",
                ";".join(filter_parts),
                "-map",
                "0:v",
                "-map",
                "[aout]",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "160k",
                "-movflags",
                "+faststart",
                str(output_path),
            ]
            subprocess.run(
                ffmpeg_cmd,
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        else:
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    str(raw_concat_mp4),
                    "-c",
                    "copy",
                    "-movflags",
                    "+faststart",
                    str(output_path),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )

        vtt_out.write_text("\n".join(vtt_blocks), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Render Socialwala 9:16 MP4 using edge-tts and ffmpeg")
    parser.add_argument("--input", required=True, help="Path to scene JSON exported from Video Studio")
    parser.add_argument("--output", required=True, help="Destination MP4 file path")
    parser.add_argument("--voice", default="en-IN-NeerjaExpressiveNeural", help="Edge-TTS voice name")
    args = parser.parse_args()

    asyncio.run(render_project(Path(args.input), Path(args.output), args.voice))
    print(f"Rendered {args.output}")


if __name__ == "__main__":
    main()
