# Distances and visual sources

## One distance coordinate

The map uses a logarithmic camera coordinate *z*. The reference span is *D = 12,742 × 10ᶻ* km. The apparent diameter of Earth at the start defines *R* in CSS pixels. The scale at every point is therefore *D / R* km per pixel. A projected separation of *d* km spans *R d / D* pixels. A display *W* pixels wide covers *W D / R* km. Dragging the same distance along the timeline always multiplies the viewing scale by the same factor.

The 25 landmarks annotate this continuous space. Several annotations describe a particular object inside the frame. For example, the geostationary altitude is the distance from Earth's surface, while the view includes nearly the whole orbit. The nine main landmarks below use a specific reference distance or diameter. The optional linear ruler compares lengths along one axis with its own calibrated pixel width. Close-ups enlarge subjects independently.

Small dots and halos keep objects visible. The blue and gold markers combine as the projected Earth–Voyager 1 separation falls below one pixel. The guided tour computes the timing from the current viewport. On a larger screen, the two dots can remain distinct for longer. The film uses its own 1080-pixel frame.

Distances are measured from the center of Earth unless otherwise specified. The Sun sits about 26,000 light-years from the center of the Milky Way. At the largest scale the observer is at the center of their own observable region. Its luminous rim illustrates the horizon of that region. The full size, shape and possible boundary of the universe are unknown.

