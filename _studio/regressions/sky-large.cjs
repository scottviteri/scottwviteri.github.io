// MusicAr-L's menu and dialog, and the two listening pages beside the garden.
'use strict';
const assert = require('node:assert/strict');
const {run, root, PHONE} = require('./lib.cjs');

// Stand in for the 269 MB model. sky-long.cjs downloads the real one.
function pretend({small, large}) {
  const Real = Worker;
  window.parts = 9;
  window.asked = [];
  window.Worker = class extends Real {
    constructor(url) {
      const model = url.startsWith('large/');
      if (!(model ? large : small)) throw Error('Missing worker');
      super(url);
      this.model = model;
    }
    async postMessage(data) {
      if (!this.model) return super.postMessage(data);
      if (data.input) asked.push(data.input.response);
      if (!data.load) return;
      const cache = await caches.open(data.cacheName);
      for (let i = 0; i < parts; i++) await cache.put('part-' + i, new Response('notes'));
      this.onmessage({data: {ready: true, saved: true}});
    }
  };
}
async function garden(open, {small = true, large = true, ...options} = {}) {
  const page = await open('sky/', {init: pretend, arg: {small, large}, ...options});
  await page.waitForSelector(`body.ready #engine[data-state=${small ? 'ready' : 'fallback'}]`);
  return page;
}
const until = (page, problem, test, arg) =>
  page.waitForFunction(test, arg, {timeout: 5000}).catch(() => { throw Error(problem); });
const frames = page => page.evaluate(async () => {
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
});
const partner = page => page.inputValue('#engine');
async function ask(page) {
  await page.selectOption('#engine', 'musicar');
  await page.waitForSelector('#download[open]');
}
async function load(page) {
  await ask(page);
  await page.click('#load-model');
  await page.waitForSelector('#engine[title*=local]');
}
// Play a note to a flower that waits until it is passed the turn.
async function call(page) {
  await page.click('#duet');
  await page.click('input[value=me] + span');
  await page.selectOption('#timing', 'cue');
  await page.click('#start-duet');
  await page.keyboard.press('q');
  await page.waitForSelector('#pass:visible');
}
const listen = async (open, name) => {
  const page = await open('sky/' + name + '.html');
  await page.waitForSelector('#both:enabled');
  return page;
};

