// 4D cube: the keyboard, the plane selector, the match game, the narrow layout and the questions to a language model.
'use strict';
const assert = require('node:assert/strict');
const {run, PHONE} = require('./lib.cjs');
const start = (open, options) => open('4d-cube.html', options);
const wait = (page, ms) => page.waitForTimeout(ms);
const state = page => page.evaluate(() => ({...getState(), turned: movesTotalRadians * 180 / Math.PI,
  help: document.getElementById('help-modal').style.display === 'block'}));
const card = page => page.$eval('#interp', e => e.innerText.replace(/\s+/g, ' ').trim());
const planes = async page => (await state(page)).digits.map(d => d + 1).join('');
const tile = (page, name, options) => page.click(`#tiles .tile:has-text("(${name})")`, options);
const help = page => page.locator('button', {hasText: /^help$/}).first().click();
const wins = page => page.$eval('#wins-val', e => +e.textContent);
const game = page => page.evaluate(() => ({target: JSON.stringify(R_target), level: +document.getElementById('level-name').textContent[0],
  progress: document.getElementById('level-progress').textContent, best: document.getElementById('best-time-val').textContent,
  time: parseFloat(document.getElementById('time-val').textContent), tiles: document.getElementById('target-tiles-section').offsetHeight > 0}));
// Start almost on the target and turn the rest with the arrow key.
async function win(page) {
  const before = await wins(page);
  await page.evaluate(() => { R_user = matmul44(rotMat(0, 1, -.2), R_target); selOrder = [0, 1]; edgeSigns = [1]; updateUI(); });
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(n => +document.getElementById('wins-val').textContent > n, before, {polling: 'raf'});
  await page.keyboard.up('ArrowRight');
}

