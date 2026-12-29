// RL Playground: the four algorithms, the three boards, training speed, chart, value panel and restored choices.
'use strict';
const assert = require('node:assert/strict');
const {run, PHONE} = require('./lib.cjs');
const path = 'rl-playground.html';
const algorithms = ['qlearning', 'sarsa', 'dqn', 'policygradient'];
const boards = {gridworld: [5, 0, 0, 8, 8], cliffwalk: [8, 0, 9, 9, 9], maze: [12, 0, 0, 8, 8]};

// Repeatable random numbers, so that training goes the same way each time.
const seed = () => {
  let a = 20;
  Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
};
const number = (page, id) => page.$eval(id, e => parseFloat(e.textContent));
const pause = page => page.click('#pauseBtn');
async function train(page, speed = 'veryfast') {
  await page.selectOption('#speed', speed);
  await page.click('#startBtn');
}
const succeeds = page => page.waitForFunction(() => rewardHistory.filter(r => r > 0).length >= 60, null, {timeout: 60000});
const green = page => page.$eval('#rewardChart', c => {
  const {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 1] > data[i] + 40) n++;
  return n;
});
// The description, board and labels must belong to the choices shown in the controls.
const agrees = page => page.evaluate(() => {
  const value = id => document.getElementById(id).value, text = id => document.getElementById(id).textContent.trim();
  return {
    algorithm: value('algorithm'), environment: value('environment'), obstacles: obstacles.length, rate: value('learningRate'),
    described: text('algoDescription') === algorithmDescriptions[value('algorithm')],
    labels: [['learningRate', 'lrValue'], ['epsilon', 'epsilonValue'], ['discount', 'discountValue']].every(([a, b]) => (+value(a)).toFixed(2) === text(b)),
  };
});

