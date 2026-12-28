// Move a virtual clock across the handoff boundary in a silent page.
// Use a deterministic draft so model speed and forecasts cannot move
// the boundary. sky-long.cjs covers the actual MusicAr-L decoder.
'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const base = process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/';

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1120,height:720}, reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    window.calls = [];
    window.Worker = class {
      postMessage({load,id,input}) {
        if (load) this.onmessage({data:{ready:true,saved:false}});
        if (!input) return;
        calls.push(input);
        if (!window.late) this.onmessage({data:{id,done:true,context:0,pending:0,
          notes:[{pitch:0,key:62,offset:0,duration:420,bend:0,strength:1}]}});
      }
      terminate() {}
    };
  });
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({time:start});
  await page.goto(new URL('sky/',base).href);
  await require('./sky-load.cjs')(page);
  await page.click('#sound');
  await page.clock.pauseAt(new Date(+start+60000));
  const skip = n => page.clock.fastForward(n);
  const key = page.keyboard;
  const hint = () => page.textContent('#hint');
  const count = async () => parseInt(await page.textContent('#memory-count'),10);
  const call = () => page.evaluate(() => calls.at(-1));
  const listening = () => page.isVisible('#pass');
  const playing = () => page.isVisible('#piano .flower');
  async function tap(k) {
    await key.down(k);
    await skip(100);
    await key.up(k);
    await skip(150);
  }
  async function reset(timing = 'auto') {
    await key.press('Escape');
    await page.evaluate(t => {
      const $ = id => document.getElementById(id);
      $('duet').click();
      $('timing').value = t;
      document.querySelector('input[value="me"]').checked = true;
      $('start-duet').click();
    },timing);
    await skip(32);
  }
  await reset();
  await tap('q');
  await skip(1250);
  assert(await listening());
  assert.equal(await count(),1);
  await tap('w');
  assert.deepEqual((await call()).history.map(x=>x.key),[60,62]);
  await skip(560);
  assert(!await playing(), 'stale proposal played');
  await key.press('Enter');
  await skip(32);
  await skip(45);
  assert(await playing(), await hint());
  console.log('1.4 s rest stayed inside the call, Enter passed it early.');

  for (const dt of [1890,2050]) {
    await reset();
    const before = await count();
    await tap('q');
    await skip(dt-150);
    // 60 ms before the attack it is queued. At 100 ms past it the
    // flower is already audible. In either case the player has priority.
    assert.equal(await playing(),dt>1950);
    await tap('w');
    await skip(60);
    assert(!await playing());
    const next = await call();
    assert.deepEqual(next.history.map(n=>n.key),[60,62]);
    assert.equal(next.intent,dt<1950?'answer':'lead');
    if (dt<1950) assert.equal(await count(),before+2,'unheard note in model history');
    assert(next.entry >= dt+500,'the flower should give back more room');
    await skip(2000);
    assert(await listening());
    assert(!await playing());
  }
  console.log('Queued and just-started replies yielded. The next turn left more space.');

  await reset('patient');
  await tap('e');
  await skip(2550);
  assert(await listening());
  await skip(330);
  assert(await playing());
  await reset('cue');
  await tap('e');
  await skip(12000);
  assert(await listening());
  assert(!await playing());
  await tap('t');
  assert.deepEqual((await call()).history.map(x=>x.key),[64,67]);
  await skip(12000);
  assert(await listening());
  await page.evaluate(() => document.getElementById('pass').click());
  await skip(40);
  await skip(42);
  assert(await playing(),await hint());
  await key.press('Escape');
  await skip(2500);
  assert(!await playing() && !await listening());
  await reset();
  await page.evaluate(() => window.late = true);
  await tap('q');
  await skip(1900);
  assert(await listening() && !await playing());
  for (let i=0; i<7; i++) await skip(250);
  assert(!await playing() && !await listening());
  assert.deepEqual(errors,[]);
  console.log('More space, two 12 s rests, manual pass and Stop passed.');
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--mute-audio','--disable-audio-output','--disable-background-networking']});
  try {await check(browser);} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
