"""Verify every decoded frame, audiovisual timing, and the loop splice.

python3 tools/check-film.py .render/Voyager-1.mp4 dist/assets/voyager.mp4
"""

import json
import re
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

import numpy as np


def analyse(file, fps):
    print(file, flush=True)
    meta = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-of", "json", "-show_format", "-show_streams", file]
        )
    )
    streams = {s["codec_type"]: s for s in meta["streams"]}
    v, a = streams["video"], streams["audio"]
    assert v["codec_name"] == "h264" and v["pix_fmt"] == "yuv420p"
    assert v["color_space"] == v["color_transfer"] == v["color_primaries"] == "bt709"
    assert (v["width"], v["height"]) == (1080, 1920)
    assert Fraction(v["avg_frame_rate"]) == fps
    assert a["codec_name"] == "aac" and a["channels"] == 2 and a["sample_rate"] == "48000"
    assert "CC BY 4.0" in meta["format"]["tags"]["comment"]
    assert all(abs(float(s["duration"]) - 36) < 0.001 for s in [a, v])
    assert all(abs(float(s["start_time"])) < 0.001 for s in [a, v])
    with open(file, "rb") as movie:
        head = movie.read(2**20)
    assert 0 < head.find(b"moov") < head.find(b"mdat"), "Move metadata before the video data"
    if fps == 30:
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
            "scale=108:192:flags=area,format=gray",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    frames = np.frombuffer(pixels, dtype="uint8").reshape(-1, 192, 108)
    assert len(frames) == fps * 36 == int(v["nb_frames"])
    highlights = frames.max(axis=(1, 2))
    assert highlights.min() > 35, f"Possible blank frame at {highlights.argmin() / fps:.3f} s"
    diff = np.array(
        [np.mean(np.abs(frame.astype("i2") - frames[i - 1])) for i, frame in enumerate(frames)]
    )
    assert diff[0] < 7, f"Loop discontinuity {diff[0]:.2f}"
    # A single unrelated frame would look different to *both* of its neighbors
    # despite their strong similarity to each other.
    for ix in np.flatnonzero((diff > 8) & (np.roll(diff, -1) > 8)):
        sides = np.abs(frames[ix - 1].astype("i2") - frames[(ix + 1) % len(frames)]).mean()
        assert sides > 3, f"Possible flash at {ix / fps:.3f} s"
    print(f"  {len(frames)} frames at {fps} fps, {Path(file).stat().st_size / 1e6:.2f} MB")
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
    targets = sys.argv[1:] or [".render/Voyager-1.mp4", "dist/assets/voyager.mp4"]
    for file in targets:
        analyse(file, 30 if Path(file).name == "voyager.mp4" else 60)
