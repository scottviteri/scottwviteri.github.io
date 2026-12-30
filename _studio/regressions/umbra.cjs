'use strict';
const assert = require('node:assert/strict');
const {run, root, engine, PHONE} = require('./lib.cjs');
const {n, area, presets, unpack} = require('../../umbra/geometry.js');
const start = presets[0][1];

const blocks = (page, count) => page.waitForFunction(text => document.querySelector('#blocks').textContent === text + ' blocks', count, {timeout: 5000})
  .catch(() => { throw Error('Expected ' + count + ' blocks'); });
const pressed = (page, id) => page.getAttribute(id, 'aria-pressed');
const drawing = async page => {
  await page.click('#save');
  const link = await page.inputValue('#url');
  await page.keyboard.press('Escape');
  return unpack(new URL(link).hash.slice(1)).mask;
};
// Every square that differs, as side:column,row.
const changes = (before, after) => [...after.keys()].filter(i => after[i] !== before[i])
  .map(i => Math.floor(i / area) + ':' + i % n + ',' + Math.floor(i / n) % n);
const blanks = (row, from, to) => [...Array(to - from + 1).keys()].map(i => i + from)
  .filter(x => !start[row * n + x]).map(x => '0:' + x + ',' + row);
// The middle of a square, measured once so that a moving grid is not followed.
const square = async (page, x, y) => {
  const box = await page.locator('#grid').boundingBox();
  return [box.x + (x + .5) * box.width / n, box.y + (y + .5) * box.height / n];
};
const stroke = async (page, ...points) => {
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...point, {steps: 20});
  await page.mouse.up();
};

const checks = {
  async 'a missing square can be tested without editing the drawing'(open) {
    const page=await open('umbra/',PHONE);
    await page.click('#jump'); await page.press('#amount','End');
    const y=await page.evaluate(()=>scrollY);
    for(const [angle,id] of [[2,'#top'],[-1,'#free'],[0,'#front']]){
      await page.tap('[data-angle="'+angle+'"]');
      assert.equal(await pressed(page,id),'true');
      assert.equal(await page.inputValue('#amount'),'100');
      assert.equal(await page.evaluate(()=>scrollY),y);
    }
    await page.click('#testBlock');
    const text=()=>page.innerText('#lost');
    const result=await text();
    assert.match(result,/1 → 0/);
    await page.click('#testBlock');
    assert.notEqual(await text(),result);
    assert.deepEqual(await drawing(page),start);
    await page.click('#restoreBlock');
    assert(await page.isHidden('#evidence'));
  },
  async steady(open) {
    for (const [width, height] of [[1440, 789], [1920, 1080]]) {
      const page = await open('umbra/', {viewport: {width, height}});
      const from = await square(page, 18, 16);
      await stroke(page, from, await square(page, 0, 16));
      assert.deepEqual(changes(start, await drawing(page)), blanks(16, 0, 18), 'The stroke left row 16 at ' + width);
      assert(await page.isVisible('#fix'));
      assert.deepEqual(await square(page, 18, 16), from, 'The grid moved at ' + width);
    }
  },

  async bottom(open) {
    const page = await open('umbra/', PHONE);
    await page.locator('#grid').scrollIntoViewIfNeeded();
    await page.mouse.click(...await square(page, 18, 16));
    const before = await drawing(page);
    await page.click('#erase');
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await stroke(page, await square(page, 18, 16), await square(page, 10, 16));
    assert.deepEqual(changes(before, await drawing(page)), ['0:10,16', '0:18,16'], 'The stroke left row 16');
    assert(await page.isHidden('#fix'));
  },

  async arrows(open) {
    const page = await open('umbra/');
    const {x} = await page.locator('#next').boundingBox();
    for (let i = 0; i < 6; i++) {
      await page.click('#next');
      assert.equal((await page.locator('#next').boundingBox()).x, x, await page.textContent('#subject'));
    }
  },

  async idle(open) {
    const page = await open('umbra/');
    const dark = await square(page, 9, 9);
    await page.mouse.click(...dark);
    assert.equal(await page.textContent('#subject'), 'Sweet spot');
    assert(await page.isDisabled('#undo'), 'Nothing changed, yet there is something to undo');
    await page.click('#next');
    await page.click('#undo');
    await page.mouse.click(...dark);
    assert(await page.isEnabled('#redo'), 'Redo was lost although nothing changed');
    for (let i = 0; i < 3; i++) await page.click('#fill');
    await page.click('#undo');
    assert.deepEqual(changes(start, await drawing(page)), []);
  },

  async slider(open) {
    const page = await open('umbra/');
    await page.click('#erase');
    await page.mouse.click(...await square(page, 9, 9));
    await blocks(page, '2,306');
    const box = await page.locator('#amount').boundingBox(), y = box.y + box.height / 2;
    await stroke(page, [box.x + 9, y], [box.x + box.width * .4, y], [box.x + box.width * .6, y]);
    assert(await page.inputValue('#amount') > 50);
    await page.keyboard.press('ControlOrMeta+z');
    await blocks(page, '2,306');
    assert.equal(await page.inputValue('#amount'), '0');
    await page.locator('#amount').focus();
    for (let i = 0; i < 100; i++) await page.keyboard.press('ArrowRight');
    assert.equal(await page.inputValue('#amount'), '100');
    await page.click('#undo');
    await blocks(page, '2,306');
    await page.click('#undo');
    await blocks(page, '2,318');
  },

  async edge(open) {
    const page = await open('umbra/');
    await stroke(page, await square(page, 17, 3), await square(page, 21, 3), await square(page, 21, 14));
    assert.deepEqual(changes(start, await drawing(page)), ['0:18,3']);
    await page.click('#undo');
    // One quick movement still has to reach the last square before the edge.
    await page.mouse.move(...await square(page, 9, 17));
    await page.mouse.down();
    await page.mouse.move(...await square(page, 24, 17));
    await page.mouse.up();
    assert.deepEqual(changes(start, await drawing(page)), blanks(17, 9, 18));
  },

  async keys(open) {
    const page = await open('umbra/');
    await page.mouse.move(...await square(page, 0, 0));
    await page.mouse.down();
    await page.mouse.move(...await square(page, 3, 0));
    await page.keyboard.press('t');
    await page.mouse.move(...await square(page, 6, 0));
    await page.mouse.up();
    assert.deepEqual(changes(start, await drawing(page)), blanks(0, 0, 6));
    await page.keyboard.press('t');
    assert.equal(await pressed(page, '#top'), 'true');
  },

  async tap(open) {
    const page = await open('umbra/', {reducedMotion: 'reduce'});
    await page.click('#front');
    await page.click('#model');
    assert.equal(await pressed(page, '#front'), 'true', 'A tap that turned nothing left the front view');
    await page.click('[data-side="1"]');
    assert.equal(await pressed(page, '#right'), 'true');
    await page.click('#spin');
    await page.click('#model');
    assert.equal(await pressed(page, '#spin'), 'false', 'A tap should stop the spin');
  },
};

