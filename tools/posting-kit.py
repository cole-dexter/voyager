"""Make a portable social package from the finished film and its site assets."""

import re
from argparse import ArgumentParser
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

parser = ArgumentParser()
parser.add_argument("--tour", action="store_true", help="Package the widescreen journey")
parser.add_argument("--film", type=Path)
parser.add_argument("--output", type=Path)
options = parser.parse_args()
root = Path(__file__).resolve().parents[1]
assets = root / "dist" / "assets"
name = "Voyager-Journey" if options.tour else "Voyager-1"
film = options.film or root / ".render" / f"{name}.mp4"
filename = "Voyager-Journey-posting-kit.zip" if options.tour else "Voyager-posting-kit.zip"
output = options.output or root / ".render" / filename
post = root / "docs" / ("journey-post.txt" if options.tour else "caption.txt")
cover = root / ".render" / "Voyager-Journey-cover.jpg" if options.tour else assets / "cover.jpg"
assert film.is_file() and cover.is_file(), "Render the film and its cover before packaging"
track = (assets / ("journey.vtt" if options.tour else "captions.vtt")).read_text(encoding="utf-8")
parts = track.strip().split("\n\n")
assert parts[0] == "WEBVTT" and len(parts) == (27 if options.tour else 13)
# The short film clears its last line just before the loop returns to Earth.
assert ("00:02:00.000" if options.tour else "00:00:35.500") in parts[-1]
srt = []
for index, part in enumerate(parts[1:], 1):
    timing, caption = part.split("\n", 1)
    assert re.fullmatch(r"\d\d:\d\d:\d\d\.\d{3} --> \d\d:\d\d:\d\d\.\d{3}", timing)
    srt.append(f"{index}\n{timing.replace('.', ',')}\n{caption}\n")
output.parent.mkdir(parents=True, exist_ok=True)
temporary = output.with_suffix(output.suffix + ".part")
with ZipFile(temporary, "w", compression=ZIP_STORED) as kit:
    kit.write(film, f"{name}.mp4")
    kit.write(cover, "Voyager-Journey-cover.jpg" if options.tour else "Voyager-portrait.jpg")
    kit.write(assets / "share.jpg", "Voyager-landscape.jpg")
    kit.write(post, "Suggested-post.txt", compress_type=ZIP_DEFLATED)
    kit.writestr(f"{name}.en.srt", "\n".join(srt).encode("utf-8"), compress_type=ZIP_DEFLATED)
    kit.writestr(f"{name}.en.vtt", track.encode("utf-8"), compress_type=ZIP_DEFLATED)
with ZipFile(temporary) as kit:
    assert kit.testzip() is None
    files = kit.namelist()
temporary.replace(output)
print("Verified", output, *files, sep="\n  ")
