// Neural Network Builder: learning, backpropagation, layer changes, training controls, fields, datasets and layout.
'use strict';
const assert = require('node:assert/strict');
const {run, PHONE} = require('./lib.cjs');
const path = 'neural-network.html';

// Repeatable random numbers, so that training goes the same way each time.
const seed = () => {
  let a = 7;
  Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
};
const text = (page, id) => page.textContent(id);
const number = async (page, id) => parseFloat(await text(page, id));
const button = (page, name) => page.click(`button:text-is("${name}")`);
const type = async (page, id, value) => { await page.fill(id, value); await page.press(id, 'Tab'); };
const finished = page => page.waitForFunction(() => document.getElementById('statusText').textContent === 'Training complete', null, {timeout: 60000});
const epoch = (page, n) => page.waitForFunction(n => currentEpoch >= n, n);
const painted = (page, id) => page.$eval(id, c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v).length);
async function layer(page, neurons, activation) {
  await type(page, '#neurons', String(neurons)); await page.selectOption('#activation', activation); await button(page, 'Add Layer');
}
// The list, the drawing and the network must describe the same layers, and every layer must fit the one before it.
async function sound(page) {
  const state = await page.evaluate(() => ({
    listed: networkLayers.map(l => l.neurons), rows: document.querySelectorAll('.layer-item').length,
    real: network.layers.map(l => [l.weights.length, l.bias.length]), finite: network.layers.every(l => l.weights.flat().every(isFinite)),
  }));
  assert.equal(state.rows, state.listed.length);
  assert.deepEqual(state.real, state.listed.slice(1).map((n, i) => [state.listed[i], n]));
  assert.ok(state.finite, 'A weight is not a number');
  assert.doesNotMatch(await text(page, '#lossValue') + await text(page, '#activationGrid'), /NaN/);
  return state.listed;
}

