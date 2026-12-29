(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const worlds = [...$('worlds').querySelectorAll('article')];
  const count = worlds.length;
  const two = n => String(n).padStart(2, '0');
  const icons = {
    orrery: '<circle cx="24" cy="24" r="12"/><ellipse cx="24" cy="24" rx="23" ry="6" transform="rotate(-31 24 24)"/><path d="M24 3v5m0 32v5M3 24h5m32 0h5M9 9l4 4m22 22 4 4"/><circle cx="37" cy="8" r="2"/>',
    undertow: '<path d="M23 26c2-1 2-3 0-4-4-2-7 4-4 7 5 6 14 1 13-6C31 12 17 10 11 19S8 40 23 42C41 44 48 23 37 11 24-3 0 7 5 28"/><path d="m32 22 10-2M29 16l4-8m-12 6-1-8m-6 11-6-5m1 10-4-1m8 17 6-9m6 13-1-11m13 6-7-8"/>',
    estuary: '<path d="M5 24a19 19 0 0 1 38 0Q24 15 5 24Zm9-3Q15 8 24 5q9 3 10 16M24 5v14M11 22c-4 8 7 9 1 16m7-18c-8 12 8 14 0 24m10-24c6 10-5 13 0 20m7-18c-5 5 8 11 2 15M24 19c-3 10 4 12 0 18"/>',
    umbra: '<path d="m24 3 18 10v21L24 45 6 34V13L24 3zm0 21L6 13m18 11 18-11M24 24v21M6 34l18-10 18 10M15 8l18 11v21M15 40V19L33 8"/>',
    aftergrowth: '<path d="M24 44V17m0 14L9 20m15 16 15-13M24 24 15 12m9 12 8-13M13 23l-1-8m5 11-11-1m27 3 1-11m-4 14 11-2M24 18V8m-5 9-7-5m19 2 6-4M24 39l-9 3m9-3 9 3"/><circle cx="24" cy="6" r="2"/><circle cx="8" cy="18" r="2"/><circle cx="40" cy="21" r="2"/><circle cx="15" cy="9" r="2"/><circle cx="33" cy="9" r="2"/>',
    murmur: '<path d="M3 12q12 0 16 10Q22 9 38 7M20 28q9-1 14 5 2-9 12-12M5 35q6-1 10 5 3-7 10-8"/>',
    sky: '<circle cx="24" cy="24" r="5"/><ellipse cx="24" cy="24" rx="6" ry="21"/><ellipse cx="24" cy="24" rx="6" ry="21" transform="rotate(45 24 24)"/><ellipse cx="24" cy="24" rx="6" ry="21" transform="rotate(90 24 24)"/><ellipse cx="24" cy="24" rx="6" ry="21" transform="rotate(135 24 24)"/>',
    hotel: '<path d="M4 42h40M9 42V21a15 15 0 0 1 30 0v21M14 42V21a10 10 0 0 1 20 0v21M22 42V28a4 4 0 1 1 4 0v14M24 6V2M7 7l5 5M41 7l-5 5M5 21h9m20 0h9"/>'
  };
  const arrow = '<svg class="arrow" viewBox="0 0 32 22" aria-hidden="true"><path d="M1 11h29M21 2l9 9-9 9"/></svg>';
  const sound = $('sound');
  const directory = $('index');
  const tabs = [];
  const name = page => page.querySelector('h2').textContent.trim();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0, pending, settling = 0, audio, volume, nextNote, counter = 0, audioOn = false;
  worlds.forEach((page, i) => {
    const heading = page.querySelector('h2');
    const sigil = '<svg class="sigil" aria-hidden="true" viewBox="0 0 48 48">' + (icons[page.id] || '<circle cx="24" cy="24" r="15"/>') + '</svg>';
    const link = page.querySelector('a.enter');
    const number = two(i + 1);
    const hue = page.dataset.accent || '#f6d69a';
    const label = name(page);
    page.style.setProperty('--accent', hue);
    heading.insertAdjacentHTML('beforebegin', '<div class="eyebrow"><span>' + number + ' <i>/</i> <i>' + two(count) + '</i></span><b>' + page.dataset.kind + '</b></div>');
    link.setAttribute('aria-label', 'Enter ' + label);
    link.insertAdjacentHTML('beforeend', arrow);
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'tab';
    tab.setAttribute('aria-label', 'Preview ' + label);
    tab.setAttribute('aria-controls', page.id);
    tab.title = label;
    tab.innerHTML = sigil + '<span class="tab-label"></span>';
    tab.lastElementChild.textContent = label;
    tab.addEventListener('click', () => select(i));
    tabs.push(tab);
    $('tabs').append(tab);
    const a = document.createElement('a');
    a.href = link.getAttribute('href');
    a.style.setProperty('--accent', hue);
    a.innerHTML = sigil + '<span></span>' + arrow;
    a.querySelector('span').textContent = label;
    a.addEventListener('click', () => {
      directory.close();
      select(i);
      remember();
    });
    $('all').append(a);
  });
  const shelf = $('tabs');
  if (count > 7) shelf.classList.add('many');
  // The catalog can outgrow the viewport. A direct link, a return from a site
  // and a resize should all reveal the current tab without scrolling the page.
  function revealTab() {
    if (shelf.scrollWidth <= shelf.clientWidth) return;
    const bar = shelf.getBoundingClientRect();
    const tab = tabs[current].getBoundingClientRect();
    shelf.scrollLeft += tab.left - bar.left + (tab.width - bar.width) / 2;
  }
  // Safari refuses rapid address changes after the first hundred, as when an
  // arrow key is held down. Write only the world where the selection settles.
  function remember() {
    clearTimeout(settling);
    settling = 0;
    try { history.replaceState(null, '', '#' + worlds[current].id); } catch {}
  }
  document.addEventListener('click', e => { if (settling && e.target.closest('a')) remember(); }, true);
  const readHash = () => Math.max(0, worlds.findIndex(page => page.id === location.hash.slice(1)));
  function select(i, write = true) {
    current = (i + count) % count;
    const next = worlds[current];
    for (let j = 0; j < count; j++) {
      const on = current === j;
      worlds[j].classList.toggle('active', on);
      worlds[j].inert = !on;
      worlds[j].setAttribute('aria-hidden', String(!on));
      tabs[j].setAttribute('aria-pressed', String(on));
    }
    document.documentElement.style.setProperty('--accent', next.dataset.accent || '#f6d69a');
    if (write) {
      clearTimeout(settling);
      settling = setTimeout(remember, 120);
      $('announce').textContent = (current + 1) + ' of ' + count + '. ' + name(next) + '. ' + next.querySelector('p').textContent;
      if (audioOn) chime(true);
    }
    if (count > 7) revealTab();
  }
  document.body.classList.add('ready');
  select(readHash(), false);
  window.addEventListener('hashchange', () => select(readHash(), false));
  if (count > 7) window.addEventListener('resize',revealTab);
  $('next').onclick = () => select(current + 1);
  $('previous').onclick = () => select(current - 1);
  $('directory').onclick = () => directory.showModal();
  $('close').onclick = () => directory.close();
  // The empty end of a tall panel has the same target as the backdrop, so go by position.
  let outside = false;
  directory.addEventListener('pointerdown', e => {
    const panel = directory.getBoundingClientRect();
    outside = e.clientX < panel.left || e.clientX > panel.right || e.clientY < panel.top || e.clientY > panel.bottom;
  });
  directory.addEventListener('click', e => { if (outside && e.target === directory) directory.close(); });
  document.addEventListener('keydown', e => {
    if (directory.open || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const onTabs = tabs.includes(document.activeElement);
      const onLink = document.activeElement.matches('.enter');
      select(e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : current + (e.key === 'ArrowRight' ? 1 : -1));
      if (onTabs) tabs[current].focus({preventScroll:true});
      if (onLink) worlds[current].querySelector('a').focus({preventScroll:true});
    }
    if (e.key === 'Enter' && document.activeElement === document.body) worlds[current].querySelector('a').click();
  });
  const touch = $('worlds');
  touch.addEventListener('pointerdown', e => {
    // A mouse dragged across the words selects them.
    const words = e.pointerType === 'mouse' && e.target.closest('h2,p,.eyebrow');
    pending = e.isPrimary && !words ? {x:e.clientX, y:e.clientY, id:e.pointerId} : null;
  });
  touch.addEventListener('pointercancel', () => pending = null);
  touch.addEventListener('pointerup', e => {
    if (!pending || pending.id !== e.pointerId) return;
    const dx = e.clientX - pending.x, dy = e.clientY - pending.y;
    pending = null;
    if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.4) && !e.target.closest('a')) select(current - Math.sign(dx));
  });
  // Once the page is enlarged, a drag moves the view.
  const lens = window.visualViewport;
  if (lens) lens.addEventListener('resize', () => { touch.style.touchAction = lens.scale > 1.01 ? 'auto' : ''; });

  // The ambience is made entirely from slow beating partials. No audio is opened before a gesture.
  function chime(first) {
    clearTimeout(nextNote);
    if (!audioOn || document.hidden) return;
    const tone = Number(worlds[current].dataset.tone) || 110;
    if (first) counter = 0;
    const ratio = [1, 1.5, 2.25, 2, 1.125, 1.5, 2.5][counter++ % 7];
    [1,1.003,2,3].forEach((r, k) => {
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = tone * ratio * r;
      const t = audio.currentTime + k * .07;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime([.078,.052,.026,.012][k], t + (first ? .35 : 1.7));
      gain.gain.exponentialRampToValueAtTime(.0001,t + 10);
      osc.connect(gain).connect(volume);
      osc.start(t);
      osc.stop(t + 10.1);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    });
    nextNote = setTimeout(() => chime(false), [3880,2520,3210][counter % 3]);
  }
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) sound.hidden = true;
  sound.setAttribute('aria-label','Sound off');
  sound.onclick = async () => {
    if (!audio) {
      audio = new Audio();
      volume = audio.createGain();
      volume.gain.value = 0;
      volume.connect(audio.destination);
    }
    await audio.resume();
    audioOn = !audioOn;
    volume.gain.setTargetAtTime(audioOn ? .6 : 0, audio.currentTime, .055);
    sound.setAttribute('aria-pressed',String(audioOn));
    const label = audioOn ? 'Sound on' : 'Sound off';
    sound.querySelector('span').textContent = label;
    sound.setAttribute('aria-label',label);
    chime(true);
  };
  function quiet() {
    clearTimeout(nextNote);
    if (audio && audio.state === 'running') audio.suspend();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) quiet();
    else if (audioOn) audio.resume().then(() => chime(true));
  });
  window.addEventListener('pagehide',quiet);

  // Fresh flecks of light across the plate, with a small constellation around the pointer.
  const canvas = $('stars'), c = canvas.getContext('2d');
  if (!c) return;
  let w, h, pts, frame, cursor = null, last = 0;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1,2);
    w = touch.clientWidth; h = touch.clientHeight;
    canvas.width = w*dpr; canvas.height = h*dpr;
    canvas.style.width = w+'px'; canvas.style.height = h+'px';
    c.setTransform(dpr,0,0,dpr,0,0);
    pts = Array.from({length:Math.min(260,Math.round(w*h/5600))}, () => ({
      x: Math.random()*w, y: Math.random()*h*.83, r: .25+Math.random()**3*1.1, seed: Math.random()*100
    }));
  }
  function paint(t) {
    frame = null;
    if (reduced.matches || document.hidden) return;
    frame = requestAnimationFrame(paint);
    if (t - last < 32) return;
    last = t;
    c.clearRect(0,0,w,h);
    c.fillStyle = '#fff0bf'; c.strokeStyle = '#ffda91'; c.lineWidth = .65;
    const mx = cursor && cursor.x, my = cursor && cursor.y;
    for (const p of pts) {
      const distance = cursor ? Math.hypot(p.x-mx,p.y-my) : Infinity;
      const near = Math.max(0,1-distance/124);
      const x = p.x + Math.sin(t*.00033+p.seed)*3;
      const y = p.y + Math.sin(t*.00025+p.seed)*6;
      if (near) {
        c.globalAlpha = .5*near;
        c.beginPath(); c.moveTo(x,y); c.lineTo(mx,my); c.stroke();
      }
      c.globalAlpha = Math.min(1,.27+.25*Math.sin(t*.0011+p.seed)+near);
      c.beginPath(); c.arc(x,y,p.r+1.6*near,0,Math.PI*2); c.fill();
    }
  }
  function start() {
    cancelAnimationFrame(frame); resize();
    if (!reduced.matches && !document.hidden) frame=requestAnimationFrame(paint);
  }
  window.addEventListener('resize',start);
  document.addEventListener('visibilitychange',start);
  reduced.addEventListener('change',start);
  touch.addEventListener('pointermove',e => {
    if (e.pointerType === 'mouse') cursor = {x:e.clientX,y:e.clientY};
  });
  touch.addEventListener('pointerleave',()=>cursor=null);
  start();
})();
