// MusicAr-L's button and dialog, and the two listening pages beside the garden.
'use strict';
const assert = require('node:assert/strict');
const {run, root, PHONE} = require('./lib.cjs');

async function garden(open, options = {}) {
  const page = await open('sky/', {init: require('./sky-worker.js'), ...options});
  await page.waitForSelector('body.ready #engine[data-state=idle]');
  return page;
}
const until = (page, problem, test, arg) =>
  page.waitForFunction(test, arg, {timeout: 5000}).catch(() => { throw Error(problem); });
const frames = page => page.evaluate(async () => {
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
});
async function ask(page) {
  await page.click('#engine');
  await page.waitForSelector('#download[open]');
}
async function load(page) {
  await ask(page);
  await page.click('#load-model');
  await page.waitForSelector('#engine[data-state=ready]');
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
      for (let i = 0; i < 4; i++) {
        await ask(page);
        await frames(page);
        assert.deepEqual(await top('#download'), [0, 'cancel-model'], viewport.width);
        await page.tap('#cancel-model');
      }
      await load(page);
      for (let i = 0; i < 4; i++) {
        await page.tap('#duet');
        await frames(page);
        assert.deepEqual(await top('#partners'), [0, 'start-duet'], viewport.width);
        await page.tap('#cancel-duet');
      }
    }
  },
  async 'the choices stay in sight on a short screen'(open) {
    // Nothing loads, so the progress stays at 0%.
    const stalled = () => { window.Worker = class { postMessage() {} terminate() {} }; };
    const inside = page => page.evaluate(() => {
      const box = document.querySelector('#download').getBoundingClientRect();
      return ['cancel-model', 'load-model', 'hide-model', 'model-progress', 'model-amount'].filter(id => {
        const r = document.getElementById(id).getBoundingClientRect();
        return r.height && r.top >= box.top && r.bottom <= Math.min(box.bottom, innerHeight);
      });
    });
    for (const viewport of [{width: 844, height: 390}, {width: 667, height: 320}, {width: 320, height: 480}, {width: 1340, height: 820}]) {
      const page = await garden(open, {...PHONE, viewport, init: stalled});
      await ask(page);
      await frames(page);
      assert.deepEqual(await inside(page), ['cancel-model', 'load-model'], viewport.width);
      // The last link can still be read above them.
      await page.focus('#download a:last-of-type');
      const clear = await page.evaluate(() => {
        const [link] = [...document.querySelectorAll('#download a')].at(-1).getClientRects();
        return link.bottom <= document.querySelector('#cancel-model').getBoundingClientRect().top;
      });
      assert(clear, viewport.width + ' covers a focused link');
      await page.click('#load-model');
      await frames(page);
      assert.deepEqual(await inside(page), ['cancel-model', 'hide-model', 'model-progress', 'model-amount'], viewport.width);
    }
  },
  async 'a first phrase points to Duet'(open) {
    const shown = () => {
      const notice = document.querySelector('#model-notice');
      return notice.hidden ? '' : notice.textContent;
    };
    // A finished phrase takes a second to fade.
    const after = async page => {
      await page.waitForTimeout(1800);
      return page.evaluate(shown);
    };
    const pointer = (page, where) => page.waitForFunction(shown, null, {timeout: 5000})
      .then(async () => assert.match(await page.evaluate(shown), /Choose Duet/, where), () => { throw Error('Nothing pointed to Duet ' + where); });
    let page = await garden(open);
    assert.equal(await page.evaluate(shown), '');
    await page.keyboard.press('q');
    await pointer(page, 'after a first phrase');
    // Once is enough.
    await page.waitForFunction(() => document.querySelector('#model-notice').hidden, null, {timeout: 9000});
    await page.keyboard.press('e');
    assert.equal(await after(page), '', 'twice');
    page = await garden(open, PHONE);
    await page.tap('#garden');
    await pointer(page, 'after a touch');
    // Not after seeing the offer, inside a loop or with the model ready.
    page = await garden(open);
    await ask(page);
    await page.click('#cancel-model');
    await page.keyboard.press('q');
    assert.equal(await after(page), '', 'after choosing to play solo');
    page = await garden(open);
    await page.click('#loop');
    await page.keyboard.press('q');
    assert.equal(await after(page), '', 'in a loop');
    page = await garden(open);
    await load(page);
    await page.click('#duet');
    await page.click('#solo');
    await page.keyboard.press('q');
    assert.doesNotMatch(await after(page), /Choose Duet/);
  },
  async 'the button says how much is left to load'(open) {
    const page = await garden(open);
    const text = () => page.textContent('#load-model');
    for (const [parts, label] of [[0, 'Load 269 MB'], [2, 'Resume download'], [9, 'Load saved model']]) {
      await page.evaluate(async n => {
        const cache = await caches.open('sky-musicar-7a864a793d29');
        for (let i = 0; i < n; i++) await cache.put('part-' + i, new Response('notes'));
      }, parts);
      await ask(page);
      await until(page, 'The button never said ' + label, t => document.querySelector('#load-model').textContent === t, label);
      await page.click('.remember');
      assert.equal(await text(), 'Load 269 MB');
      await page.click('.remember');
      assert.equal(await text(), label, 'after ticking the box again');
      await page.click('#cancel-model');
    }
  },
  async 'a failed load and a cancelled retry leave Solo playable'(open) {
    const page = await garden(open);
    await page.evaluate(() => { window.Worker = class { constructor() { throw Error('Missing worker'); } }; });
    await ask(page);
    await page.click('#load-model');
    await page.waitForSelector('#engine[data-state=error]');
    assert.equal(await page.getAttribute('#duet', 'data-mode'), 'solo');
    await ask(page);
    await page.click('#cancel-model');
    await page.waitForSelector('#engine[data-state=idle]');
    await page.keyboard.press('q');
    await until(page, 'Solo did not play', () => /^1 note /.test(document.querySelector('#memory-count').textContent));
  },
  async 'closing the duet dialog with a phrase waiting'(open) {
    const page = await garden(open);
    await load(page);
    await call(page);
    await page.click('#engine');
    await page.click('#cancel-duet');
    await frames(page);
    assert(await page.isVisible('#pass'), 'The turn was dropped');
    await page.click('#pass');
    await until(page, 'No reply', () => /answers|leads/.test(document.querySelector('#hint').textContent));
  },
  async 'a new response for the turn underway'(open) {
    const page = await garden(open);
    await load(page);
    await call(page);
    await until(page, 'MusicAr-L was not asked', () => calls.at(-1)?.response === 'continue');
    await page.click('#duet');
    await page.selectOption('#response', 'vary');
    await page.click('#cancel-duet');
    await until(page, 'MusicAr-L was not asked again', () => calls.at(-1)?.response === 'vary');
  },
  async 'removing a saved copy keeps the active player'(open) {
    const page = await garden(open);
    await page.evaluate(async () => {
      const cache = await caches.open('sky-musicar-7a864a793d29');
      await cache.put('part-0', new Response('notes'));
    });
    await load(page);
    await page.click('#help');
    await page.click('#remove-model');
    await until(page, 'The download is still there', () => /until you leave/.test(document.querySelector('#storage-model').textContent));
    assert.deepEqual(await page.evaluate(() => caches.keys()), []);
    await page.click('#dismiss');
    assert.equal(await page.getAttribute('#engine', 'data-state'), 'ready');
    await call(page);
  },
  async 'keyboard activation returns to the download and duet buttons'(open) {
    const page = await garden(open);
    for (const id of ['#engine', '#duet']) {
      await page.focus(id);
      for (const key of ['Enter', 'Space']) {
        await page.keyboard.press(key);
        await page.waitForSelector('#download[open]');
        await page.keyboard.press('Escape');
        await page.waitForSelector(id + ':focus');
      }
    }
  },
  async 'Back without a saved model starts in Solo'(open) {
    const page = await garden(open);
    await load(page);
    await page.click('.back');
    await page.waitForSelector('#engine', {state: 'detached'});
    await page.goBack();
    await page.waitForSelector('body.ready');
    await frames(page);
    assert.equal(await page.getAttribute('#engine', 'data-state'), 'idle');
    assert.equal(await page.getAttribute('#duet', 'data-mode'), 'solo');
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
