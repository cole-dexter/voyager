# Reproduce the films

The site opens the [two-minute widescreen journey](../dist/assets/journey.mp4) by default. It also includes the [continuous zoom](../dist/assets/voyager.mp4) and the [original flybys](../dist/assets/flybys.mp4). Rebuilding them is optional. The vertical zoom uses the same [camera](../dist/app/camera.js), [scene](../dist/app/scene.js), [map](../dist/app/chart.js), [star field](../dist/app/field.js), ephemeris, model and lighting as the site.

[zoom-film.js](../tools/zoom-film.js) retimes the pullback to 36 seconds, frames it for portrait screens and adds titles. At about 17 seconds the gap between the two markers drops below one output pixel. The last 0.47 seconds blend back to the opening Earth for looping. [film.js](../tools/film.js) supplies shared typography, compositing and the original flyby sequence. Rendering samples the camera at explicit times, independent of the speed of the machine.

## Requirements

Use Node.js 20+, Python 3.11+, Bash, FFmpeg with libx264, AAC and libmp3lame, and Chromium or Chrome with WebGL 2. These instructions assume a Unix-like system. Set the `CHROMIUM` environment variable if the executable is outside the standard Linux path. The capture uses Chromium's software WebGL to keep renders reproducible without a desktop GPU.

Run from the project root. Allow at least 12 GB of free space per edition for lossless frames and exports. Processing time depends on the CPU.

```sh
npm ci
python3 -m venv .render/venv
. .render/venv/bin/activate
python3 -m pip install -r tools/requirements.txt
export CHROMIUM=/usr/bin/chromium
```

If using Playwright's own browser, run `npx playwright install chromium` and leave `CHROMIUM` unset. For testing the finished movie, use a browser build with H.264 and AAC playback.

## Review keyframes

```sh
node tools/render.mjs --width 540 --fps 60 --folder .render/proof 0 4 6.3 7.9 10.5 13.2 16.8 20 23.5 27.1 30.5 34 36
```

The frame at 36 seconds matches the opening shot. The export ends one frame earlier so repeated playback does not hold a duplicate. A positional argument is a time in seconds. Without explicit times the renderer uses a half-open interval, with `--start` and `--end` in seconds.

## Render and encode

After setup, `npm run film` runs the complete sequence below for the zoom. Each edition needs its own frame directory. Move any frames from an earlier project version before using resume.

```sh
python3 tools/score.py
bash tools/export-audio.sh
node tools/render.mjs --png --fps 60 --resume
bash tools/export-film.sh both
python3 tools/check-film.py
python3 tools/posting-kit.py
```

The score writes a 36-second soundtrack and an independent 72-second explorer loop at 48 kHz. In the explorer, [sound.js](../dist/app/sound.js) layers stereo harmonics and a radio motif over that loop as the camera travels. The export applies a linear gain trim for a target near −14 LUFS integrated. The arrangement leaves room for the radio pulses around the one-day light-time comparison.

The lossless sequence runs from `f00000.png` through `f02159.png` in `.render/frames/`. Resume skips existing frames. Use a fresh frame directory after changing the artwork or timing. To regenerate a range, omit `--resume` and specify `--start` and `--end`.

| Output | Purpose |
| --- | --- |
| `.render/Voyager-1.mp4` | 1080 × 1920 at 60 fps, H.264 High, BT.709, 256 kb/s stereo AAC |
| `dist/assets/voyager.mp4` | Web player, 1080 × 1920 at 30 fps, two-pass H.264, 160 kb/s stereo AAC |
| `.render/Voyager-posting-kit.zip` | Social master, portrait and landscape covers, sample post with credits, English SRT and WebVTT |
| `dist/assets/audio/orbit.mp3` | Original browser ambience with separate sound controls |

Run `bash tools/export-film.sh social` or `bash tools/export-film.sh web` to encode just one version. Set `MASTER` to change the path for the social master. If the destination is outside the default location, pass the path explicitly to `check-film.py` and `posting-kit.py --film`.

The player version reads every other lossless frame directly. Both copies put metadata ahead of media for progressive playback. The movie carries its text visually. The accompanying caption files add a readable timed track, including audio cues. Keep the attribution in [the sample post](caption.txt) with redistributed footage.

## Original flyby edition

To reproduce the original camera moves separately, use the same score and an independent folder. The following commands leave the main zoom exports intact.

```sh
node tools/render.mjs --flybys --folder .render/flyby-frames --png --fps 60 --resume
FRAMES=.render/flyby-frames MASTER=.render/Flybys.mp4 PLAYER=.render/Flybys-web.mp4 bash tools/export-film.sh
python3 tools/check-film.py .render/Flybys.mp4 .render/Flybys-web.mp4
```

