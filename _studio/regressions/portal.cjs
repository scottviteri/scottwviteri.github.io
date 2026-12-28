// Homepage shelf, Index, gestures and address, and the original homepage.
'use strict';
const assert = require('node:assert/strict');
const {run, root, engine, PHONE} = require('./lib.cjs');
const DESK = {viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'};
const world = page => page.locator('article.active').getAttribute('id');
const isOpen = page => page.evaluate(() => document.getElementById('index').open);
async function drag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, {steps: 8});
  await page.mouse.up();
}

run({
  async 'every world name fits on the shelf'(open) {
    const page = await open('', DESK);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1181, 1366, 1371, 1440, 1536, 1680, 1920, 2100, 2560]) {
      await page.setViewportSize({width, height: Math.round(width * .6)});
      const [extra, cut] = await page.evaluate(() => {
        const bar = document.getElementById('tabs');
        return [bar.scrollWidth - bar.clientWidth, bar.lastElementChild.lastElementChild.getBoundingClientRect().right - bar.getBoundingClientRect().right];
      });
      assert.ok(extra <= 0 && cut <= 0, width + ' px: ' + extra + ' px too wide');
    }
  },

  // More room below the label must not reveal any more ink.
  async 'shelf letters are drawn whole'(open) {
    const page = await open('#hotel', DESK);
    await page.evaluate(() => document.fonts.ready);
    const clip = await page.locator('.tab').nth(4).boundingBox();
    const normal = await page.screenshot({clip});
    await page.addStyleTag({content: '.many .tab-label{padding-bottom:1em;margin-bottom:-1em}'});
    assert.ok(normal.equals(await page.screenshot({clip})), 'the g of Aftergrowth is cut off');
  },

  async 'keyboard focus rings a whole tab'(open) {
    const page = await open('', DESK);
    await page.locator('.tab').first().focus();
    await page.keyboard.press('ArrowRight');
    const room = await page.evaluate(() => {
      const tab = document.activeElement, style = getComputedStyle(tab);
      const a = tab.getBoundingClientRect(), b = tab.parentNode.getBoundingClientRect();
      return Math.min(a.left - b.left, a.top - b.top, b.right - a.right, b.bottom - a.bottom) - parseFloat(style.outlineOffset) - parseFloat(style.outlineWidth);
    });
    assert.ok(room >= 0, 'the ring is cut by ' + -room + ' px');
  },

  // Contrast of each word against the average of what lies behind it.
  async 'descriptions stay readable on a small sideways screen'(open) {
    const page = await open('', {reducedMotion: 'reduce'});
    for (const [width, height] of [[568, 320], [667, 375], [720, 450], [760, 600]]) for (const id of ['sky', 'murmur', 'estuary']) {
      await page.setViewportSize({width, height});
      await page.evaluate(id => { location.hash = id; }, id);
      await page.waitForSelector('#' + id + '.active');
      const cover = await page.addStyleTag({content: '.copy p{visibility:hidden}'});
      const plate = (await page.screenshot()).toString('base64');
      await cover.evaluate(style => style.remove());
      const faint = await page.evaluate(async plate => {
        const image = Object.assign(new Image(), {src: 'data:image/png;base64,' + plate});
        await image.decode();
        const c = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height}).getContext('2d');
        c.drawImage(image, 0, 0);
        const light = rgb => rgb.reduce((sum, v, k) => sum + [.2126, .7152, .0722][k] * (v <= 10 ? v / 3295 : ((v / 255 + .055) / 1.055) ** 2.4), 0);
        const text = document.querySelector('.active p').firstChild, range = document.createRange();
        return [...text.data.matchAll(/\S+/g)].filter(word => {
          range.setStart(text, word.index); range.setEnd(text, word.index + word[0].length);
          const r = range.getBoundingClientRect(), d = c.getImageData(r.x, r.y + r.height / 4, r.width, r.height / 2).data, back = [0, 0, 0];
          for (let i = 0; i < d.length; i++) if (i % 4 < 3) back[i % 4] += d[i] * 4 / d.length;
          return light([239, 236, 227].map((v, k) => v * .9 + back[k] * .1)) + .05 < 4.5 * (light(back) + .05);
        }).map(word => word[0]);
      }, plate);
      assert.deepEqual(faint, [], id + ' at ' + width + 'x' + height);
    }
  },

  async 'only the backdrop closes the Index'(open) {
    const page = await open('', {viewport: {width: 820, height: 1180}, hasTouch: true, reducedMotion: 'reduce'});
    await page.tap('#directory');
    await page.touchscreen.tap(500, 1172);
    assert.ok(await isOpen(page), 'a tap below the last link closed it');
    const title = await page.locator('.extra h3').boundingBox();
    await drag(page, [title.x + 60, title.y + 6], [60, title.y + 6]);
    assert.ok(await isOpen(page), 'a drag from the panel closed it');
    await page.touchscreen.tap(60, 600);
    assert.ok(!await isOpen(page), 'the backdrop did not close it');
  },

  async 'a mouse selects words and swipes artwork'(open) {
    const page = await open('#hotel', DESK);
    const words = await page.locator('.active p').boundingBox(), y = words.y + 12;
    await drag(page, [words.x + 2, y], [words.x + 250, y]);
    assert.equal(await world(page), 'hotel');
    assert.match(await page.evaluate(() => String(getSelection())), /only one guest/);
    await page.mouse.click(1000, 200);
    await drag(page, [1000, y], [words.x + 20, y]);
    assert.equal(await world(page), 'murmur');
    for (const part of ['h2', '.eyebrow']) {
      const from = await page.locator('.active ' + part).evaluate(box => {
        const ink = document.createRange();
        ink.selectNodeContents(box);
        const r = ink.getBoundingClientRect();
        return [r.right + 60, r.y + r.height / 2];
      });
      await drag(page, from, [from[0] - 200, from[1]]);
      assert.equal(await world(page), 'sky', 'a drag from beside the ' + part + ' did nothing');
      await page.click('#previous');
    }
  },

  async 'Back returns to the world you entered'(open) {
    const page = await open('', {init: () => {
      const replace = history.replaceState;
      window.writes = 0;
      history.replaceState = function (...args) { window.writes++; return replace.apply(this, args); };
    }});
    for (let i = 0; i < 123; i++) await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight');
    assert.ok(await page.evaluate(() => window.writes) < 100, 'more address changes than Safari allows');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/umbra/');
    await page.goBack();
    await page.waitForSelector('#umbra.active');
    await page.click('#next');
    await page.waitForFunction(() => location.hash === '#aftergrowth');
    await page.click('#directory');
    await page.click('#all a[href="murmur/"]');
    await page.waitForURL('**/murmur/');
    await page.goBack();
    await page.waitForSelector('#murmur.active');
  },

  async 'one finger moves an enlarged page'(open) {
    if (engine !== 'chromium') return; // Only Chromium can be sent a real pinch.
    const page = await open('#hotel', PHONE);
    const touch = await page.context().newCDPSession(page);
    const send = (type, ...touchPoints) => touch.send('Input.dispatchTouchEvent', {type, touchPoints});
    const glide = async (...paths) => {
      const at = k => paths.map(([x0, x1], id) => ({x: x0 + (x1 - x0) * k, y: 400, id}));
      await send('touchStart', ...at(0));
      for (let i = 1; i <= 12; i++) { await send('touchMove', ...at(i / 12)); await page.waitForTimeout(16); }
      await send('touchEnd');
      await page.waitForTimeout(400);
    };
    const left = () => page.evaluate(() => visualViewport.offsetLeft);
    await glide([180, 110], [210, 280]);
    const before = await left();
    await glide([120, 270]);
    assert.equal(await world(page), 'hotel');
    assert.ok(await left() < before - 20, 'the view did not move');
    for (let i = 0; i < 2; i++) await glide([80, 185], [310, 205]);
    await glide([300, 100]);
    assert.equal(await world(page), 'murmur');
  },

  async 'the original homepage fits and leads home'(open) {
    const page = await open('experiments.html', {viewport: {width: 1440, height: 900}});
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({width, height: 700});
      const [wide, card, heading, bar] = await page.evaluate(() => {
        const box = s => document.querySelector(s).getBoundingClientRect();
        return [document.documentElement.scrollWidth, box('.demo-card').right, box('h1').top, box('#navbar').bottom];
      });
      assert.ok(wide <= width && card <= width - 20, width + ' px: card ends at ' + card);
      assert.ok(heading >= bar, width + ' px: heading under the bar');
    }
    await page.waitForSelector('#loader.hidden', {state: 'attached'});
    await page.click('.logo');
    await page.waitForURL(root.href, {timeout: 5000});
  },

  async 'the earlier experiments open without JavaScript'(open) {
    const page = await open('', {javaScriptEnabled: false});
    await page.click('.noscript');
    await page.waitForURL('**/experiments.html');
    await page.click('.demo-card', {timeout: 5000});
    await page.waitForURL('**/transformer-viz.html');
  },
});