run({
  async 'the dialogs open at their titles'(open) {
    for (const viewport of [{width: 844, height: 340}, {width: 320, height: 568}]) {
      const page = await garden(open, {...PHONE, viewport});
      const top = id => page.evaluate(id => [document.querySelector(id).scrollTop, document.activeElement.id], id);
      await load(page);
      for (let i = 0; i < 4; i++) {
        await page.tap('#duet');
        await frames(page);
        assert.deepEqual(await top('#partners'), [0, 'start-duet'], viewport.width);
        await page.tap('#cancel-duet');
      }
      for (let i = 0; i < 4; i++) {
        await page.selectOption('#engine', 'quartet');
        await ask(page);
        await frames(page);
        assert.deepEqual(await top('#download'), [0, 'cancel-model'], viewport.width);
        await page.tap('#cancel-model');
      }
    }
  },
  async 'the button says how much is left to load'(open) {
    const page = await garden(open);
    const text = () => page.textContent('#load-model');
    for (const [parts, label] of [[0, 'Load 269 MB'], [2, 'Resume download'], [9, 'Load saved model']]) {
      await page.evaluate(n => { parts = n; }, parts);
      await load(page);
      await ask(page);
      await until(page, 'The button never said ' + label, t => document.querySelector('#load-model').textContent === t, label);
      await page.click('.remember');
      assert.equal(await text(), 'Load 269 MB');
      await page.click('.remember');
      assert.equal(await text(), label, 'after ticking the box again');
      await page.click('#cancel-model');
    }
  },
  async 'Go back after a failed load'(open) {
    for (const small of [true, false]) {
      const page = await garden(open, {small, large: false});
      const playing = small ? 'quartet' : 'original';
      await page.selectOption('#engine', 'original');
      await ask(page);
      await page.click('#load-model');
      assert.equal(await partner(page), playing);
      await ask(page);
      await page.click('#cancel-model');
      assert.equal(await partner(page), playing, 'after Go back');
    }
  },
  async 'Go back with a phrase waiting'(open) {
    const page = await garden(open);
    await call(page);
    await ask(page);
    await page.click('#cancel-model');
    await frames(page);
    assert(await page.isVisible('#pass'), 'The turn was dropped');
    await page.click('#pass');
    await until(page, 'No reply', () => /answers|leads/.test(document.querySelector('#hint').textContent));
  },
  async 'a new response for the turn underway'(open) {
    const page = await garden(open);
    await load(page);
    await call(page);
    await until(page, 'MusicAr-L was not asked', () => asked.at(-1) === 'continue');
    await page.click('#duet');
    await page.selectOption('#response', 'vary');
    await page.click('#cancel-duet');
    await until(page, 'MusicAr-L was not asked again', () => asked.at(-1) === 'vary');
  },
  async 'the guide forgets a removed download'(open) {
    const page = await garden(open);
    await load(page);
    await page.click('#help');
    await page.click('#remove-model');
    await until(page, 'The download is still there', () => /until you switch/.test(document.querySelector('#storage-model').textContent));
    await page.click('#dismiss');
    await page.selectOption('#engine', 'original');
    await page.click('#help');
    assert.equal(await page.textContent('#storage-model'), '');
  },
  async 'arrow keys reach every partner'(open) {
    const page = await garden(open);
    const press = async (key, value, asking = false) => {
      await page.keyboard.press(key);
      await until(page, key + ' did not reach ' + value, ([value, asking]) =>
        document.querySelector('#engine').value === value && document.querySelector('#download').open === asking, [value, asking]);
    };
    await page.focus('#engine');
    await press('ArrowDown', 'original');
    for (let i = 0; i < 2; i++) {
      await press('ArrowDown', 'musicar', true);
      await press('Escape', 'original');
    }
    await press('ArrowUp', 'quartet');
  },
  // Chromium fills forms in again after the scripts have run.
  async 'Back starts with Quartet AI'(open) {
    const page = await garden(open);
    await load(page);
    await page.click('.back');
    await page.waitForSelector('#engine', {state: 'detached'});
    await page.goBack();
    await page.waitForSelector('body.ready');
    await frames(page);
    assert.equal(await partner(page), 'quartet');
  },
  async 'Back to a listening page'(open) {
    for (const name of ['memory', 'continuation']) {
      const page = await listen(open, name);
      const state = () => page.evaluate(() =>
        [document.querySelector('input:checked').value, document.querySelector('#now').textContent]);
      const short = await state();
      await page.click('fieldset label:nth-of-type(2)');
      const long = await state();
      await page.click('nav a');
      await page.waitForSelector('#engine');
      await page.goBack();
      await page.waitForSelector('#both:enabled');
      await frames(page);
      const now = await state();
      assert.deepEqual(now, now[0] === 'long' ? long : short, name);
    }
  },
  async 'a short take starts at the last call'(open) {
    for (const name of ['memory', 'continuation']) {
      const page = await listen(open, name);
      await page.evaluate(() => {
        const now = document.querySelector('#now');
        window.said = [];
        new MutationObserver(() => said.push(now.textContent)).observe(now, {childList: true});
      });
      for (const [id, words] of [['#low', 'A · Same last call'], ['#high', 'B · Same last call']]) {
        await page.click(id);
        await until(page, 'Never said ' + words, words => said.includes(words), words);
      }
      const said = await page.evaluate(() => window.said.filter(s => /^[AB] /.test(s)));
      assert.deepEqual(said, ['A · Same last call', 'B · Same last call'], name);
    }
  },
  // A cached copy must never answer for a newer file.
  async 'one version number for each file'(open) {
    const {request} = await open('sky/memory.html');
    const versions = {}, wrong = [];
    const read = async path => {
      const text = await (await request.get(new URL(path, root).href)).text();
      for (const [, file, v] of text.matchAll(/([\w./-]+\.(?:js|css))\?v=(\d+)/g)) {
        const url = new URL(file, new URL(path, root)).href;
        if (!versions[url]) {
          versions[url] = v;
          await read(url);
        } else if (versions[url] !== v) wrong.push(path + ' asks for ' + file + '?v=' + v + ', not ' + versions[url]);
      }
    };
    for (const page of ['index', 'memory', 'continuation']) await read('sky/' + page + '.html');
    assert(Object.keys(versions).length > 20);
    assert.deepEqual(wrong, []);
  },
});
