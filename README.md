# Voyager — A Journey of Scale

[Open the explorer](https://cole-dexter.github.io/voyager/) · [Take the 90-second journey](https://cole-dexter.github.io/voyager/#journey) · [Find Voyager 1](https://cole-dexter.github.io/voyager/#voyager) · [Watch the 36-second film](https://cole-dexter.github.io/voyager/assets/voyager.mp4)

In 1977, Voyager 1 left Earth. Its radio signal now needs about a day to reach us. How far do you have to pull back before all that distance fits inside a single pixel?

![Earth and Voyager 1 at the start of the journey](docs/explorer.jpg)

## Explore

Select **Take the journey** to fly from Earth to the observable horizon in 90 seconds. The camera passes through 25 landmarks without stopping. Follow Earth's blue marker and Voyager's gold one. Once they are less than a pixel apart, a single two-color marker follows them out through the galaxy.

- **Take control** by scrolling, pinching, swiping vertically or dragging the timeline. Fast swipes glide to a stop. Tap to stop immediately. A horizontal drag rotates the view. Double-click or double-tap to reset the angle. Pause the tour at any point and choose **Resume journey** to pick up there.
- **Navigate** with the gold ticks, the arrow keys, Page Up and Page Down. Hold a zoom button for continuous movement. Home returns to Earth and End visits the observable horizon.
- **Measure** by opening the one-pixel readout. Compare the width of your screen with Earth, light travel time and Voyager's speed. Open the linear ruler for an edge-to-edge comparison, or copy a link to the current zoom and orientation.
- **Inspect** the spacecraft and ten other subjects in **Close-ups**. **Back to map** returns you to your place. Try [Jupiter](https://cole-dexter.github.io/voyager/#close/jupiter) or [Saturn](https://cole-dexter.github.io/voyager/#close/saturn).
- **Listen** by turning on the sound. Synthesized radio tones and spatial layers change with scale. **Watch film** opens the new continuous zoom and the original flyby film. Both have English captions, a transcript and a download button.

![Voyager 1, Voyager 2 and the solar system on one continuous scale](docs/voyager.jpg)

## What the numbers mean

The camera uses a single logarithmic distance coordinate. Equal travel along the timeline always multiplies the viewing scale by the same amount. Marker sizes, colors and lighting are chosen for visibility. One pixel means a CSS pixel on the interactive map.

The explorer interpolates the predicted distance from Earth's center to Voyager 1 using [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/). The films use December 15, 2026 at 00:00 UTC, about 25.95 billion km or 24 hours and 2 minutes by radio. The map combines different encounter dates to show both paths. Nearby star positions come from ESA's Gaia DR3. Farther out, illustrative gas, galaxies and simulations show the structure of the cosmos. The observable universe spans approximately 93 billion light-years today. Its horizon tells us how far we can see. The size of the entire universe remains unknown.

See [Distances and visual sources](docs/sources.md) for the mathematics, assumptions, data and credits.

## Run locally

The complete site lives in [dist](dist). The browser loads native ES modules, WebGL shaders, a local ephemeris and packaged media. No build, account, API key or third-party requests are required.

```sh
python3 -m http.server 3000 --directory dist
```

Open [localhost:3000](http://localhost:3000/). For other static hosts, serve JavaScript modules, MP4, WebVTT and WOFF2 with their usual MIME types. Support for byte ranges lets the player seek efficiently.

To make an offline copy, run `npm run portable` with Node.js 20.1 or later. Copy `.render/Voyager-offline.html` to a computer and open it in a modern desktop browser. The single file includes the 3D model, data, images, fonts, audio, both films and captions. External source links require a connection. If a managed browser blocks scripts in local files, use the static server above.

## Make changes

| Location | Contents |
| --- | --- |
| [journey.js](dist/app/journey.js) and [transport.js](dist/app/transport.js) | Landmarks, logarithmic zoom, tour pacing, inertia and the pixel crossing |
| [camera.js](dist/app/camera.js) and [chart.js](dist/app/chart.js) | Projection, camera framing, launch paths, orbits, markers and labels |
| [field.js](dist/app/field.js) and [light-layer.js](dist/app/light-layer.js) | Catalog stars, gas, dust, clusters and GPU or Canvas rendering |
| [scene.js](dist/app/scene.js) and [backdrop.js](dist/app/backdrop.js) | Planetary lighting, star atlas, spacecraft, galaxies and observable horizon |
| [scales.js](dist/app/scales.js) and [measure.js](dist/app/measure.js) | Ephemeris, unit conversion and linear comparison ruler |
| [main.js](dist/app/main.js) and [sound.js](dist/app/sound.js) | Gestures, accessibility, links, media and the adaptive soundscape |
| [zoom-film.js](tools/zoom-film.js), [film.js](tools/film.js) and [tour-film.js](tools/tour-film.js) | The two vertical films and the optional 90-second widescreen export |
| [Production notes](docs/production.md) | Render the films, score and generated assets |

The explorer honors reduced-motion preferences. Without WebGL 2 the map still runs in Canvas, with fallback surfaces rendered from the same scenes. Software WebGL devices use lighter views while zooming. The numerical scale and controls are shared across rendering paths.

## Verify

```sh
npm test
npm ci
CHROMIUM=/usr/bin/chromium npm run check:browser
node tools/check-site.mjs gpu tour
```

Numerical tests only need Node.js. The browser checks use Playwright, a Chromium build with H.264 and AAC support, and software WebGL. Set `CHROMIUM` to your browser executable if needed. Tests serve the checkout locally under the same `/voyager/` path as GitHub Pages, exercise gestures, accessibility, graphics and media, and save screenshots to `.render/screens/`. The optional GPU check exercises the accelerated rendering path at every landmark. The real-time tour check watches a full pass, checks every landmark and tests replay.

Install Playwright WebKit with `npx playwright install webkit` and run `npm run check:webkit` for a second engine. To test the portable version, run `npm run portable` followed by `PORTABLE=.render/Voyager-offline.html node tools/check-site.mjs media flow share desktop`. The test streams only that HTML document over a temporary loopback connection, blocks external requests and checks the downloaded movie byte for byte.

## Publish on GitHub Pages

The `gh-pages` branch serves the contents of `dist` at its root. After committing changes on `main`, run `git push origin main` and `bash tools/pages.sh`. Keep Pages configured to deploy from `gh-pages` and `/ (root)`. The repository includes both player films. Full-resolution capture frames, the 60 fps social master and the 90-second presentation master stay outside Git.