// Only chromium can show scrollbars that take up space here.
if (engine === 'chromium') checks.scrollbar = async () => {
  const browser = await require('playwright').chromium.launch({ignoreDefaultArgs: ['--hide-scrollbars'], executablePath: process.env.CHROMIUM_PATH || undefined});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 789}});
    await page.goto(new URL('umbra/', root).href);
    const at = await square(page, 0, 16);
    await page.mouse.click(...at);
    assert(await page.evaluate(() => innerWidth > document.documentElement.clientWidth && document.documentElement.scrollHeight > innerHeight));
    assert.deepEqual(await square(page, 0, 16), at, 'The scrollbar moved the grid');
    await page.keyboard.press('e');
    await page.mouse.click(...at);
    assert.deepEqual(changes(start, await drawing(page)), []);
  } finally { await browser.close(); }
};

// Only chromium accepts real swipes here.
if (engine === 'chromium') checks.swipe = async open => {
  const page = await open('umbra/', {...PHONE, viewport: {width: 844, height: 390}});
  const session = await page.context().newCDPSession(page);
  const swipe = async (dx, dy) => {
    const at = i => ({x: 420 + dx * i / 10, y: 300 + dy * i / 10});
    await session.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [at(0)]});
    for (let i = 1; i <= 10; i++) await session.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [at(i)]});
    await session.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  };
  await page.keyboard.press('f');
  await swipe(150, 0);
  assert.equal(await pressed(page, '#free'), 'true', 'A sideways swipe should turn the sculpture');
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.keyboard.press('f');
  await swipe(0, -200);
  await page.waitForFunction(() => scrollY > 50, null, {timeout: 3000}).catch(() => { throw Error('A swipe up did not scroll'); });
  assert.equal(await pressed(page, '#front'), 'true', 'Scrolling turned the sculpture');
};

run(checks);
