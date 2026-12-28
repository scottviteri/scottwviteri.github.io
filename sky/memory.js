// A matched listening test, rendered locally with the live instrument.
// No network requests, inference or recording on the comparison page.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const buttons = [$('low'), $('high')];
  const titles = buttons.map(b => b.getAttribute('aria-label'));
  const continuation = typeof SkyPrompt !== 'undefined';
  const replyAt = continuation ? SkyPrompt.length : 40;
  const pickup = continuation ? replyAt - 6 : 36;
  const plots = buttons.map(b => b.querySelector('svg'));
  const labels = ['A', 'B'];
  const both = $('both'),
    now = $('now');
  const music = SkyMusic.instrument(blocked => {
    if (blocked) {
      stop();
      now.textContent = 'Sound paused. Tap Play again to reconnect.';
    }
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const tracks = [];
  const long = () => document.querySelector('input:checked').value === 'long';
  const first = () => (long() ? 0 : pickup);
  let turn, frame, playing, start, next;

  function element(parent, name, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  }
  function draw() {
    plots.forEach((svg, index) => {
      const w = svg.clientWidth,
        h = svg.clientHeight;
      const line = SkyExamples[index];
      const from = line[first()][0],
        end = line.at(-1)[0] + line.at(-1)[2];
      const radius = long() ? Math.min(3.5, w / 180) : Math.min(5, w / (continuation ? 96 : 65));
      const axisEnd = continuation ? Math.max(...SkyExamples.map(s => s.at(-1)[0] + s.at(-1)[2])) : end;
      const x = t => 10 + ((w - 20) * (t - from)) / (axisEnd - from);
      const y = d => continuation ? h / 2 - ((d - 2) * (h - 25)) / 7 :
        h / 2 - ((d - (long() ? 0 : 1)) * (h - 25)) / (long() ? 13 : 8);
      svg.replaceChildren();
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      for (const d of [-4, -2, 0, 2, 4, 6])
        if (y(d) > 4 && y(d) < h - 4) element(svg, 'path', {class: 'grid', d: 'M0 ' + y(d) + ' H' + w});
      const dots = [];
      let previous;
      line.forEach(([t, pitch, duration, voice], i) => {
        if (i < first()) return;
        const p = x(t),
          q = y(pitch);
        const cls = voice ? 'reply' : 'call';
        const group = element(svg, 'g', {class: cls});
        if (previous && t - previous.t < 900) {
          const mid = (p + previous.x) / 2;
          element(group, 'path', {
            class: 'curve',
            d:
              'M' +
              previous.x +
              ' ' +
              previous.y +
              ' C' +
              mid +
              ' ' +
              previous.y +
              ' ' +
              mid +
              ' ' +
              q +
              ' ' +
              p +
              ' ' +
              q,
          });
        }
        previous = {x: p, y: q, t};
        if (!long()) element(group, 'circle', {cx: p, cy: q, r: radius + 3.5, class: 'ring'});
        element(group, 'circle', {cx: p, cy: q, r: radius, class: 'pearl'});
        dots.push({group, t, duration});
      });
      const cursor = element(svg, 'line', {class: 'cursor', x1: -10, x2: -10, y1: 3, y2: h - 3});
      tracks[index] = {from, end, x, dots, cursor};
      buttons[index].querySelector('.notes').textContent = line
        .slice(replyAt)
        .map(n => SkyMusic.name(n[1]))
        .join('   ');
    });
  }
  function reset() {
    cancelAnimationFrame(frame);
    music.stop();
    playing = null;
    both.classList.remove('on');
    $('play-label').textContent = 'Play both';
    buttons.forEach((button, i) => {
      button.classList.remove('on');
      button.setAttribute('aria-label', titles[i]);
      tracks[i].dots.forEach(({group}) => group.classList.remove('active'));
      tracks[i].cursor.setAttribute('transform', 'translate(0 0)');
    });
  }
  function stop() {
    reset();
    if (continuation) {
      now.textContent = long() ? 'The 38 notes in violet are identical.' : 'Choose Full phrase to hear what came before.';
      return;
    }
    now.textContent = long()
      ? 'The openings differ. The next 24 notes match.'
      : 'Choose Full duets to hear both openings.';
  }
  function begin(index) {
    turn = index;
    next = first();
    start = performance.now() + 120;
    buttons[index].classList.add('on');
    buttons[index].setAttribute('aria-label', 'Stop ' + labels[index]);
    both.classList.add('on');
    $('play-label').textContent = 'Stop';
    frame = requestAnimationFrame(update);
  }
  function update() {
    const track = tracks[turn],
      line = SkyExamples[turn];
    const t = performance.now() - start + track.from;
    if (t > track.end + 930) {
      if (playing === 'both' && turn === 0) {
        reset();
        playing = 'both';
        begin(1);
      } else stop();
      return;
    }
    while (next < line.length && line[next][0] <= t + 120) {
      const [ms, pitch, duration, voice, strength] = line[next++];
      const part = {tones: [{pitch, t: 0}], duration, pan: voice ? 0.34 : -0.34};
      if (ms > t - 150)
        music.note(voice, part, start + ms - track.from, false, voice ? 0.85 * strength : strength);
    }
    // Sound starts a moment after the tap. Name the first section already.
    const at = Math.max(track.from, t);
    const status =
      labels[turn] +
      ' · ' +
      (at >= line[replyAt][0]
        ? 'The flower answers'
        : at >= line[pickup][0]
          ? 'Same last call'
          : at >= line[16][0]
            ? 'Same middle'
            : 'Opening');
    if (now.textContent !== status) now.textContent = status;
    for (const {group, t: attack, duration} of track.dots)
      group.classList.toggle('active', t >= attack && t < attack + duration + 70);
    if (!reduced.matches)
      track.cursor.setAttribute(
        'transform',
        'translate(' + (track.x(Math.max(track.from, Math.min(track.end, t))) + 10) + ' 0)'
      );
    frame = requestAnimationFrame(update);
  }
  function play(which) {
    if (playing !== null && (which === 'both' || which === turn)) return stop();
    reset();
    try {
      music.wake();
    } catch {
      now.textContent = 'Sound unavailable. Tap Play to retry.';
      return;
    }
    playing = which;
    begin(which === 'both' ? 0 : which);
  }
  if (!music.supported) {
    now.textContent = 'This browser does not support Web Audio.';
    return;
  }
  draw();
  stop();
  new ResizeObserver(draw).observe(plots[0]);
  both.disabled = false;
  both.onclick = () => play('both');
  buttons.forEach((b, i) => {
    b.disabled = false;
    b.onclick = () => play(i);
  });
  for (const radio of document.querySelectorAll('input'))
    radio.onchange = () => {
      stop();
      draw();
    };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') stop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop();
      music.rest();
    }
  });
})();
