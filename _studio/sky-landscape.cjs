// Keep the playing surface at full height on phones. Include short viewports
// with browser controls expanded and simulate cutouts on either side.
'use strict';
const assert = require('node:assert/strict');
const pw = require('playwright');
const engine = process.env.SKY_ENGINE || 'chromium';
const base = process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/';
const sizes = [
  [792, 260],
  [568, 207],
  [568, 320],
  [640, 280],
  [667, 375],
  [736, 414],
  [812, 320, 44, 44, 21],
  [844, 290, 48, 48, 21],
  [844, 390, 48, 48, 21],
  [852, 303, 0, 60, 21],
  [852, 303, 60, 0, 21],
  [932, 430, 59, 59, 21],
];
async function check(browser) {
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    viewport: {width: 390, height: 844},
  });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(8000);
  await p.addInitScript(() => {
    window.notes = [];
    const ramp = AudioParam.prototype.exponentialRampToValueAtTime;
    AudioParam.prototype.exponentialRampToValueAtTime = function (hz, at) {
      if (hz > 1) window.notes.push({at, key: Math.round(69 + 12 * Math.log2(hz / 440))});
      return ramp.call(this, hz, at);
    };
  });
  await p.goto(new URL('sky/', base).href);
  await p.waitForSelector('body.ready #engine[data-state=ready]');
  await p.evaluate(() => document.fonts.ready);
  const rotate = async ([width, height, left = 0, right = 0, bottom = 0]) => {
    await p.setViewportSize({width, height});
    await p.evaluate(
      async ({left, right, bottom}) => {
        document.body.style.padding = '0 ' + right + 'px ' + bottom + 'px ' + left + 'px';
        await new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        );
      },
      {left, right, bottom}
    );
  };
  async function inspect(size) {
    const [, height, left = 0, right = 0, bottom = 0] = size;
    const result = await p.evaluate(
      ({left, right, bottom}) => {
        const surface = document.querySelector('#garden');
        const bounds = surface.getBoundingClientRect();
        const targets = [
          ...document.querySelectorAll(
            'header button,header a,header select,#thumbs button,#band button,#band select,footer button'
          ),
        ].filter(el => el.offsetHeight > 0);
        const failures = [];
        for (const el of targets) {
          const r = el.getBoundingClientRect();
          const id = el.id || el.className || el.textContent;
          if (
            r.width < 43.9 ||
            r.height < 43.9 ||
            r.left < left - 0.5 ||
            r.top < -0.5 ||
            r.right > innerWidth - right + 0.5 ||
            r.bottom > innerHeight - bottom + 0.5
          )
            failures.push('bounds ' + id);
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (!el.contains(hit)) failures.push('covered ' + id);
          for (const other of targets) {
            if (other === el) continue;
            const b = other.getBoundingClientRect();
            if (
              Math.min(r.right, b.right) - Math.max(r.x, b.x) > 1 &&
              Math.min(r.bottom, b.bottom) - Math.max(r.y, b.y) > 1
            )
              failures.push('overlap ' + id + ' ' + (other.id || other.textContent));
          }
        }
        for (let i = 0; i < 15; i++) {
          const hit = document.elementFromPoint(
            bounds.x + bounds.width / 2,
            ((i + 0.5) * bounds.height) / 15
          );
          if (!surface.contains(hit)) failures.push('blocked pitch ' + i);
        }
        return {height: bounds.height, keys: targets.filter(el => el.closest('#thumbs')).length, failures};
      },
      {left, right, bottom}
    );
    assert.deepEqual(
      result,
      {height: height - bottom, keys: 16, failures: []},
      size.join('×') + ' ' + JSON.stringify(result)
    );
  }
  const tap = id => p.tap('#' + id);
  await tap('duet');
  await tap('solo');
  for (const loop of [false, true]) {
    if (loop) await tap('loop');
    for (const size of sizes) {
      await rotate(size);
      await inspect(size);
    }
  }
  assert.equal(await p.evaluate(() => window.notes.length), 0);
  await tap('help');
  await p.waitForSelector('#guide[open] .guide-back');
  await tap('dismiss');
  await tap('loop');
  await rotate(sizes[0]);
  for (let i = 0; i < 15; i++) await p.touchscreen.tap(396, Math.round(((i + 0.5) * 260) / 15));
  assert.deepEqual(
    await p.evaluate(() => window.notes.filter((_, i) => i % 3 === 0).map(n => n.key)),
    [79, 76, 74, 72, 69, 67, 64, 62, 60, 57, 55, 52, 50, 48, 45]
  );
  await tap('play');
  await tap('loop');
  await p.selectOption('#tempo', '120');
  await p.selectOption('#beats', '4');
  await p.evaluate(() => {
    window.notes = [];
  });
  await tap('low .root');
  await p.waitForSelector('#clock:visible');
  await inspect(sizes[0]);
  await rotate([390, 844]);
  assert.equal(await p.isVisible('#thumbs button'), false);
  assert.equal(await p.evaluate(() => document.body.classList.contains('side-play')), false);
  await rotate(sizes[8]);
  await inspect(sizes[8]);
  await p.waitForSelector('#layer:enabled');
  assert.equal(await p.textContent('#period'), '2.00 s loop');
  assert.equal(await p.isDisabled('#tempo'), true);
  const notes = await p.evaluate(() => window.notes.filter((_, i) => i % 3 === 0));
  assert.deepEqual(
    notes.slice(0, 2).map(n => n.key),
    [62, 62]
  );
  assert(Math.abs(notes[1].at - notes[0].at - 2) < 0.15);
  await tap('layer');
  await tap('high .root');
  await tap('layer');
  await tap('play');
  assert.deepEqual(errors, []);
  console.log(
    engine,
    sizes.length,
    'landscapes × free and loop, 16 thumb targets, all 15 pitches, rotation and loop timing passed'
  );
}
(async () => {
  const b = await pw[engine].launch(
    engine === 'chromium'
      ? {
          executablePath: process.env.CHROMIUM_PATH,
          args: ['--disable-audio-output', '--disable-background-networking'],
        }
      : {}
  );
  try {
    await check(b);
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
