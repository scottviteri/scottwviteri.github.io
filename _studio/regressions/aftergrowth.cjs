// Aftergrowth: playback, seeds, the time slider, shortcuts, undo and layout.
'use strict';
const assert = require('node:assert/strict');
const {run, PHONE} = require('./lib.cjs');
const {start} = require('../../aftergrowth/life.js');
const STILL = {reducedMotion: 'reduce'};
const text = (page, id) => page.locator('#' + id).innerText();
const label = page => page.getAttribute('#run', 'aria-label');
const stain = page => page.getAttribute('.dyes [aria-pressed=true]', 'aria-label');
// Screen position of a point given in cells east and south-east of the centre.
async function spot(page, q, r = 0) {
  const box = await page.locator('#bloom').boundingBox(), h = Math.sqrt(3) / 2, x = q + r / 2, y = r * h;
  const unit = box.width / (2.12 * 162);
  return [box.x + box.width / 2 + (x * h + y / 2) * unit, box.y + box.height / 2 + (y * h - x / 2) * unit].map(Math.round);
}

run({
  async 'the first difference compares the same beat even after one specimen stops'(open) {
    const page=await open('aftergrowth/',{...PHONE,...STILL});
    await page.tap('#edit');
    await page.locator('#matrix button').first().tap();
    await page.tap('#plant');
    await page.tap('#compare');
    assert(await page.isEnabled('#time'));
    const slider=await page.locator('#time').boundingBox();
    const actions=await page.locator('.actions').boundingBox();
    assert(slider.y+slider.height<=actions.y,'Edit controls cover the comparison slider');
    await page.press('#time','Home');
    await page.waitForFunction(()=>document.querySelector('#step').textContent==='000');
    assert.equal(await page.textContent('#lost'),'0 lost');
    assert.equal(await page.textContent('#gained'),'0 gained');
    await page.tap('#fork');
    assert.equal(await text(page,'step'),'001');
    assert.equal(await page.textContent('#lost'),'6 lost');
    await page.press('#time','End');
    await page.waitForFunction(()=>Number(document.querySelector('#step').textContent)>100);
    assert.equal(await text(page,'cells'),'1');
    assert(parseInt(await text(page,'lost'))>100);
    await page.tap('#compare');
    assert.equal(await text(page,'step'),'001');
    assert(await page.isHidden('#key'));
  },
  async 'compare names its reference and the editor explains a stopped seed'(open) {
    const page=await open('aftergrowth/',{...PHONE,...STILL});
    await page.tap('[data-child="0"]');
    await page.tap('#compare');
    assert.match(await text(page,'baseline'),/velvet signal.*1 seed/i);
    await page.tap('#compare');
    await page.tap('#edit');
    assert.ok(await page.locator('#matrix .inherited').count()>0);
    const first=page.locator('#matrix button').first();
    if(await first.getAttribute('aria-pressed')==='true')await first.tap();
    assert.match(await text(page,'stopped'),/beat 1\./);
  },
  // A slow device spends a while drawing the offspring before playback can start.
  async 'a new colony grows from its first step'(open) {
    const page = await open('aftergrowth/');
    await page.evaluate(() => {
      const draw = Ink.preview;
      Ink.preview = (...args) => { for (const end = performance.now() + 150; performance.now() < end;); draw(...args); };
      window.steps = [];
      requestAnimationFrame(function look() { steps.push(+document.getElementById('step').textContent); requestAnimationFrame(look); });
    });
    for (const button of ['#new', '#children button']) {
      await page.evaluate(() => { steps.length = 0; });
      await page.locator(button).first().click();
      const first = await (await page.waitForFunction(() => steps.slice(steps.indexOf(0)).find(Boolean))).jsonValue();
      assert.ok(first < 12, button + ' starts at step ' + first);
    }
  },

  async 'a tap on the rim of a marker lifts the seed'(open) {
    const page = await open('aftergrowth/', {...PHONE, ...STILL});
    await page.locator('#bloom').scrollIntoViewIfNeeded();
    const [x, y] = await spot(page, 60);
    await page.touchscreen.tap(x, y);
    assert.equal(await page.textContent('#seeds'), '2 seeds');
    await page.touchscreen.tap(x + 9, y);
    assert.equal(await page.textContent('#seeds'), '1 seed');
  },

  async 'the nearest of two seeds is lifted'(open) {
    const page = await open('aftergrowth/', STILL);
    for (const q of [40, 48, 46]) await page.mouse.click(...await spot(page, q));
    await page.click('#save');
    assert.deepEqual((await page.inputValue('#url')).split('.').slice(-2), [start, start + 40].map(i => i.toString(36)));
  },

  async 'Space plays and pauses after using the mouse'(open) {
    const page = await open('aftergrowth/'), bar = await page.locator('#time').boundingBox();
    await page.mouse.move(bar.x + bar.width - 6, bar.y + bar.height / 2);
    await page.mouse.down();
    await page.mouse.move(bar.x + bar.width * .3, bar.y + bar.height / 2, {steps: 4});
    await page.mouse.up();
    await page.waitForFunction(() => +document.getElementById('step').textContent < 90);
    await page.keyboard.press('Space');
    assert.equal(await label(page), 'Pause growth', 'after the slider');
    await page.click('#children button');
    await page.keyboard.press('Space');
    assert.equal(await label(page), 'Continue growth', 'after an offspring');
    assert.equal(await text(page, 'generation'), '01');
    await page.click('#guide');
    await page.click('#notes [aria-label=Close]');
    await page.keyboard.press('Space');
    assert.equal(await page.locator('dialog[open]').count(), 0, 'the guide opened again');
    await page.click('#edit');
    await page.click('#matrix button');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Straight on beat 2');
  },

  async 'the slider keeps a value it has not drawn yet'(open) {
    const page = await open('aftergrowth/', STILL);
    const kept = await page.evaluate(() => {
      const slider = document.getElementById('time');
      slider.value = 150;
      slider.dispatchEvent(new Event('input'));
      return slider.value;
    });
    assert.equal(kept, '150');
    await page.waitForFunction(() => document.getElementById('step').textContent === '150');
  },

  async 'one cell is a cell'(open) {
    const page = await open('aftergrowth/', STILL);
    await page.press('#time', 'Home');
    await page.waitForFunction(() => document.getElementById('step').textContent === '000');
    assert.match(await text(page, 'metrics'), /^1 cell\s/i);
    await page.evaluate(home => { location.hash = '0'.repeat(24) + '.0.0.' + home; }, start.toString(36));
    await page.waitForFunction(() => /\b1 mature cell\.$/.test(document.getElementById('status').textContent));
    await page.click('#edit');
    assert.equal(await text(page, 'count'), '1 cell');
  },

  async 'New strain replaces the strain a link brought'(open) {
    const strain = '092161212121011111810121', page = await open('aftergrowth/#' + strain + '.1.0.' + start.toString(36), STILL);
    assert.equal((await text(page, 'sig')).replace(/ /g, ''), strain);
    await page.click('#new');
    assert.notEqual((await text(page, 'sig')).replace(/ /g, ''), strain);
  },

  async 'coming back leaves the slider on the step shown'(open) {
    const page = await open('aftergrowth/', STILL);
    await page.press('#time', 'Home');
    await page.waitForFunction(() => document.getElementById('step').textContent === '000');
    await page.goto('about:blank');
    await page.goBack();
    await page.waitForTimeout(500);
    assert.equal(+await page.inputValue('#time'), +await text(page, 'step'));
  },

  async 'the cursor shows where Enter will plant'(open) {
    const page = await open('aftergrowth/', STILL);
    await page.focus('#bloom');
    for (const key of ['ArrowRight', 'ArrowRight', 'Enter', 'Tab', 'Shift+Tab']) await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'bloom');
    assert.ok(await page.isVisible('#target'));
  },

  async 'Undo returns a stain without losing the generation'(open) {
    const page = await open('aftergrowth/', STILL);
    await page.click('#children button');
    const before = await stain(page);
    await page.click('[aria-label=Glacier]');
    await page.click('#undoBtn');
    assert.deepEqual([await text(page, 'generation'), await stain(page)], ['01', before]);
    assert.ok(await page.isVisible('#compare'));
  },

  async 'glass and slider fit a phone on its side'(open) {
    const page = await open('aftergrowth/', {...PHONE, ...STILL, viewport: {width: 844, height: 390}});
    const [glass, controls] = [await page.locator('#glass').boundingBox(), await page.locator('.transport').boundingBox()];
    const tall = controls.y + controls.height - glass.y;
    assert.ok(tall <= 390, 'they take ' + tall + ' px');
  },

  async 'the colony glows without a canvas filter'(open) {
    // Exercise the fallback even on browsers with native canvas filters.
    const page = await open('aftergrowth/', {...STILL, init: () => {
      delete CanvasRenderingContext2D.prototype.filter;
    }});
    assert.equal(await page.evaluate(() => 'filter' in CanvasRenderingContext2D.prototype), false);
    const faint = await page.evaluate(() => {
      const {width, height} = document.getElementById('bloom');
      const data = document.getElementById('bloom').getContext('2d').getImageData(0, 0, width, height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 5 && data[i] < 90) count++;
      return count / width / height;
    });
    assert.ok(faint > .1, 'only ' + (100 * faint).toFixed(1) + '% of the glass glows');
  },
});