The companion track and cover live at `dist/assets/flybys.vtt` and `dist/assets/flybys.jpg`.

## Widescreen journey

The two-minute edition follows the site's tour at 1920 × 1080. Its reference distance and screen-pixel crossing match a desktop window of that size. [tour-film.js](../tools/tour-film.js) adds a spacecraft pass at the opening, physical measurements and a progress line. The final frame stays on the horizon. A dedicated [two-minute arrangement](../tools/tour-score.py) of the same theme uses the instruments from the social film. Allow 16 GB for the widescreen lossless sequence and both exports.

```sh
node tools/render.mjs --tour --width 960 --folder .render/wide-proof 0 2 12 32 46.7 64.9 68 89.3 109.3 120
python3 tools/tour-score.py
node tools/render.mjs --tour --fps 30 --png --resume
bash tools/export-film.sh tour
python3 tools/check-film.py --tour
node tools/card.mjs --tour
python3 tools/posting-kit.py --tour
```

After setup, `npm run film:tour` runs the full production sequence. The 3,600 lossless frames live in `.render/journey-frames/`. Use a fresh directory if the timing, content or rendering code changes. To encode just one copy, run `bash tools/export-film.sh tour-web` or `bash tools/export-film.sh tour-master`.

| Output | Purpose |
| --- | --- |
| `dist/assets/journey.mp4` | Default player film at 1920 × 1080, 30 fps, two-pass H.264 averaging 5,480 kb/s with 192 kb/s AAC stereo |
| `.render/Voyager-Journey.mp4` | High-quality 1080p30 master with 256 kb/s AAC stereo |
| `dist/assets/journey.vtt` | 26 timed cues for browsers with WebVTT support |
| `.render/Voyager-Journey-posting-kit.zip` | Master, 16:9 cover, link preview, [suggested post with chapters and credits](journey-post.txt), English SRT and WebVTT |

The exporter samples the visible words at 30 fps to make the captions and embeds a selectable English track in both MP4s. Players with chapter navigation can jump to the nine main landmarks or to **One pixel** at 59.7 seconds, just before Earth and Voyager merge. All ten chapters begin on keyframes. On a 1920 × 1080 display the markers meet about 65 seconds into the journey. On other screens the interactive caption follows the actual pixel crossing.

The higher-bitrate master stays outside Git. Use the [journey link](https://voyager.co-dex.io/#journey) to play the interactive version or the player's **Look around** button to switch to the map at any point in the widescreen film. With reduced motion enabled, use the play button to start.

## Verification

`python3 tools/check-film.py` checks the codec, duration, frame rate, color metadata, fast start and attribution. It decodes every frame, checks for blanks, measures the loop transition, flags isolated discontinuities, and verifies loudness and true peak. `npm run check:browser` tests the actual player, captions, seek behavior and a SHA-256 comparison of the linked MP4 with the checkout.

## Optional asset refreshes

* `python3 tools/ephemeris.py` fetches the Voyager range table from NASA JPL. Rerun the numerical tests if Horizons has issued predictions for a newer trajectory. The film and copy use an explicit reference date.
* `python3 tools/tracks.py` samples both spacecraft's heliocentric trajectories from JPL Horizons and writes `dist/app/tracks.js`. `python3 tools/stars.py` queries Gaia DR3 and writes the binary nearby field. Both cache their source data under `.render/data/`.
* `python3 tools/clouds.py` integrates the illustrated gas shells and dust into WebP layers using NumPy, SciPy and Pillow.
* `python3 tools/web.py` uses a C++17 compiler, NumPy and SciPy to evolve 216³ particles on a periodic mesh. Cloud-in-cell mass deposition, FFT gravity and 31 integration steps produce a deterministic set of 620,000 sample positions in `cosmos.bin`. The simulated pattern illustrates clustering. Individual points have no direct correspondence with observed galaxies.
* `python3 tools/filaments.py` reads the matter simulation and projects three levels of detail for the distant field.
* `sh tools/texture-sizes.sh` produces lower-memory variants of the large textures with ImageMagick 7.
* `node tools/posters.mjs` captures transparent fallback WebP portraits using Chromium and ImageMagick 7. Optional integer arguments select specific landmarks.
* `node tools/card.mjs` renders the wide sharing card. For the vertical cover use the opening frame, for example `magick .render/frames/f00000.png -strip -sampling-factor 4:4:4 -quality 94 dist/assets/cover.jpg`.
* `node tools/stills.mjs 0 3 5 8` creates UI-free screenshots of selected close-ups. Set `SIZE=1920x1080` to change their dimensions.

All texture maps and model files needed to run or render are included in the repository. The [source notes](sources.md) document their provenance. If hosting on another domain, change the canonical link and absolute Open Graph image URL in [index.html](../dist/index.html).
