// Transformer page: attention computed from the words, the embedding plot, head buttons, phone layout and unusual text.
'use strict';
const assert = require('node:assert/strict');
const {run, PHONE} = require('./lib.cjs');
const path = 'transformer-viz.html';
const fox = 'The quick brown fox jumps over the lazy dog';
const link = 'see https://example.com/' + 'abcdefghij'.repeat(20) + ' now';

async function compute(page, text, mode) {
  if (text !== undefined) await page.fill('#inputText', text);
  if (mode) await page.selectOption('#modelSelect', mode);
  await page.getByRole('button', {name: 'Compute Attention'}).click();
}
const text = (page, id) => page.textContent(id);
// The weights as the page shows them in the tooltips, one row per word.
const weights = page => page.$$eval('.attention-cell', cells => {
  const values = cells.map(e => +e.title.match(/: ([\d.]+)$/)[1]), n = Math.sqrt(values.length);
  return Array.from({length: n}, (_, i) => values.slice(i * n, i * n + n));
});
const spread = (a, b) => Math.max(...a.flatMap((row, i) => row.map((v, j) => Math.abs(v - b[i][j]))));
// Contrast of an element's text against its own color over the page's dark background.
const contrast = (page, selector) => page.$$eval(selector, all => all.map(e => {
  const rgba = c => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return [r, g, b, a]; };
  const luminance = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const style = getComputedStyle(e), back = rgba(style.backgroundColor);
  const [a, b] = [rgba(style.color), back.slice(0, 3).map((v, i) => v * back[3] + [18, 22, 26][i] * (1 - back[3]))].map(luminance).sort((x, y) => y - x);
  return (a + .05) / (b + .05);
}));

