// Optimization Landscapes: runs and comparisons, Reset, convergence, the drawn surface, camera and restored choices.
'use strict';
const assert = require('node:assert/strict');
const {run, engine, PHONE} = require('./lib.cjs');
const path = 'optimization.html';
const names = ['sgd', 'momentum', 'adam', 'rmsprop'];
const surfaces = ['rosenbrock', 'beale', 'himmelblau', 'saddle', 'rastrigin'];
const minima = [[3, 2], [-2.805, 3.131], [-3.779, -3.283], [3.584, -1.848]];

// Repeatable starting points, and no pauses between the steps of a run.
const fast = () => {
  const later = setTimeout; let a = 20;
  window.setTimeout = (f, ms, ...rest) => later(f, ms === 50 ? 0 : ms, ...rest);
  Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
};
const press = (page, name) => page.click(`button:text-is("${name}")`);
const card = (page, name) => page.click(`[data-optimizer=${name}]`);
const done = page => page.waitForFunction(() => !isRunning, null, {timeout: 60000});
const go = async page => { await press(page, 'Run Optimization'); await done(page); };
const compare = async page => { await press(page, 'Compare All'); await page.waitForFunction(() => !isRunning && Object.keys(optimizerPaths).length === 4, null, {timeout: 60000}); };
const paths = page => page.evaluate(() => optimizerPaths);
const stats = page => page.$$eval('.stat-value', all => all.map(e => e.textContent).join(' '));
const loss = (page, p) => page.evaluate(p => lossFunctions[currentFunction](p.x, p.y), p);
const view = page => page.evaluate(() => [rotation, elevation]);
const farFromMinimum = p => Math.min(...minima.map(([x, y]) => Math.hypot(p.x - x, p.y - y)));
const count = (page, r, g, b) => page.evaluate(([r, g, b]) => {
  const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 60) n++;
  return n;
}, [r, g, b]);
async function drag(page, dx, dy) {
  await page.locator('#landscapeCanvas').scrollIntoViewIfNeeded();
  const box = await page.locator('#landscapeCanvas').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, {steps: 5}); await page.mouse.up();
}

