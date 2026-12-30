(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const garden = $('garden'), image = $('painting'), guide = $('guide');
  const score = $('score'), staff = score.getContext('2d');
  const music = SkyMusic.instrument(blocked => {
    $('retry-sound').hidden = !blocked;
    if (guide.open) describeSound();
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('screen and (any-pointer: coarse) and (orientation: landscape) ' +
    'and (min-width: 480px) and (max-height: 520px)');
  const fine = matchMedia('(any-pointer: fine)');
  const fingers = new Map();
  const maxVoices = 12;
  const thumbKeys = [];
  const {begin, add, finish, toPaper, toScreen, flower, flowers, smooth} = SkyRain;
  const direction = () => reversed ? -1 : 1;
  const writing = () => [...fingers.values()].some(p => p.stroke);
  const canInvite = () => !writing() && !layer && (!loop || loop.position(performance.now()).pass >= 1);
  const lookAhead = 90;
  let scene, frame, angle = 0, zoom = 0, turnMotion, zoomMotion;
  let reversed = false, diving = false, duet = false, sound = music.supported;
  let loop = null, layer = false, click = false;
  let strokes = [], memory = [], phraseStart = 0, soloUntil = 0, exchanges = 0;
  let handoff = null, caution = 0;
  let partner = null, yourTurn = false;
  let player, recorder, keys, midi, replies = [];

  function onFrame() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function wake(release = false) {
    if (!sound) return;
    try {
      if (release) music.unlock();
      else music.wake();
    }
    catch { $('retry-sound').hidden = false; }
  }

  function text(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }
  function pressed(el, value) {
    if (el.getAttribute('aria-pressed') !== String(value)) el.setAttribute('aria-pressed', String(value));
  }
  function flag(el, property, value) {
    if (el[property] !== Boolean(value)) el[property] = Boolean(value);
  }
  // A finished reply lingers in strokes while it fades from the painting.
  // An open cue isn't about to play anything either.
  function sounding() {
    return strokes.some(s => !s.answer) || partner || player.pending('invite') ||
      (handoff && (!handoff.manual || handoff.passed));
  }
  function controls(now) {
    const rolling = loop && loop.origin !== null;
    const pos = loop && loop.position(now);
    const playing = Boolean(rolling || sounding());
    const firstPass = rolling && pos.pass === 0;
    const ready = loop && !rolling;
    flag($('play'), 'disabled', !playing && (!memory.length || loop));
    $('play').classList.toggle('playing', playing);
    text($('play').querySelector('span'), playing ? 'Stop' : 'Replay');
    const title = playing ? 'Stop' : 'Replay your last phrase';
    if ($('play').title !== title) $('play').title = title;
    pressed($('loop'), Boolean(loop));
    pressed($('dive'), diving);
    for (const id of ['scale', 'duet', 'engine', 'turn', 'dive']) flag($(id), 'disabled', writing());
    text($('dive').querySelector('span'), diving ? 'Return' : 'Dive');
    if ($('partners').open) flag($('invite'), 'disabled', !canInvite());
    flag($('band'), 'hidden', !loop);
    if (loop) {
      flag($('tempo'), 'disabled', rolling);
      flag($('beats'), 'disabled', rolling);
      flag($('clear'), 'disabled', !rolling);
      flag($('count'), 'hidden', rolling);
      flag($('layer'), 'hidden', !rolling);
      flag($('layer'), 'disabled', pos.pass < 1);
      text($('layer'), firstPass && !phone.matches ? 'Recording' : 'Layer');
      pressed($('layer'), firstPass || layer);
      pressed($('click'), click);
      text($('period'), (loop.period/1000).toFixed(2) + ' s loop');
    }
    const ticking = rolling && pos.pass >= 0;
    flag($('clock'), 'hidden', !ticking);
    if (ticking) {
      const seconds = (Math.ceil(pos.left/100)/10).toFixed(1);
      text($('clock'), (pos.beat+1) + '/' + loop.beats + ' · ' + seconds + ' s left');
    }
    const asking = partner && now >= partner.leadAt;
    const name = partner && (partner.voice ? 'Lantana' : 'Daisy');
    // Keep the cue still between quick taps. The ring shows the remaining
    // listening time, without a metronome or a ticking number.
    const listening = handoff && !diving && (handoff.manual || now-handoff.release >= 260);
    flag($('pass'), 'hidden', !listening || handoff.passed);
    if (listening) {
      const remaining = (handoff.at-now)/(handoff.at-handoff.release);
      $('wait-ring').setAttribute('stroke-dashoffset', reduced.matches || handoff.manual ?
        '0' : String(Math.round(100 * (1 - Math.max(0,remaining)))));
    }
    const typing = fine.matches && !$('keyboard').hidden && [...fingers.values()].some(p => p.stroke && p.keyboard);
    const touch = [...fingers.values()].find(p => p.stroke && !p.keyboard);
    const replaying = strokes.findLast(s => s.replay && !s.missed && s.start <= now);
    const phrase = memory.find(s => !s.line.piano);
    const flowerName = voice => voice ? 'Gold lantana' : 'Violet daisy';
    const hint = diving ? 'Zoom ↑ in ↓ out · Tap to play again' :
      ready ? 'First note starts the loop' :
      rolling && pos.pass < 0 ? 'Count in · ' + (-pos.beat) :
      firstPass ? 'Recording' : layer ? 'Layering' :
      partner && now >= partner.start ? name + (asking ? ' leads' : ' answers') :
      listening || (partner && !loop) ? (handoff?.manual && !handoff.passed ? 'Your turn' : 'Listening…') :
      player.pending('invite') ? 'Listening…' :
      rolling ? (yourTurn ? 'Your turn' : 'Play along') :
      touch ? flowerName(touch.stroke.voice) + ' · Slide to bend' :
      replaying ? (replaying.line.piano ? 'Replaying your last phrase' : 'Replay · ' + flowerName(replaying.voice)) :
      keys.midi && !$('keyboard').hidden ? (yourTurn ? 'Your turn' : 'C4 is middle C · Green dots mark ' + SkyMusic.scale.names[0]) :
      writing() ? (typing ? 'Left Shift ↓ octave · Right Shift ↑ octave' : 'Hold to sustain. Slide to bend.') :
      yourTurn ? 'Your turn' :
      handoff ? 'Tap a note or pause for a reply' :
      phrase && phrase.direction && phrase.direction !== direction() ? 'Replay · Same notes, other flower' :
      phrase ? 'Turn, then Replay to swap flowers' :
      !$('keyboard').hidden ? (fine.matches ? 'Hold Space + 1–8 for chords' : 'Tap Chords, then 1–8') :
      duet && !memory.length ? 'Tap a note or let Duet choose who starts.' :
      reversed ? 'Flowers swapped · Pitch still follows height' :
      memory.length ? 'Replay your phrase or try Duet for a reply' :
      'Tap to play. Slide up or down to bend.';
    text($('hint'), hint);
    const accent = partner ? String(partner.voice) : '';
    if ($('hint').dataset.voice !== accent) $('hint').dataset.voice = accent;
    flag(score, 'hidden', !loop && (!(playing || strokes.length || handoff) || diving));
    if (!score.hidden) SkyGlass.score(staff, strokes, now, loop, direction(), !$('keyboard').hidden);
  }

  function highlight(now) {
    const lit = Array(15).fill(''), piano = new Map();
    for (const stroke of strokes) {
      const elapsed = now - stroke.start;
      if (stroke.missed || elapsed < 0 || (!stroke.live && elapsed > stroke.line.duration + 70)) continue;
      let active;
      for (const tone of stroke.line.tones) {
        if (tone.t > elapsed) break;
        active = tone;
      }
      if (!active) continue;
      const key = active.key ?? SkyMusic.midi(active.pitch);
      piano.set(key, (piano.get(key) || 0) | (stroke.answer ? 2 : 1));
      const index = active.key === undefined ? 7 - active.pitch : 14 - SkyMusic.scale.keys.indexOf(key);
      if (index < 15) lit[index] = stroke.voice === 0 ? 'purple' : 'amber';
    }
    for (let i = 0; i < lit.length; i++) {
      const el = $('pitch').children[i];
      const active = lit[i] || ((i-7)%SkyMusic.scale.size === 0 ? 'root' : '');
      if (el.className !== active) el.className = active;
    }
    if (!$('thumbs').hidden) {
      for (const {key, pitch} of thumbKeys) key.classList.toggle('lit', !!lit[7-pitch]);
    }
    keys.highlight(piano);
  }

  function strokeAt(line, start, voice = line.piano ? 0 : flower(line.path[0], direction()), answer = false, live = false, strength = 1) {
    const stroke = {line, start, voice, direction: direction(), answer, live, strength};
    strokes.push(stroke);
    if (live) {
      stroke.scheduled = true;
      stroke.audio = music.note(voice, line, start, true, strength);
    }
    onFrame();
    return stroke;
  }

  // The flower can finish a phrase, but always yields to a new touch.
  function hushPartner(now = performance.now()) {
    player.cancel();
    partner = null;
    handoff = null;
    soloUntil = 0;
    strokes = strokes.filter(s => {
      if (s.answer) {
        player.sounded(s,now,true);
        s.audio?.cancel();
      }
      return !s.answer;
    });
    yourTurn = false;
  }

  function playNotes(now, voice, notes) {
    const flowerPos = toScreen(flowers[voice], scene.portrait);
    const sign = direction();
    const step = garden.clientHeight / 15;
    const width = garden.clientWidth;
    // Each phrase unfurls from its own flower toward the drop. The height
    // of every moving pearl matches the pitch the player can answer with.
    let end = now;
    notes.forEach(({pitch, key, offset, duration, bend, strength, entrance}, i) => {
      const x = flowerPos.x * scene.fit * sign * (1 - i / notes.length) + Math.sin(i*1.8)*width*.075;
      const y = -pitch * step;
      const point = (dx, dy) => toPaper((x+dx)/scene.fit, (y+dy)/scene.fit, scene.portrait);
      const line = begin(point(0,0), pitch, 2*x/width);
      if (key !== undefined) line.tones[0].key = key;
      for (let j=1; j<=16; j++) {
        const u = j/16;
        add(line, point(bend*width*.07*u, Math.sin(Math.PI*u)*step*.36), pitch, u*duration, true);
      }
      finish(line, duration);
      strokeAt(line, now + offset, voice, true, false, strength).entrance = entrance;
      end = Math.max(end, now + offset + duration);
    });
    return end;
  }

  const answeringVoice = line => line.piano ? 1 : 1-flower(line.path[0], direction());
  function invite(now, source, notes) {
    if (!notes?.length) return;
    hushPartner();
    const voice = source.length ? answeringVoice(source[0].line) : reversed ? 0 : 1;
    partner = {voice, start: now, leadAt: now, end: playNotes(now, voice, notes)};
    if (loop) replies = [];
  }

  function listen(release) {
    handoff = SkyTiming.listen(memory, release, SkyMusic.scale, caution, $('timing').value);
    player.prepare(exchanges % 2 ? 'answer' : 'lead', memory, {turn: handoff});
  }

  function pass() {
    if (!handoff || handoff.passed || diving) return;
    wake();
    handoff.passed = performance.now();
    onFrame();
  }

  function answer(now) {
    const call = handoff;
    handoff = null;
    if (!duet || !memory.length) return;
    const learned = player.take(exchanges % 2 ? 'answer' : 'lead', notes => {
      if (!partner || partner.start !== now || now + notes[0].offset < performance.now()) return false;
      partner.end = Math.max(partner.end, playNotes(now, partner.voice, notes));
      return true;
    });
    if (!learned) return;
    const voice = answeringVoice(memory[0].line);
    const leadAt = exchanges++ % 2 === 0 ? now : Infinity;
    partner = {voice, start: now, leadAt, call, end: playNotes(now, voice, learned)};
  }

  function newLoop() {
    return SkyDuet.timeline(Number($('beats').value), Number($('tempo').value));
  }

  function advanceLoop(now) {
    // On the pass before the flower leads, use the stable backing part
    // AND the most recent unrecorded human reply. The latter is context
    // only. It never becomes a layer on the recording.
    const pos = loop.position(now);
    // Do not start a second draft after the next downbeat has been
    // scheduled, even if MusicAr-L missed its turn.
    if (pos.pass >= 0 && pos.pass % 2 === 0 && pos.left < 850 && pos.left > lookAhead &&
        loop.entries.length && duet && !partner && !writing() && !layer &&
        !player.pending('loop') && !player.pending('invite')) {
      player.prepare('loop', replies, {loop});
    }
    loop.due(now, now + lookAhead, (beat, at) => {
      if (beat < 0 || click) music.tick(at, beat % loop.beats === 0);
      // Listen for a whole pass first. Offer a new motif on alternate
      // passes only, keeping the second half open for a live answer.
      if (beat >= 0 && beat % (loop.beats*2) === loop.beats && loop.entries.length &&
          duet && !partner && !writing() && !layer && !player.pending('invite')) {
        invite(at, loop.entries, player.take('loop'));
      }
    }, ({line}, at) => strokeAt(line, at));
  }

  function update(now) {
    for (const p of fingers.values()) {
      if (p.stroke && now >= p.limit) endNote(p, p.limit);
    }
    if (loop) advanceLoop(now);
    else if (handoff) {
      if (handoff.passed) {
        // Usually the draft is already waiting. A very quick explicit pass
        // can arrive before the model has had a chance to start.
        if (player.ready() || now - handoff.passed >= 4000) answer(now + 20);
      } else if (handoff.at <= now + lookAhead) {
        // Give a slow decoder another beat without moving off the grid.
        // A new human attack still cancels the draft during this wait.
        handoff.deadline ??= handoff.at + 1500;
        const next = handoff.at + (handoff.grid?.beat ?? 250);
        if (!player.ready() && next <= handoff.deadline) handoff.at = next;
        else answer(Math.max(now, handoff.at));
      }
    }
    // Even a one-note echo leaves time to take the turn back.
    if (partner && partner.end <= now && !(partner.call && now < partner.start + 450)) {
      if (partner.call && !partner.call.passed) caution *= .6;
      yourTurn = duet || Number.isFinite(partner.leadAt);
      partner = null;
    }
    strokes = strokes.filter(s => {
      if (s.live) return true;
      if (!s.scheduled && s.start <= now + lookAhead) {
        s.scheduled = true;
        if (s.start >= now - 120) s.audio = music.note(s.voice, s.line, s.start, false, s.answer ? .85*s.strength : s.line.strength);
        else s.missed = true;
      }
      if (s.answer) player.sounded(s,now);
      return now < s.start + s.line.duration + (s.answer ? 1900 : 1000);
    });
    // A solo phrase has faded and nothing answered it.
    if (!strokes.length && memory.length && !loop && !fingers.size) player.offer();
    controls(now);
    highlight(now);
  }

  function draw() {
    frame = null;
    const now = performance.now();
    if (turnMotion) {
      const {start, from, to} = turnMotion;
      const u = reduced.matches ? 1 : (now - start) / 1050;
      angle = from + (to - from) * smooth(u);
      if (u >= 1) turnMotion = null;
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
    update(now);
    scene.render(now, angle, zoom, strokes, reduced.matches,
      !diving && !zoom && !$('keyboard').hidden ? keys : null);
    if (turnMotion || zoomMotion || strokes.length || (handoff && (!handoff.manual || handoff.passed)) ||
        (loop && loop.origin !== null)) onFrame();
  }

  function describe() {
    $('position').textContent = (reversed ? 'The lantana is below.' : 'The daisy is below.') +
      (diving ? ' The drop is magnified.' : '');
    garden.classList.toggle('looking', diving);
    garden.classList.toggle('reverse', reversed);
    garden.setAttribute('aria-label', diving ? 'Return to the full garden' : 'Play the garden');
  }

  function turn() {
    if (writing()) return;
    reversed = !reversed;
    turnMotion = {start: performance.now(), from: angle, to: reversed ? Math.PI : 0};
    describe();
    onFrame();
  }

  function dive(on) {
    if (diving === on || writing()) return;
    diving = on;
    zoomMotion = {start: performance.now(), from: zoom};
    describe();
    onFrame();
  }

  function stop(discard = false) {
    const now = performance.now();
    for (const p of fingers.values()) if (p.stroke) endNote(p, now);
    if (!discard && loop?.entries.length) {
      memory = loop.entries.map(({line,offset}) => ({line,offset})).sort((a,b) => a.offset-b.offset);
    }
    for (const s of strokes) if (s.answer) player.sounded(s,now,true);
    music.stop();
    player.reset();
    replies = [];
    fingers.clear();
    keys.clear(!document.hidden);
    midi.clear();
    strokes = [];
    handoff = null;
    soloUntil = caution = 0;
    partner = null;
    yourTurn = layer = false;
    loop = null;
    onFrame();
  }

  function letGo(keepHeld) {
    for (const p of fingers.values()) endNote(p, performance.now());
    fingers.clear();
    keys.clear(keepHeld);
  }

  function toggleLoop() {
    const opening = !loop;
    stop();
    if (opening) {
      dive(false);
      loop = newLoop();
    }
    onFrame();
  }

  function replay() {
    if (loop || sounding()) {
      stop();
      recorder.finish();
      return;
    }
    wake();
    const now = performance.now();
    for (const {line,offset} of memory) strokeAt(line, now + offset).replay = true;
    yourTurn = false;
  }

  function soundLabel() {
    pressed($('sound'), sound);
    text($('sound').querySelector('span'), sound ? 'Sound on' : 'Sound off');
  }

  function toggleSound() {
    if (!music.supported) return;
    sound = !sound;
    try { music.set(sound); }
    catch { $('retry-sound').hidden = false; }
    soundLabel();
  }

  function describeSound(tested = false) {
    const test = $('test-sound'), output = $('switch-output');
    test.textContent = sound ? 'Restart & test sound' : 'Enable & test sound';
    output.hidden = !music.canStream || !sound;
    output.textContent = music.media ? 'Use direct output' : 'Try media output';
    test.disabled = output.disabled = music.capturing || writing();
    const status = music.capturing ? 'Finish recording before restarting sound.' :
      writing() ? 'Release the held note to test sound.' :
      !sound ? 'The garden is muted.' :
      music.blocked ? 'Audio did not start. Tap to retry or check the volume and audio output on your device.' :
      music.media ? 'Media output is on for this visit. It may add a little delay.' :
      music.canStream ? 'If the test note is silent, try media output.' :
      'If the test note is silent, check your volume, Silent Mode and headphones.';
    text($('sound-status'), (tested ? 'Listen for ' + SkyMusic.name(0) + '. ' : '') + status);
  }

  function testSound(media = music.media) {
    if (music.capturing) return;
    // Fresh output starts from silence. A sustained chord can't carry over.
    if (writing()) letGo(true);
    sound = true;
    soundLabel();
    try {
      const now = performance.now();
      music.test(media);
      reschedule(now);
      onFrame();
      describeSound(true);
      if (media && !music.media) text($('sound-status'), 'Media output unavailable. Trying direct sound.');
    } catch {
      $('retry-sound').hidden = false;
      text($('sound-status'), 'Couldn’t start audio. Tap again to retry.');
    }
  }

  function startNote(p, onset, strength = 1) {
    wake();
    turnMotion = zoomMotion = null;
    angle = reversed ? Math.PI : 0;
    zoom = 0;
    const now = onset ?? performance.now();
    const origin = toPaper(p.x / scene.fit, p.y / scene.fit, scene.portrait);
    const pitch = SkyRain.degree(p.y, garden.clientHeight);
    const line = begin(origin, pitch, 2*p.x/garden.clientWidth);
    if (p.keyboard) {
      line.piano = true;
      line.source = p.source;
      line.tones[0].key = p.midi;
      if (p.wheels) line.wheels = [{t:0, ...p.wheels}];
    }
    line.strength = strength;
    // Returning on the scheduled beat (or just after it) usually means
    // the pause was inside a phrase. Keep both halves of the human call,
    // and leave more space until a few exchanges go uninterrupted.
    const call = partner?.call;
    const reclaim = call && !call.passed && now - partner.start < 450;
    if (reclaim) {
      if (now < partner.start) exchanges--;
      caution = Math.max(caution, Math.min(3900, now - call.release + (call.grid?.beat ?? 540)));
    }
    // Forget can empty the phrase underneath a chord that is still sounding.
    if (!loop && (!memory.length || (!writing() && !handoff && !reclaim && now >= soloUntil))) {
      phraseStart = now;
      memory = [];
    }
    if (partner) hushPartner(now);
    else player.cancel();
    handoff = null;
    yourTurn = false;
    if (loop) {
      p.entry = loop.record(line, now, layer);
      // A keyboard hold is already sounding. Don't schedule a copy of
      // its attack underneath it when the loop reaches the same point.
      if (p.entry && p.keyboard) p.entry.next = Infinity;
      if (!p.entry && loop.position(now).pass >= 1) {
        const {pass,elapsed} = loop.position(now);
        if (pass !== replies[0]?.pass) replies = [];
        replies.push({line,offset:elapsed,pass,start:now});
      }
    } else {
      memory.push({line, offset: now-phraseStart, start:now, direction: direction()});
      // Bound one-shot replay separately from the partner's longer score.
      while (memory.length > 64 || now-phraseStart > 16000) {
        memory.shift();
        const shift = memory[0].offset;
        for (const entry of memory) entry.offset -= shift;
        phraseStart += shift;
      }
    }
    // Drawn paths are bounded. A keyboard note can sustain across passes.
    p.limit = p.keyboard ? Infinity : now + (loop ? loop.period - 150 : 16000);
    p.stroke = strokeAt(line, now, undefined, false, true, strength);
  }

  function endNote(p, now, cancelled = false) {
    const s = p.stroke;
    if (!s) return;
    finish(s.line, Math.min(now,p.limit) - s.start);
    s.live = false;
    p.stroke = null;
    if (cancelled) {
      s.audio?.cancel();
      memory = memory.filter(entry => entry.line !== s.line);
      replies = replies.filter(entry => entry.line !== s.line);
      if (p.entry) {
        loop.entries.splice(loop.entries.indexOf(p.entry),1);
        // With nothing left, wait for a first note again.
        if (!loop.entries.length && !loop.counted) loop = newLoop();
      }
      strokes = strokes.filter(stroke => stroke !== s);
    } else {
      s.audio?.release();
      if (p.entry && p.keyboard) {
        // Keep one bounded copy on the original grid, starting at the
        // first occurrence after release. Preserve the real live duration.
        p.entry.next = Math.max(1, Math.floor((now - loop.origin - p.entry.offset) / loop.period) + 1);
        p.entry.line = {...s.line, duration: Math.min(s.line.duration, loop.period - 150)};
      }
      player.heard(s.line,s.start);
    }
    if (guide.open && !writing()) describeSound();
    if (!loop && !writing() && memory.length) {
      if (duet && !cancelled) listen(now);
      else soloUntil = now + 1100;
    }
    onFrame();
  }

  function point(e) {
    const rect = garden.getBoundingClientRect();
    return {x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2};
  }

  function down(e) {
    if (e.button !== 0) return;
    keys.room(1);
    if (fingers.size >= maxVoices) return;
    const p = {...point(e), dive: diving};
    fingers.set(e.pointerId, p);
    garden.setPointerCapture(e.pointerId);
    if (!p.dive) startNote(p);
  }

  function move(e, final = false) {
    const p = fingers.get(e.pointerId);
    if (!p) return;
    const {x, y} = point(e);
    if (p.dive) {
      if (!diving) return;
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
    if (!p.stroke) return;
    const {line, start, audio} = p.stroke;
    const now = Math.min(performance.now(), p.limit);
    const pitch = SkyRain.degree(y, garden.clientHeight, line.tones[line.tones.length-1].pitch);
    const onPaper = toPaper(x / scene.fit, y / scene.fit, scene.portrait);
    if (add(line, onPaper, pitch, now - start, final)) audio?.bend(pitch);
  }

  function up(e, cancelled) {
    const p = fingers.get(e.pointerId);
    if (!p) return;
    if (!cancelled) move(e,true);
    fingers.delete(e.pointerId);
    if (p.dive) {
      if (!cancelled && p.depth === undefined) dive(false);
    } else {
      if (!cancelled) wake(true);
      endNote(p, performance.now(), cancelled);
    }
  }

  function keyNote(key, value, side = -1, onset, strength, source, wheels) {
    if (fingers.has(key) || diving) return;
    keys.room(1);
    if (fingers.size >= maxVoices) return;
    const keyboard = typeof key === 'symbol';
    const pitch = keyboard ? SkyPiano.degree(value, SkyMusic.scale) : value;
    const p = {x:side*Math.min(garden.clientWidth*.21, scene.fit*590), y:-pitch*garden.clientHeight/15,
      keyboard, midi: value, source, wheels};
    fingers.set(key,p);
    startNote(p, onset, strength);
  }

  function moveWheels(key, values, now) {
    const stroke = fingers.get(key)?.stroke;
    if (!stroke) return;
    stroke.audio?.wheels(values);
    // Keep expression separate from the note onsets used for duet timing
    // and model history. Loop and Replay reuse this note-relative curve.
    const curve = stroke.line.wheels ||= [];
    const point = {t: Math.max(0, now - stroke.start), ...values};
    // Coalesce bursts on the same 5 ms slice for playback only.
    const last = curve.at(-1);
    if (last && last.t > 0 && Math.floor(last.t / 5) === Math.floor(point.t / 5)) curve.pop();
    curve.push(point);
  }

  function releaseKey(key, cancelled = false, at = performance.now()) {
    const p = fingers.get(key);
    if (!p) return;
    fingers.delete(key);
    endNote(p, at, cancelled);
  }

  function labelKeys() {
    keys.label();
    for (const {key, pitch} of thumbKeys) key.textContent = SkyMusic.name(pitch);
    for (let i = 0; i < 15; i++) $('pitch').children[i].textContent = SkyMusic.name(7-i);
  }

  function reschedule(now) {
    // Keep the transport and layers intact. Only reschedule attacks that
    // were already handed to Web Audio but haven't happened yet.
    for (const s of strokes) {
      if (s.scheduled && s.start > now) {
        s.audio?.cancel();
        s.scheduled = false;
      }
    }
  }

  function applyScale(next) {
    const now = performance.now(), reply = handoff, waiting = yourTurn;
    hushPartner();
    yourTurn = waiting;
    SkyMusic.use(next);
    labelKeys();
    reschedule(now);
    if (reply && duet) listen(now);
    onFrame();
  }

  // A short landscape screen has little vertical pitch resolution. Each
  // hand gets eight fixed keys, with the root available to both thumbs.
  function buildKeys() {
    for (const side of [-1, 1]) {
      for (let n = 0; n < 8; n++) {
        const pitch = side < 0 ? n-7 : n;
        const key = document.createElement('button');
        if (!pitch) key.className = 'root';
        key.onpointerdown = e => {
          if (e.button !== 0) return;
          key.setPointerCapture(e.pointerId);
          keyNote(e.pointerId, pitch, side);
        };
        key.onpointerup = e => { wake(true); releaseKey(e.pointerId); };
        key.onlostpointercapture = key.onpointercancel = e => releaseKey(e.pointerId, true);
        key.oncontextmenu = e => e.preventDefault();
        key.onclick = e => {
          if (e.detail !== 0) return;
          keyNote('thumb', pitch, side);
          releaseKey('thumb');
        };
        $(side < 0 ? 'low' : 'high').appendChild(key);
        thumbKeys.push({key, pitch});
      }
    }
  }

  function requestLead() {
    if (!canInvite()) return;
    wake();
    dive(false);
    hushPartner();
    player.prepare('invite', loop ? replies : memory, {
      loop,
      callback(notes) {
        let at = performance.now() + 20;
        if (loop) at = loop.origin + Math.ceil((at - loop.origin) / loop.beat) * loop.beat;
        invite(at, loop ? loop.entries : memory, notes);
        onFrame();
      }
    });
    onFrame();
  }

  function setMode(on) {
    duet = on;
    const ready = player.enabled(), button = $('duet');
    button.dataset.mode = on ? 'duet' : 'solo';
    text(button.querySelector('span'), on || !ready ? 'Duet' : 'Solo');
    button.title = !ready ? 'Load MusicAr-L for a duet' : on ? 'Duet options' : 'Solo · Open duet options';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-controls', ready ? 'partners' : 'download');
    onFrame();
  }

  function setupDuet() {
    const dialog = $('partners');
    const opener = () => dialog.querySelector('input[name=opener]:checked').value;
    function describeOpener() {
      const follow = $('response').value !== 'free';
      text($('response-help'), {
        continue: 'Follow your phrase with the most likely timing and notes. Piano phrases can use every semitone.',
        vary: 'Follow the predicted rhythm and explore other likely notes.',
        free: 'Take more chances with both melody and rhythm.',
      }[$('response').value]);
      text($('opener-help'), {
        either: 'A coin toss decides who plays first. Then take turns.',
        me: 'Play the first phrase. The flower listens.',
        flower: 'The flower plays first. Listen, then play your reply.',
      }[opener()]);
      text($('timing-help'), {
        auto: 'Follow your pulse and leave room for rests. Tap Pass to hand over sooner.',
        patient: 'Wait two extra beats before answering. Tap Pass to hand over sooner.',
        cue: 'Rest as long as you like. Tap Pass or press Enter for a reply.',
      }[$('timing').value]);
      text($('harmony-help'), {
        auto: follow ? 'The model decides when notes sound together.' :
          'Light harmony for a melody, fuller chords when you play several notes together.',
        chords: 'The flower weaves three-note chords into its melody.',
        melody: 'The flower plays one line at a time.',
      }[$('harmony').value]);
    }
    function setDuet(on) {
      dialog.close();
      hushPartner();
      setMode(on);
      if (on && !loop) {
        // The first human phrase is always followed by an answer.
        exchanges = 1;
        if (SkyDuet.opening(opener()) === 'flower') requestLead();
        else {
          dive(false);
          yourTurn = true;
        }
      }
      onFrame();
    }
    $('engine').onclick = $('duet').onclick = () => {
      if (writing()) return;
      if (!player.enabled()) return player.choose();
      $('free-opening').hidden = Boolean(loop);
      $('timing-row').hidden = $('timing-help').hidden = Boolean(loop);
      $('loop-opening').hidden = !loop;
      $('solo').hidden = !duet;
      $('invite').disabled = !canInvite();
      $('start-duet').hidden = duet && Boolean(loop);
      text($('start-duet'), loop ? 'Enable duet' : 'Start duet');
      describeOpener();
      dialog.showModal();
      dialog.scrollTop = 0;
      // WebKit scrolls down to the focused button a moment later.
      setTimeout(() => dialog.scrollTop = 0);
    };
    dialog.onchange = e => {
      describeOpener();
      // Apply the choice to a reply that hasn't started.
      if (e.target.name !== 'opener' && handoff && !handoff.passed) {
        listen(performance.now());
        onFrame();
      }
    };
    $('cancel-duet').onclick = () => dialog.close();
    $('solo').onclick = () => setDuet(false);
    $('start-duet').onclick = () => setDuet(true);
    $('invite').onclick = () => {
      dialog.close();
      requestLead();
    };
  }

  function keydown(e) {
    // A key held since before a dialog opened must not press its button.
    if (e.repeat && (e.key === ' ' || e.key === 'Enter') && e.target.closest('button')) e.preventDefault();
    // Ask what has focus now. A menu may have just let go for this key.
    // Shift does nothing in a menu, so it can lead into the next note.
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || document.querySelector('dialog[open]') ||
        (e.key !== 'Shift' && document.activeElement?.closest('select,audio,input,textarea,[contenteditable]'))) return;
    const key = e.key.toLowerCase();
    if (key === 'enter' && handoff && !diving && !e.target.closest('button,a')) {
      e.preventDefault();
      if (!e.repeat) pass();
      return;
    }
    if (!diving && keys.down(e)) return;
    if (e.repeat) return;
    if (key === 'escape') { stop(); dive(false); recorder.finish(); }
    else if (diving && (key === ' ' || key === 'enter') && (e.target === garden || !e.target.closest('button, a'))) {
      e.preventDefault();
      dive(false);
    }
  }

  function resize() {
    const body = document.body;
    body.classList.toggle('side-play', phone.matches);
    keys.show();
    const w = garden.clientWidth, h = garden.clientHeight;
    scene.resize(w, h);
    if (phone.matches) {
      // The canvas measures the usable viewport after the browser bars
      // and safe insets. Reserve 44px each for controls above and below,
      // plus one more row in Loop. Each bank contains eight touch targets.
      const short = h < 220 && w >= 540;
      const rows = h < 264 ? 2 : h < 326 ? 3 : 4;
      // Leave space between the left keys and the art for the pitch ruler.
      const side = Math.max(rows === 2 ? 176 : 132, Math.min(216, Math.floor(w/2 - scene.fit*770 - 32)));
      body.style.setProperty('--side', side + 'px');
      body.classList.toggle('narrow-sides', side < 176 || short);
      body.classList.toggle('short-play', short);
      body.classList.toggle('short-score', w - side*2 < 310);
      $('thumbs').dataset.rows = rows;
      $('thumbs').classList.remove('compact');
      $('pitch').classList.remove('tight');
      flag($('thumbs'), 'hidden', keys.midi);
      onFrame();
      return;
    }
    body.classList.remove('narrow-sides', 'short-play', 'short-score');
    body.style.removeProperty('--side');
    delete $('thumbs').dataset.rows;
    const required = Math.min(68, Math.max(32, innerWidth*.06)) +
      Math.min(116, Math.max(88, innerWidth*.12)) + 4;
    const compact = h < 176;
    $('pitch').classList.toggle('tight', h < 165);
    $('thumbs').classList.toggle('compact', compact);
    flag($('thumbs'), 'hidden', !$('keyboard').hidden || !matchMedia('(any-pointer: coarse)').matches ||
      h < 132 || h > 425 || scene.portrait || w/2 - 770*scene.fit < (compact ? 168 : required));
    onFrame();
  }

  function init() {
    scene = SkyGlass.renderer(garden.querySelector('canvas'), image);
    player = SkyPlayer.player($('engine'), ready => {
      if (!ready) {
        $('partners').close();
        hushPartner();
      }
      setMode(ready);
    });
    setMode(false);
    recorder = SkyRecorder.attach(music);
    const available = () => diving ? 0 : maxVoices - fingers.size;
    keys = SkyKeys.attach(keyNote, releaseKey, available);
    midi = SkyMidi.attach(keyNote, releaseKey, available, wake, moveWheels, connected => {
      if (keys.midi === connected) return;
      keys.setMidi(connected);
      resize();
    });
    SkyScale.attach(music, applyScale);
    setupDuet();
    buildKeys();
    // Return to playing after choosing the loop settings with a mouse.
    // Leave native arrow-key navigation intact for keyboard users. A menu
    // closed without a change keeps focus, so the next playing key takes it.
    // While it is open it can also swallow the release of a held key.
    for (const select of [$('tempo'), $('beats')]) {
      let clicked = false, mouse = false;
      select.addEventListener('pointerdown', () => { clicked = mouse = true; keys.letUp(); });
      select.addEventListener('blur', () => mouse = false);
      select.addEventListener('keydown', e => {
        clicked = false;
        if (mouse && e.key.length === 1) select.blur();
      });
      select.addEventListener('change', () => { if (clicked) select.blur(); });
    }
    $('forget').onclick = () => {
      hushPartner();
      memory = [];
      replies = [];
      exchanges = 0;
      caution = 0;
      player.forget();
      onFrame();
    };
    for (let i = 0; i < 15; i++) $('pitch').appendChild(document.createElement('span'));
    labelKeys();
    resize();
    garden.addEventListener('pointerdown', down);
    garden.addEventListener('pointermove', e => move(e));
    garden.addEventListener('pointerup', e => up(e, false));
    for (const name of ['pointercancel', 'lostpointercapture']) {
      garden.addEventListener(name, e => up(e, true));
    }
    garden.addEventListener('contextmenu', e => e.preventDefault());
    // Enter passes the turn after a click too. Drop the clicked button's
    // focus before it can open a dialog, which would hand the focus back.
    document.addEventListener('click', e => {
      if (e.detail) e.target.closest(':is(header, main, footer, #band, #keyboard) button')?.blur();
    }, true);
    // A tablet may grant audio on the native touchend or click but not
    // the initial pointerdown. Retry the same context without a new note.
    for (const el of [garden, $('thumbs'), $('keyboard')]) {
      for (const event of ['touchend', 'click']) el.addEventListener(event, () => wake(true), {passive: true});
      // Selected text must not be dragged away in the middle of a slide.
      el.addEventListener('dragstart', e => e.preventDefault());
    }
    // Assistive technologies may activate the button without pointer events.
    garden.addEventListener('click', e => {
      if (e.detail !== 0) return;
      if (diving) dive(false);
      else { keyNote('activate', 0); releaseKey('activate'); }
    });
    $('turn').onclick = turn;
    $('dive').onclick = () => dive(!diving);
    $('loop').onclick = toggleLoop;
    $('play').onclick = replay;
    $('pass').onclick = pass;
    $('beats').onchange = $('tempo').onchange = () => {
      if (loop && loop.origin === null) loop = newLoop();
      onFrame();
    };
    $('clear').onclick = () => {
      stop(true);
      loop = newLoop();
      onFrame();
    };
    $('click').onclick = () => { click = !click; wake(); onFrame(); };
    $('count').onclick = () => { wake(); loop.start(performance.now(), 4); onFrame(); };
    $('layer').onclick = () => {
      layer = !layer;
      if (layer) hushPartner();
      onFrame();
    };
    $('sound').hidden = !music.supported;
    $('sound').onclick = toggleSound;
    $('sound-check').hidden = !music.supported;
    $('test-sound').onclick = $('retry-sound').onclick = () => testSound();
    $('switch-output').onclick = () => testSound(!music.media);
    $('help').onclick = () => {
      player.describe();
      describeSound();
      guide.showModal();
      guide.scrollTop = 0;
    };
    $('dismiss').onclick = () => guide.close();
    // Close on a press outside, but not when selecting text ends out there.
    for (const dialog of [guide,$('partners'),$('tuning'),$('midi-settings')]) {
      const outside = e => {
        const r = dialog.getBoundingClientRect();
        return e.target === dialog && (e.clientX < r.left || e.clientX > r.right ||
            e.clientY < r.top || e.clientY > r.bottom);
      };
      let began = false;
      dialog.addEventListener('pointerdown', e => began = outside(e));
      dialog.addEventListener('click', e => { if (began && outside(e)) dialog.close(); });
    }
    document.addEventListener('keydown', keydown);
    document.addEventListener('keyup', keys.up);
    window.addEventListener('resize', resize);
    phone.addEventListener('change', resize);
    new ResizeObserver(resize).observe(garden);
    window.addEventListener('blur', () => { midi.clear(); letGo(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = null;
        recorder.finish(false);
        stop();
        dive(false);
        music.rest();
      } else {
        resize();
      }
    });
    document.body.classList.add('ready');
  }

  if (image.complete && image.naturalWidth) init();
  else image.addEventListener('load', init, {once: true});
})();
