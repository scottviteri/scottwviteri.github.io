# Undertow

Undertow runs directly from `undertow/index.html`. The entire site is static. The only link outside its folder is the return to `../#undertow`. The instrument makes no remote requests.

## Play

Drag over the spiral, or play the three rows of six notes with `ZXCVBN`, `ASDFGH` and `QWERTY`. The 11-, 7- and 5-pulse phrases keep the last note tapped into each slot. Each pass changes the accents as the phrases move through one another. Every 385 eighth notes the three downbeats coincide. Tap any dot to mute or restore a note and drag vertically to change its pitch. The study arrows switch among four tunings.

Press `P` to play or pause and `O` to enable the pearl. The pearl looks for a pair of nearby harmonics, one from each of two recently sounding strings. It selects one pair within 16 cents among the first twelve harmonics, with preference for fresh notes and lower partials. It sings their geometric mean and draws the connection across the shell.

Save score encodes the study, tempo, pearl setting and all 23 slots in a URL fragment. The browser also renders 77- and 385-pulse stereo WAV recordings. A local file preview offers just the fragment without the machine’s filesystem path. Changes live in the tab until saved.

## Files

- `engraving.js` draws the logarithmic shell, sun, sky, boat, waves and moving parts. Forward and inverse coordinates agree at the string positions.
- `strings.js` generates every sound in the browser with a damped string model, a tuned fractional delay, two sympathetic polarisations, a generated stereo impulse response and the optional harmonic voice.
- `score.js` owns the music, clock, keyboard, pointer gestures, score URLs and export controls.
- `tideline.css` and `index.html` provide layout and the playing guide.
- `type/` holds renamed local WOFF2 subsets of Libertinus and IBM Plex and both SIL Open Font License files. The font regeneration script uses Python with fontTools and Brotli. The site needs no build step.

## Verify

Run these commands from the project root. The browser test uses Playwright and an isolated test origin fulfilled from local files. Set `CHROMIUM_BIN` for system Chromium. By default all outputs go to a fresh temporary directory.

```sh
node _studio/undertow-math.cjs undertow
CHROMIUM_BIN=/usr/bin/chromium node _studio/undertow-browser.cjs undertow --full
```

The math test checks all four scores, the URL alphabet, harmonic matching, 6,498 positions on the engraved shell and 336 string tunings at 44.1 and 48 kHz. The browser test checks mouse, keyboard, touch emulation, responsive layouts, editing, undo, score links, the pearl and PCM stereo WAV output. The optional `--full` run exports every study and one full cycle.