run({
  'every algorithm learns every board': async open => {
    for (const algorithm of algorithms) {
      const page = await open(path, {init: seed});
      await page.selectOption('#algorithm', algorithm);
      for (const environment of Object.keys(boards)) {
        await page.selectOption('#environment', environment);
        await train(page); await succeeds(page).catch(() => { throw Error(`${algorithm} does not learn ${environment}`); });
      }
      await page.close();
    }
  },
  'the actor follows the displayed probabilities including exploration': async open => {
    const page = await open(path, {init: seed});
    await page.selectOption('#algorithm', 'policygradient');
    const result = await page.evaluate(() => {
      const state = '0,0', slider = document.getElementById('epsilon');
      preferences[state].down = Math.log(3);
      slider.value = '1';
      const random = getActionValues(state);
      learn.policygradient(state, 'down', 10, '0,1', true);
      const change = preferences[state].down - Math.log(3);
      slider.value = '.4';
      const mixed = getActionValues(state);
      const before = preferences[state].down;
      learn.policygradient(state, 'down', 11, '0,1', true);
      return {random, mixed, change, update: preferences[state].down - before};
    });
    assert.deepEqual(result.random, {down: .5, right: .5});
    assert.equal(result.change, 0);
    assert.ok(Math.abs(result.mixed.down - .65) < 1e-10);
    assert.ok(Math.abs(result.update - .25 * .45 / .65) < 1e-10);
  },
  'SARSA learns from the move it makes next': async open => {
    const page = await open(path, {init: seed});
    await page.selectOption('#algorithm', 'sarsa');
    await page.focus('#epsilon'); await page.keyboard.press('End');
    const wrong = await page.evaluate(() => {
      const at = () => `${agent.x},${agent.y}`, moves = {up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0]};
      let wrong = 0;
      for (let i = 0; i < 400; i++) {
        runStep();
        if (!episodeSteps) continue;
        const from = at(), {x, y} = agent, next = nextAction, old = qTable[from][next], [dx, dy] = moves[next];
        runStep();
        if (!episodeSteps) continue;
        if (at() !== `${x + dx},${y + dy}` || Math.abs(qTable[from][next] - (old + .1 * (-1 + .95 * qTable[at()][nextAction] - old))) > 1e-9) wrong++;
      }
      return wrong;
    });
    assert.equal(wrong, 0);
  },
  'each board shows its own goal and obstacles': async open => {
    const page = await open(path);
    assert.deepEqual(await page.$$eval('#environment option', o => o.map(e => e.value)), Object.keys(boards));
    for (const environment of ['cliffwalk', 'gridworld', 'maze', 'cliffwalk', 'maze', 'gridworld']) {
      await page.selectOption('#environment', environment);
      const board = await page.evaluate(() => {
        const color = ({x, y}) => canvas.getContext('2d').getImageData((x + .5) * cellSize, (y + .5) * cellSize, 1, 1).data.slice(0, 3).join();
        return {layout: [obstacles.length, agent.x, agent.y, goal.x, goal.y], goal: color(goal), agent: color(agent), obstacles: [...new Set(obstacles.map(color))]};
      });
      assert.deepEqual(board, {layout: boards[environment], goal: '0,255,136', agent: '0,136,255', obstacles: ['255,51,102']}, environment);
      const name = await page.$eval('#environment', e => e.selectedOptions[0].text);
      assert.ok((await page.textContent('.game-section .panel-title')).includes(name), `The heading does not say ${name}`);
    }
  },
  'Slow shows every step, and Pause keeps the place': async open => {
    const page = await open(path, {init: seed});
    await page.evaluate(() => {
      window.seen = []; const draw = drawEnvironment;
      window.drawEnvironment = () => { draw(); seen.push([agent.x, agent.y, episodeCount]); };
    });
    const drawn = n => page.waitForFunction(n => seen.length >= n, n);
    await train(page, 'slow'); await drawn(30); await pause(page);
    const held = await page.evaluate(() => seen.length); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => seen.length), held, 'Training went on after Pause');
    await page.click('#startBtn'); await drawn(held + 130);
    const seen = await page.evaluate(() => window.seen);
    assert.ok(seen.at(-1)[2] >= 1, 'No episode ended');
    for (let i = 1; i < seen.length; i++) {
      const [[x, y, before], [u, v, after]] = [seen[i - 1], seen[i]];
      const restart = u === 0 && v === 0 && before === after;
      assert.ok(restart || Math.abs(x - u) + Math.abs(y - v) <= 1, `The agent jumped from ${x},${y} to ${u},${v}`);
    }
  },
  'a new speed applies while training': async open => {
    const page = await open(path);
    await train(page, 'slow'); await page.waitForTimeout(500);
    await page.selectOption('#speed', 'veryfast'); await page.waitForTimeout(1500);
    assert.ok(await number(page, '#episodeCount') > 25, 'Still slow');
    await pause(page);
    const count = await number(page, '#episodeCount'); await page.waitForTimeout(300);
    assert.equal(await number(page, '#episodeCount'), count);
  },
  'the panel shows learned values and names their cell': async open => {
    const page = await open(path, {init: seed});
    for (const algorithm of algorithms) {
      await page.selectOption('#algorithm', algorithm);
      await train(page); await page.waitForFunction(() => episodeCount >= 600, null, {timeout: 60000}); await pause(page);
      const [title, up, down, left, right] = await page.$$eval('.q-cell', cells => cells.map(e => e.textContent));
      assert.match(title, algorithm === 'policygradient' ? /^Action probabilities at column 1, row 1 / : /^Q-values at column 1, row 1 /);
      assert.deepEqual([up, left], ['↑ –', '← –']);
      const [a, b] = [down, right].map(t => +t.slice(2));
      if (algorithm === 'policygradient') assert.ok(Math.abs(a + b - 1) < .02, `${a} and ${b}`);
      else assert.ok(Math.max(a, b) > 5, `${a} and ${b}`);
    }
  },
  'Reset and a new choice empty the chart': async open => {
    const page = await open(path);
    for (const clear of [() => page.click('text=Reset Environment'), () => page.selectOption('#environment', 'maze'), () => page.selectOption('#algorithm', 'sarsa')]) {
      await train(page); await page.waitForFunction(() => episodeCount > 150); assert.ok(await green(page) > 100);
      await clear();
      assert.equal(await green(page), 0); assert.equal(await number(page, '#episodeCount'), 0);
      assert.ok(await page.isEnabled('#startBtn'));
    }
  },
  'the chart is drawn at its shown size': async open => {
    const page = await open(path, {deviceScaleFactor: 2});
    for (const width of [1340, 1000, 390]) {
      await page.setViewportSize({width, height: 820}); await page.waitForTimeout(200);
      const [w, h, shown] = await page.$eval('#rewardChart', c => [c.width, c.height, c.clientWidth]);
      assert.deepEqual([w, h], [shown * 2, 400]);
    }
  },
  'the controls agree with the page after a reload and Back': async open => {
    const page = await open(path);
    assert.match(await page.textContent('#algoDescription'), /updates based on the best next action/);
    for (const again of [() => page.reload(), async () => { await page.click('.back-link'); await page.waitForURL(/index\.html/); await page.goBack(); }]) {
      await page.selectOption('#algorithm', 'sarsa'); await page.selectOption('#environment', 'maze');
      await page.focus('#learningRate'); await page.keyboard.press('End');
      await again(); await page.waitForTimeout(500);
      const now = await agrees(page);
      assert.ok(now.described && now.labels && now.obstacles === boards[now.environment][0], JSON.stringify(now));
    }
  },
  'the back link stays off the controls on a phone': async open => {
    const page = await open(path, PHONE);
    for (const id of ['#algorithm', '#environment', '#speed', '#startBtn']) {
      const covered = await page.$eval(id, e => {
        scrollBy(0, e.getBoundingClientRect().top - 15);
        const b = e.getBoundingClientRect(), hit = document.elementFromPoint(b.left + 60, b.top + b.height / 2);
        return e !== hit && hit.closest('a, button, select')?.className;
      });
      assert.equal(covered, false, id);
    }
  },
});
