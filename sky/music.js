// A pentatonic scale reflected around D4. Labels, live notes, replies and
// the loop all use the same integer pitch, independent of the input device.
const SkyMusic = (() => {
  const steps = [0, 2, 5, 7, 10];
  const midi = degree => 62 + steps[(degree % 5 + 5) % 5] + 12 * Math.floor(degree / 5);
  const pitch = degree => 440 * 2 ** ((midi(degree) - 69) / 12);
  function name(degree) {
    const key = midi(degree);
    const letters = ['D', 'E', 'G', 'A', 'C'];
    return letters[(degree % 5 + 5) % 5] + (Math.floor(key / 12) - 1);
  }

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

    function note(voice, line, start, live, strength = 1) {
      if ((!enabled && !capturing) || !audio || audio.state === 'closed') return;
      const t = when(start);
      const pan = audio.createStereoPanner ? audio.createStereoPanner() : audio.createGain();
      if (pan.pan) pan.pan.value = line.pan * .68;
      pan.connect(bus);
      const hz = pitch(line.tones[0].pitch);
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
          osc.frequency.setTargetAtTime(pitch(degree) * ratio, Math.max(t + .026, at), .022);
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
  return {instrument, pitch, name, midi};
})();

if (typeof module !== "undefined") module.exports = SkyMusic;
