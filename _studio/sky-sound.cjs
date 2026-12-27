// Verify the final speaker connection as well as the independent WAV tap.
// Exercise tablet touch events in Playwright. A live speaker cannot be
// heard by a headless test, so inspect the last gain before each output.
'use strict';
const assert = require('node:assert/strict');
const pw = require('playwright');
const engine = process.env.SKY_ENGINE || 'chromium';
const base = process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/';

async function check(browser) {
  const p = await browser.newPage({
    viewport: {width: 820, height: 1180},
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(8500);
  await p.addInitScript(() => {
    // Headless desktop engines can omit the OS Audio Session API.
    if (!navigator.audioSession) Object.defineProperty(navigator, 'audioSession', {value: {type: 'auto'}});
    if (!navigator.maxTouchPoints) Object.defineProperty(navigator, 'maxTouchPoints', {value: 5});
    window.routes = [];
    window.media = [];
    window.starts = [];
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) {
      document.addEventListener(
        type,
        () => {
          window.lastGesture = type;
        },
        true
      );
    }
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor() {
        if (window.denyStart) throw new Error('Audio device unavailable');
        super();
        starts.push(navigator.audioSession.type);
      }
      resume() {
        if (window.releaseOnly && !['touchend', 'click'].includes(window.lastGesture))
          return Promise.reject(new DOMException('Waiting for touch release', 'NotAllowedError'));
        return window.pending ? new Promise(() => {}) : super.resume();
      }
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...args) {
      if (this.gain && (target === this.context.destination || target.stream)) {
        const audio = this.context,
          meter = audio.createAnalyser(),
          samples = new Float32Array(1024);
        const route = {audio, peak: 0, media: Boolean(target.stream)};
        routes.push(route);
        connect.call(this, meter);
        const timer = setInterval(() => {
          if (audio.state === 'closed') return clearInterval(timer);
          if (audio.state !== 'running') return;
          meter.getFloatTimeDomainData(samples);
          route.peak = Math.max(route.peak, ...samples);
        }, 15);
      }
      return connect.call(this, target, ...args);
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this.srcObject) media.push(this);
      return play.apply(this, args);
    };
  });
  const tap = id => p.tap('#' + id);
  const ready = () => p.waitForSelector('body.ready #engine[data-state=ready]');
  // A short first tap can reach the analyser after its initial transient.
  // Count the sustained tone too. A silent signal is identically zero.
  const sounded = () =>
    p.waitForFunction(() => {
      const route = window.routes.at(-1);
      return route?.audio.state === 'running' && route.peak > 0.005;
    });
  const count = () => p.textContent('#memory-count');
  const started = () => p.waitForSelector('#record[aria-pressed=true]');
  const finish = async () => {
    await tap('record');
    await p.waitForSelector('#library[open] #save[href]');
    await tap('close-library');
  };
  await p.goto(new URL('sky/', base).href);
  await ready();
  await tap('duet');
  await tap('solo');
  await tap('loop');
  assert.deepEqual(await p.evaluate(() => window.starts), []);
  await tap('loop');
  await tap('garden');
  await sounded();
  assert.deepEqual(await p.evaluate(() => window.starts), ['playback']);
  assert.equal(await count(), '1 note in memory');
  await tap('record');
  await started();
  await tap('garden');
  await tap('help');
  assert.equal(await p.isDisabled('#test-sound'), true);
  await tap('dismiss');
  await finish();
  const initial = await count();
  await tap('help');
  await tap('test-sound');
  await sounded();
  assert.equal(await p.evaluate(() => routes.length), 2);
  assert.equal(await p.evaluate(() => routes[0].audio.state), 'closed');
  await tap('switch-output');
  await sounded();
  await p.waitForFunction(() => window.media.at(-1)?.currentTime > 0.15);
  assert.equal(await p.evaluate(() => routes.at(-1).media), true);
  assert.equal(await count(), initial);
  await tap('dismiss');
  await tap('record');
  await started();
  assert.equal(await p.getAttribute('#record', 'data-method'), 'worklet');
  await tap('garden');
  await p.waitForTimeout(320);
  await finish();
  assert.equal(await p.textContent('#total'), '2');
  await tap('sound');
  assert.equal(await p.evaluate(() => media.at(-1).paused), true);
  await tap('sound');
  await p.waitForFunction(() => !media.at(-1).paused);
  await tap('help');
  await tap('switch-output');
  await sounded();
  assert.equal(await p.evaluate(() => routes.at(-1).media), false);
  assert.equal(await p.evaluate(() => media.at(-1).srcObject), null);
  await tap('dismiss');
  console.log(
    engine,
    'direct and media signal, playback session request, mute, test notes and two worklet recordings passed'
  );

  // Reject press-time audio permission. The native release or click must
  // wake the same suspended instrument and must not play a second note.
  await p.waitForTimeout(1050); // Let the previous test tone finish.
  await p.evaluate(async () => {
    window.releaseOnly = true;
    await routes.at(-1).audio.suspend();
    routes.at(-1).peak = 0;
  });
  const entered = parseInt(await count(), 10);
  await tap('garden');
  await sounded();
  assert.equal(await p.evaluate(() => routes.at(-1).audio.state), 'running');
  assert.equal(parseInt(await count(), 10), entered + 1);
  await p.evaluate(() => {
    window.releaseOnly = false;
  });

  // Simulate hiding the page during playback, then a stuck resume promise.
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await p.evaluate(() => navigator.audioSession.type), 'auto');
  const n = await p.evaluate(() => routes.length);
  await tap('garden');
  await sounded();
  assert.equal(await p.evaluate(() => routes.length), n + 1);
  await p.evaluate(async () => {
    window.pending = true;
    await routes.at(-1).audio.suspend();
  });
  await tap('garden');
  await p.waitForSelector('#retry-sound:visible');
  const before = await count();
  await p.evaluate(() => {
    window.pending = false;
  });
  await tap('retry-sound');
  await sounded();
  assert.equal(await count(), before);
  assert.equal(await p.isVisible('#retry-sound'), false);
  assert.equal(await p.evaluate(() => routes.length), n + 2);

  // A running context with a frozen clock needs a fresh output, too.
  await p.evaluate(() => Object.defineProperty(routes.at(-1).audio, 'currentTime', {value: 0}));
  await tap('garden');
  await p.waitForSelector('#retry-sound:visible');
  await tap('garden');
  await sounded();
  assert.equal(await p.evaluate(() => routes.length), n + 3);
  await p.reload();
  await ready();
  await p.evaluate(() => {
    window.denyStart = true;
  });
  await tap('garden');
  await p.waitForSelector('#retry-sound:visible');
  assert.equal(await p.isDisabled('#sound'), false);
  assert.equal(await p.evaluate(() => navigator.audioSession.type), 'auto');
  await p.evaluate(() => {
    window.denyStart = false;
  });
  await tap('retry-sound');
  await sounded();
  await p.goto(new URL('sky/memory.html', base).href);
  await tap('low');
  await sounded();
  await tap('low');
  assert.deepEqual(await p.evaluate(() => window.starts), ['playback']);
  assert.deepEqual(errors, []);
  console.log(engine, 'touch release, background, pending resume, frozen clock, retry and saved duet passed');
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
