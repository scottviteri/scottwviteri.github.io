(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const garden = $('garden');
  const image = garden.querySelector('img');
  const score = $('score'), staff = score.getContext('2d');
  const music = SkyMusic.instrument();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const guide = $('guide');
  const pointers = new Map();
  const {begin, add, finish, performanceOf, phase, maxDuration, smooth} = SkyRain;
  let scene, frame, angle = 0, zoom = 0, turnMotion, zoomMotion;
  let reversed = false, diving = false, loop = false, sound = false;
  let voices = [], memory = [], recordedAt = 0;
  const direction = () => reversed ? -1 : 1;
  const writing = () => [...pointers.values()].some(p => p.duet);
  const pressed = (element, value) => element.setAttribute('aria-pressed', String(value));

  function controls() {
    const playing = voices.length > 0;
    $('play').classList.toggle('playing', playing);
    const label = playing ? 'Stop' : memory.length ? 'Replay' : 'Play';
    $('play').querySelector('span').textContent = label;
    $('play').title = (label === 'Play' ? 'Play a sample' : label) + ' (R)';
    pressed($('loop'), loop);
    pressed($('dive'), diving);
    $('dive').querySelector('span').textContent = diving ? 'Return' : 'Dive';
    garden.classList.toggle('looking', diving);
    garden.classList.toggle('reverse', reversed);
    garden.setAttribute('aria-label', diving ? 'Return to the full garden' : 'Turn the garden over');
    $('hint').hidden = playing && !diving;
    score.hidden = !playing || diving;
    $('hint').textContent = diving ? 'Slide up to go deeper, down to come back.' :
      'Draw a path and lift. The other flower will answer.';
  }

  function onFrame() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function replay(now) {
    if (!memory.length) memory = [{line: SkyRain.sample(), offset: 0}];
    voices = memory.map(({line, offset}) => performanceOf(line, now + offset, direction()));
    controls();
    onFrame();
  }

  function soundNotes(duet, clock, part) {
    const notes = duet.line.notes;
    while (duet.next[part] < notes.length && notes[duet.next[part]].t <= clock) {
      const p = notes[duet.next[part]++];
      if (clock - p.t > 130) continue;
      const {x, y} = SkyRain.toScreen(p, scene.portrait);
      if (part === 0) music.note(duet.lead, x, y);
      else music.note(1 - duet.lead, -x, -y, .93);
    }
  }

  function updateDuets(now) {
    if (!voices.length) return;
    for (const p of pointers.values()) {
      if (p.duet && now - p.duet.start >= maxDuration) endLine(p, p.duet.start + maxDuration);
    }
    for (const duet of voices) {
      const {elapsed, reply} = phase(duet, now);
      soundNotes(duet, elapsed, 0);
      if (!duet.live) soundNotes(duet, reply, 1);
    }
    voices = voices.filter(duet => {
      const {elapsed, total} = phase(duet, now);
      return duet.live || elapsed < total;
    });
    if (!voices.length) {
      if (loop && !turnMotion) replay(now);
      else controls();
    } else {
      let newest = voices[0];
      for (const duet of voices) if (duet.start <= now) newest = duet;
      if (!diving) SkyGlass.score(staff, newest, now, scene.portrait);
    }
  }

  function draw() {
    frame = null;
    const now = performance.now();
    if (turnMotion) {
      const {start, from, to} = turnMotion;
      const u = reduced.matches ? 1 : (now - start) / 1050;
      angle = from + (to - from) * smooth(u);
      if (u >= 1) {
        turnMotion = null;
        if (memory.length) replay(now);
      }
    }
    if (zoomMotion) {
      const {start, from} = zoomMotion;
      const t = now - start;
      if (diving) {
        // Pause briefly at a readable close-up, then accelerate gently to
        // one garden every four seconds. One level is an eightfold zoom.
        const near = Math.log(3.35);
        const deep = Math.max(0, t - 1080);
        const travel = deep < 600 ? deep * deep / 1200 : deep - 300;
        zoom = from + (near - from) * smooth(t / 630) + travel * Math.log(8) / 4000;
        // Discard whole invisible levels to bound scale and the return
        // trip, even if the automatic dive runs for hours.
        if (zoom > 5) zoom = 5 + (zoom - 5) % Math.log(8);
        if (reduced.matches) { zoom = near; zoomMotion = null; }
      } else {
        const u = reduced.matches ? 1 : t / (340 + 162 * from);
        zoom = from * (1 - smooth(u));
        if (u >= 1) { zoomMotion = null; zoom = 0; }
      }
    }
    updateDuets(now);
    const waiting = [...pointers.values()].find(p => p.timer);
    scene.render(now, angle, zoom, voices, reduced.matches, waiting);
    if (turnMotion || zoomMotion || voices.length || waiting) onFrame();
  }

  function describe() {
    $('position').textContent = (reversed ? 'The lantana is below.' : 'The daisy is below.') +
      (diving ? ' The drop is magnified.' : '');
  }

  function turn() {
    if (writing()) return;
    reversed = !reversed;
    turnMotion = {start: performance.now(), from: angle, to: reversed ? Math.PI : 0};
    music.note(reversed ? 1 : 0, 0, 0, .52);
    describe();
    controls();
    onFrame();
  }

  function dive(on) {
    if (diving === on || writing()) return;
    diving = on;
    zoomMotion = {start: performance.now(), from: zoom};
    if (on && memory.length && !voices.length) replay(zoomMotion.start);
    describe();
    controls();
    onFrame();
  }

  function releaseAll() {
    for (const p of pointers.values()) clearTimeout(p.timer);
    pointers.clear();
  }

  function stop() {
    releaseAll();
    voices = [];
    loop = false;
    if (turnMotion) {
      turnMotion = null;
      angle = reversed ? Math.PI : 0;
    }
    controls();
    onFrame();
  }

  function toggleLoop() {
    loop = !loop;
    if (loop && !voices.length) replay(performance.now());
    controls();
  }

  function toggleSound() {
    if (!music.supported) return;
    sound = !sound;
    try {
      music.set(sound);
      if (sound && !voices.length) {
        music.note(0, -315, 150, .7);
        music.note(1, 235, -150, .6, .28);
      }
    } catch {
      sound = false;
      $('sound').disabled = true;
    }
    pressed($('sound'), sound);
    $('sound').querySelector('span').textContent = $('sound').disabled ? 'No audio' : sound ? 'Sound on' : 'Sound off';
  }

  function startLine(p, now) {
    const start = Math.max(p.down, now - 75);
    if (!writing() || now - recordedAt > maxDuration) {
      recordedAt = start;
      memory = [];
    }
    const origin = SkyRain.toPaper(p.x / scene.fit, p.y / scene.fit, scene.portrait);
    const line = begin(origin.x, origin.y);
    memory.push({line, offset: Math.max(0, start - recordedAt)});
    if (memory.length > 4) memory.shift();
    p.duet = performanceOf(line, start, direction(), true);
    voices.push(p.duet);
    if (voices.length > 8) voices.splice(voices.findIndex(v => !v.live), 1);
    controls();
    onFrame();
  }

  function endLine(p, now) {
    finish(p.duet.line, now - p.duet.start);
    // Time spent admiring a finished curve before lifting the pen should
    // neither consume the reply nor leave a long silence on each loop.
    p.duet.start = Math.max(p.duet.start, now - p.duet.line.duration);
    p.duet.live = false;
    p.duet = null;
    p.completed = true;
  }

  function point(e) {
    const rect = garden.getBoundingClientRect();
    return {x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2};
  }

  function cancelHold(p) {
    clearTimeout(p.timer);
    p.timer = null;
  }

  function down(e) {
    if (e.button !== 0 || pointers.size >= 4) return;
    music.wake();
    const p = {...point(e), down: performance.now(), multiple: pointers.size > 0};
    if (p.multiple) {
      for (const other of pointers.values()) {
        other.multiple = true;
        cancelHold(other);
      }
    } else if (!diving) {
      p.timer = setTimeout(() => {
        p.timer = null;
        p.held = true;
        dive(true);
      }, 360);
    }
    pointers.set(e.pointerId, p);
    garden.setPointerCapture(e.pointerId);
    onFrame();
  }

  function move(e, final = false) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const {x, y} = point(e);
    if (diving) {
      if (p.depth === undefined) {
        if (Math.abs(y - p.y) < 9) return;
        p.depth = zoom;
        zoomMotion = null;
      }
      const span = Math.min(garden.clientHeight, garden.clientWidth);
      zoom = Math.max(0, Math.min(11, p.depth + (p.y - y) * Math.log(8) / (span * .43)));
      onFrame();
      return;
    }
    if (p.held) return;
    const now = performance.now();
    if (!p.duet) {
      if (Math.hypot(x - p.x, y - p.y) < (e.pointerType === 'mouse' ? 4 : 7)) return;
      cancelHold(p);
      // A fresh stroke can interrupt either animation. Settle onto the
      // intended sheet first so the pen and its painted bead agree.
      turnMotion = zoomMotion = null;
      angle = reversed ? Math.PI : 0;
      zoom = 0;
      startLine(p, now);
    }
    const pointOnPaper = SkyRain.toPaper(x / scene.fit, y / scene.fit, scene.portrait);
    add(p.duet.line, pointOnPaper.x, pointOnPaper.y, now - p.duet.start, final);
    p.x = x;
    p.y = y;
  }

  function up(e, cancelled) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    cancelHold(p);
    if (!cancelled && (!p.completed || p.duet)) move(e, true);
    pointers.delete(e.pointerId);
    if (p.held) dive(false);
    else if (p.duet) endLine(p, performance.now());
    else if (!cancelled && !p.multiple && !p.completed && p.depth === undefined) {
      if (diving) dive(false);
      else turn();
    }
    onFrame();
  }

  function resize() {
    scene.resize(garden.clientWidth, garden.clientHeight);
    onFrame();
  }

  function init() {
    scene = SkyGlass.renderer(garden.querySelector('canvas'), image);
    resize();
    garden.addEventListener('pointerdown', down);
    garden.addEventListener('pointermove', e => move(e));
    garden.addEventListener('pointerup', e => up(e, false));
    for (const name of ['pointercancel', 'lostpointercapture']) {
      garden.addEventListener(name, e => up(e, true));
    }
    garden.addEventListener('contextmenu', e => e.preventDefault());
    // VoiceOver and keyboard activation send a click without a pointer.
    garden.addEventListener('click', e => {
      if (e.detail === 0) diving ? dive(false) : turn();
    });
    $('turn').onclick = turn;
    $('dive').onclick = () => dive(!diving);
    $('loop').onclick = toggleLoop;
    $('play').onclick = () => voices.length ? stop() : replay(performance.now());
    $('sound').hidden = !music.supported;
    $('sound').onclick = toggleSound;
    $('help').onclick = () => guide.showModal();
    $('dismiss').onclick = () => guide.close();
    guide.addEventListener('click', e => {
      const r = guide.getBoundingClientRect();
      if (e.target === guide && (e.clientX < r.left || e.clientX > r.right ||
          e.clientY < r.top || e.clientY > r.bottom)) guide.close();
    });

    document.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || guide.open || e.repeat) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') { stop(); dive(false); }
      else if (key === 'z') dive(!diving);
      else if (key === 's') toggleSound();
      else if (key === 'l') toggleLoop();
      else if (key === 'r') $('play').click();
      else if (key === '?') guide.showModal();
      else if ((key === ' ' || key === 'enter') && !e.target.closest('button, a')) {
        e.preventDefault();
        turn();
      }
    });
    window.addEventListener('resize', resize);
    new ResizeObserver(resize).observe(garden);
    window.addEventListener('blur', () => {
      if (pointers.size) {
        for (const p of pointers.values()) if (p.duet) endLine(p, performance.now());
        releaseAll();
        dive(false);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = null;
        stop();
        dive(false);
        music.rest();
      } else {
        resize();
        music.wake();
      }
    });
    controls();
    document.body.classList.add('ready');
  }

  if (image.complete && image.naturalWidth) init();
  else image.addEventListener('load', init, {once: true});
})();