run({
  async 'typing in the fields'(open) {
    const page = await start(open);
    await page.click('#cmd'); await page.keyboard.type('12 right');
    assert.equal((await state(page)).help, false, 'help opens over the command'); await page.keyboard.press('Enter'); await wait(page, 300);
    assert.ok((await state(page)).turned > 3, 'the command does not run');
    await page.reload(); await help(page); await page.click('#lm-question'); await page.keyboard.type('How 3-4?');
    assert.equal(await page.inputValue('#lm-question'), 'How 3-4?');
    assert.ok((await state(page)).help, 'help closes'); assert.equal(await planes(page), '12');
  },
  async 'closing help'(open) {
    const page = await start(open);
    await page.keyboard.press('h'); assert.ok((await state(page)).help); await page.keyboard.press('?'); assert.equal((await state(page)).help, false);
    await help(page); await page.keyboard.press('Escape'); assert.equal((await state(page)).help, false);
    assert.equal(await planes(page), '12', 'Esc also cleared the plane');
    await help(page); await page.mouse.click(8, 600); assert.equal((await state(page)).help, false, 'a click outside leaves help open');
    await page.keyboard.press('Escape'); assert.equal(await planes(page), '');
  },
  async 'arrow keys after the speed slider'(open) {
    const page = await start(open), speed = () => page.inputValue('#speed');
    await page.click('#speed', {position: {x: 150, y: 8}}); const chosen = await speed();
    await page.keyboard.down('ArrowRight'); await wait(page, 300); await page.keyboard.up('ArrowRight');
    assert.ok((await state(page)).turned > 3, 'the cube does not turn'); assert.equal(await speed(), chosen);
    await page.keyboard.press('Escape'); assert.equal(await planes(page), '');
    await page.reload(); await page.click('#speed', {position: {x: 150, y: 8}});
    await page.click('a[href="index.html"]'); await page.waitForURL(/index/); await page.goBack(); await wait(page, 300);
    assert.equal(parseFloat(await page.textContent('#speed-val')), +await speed(), 'the label and the slider disagree');
  },
  async 'letting go'(open) {
    const page = await start(open), dir = async () => (await state(page)).dir, blur = () => page.evaluate(() => dispatchEvent(new Event('blur')));
    await page.keyboard.down('ArrowRight'); await page.click('#cmd'); await page.keyboard.up('ArrowRight'); assert.equal(await dir(), 0, 'released over a field');
    await page.click('h1'); await page.keyboard.down('ArrowLeft'); await page.keyboard.down('ArrowRight'); await page.keyboard.up('ArrowRight');
    assert.equal(await dir(), -1, 'the left arrow is still down'); await blur(); assert.equal(await dir(), 0, 'released in another window'); await page.keyboard.up('ArrowLeft');
    await page.keyboard.press('Alt+ArrowLeft').catch(() => {}); assert.equal(await dir(), 0);
    // A typed command keeps running until it is stopped.
    await page.fill('#cmd', '12 right'); await page.click('#cmd-form [type=submit]'); await page.click('#cmd'); await page.keyboard.press('ArrowLeft'); await blur();
    const box = await page.locator('#dir-left').boundingBox();
    for (const y of [-20, 30, 100]) await page.mouse.move(box.x + 30, box.y + y);
    assert.equal(await dir(), 1, 'the command was cancelled');
    await page.mouse.move(box.x + 30, box.y + 30); await page.mouse.down(); assert.equal(await dir(), -1); await page.mouse.up(); assert.equal(await dir(), 0);
    await page.click('#cmd-form [type=submit]'); await page.click('h1'); await page.keyboard.press('Escape'); await tile(page, '1,3'); assert.equal(await dir(), 0, 'a new plane starts by itself');
  },
  async 'choosing planes'(open) {
    const page = await start(open), clear = () => page.keyboard.press('Escape'), shift = {modifiers: ['Shift']};
    const hold = async (digits, during) => { for (const d of digits) await page.keyboard.down(d); await during(); for (const d of digits) await page.keyboard.up(d); };
    for (const [plane, digits] of [['1,2', '13'], ['1,2', '34'], ['3,4', '12'], ['1,2', '1234']]) {
      await clear(); await tile(page, plane, shift); const before = await card(page);
      await hold(digits, async () => assert.match(await card(page), /override/)); assert.equal(await card(page), before, `after holding ${digits}`);
    }
    await clear(); await page.keyboard.press('3'); await page.keyboard.press('1'); assert.equal(await planes(page), '13');
    await clear(); await page.keyboard.press('1'); await tile(page, '2,3'); assert.equal(await planes(page), '23', 'a tile after one digit');
    await clear(); await page.keyboard.press('Shift+Tab'); assert.equal(await planes(page), '34'); await page.keyboard.press('Tab'); assert.equal(await planes(page), '12');
    await clear(); await hold('1234', () => tile(page, '3,4', shift)); await tile(page, '1,2');
    assert.ok((await state(page)).signs.every(s => Math.abs(s) === 1), 'a sign is lost');
  },
  async 'left and right isoclinic'(open) {
    const page = await start(open);
    for (const [a, b, modifiers] of [['1,2', '3,4'], ['1,2', '3,4', ['Shift']], ['1,3', '2,4'], ['1,3', '2,4', ['Shift']], ['2,4', '1,3'], ['1,4', '2,3'], ['1,4', '2,3', ['Shift']]]) {
      await page.keyboard.press('Escape'); await page.click('#reset-btn'); await tile(page, a); await tile(page, b, {modifiers});
      await page.keyboard.down('ArrowRight'); await wait(page, 150); await page.keyboard.up('ArrowRight');
      // A left isoclinic rotation has the same coefficient in (1,2) and (3,4), opposite ones in (1,3) and (2,4), and the same in (1,4) and (2,3).
      const left = await page.evaluate(() => { const R = R_user; return Math.hypot(R[0][1] - R[2][3], R[0][2] + R[1][3], R[0][3] - R[1][2]) < 1e-9; });
      assert.match(await card(page), left ? /left-iso/ : /right-iso/, `(${a}) and (${b})`);
    }
  },
  async 'depth, legend and matrix'(open) {
    const page = await start(open);
    const {lengths, dot, label, zero} = await page.evaluate(() => {
      const [p, q] = mainProjection, by = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0), box = s => document.querySelector(s).getBoundingClientRect();
      const bar = box('#depth-legend .bar'), mark = box('#depth-legend .ticks span:nth-child(2)');
      return {lengths: [by(p, p), by(q, q)], dot: by(p, q), label: (mark.x + mark.width / 2 - bar.x) / bar.width,
        zero: getComputedStyle(document.querySelector('#matrix-user .cell:nth-child(2)')).backgroundColor};
    });
    assert.ok(Math.abs(dot) < 1e-3 && lengths.every(n => Math.abs(n - 1) < 1e-3), `the rows of the projection meet at a dot product of ${dot.toFixed(3)}`);
    assert.ok(Math.abs(label - Math.SQRT1_2) < .01, `the label is at ${label.toFixed(3)} of the bar`); assert.equal(zero, 'rgb(255, 255, 255)');
  },
  async 'one win for each target'(open) {
    const page = await start(open); await page.click('#game-toggle');
    await win(page); assert.doesNotMatch(await card(page), /[→←]/); const first = await game(page);
    await page.evaluate(() => { for (const way of [1, -1]) { R_user = matmul44(rotMat(0, 1, way * .3), R_user); drawAll(); } });
    assert.equal((await game(page)).progress, '1/3', 'the same target counts twice');
    await page.waitForFunction(t => JSON.stringify(R_target) !== t, first.target, {timeout: 3000});
    await win(page); await page.click('#new-target-btn'); const asked = await game(page); await wait(page, 1900);
    assert.equal((await game(page)).target, asked.target, 'the new target was replaced');
    await win(page); await page.click('#new-target-btn'); const {level, progress} = await game(page); assert.deepEqual([level, progress], [2, '0/3']);
  },
  async 'levels'(open) {
    const page = await start(open);
    await page.evaluate(() => localStorage.setItem('4dCubeHighestLevel', 6)); await page.reload(); await page.click('#game-toggle');
    for (let level = 1; level <= 7; level++) {
      const now = await game(page); assert.equal(now.level, level); assert.equal(now.tiles, level % 3 !== 0, `target tiles on level ${level}`);
      if (level < 7) await page.click('#next-level-btn');
    }
    for (let k = 0; k < 3; k++) { await win(page); await wait(page, 1800); }
    const {level, progress, time} = await game(page); assert.deepEqual([level, progress], [7, '0/3']); assert.ok(time < 1.5, `the clock still shows ${time} s`);
  },
  async 'damaged best times'(open) {
    const page = await start(open);
    await page.evaluate(() => localStorage.setItem('4dCubePersonalBests', 'null')); await page.reload(); await page.click('#game-toggle');
    await page.waitForFunction(() => parseFloat(document.getElementById('time-val').textContent) > .2, null, {timeout: 3000});
  },
  async 'narrow windows'(open) {
    for (const options of [PHONE, ...[320, 760, 1024].map(width => ({viewport: {width, height: 844}}))]) {
      const page = await start(open, options), {width} = options.viewport; await page.click('#game-toggle'); await page.evaluate(() => scrollTo(0, 0));
      await page.keyboard.down('ArrowRight'); await wait(page, 100); await page.keyboard.down('ArrowRight'); await wait(page, 400); await page.keyboard.up('ArrowRight');
      const at = await page.evaluate(() => ({page: document.documentElement.scrollWidth, scroll: scrollX,
        right: Math.max(...['#cube-user', '#cube-target', '#panel', '#k4'].map(s => document.querySelector(s).getBoundingClientRect().right)), hold: document.querySelector('#dir-right').getBoundingClientRect().bottom}));
      assert.ok(at.page <= width && at.right <= width && !at.scroll && at.hold < 844, `${width} px: ${JSON.stringify(at)}`);
    }
  },
  async 'unlabelled saved keys stay out of the form'(open) {
    const page = await start(open);
    await page.evaluate(() => localStorage.setItem('lm-api-key', 'old-test-key'));
    await page.reload();
    await help(page);
    await wait(page, 600);
    assert.equal(await page.inputValue('#lm-api-key'), '');
    assert.equal(await page.evaluate(() => localStorage.getItem('lm-api-key')), null);
  },
  async 'questions to a language model'(open) {
    const page = await start(open), sent = [], keys = [];
    await page.route(/^https:\/\/api\./, route => {
      const request = route.request(), headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
      if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
      const auth = request.headers();
      keys.push(auth['x-api-key'] || auth.authorization);
      sent.push(`${new URL(request.url()).host} ${request.postDataJSON().model}`);
      return route.fulfill({headers, json: {content: [{type: 'thinking', thinking: ''}, {type: 'text', text: 'Yes.'}], choices: [{message: {content: 'Yes.'}}]}});
    });
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error('blocked'); }; });
    await help(page); await page.fill('#lm-question', 'Why?');
    for (const provider of [0, 1]) {
      await page.selectOption('#lm-provider', {index: provider});
      assert.equal(await page.inputValue('#lm-api-key'), '');
      await page.fill('#lm-api-key', 'test-' + provider);
      await page.click('text="Ask"'); await wait(page, 500);
      assert.equal(await page.textContent('#lm-response'), 'Yes.');
    }
    assert.deepEqual(keys, ['test-0', 'Bearer test-1']);
    assert.match(sent.join(), /^api\.anthropic\.com claude-\S+,api\.grok\.com grok-\d/); assert.doesNotMatch(await page.innerText('#help-modal'), /OpenAI/);
  },
});
