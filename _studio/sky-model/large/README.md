# A longer conversation

[Play the garden](https://scottwviteri.com/sky/) or [compare two openings](https://scottwviteri.com/sky/memory.html). The comparison replays two saved scores through the same Web Audio instrument. It requires no model download.

## What the player remembers

The [session score](../../../sky/history.js) lives in the current page. It holds up to 2,048 events, ordered by onset. Each finished gesture contributes the played pitch and duration, including changes of pitch lasting at least 30 ms. Chords can finish in a different order from their starts. The worker revises the affected suffix. Flower notes enter the score when they start, so a touch can interrupt a line without teaching the next turn a melody that never sounded.

Live playing counts in Solo, Duet and Loop, including replies played with Layer off. Automatic repetitions, scale previews, count-in, metronome and one-shot replay take no additional positions. Stop, Clear and changing partners keep this score. Help → Forget empties the score, prediction cache and one-shot replay. A running loop and saved WAVs are separate. Reloading starts a new conversation. Both models use fixed weights. Neither updates itself from a visitor’s performance.

Changing [scale](../README.md#choosing-a-scale) preserves the exact MIDI pitches in MusicAr-L’s history. The painting and Free sampler use the 15 pitches in the selected tuning. For piano phrases, Continue and Vary can answer with all 35 semitones from A2 through G5. The decoder feeds back the chosen MIDI pitch and returns it to the instrument with the nearest painting position. Quartet AI and the motif search work in scale degrees.

- **Quartet AI** remains the default. Its [64-step input](../../../sky/phrasing.js) gives the current call priority, then fills spare steps with a compact history of both parts. The sampler also searches earlier human phrases for a related contour, up to six notes, and gives a small preference to those intervals when ranking candidates. A long current call can occupy the entire input. The older motif can still affect ranking. See the [training study](../README.md).
- **MusicAr-L** takes one whole note per transformer position. Its 2,048-position attention window slides forward one note at a time. This includes generated notes as a possible continuation unfolds. At four live events per second the window covers about 8½ minutes. Silence takes no positions. The onset gap and duration of an individual note saturate at 10.22 seconds. The instrument keeps the actual audio and loop clocks separately.
- **Original** reflects the current call and adds short questions. It keeps its original rules.

## The larger partner

The source is [Dmytro Hilei’s MusicAr-L](https://huggingface.co/Dimitri-206265/musicar-L/tree/5bf3c1f8e855cb403a6ec189d5db7bb02ebf698b). See the [weight license, adaptation and dataset credits](../../../sky/large/NOTICE.md). The 28-layer decoder has 464,237,120 parameters. Each position produces five conditional distributions in order, for onset gap, instrument, pitch, duration and velocity. Live duets present both players as one piano part. The archived comparison uses separate programs 0 and 8. Continue and Vary follow the model’s rhythm. The [Free sampler](../../../sky/large/line.js) also considers register, repeat avoidance, earlier intervals and collisions with backing notes. Loop uses sixteenth subdivisions. The garden synthesizes glass and wood sounds locally.

The [worker](../../../sky/large/worker.js) loads only after explicit confirmation. Its nine weight files total 268,754,840 bytes. Each file is checked against its SHA-256 digest before use. A checked box enables browser Cache Storage for the model files, subject to available space. Help → Remove MusicAr-L download deletes these cached files. Browser storage may be evicted. A fresh visit always starts with Quartet AI.

The [network](../../../sky/large/network.js) uses a fixed 410,648,576-byte WebAssembly memory, including a rolling cache of 8-bit attention keys and values. Allow additional space for the browser, decoding one file at a time, Web Audio and the painting. The [decoder](../../../sky/large/session.js) reserves 16 extra cache slots for speculative notes. An interruption discards the proposal. A deep out-of-order edit can invalidate the cache, in which case the worker rebuilds the retained history.

In free duets, the [turn timing](../README.md#when-the-flower-comes-in) uses the model’s first predicted onset distribution when available. The worker reads it before sampling and reports the 90th percentile of the positive time gaps. Zero means more pitches at the same instant. This estimate measures time from the last onset, so holding a note consumes part of that time. The scheduler can leave a likely pickup free for the player, with a 3.8-second cap on the forecast. The forecast can extend the listening period. It cannot force an early answer. The model has no separate prediction of who plays next.

The garden schedules audio 90 ms ahead. After a 145 ms debounce the larger worker drafts a line, sharing usable prefixes as soon as two distinct onset times are available. Loop starts preparing within 850 ms of a leading pass. Flower openings and Invite once wait up to 1.1 seconds for MusicAr-L. Quartet AI prepares concurrently. If no large-model prefix is ready at the deadline the cue identifies the substitute. Original covers a missing small worker. Selecting MusicAr-L late in a long conversation requires a one-time read of earlier notes. Progress appears in the selector while the small partner keeps playing.

## A controlled listening test

[conversation.cjs](conversation.cjs) gives the decoder two different 16-note openings and follows them with an identical suffix. The most recent phrase, last response, retrieved motif, rhythm constraints and seed 20261227 are identical. The output below comes from the quantized model. Pitch distance is total variation between the two distributions for the first pitch, with the same entrance gap and program, before the playable-scale filter. It ranges from zero for identical distributions to one for disjoint support.

| Identical final notes | Total context | Pitch distance | Sampled pitches changed |
| ---: | ---: | ---: | --- |
| 24 | 40 | 0.400435 | Yes |
| 128 | 144 | 0.264327 | Yes |
| 512 | 528 | 0.238777 | Yes |
| 2,032 | 2,048 | 0.104661 | No |

The 24-note condition supplies the two listening examples. The test demonstrates sensitivity to an earlier passage. It uses constructed scores and one seed. It does not measure how often someone will recognize an earlier motif or establish a general rate of forgetting.

## Reproduce the checks

From the repository root, use Node.js with WebAssembly SIMD. For the browser checks install Playwright separately, run the [local site](../../README.md) and set `CHROMIUM_PATH` if needed.

```sh
D=_studio/sky-model/large
W=sky/large
node _studio/sky.cjs
node _studio/sky-memory.cjs
node "$D/arrangement.cjs" "$W"
node "$D/long.cjs" "$W"
SKY_FULL=1 node "$D/conversation.cjs" "$W" /tmp/sky-examples.json
node "$D/example.cjs" /tmp/sky-examples.json /tmp/sky-example.js
cmp sky/example.js /tmp/sky-example.js
node _studio/sky-long.cjs
SKY_ENGINE=webkit node _studio/sky-long.cjs
ELSEWHERE_BASE=http://127.0.0.1:8779/ node "$D/browsers.cjs"
SKY_FULL=1 ELSEWHERE_BASE=http://127.0.0.1:8779/ node "$D/browsers.cjs"
```

The long browser tests each load a complete model through the local server. `browsers.cjs` times real MusicAr-L replies. Its separate shape comparison measures only the dense projections with synthetic values at the widths and layer counts of [Aria](https://huggingface.co/loubb/aria-medium-base) and [AMT large](https://huggingface.co/stanford-crfm/music-large-800k). It budgets three token passes per note for those architectures. Treat those comparisons as workload estimates. They are not end-to-end measurements of either alternative.

## Simultaneous notes

Duet’s [harmony setting](../README.md#playing-chords) controls which attacks get accompanying notes. In Continue and Vary, Auto lets the model place up to three notes together by predicting a zero onset gap. Chords asks for a triad on the first attack and every fourth one after it. A draft contains up to 16 notes. Free also plays any opening with no notes in memory. There the decoder sets the onset gap to zero within a chord. The network generates each extra pitch conditioned on the preceding notes, with a preference for compatible intervals and a quieter velocity. Its draft contains up to eight melody notes plus four accompanying notes. Both kinds fit the sixteen positions reserved for speculative generation. Only played notes enter the score. The existing single-line examples and benchmarks use Melody. Run `node _studio/sky-harmony.cjs` from the site root to check simultaneous output with the shipped weights.

## Rebuild the weights and kernels

Use Python with NumPy, CPU PyTorch and safetensors. The exporter checks the exact 928,505,312-byte source file’s hash before conversion. No model repository code is executed. This rebuild writes to a new directory so you can inspect its checksums first.

```sh
D=_studio/sky-model/large
W=sky/large
OUT=$(mktemp -d)
curl -fL https://huggingface.co/Dimitri-206265/musicar-L/resolve/5bf3c1f8e855cb403a6ec189d5db7bb02ebf698b/model.safetensors -o "$OUT/source.safetensors"
python3 "$D/export.py" "$OUT/source.safetensors" "$OUT"
cmp "$OUT/manifest.json" "$W/manifest.json"
python3 "$D/verify.py" "$OUT/source.safetensors" "$W"
clang --target=wasm32 -O3 -msimd128 -nostdlib -c "$D/kernel.c" -o "$OUT/kernel.o"
wasm-ld --no-entry --strip-all --import-memory "$OUT/kernel.o" -o "$OUT/music.wasm"
```

The linker can also be `rust-lld -flavor wasm`. The binary imports only the WebAssembly memory. The pinned manifest hash in `network.js` and the model cache name in `choice.js` must track any new export. The grouped quantizer fits a signed four-bit scale per 64 weights and keeps embedding tables, conditioning rows, biases and norms in float32.

[verify.py](verify.py) compares the browser kernel to a separate PyTorch triangular-attention implementation, both on the BF16 source converted to float32 and on decoded four-bit weights. On the supplied 88-position fixture the browser and decoded-weight reference agreed on the most likely class at all 440 attribute positions. Against the original checkpoint, top choices agreed at 85 of 88 positions for onset gap, 86 for program, 83 for pitch, 72 for duration and 82 for velocity. This checks the implementation and illustrates the effect of quantization on this fixture. Musical quality needs separate listening.
