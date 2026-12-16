"""Verify every decoded frame, audiovisual timing, and the loop splice.

python3 tools/check-film.py .render/Voyager-1.mp4 dist/assets/voyager.mp4
"""

import json
import re
import subprocess
from argparse import ArgumentParser
from fractions import Fraction
from pathlib import Path

import numpy as np


def verify_navigation(file, chapters, duration):
    """Check the playable chapter index and the actual muxed subtitle track."""
    packets = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_packets",
        "-show_entries", "packet=pts_time,flags", "-of", "json", file
    ]))["packets"]
    keys = [float(pkt["pts_time"]) for pkt in packets if "K" in pkt["flags"]]
    assert len(chapters) == 10
    assert chapters[4]["tags"]["title"] == "One pixel"
    last = 0
    for chapter in chapters:
        start, end = float(chapter["start_time"]), float(chapter["end_time"])
        assert start == last and end > start
        assert min(abs(t - start) for t in keys) < 0.001, chapter["tags"]["title"]
        last = end
    assert last == duration
    captions = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", file, "-map", "0:s:0", "-f", "webvtt", "-"
    ], text=True)
    assert captions.count(" --> ") == 26
    assert "Earth and Voyager 1 now fit inside one pixel." in captions
    print("  10 chapters aligned with keyframes, 26 English captions")


def analyse(file, fps, tour=False):
    duration = 120 if tour else 36
    width, height = (1920, 1080) if tour else (1080, 1920)
    print(file, flush=True)
    meta = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-of", "json", "-show_format", "-show_streams", "-show_chapters", file]
        )
    )
    streams = {s["codec_type"]: s for s in meta["streams"]}
    v, a = streams["video"], streams["audio"]
    assert v["codec_name"] == "h264" and v["pix_fmt"] == "yuv420p"
    assert v["color_space"] == v["color_transfer"] == v["color_primaries"] == "bt709"
    assert (v["width"], v["height"]) == (width, height)
    assert Fraction(v["avg_frame_rate"]) == fps
    assert a["codec_name"] == "aac" and a["channels"] == 2 and a["sample_rate"] == "48000"
    assert "CC BY 4.0" in meta["format"]["tags"]["comment"]
    assert all(abs(float(s["duration"]) - duration) < 0.001 for s in [a, v])
    assert all(abs(float(s["start_time"])) < 0.001 for s in [a, v])
    if tour:
        assert streams["subtitle"]["codec_name"] == "mov_text"
        assert streams["subtitle"]["tags"]["language"] == "eng"
        assert float(streams["subtitle"]["duration"]) == duration
        verify_navigation(file, meta["chapters"], duration)
    with open(file, "rb") as movie:
        head = movie.read(2**20)
    assert 0 < head.find(b"moov") < head.find(b"mdat"), "Move metadata before the video data"
    if tour and Path(file).name == "journey.mp4":
        assert Path(file).stat().st_size < 100 * 1024**2, "Player copy exceeds the GitHub blob limit"
    if fps == 30 and not tour:
        assert Path(file).stat().st_size < 24 * 1024**2, "Player copy exceeds its asset budget"

    # Use ffmpeg's error exit to catch damaged slices, then measure luma over
    # the complete timeline. Fast camera pulls and the flashes are intentional.
    pixels = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-xerror",
            "-i",
            file,
            "-an",
            "-vf",
            f"scale={width//10}:{height//10}:flags=area,format=gray",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    frames = np.frombuffer(pixels, dtype="uint8").reshape(-1, height//10, width//10)
    assert len(frames) == fps * duration == int(v["nb_frames"])
    highlights = frames.max(axis=(1, 2))
    assert highlights.min() > 35, f"Possible blank frame at {highlights.argmin() / fps:.3f} s"
    diff = np.array(
        [np.mean(np.abs(frame.astype("i2") - frames[i - 1])) for i, frame in enumerate(frames)]
    )
    if tour:
        # The widescreen version ends on the horizon, without looping.
        diff[0] = 0
    else:
        assert diff[0] < 7, f"Loop discontinuity {diff[0]:.2f}"
    # A single unrelated frame would look different to *both* of its neighbors
    # despite their strong similarity to each other.
    for ix in np.flatnonzero((diff > 8) & (np.roll(diff, -1) > 8)):
        sides = np.abs(frames[ix - 1].astype("i2") - frames[(ix + 1) % len(frames)]).mean()
        assert sides > 3, f"Possible flash at {ix / fps:.3f} s"
    print(f"  {len(frames)} frames at {fps} fps, {Path(file).stat().st_size / 1e6:.2f} MB")
    if not tour:
        print(f"  Cut to first frame {diff[0]:.2f}/255 mean difference")
    print(f"  Fastest change {diff.max():.2f}/255 at {np.argmax(diff) / fps:.3f} s")

    stats = subprocess.run(
        [
            "ffmpeg",
            "-nostats",
            "-hide_banner",
            "-xerror",
            "-i",
            file,
            "-vn",
            "-af",
            "ebur128=peak=true",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        check=True,
        text=True,
    ).stderr.split("Summary:")[-1]
    loudness = float(re.search(r"I:\s+(-?[\d.]+) LUFS", stats)[1])
    peak = float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", stats)[1])
    print(f"  Audio {loudness} LUFS integrated, {peak} dB true peak", flush=True)
    assert -15.5 < loudness < -13 and peak < -0.5


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--tour", action="store_true", help="Verify the two-minute widescreen film")
    parser.add_argument("--web", action="store_true", help="Verify only a 30 fps vertical copy")
    parser.add_argument("files", nargs="*")
    args = parser.parse_args()
    if args.tour:
        for file in args.files or [".render/Voyager-Journey.mp4", "dist/assets/journey.mp4"]:
            analyse(file, 30, tour=True)
    elif args.web:
        for file in args.files or ["dist/assets/voyager.mp4"]:
            analyse(file, 30)
    else:
        for i, file in enumerate(args.files or [".render/Voyager-1.mp4", "dist/assets/voyager.mp4"]):
            web = i > 0 or Path(file).name in {"voyager.mp4", "flybys.mp4"}
            analyse(file, 30 if web else 60)
