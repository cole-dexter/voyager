"""Make a portable social package from the finished film and its site assets."""

import re
from argparse import ArgumentParser
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

parser = ArgumentParser()
parser.add_argument("--film", type=Path, default=Path(".render/Voyager-1.mp4"))
parser.add_argument("--output", type=Path, default=Path(".render/Voyager-posting-kit.zip"))
options = parser.parse_args()
root = Path(__file__).resolve().parents[1]
assets = root / "dist" / "assets"
track = (assets / "captions.vtt").read_text(encoding="utf-8")
parts = track.strip().split("\n\n")
assert parts[0] == "WEBVTT" and len(parts) == 13
srt = []
for index, part in enumerate(parts[1:], 1):
    timing, caption = part.split("\n", 1)
    assert re.fullmatch(r"\d\d:\d\d:\d\d\.\d{3} --> \d\d:\d\d:\d\d\.\d{3}", timing)
    srt.append(f"{index}\n{timing.replace('.', ',')}\n{caption}\n")
options.output.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(options.output, "w", compression=ZIP_STORED) as kit:
    kit.write(options.film, "Voyager-1.mp4")
    kit.write(assets / "cover.jpg", "Voyager-portrait.jpg")
    kit.write(assets / "share.jpg", "Voyager-landscape.jpg")
    kit.write(root / "docs" / "caption.txt", "Suggested-post.txt", compress_type=ZIP_DEFLATED)
    kit.writestr("Voyager-1.en.srt", "\n".join(srt).encode("utf-8"), compress_type=ZIP_DEFLATED)
    kit.writestr("Voyager-1.en.vtt", track.encode("utf-8"), compress_type=ZIP_DEFLATED)
with ZipFile(options.output) as kit:
    assert kit.testzip() is None
    print("Verified", options.output, *kit.namelist(), sep="\n  ")
