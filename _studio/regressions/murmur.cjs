// Murmur: one flock in two windows, and the controls around it.
'use strict';
const assert = require('node:assert/strict');
const {run, root, engine} = require('./lib.cjs');
const away = new URL('404.html', root).href;

const until = (page, name, test, arg, timeout = 5000) => page.waitForFunction(test, arg, {timeout, polling: 50})
  .catch(() => { throw Error(name); });
const birds = (page, id, count, timeout) => until(page, 'Expected ' + count + ' in ' + id, ([id, n]) => document.getElementById(id).textContent === n, [id, String(count)], timeout);
const closed = async (page, name) => {
  if (!page.isClosed()) await page.waitForEvent('close', {timeout: 5000}).catch(() => { throw Error(name); });
};
const label = page => page.getAttribute('#freeze', 'aria-label');
async function pair(page) {
  const [night] = await Promise.all([page.waitForEvent('popup'), page.click('#open')]);
  await birds(night, 'moonCount', 173, 15000);
  return night;
}
// The share of the drawn birds in the last fortieth of daylight, where the other half was.
const edge = page => page.$eval('#day .sky', sky => {
  const {width, height} = sky, ink = (x, w) => sky.getContext('2d').getImageData(x, 0, w, height).data.reduce((sum, v, i) => sum + (i % 4 === 3 && v > 0), 0);
  const strip = Math.round(width / 40);
  return ink(width - strip, strip) / ink(0, width);
});

