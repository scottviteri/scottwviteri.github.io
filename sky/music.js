// Both flowers play the same pentatonic ladder, reflected around D.
const SkyMusic = (() => {
  const steps = [0, 2, 5, 7, 10];
  function pitch(y) {
    const degree = -Math.sign(y) * Math.min(7, Math.round(Math.abs(y) / 72));
    const semitones = steps[(degree % 5 + 5) % 5] + 12 * Math.floor(degree / 5);
    return 293.665 * 2 ** (semitones / 12);
  }

  function instrument() {
    let audio, bus, volume, enabled = false, last = -1, simultaneous = 0;
    const Context = window.AudioContext || window.webkitAudioContext;

    function connect() {
      audio = new Context();
      const limiter = audio.createDynamicsCompressor();
      limiter.threshold.value = -17;
      limiter.knee.value = 9;
      limiter.ratio.value = 5;
      limiter.connect(audio.destination);
      // Mute the returning echoes together with the direct sound.
      volume = audio.createGain();
      volume.gain.value = 0;
      bus = audio.createGain();
      bus.connect(volume).connect(limiter);
      const echo = audio.createDelay();
      const dark = audio.createBiquadFilter();
      const tail = audio.createGain();
      echo.delayTime.value = .285;
      dark.frequency.value = 2050;
      tail.gain.value = .21;
      bus.connect(echo).connect(dark).connect(tail);
      tail.connect(echo);
      tail.connect(volume);
    }

    function set(on) {
      if (!audio && on) connect();
      if (!audio) return;
      enabled = on;
      if (on && audio.state !== 'running') audio.resume().catch(()=>{});
      const now = audio.currentTime;
      volume.gain.cancelScheduledValues(now);
      volume.gain.setTargetAtTime(on ? .82 : 0, now, .02);
      last = -1;
    }

    // A soft, long, slightly detuned glass sound for the daisy. A shorter
    // pluck with a stronger octave for each of the small lantana flowers.
    const glass = [[1, .112, 1.65], [2.006, .039, .96], [3.014, .017, .42]];
    const wood = [[1, .120, .85], [2, .057, .42], [4.04, .021, .19]];
    function note(voice, x, y, strength = 1, wait = 0) {
      if (!enabled || audio.state === 'closed') return;
      const t = audio.currentTime + wait;
      // A group of fingers can play at once, but never a backlog of notes
      // all at the same instant after a device wakes.
      if (!wait) {
        if (t - last >= .024) { last = t; simultaneous = 0; }
        if (++simultaneous > 4) return;
      }
      const pan = audio.createStereoPanner ? audio.createStereoPanner() : audio.createGain();
      if (pan.pan) pan.pan.value = Math.max(-.77, Math.min(.77, x / 900));
      pan.connect(bus);
      const hz = pitch(y);
      for (const [ratio, level, seconds] of voice === 0 ? glass : wood) {
        const osc = audio.createOscillator();
        const env = audio.createGain();
        const attack = voice === 0 ? .015 : .008;
        osc.frequency.setValueAtTime(hz * ratio * 1.026, t);
        osc.frequency.exponentialRampToValueAtTime(hz * ratio, t + .045);
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(level * strength, t + attack);
        env.gain.exponentialRampToValueAtTime(.0001, t + seconds);
        osc.connect(env).connect(pan);
        osc.start(t);
        osc.stop(t + seconds + .01);
      }
    }

    return {
      supported: Boolean(Context), set, note,
      wake() {
        if (enabled && audio.state !== 'running') audio.resume().catch(()=>{});
      },
      rest() {
        if (audio && audio.state === 'running') audio.suspend().catch(()=>{});
      }
    };
  }
  return {instrument, pitch};
})();

if (typeof module !== "undefined") module.exports = SkyMusic;
