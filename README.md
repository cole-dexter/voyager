# Voyager — A Journey of Scale

[Explore Voyager on GitHub Pages](https://cole-dexter.github.io/voyager-scale/)

How far can a radio message travel in a day? Start over Cape Canaveral, find Voyager 1, and pull back until the whole journey fits inside a single pixel.

![Earth at the start of the interactive journey](docs/explorer.jpg)

## Run locally

The complete website lives in [dist](dist). A static server is enough. The browser loads native ES modules, WebGL shaders, a local ephemeris and packaged media. No build, account, API key or third-party network request is needed to explore.

```sh
python3 -m http.server 3000 --directory dist
```

Open [localhost:3000](http://localhost:3000/). A web server allows the browser to load the model, data and ES modules. The same directory can go on any static host that serves JavaScript modules, MP4, WebVTT and WOFF2 with the correct content types. Byte ranges let the player seek efficiently.

## Take the explorer offline

Run `npm run portable` with Node.js 20.1 or later. This creates `.render/Voyager-offline.html` from the files in `dist`. Copy the single HTML file to another computer and open it in a modern desktop browser. It includes the 3D model, images, measurement data, soundtrack, 36-second film and captions. The external links in the source notes still need a connection.

The export is about 67 MB. A browser or managed device may restrict scripts in local files. In that case, use the hosted site or the local server above. Keep the hosted site on the regular `dist` version so visitors can explore without downloading the movie.

## Explore

* **Close-ups** frame each subject for detail. Drag horizontally to turn it. Double-click to reset the angle. Select the gold Voyager marker on Earth to jump to the spacecraft.
* **True scale** places distances on a linear ruler. As you zoom out, check the distance represented by one pixel and the comparison with Voyager. **Auto zoom** pauses at each landmark. Pause it yourself to inspect any span.
* Scroll or pinch, swipe vertically, drag the timeline, or choose a destination. The arrow keys, plus and minus, Page Up and Page Down also move between stops. Home returns to Earth and End jumps to the observable universe.
* **Watch film** opens a 36-second vertical film with its own score, standard playback controls, English captions and a download button. The information panel includes a transcript and sources. Sound for the explorer is opt-in.

The location hash remembers your position. Try [Voyager 1](http://localhost:3000/#voyager), [Earth to Voyager](http://localhost:3000/#scale/voyager) and [the observable universe](http://localhost:3000/#scale/universe). A position between landmarks can be saved as well.

## What the numbers mean

The explorer estimates the current distance from Earth's center to Voyager 1 using [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/). The film uses a fixed epoch of December 15, 2026 at 00:00 UTC. At that instant Voyager was about 25.95 billion km away, just over 24 light-hours. The predicted range changes throughout the year as Earth orbits the Sun.

One ruler length covers a distance or diameter specified above the scene. The gold travel arc, signal timing, lighting and camera paths are illustrative. A dot can mark a location much smaller than a pixel. The whole universe may extend far beyond the 93-billion-light-year diameter of the observable region.

See [Distances and visual sources](docs/sources.md) for the mathematics, data, assumptions and credits.

## Make changes

| Location | Contents |
| --- | --- |
| [dist/app/scales.js](dist/app/scales.js) | Landmarks, range interpolation and zoom mapping |
| [dist/app/measure.js](dist/app/measure.js) | Calibrated ruler, labels and launch marker |
| [dist/app/scene.js](dist/app/scene.js) | Shared renderer, scene composition and flight between close-ups |
| [dist/app/main.js](dist/app/main.js) | Gestures, camera state, accessibility, media and navigation |
| [tools/film.js](tools/film.js) | Camera moves, lighting, text and signal animation for the film |
| [tools/score.py](tools/score.py) | Synthesized soundtrack, spacecraft cues and ambient loop |
| [tools/web.py](tools/web.py) | Particle simulation for the cosmic web and observable region |
| [docs/production.md](docs/production.md) | Build instructions for the film and generated assets |

The static site honors reduced-motion preferences. Devices without WebGL 2 use a set of portraits rendered from the same scenes. The distance controls, measured view, keyboard navigation and movie remain available. A software WebGL device uses those portraits while scrubbing, then draws the chosen subject in 3D.

## Verify

Use Node.js 20 or later. The numerical tests run without installing any packages. The browser checks use Playwright, a local Chromium build with H.264 and AAC support, and software WebGL. Requests are intercepted and answered with files from the checkout.

```sh
npm test
npm ci
CHROMIUM=/usr/bin/chromium npm run check:browser
```

Set `CHROMIUM` to your installed Chrome or Chromium executable. If the variable is absent the scripts try the Linux system Chromium and then Playwright's browser. The suite also runs axe-core against the Earth, ruler, mobile and information views. Browser checks save screenshots under `.render/screens/`. Individual groups can run separately, for example `node tools/check-site.mjs flow touch media`.

Run `node tools/check-site.mjs tour` to watch the whole measured journey in real time and verify every stop. For a second browser engine, install Playwright WebKit with `npx playwright install webkit` and run `npm run check:webkit`. That suite checks the timeline, accessible controls and fallback layouts in WebKit.

After creating the portable HTML, run `PORTABLE=.render/Voyager-offline.html node tools/check-site.mjs media flow desktop` to test the single-file version. The test supplies the HTML to a network-isolated browser, blocks requests for any separate files and compares the browser's downloaded movie with the original.

The repository includes all player assets. Full-resolution capture frames and the separate 60 fps social export stay outside Git.

## Publish on GitHub Pages

The `gh-pages` branch serves the contents of `dist` at its root. After committing changes on `main`, run `git push origin main` and `git subtree push --prefix dist origin gh-pages`. Keep Pages configured to deploy from `gh-pages` and `/ (root)`.
