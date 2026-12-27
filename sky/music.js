// The garden stores scale degrees. A single tuning supplies the sound,
// printed notes and the MIDI keys available to the improviser.
const SkyMusic = (() => {
  const garden = [0, 2, 5, 7, 10];
  const mod = (x, n) => (x % n + n) % n;
  const sharps = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
  const flats = 'C D♭ D E♭ E F G♭ G A♭ A B♭ B'.split(' ');
  const natural = [0,2,4,5,7,9,11];

  // Spell diatonic notes with successive letters. Prefer whichever
  // spelling of a black-key tonic needs fewer accidentals.
  function spell(root, steps) {
    const letters = steps.length === 7 ? [0,1,2,3,4,5,6] : {
      '0,2,5,7,10': [0,1,3,4,6],
      '0,2,4,7,9': [0,1,2,4,5],
      '0,3,5,7,10': [0,2,3,4,6],
      '0,3,5,6,7,10': [0,2,3,4,4,6],
    }[steps.join(',')];
    let score = Infinity, names;
    for (const pcs of [flats, sharps]) {
      const first = 'CDEFGAB'.indexOf(pcs[root][0]);
      const list = steps.map((step, i) => {
        if (!letters) return pcs[(root+step)%12];
        const letter = first + letters[i];
        const delta = root + step - natural[letter % 7] - 12 * Math.floor(letter/7);
        if (Math.abs(delta) > 1) return pcs[(root+step)%12];
        return 'CDEFGAB'[letter%7] + ['♭','','♯'][delta+1];
      });
      const cost = list.filter(n => n.length > 1).length +
        (letters ? 4*(list.length-new Set(list.map(n=>n[0])).size) : 0);
      if (cost < score) { score = cost; names = list; }
    }
    const pcs = names.some(n => n.endsWith('♯')) ? sharps : flats;
    return Array.from({length:12}, (_,i) => names[steps.indexOf(i)] ?? pcs[(root+i)%12]);
  }

  function tuning(root = 2, intervals = garden) {
    if (!Number.isInteger(root) || root < 0 || root > 11 || !Array.isArray(intervals) ||
        intervals.length < 3 || intervals.length > 12 || intervals[0] !== 0 ||
        intervals.some((s,i)=> !Number.isInteger(s) || s >= 12 || (i && s <= intervals[i-1])))
      throw new RangeError('Choose a root and at least three distinct notes.');
    const steps = Object.freeze([...intervals]);
    const names = Object.freeze(spell(root,steps));
    const size = steps.length;
    const midi = d => 60 + root + steps[mod(d,size)] + 12*Math.floor(d/size);
    const keys = Object.freeze(Array.from({length:15},(_,i)=>midi(i-7)));
    const pitch = d => 440 * 2 ** ((midi(d) - 69) / 12);
    function name(d) {
      const label = names[steps[mod(d,size)]];
      // B♯4 sounds like C5 and C♭4 sounds like B3.
      const shift = label === 'B♯' ? -1 : label === 'C♭' ? 1 : 0;
      return label + (Math.floor(midi(d)/12) - 1 + shift);
    }
    return Object.freeze({root,steps,size,names,keys,midi,pitch,name});
  }
  let scale = tuning();
  const midi = d => scale.midi(d), pitch = d => scale.pitch(d), name = d => scale.name(d);

  function instrument() {
    let audio, bus, monitor, limiter;
    let capturing = false, previewing = false;
    const Context = window.AudioContext || window.webkitAudioContext;
    let enabled = Boolean(Context);
    const playing = new Set();

    // Construct only inside a gesture. In particular, opening Loop or
    // changing its settings must not audition any notes.
    function wake() {
      if (!enabled && !capturing) return;
      if (!audio) {
        audio = new Context();
        limiter = audio.createDynamicsCompressor();
        limiter.threshold.value = -17;
        limiter.knee.value = 9;
        limiter.ratio.value = 5;
        monitor = audio.createGain();
        monitor.gain.value = enabled && !previewing ? 1 : 0;
        limiter.connect(monitor).connect(audio.destination);
        const volume = audio.createGain();
        volume.gain.value = .83;
        bus = audio.createGain();
        bus.connect(volume).connect(limiter);
        const echo = audio.createDelay();
        const dark = audio.createBiquadFilter();
        const tail = audio.createGain();
        echo.delayTime.value = .27;
        dark.frequency.value = 2050;
        tail.gain.value = .115;
        bus.connect(echo).connect(dark).connect(tail);
        tail.connect(echo);
        tail.connect(volume);
      }
      if (audio.state !== 'running') return audio.resume().catch(()=>{});
    }

    function stop() {
      for (const sound of playing) sound.cancel();
    }

    function updateMonitor() {
      if (!audio) return;
      const now = audio.currentTime;
      monitor.gain.cancelScheduledValues(now);
      monitor.gain.setTargetAtTime(enabled && !previewing ? 1 : 0, now, .012);
    }

    function set(on) {
      enabled = on && Boolean(Context);
      if (enabled) wake();
      else if (!capturing) stop();
      updateMonitor();
    }

    // Record the complete post-effects instrument, upstream of the optional
    // click and speaker mute. No microphone or system audio enters this graph.
    function capture(on) {
      capturing = on;
      if (!on) return;
      const ready = wake();
      return {audio, source: limiter, ready};
    }

    // Give a held note a quiet sustained core underneath its attack. Slides
    // retune these same partials. No new envelopes are fired by movement.
    const glass = [[1, .11, .037, .21], [2.006, .04, .008, .14], [3.014, .016, .001, .09]];
    const wood = [[1, .12, .031, .12], [2, .055, .009, .07], [4.04, .02, .001, .052]];
    const when = ms => audio.currentTime + Math.max(0, (ms - performance.now()) / 1000);

    function note(voice, line, start, live, strength = 1, audition = null) {
      if ((!enabled && !capturing) || !audio || audio.state === 'closed') return;
      const t = when(start);
      const pan = audio.createStereoPanner ? audio.createStereoPanner() : audio.createGain();
      if (pan.pan) pan.pan.value = line.pan * .68;
      // Audition the uncommitted scale through the monitor only. Keep
      // preview notes out of the WAV, echo, loop and musical history.
      pan.connect(audition ? monitor : bus);
      const tuning = audition || scale;
      const hz = tuning.pitch(line.tones[0].pitch);
      const partials = (voice === 0 ? glass : wood).map(([ratio, peak, level, decay]) => {
        const osc = audio.createOscillator();
        const env = audio.createGain();
        const attack = voice === 0 ? .012 : .007;
        osc.frequency.setValueAtTime(hz * ratio * 1.014, t);
        osc.frequency.exponentialRampToValueAtTime(hz * ratio, t + .025);
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(peak * strength, t + attack);
        env.gain.setTargetAtTime(level * strength, t + attack, decay);
        osc.connect(env).connect(pan);
        osc.start(t);
        return {osc, env, ratio};
      });

      function bend(degree, at = audio.currentTime) {
        for (const {osc, ratio} of partials) {
          osc.frequency.setTargetAtTime(tuning.pitch(degree) * ratio, Math.max(t + .026, at), .022);
        }
      }
      function release(at = Math.max(t + .065, audio.currentTime)) {
        for (const {osc, env} of partials) {
          env.gain.setTargetAtTime(0, at, voice === 0 ? .125 : .084);
          osc.stop(at + .87);
        }
      }
      function cancel() {
        if (!playing.delete(handle)) return;
        const now = audio.currentTime;
        for (const {osc, env} of partials) {
          env.gain.cancelScheduledValues(now);
          env.gain.setTargetAtTime(0, now, .008);
          osc.stop(now + .05);
        }
      }
      const handle = {bend, release, cancel};
      playing.add(handle);
      partials[0].osc.onended = () => playing.delete(handle);
      if (!live) {
        for (const tone of line.tones.slice(1)) bend(tone.pitch, t + tone.t / 1000);
        release(t + line.duration / 1000);
      }
      return handle;
    }

    // A dry, quiet click for the optional count-in and metronome.
    function tick(start, accent) {
      if (!enabled || !audio) return;
      const t = when(start), osc = audio.createOscillator(), env = audio.createGain();
      osc.frequency.value = accent ? 1250 : 840;
      env.gain.setValueAtTime(accent ? .072 : .046, t);
      env.gain.exponentialRampToValueAtTime(.0001, t + .047);
      osc.connect(env).connect(monitor);
      osc.start(t);
      osc.stop(t + .052);
      const handle = {cancel() { env.disconnect(); playing.delete(handle); }};
      osc.onended = () => playing.delete(handle);
      playing.add(handle);
    }
    return {
      supported: Boolean(Context), set, note, tick, wake, stop, capture,
      preview(on) { previewing = on; updateMonitor(); },
      rest() { if (audio && audio.state === 'running') audio.suspend().catch(()=>{}); }
    };
  }
  return {instrument, pitch, name, midi, tuning,
    get scale() { return scale; },
    use(next) { scale = next; },
  };
})();

if (typeof module !== "undefined") module.exports = SkyMusic;
