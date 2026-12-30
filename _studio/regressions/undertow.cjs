// Undertow: focus after a strum, sweeps, the pearl, both sheets, and audio that starts or stops.
'use strict';
const assert = require('node:assert/strict');
const {run, engine, PHONE} = require('./lib.cjs');
const wait = ms => new Promise(done => setTimeout(done, ms));
const empty = '#u1.0.44.' + 'O'.repeat(23);

// Keep the page's own AudioContext at hand.
const listen = () => {
  const Audio = window.AudioContext || window.webkitAudioContext;
  window.AudioContext = class extends Audio { constructor(...args) { super(...args); window.testAudio = this; } };
};
const action = page => page.getAttribute('#transport-button', 'aria-label');
const notes = page => page.locator('.slots button[aria-pressed=true]').count();
// Places on the shell are in thousandths of its width, as in engraving.js.
async function place(page, x, y) {
  const box = await page.locator('#shell').boundingBox();
  return [box.x + x * box.width / 1000, box.y + y * box.height / 1000];
}
async function drag(page, from, to) {
  await page.mouse.move(...from); await page.mouse.down();
  await page.mouse.move(...to, {steps: 20}); await page.mouse.up();
}
async function score(page) {
  await page.click('#share');
  const link = await page.inputValue('#link');
  await page.keyboard.press('Escape');
  return new URL(link).hash;
}