run({
  'the first run finds a minimum': async open => {
    const page = await open(path, {init: fast});
    for (let i = 0; i < 15; i++) {
      await go(page);
      const {sgd} = await paths(page);
      assert.ok(farFromMinimum(sgd.at(-1)) < .1, `Run ${i} went from ${JSON.stringify(sgd[0])} to ${JSON.stringify(sgd.at(-1))}`);
      assert.equal(await page.textContent('#convergence'), 'Yes');
    }
  },
  'Compare All gives every optimizer the same start and keeps the chosen one': async open => {
    const page = await open(path, {init: fast});
    await compare(page);
    const first = await paths(page);
    for (const name of names) assert.deepEqual(first[name][0], first.sgd[0], name);
    for (const [name, ...color] of [['SGD', 255, 107, 0], ['Momentum', 0, 255, 136], ['Adam', 0, 136, 255], ['RMSprop', 255, 0, 255]]) {
      assert.ok(await count(page, ...color) > 40, `${name} cannot be seen`);
    }
    await go(page);
    const after = await paths(page);
    assert.deepEqual(names.filter(name => JSON.stringify(after[name]) !== JSON.stringify(first[name])), ['sgd']);
    await compare(page);
    assert.notDeepEqual((await paths(page)).sgd[0], first.sgd[0]);
  },
  'a card clicked during a run is for the next run': async open => {
    const page = await open(path);
    await page.selectOption('#function', 'beale');
    await press(page, 'Run Optimization'); await page.waitForTimeout(300);
    await card(page, 'adam'); await done(page);
    const all = await paths(page);
    assert.deepEqual(Object.keys(all), ['sgd']); assert.equal(all.sgd.length, 101);
  },
  'Reset and a new function stop what is running': async open => {
    const page = await open(path);
    const stops = [['Reset', () => press(page, 'Reset')], ['A new function', () => page.selectOption('#function', 'beale')]];
    for (const start of ['Run Optimization', 'Compare All']) for (const [name, stop] of stops) {
      await page.selectOption('#function', 'saddle');
      await press(page, start); await page.waitForTimeout(300);
      await stop(); await page.waitForTimeout(600);
      assert.deepEqual([await paths(page), await stats(page)], [{}, '- - 0 -'], `${name} during ${start}`);
    }
    await press(page, 'Compare All'); await page.waitForTimeout(200); await press(page, 'Reset');
    await press(page, 'Run Optimization'); await page.waitForTimeout(400);
    assert.ok((await paths(page)).sgd?.length > 5, 'Run did not start again'); await done(page);
    assert.deepEqual(Object.keys(await paths(page)), ['sgd']);
    await page.selectOption('#function', 'himmelblau');
    assert.equal(await stats(page), '- - 0 -', 'The old numbers stayed');
  },
  'Convergence says Yes only on flat ground': async open => {
    const page = await open(path, {init: fast});
    await go(page); assert.equal(await page.textContent('#convergence'), 'Yes');
    await page.focus('#steps'); await page.keyboard.press('Home');
    await go(page); assert.equal(await page.textContent('#convergence'), 'No', 'The earlier Yes stayed');
    await page.focus('#steps'); await page.keyboard.press('End');
    for (const [surface, name, runs] of [['saddle', 'momentum', 3], ['rosenbrock', 'adam', 20], ['himmelblau', 'momentum', 5]]) {
      await page.selectOption('#function', surface); await card(page, name);
      for (let i = 0; i < runs; i++) {
        await go(page);
        const p = (await paths(page))[name].at(-1), said = await page.textContent('#convergence');
        const slope = await page.evaluate(p => { const g = computeGradient(lossFunctions[currentFunction], p.x, p.y); return Math.hypot(g.x, g.y); }, p);
        if (surface === 'saddle') assert.equal(said, 'No'); else assert.ok(said === 'No' || slope < .2, `${surface}: Yes on a slope of ${slope}`);
        if (surface === 'himmelblau') assert.ok(farFromMinimum(p) < .1 && await loss(page, p) < .01, 'Himmelblau was not solved');
      }
    }
  },
  'every surface is complete, readable and inside the canvas': async open => {
    for (const size of [{}, PHONE]) {
      const page = await open(path, {init: fast, ...size});
      // On the border of the canvas only the background may be drawn, which is one colour along each row.
      const cut = () => page.evaluate(() => {
        const w = canvas.width, h = canvas.height, {data} = canvas.getContext('2d').getImageData(0, 0, w, h);
        const green = (x, y) => data[(y * w + x) * 4 + 1];
        for (let y = 0; y < h; y++) if (green(0, y) > 20 || green(w - 1, y) > 20) return true;
        for (let x = 0; x < w; x++) if (green(x, 0) > 20 || green(x, h - 1) > 20) return true;
        return false;
      });
      for (const surface of surfaces) {
        await page.selectOption('#function', surface);
        for (const turn of [0, 80, 80]) { await drag(page, turn, 0); assert.ok(!await cut(), `${surface} does not fit when turned by ${turn}`); }
        await drag(page, -160, 0);
        const seen = await page.evaluate(() => { const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); return data.filter((v, i) => i % 4 === 1 && v > 90).length; });
        assert.ok(seen > 5000, `${surface} is hardly visible`);
      }
      await page.selectOption('#function', 'saddle'); await card(page, 'momentum'); await go(page);
      assert.ok(await count(page, 255, 255, 255) > 8, 'The end of the path on the saddle is not drawn');
      await page.close();
    }
  },
  'dragging ends at the release, wherever it is': async open => {
    const page = await open(path), box = await page.locator('#landscapeCanvas').boundingBox();
    const [x0, y0] = await view(page);
    await page.mouse.move(box.x + 60, box.y + 100); await page.mouse.down();
    await page.mouse.move(box.x - 15, box.y + 140, {steps: 4}); await page.mouse.up();
    const held = await view(page); assert.ok(held[0] < x0 && held[1] < y0, 'The drag did not turn the view');
    await page.mouse.move(box.x + 200, box.y + 60, {steps: 4});
    assert.deepEqual(await view(page), held);
  },
  'a finger turns the surface sideways and scrolls the page up and down': async open => {
    if (engine !== 'chromium') return; // Only Chromium can be sent a real swipe.
    const page = await open(path, PHONE), touch = await page.context().newCDPSession(page);
    const swipe = async (dx, dy) => {
      const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', {type, touchPoints});
      await send('touchStart', [{x: 190, y: 500}]);
      for (let i = 1; i <= 8; i++) { await send('touchMove', [{x: 190 + dx * i / 8, y: 500 + dy * i / 8}]); await page.waitForTimeout(20); }
      await send('touchEnd', []); await page.waitForTimeout(200);
    };
    const [before] = await view(page); await swipe(120, 0);
    const turned = await view(page); assert.ok(turned[0] > before + .5, `Turned from ${before} to ${turned[0]}`);
    assert.equal(await page.evaluate(() => scrollY), 0);
    for (const dx of [0, 20]) {
      await page.evaluate(() => scrollTo(0, 0)); await swipe(dx, -200);
      assert.ok(await page.evaluate(() => scrollY) > 80, 'The page did not scroll');
      assert.deepEqual(await view(page), turned, 'Scrolling the page moved the surface');
    }
  },
  'the cards work from the keyboard': async open => {
    const page = await open(path), reached = [];
    const pressed = () => page.$$eval('.optimizer-card', all => all.filter(e => e.getAttribute('aria-pressed') === 'true' && e.classList.contains('active')).map(e => e.dataset.optimizer));
    await page.focus('button:text-is("Compare All")');
    for (const [i, name] of names.entries()) {
      await page.keyboard.press(engine === 'webkit' ? 'Alt+Tab' : 'Tab'); await page.keyboard.press(i % 2 ? 'Enter' : 'Space');
      assert.deepEqual(await pressed(), [name]); reached.push(await page.evaluate(() => selectedOptimizer));
    }
    assert.deepEqual(reached, names);
  },
  'after a reload or Back the controls show what is used': async open => {
    const page = await open(path);
    const agrees = async when => {
      const [shown, used] = await page.evaluate(() => [[document.getElementById('function').value, +learningRate.value, +steps.value], [currentFunction, +lrValue.textContent, +stepsValue.textContent]]);
      assert.deepEqual(used, shown, when);
    };
    const change = async () => { await page.selectOption('#function', 'rastrigin'); for (const id of ['learningRate', 'steps']) { await page.focus('#' + id); await page.keyboard.press('End'); } };
    await agrees('At the start');
    await change(); await page.reload(); await agrees('After a reload');
    await change(); await page.click('.back-link'); await page.waitForURL(/index/); await page.goBack(); await page.waitForTimeout(300); await agrees('After Back');
  },
  'menus are readable and the link home stays at the top': async open => {
    const page = await open(path);
    const [r, g, b, a = 1] = await page.$eval('#function option', e => getComputedStyle(e).backgroundColor.match(/[\d.]+/g).map(Number));
    assert.ok(a === 1 && Math.max(r, g, b) < 60, 'White text on a light menu');
    await page.evaluate(() => scrollTo(0, 400));
    assert.ok((await page.locator('.back-link').boundingBox()).y < 0);
  },
});
