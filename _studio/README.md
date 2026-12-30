# Working on Elsewhere

Each top-level site is a static directory. It has its own index, styles, fonts, assets and scripts. You can preview a site without the others or move the directory to another server. The only link back is a relative link to `../#folder-name`. The portal has its own assets under `portal/`.

## Add a destination

1. Create a sibling directory such as `parallax/`. Put the first page in `parallax/index.html` and keep any scripts, fonts and styles it needs inside that directory.
2. Put a landscape illustration at `portal/plates/parallax.webp`. A quiet left side leaves room for the title. On phones the frame favors the right side of the image.
3. In the root `index.html`, add an article to the end of `<main id="worlds">`.

```html
<article id="parallax" data-kind="Photography" data-accent="#ffcc99" data-tone="146.832">
  <img class="plate" src="portal/plates/parallax.webp" fetchpriority="low"
       alt="Two views of a house reflected in the same window.">
  <div class="copy">
    <h2><em>Parallax</em></h2>
    <p>Stand between two photographs taken a century apart.</p>
    <a class="enter" href="parallax/">Enter world</a>
  </div>
</article>
```

The preview bar, numbers, keyboard navigation and Index read the articles. Only the first article has the `active` class. Each ID must be unique. The optional accent and frequency in hertz control the ink and ambient chord. A new destination uses a circular icon by default. To draw another icon, add its SVG paths to `icons` in `portal/elsewhere.js` using a 48 by 48 view box.

The URL `/#parallax` previews the illustration. The URL `/parallax/` enters the site directly. Give the new site a return link such as `<a href="../#parallax">Elsewhere</a>`.

## Preview

From the root of the repository run the following command, then open [localhost](http://127.0.0.1:8779/).

```sh
python3 -m http.server 8779 --bind 127.0.0.1
```

No build or package installation is required to serve the site. GitHub Pages publishes the root of `main` at [scottwviteri.com](https://scottwviteri.com/). Keep `CNAME` and the earlier project paths intact. The old homepage is available at [experiments.html](../experiments.html).

## First play

Before judging a game, give someone who has never seen it a clean session. Start on the actual first screen at phone size. Leave out the source, previous conversations, puzzle name, intended insight and walkthrough. If using an assistant as a playtester, start a fresh context and provide only screenshots and ordinary input. Record what the tester can actually see and hear. Prefer a human account of confusion when it conflicts with an assistant's success.

1. Before the first move, ask what the player can point to, what they want to try and what they expect to happen. “I don’t know” is useful.
2. Preserve the first prediction and the screen after the action. Separate what the player knew in advance from what became clear in hindsight. Record a lucky success as a guess.
3. Revisit the first missing connection. Can the player identify the object, see the consequence of changing one choice and predict an unfamiliar case? For an instrument, can they repeat a sound or edit one intended note? Keep room for surprises.
4. Try the revision with a different newcomer. Record any explanation that is still necessary. Keep these observations separate from regression checks, which can verify behavior but cannot measure comprehension.

## Verify the models

Run these commands from the repository root with a current version of Node.js.

```sh
node _studio/orrery-geometry.cjs
node _studio/undertow-math.cjs
node --test _studio/estuary.test.cjs
node _studio/shadows.cjs
node _studio/aftergrowth.cjs
node _studio/hotel.cjs
node _studio/murmur.cjs
node _studio/sky.cjs
node _studio/sky-harmony.cjs
node _studio/sky-scale.cjs
node _studio/sky-timing.cjs
node _studio/sky-memory.cjs
node _studio/sky-model/check.cjs sky/weights.json _studio/sky-model/reference.json
```

The browser checks also need the Playwright package and Chromium. With the local server running, run the following commands from a second terminal. Set `CHROMIUM_PATH` and `CHROMIUM_BIN` if you use a system copy of Chromium. Omit them to use Playwright’s installed browser.

```sh
node _studio/browser.cjs
node _studio/sky-controls.cjs
node _studio/sky-keys.cjs
node _studio/sky-midi.cjs
node _studio/sky-turns.cjs
node _studio/sky-landscape.cjs
node _studio/sky-sound.cjs
node _studio/sky-audio.cjs
node _studio/sky-long.cjs
ESTUARY_BROWSER=1 node --test _studio/estuary.test.cjs
node _studio/undertow-browser.cjs --full
```

To test a published copy, use `ELSEWHERE_BASE=https://scottwviteri.com/ node _studio/browser.cjs`. Pass one or more of `portal`, `extension`, `tour`, `orrery`, `aftergrowth`, `umbra`, `murmur`, `hotel`, and `sky` to run a subset. The other two browser checks use isolated local copies. The suite exercises the phone layout with touch emulation. The extension check appends six temporary entries in the test browser and confirms that returning to the last one keeps its tab visible. For the two-window effect, also try moving the moonlight window from one side of daylight to the other.

The files in `regressions/` cover one page each, including the earlier experiments, and check behavior that once broke. They need the same local server. Set `ENGINE` to `webkit` or `firefox` to use another browser. Checks that a browser cannot perform are skipped.

```sh
(
  set -e
  for page in _studio/regressions/*.cjs; do
    [ "$page" = _studio/regressions/lib.cjs ] || node "$page"
  done
)
```

Run one check by name with `node _studio/regressions/umbra.cjs scrollbar`. The Sky interaction checks use a deterministic stand-in for MusicAr-L. Run `node _studio/sky-long.cjs` to exercise the actual model and its download cache.

## Materials

- [Illustrations](plates.md) records the final prompts and published paths for the original seven portal plates and the four fictional hotel scenes.
- [Playing the garden](sky-model/README.md) covers the instrument, MIDI inputs, recorder, and the archived Quartet training study. The recording tests also run in Playwright WebKit with `SKY_ENGINE=webkit node _studio/sky-audio.cjs`.
- [MusicAr-L and session memory](sky-model/large/README.md) covers the garden’s only duet partner, the local decoder and the [listening comparison](../sky/memory.html). Duet browser tests, including `browser.cjs sky`, load 269 MB per fresh profile. Run them against the local preview. Set `SKY_ENGINE=webkit` for WebKit.
- [Texture generator](orrery-pigments.cpp) paints the star surface and sky used by A Single Sun.
- [Instrument notes](undertow.md) explain Undertow’s controls, string synthesis and WAV exports.
- The font licenses live next to the fonts in each site. The scripts in this directory are for testing and making assets. Visitors do not load them.
