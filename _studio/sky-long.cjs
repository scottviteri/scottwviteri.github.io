// End-to-end tests with disposable browser profiles. No network beyond
// the selected garden. The optional model is ~269 MB per cold run.
'use strict';
const pw = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const root = new URL(process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/');
const engine = process.env.SKY_ENGINE || 'chromium';
const log = (...x) => console.log('Sky', engine, ...x);
const media = process.env.SKY_EVIDENCE;
async function verify(browser) {
  const ctx = await browser.newContext({
    viewport: {width: 390, height: 844},
    isMobile: true,
    hasTouch: true,
    acceptDownloads: true,
    reducedMotion: 'reduce',
  });
  const errors = [],
    requests = [];
  ctx.on('request', r => requests.push(r.url()));
  await ctx.addInitScript(() => {
    const real = window.Worker;
    window.sends = [];
    window.received = [];
    window.Worker = class extends real {
      constructor(path, ...rest) {
        if (path.startsWith('large/') && window.blockModel) throw Error('Simulated missing worker');
        super(path, ...rest);
        this.large = path.startsWith('large/');
        if (this.large) this.addEventListener('message', e => window.received.push(e.data));
      }
      postMessage(data, ...args) {
        window.sends.push({large: this.large, data});
        if (this.large && window.slowModel && data.input) return;
        return super.postMessage(data, ...args);
      }
    };
    Math.random = () => 0.237947;
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 220));
  });
  p.setDefaultTimeout(12000);
  const image = async label => {
    // Playwright injects an inline stylesheet on WebKit screenshots.
    // Keep the CSP checks intact and take visual evidence separately there.
    if (media && engine === 'chromium')
      await p.screenshot({path: media + '/' + engine + '-' + label + '.png'});
  };
  const ready = () => p.waitForSelector('body.ready');
  const state = () => p.getAttribute('#engine','data-state');
  const tap = selector => p.tap(selector);
  const count = () =>
    p.evaluate(() => +document.querySelector('#memory-count').textContent.split(' ')[0].replace(',', ''));
  const heard = text =>
    p.waitForFunction(value => document.getElementById('hint').textContent.includes(value), text);
  const large = () => p.waitForFunction(() => document.getElementById('engine').dataset.last === 'musicar');
  const weights = () => requests.filter(url => url.includes('/large/notes-')).length;
  const open = async () => {
    await tap('#engine');
    await p.waitForSelector('#download[open]');
  };
  const start = async (restore = false) => {
    const then = Date.now();
    if (!restore) await tap('#load-model');
    await p.waitForFunction(
      () => ['ready', 'error'].includes(document.querySelector('#engine').dataset.state),
      undefined,
      {timeout: 180000}
    );
    assert.equal(
      await state(),
      'ready',
      JSON.stringify(await p.evaluate(() => received.slice(-2)))
    );
    await p.waitForFunction(() => Number(document.querySelector('#engine').dataset.pending) === 0);
    const model = await p.evaluate(() => window.received.filter(x => x.ready).at(-1));
    log('loaded', Date.now() - then, 'ms', model);
    return model;
  };
  try {
    await p.goto(new URL('sky/', root).href);
    await ready();
    assert.equal(await state(), 'idle');
    await open();
    await image('choice');
    await p.keyboard.press('i');
    assert.equal(await count(), 0);
    await tap('#cancel-model');
    assert.equal(await state(), 'idle');
    assert(!requests.some(u => u.includes('/sky/large/')));
    await p.evaluate(() => {
      window.blockModel = true;
    });
    await open();
    await tap('#load-model');
    assert.equal(await state(), 'error');
    assert.equal(await p.getAttribute('#duet','data-mode'), 'solo');
    await p.evaluate(() => {
      window.blockModel = false;
    });
    await open();
    if (root.hostname === '127.0.0.1') {
      await tap('#load-model');
      await tap('#hide-model');
      await tap('#duet');
      await tap('#cancel-model');
      assert.equal(await state(), 'idle');
      await open();
      await tap('#cancel-model');
    } else await tap('#cancel-model');
    await tap('#duet');
    await p.waitForSelector('#download[open]');
    await tap('#cancel-model');
    await tap('#garden');
    await p.waitForTimeout(120);
    await tap('#garden');
    await tap('#play');
    assert.equal(await count(), 2);
    await tap('#scale');
    await p.selectOption('#root', '0');
    await p.selectOption('#pattern', 'major');
    await tap('#apply-scale');
    await open();
    const initial = await start();
    await tap('#duet');
    await p.selectOption('#harmony', 'chords');
    await tap('input[value=me] + span');
    await tap('#start-duet');
    await heard('Your turn');
    assert.equal(await p.getAttribute('#engine', 'data-context'), '2');
    assert((await p.evaluate(() => received.filter(x => x.percent >= 0).length)) > 3);
    await tap('#record');
    await p.waitForSelector('#record[aria-pressed=true]');
    const box = await p.locator('#garden').boundingBox();
    for (const y of [0.62, 0.51, 0.45, 0.37]) {
      await p.touchscreen.tap(box.x + box.width * 0.47, box.y + box.height * y);
      await p.waitForTimeout(220);
    }
    await heard('answers');
    await large();
    const input = await p.evaluate(() => sends.filter(s => s.large && s.data.input).at(-1).data.input);
    assert.deepEqual(input.keys, [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72]);
    assert.equal(input.scaleSize, 7);
    assert.equal(input.response, 'continue');
    assert.equal(input.listen, true);
    const forecast = await p.evaluate(() => {
      const {id} = sends.filter(s => s.large && s.data.input).at(-1).data;
      return received.find(x => x.id === id && x.forecast !== undefined)?.forecast;
    });
    assert(forecast > 0 && forecast <= 10220 && forecast % 20 === 0);
    log('MusicAr-L next-onset forecast', forecast, 'ms');
    await p.waitForTimeout(210);
    await image('first-answer');
    await heard('Your turn');
    const first = await p.evaluate(() => received.filter(x => x.done).at(-1));
    assert.equal(first.context, 6);
    assert.equal(input.harmony, 'chords');
    assert.equal(new Set(first.notes.filter(n => n.offset === 0).map(n => n.pitch)).size, 3);
    assert.equal(await count(), 6 + first.notes.length);
    assert(first.notes.length >= 2);
    await tap('#record');
    await p.waitForSelector('#library[open] #save[href]');
    const [download] = await Promise.all([p.waitForEvent('download'), p.click('#save')]);
    const bytes = await fs.readFile(await download.path());
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    const rate = bytes.readUInt32LE(24);
    const peak = (t, u) => {
      let x = 0;
      for (
        let n = 44 + Math.floor(t * rate) * 4;
        n < Math.min(bytes.length, 44 + Math.floor(u * rate) * 4);
        n += 2
      )
        x = Math.max(x, Math.abs(bytes.readInt16LE(n)));
      return x;
    };
    assert(peak(0.1, 0.8) > 500 && peak(2.2, Infinity) > 500);
    if (media) await fs.writeFile(media + '/' + engine + '-musicar.wav', bytes);
    log(
      'recorded first answer',
      first.notes.map(n => n.pitch),
      bytes.length,
      'bytes'
    );
    await tap('#close-library');
    await tap('#garden');
    await heard('leads');
    await p.waitForTimeout(100);
    // A streamed reply can already be playing while later notes are
    // being predicted. Inspect this turn's draft before interrupting it.
    const second = await p.evaluate(() => {
      const id = sends.filter(s => s.large && s.data.input).at(-1).data.id;
      return received.filter(x => x.id === id && x.notes).at(-1);
    });
    assert.equal(second.context, 6 + first.notes.length + 1);
    await tap('#garden');
    await tap('#play');
    const interrupted = await count();
    assert(interrupted < second.context + second.notes.length + 1, 'unplayed future entered session');
    await p.waitForTimeout(480);
    assert.equal(await count(), interrupted);
    log('interrupt retained', interrupted, 'notes');
    await tap('#help');
    await image('memory');
    assert.match(await p.textContent('#last-partner'), /MusicAr-L/);
    await tap('#forget');
    await p.waitForSelector('#engine[data-context="0"]', {state: 'attached'});
    assert.equal(await count(), 0);
    assert.equal(await p.textContent('#total'), '1');
    await tap('#dismiss');
    await tap('#duet');
    await tap('#invite');
    await heard('leads');
    await large();
    assert.equal((await p.evaluate(() => received.filter(x => x.done).at(-1))).context, 0);
    await tap('#play');
    await p.evaluate(() => {
      window.slowModel = true;
    });
    await tap('#duet');
    await tap('#invite');
    const beforeMiss = await count();
    await p.waitForFunction(() => document.querySelector('#model-notice').textContent.includes('missed'));
    assert.equal(await count(), beforeMiss);
    assert.equal(await p.getAttribute('#engine', 'data-last'), 'musicar');
    await p.evaluate(() => {
      window.slowModel = false;
    });
    await p.setViewportSize({width: 844, height: 390});
    await p.waitForSelector('#thumbs button:visible');
    await tap('#loop');
    await p.selectOption('#tempo', '120');
    await p.selectOption('#beats', '4');
    const before = await count();
    await tap('#low .root');
    await heard('leads');
    await large();
    await image('loop');
    await heard('Your turn');
    const loop = await p.evaluate(() => received.filter(x => x.done).at(-1));
    assert.equal(loop.context, before + 1);
    assert.equal(
      await count(),
      before + 1 + loop.notes.length,
      'backing repeats should not evict live notes'
    );
    assert(loop.notes.every(n => n.offset % 125 === 0 && n.offset + n.duration <= 900));
    await tap('#high .root');
    await tap('#help');
    await tap('#forget');
    assert.equal(await count(), 0);
    await tap('#dismiss');
    await p.waitForSelector('#band');
    await tap('#play');
    log('manual invite, silent missed turn, grid, loop memory, forget passed');
    // A physical keyboard on a tablet can play notes outside C major.
    // Verify the actual model tokens, allowed replies and first gold chord.
    await p.setViewportSize({width: 1180, height: 820});
    if (!(await p.isVisible('#keyboard'))) await tap('#keys-toggle');
    await p.waitForSelector('#keyboard:visible');
    await p.evaluate(() => {
      window.lit = [];
      new MutationObserver(() => {
        const names = [...new Set([...document.querySelectorAll('#piano .flower span')].map(x=>x.textContent))];
        if (names.length) lit.push(names.sort());
      }).observe(document.querySelector('#piano'), {subtree:true, attributes:true, attributeFilter:['class']});
    });
    for (const key of ['2','3','5','6']) {
      await p.keyboard.press(key, {delay: 70});
      await p.waitForTimeout(115);
    }
    await p.waitForFunction(() => lit.length > 0);
    await large();
    await heard('Your turn');
    const piano = await p.evaluate(() => {
      const {input,id} = sends.filter(s => s.large && s.data.input).at(-1).data;
      const phrase = received.filter(x => x.id === id && x.notes).at(-1).notes;
      const sync = sends.filter(s => s.large && s.data.sync).map(s => s.data.sync);
      const keys = [];
      for (const {from, notes} of sync) {
        if (!from) keys.length = 0;
        keys.splice(from, keys.length, ...notes.map(n => n[0]));
      }
      return {input, phrase, lit, keys};
    });
    const notes = [61,63,66,68];
    const pitches = piano.phrase.map(n => n.key);
    assert.deepEqual(piano.input.history.map(n => n.key), notes);
    assert.deepEqual(piano.input.piano, Array.from({length:35}, (_,i) => i + 45));
    assert(pitches.every(k => piano.input.piano.includes(k)));
    const chord = piano.phrase.filter(n => !n.offset).map(n => require('../sky/piano.js').name(n.key));
    assert.equal(chord.length, 3);
    assert.deepEqual(piano.lit[0], chord.sort());
    assert.deepEqual(piano.keys, notes.concat(pitches));
    log('exact chromatic inputs, MusicAr-L chord lights and sounded history passed', pitches);
    await tap('#help');
    await tap('#forget');
    await tap('#dismiss');
    await p.setViewportSize({width: 844, height: 390});
    if (initial.saved) {
      const n = weights();
      await p.reload();
      const saved = await start(true);
      assert.equal(saved.cached, 268754840);
      assert.equal(weights(), n, 'weight request on warm cache');
      // A damaged saved file must not trigger a background download.
      await p.evaluate(async () => {
        const name = (await caches.keys()).find(k => k.startsWith('sky-musicar-'));
        const cache = await caches.open(name);
        const [part] = await cache.keys();
        await cache.put(part, new Response('partial'));
      });
      await p.reload();
      await p.waitForSelector('#engine[data-state=error]');
      assert.equal(weights(), n, 'unprompted repair download');
      assert.equal(await p.getAttribute('#duet','data-mode'), 'solo');
      await tap('#garden');
      assert.equal(await count(), 1);
      await tap('#play');
      await open();
      const repaired = await start();
      assert.equal(weights(), n + 1);
      assert(repaired.cached > 200000000);
      await tap('#help');
      await tap('#remove-model');
      await p.waitForFunction(() => document.getElementById('remove-model').hidden);
      assert.equal(
        await p.evaluate(async () => (await caches.keys()).some(k => k.startsWith('sky-musicar-'))),
        false
      );
      await tap('#dismiss');
    }
    assert(!requests.some(url => /partner\.js|weights\.json|quartet\.js/.test(url)));
    const n = weights();
    await p.reload();
    await ready();
    assert.equal(await count(), 0);
    assert.equal(await state(), 'idle');
    assert.equal(weights(), n);
    await p.waitForFunction(() => document.getElementById('total').textContent === '1');
    assert.deepEqual(
      requests.filter(u => new URL(u).origin !== root.origin && !u.startsWith('blob:')),
      []
    );
    assert.deepEqual(errors, []);
    log('warm cache, reload, local recording and network checks passed');
  } catch (err) {
    await image('failed').catch(() => {});
    console.error(
      'errors',
      errors,
      await p
        .evaluate(() => [
          document.querySelector('#hint').textContent,
          document.querySelector('#engine').title,
          document.querySelector('#engine').dataset,
          document.querySelector('#memory-count').textContent,
          window.received.slice(-1),
        ])
        .catch(() => {})
    );
    throw err;
  } finally {
    await ctx.close();
  }
}
(async () => {
  const b = await pw[engine].launch(
    engine === 'chromium'
      ? {
          executablePath: process.env.CHROMIUM_PATH,
          args: ['--disable-audio-output', '--disable-background-networking'],
        }
      : {headless: true}
  );
  try {
    await verify(b);
  } finally {
    await b.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
