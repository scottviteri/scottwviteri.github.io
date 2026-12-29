// Algorithmic Art: the five modes, presets, sliders, Randomize, Pause, phone layout, keyboard and restored choices.
'use strict';
const assert = require('node:assert/strict');
const {run, root, engine, PHONE} = require('./lib.cjs');
const path = 'algorithmic-art.html';
const modes = ['flowfield', 'particles', 'fractal', 'neural', 'waves'];
const presets = {Aurora: 'waves', Matrix: 'particles', Cosmic: 'flowfield', Electric: 'neural'};

const button = (page, name) => page.click('.controls button:has-text("' + name + '")');
// Five more frames; `time` starts again at zero with every mode, preset and Reset.
const drawing = page => page.evaluate(() => time + .045 * speed).then(until => page.waitForFunction(t => time > t, until, {timeout: 10000}));
// Brightness of single points, given as [x, y] pairs in page pixels.
const light = (page, points) => page.evaluate(points => {
  const {canvas} = drawingContext, d = canvas.width / width;
  return points.map(([x, y]) => Math.max(...drawingContext.getImageData(x * d, y * d, 1, 1).data.slice(0, 3)));
}, points);
const lit = page => page.evaluate(() => {
  const {data} = drawingContext.getImageData(0, 0, drawingContext.canvas.width, drawingContext.canvas.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (Math.max(data[i], data[i + 1], data[i + 2]) > 50) n++;
  return n;
});
const moving = page => page.evaluate(() => particles.filter(p => p.vel.mag() > .01).length / particles.length);

run({
  async 'every mode and preset draws and is described'(open) {
    const page = await open(path);
    const check = async mode => {
      await drawing(page);
      const [now, chosen, title, text, right] = await page.evaluate(() => [currentMode, artMode.selectedOptions[0].textContent, document.querySelector('.info-title').textContent, modeDescription.textContent, modeDescriptions[currentMode]]);
      assert.deepEqual([now, title, text], [mode, chosen, right]);
    };
    for (const [name, mode] of Object.entries(presets)) { await button(page, name); await check(mode); }
    for (const mode of modes) { await page.selectOption('#artMode', mode); await check(mode); }
  },

  async 'neurons differ in brightness'(open) {
    const page = await open(path);
    await button(page, 'Electric');
    await drawing(page);
    const layers = 4, column = 1340 / (layers + 1);
    const seen = await light(page, Array.from({length: 27}, (_, n) => [column, 30 * (n + 1)]));
    assert.ok(new Set(seen).size > 8 && Math.min(...seen) > 20, 'brightness ' + seen);
  },

  async 'the tree fits the window'(open) {
    const page = await open(path);
    await page.selectOption('#artMode', 'fractal');
    await drawing(page);
    const [trunk, beside, sky] = await light(page, [[670, 745], [600, 745], [670, 200]]);
    assert.ok(trunk > 100 && beside < 30 && sky < 30, 'trunk ' + trunk + ', beside it ' + beside + ', above it ' + sky);
    assert.deepEqual(await page.evaluate(() => [cols, rows]), [67, 41]);
  },

  async 'Randomize keeps the particles moving'(open) {
    const page = await open(path);
    for (let i = 0; i < 20; i++) {
      await button(page, 'Randomize');
      await drawing(page);
      assert.ok(await moving(page) > .9, await moving(page) + ' of the particles move');
      assert.equal(await page.evaluate(() => String(particles.length)), await page.textContent('#complexityValue'));
    }
    await page.setViewportSize({width: 1200, height: 700});
    await page.waitForFunction(() => width === 1200);
    assert.ok(await page.evaluate(() => cols * rows) < 20000);
  },

  async 'the particles do not all fade out together'(open) {
    const page = await open(path);
    await page.evaluate(() => { noLoop(); for (let i = 0; i < 490; i++) redraw(); });
    assert.ok(await lit(page) > 200, await lit(page) + ' lit pixels');
  },

  async 'Complexity and Scale change every mode'(open) {
    const page = await open(path);
    const picture = mode => page.evaluate(mode => {
      noLoop();
      currentMode = mode;
      const count = particles.length;
      particles = [];
      randomSeed(7);
      noiseSeed(7);
      for (let i = 0; i < count; i++) particles.push(new Particle());
      time = zoff = 0;
      background(10);
      for (let i = 0; i < 12; i++) redraw();
      return drawingContext.canvas.toDataURL();
    }, mode);
    for (const mode of modes) for (const id of ['complexity', 'scale']) {
      await page.focus('#' + id);
      await page.keyboard.press('Home');
      const low = await picture(mode);
      await page.keyboard.press('End');
      assert.ok(await picture(mode) !== low, id + ' does nothing in ' + mode);
      await page.locator('#' + id).fill(id === 'scale' ? '1' : '100');
    }
  },

  async 'a paused picture is held and a new choice plays'(open) {
    const page = await open(path), label = () => page.textContent('.button-group button');
    const choices = [() => page.selectOption('#artMode', 'waves'), () => button(page, 'Aurora'), () => button(page, 'Reset'), () => button(page, 'Randomize')];
    await page.selectOption('#artMode', 'waves');
    for (const choose of choices) {
      await drawing(page);
      await button(page, 'Pause');
      assert.match(await label(), /Play/);
      await choose();
      assert.match(await label(), /Pause/);
      await drawing(page);
      assert.ok(await lit(page) > 5e5);
    }
    await button(page, 'Pause');
    const before = await page.evaluate(() => drawingContext.canvas.toDataURL());
    await page.setViewportSize({width: 1200, height: 700});
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => drawingContext.canvas.toDataURL()) === before, 'the held picture changed');
    assert.deepEqual(await page.evaluate(() => { const {width, height} = drawingContext.canvas.getBoundingClientRect(); return [width, height]; }), [1200, 700]);
    await button(page, 'Play');
    await drawing(page);
    assert.deepEqual(await page.evaluate(() => [width, height]), [1200, 700]);
  },

  async 'the frame rate is kept up to date in slow modes'(open) {
    const page = await open(path);
    const updates = await page.evaluate(() => new Promise(done => {
      let n = 0;
      frameRate(5);
      new MutationObserver(() => n++).observe(fps, {childList: true});
      setTimeout(() => done(n), 2500);
    }));
    assert.ok(updates >= 2, updates + ' updates in 2.5 seconds');
  },

  async 'on phones the panel leaves room for the art and the way home'(open) {
    for (const width of [390, 360, 320]) {
      const page = await open(path, {...PHONE, viewport: {width, height: 780}});
      const [link, panel] = await page.evaluate(() => ['.back-link', '.controls'].map(s => document.querySelector(s).getBoundingClientRect().toJSON()));
      assert.ok(panel.top >= link.bottom && panel.left >= 0 && panel.right <= width, 'the panel covers the link at ' + width);
      assert.ok(panel.height * panel.width < .5 * width * 780, 'the panel covers the art at ' + width);
      for (const [w, h] of [[780, width], [width, 780]]) {
        await page.setViewportSize({width: w, height: h});
        await page.waitForFunction(w => window.width === w, w);
        await page.waitForTimeout(200);
        assert.equal(await page.evaluate(() => innerWidth), w, 'the page is zoomed out after turning the phone');
      }
      await page.touchscreen.tap(link.left + link.width / 2, link.top + link.height / 2);
      await page.waitForURL(/\/(index\.html)?$/);
    }
  },

  async 'colours and sliders work from the keyboard'(open) {
    const page = await open(path), found = new Set(), tab = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(tab);
      const [name, slider, ring] = await page.evaluate(() => { const e = document.activeElement; return [e.getAttribute('aria-label'), e.type === 'range', getComputedStyle(e).outlineStyle]; });
      if (slider) assert.notEqual(ring, 'none', 'no focus mark');
      if (!name) continue;
      await page.keyboard.press('Enter');
      found.add(await page.evaluate(() => colorScheme));
    }
    assert.deepEqual([...found], ['cyberpunk', 'vaporwave', 'sunset', 'monochrome']);
  },

  async 'the controls agree with the picture after a reload and Back'(open) {
    const page = await open(path);
    const agree = async () => {
      await drawing(page);
      const [shown, used] = await page.evaluate(() => {
        const value = id => document.getElementById(id).value, text = id => document.getElementById(id + 'Value').textContent;
        return [[artMode.value, value('complexity'), value('speed'), value('scale'), text('complexity'), text('speed')], [currentMode, String(complexity), String(speed), String(scale), String(complexity), speed.toFixed(1)]];
      });
      assert.deepEqual(shown, used);
    };
    const change = async () => {
      await page.selectOption('#artMode', 'fractal');
      for (const id of ['complexity', 'speed', 'scale']) { await page.focus('#' + id); await page.keyboard.press('End'); }
    };
    await change();
    await page.reload();
    await agree();
    await change();
    await page.click('.back-link');
    await page.waitForURL(/\/(index\.html)?$/);
    await page.goBack();
    await agree();
  },

  async 'the page says so when p5.js cannot load'(open) {
    const page = await open('experiments.html');
    await page.route('**/p5.min.js', route => route.abort());
    await page.goto(new URL(path, root).href);
    assert.match(await page.innerText('#canvas-container'), /did not load/);
  }
});