run({
  'Add Layer and Start Training learn each dataset': async open => {
    const page = await open(path, {init: seed});
    for (const dataset of ['xor', 'circles', 'moons']) {
      await button(page, 'Clear Network'); await page.selectOption('#dataset', dataset);
      await button(page, 'Add Layer'); await button(page, 'Start Training'); await finished(page);
      assert.deepEqual(await sound(page), [2, 16, 1]);
      assert.ok(await number(page, '#accuracyValue') >= 95, `${dataset}: ${await text(page, '#accuracyValue')}`);
      assert.ok(await painted(page, '#lossCanvas') > 200, 'The loss chart is empty');
    }
  },
  'Auto-Generate learns in nearly every run': async open => {
    const page = await open(path, {init: seed});
    for (const dataset of ['xor', 'circles', 'moons']) {
      await page.selectOption('#dataset', dataset);
      const learned = await page.evaluate(async () => {
        const epochs = document.getElementById('epochs').value;
        let learned = 0;
        for (let i = 0; i < 25; i++) {
          autoArchitecture();
          window.drawNetwork = window.drawLossChart = window.updateActivations = () => {};
          for (let e = 0; e < epochs; e++) await trainStep();
          if (dataset.filter((d, i) => (network.forward(d)[0] > .5) === (labels[i][0] > .5)).length >= dataset.length * .95) learned++;
        }
        return learned;
      });
      assert.ok(learned >= 22, `${dataset}: ${learned} of 25`);
    }
  },
  'a last layer of one neuron learns with the ReLU left in the menu': async open => {
    const page = await open(path, {init: seed});
    for (let i = 0; i < 6; i++) {
      await button(page, 'Clear Network');
      await layer(page, 16, 'relu'); await layer(page, 1, 'relu'); await button(page, 'Start Training'); await finished(page);
      assert.deepEqual(await sound(page), [2, 16, 1]);
      assert.deepEqual(await page.evaluate(() => [networkLayers.at(-1).activation, network.layers.at(-1).activation]), ['sigmoid', 'sigmoid']);
      assert.equal(await text(page, '#accuracyValue'), '100%', `Run ${i + 1}`);
    }
  },
  'a single softmax neuron becomes a trainable binary output': async open => {
    const page = await open(path, {init: seed});
    await button(page, 'Clear Network');
    await layer(page, 4, 'relu'); await layer(page, 1, 'softmax');
    await button(page, 'Single Step');
    assert.deepEqual(await sound(page), [2, 4, 1]);
    assert.match(await text(page, '.layer-item:last-child .layer-details'), /sigmoid/);
    assert.ok(await page.evaluate(() => dataset.every(x => network.forward(x)[0] < 1)));
  },
  'one step follows the true gradient for every activation': async open => {
    const page = await open(path, {init: seed});
    await page.focus('#learningRate'); await page.keyboard.press('Home');
    for (const activation of await page.$$eval('#activation option', o => o.map(e => e.value))) {
      await button(page, 'Clear Network');
      await layer(page, 7, activation); await layer(page, 5, activation); await layer(page, 1, 'sigmoid');
      const slopes = await page.evaluate(() => {
        const loss = () => dataset.reduce((sum, d, i) => sum - Math.log(Math.abs(1 - labels[i][0] - network.forward(d)[0])), 0) / dataset.length;
        window.start = network.layers.map(l => l.weights.map(row => [...row]));
        return network.layers.map(l => l.weights.map(row => row.map((w, j) => {
          row[j] = w + 1e-5; const up = loss(); row[j] = w - 1e-5; const down = loss(); row[j] = w;
          return (up - down) / 2e-5;
        })));
      });
      await button(page, 'Single Step');
      const steps = await page.evaluate(() => network.layers.map((l, i) => l.weights.map((row, k) => row.map((w, j) => (start[i][k][j] - w) / .001))));
      slopes.forEach((slope, i) => {
        const a = slope.flat(), b = steps[i].flat(), size = Math.hypot(...a);
        assert.ok(Math.hypot(...a.map((v, k) => v - b[k])) < size * .001 + 1e-6, `${activation}, layer ${i + 1}`);
      });
    }
  },
  'layers can be added and removed at any time': async open => {
    const page = await open(path, {init: seed});
    await type(page, '#epochs', '40');
    for (const during of [false, true]) for (const index of [1, 2, 3]) {
      await button(page, 'Auto-Generate');
      if (during) { await button(page, 'Start Training'); await epoch(page, 5); }
      await page.click(`.layer-item:nth-child(${index + 1}) .remove-btn`);
      if (!during) await button(page, 'Start Training');
      await finished(page);
      assert.deepEqual(await sound(page), [[2, 6, 1], [2, 8, 1], [2, 8, 6, 1]][index - 1]);
    }
    await button(page, 'Start Training'); await epoch(page, 5); await button(page, 'Add Layer'); await finished(page);
    assert.deepEqual(await sound(page), [2, 8, 6, 16, 1]);
  },
  'Start, Pause and Clear keep count and tell the truth': async open => {
    const page = await open(path, {init: seed}), status = () => text(page, '#statusText');
    await type(page, '#epochs', '1000'); await button(page, 'Auto-Generate');
    await page.evaluate(() => { window.seen = []; const step = trainStep; window.trainStep = () => { seen.push(currentEpoch); return step(); }; });
    await button(page, 'Start Training'); await button(page, 'Start Training'); await epoch(page, 15);
    await button(page, 'Pause'); await page.waitForTimeout(150);
    const held = await number(page, '#epochValue'); assert.equal(await status(), 'Paused');
    await page.evaluate(() => { startTraining(); pauseTraining(); startTraining(); }); await epoch(page, held + 15);
    const seen = await page.evaluate(() => window.seen);
    assert.deepEqual(seen, seen.map((_, i) => i + 1));
    await button(page, 'Clear Network'); await page.waitForTimeout(150);
    assert.equal(await status(), 'Ready to train');
    assert.deepEqual([await number(page, '#epochValue'), await number(page, '#lossValue'), await painted(page, '#lossCanvas'), await text(page, '#activationGrid')], [0, 0, 0, '']);
    const said = page.waitForEvent('dialog').then(d => { d.accept(); return d.message(); });
    await button(page, 'Single Step'); assert.match(await said, /Please add layers/);
  },
  'the learning rate follows the slider during training': async open => {
    const page = await open(path);
    await type(page, '#epochs', '1000'); await button(page, 'Auto-Generate'); await button(page, 'Start Training');
    await page.focus('#learningRate'); await page.keyboard.press('End');
    await epoch(page, await page.evaluate(() => currentEpoch) + 2);
    assert.deepEqual([await page.evaluate(() => network.learningRate), await text(page, '#lrValue')], [1, '1.000']);
  },
  'the loss is the mean squared error, and the batch size matters': async open => {
    const page = await open(path, {init: seed}), after = [];
    await page.focus('#learningRate'); await page.keyboard.press('Home'); await button(page, 'Auto-Generate');
    await page.evaluate(() => { window.start = network.layers.map(l => l.weights.map(row => [...row])); });
    for (const dataset of ['xor', 'circles']) for (const batch of ['1', '7', '32', '64']) {
      await page.selectOption('#dataset', dataset); await type(page, '#batchSize', batch);
      const mse = await page.evaluate(() => {
        network.layers.forEach((l, i) => { l.weights = start[i].map(row => [...row]); l.bias.fill(0); });
        return dataset.reduce((sum, d, i) => sum + (network.forward(d)[0] - labels[i][0]) ** 2, 0) / dataset.length;
      });
      await button(page, 'Single Step');
      const shown = await number(page, '#lossValue');
      assert.ok(Math.abs(shown - mse) < .02 * mse, `${dataset}, batch size ${batch}: ${shown}, not ${mse}`);
      if (dataset === 'xor') after.push(await page.evaluate(() => JSON.stringify(network.layers.map(l => l.weights))));
    }
    assert.notEqual(after[0], after[2]);
  },
  'number fields keep to their limits': async open => {
    const page = await open(path);
    for (const [id, usual, max] of [['#neurons', '16', '512'], ['#batchSize', '32', '64'], ['#epochs', '300', '1000']]) {
      for (const [typed, used] of [['', usual], ['0', '1'], ['-3', '1'], ['2.7', '2'], ['99999', max]]) {
        await button(page, 'Clear Network'); await type(page, id, typed); await button(page, 'Add Layer');
        assert.equal(await page.inputValue(id), used, `${id}: ${typed}`);
        if (id !== '#neurons') await button(page, 'Single Step');
        await sound(page);
      }
      await type(page, id, id === '#neurons' ? '4' : usual);
    }
  },
  'Two Moons and the previews show their own shapes': async open => {
    const page = await open(path);
    await page.selectOption('#dataset', 'moons');
    const [upper, lower] = await page.evaluate(() => [0, 1].map(c => dataset.filter((_, i) => labels[i][0] === c)).map(points => {
      const [x, y] = [0, 1].map(k => points.map(p => p[k]));
      return {y: y.reduce((a, b) => a + b) / y.length, left: Math.min(...x), right: Math.max(...x)};
    }));
    assert.ok(upper.y > lower.y + .2 && upper.left < lower.left && lower.left < upper.right && upper.right < lower.right);
    await page.selectOption('#dataset', 'spiral');
    const cells = await page.$$eval('.data-point', e => e.map(c => c.textContent));
    assert.equal(cells.length, 10); assert.ok(new Set(cells).size > 7, cells.join(' ')); assert.doesNotMatch(cells.join(), /-0\.0/);
  },
  'the drawings survive a resize': async open => {
    const page = await open(path);
    await button(page, 'Auto-Generate'); await button(page, 'Single Step'); await page.evaluate(() => lossHistory.push(NaN)); await button(page, 'Single Step');
    for (const size of [{width: 1340, height: 700}, {width: 900, height: 700}]) {
      await page.setViewportSize(size); await page.waitForTimeout(200);
      assert.ok(await painted(page, '#networkCanvas') > 1000 && await painted(page, '#lossCanvas') > 100);
    }
  },
  'nothing is offered that does not work, and menus are readable': async open => {
    const page = await open(path);
    assert.deepEqual(await page.$$eval('#layerType option', o => o.map(e => e.value)), ['dense']);
    assert.equal(await page.$eval('#networkCanvas', c => getComputedStyle(c).cursor), 'auto');
    for (const color of await page.$$eval('option', o => o.map(e => getComputedStyle(e).backgroundColor))) assert.equal(color, 'rgb(26, 26, 26)');
  },
  'the controls agree with the page after a reload and Back': async open => {
    const page = await open(path);
    for (const again of [() => page.reload(), async () => { await page.click('.back-link'); await page.waitForURL(/index\.html/); await page.goBack(); }]) {
      await page.selectOption('#dataset', 'spiral'); await page.focus('#learningRate'); await page.keyboard.press('End');
      await again(); await page.waitForTimeout(500);
      const now = await page.evaluate(() => ({dataset: document.getElementById('dataset').value, points: dataset.length, rate: +document.getElementById('learningRate').value, label: +document.getElementById('lrValue').textContent}));
      assert.ok(now.points === (now.dataset === 'xor' ? 4 : 100) && now.rate === now.label, JSON.stringify(now));
    }
  },
  'a small phone shows everything, and the back link stays off the controls': async open => {
    for (const width of [360, 320]) {
      const page = await open(path, {...PHONE, viewport: {width, height: 700}});
      await page.selectOption('#dataset', 'spiral');
      assert.ok(await page.$eval('.dataset-preview', e => Math.max(document.documentElement.scrollWidth, e.closest('.panel').getBoundingClientRect().right + 20)) <= width, `Too wide at ${width}`);
      const covered = await page.$eval('#layerType', e => {
        scrollBy(0, e.getBoundingClientRect().top - 15);
        const b = e.getBoundingClientRect(), hit = document.elementFromPoint(b.left + 60, b.top + b.height / 2);
        return e !== hit && hit.closest('a, button, select')?.className;
      });
      assert.equal(covered, false);
    }
  },
});