run({
  'attention is computed from the words': async open => {
    const page = await open(path);
    const seen = {};
    for (const mode of ['simple', 'multihead', 'bert']) {
      await compute(page, fox, mode);
      const first = seen[mode] = await weights(page);
      for (const row of first) assert.ok(Math.abs(row.reduce((a, b) => a + b) - 1) < .006, 'A row does not add up to 1');
      await compute(page);
      assert.deepEqual(await weights(page), first, `${mode}: the same words gave other weights`);
      await compute(page, 'a small gray cat sleeps under the warm sun');
      assert.ok(spread(await weights(page), first) > .1, `${mode}: other words gave the same weights`);
    }
    assert.ok(spread(seen.simple, seen.bert) > .1);
    const [the] = seen.simple;
    assert.ok(the[6] > Math.max(...[1, 2, 3, 4, 5, 7, 8].map(j => the[j])), `"the" does not notice the other "the": ${the}`);
    await compute(page, 'the the the the the the', 'simple');
    for (const row of await weights(page)) for (const v of row) assert.ok(Math.abs(v - 1 / 6) < .08, `Equal words got unequal weights: ${row}`);
    assert.match(await text(page, '.info-panel'), /not trained/);
  },
  'the eight heads differ and can be read': async open => {
    const page = await open(path);
    await compute(page, fox, 'multihead');
    const heads = [];
    for (let h = 1; h <= 8; h++) { await page.getByRole('button', {name: 'Head ' + h}).click(); heads.push(await weights(page)); }
    for (let a = 0; a < 8; a++) for (let b = 0; b < a; b++) assert.ok(spread(heads[a], heads[b]) > .15, `Heads ${a + 1} and ${b + 1} look the same`);
    await page.mouse.move(0, 0); await page.waitForTimeout(400);
    assert.ok(Math.min(...await contrast(page, '.layer-btn:not(.active)')) > 4.5);
    assert.ok(Math.min(...await contrast(page, '.attention-cell')) > 4.4);
    await page.selectOption('#modelSelect', 'simple'); await page.getByRole('button', {name: 'Head 3'}).click();
    assert.equal(await text(page, '#numHeads'), '8');
  },
  'the plot shows the current words whole, joined by visible lines': async open => {
    const page = await open(path, {init: () => {
      const {fillText} = CanvasRenderingContext2D.prototype;
      window.labels = [];
      CanvasRenderingContext2D.prototype.fillText = function (t, x, y, max) {
        const half = Math.min(this.measureText(t).width, max || Infinity) / 2;
        labels.push([x - half, y - 10, x + half, y + 20, this.canvas.width, this.canvas.height]);
        fillText.apply(this, arguments);
      };
    }});
    const sixteen = 'we took the long road over the hill and then down to the sea before the storm';
    for (const words of [fox, sixteen, link, 'one']) {
      await compute(page, words);
      const cut = await page.evaluate(() => labels.splice(0).filter(([l, t, r, b, w, h]) => l < 0 || t < 0 || r > w || b > h).length);
      assert.equal(cut, 0, 'A point or label is cut off');
      if (words !== fox && words !== sixteen) continue;
      const line = await page.evaluate(() => {
        const [w, i, j] = attentionWeights[0].flatMap((row, i) => row.map((w, j) => [i === j ? 0 : w, i, j])).sort((a, b) => b[0] - a[0])[0];
        const [a, b] = [embeddings[i], embeddings[j]], c = document.getElementById('embeddingCanvas').getContext('2d');
        return c.getImageData((a.x + b.x) / 2, (a.y + b.y) / 2, 1, 1).data[1];
      });
      assert.ok(line > 90, `The strongest line is not visible: ${line}`);
    }
    const lit = await page.$eval('#embeddingCanvas', c => {
      const {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 1] > 60) n++;
      return n;
    });
    assert.ok(lit > 150 && lit < 500, `Earlier words are still there: ${lit}`);
  },
  'everything fits on phones and tablets': async open => {
    const page = await open(path, PHONE);
    for (const words of [fox, link]) {
      await compute(page, words, 'multihead');
      for (const width of [320, 390, 820, 1340]) {
        await page.setViewportSize({width, height: 844});
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `Wider than ${width}`);
      }
      await page.setViewportSize(PHONE.viewport);
    }
    await page.tap('.layer-btn:nth-child(5)');
    await page.tap('.layer-btn:nth-child(1)', {timeout: 3000});
    assert.equal(await text(page, '.layer-btn.active'), 'Head 1');
    const covered = await page.evaluate(() => {
      const covered = [];
      for (const e of document.querySelectorAll('.controls input, .controls select, .controls button')) {
        scrollTo(0, scrollY + e.getBoundingClientRect().top - 15);
        const {left, top, height} = e.getBoundingClientRect();
        if (document.elementFromPoint(left + 40, top + height / 2) !== e) covered.push(e.id || e.textContent);
      }
      return covered;
    });
    assert.deepEqual(covered, [], 'The Back link covers a control');
  },
  'a tap or hover shows the value and leaves the neighbors visible': async open => {
    const phone = await open(path, PHONE);
    await phone.fill('#inputText', 'one two three four five six seven eight nine ten eleven twelve');
    await phone.tap('.controls button'); await phone.tap('.attention-cell:nth-child(15)');
    const title = await phone.getAttribute('.attention-cell:nth-child(15)', 'title');
    assert.match(title, /^two → three: 0\.\d{3}$/);
    assert.ok((await phone.innerText('.vis-panel')).includes(title), 'The value is not shown');
    const page = await open(path);
    await compute(page, 'hello world');
    const box = () => page.locator('.attention-cell').first().boundingBox();
    await page.mouse.move(0, 0);
    const top = () => page.$eval('#attentionMatrix', e => e.getBoundingClientRect().top);
    const before = await box(), idle = await top();
    await page.hover('.attention-cell'); await page.waitForTimeout(400);
    assert.equal(await top(), idle, 'The heatmap moves when its value appears');
    assert.ok((await box()).width < before.width + 60, 'The cell covers its neighbors');
    assert.equal(await page.locator('.token.highlighted').count(), 1);
  },
  'blank text, long text and Random Example': async open => {
    const page = await open(path);
    const shown = () => page.$eval('.container', e => e.innerText);
    const before = await shown();
    for (const blank of ['   ', '\t', '']) { await compute(page, blank); assert.equal(await shown(), before); }
    await compute(page, Array.from({length: 300}, (_, i) => 'word' + i).join(' '));
    assert.ok((await page.locator('.attention-cell').first().boundingBox()).width > 3, 'The heatmap has vanished');
    assert.equal(await text(page, '#numTokens'), String(await page.locator('.token').count()));
    assert.match(await shown(), /first 128 of 300 words/);
    await page.fill('#inputText', fox);
    for (let i = 0; i < 30; i++) {
      const old = await page.inputValue('#inputText');
      await page.getByRole('button', {name: 'Random Example'}).click();
      assert.notEqual(await page.inputValue('#inputText'), old, 'The same example came again');
    }
    assert.doesNotMatch(await shown(), /first 128/);
  },
  'Back shows the result that belongs to the text in the box': async open => {
    const page = await open(path);
    await compute(page, 'hello big world', 'multihead');
    await page.click('.back-link'); await page.waitForLoadState(); await page.goBack();
    await page.waitForTimeout(500);
    const words = await page.inputValue('#inputText'), heads = await page.inputValue('#modelSelect') === 'multihead' ? '8' : '1';
    assert.equal((await page.locator('.token').allTextContents()).join(' '), words.toLowerCase());
    assert.equal(await text(page, '#numHeads'), heads);
  },
});
