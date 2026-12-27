// Actual MusicAr-L teacher-forcing and response times in the page worker.
// Comparison runs are projection shapes only. No AMT or Aria weights used.
'use strict';
const pw = require('playwright');
const base = (process.env.ELSEWHERE_BASE || 'http://127.0.0.1:18782/') + 'sky/';
const config = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true};
async function run(name) {
  const browser = await pw[name].launch(
    name === 'chromium'
      ? {
          executablePath: process.env.CHROMIUM_PATH,
          headless: true,
          args: ['--disable-audio-output', '--disable-background-networking'],
        }
      : {headless: true}
  );
  try {
    let page = await browser.newPage(config);
    page.on('pageerror', e => console.error(e));
    page.on('console', m => {
      if (m.type() === 'error') console.error(m.text());
    });
    await page.goto(base);
    const stats = await page.evaluate(
      async history => {
        const started = performance.now();
        const w = new Worker('large/worker.js?v=4');
        let ready, start, loadMs, inputMs;
        const pending = [];
        const times = [],
          partials = [];
        const reply = seed => {
          start = performance.now();
          return new Promise(resolve => {
            pending.push(resolve);
            w.postMessage({
              id: seed,
              input: {
                intent: 'invite',
                history: [],
                entry: 1300,
                room: 2100,
                previous: [],
                backing: [],
                seed,
              },
            });
          });
        };
        const loaded = new Promise((resolve, reject) => {
          ready = resolve;
          w.onmessage = ({data: d}) => {
            if (d.error) reject(Error('Unable to load model'));
            if (d.ready) {
              loadMs = performance.now() - started;
              start = performance.now();
              w.postMessage({
                sync: {
                  from: 0,
                  notes: Array.from({length: history}, (_, i) => [
                    [62, 64, 67, 69, 72, 64][i % 6],
                    18,
                    11,
                    i % 6 ? 13 : 44,
                    i % 6 < 3 ? 0 : 8,
                  ]),
                },
              });
            }
            if (d.status?.context === history && !d.status.pending) {
              inputMs = (performance.now() - start) / (history + 1);
              ready();
            }
            if (d.notes?.length === 2) partials.push(performance.now() - start);
            if (d.done) {
              times.push([d.notes.length, +(performance.now() - start).toFixed(1)]);
              pending.shift()();
            }
          };
          w.onerror = e => reject(Error(e.message));
          w.postMessage({load: true});
        });
        await loaded;
        for (let i = 0; i < 12; i++) await reply(12 + i * 263);
        w.terminate();
        return {
          history,
          loadMs: Math.round(loadMs),
          inputMs: +inputMs.toFixed(2),
          times,
          firstTwoMs: partials.map(Math.round),
        };
      },
      process.env.SKY_FULL ? 2048 : 48
    );
    console.log(JSON.stringify({browser: name, version: browser.version(), ...stats}));
    await page.close();
    if (process.env.SKY_FULL) return;
    page = await browser.newPage(config);
    await page.goto(base);
    const shapes = await page.evaluate(async () => {
      const size = 450 * 1024 * 1024;
      const memory = new WebAssembly.Memory({initial: size / 65536});
      const result = await WebAssembly.instantiate(
        await (await fetch('large/music.wasm?v=4')).arrayBuffer(),
        {env: {memory}}
      );
      const {mat} = result.instance.exports;
      new Uint8Array(memory.buffer, 131072).fill(62);
      new Float32Array(memory.buffer, 100000, 3072).fill(0.5);
      const metrics = [];
      for (const [name, layers, width, mlp, up, tokens] of [
        ['MusicAr-L', 28, 1152, 3072, 2, 1],
        ['Aria', 16, 1536, 6144, 2, 3],
        ['AMT', 36, 1280, 5120, 1, 3],
      ]) {
        let bytes,
          samples = [];
        const proj = (r, n) => {
          mat(70000, 131072 + bytes, 100000, r, n);
          bytes += (r * n * 36) / 64;
        };
        for (let i = 0; i < 9; i++) {
          const a = performance.now();
          for (let k = 0; k < tokens; k++) {
            bytes = 0;
            for (let j = 0; j < layers; j++) {
              proj(3 * width, width);
              proj(width, width);
              for (let p = 0; p < up; p++) proj(mlp, width);
              if (mlp > 4096) {
                proj(width, mlp / 2);
                proj(width, mlp / 2);
              } else proj(width, mlp);
            }
          }
          samples.push(+(performance.now() - a).toFixed(1));
        }
        samples = samples.slice(2).sort((x, y) => x - y);
        metrics.push({name, tokens, bytes, medianProjectionMs: samples[3], samples});
      }
      return metrics;
    });
    console.log(JSON.stringify({browser: name, shapes}));
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const b of process.env.SKY_ENGINE ? [process.env.SKY_ENGINE] : ['chromium', 'webkit']) await run(b);
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
