# The other flower

[Play Now You Be the Sky](https://scottwviteri.com/sky/). Tap a line, pause, then play in the space the other flower leaves. You can interrupt it with a single note.

[MusicAr-L](large/README.md) is the only partner. Play solo immediately or choose **Duet** to download the model. A complete saved copy loads automatically on future visits. [Two beginnings](https://scottwviteri.com/sky/memory.html) lets you compare two saved continuations without downloading the model.

## MIDI keyboards

Choose **MIDI** in the header or **? → MIDI keyboard**. Allow browser access and check the name in the input menu. The garden listens to one port and accepts all 16 channels. An input that appears after you open the dialog also works. Press **Done** to keep playing or **Disconnect** to stop listening.

An open input switches the display to an 88-key piano, A0 through C8. Green dots mark the selected root. C4 is middle C. Violet and gold light the exact keys you and the flower play. A note outside that span expands the piano to all 128 MIDI pitches for the rest of the connection. You can play the displayed keys with a mouse or touch. Computer shortcuts still work, and Shift moves only their pitches. Unplug the last input or choose **Disconnect** to restore the previous layout.

The [MIDI handler](../../sky/midi.js) uses Web MIDI on HTTPS or localhost. It requests input access when you press the button. It never writes to outputs or requests system exclusive messages. Note number determines pitch, velocity controls the attack and CC64 holds released notes per channel. MIDI shares the piano’s 12 voices, key lights, session history, loop and WAV recorder. MIDI access lasts for the current page. A browser may remember the permission.

Pitch bend reads both data bytes of the [14-bit MIDI wheel](https://midi.org/summary-of-midi-1-0-messages). The center is 8192. The range defaults to two semitones each way and can be changed in the MIDI dialog for the current page. [Modulation (CC1)](https://midi.org/midi-1-0-control-change-messages) adds a 5.5 Hz vibrato, up to 45 cents in each direction. All partials share the same detuning and all voices use the same vibrato phase. The two meters under MIDI track the most recently moved channel.

Wheel positions affect held and sustained notes on the same channel and new notes played at those settings. They persist across a transport stop until the controls move, CC121 resets the channel or the device disconnects. Loop and Replay store time offsets and actual bend amounts with each note. Changing the range later leaves recorded bends intact. Record captures the resulting sound. MusicAr-L receives the original key, velocity, duration and timing. Wheel movements do not create extra notes in the model history.

Run `node _studio/sky-midi.cjs` against the local preview for a muted end-to-end test with simulated inputs, real recording and MusicAr-L inference.

## Archived Quartet AI experiment

The following training notes describe the retired Quartet worker. The live garden no longer loads it.

Quartet AI models a **sequence of musical events**. A small recurrent neural network predicts one of 17 actions per sixteenth note. The choices are a rest, a hold, or a new attack on one of 15 scale degrees. The default D garden scale spans A2 to G5. The same degree can sound at different pitches when you change scales. Web Audio makes the sound.

### Choosing a scale

Open **Scale** to select a root and one of 15 patterns. Tap individual notes to make a custom scale of 3 to 12 notes including the root. **Listen** plays one octave through the monitor without writing to the loop, WAV or session score. **Apply** retunes the painting, thumb keys and scale-based gestures in Replay and Loop. It changes the highlighted keys and chord shortcuts on the piano. Recorded piano pitches and the loop clock stay fixed. The browser saves only the root and intervals for this preference. **Reset** followed by **Apply** restores D, E, G, A, C.

The network has 65,649 learned parameters. Its inputs are the preceding state of the voice being predicted, the other part at the current tick when available, bar position, and the ordered instrumental roles. Each pitch state distinguishes starting a note from continuing it. Four embeddings of widths 24, 22, 10 and 8 feed a 96-unit LSTM and a 17-way output. During training, 30% of sampled examples omit the other part to teach continuation. [The runtime](../../sky/quartet.js) unpacks row-scaled 8-bit weight matrices and floating-point biases from [a 95,845-byte file](../../sky/weights.json). The browser only needs the static `sky/` directory.

### What happens in a duet

The garden retains a rolling score of up to 2,048 notes in the open page. For Quartet AI, the current call takes priority in the 64-step input. Spare steps can hold earlier music from both sides. An earlier human motif also influences the ranking of replies. Help → Forget clears the musical history without changing recordings or an active loop.

- **Opening.** Tap the garden to begin playing. Alternatively open Duet and choose Me, Flower or Either. Either makes a fresh 50/50 draw on each Start duet. Loop reserves the first pass for you.
- **Lead.** The partner can continue your line, favor an open ending and give the floor back to you. Duet → Invite once asks for a phrase. You can also invite the flower in Solo or after the first loop pass with Layer off.
- **Answer.** Free play alternates leads and answers. On an answering turn, six of the twelve candidates treat your phrase as a silent second voice to harmonize with. The other six continue the melody. The ranking favors your intervals and onset pattern more strongly on answering turns.
- **Loop.** The flower first listens to one pass. It leads on alternate passes and leaves at least 55% of a pass for you. Your most recent unlayered reply provides melodic context. The repeating part is the simultaneous other voice. At a chord the model keeps a low backing note and a high live note. The audio and loop keep every played note.
- **Timing.** [The worker](../../sky/partner.js) runs [the sampler](../../sky/phrasing.js) on the device. It draws 12 candidate lines from the model. Constraints limit leaps, repetitions, awkward unisons and collisions with backing attacks. The page chooses a candidate, plays it through the existing instrument and discards stale work if you play again. Only the partner uses the quantized grid. Live gestures and the recorded loop keep their timing and bends.
- **Original.** [The earlier partner](../../sky/duet.js) mirrors your melody around the central root. On alternate exchanges it extends the echo with a short question using the last few pitches and rhythmic templates. It has been retired along with the Quartet worker.

### When the flower comes in

Open **Duet → Reply timing**. **Follow me** uses the spacing and duration of your notes to decide when to answer. **More space** adds two beats. **On cue** gives you as much time as you need. Tap **Pass** or press **Enter** after releasing your notes to hand over in any of these settings. Loop uses the fixed loop clock.

[The timing code](../../sky/timing.js) groups the fingers of a chord into one attack and treats a slide as a single gesture. It looks for a pulse in recent intervals, leaves room for rests already heard in this phrase, and can respond sooner to a held ending, especially one that lands on the root. With a consistent pulse it schedules the first attack on a beat. Without a reliable pulse the entrance follows the rest directly. [MusicAr-L](large/README.md) can extend the wait using its own prediction for the next note.

A note played just before the reply or within 450 ms of its start reclaims the turn. The next call includes both sides of the pause. The flower leaves extra space after a collision, then gradually returns to normal as it gets to finish its replies. Stop and Forget clear this adjustment.

Run `node _studio/sky-timing.cjs` for the timing calculations and `node _studio/sky-turns.cjs` for the muted browser checks with a virtual clock and deterministic model timing. The real decoder runs in `node _studio/sky-long.cjs`.

The network stays fixed while you play. Inference is local. There is no model service, account, microphone access or upload of notes or recordings.

## Sources and training

The scores come from [OpenScore String Quartets](https://github.com/OpenScore/StringQuartets/tree/2614b0b2958dd1ce3f52e172a43e5f4d0e29570f), released under [CC0](https://github.com/OpenScore/StringQuartets#license-and-acknowledgement). Credit to Mark R. H. Gotham, Maureen Redbond, Bruno Bower and Peter Jonas, [The “OpenScore String Quartet” Corpus](https://doi.org/10.1145/3625135.3625155), DLfM 2023, and the OpenScore contributors.

[The manifest](sources.json) records the path, length and Git blob ID of all 196 MusicXML archives at the pinned revision. The extractor aligns the four player staves by measure, keeps the upper pitch of a double stop, joins ties, skips grace notes and quantizes to sixteenths. Two scores also have cue staves. The training encoder normalizes the key signature, brings the outer parts closer to the middle register and projects onto D, E, G, A and C. These choices simplify the written counterpoint. They discard dynamics, much of the chromatic harmony, and timing below the grid.

| Split by composer | Scores | Composers | Note starts before sampling |
| --- | ---: | ---: | ---: |
| Training | 165 | 49 | 1,354,420 |
| Development | 14 | 6 | 188,443 |
| Held out | 17 | 8 | 223,618 |

The training run sampled 64-tick crops with AdamW, seed 944, batch size 96 and 14,000 updates. The lowest development loss occurred at update 13,400. The held-out composers were Andrée, Bartók, Borodin, Brahms, Debussy, Mendelssohn, Smyth and Viotti.

## Does the model use the other voice?

For the same true target history we changed only the context available to the next-event predictor. We scored all 12 ordered pairs of parts on non-overlapping 64-tick windows, omitting the first eight steps of each. Each target is evaluated with multiple partners, so these are repeated observations. The 17 held-out scores yielded 2,273,376 scored predictions, including 586,068 starts. Pitch accuracy asks which of the 15 pitches was most likely **given that a note started**. Fewer bits per step means higher probability assigned to the observed event.

| Context | Bits per step | Pitch accuracy at known starts |
| --- | ---: | ---: |
| Aligned partner | 0.9133 | 44.17% |
| Same partner, pitches reflected around D4 and timing preserved | 0.9808 | 38.48% |
| No partner | 1.0203 | 40.59% |
| Different passage of the same staff in the same score | 1.0582 | 39.00% |
| Aligned partner, full precision | 0.9131 | 44.15% |

The aligned model won on bits per step against each context control in every held-out score. The passage control rotates the partner windows by half the number of windows within a score. [Results by score](test.json) also include onset prediction and pitch log loss. These are teacher-forced predictions on written music. Whether the generated responses make for a satisfying duet remains a listening question.

## Reproduce

From the repository root on Linux, with Python, NumPy, PyTorch (CPU suffices), curl and Node installed. The measured run used Python 3.14.10, NumPy 2.4.2 and PyTorch 2.10.0. Use a scratch directory outside the published site. Only the first Python command needs network access.

```sh
out=$(mktemp -d)
python3 _studio/sky-model/fetch_scores.py "$out/scores"
python3 _studio/sky-model/scores.py "$out/scores" "$out/frames"
python3 _studio/sky-model/train.py "$out/frames" "$out/run" --steps 14000
python3 _studio/sky-model/evaluate.py "$out/frames" "$out/run" --split test --export
node _studio/sky-model/check.cjs "$out/run/weights.json" "$out/run/reference.json"
```

The new export stays in the scratch directory. Training can vary across numerical libraries and CPUs. To check the distributed model directly, run the following from the repository root.

```sh
node _studio/sky.cjs
node _studio/sky-model/check.cjs sky/weights.json _studio/sky-model/reference.json
```

The second check compares all 17 logits at each of 64 consecutive states against a quantized PyTorch reference. The maximum absolute error observed with the published weights was below 0.000002. All 64 highest-scoring actions agreed.

## Playing chords

Without a MIDI input, **Keys** shows two stacked pianos on desktop and opens the same keyboard on larger tablets. The bottom row plays A2 through C4 and the Q row plays C4 through G5. Their black keys are one row above each. Both **/** and **Q** play middle C. Try **C B M** and **Q E T** for two C major triads. Violet marks your notes and gold marks the flower. Both middle C keys light together. Droplets connect the keyboard to the flowers unless the browser requests reduced motion.

Hold left Shift to lower new notes an octave or right Shift to raise them. Click Sustain to hold released notes. Hold Up to accent new attacks and Down to soften them. The instrument accepts up to twelve live voices. Releasing a key only releases the notes it started. Loop and Replay retain the pitches, attacks, dynamics and durations.

Each physical key starts its notes once. A held key stays down through keyboard repeats, even when the browser omits the repeat flag. In Loop, a newly recorded keyboard note sustains across the loop boundary while held. Once released, its recorded copy plays at the next matching position, with its duration limited to a little under one pass.

Hold **Space** and press **1–8** for three-note chords. Releasing Space first lets you play the other black keys over a held chord. Clicking **Chords** keeps the shortcuts on. Seven-note scales stack thirds. Chromatic borrows the major scale on the selected root. Other scales use compact voicings from their available pitches. In C major, try **1, 6, 4, 5** under a melody on **Q, E, T, Y**.

The [piano map](../../sky/piano.js) stores exact MIDI pitches alongside the nearest painting position. MusicAr-L receives those exact pitches in its history. In Continue and Vary it can answer a piano phrase across A2–G5. MusicAr-L’s Free sampler works within the painting’s 15 positions.

Duet offers three harmony choices. Melody uses a single line. Chords asks for three voices on selected attacks. Auto follows the model’s prediction for simultaneous notes in Continue and Vary. Free uses the [harmony code](../../sky/harmony.js) to choose how many voices enter together. Each pitch has a separate token, including zero time gaps for chord tones.

Run `node _studio/sky-harmony.cjs` for both local networks and `node _studio/sky-keys.cjs` for the keyboard, loop, recorder and sounding replies in a browser.

## Tablet sound

The first musical gesture requests a playback session where supported. A touch release or click retries an incomplete start without creating another note. If the audio clock stalls, the next note or **Tap to restore sound** reopens the output. Changing tabs pauses playback. On touch devices, returning to the garden opens a fresh audio context on the next musical gesture.

Open **?** and choose **Restart & test sound** to hear the current root. **Try media output** sends the same stereo mix to a local HTML audio player for the rest of the visit. This can add latency. **Use direct output** switches back. The checks leave the loop and musical history intact. Finish an active take before changing outputs.

The browser test in `_studio/sky-sound.cjs` checks samples at the last gain before output, exercises the media stream, and simulates a suspended or unresponsive context. It also verifies a second recording after a restart. Device volume, hardware routing and physical speaker output require a device listening test.

## Mobile recording

Serve the site over HTTPS or localhost. The worklet receives the stereo mix after the delay and compressor, before the speaker mute. The metronome and count-in use a separate path. A compatibility processor covers older browsers. The recorder interleaves signed 16-bit PCM at the audio context’s native sample rate and adds a RIFF/WAVE header. The recordings panel plays the selected take and offers download, native file sharing when supported, and confirmed deletion.

Audio blocks and metadata are committed to IndexedDB together about every two seconds when storage is available. A page interruption can lose the most recent uncommitted sound. Long recordings split into consecutive files after roughly five minutes. At 48 kHz each minute uses approximately 11.5 MB. A tab-local copy remains downloadable if the browser refuses storage. Download anything important before clearing site data.

Use [the browser test instructions](../README.md) and run `node _studio/sky-audio.cjs` in Chromium or `SKY_ENGINE=webkit node _studio/sky-audio.cjs` in Playwright WebKit. The tests inspect actual stereo samples, check that count-in alone is silent in the file, exercise local playback, reload, interrupted take recovery and deletion, test the two landscape banks of keys and check that the model sees unlayered replies. The share handoff uses a local test double. No messages or files are sent.