run({
  async 'either window can slow the shared flock without resuming it'(open) {
    const page=await open('murmur/'),night=await pair(page);
    await night.click('#freeze');
    await until(page,'still moving',()=>document.getElementById('freeze').title==='Resume flight');
    await page.click('#speed');
    await until(night,'speed differs',()=>document.getElementById('speed').textContent==='¼×');
    assert.equal(await label(night),'Resume flight');
    await night.click('#speed');
    await until(page,'still slow',()=>document.getElementById('speed').textContent==='1×');
    assert.equal(await label(page),'Resume flight');
  },
  async 'a single drag can cross the divider in either direction'(open) {
    const page = await open('murmur/', {viewport:{width:390,height:760}});
    await page.click('#split');
    for (const [from,to,id] of [[210,545,'moonCount'],[545,210,'sunCount']]) {
      await page.mouse.move(150,from); await page.mouse.down();
      await page.mouse.move(150,to,{steps:10}); await page.mouse.up();
      await birds(page,id,347,12000);
    }
  },
  async 'night closes when daylight goes away'(open) {
    const page = await open('murmur/');
    let night = await pair(page);
    await page.reload();
    await closed(night, 'Night stayed open after a reload of daylight');
    night = await pair(page);
    await page.click('.back');
    await closed(night, 'Night stayed open after daylight left');
  },

  async 'birds come home when night goes away'(open) {
    const page = await open('murmur/'), night = await pair(page);
    await night.click('#toNight');
    await birds(page, 'sunCount', 0, 10000);
    await night.goto(away);
    await birds(page, 'sunCount', 347, 9000);
    assert(await page.isVisible('#open'));
    // Daylight starts afresh, so the window that comes back is on its own.
    await page.reload();
    await night.goBack();
    await night.waitForSelector('#notice:visible');
    assert.equal(await night.innerText('#sunCount'), '347');
    assert.equal(await night.title(), 'Murmur · 347 in daylight');
  },

  async 'night can come back'(open) {
    const page = await open('murmur/'), night = await pair(page);
    for (let i = 0; i < 3; i++) {
      await night.click('.back');
      await birds(page, 'sunCount', 347, 3000);
      await night.waitForLoadState();
      await night.goBack();
      await birds(night, 'moonCount', 173, 6000);
      assert(await night.isHidden('#notice'));
    }
    await night.click('#toNight');
    await birds(page, 'sunCount', 0, 10000);
  },

  async 'One sky holds when night comes back'(open) {
    const page = await open('murmur/'), night = await pair(page);
    const join = async back => {
      await page.waitForTimeout(300);
      await page.click('#join');
      await back();
      await page.waitForTimeout(2000);
      assert.deepEqual([await page.getAttribute('body', 'class'), await page.innerText('#sunCount')], ['', '347']);
    };
    await night.goto(away);
    await join(() => night.goBack());
    await night.close();
    const next = await pair(page);
    await page.context().route('**/murmur/sky.js', route => setTimeout(() => route.continue().catch(() => {}), 1500));
    const loaded = next.reload();
    await join(() => loaded);
  },

  async 'one flock when Split is pressed while night loads'(open) {
    for (const wait of [1500, 10500]) {
      const page = await open('murmur/');
      await page.context().route('**/murmur/sky.js', route => setTimeout(() => route.continue().catch(() => {}), wait));
      const [night] = await Promise.all([page.waitForEvent('popup'), page.click('#open', {noWaitAfter: true})]);
      if (wait < 9000) await page.click('#split');
      await page.waitForSelector('body.split', {timeout: 12000});
      await closed(night, 'Night stayed open beside a split sky, ' + wait);
      await birds(page, 'moonCount', 173, 8000);
      assert.equal(await page.getAttribute('body', 'class'), 'split');
    }
  },

  async 'space pauses after a button has been clicked'(open) {
    const page = await open('murmur/');
    for (const close of [() => page.click('#close'), () => page.keyboard.press('Escape').then(() => page.waitForTimeout(200))]) {
      const before = await label(page);
      await page.click('#guide');
      await close();
      await page.keyboard.press('Space');
      assert(await page.isHidden('#notes'), 'Space opened the field guide');
      assert.notEqual(await label(page), before);
    }
    await page.click('#split');
    await page.click('#toNight');
    await page.keyboard.press('Space');
    assert.equal(await label(page), 'Resume flight');
    // A button reached with the keyboard keeps its own Space.
    await page.focus('#toDay');
    await page.keyboard.press('Enter');
    assert.equal(await label(page), 'Pause flight');
    await page.keyboard.press('Space');
    assert.equal(await label(page), 'Pause flight');
  },

  async 'the field guide stays open while it is read'(open) {
    const page = await open('murmur/');
    await page.click('#guide');
    const [first, second] = await page.$$eval('#notes p', list => list.slice(0, 2).map(p => { const r = p.getBoundingClientRect(); return [r.left + 40, r.top + 12]; }));
    await page.mouse.move(...first);
    await page.mouse.down();
    await page.mouse.move(...second, {steps: 8});
    await page.mouse.up();
    assert(await page.isVisible('#notes'), 'Selecting text closed the guide');
    const box = await page.locator('#notes').boundingBox();
    await page.mouse.click(box.x + 14, box.y + box.height / 2);
    assert(await page.isVisible('#notes'), 'The margin closed the guide');
    await page.mouse.click(box.x - 40, box.y + box.height / 2);
    assert(await page.isHidden('#notes'), 'The backdrop did not close the guide');
  },

  async 'paused birds still come home'(open) {
    const page = await open('murmur/');
    await page.click('#split');
    await birds(page, 'moonCount', 173, 8000);
    await page.click('#freeze');
    await page.click('#join');
    await page.waitForTimeout(2500);
    assert.ok(await edge(page) < .1, 'birds are stuck at the edge of daylight');
  },

  async 'birds cross the edge that faces the other window'(open) {
    const page = await open('murmur/');
    const day = {x: 0, y: 0, w: 2560, h: 700}, night = {y: 700, w: 940, h: 730};
    for (const [a, b, edge] of [[day, {...night, x: 0}, [0, 1]], [day, {...night, x: 810}, [0, 1]], [day, {...night, x: 1620}, [0, 1]],
      [{x: 0, y: 0, w: 1340, h: 820}, {x: 826, y: 0, w: 643, h: 840}, [1, 0]]])
      assert.deepEqual(await page.evaluate(([a, b]) => Flight.route(a, b), [a, b]), edge, 'night at ' + b.x);
  },

  async 'a call whistles once'(open) {
    if (engine === 'firefox') return;
    const page = await open('murmur/'), night = await pair(page);
    for (const p of [page, night]) await p.evaluate(() => {
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...at) { window.notes++; return start.apply(this, at); };
    });
    const heard = async (on, id) => {
      await Promise.all([page, night].map(p => p.evaluate(() => { window.notes = 0; })));
      await on.click(id);
      await page.waitForTimeout(400);
      return Promise.all([page, night].map(p => p.evaluate(() => window.notes)));
    };
    await page.click('#sound');
    await page.waitForSelector('#sound[aria-pressed=true]');
    assert.deepEqual(await heard(night, '#toNight'), [3, 0]);
    await night.click('#sound');
    await night.waitForSelector('#sound[aria-pressed=true]');
    assert.deepEqual(await heard(night, '#toNight'), [0, 3]);
    assert.deepEqual(await heard(page, '#toDay'), [3, 0]);
  },

  async 'labels clear the controls in a short split sky'(open) {
    const page = await open('murmur/');
    await page.click('#split');
    for (const [width, height] of [[770, 520], [900, 560], [1060, 590], [844, 390], [700, 560]]) {
      await page.setViewportSize({width, height});
      const [name, sound] = await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('#night .name p'));
        return [range, document.querySelector('#sound')].map(el => el.getBoundingClientRect().toJSON());
      });
      assert.ok(name.right < sound.left || name.left > sound.right || name.top > sound.top + 32 || name.bottom < sound.top, width + 'x' + height);
    }
  },

  async 'keyboard focus shows on the cream buttons'(open) {
    const page = await open('murmur/');
    for (const id of ['open', 'split', 'toDay', 'toNight']) {
      for (let i = 0; i < 9 && await page.evaluate(id => document.activeElement.id !== id, id); i++) await page.keyboard.press('Tab');
      assert.equal(await page.$eval('#' + id, el => getComputedStyle(el).outlineColor), 'rgb(255, 246, 223)', id);
      if (id === 'split') await page.keyboard.press('Enter');
    }
  }
});