| Landmark | Adopted span | Source or convention |
| --- | ---: | --- |
| Earth | 12,742 km | Twice the rounded mean radius from [NASA JPL](https://ssd.jpl.nasa.gov/planets/phys_par.html) |
| Moon | 384,400 km | [Mean Earth–Moon distance](https://science.nasa.gov/moon/facts/) |
| Sun | 149,597,870.7 km | [One astronomical unit](https://ssd.jpl.nasa.gov/astro_par.html), used for the average Earth–Sun distance |
| Voyager 1 | 25,946,274,149 km interpolated at the film epoch | [JPL Horizons observer ephemeris](https://ssd.jpl.nasa.gov/horizons/) |
| Proxima Centauri | 4.246 light-years | [Gaia DR3 source 5853498713190525696](https://gea.esac.esa.int/tap-server/tap/sync?REQUEST=doQuery&LANG=ADQL&FORMAT=csv&QUERY=SELECT%20TOP%201%20source_id%2C%20parallax%2C%20parallax_error%20FROM%20gaiadr3.gaia_source%20WHERE%20source_id%3D5853498713190525696), 768.06654 milliarcseconds of parallax |
| Milky Way | 100,000 light-years | Approximate [stellar disk diameter](https://imagine.gsfc.nasa.gov/science/objects/milkyway1.html) |
| Andromeda | 2.5 million light-years | Approximate [distance to M31](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-31/) |
| Cosmic web | 500 million light-years | Approximate scale of [Laniakea](https://apod.nasa.gov/apod/ap140910.html) |
| Observable universe | 93 billion light-years | Approximate present-day [diameter](https://www.britannica.com/topic/observable-universe) |

A Julian year is 365.25 days of 86,400 seconds. Light travels 299,792.458 km each second. One light-year is therefore 9,460,730,472,580.8 km. Distances on cosmological scales include the expansion of space. The age of the universe cannot be obtained by dividing its present radius by the speed of light. The readout uses a fixed span and a nominal 17 km/s for Voyager. These comparisons ignore the changing expansion rate, gravity, acceleration and the evolution of the objects themselves.

## Voyager 1

[Mission milestones](https://science.nasa.gov/mission/voyager/voyager-1/) include launch from Cape Canaveral on September 5, 1977, the Jupiter encounter in March 1979, the Saturn encounter in November 1980, and entry into interstellar space in 2012. Voyager 1 is moving at about 17 km/s relative to the Sun. Earth's orbital motion changes the range to the spacecraft, which can even decrease for part of the year.

[ephemeris.py](../tools/ephemeris.py) requests observer quantities 20 and 21 for target `-31` from `500@399` (Earth's center) via the [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html). The bundled table contains range in km and range rate in km/s every four days from 2024-01-01 to 2040-01-01 UTC. The browser uses cubic Hermite interpolation with those endpoint speeds. It uses the nearest endpoint outside the table, and the information panel shows the date used. There is no live spacecraft telemetry.

For the outward progress counter the script also requests geometric vector table 6 from the Sun’s center (`500@10`) at the same UTC epochs. The 24-hour change subtracts the interpolated range one day earlier in each reference frame. The last-visit comparison uses the solar range. Kilometre digits show the motion of the prediction and do not imply kilometre-level accuracy.

The [independent one-minute sample](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27-31%27&CENTER=%27500%40399%27&START_TIME=%272026-12-15%2000%3A00%27&STOP_TIME=%272026-12-15%2000%3A01%27&STEP_SIZE=%271%20m%27&QUANTITIES=%2720%2C21%27) for the film epoch, 2026-12-15 00:00 UTC, gave 173.440130248864 AU and 1,442.45757839 light-minutes at production time. A future Horizons update may refine a prediction. The [tests](../tests/scales.test.mjs) check the bundled interpolation against these figures.

A second query at a one-day cadence covering the same period returned 5,845 samples. Of these, 4,383 fell between the bundled data points. The largest difference was 80.16 km, or about 0.27 milliseconds in one-way light time. The median range difference was 11.48 km. These figures measure interpolation accuracy relative to the supplied ephemeris. Future changes to the trajectory are a separate source of uncertainty.

| Film comparison | Calculation before rounding |
| --- | --- |
| The trip by radio | 25.946 billion km ÷ 299,792.458 km/s ≈ 24 h 2 min |
| The next nearest star | 4.246 light-years ÷ Voyager range ≈ 1,548 |
| The Milky Way shrunk to Earth's diameter | Voyager range ÷ 100,000 light-years × 12,742 km ≈ 34.95 cm |
| The observable universe across | 93 billion light-years ÷ Voyager range ≈ 33.91 trillion |

## The two flight paths

[tracks.py](../tools/tracks.py) queries Horizons for heliocentric ecliptic J2000 position vectors in kilometers for targets −31 and −32. It samples each spacecraft every three hours for the first three days, weekly through 1989 and at 150-day intervals afterward, with a final point on December 15, 2026. Simplifying the paths retains sharp changes in direction at the planets. The gold path follows Voyager 1. The pale dashed path follows [Voyager 2](https://science.nasa.gov/mission/voyager/voyager-2/).

The map uses the position of Earth at Voyager 1's launch as an origin. Its first projection axis runs toward Voyager 1. The last part of that path is adjusted smoothly to the predicted geocentric range for the viewing date. Voyager 2 follows the fixed historical path. Inner planets begin at launch-era longitudes. Giant planets use the directions of the spacecraft at their encounters. Orbital motion is illustrative and sped up. These positions combine several dates.

The projection preserves the chosen separations to Voyager 1, the Moon, Proxima and Andromeda. Other directions may foreshorten distances. In particular, the flight paths show the changes in direction at the giant planets without predicting where the spacecraft or planets would appear on the sky tonight.

## From satellites to superclusters

| Feature | Adopted scale and source |
| --- | --- |
| Earth orbit | The [International Space Station](https://www.nasa.gov/international-space-station/space-station-facts-and-figures/) circles Earth about every 90 minutes. Geostationary satellites are about [35,786 km above the equator](https://www.esa.int/Enabling_Support/Space_Transportation/Types_of_orbits). |
| Webb | The [James Webb Space Telescope](https://science.nasa.gov/mission/webb/orbit/) orbits the Sun–Earth L2 point, roughly 1.5 million km from Earth. |
| Kuiper Belt | The [main belt](https://science.nasa.gov/solar-system/kuiper-belt/facts/) lies about 30–50 AU from the Sun. Asteroids and Kuiper Belt objects use representative distributions. |
| Heliopause | Independent Horizons vectors at the two crossings give about 121.6 AU for [Voyager 1 in 2012](https://www.jpl.nasa.gov/news/nasa-spacecraft-embarks-on-historic-journey-into-interstellar-space/) and 119.0 AU for [Voyager 2 in 2018](https://www.jpl.nasa.gov/news/nasas-voyager-2-probe-enters-interstellar-space/). The surface changes with direction and solar activity. |
| Oort Cloud | [NASA](https://science.nasa.gov/solar-system/oort-cloud/facts/) places the inner edge around 2,000–5,000 AU and the outer edge around 10,000–100,000 AU. The cloud remains hypothetical. |
| Local Bubble | A characteristic diameter of about 1,000 light-years follows the radius reported by [Zucker et al.](https://arxiv.org/abs/2201.05124). The gas wall is illustrative. |
| Orion Arm | The [Sun](https://science.nasa.gov/sun/facts/) lies in a spur about 26,000 light-years from the Galactic center. |
| Large Magellanic Cloud | About 162,000–163,000 light-years away, consistent with the geometric distance measured by [Pietrzyński et al.](https://arxiv.org/abs/1903.08096). |
| Local Group and Virgo | Our [group of galaxies](https://science.nasa.gov/universe/galaxies/large-scale-structures/) spans roughly 10 million light-years. [M87](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-87/) is a representative Virgo Cluster member at about 54 million light-years. |
| Laniakea and voids | [Tully et al.](https://arxiv.org/abs/1409.0880) describe Laniakea using the motions of galaxies. Surrounding filaments and voids are numerical illustrations of [large-scale structure](https://science.nasa.gov/universe/galaxies/large-scale-structures/). |

## The nearby field and the cosmic web

[stars.py](../tools/stars.py) samples ESA Gaia DR3 sources with measured parallax greater than 40 milliarcseconds and parallax divided by its quoted uncertainty greater than 20. The selected 5,228 sources nominally lie within 25 parsecs. The sample is incomplete, especially for close pairs and bright stars.

The program converts right ascension, declination and inverse parallax to three-dimensional coordinates, rotating the axes so Proxima Centauri lies along the first axis. Each eight-byte record stores three signed coordinates at 400 units per light-year, a color index and a brightness proxy. Proxima has a dedicated marker and is skipped in the point cloud. The map enhances color and brightness and uses depth-dependent parallax for the surrounding stars. It does not represent a sky survey at a single epoch.

[clouds.py](../tools/clouds.py) integrates seeded gas shells. [web.py](../tools/web.py) evolves particles under gravity and [filaments.py](../tools/filaments.py) samples that volume at several scales. Additional stars and galaxy groups are synthesized. The arcs in the model cluster use a singular isothermal sphere lens with weak external shear. They illustrate gravitational lensing without claiming an observed arrangement of sources in Virgo.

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
