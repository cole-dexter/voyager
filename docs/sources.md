# Distances and visual sources

## The ruler

A single pixel has a different meaning as the observer changes scale. In **True scale**, if the displayed distance is *D* km and the ruler is *W* CSS pixels wide, a displacement of *d* km covers *W d / D* pixels. The readout gives *D / W* km per CSS pixel. Directions are projected onto one axis to compare distances. The planets, spacecraft and stars do not lie on a straight line in space.

The timeline has nine equally spaced landmarks. Between neighboring spans *A* and *B*, a fraction *u* of that interval corresponds to *A × (B / A)ᵘ*. Halfway therefore means the geometric mean of the spans. Logarithmic spacing makes the range from 12,742 km to about 8.8 × 10²³ km navigable. A marker stays legible when an object is smaller than one pixel. Once the distance from Earth to Voyager falls below one pixel, they share a label.

A diameter is measured edge to edge. A distance from Earth is measured center to center, or to the spacecraft. The Sun sits about 26,000 light-years from the center of the Milky Way. At the largest scale the observer is at the center of their own observable region. Its luminous rim represents the horizon of that region. It makes no claim about the size, shape or edge of the entire universe.

| Landmark | Adopted span | Source or convention |
| --- | ---: | --- |
| Earth | 12,742 km | Twice the rounded mean radius from [NASA JPL](https://ssd.jpl.nasa.gov/planets/phys_par.html) |
| Moon | 384,400 km | [Mean Earth–Moon distance](https://science.nasa.gov/moon/facts/) |
| Sun | 149,597,870.7 km | [One astronomical unit](https://ssd.jpl.nasa.gov/astro_par.html), used for the average Earth–Sun distance |
| Voyager 1 | 25,946,274,149 km interpolated at the film epoch | [JPL Horizons observer ephemeris](https://ssd.jpl.nasa.gov/horizons/) |
| Proxima Centauri | 4.246 light-years | [Gaia DR3 source 5853498713190525696](https://gea.esac.esa.int/tap-server/tap/sync?REQUEST=doQuery&LANG=ADQL&FORMAT=csv&QUERY=SELECT%20TOP%201%20source_id%2C%20parallax%2C%20parallax_error%20FROM%20gaiadr3.gaia_source%20WHERE%20source_id%3D5853498713190525696), 768.06654 milliarcseconds of parallax |
| Milky Way | 100,000 light-years | Approximate [stellar disk diameter](https://imagine.gsfc.nasa.gov/science/objects/milkyway1.html) |
| Andromeda | 2.5 million light-years | Approximate [distance to M31](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-31/) |
| Cosmic web | 500 million light-years | Illustrative subregion comparable in length to the [Coma Wall](https://science.nasa.gov/universe/galaxies/large-scale-structures/) |
| Observable universe | 93 billion light-years | Approximate present-day [diameter](https://www.britannica.com/topic/observable-universe) |

A Julian year is 365.25 days of 86,400 seconds. Light travels 299,792.458 km each second. One light-year is therefore 9,460,730,472,580.8 km. Distances on cosmological scales include the expansion of space. The age of the universe cannot be obtained by dividing its present radius by the speed of light.

## Voyager 1

[Mission milestones](https://science.nasa.gov/mission/voyager/voyager-1/) include launch from Cape Canaveral on September 5, 1977, the Jupiter encounter in March 1979, the Saturn encounter in November 1980, and entry into interstellar space in 2012. Voyager 1 is moving at about 17 km/s relative to the Sun. Earth's orbital motion changes the range to the spacecraft, which can even decrease for part of the year.

[ephemeris.py](../tools/ephemeris.py) requests observer quantities 20 and 21 for target `-31` from `500@399` (Earth's center) via the [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html). The bundled table contains range in km and range rate in km/s every four days from 2024-01-01 to 2040-01-01 UTC. The browser uses cubic Hermite interpolation with those endpoint speeds. It uses the nearest endpoint outside the table, and the information panel shows the date used. There is no live spacecraft telemetry.

The [independent one-minute sample](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27-31%27&CENTER=%27500%40399%27&START_TIME=%272026-12-15%2000%3A00%27&STOP_TIME=%272026-12-15%2000%3A01%27&STEP_SIZE=%271%20m%27&QUANTITIES=%2720%2C21%27) for the film epoch, 2026-12-15 00:00 UTC, gave 173.440130248864 AU and 1,442.45757839 light-minutes at production time. A future Horizons update may refine a prediction. The [tests](../tests/scales.test.mjs) check the bundled interpolation against these figures.

A second query at a one-day cadence covering the same period returned 5,845 samples. Of these, 4,383 fell between the bundled data points. The largest difference was 80.16 km, or about 0.27 milliseconds in one-way light time. The median range difference was 11.48 km. These figures measure interpolation accuracy relative to the supplied ephemeris. Future changes to the trajectory are a separate source of uncertainty.

| Film comparison | Calculation before rounding |
| --- | --- |
| The trip by radio | 25.946 billion km ÷ 299,792.458 km/s ≈ 24 h 2 min |
| The next nearest star | 4.246 light-years ÷ Voyager range ≈ 1,548 |
| The Milky Way shrunk to Earth's diameter | Voyager range ÷ 100,000 light-years × 12,742 km ≈ 34.95 cm |
| The observable universe across | 93 billion light-years ÷ Voyager range ≈ 33.91 trillion |

## Images, models and music

* [NASA Voyager 3D model](https://science.nasa.gov/resource/voyager-3d-model/) from NASA Visualization Technology Applications and Development. The renderer reads the GLB geometry and maps directly, with custom lighting and shadows.
* Day, night, cloud, Sun, Jupiter, Saturn and ring maps from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The supplied maps were resized, channel-selected, contrast-adjusted where needed, compressed and relit in the shaders. Retain attribution with redistributed images and film clips.
* Lunar color map from the [NASA Scientific Visualization Studio CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/), LRO and Arizona State University. The color map was resized and compressed.
* The sky combines the 8K Milky Way and star-map EXR layers from the [NASA Scientific Visualization Studio Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/) with new tone mapping and procedural points for parallax. The apparent flight through these stars is artistic.
* [Milky Way illustration](https://science.nasa.gov/resource/the-milky-way-galaxy/) by NASA/JPL-Caltech/R. Hurt (SSC/Caltech), cropped for the disk and used to seed the rendered star distribution. [Andromeda in ultraviolet](https://science.nasa.gov/photojournal/andromeda/), NASA/JPL-Caltech, GALEX, PIA15416. The renderer projects the image onto a tilted disk and adjusts its colors.
* Proxima is an artistic rendering of a red dwarf. The cosmic web and horizon show an original, seeded particle simulation. This illustrates gravitational clustering. Individual points do not represent cataloged galaxy positions.
* The piano-like notes, pads, bass, radio pulses and flybys are synthesized by [score.py](../tools/score.py). No library recordings or spacecraft audio are used.
* [Inter](../dist/assets/fonts/inter-license.txt), [Space Grotesk](../dist/assets/fonts/spacegrotesk-license.txt) and [IBM Plex Mono](../dist/assets/fonts/ibmplexmono-license.txt) are packaged under the SIL Open Font License.

This work has made use of data from the European Space Agency (ESA) mission [Gaia](https://www.cosmos.esa.int/gaia), processed by the [Gaia Data Processing and Analysis Consortium](https://www.cosmos.esa.int/web/gaia/dpac/consortium). Funding for the DPAC has been provided by national institutions, in particular the institutions participating in the Gaia Multilateral Agreement.

The animations illustrate the journey. Lighting, camera motion, signal timing and close-up sizes are directed for readability. No endorsement by any space agency is implied.
