"""Compare a deployed Voyager build to dist, including the streaming MP4."""

import hashlib
from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1] / "dist"
FILM = ROOT / "assets/journey.mp4"
HEADERS = {
    "User-Agent": "VoyagerDeploymentCheck/1.0 (+https://github.com/cole-dexter/voyager)",
    # Request the original asset, without the zone's HTML analytics injection.
    "Accept": "*/*",
    "Accept-Encoding": "identity",
}
MIME = {
    ".mp4": {"video/mp4"},
    ".html": {"text/html"},
    ".css": {"text/css"},
    ".vtt": {"text/vtt"},
    ".js": {"application/javascript", "text/javascript"},
    ".jpg": {"image/jpeg"},
    ".webp": {"image/webp"},
    ".woff2": {"font/woff2", "application/font-woff2", "application/octet-stream"},
}


def sha256(file):
    return hashlib.file_digest(file, "sha256").hexdigest()


def check_files(base, suffix, files):
    def fetch(path):
        asset = path.relative_to(ROOT).as_posix()
        url = base + ("" if asset == "index.html" else quote(asset)) + suffix
        req = Request(url, headers=HEADERS)
        with urlopen(req, timeout=120) as response, path.open("rb") as local:
            assert response.status == 200, response.status
            mime = response.headers.get_content_type()
            if path.suffix in MIME:
                assert mime in MIME[path.suffix], mime
            digest = sha256(response)
            assert digest == sha256(local), "SHA-256 mismatch, received " + digest[:16]
            if path.suffix in {".html", ".mp4"}:
                print(f"{asset}  {mime}  {digest[:16]}", flush=True)

    with ThreadPoolExecutor(max_workers=4) as pool:
        pending = {pool.submit(fetch, path): path for path in files}
        errors = []
        for future, path in pending.items():
            if error := future.exception():
                errors.append(f"{path.relative_to(ROOT)}  {error}")
        if errors:
            raise SystemExit("\n".join(errors))
    print(f"Matched {len(files)} files, {sum(p.stat().st_size for p in files):,} bytes")


def check_seeking(url):
    size = FILM.stat().st_size
    with FILM.open("rb") as local:
        etag = '"' + sha256(local) + '"'

    def query(status, method="GET", **headers):
        request = Request(url, method=method, headers={**HEADERS, **headers})
        try:
            response = urlopen(request, timeout=60)
        except HTTPError as error:
            response = error
        if response.status != status:
            response.close()
            raise AssertionError(f"{method} {headers} returned {response.status}, expected {status}")
        return response

    with query(200, "HEAD") as head:
        assert head.headers["Accept-Ranges"] == "bytes"
        assert int(head.headers["Content-Length"]) == size
        assert head.headers["ETag"] == etag
    boundary = 4 * 1024 * 1024
    with FILM.open("rb") as local:
        for requested, start, stop in [
            ("0-1", 0, 2),
            (f"{boundary - 200}-{boundary + 199}", boundary - 200, boundary + 200),
            (f"{size - 2048}-", size - 2048, size),
            ("-4096", size - 4096, size),
        ]:
            with query(206, Range="bytes=" + requested, **{"If-Range": etag}) as response:
                assert response.headers["Content-Range"] == f"bytes {start}-{stop - 1}/{size}"
                assert int(response.headers["Content-Length"]) == stop - start
                local.seek(start)
                assert response.read() == local.read(stop - start), requested
    with query(416, Range=f"bytes={size}-") as rejected:
        assert rejected.headers["Content-Range"] == f"bytes */{size}"
    with query(304, **{"If-None-Match": etag}):
        pass
    print("Verified byte ranges, cross-file seeks, rejected ranges and the film ETag")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="https://voyager.co-dex.io/")
    parser.add_argument("--version", help="Append a cache-busting query to every URL")
    parser.add_argument("--media-only", action="store_true", help="Check just the widescreen film")
    options = parser.parse_args()
    base = options.base.rstrip("/") + "/"
    suffix = "?v=" + quote(options.version) if options.version else ""
    paths = [FILM] if options.media_only else [p for p in sorted(ROOT.rglob("*")) if p.is_file()]
    check_files(base, suffix, paths)
    check_seeking(base + "assets/journey.mp4" + suffix)