const checks = {
  'retuning one dot previews the pitch and preserves all the beats': async open=>{
    const page=await open('undertow/',{init:listen});
    await page.evaluate(()=>{
      const pluck=Strings.Instrument.prototype.pluck;
      window.auditions=[];
      Strings.Instrument.prototype.pluck=function(note,...rest){
        window.auditions.push(note);
        return pluck.call(this,note,...rest);
      };
    });
    const before=await score(page);
    const beats=()=>page.locator('.slots button').evaluateAll(rows=>rows.map(b=>b.getAttribute('aria-pressed')));
    const rhythm=await beats();
    const box=await page.locator('.slots button').first().boundingBox();
    const x=box.x+box.width/2, y=box.y+box.height/2;
    await drag(page,[x,y],[x,y-20]);
    assert.match(await page.textContent('#number'),/D2 → A2 · dot 1/);
    assert.deepEqual(await beats(),rhythm);
    assert.deepEqual(await page.evaluate(()=>window.auditions),[1]);
    const after=await score(page);
    assert.equal([...before].filter((c,i)=>after[i]!==c).length,1);
    await page.click('#undo-button');
    assert.equal(await score(page),before);
  },
  'a pluck identifies its dot and changing studies preserves the edit': async open=>{
    const page=await open('undertow/'+empty,PHONE);
    await page.touchscreen.tap(...await place(page,250,310));
    const written=page.locator('.slots .written');
    assert.equal(await written.getAttribute('aria-pressed'),'true');
    assert.match(await page.textContent('#number'),/dot 1 of/);
    await page.tap('#next'); await page.tap('#prev');
    assert.equal(await notes(page),1);
    assert.ok(await page.isEnabled('#undo-button'));
  },
  'a click on the shell keeps a typed tempo and frees the keys': async open => {
    const page = await open('undertow/');
    await page.click('#tempo');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('100');
    await page.mouse.click(...await place(page, 250, 310));
    assert.equal(await page.inputValue('#tempo'), '100');
    const before = await score(page);
    assert.match(before, /^#u1\.0\.100\./);
    await page.keyboard.press('Shift+q');
    assert.notEqual(await score(page), before, 'Q played nothing');
  },
  'Space does not clear notes plucked after Clear': async open => {
    const page = await open('undertow/');
    await page.click('#reset');
    await page.mouse.click(...await place(page, 250, 310));
    await page.mouse.click(...await place(page, 700, 400));
    assert.equal(await notes(page), 2);
    await page.keyboard.press('Space');
    assert.equal(await notes(page), 2);
    assert.equal(await action(page), 'Play');
  },
  'a sweep may begin beside the shell': async open => {
    const page = await open('undertow/');
    const beside = await place(page, 70, 500), initial = await score(page);
    await page.mouse.click(...beside);
    assert.equal(await action(page), 'Play', 'A click beside the shell started the clock');
    assert(await page.isDisabled('#undo-button'));
    await drag(page, beside, await place(page, 450, 500));
    assert.equal(await action(page), 'Pause', 'The sweep played nothing');
    assert.notEqual(await score(page), initial);
    await page.click('#undo-button');
    assert.equal(await score(page), initial, 'One Undo should take back the sweep');
  },
  'Shift brightens a note plucked with Enter': async open => {
    const page = await open('undertow/' + empty);
    await page.focus('#shell');
    await page.keyboard.press('Shift+Enter');
    assert.equal((await score(page)).replaceAll('O', ''), '#u1.0.44.3');
  },
  'selecting text past the edge leaves a sheet open': async open => {
    const page = await open('undertow/');
    for (const [button, sheet, text] of [['#share', '#save-sheet', '#link'], ['#help', '#guide', '#guide p']]) {
      await page.click(button);
      const box = await page.locator(text).first().boundingBox();
      const from = [box.x + box.width - 50, box.y + 10];
      await drag(page, from, [from[0] + 200, from[1]]);
      assert(await page.isVisible(sheet), sheet + ' closed');
      await page.mouse.click(10, 400);
      assert(!await page.isVisible(sheet), sheet + ' ignored a click outside');
    }
  },
};

// Firefox may have no audio device, so its clock may never move.
if (engine !== 'firefox') Object.assign(checks, {
  'the pearl answers D and A plucked by hand': async open => {
    const page = await open('undertow/' + empty + '.p');
    const pair = async () => {
      await page.keyboard.press('p');
      // Pluck soon after a pulse begins, once the page has already considered it.
      await page.waitForFunction(() => document.querySelector('.slots button.on:nth-of-type(3)'));
      await page.keyboard.press('v');
      await page.keyboard.press('a');
    };
    for (let i = 0; i < 4; i++) {
      await pair();
      await page.waitForSelector('#harmony:not([hidden])', {timeout: 900});
      assert.equal(await page.textContent('#pair'), '3×D3 ≈ 2×A3');
      await page.click('#reset');
    }
    await page.keyboard.press('o');
    await pair();
    await wait(500);
    assert(await page.isHidden('#harmony'), 'The pearl sang while off');
  },
  'no pulse is lost while the engraving is redrawn': async open => {
    const page = await open('undertow/#u1.0.120.' + '4'.repeat(23));
    await page.keyboard.press('p');
    await wait(1500);
    await page.evaluate(() => {
      window.struck = [];
      const {strike} = Strings.Instrument.prototype;
      Strings.Instrument.prototype.strike = function (slot, pulse, row, when) {
        if (row === 0) window.struck.push(pulse);
        return strike.call(this, slot, pulse, row, when);
      };
      // Redraw as slowly as a modest device would.
      new ResizeObserver(() => { const from = performance.now(); while (performance.now() < from + 350); }).observe(document.querySelector('#shell'));
    });
    for (let i = 0; i < 4; i++) {
      await wait(900);
      await page.setViewportSize(i % 2 ? {width: 1340, height: 820} : {width: 1200, height: 760});
    }
    await wait(900);
    const struck = await page.evaluate(() => window.struck);
    assert(struck.length > 3);
    assert.equal(struck.at(-1) - struck[0], struck.length - 1);
  },
  'sound stopped while hidden returns or says so': async open => {
    const page = await open('undertow/', {init: listen});
    const leave = refuse => page.evaluate(async refuse => {
      const show = visible => {
        Object.defineProperty(document, 'hidden', {configurable: true, get: () => !visible});
        document.dispatchEvent(new Event('visibilitychange'));
      };
      show(false);
      if (refuse) window.testAudio.resume = () => new Promise(() => {});
      await window.testAudio.suspend();
      setTimeout(show, 200, true);
    }, refuse);
    const sounding = () => page.waitForFunction(() => window.testAudio?.state === 'running');
    await page.keyboard.press('p');
    await sounding();
    await leave(false);
    await sounding();
    assert.equal(await action(page), 'Pause');
    await leave(true);
    await page.waitForSelector('#transport-button[aria-label=Play]');
    assert.equal(await page.textContent('#notice'), 'Audio paused. Tap Play to resume.');
    await page.evaluate(() => { delete window.testAudio.resume; });
    await page.click('#transport-button');
    await sounding();
  },
});

// Evaluating through Playwright counts as a gesture and would unlock the audio.
if (engine === 'chromium') checks['the first strum on a touch screen sounds'] = async open => {
  const page = await open('undertow/', {init: listen, ...PHONE});
  const session = await page.context().newCDPSession(page);
  const read = async expression => (await session.send('Runtime.evaluate', {expression, returnByValue: true, userGesture: false})).result.value;
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', {type, touchPoints});
  const {x, y, width} = await read('document.querySelector("#shell").getBoundingClientRect().toJSON()');
  await touch('touchStart', {x: x + width * .25, y: y + width * .31});
  for (let i = 1; i < 6; i++) await touch('touchMove', {x: x + width * (.25 + i * .05), y: y + width * .31});
  await touch('touchEnd');
  await wait(1000);
  assert.equal(await read('window.testAudio?.state'), 'running');
  assert(await read('window.testAudio.currentTime') > .1);
};

run(checks);
