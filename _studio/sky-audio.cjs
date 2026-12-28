// Exercise the real Web Audio graph, WAV downloads, storage and worker in a
// disposable profile. Set SKY_ENGINE=webkit to run the same test in WebKit.
'use strict';
const pw = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const root = new URL(process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/');
const engine = process.env.SKY_ENGINE || 'chromium';
const log = (...x) => console.log('Sky', engine, ...x);

function parse(buffer) {
  const str = (i, n) => buffer.toString('ascii', i, i + n);
  assert.equal(str(0, 4), 'RIFF');
  assert.equal(buffer.readUInt32LE(4), buffer.length - 8);
  assert.equal(str(8, 8), 'WAVEfmt ');
  assert.equal(buffer.readUInt16LE(20), 1);
  assert.equal(buffer.readUInt16LE(22), 2);
  const rate = buffer.readUInt32LE(24);
  assert.ok(rate >= 22050 && rate <= 192000);
  assert.equal(buffer.readUInt32LE(28), rate * 4);
  assert.equal(buffer.readUInt16LE(32), 4);
  assert.equal(buffer.readUInt16LE(34), 16);
  assert.equal(str(36, 4), 'data');
  assert.equal(buffer.readUInt32LE(40), buffer.length - 44);
  const frames = (buffer.length - 44) / 4;
  assert.ok(Number.isInteger(frames) && frames > 0);
  const seconds = frames / rate;
  function peak(from = 0, to = seconds, channel = 0) {
    let max = 0;
    for (let i = Math.floor(from * rate); i < Math.min(frames, to * rate); i++)
      max = Math.max(max, Math.abs(buffer.readInt16LE(44 + i * 4 + channel * 2)));
    return max;
  }
  return {rate, seconds, peak};
}

async function verify(browser, fallback = false) {
  const errors = [];
  const ctx = await browser.newContext({
    viewport: {width: 390, height: 844},
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  });
  ctx.on('request', r => {
    if (/^https?:/.test(r.url()) && (new URL(r.url()).origin !== root.origin || r.method() !== 'GET'))
      errors.push('Unexpected request ' + r.method() + ' ' + r.url());
  });
  await ctx.addInitScript(fallback => {
    // No native share dialog or user-facing actions in these tests.
    Object.defineProperty(navigator, 'canShare', {value: ({files}) => files?.[0]?.type === 'audio/wav'});
    Object.defineProperty(navigator, 'share', {
      value: async ({files}) => {
        window.shared = files[0].size;
      },
    });
    if (navigator.mediaDevices)
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: () => {
          window.mic = true;
          throw Error('Microphone access');
        },
      });
    if (fallback) {
      for (const key of ['Worker', 'AudioWorkletNode', 'indexedDB'])
        Object.defineProperty(window, key, {value: undefined});
    } else {
      window.requests = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (packet, ...args) {
        if (packet?.input) window.requests.push(packet.input);
        return post.call(this, packet, ...args);
      };
    }
    window.attacks = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      window.attacks.push(when);
      return start.call(this, when);
    };
  }, fallback);
  const p = await ctx.newPage();
  p.setDefaultTimeout(9000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', r => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  const tap = s => p.tap(s);
  const hint = s => p.waitForFunction(text => document.querySelector('#hint').textContent.includes(text), s);
  const ready = async () => {
    if (!fallback) return require('./sky-load.cjs')(p);
    await p.waitForSelector('body.ready');
    await tap('#engine');
    await tap('#load-model');
    await p.waitForSelector('#engine[data-state=error]');
  };
  async function begin() {
    await tap('#record');
    await p.waitForSelector('#record[aria-pressed=true]');
    assert.equal(await p.getAttribute('#record', 'data-method'), fallback ? 'compatibility' : 'worklet');
  }
  async function download() {
    await p.waitForSelector('#library[open] #save[href]');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]);
    assert.match(d.suggestedFilename(), /^Garden-.*\.wav$/);
    assert.equal(await d.failure(), null);
    return fs.readFile(await d.path());
  }
  async function take(name) {
    await tap('#record');
    const bytes = await download(),
      wav = parse(bytes);
    if (process.env.SKY_EVIDENCE)
      await fs.writeFile(process.env.SKY_EVIDENCE + '/' + engine + '-' + name + '.wav', bytes);
    log(name, wav.rate + ' Hz', wav.seconds.toFixed(2) + ' s', 'peak', wav.peak());
    return {bytes, ...wav};
  }
  try {
    await p.goto(new URL('sky/', root).href);
    await ready();
    if (fallback) {
      await begin();
      await tap('#garden');
      await p.waitForTimeout(2600);
      assert.equal(await p.getAttribute('#engine', 'data-last'), null);
      assert.equal(await p.getAttribute('#duet','data-mode'), 'solo');
      const wav = await take('compatibility');
      assert.ok(wav.peak() > 500);
      assert.match(await p.textContent('#storage'), /only in this tab/);
      return;
    }
    // Audition, then count in an empty loop. Both are audible through
    // the monitor. Every sample in the recorded stereo file must be zero.
    await tap('#loop');
    await hint('First note starts the loop');
    assert.equal(await p.textContent('#period'), '5.00 s loop');
    await p.selectOption('#tempo', '120');
    await p.selectOption('#beats', '4');
    await p.waitForFunction(() => document.querySelector('#period').textContent === '2.00 s loop');
    assert.deepEqual(await p.evaluate(() => window.attacks), []);
    await begin();
    await tap('#scale');
    await p.selectOption('#pattern', 'major');
    await tap('#listen-scale');
    await p.waitForSelector('#notes .hearing');
    assert.equal(await p.evaluate(() => window.attacks.length), 8 * 3);
    await p.waitForTimeout(380);
    await tap('#cancel-scale');
    await hint('First note starts the loop');
    assert.equal(await p.textContent('#memory-count'), '0 notes in memory');
    await p.evaluate(() => {
      window.attacks = [];
    });
    await tap('#click');
    await tap('#count');
    await p.waitForFunction(() => window.attacks.length >= 2);
    const silent = await take('preview-and-click');
    assert.ok(silent.seconds > 0.25);
    assert.equal(silent.peak(), 0);
    assert.equal(silent.peak(0, silent.seconds, 1), 0);
    await tap('#close-library');
    await tap('#loop');

    // Capture a live call and the AI response with the monitor muted.
    await tap('#sound');
    await begin();
    await p.waitForTimeout(160);
    await tap('#garden');
    await p.waitForTimeout(200);
    await tap('#garden');
    await hint('leads');
    await hint('Your turn');
    await p.waitForTimeout(300);
    assert.equal(await p.getAttribute('#engine', 'data-last'), 'musicar');
    const duet = await take('duet');
    assert.ok(duet.seconds > 2);
    for (const side of [0, 1]) {
      assert.ok(duet.peak(0, 1, side) > 500, 'Live note missing');
      assert.ok(duet.peak(1.52, duet.seconds, side) > 500, 'Partner missing');
      assert.ok(duet.peak(0, duet.seconds, side) < 32767, 'Clipped samples');
    }
    assert.match(await p.textContent('#storage'), /Saved in this browser/);
    await p.waitForFunction(() => Number.isFinite(document.querySelector('#preview').duration));
    const dur = await p.evaluate(() => document.querySelector('#preview').duration);
    assert.ok(Math.abs(duet.seconds - dur) < 0.03);
    await p.evaluate(() => document.querySelector('#preview').play());
    await p.waitForFunction(() => document.querySelector('#preview').currentTime > 0.05);
    await tap('#share');
    assert.equal(await p.evaluate(() => window.shared), duet.bytes.length);
    await tap('#close-library');
    await p.reload();
    await ready();
    await p.waitForFunction(() => document.querySelector('#total').textContent === '2');
    await tap('#takes');
    assert.deepEqual(await download(), duet.bytes);
    await p.selectOption('#take', {index: 1});
    assert.deepEqual(await download(), silent.bytes);
    await tap('#erase');
    await tap('#keep');
    assert.equal(await p.textContent('#total'), '2');
    await tap('#erase');
    await tap('#remove');
    await p.waitForFunction(() => document.querySelector('#total').textContent === '1');
    await tap('#close-library');
    log('preview, share handoff, restore, select and delete passed');

    // The fixed thumb keys must sound exactly once each, including on
    // touch-and-release when the browser also dispatches a click.
    await p.setViewportSize({width: 844, height: 390});
    await p.waitForSelector('#thumbs button:visible');
    const keys = p.locator('#thumbs button');
    assert.equal(await keys.count(), 16);
    assert.equal(new Set(await keys.allTextContents()).size, 15);
    for (const k of await keys.all()) {
      const box = await k.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
    }
    await tap('#low .root');
    await tap('#high .root');
    assert.equal(await p.evaluate(() => window.attacks.length), 6);
    await tap('#play');
    await tap('#loop');
    await hint('First note');
    await p.selectOption('#tempo', '120');
    await p.selectOption('#beats', '4');
    await begin();
    await tap('#low .root');
    await hint('leads');
    await hint('Your turn');
    assert.equal(await p.getAttribute('#engine', 'data-last'), 'musicar');
    await p.locator('#high').getByRole('button', {name: 'E5'}).tap();
    await p.waitForFunction(() =>
      window.requests.some(r => r.beat === 500 && r.history.length && r.backing.length)
    );
    const request = await p.evaluate(() => window.requests.filter(r => r.beat && r.history.length).at(-1));
    assert.deepEqual(
      request.backing.map(t => t.pitch),
      [0]
    );
    assert.deepEqual(
      request.history.map(t => t.pitch),
      [6]
    );
    await hint('leads');
    await p.waitForTimeout(380);
    const loop = await take('loop');
    assert.ok(loop.peak(1.95, 2.96) > 500 && loop.peak(5.95, loop.seconds) > 500);
    await tap('#close-library');
    await tap('#play');
    await tap('#duet');
    await tap('input[value=flower] + span');
    await tap('#start-duet');
    await hint('leads');
    await tap('#garden');
    await hint('Tap a note');
    await tap('#duet');
    await tap('#solo');
    await p.waitForTimeout(1250);
    assert.equal(await p.textContent('#duet span'), 'Solo');
    assert.doesNotMatch(await p.textContent('#hint'), /leads|answers/);
    log('thumb keys, alternate AI leads, unlayered live context, interrupt and Solo passed');

    // Recovery if the page is unloaded with Record still on. Wait for
    // one committed block, then leave without pressing the finish button.
    await begin();
    await tap('#low .root');
    await p.waitForFunction(() => document.querySelector('#record span').textContent === '0:03');
    const committed = await p.evaluate(() => {
      return new Promise(resolve => {
        const request = indexedDB.open('sky-recordings');
        request.onsuccess = () => {
          const db = request.result;
          const count = db.transaction('takes').objectStore('takes').count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
        };
      });
    });
    assert.equal(committed, 3);
    await p.reload();
    await ready();
    await p.waitForFunction(() => document.querySelector('#total').textContent === '3');
    await tap('#takes');
    const recovered = parse(await download());
    assert.ok(recovered.seconds >= 0.5 && recovered.peak() > 500);
    log('interrupted recording recovered', recovered.seconds.toFixed(2) + ' s');
  } finally {
    assert.equal(await p.evaluate(() => !!window.mic), false);
    await ctx.close();
    assert.deepEqual(errors, []);
  }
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
    await verify(b);
    await verify(b, true);
    log('passed');
  } finally {
    await b.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
