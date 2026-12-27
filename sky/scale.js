// Scale drafts stay separate from the live instrument until Apply.
const SkyScale = (() => {
  'use strict';
  const music = typeof require === 'function' ? require('./music.js') : SkyMusic;
  const storageKey = 'sky-scale-v1';
  const roots = ['C', 'C♯ / D♭', 'D', 'D♯ / E♭', 'E', 'F', 'F♯ / G♭', 'G', 'G♯ / A♭', 'A', 'A♯ / B♭', 'B'];
  const patterns = {
    garden: ['Garden pentatonic', music.tuning().steps],
    major: ['Major', [0, 2, 4, 5, 7, 9, 11]],
    minor: ['Natural minor', [0, 2, 3, 5, 7, 8, 10]],
    majorFive: ['Major pentatonic', [0, 2, 4, 7, 9]],
    minorFive: ['Minor pentatonic', [0, 3, 5, 7, 10]],
    blues: ['Minor blues', [0, 3, 5, 6, 7, 10]],
    harmonic: ['Harmonic minor', [0, 2, 3, 5, 7, 8, 11]],
    melodic: ['Melodic minor ↑', [0, 2, 3, 5, 7, 9, 11]],
    dorian: ['Dorian', [0, 2, 3, 5, 7, 9, 10]],
    phrygian: ['Phrygian', [0, 1, 3, 5, 7, 8, 10]],
    lydian: ['Lydian', [0, 2, 4, 6, 7, 9, 11]],
    mixolydian: ['Mixolydian', [0, 2, 4, 5, 7, 9, 10]],
    locrian: ['Locrian', [0, 1, 3, 5, 6, 8, 10]],
    whole: ['Whole tone', [0, 2, 4, 6, 8, 10]],
    chromatic: ['Chromatic', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]],
  };

  function patternOf(scale) {
    return Object.keys(patterns).find(k => patterns[k][1].join() === scale.steps.join()) || 'custom';
  }

  function attach(instrument, commit) {
    const $ = id => document.getElementById(id);
    const dialog = $('tuning'),
      root = $('root'),
      pattern = $('pattern');
    const listen = $('listen-scale'),
      help = $('note-help');
    let draft,
      custom,
      preview = [],
      timers = [];
    const buttons = [];
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved) music.use(music.tuning(saved.root, saved.steps));
    } catch {
      /* A private or unavailable store need not prevent playing. */
    }

    function describe() {
      const scale = music.scale,
        name = patterns[patternOf(scale)]?.[0] || 'Custom';
      const description = 'Scale · ' + scale.names[0] + ' ' + name;
      $('tonic').textContent = scale.names[0];
      $('scale').title = description + ' (C)';
      $('scale').setAttribute('aria-label', description);
    }
    function stopListening() {
      for (const id of timers) clearTimeout(id);
      for (const voice of preview) voice?.cancel();
      preview = [];
      timers = [];
      for (const button of buttons) button.classList.remove('hearing');
      listen.textContent = 'Listen';
    }
    function render(steps) {
      stopListening();
      draft = music.tuning(Number(root.value), steps);
      for (const [i, button] of buttons.entries()) {
        button.textContent = draft.names[i];
        button.setAttribute('aria-pressed', String(steps.includes(i)));
      }
      help.textContent = steps.length + ' notes · Tap to customize. The root stays.';
    }
    function edit(index) {
      if (index === 0) return;
      const steps = [...draft.steps];
      if (steps.includes(index)) {
        if (steps.length === 3) {
          help.textContent = 'Keep at least three notes. Add a note first.';
          return;
        }
        steps.splice(steps.indexOf(index), 1);
      } else {
        steps.push(index);
        steps.sort((a, b) => a - b);
      }
      custom = steps;
      pattern.value = 'custom';
      render(steps);
    }
    roots.forEach((name, i) => root.add(new Option(name, String(i))));
    for (const [key, [name]] of Object.entries(patterns)) pattern.add(new Option(name, key));
    pattern.add(new Option('Custom', 'custom'));
    for (let i = 0; i < 12; i++) {
      const button = document.createElement('button');
      if (!i) {
        button.disabled = true;
        button.title = 'The root is always included';
      }
      button.onclick = () => edit(i);
      $('notes').appendChild(button);
      buttons.push(button);
    }
    root.onchange = () => render(draft.steps);
    pattern.onchange = () =>
      render(pattern.value === 'custom' ? custom || draft.steps : patterns[pattern.value][1]);
    function select(scale) {
      root.value = String(scale.root);
      pattern.value = patternOf(scale);
      render(scale.steps);
    }
    $('scale').onclick = () => {
      select(music.scale);
      custom = pattern.value === 'custom' ? draft.steps : null;
      listen.disabled = !instrument.supported || $('sound').getAttribute('aria-pressed') !== 'true';
      listen.title = listen.disabled ? 'Turn on sound to listen' : 'Hear one octave';
      if (listen.disabled) help.textContent = 'Tap notes to customize. Turn on sound to listen.';
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    $('reset-scale').onclick = () => select(music.tuning());
    $('cancel-scale').onclick = () => dialog.close();
    dialog.onclose = stopListening;
    dialog.oncancel = stopListening;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopListening();
    });
    $('apply-scale').onclick = () => {
      stopListening();
      dialog.close();
      const {root, steps} = draft;
      if (root === music.scale.root && steps.join() === music.scale.steps.join()) return;
      commit(draft);
      describe();
      try {
        localStorage.setItem(storageKey, JSON.stringify({root, steps}));
      } catch {
        /* The active page can still use the chosen tuning. */
      }
    };
    listen.onclick = () => {
      if (preview.length) return stopListening();
      try {
        instrument.wake();
      } catch {
        help.textContent = 'Audio is unavailable. You can still change the scale.';
        return;
      }
      const start = performance.now() + 35;
      const step = Math.min(300, Math.round(1800 / draft.size));
      listen.textContent = 'Stop';
      for (let i = 0; i <= draft.size; i++) {
        const line = {tones: [{pitch: i, t: 0}], duration: i === draft.size ? 350 : step * 0.8, pan: 0};
        preview.push(instrument.note(0, line, start + i * step, false, 0.82, draft));
        const key = draft.steps[i % draft.size];
        timers.push(
          setTimeout(
            () => {
              buttons.forEach((button, j) => button.classList.toggle('hearing', j === key));
            },
            35 + i * step
          )
        );
      }
      timers.push(setTimeout(stopListening, step * draft.size + 775));
    };
    describe();
  }
  return {attach, patterns, patternOf};
})();
if (typeof module !== 'undefined') module.exports = SkyScale;
