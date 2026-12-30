// The Last Hotel: what the page says and shows after each choice.
'use strict';
const assert = require('node:assert/strict');
const {run, PHONE} = require('./lib.cjs');
const W = 'stay';
// Three nights that bring the boat at 23:57, then the way back for the others.
const FIRST = [W, W, 'bell', W, W], SECOND = ['again', 'r1', W, 'waltz', W, W], BACK = ['again', 'r2', W, 'light', 'return'];
const text = (page, id) => page.locator('#' + id).innerText();
async function act(page, ...moves) {
  for (const id of moves) await page.locator('[data-act="' + id + '"]').click();
}
// Reads the porter's hint and closes the book again.
async function tip(page) {
  await page.locator('#open').click();
  await page.locator('#guestbook summary').click();
  const words = await text(page, 'tip');
  await page.keyboard.press('Escape');
  return words;
}

run({
  async 'the first five minutes and their signals fit a phone'(open) {
    const page=await open('hotel/',{...PHONE,viewport:{width:390,height:760}});
    for(const moves of [[],FIRST,['again']]){
      await act(page,...moves);
      const bottom=await page.locator('#score').evaluate(e=>e.getBoundingClientRect().bottom);
      assert.ok(bottom<=760,'register ends at '+bottom);
    }
  },
  // The browser can scroll the focused button into view a moment after the script's own scroll.
  async 'another visit shows the question'(open) {
    for (const options of [{}, PHONE]) for (const ending of ['aboard', 'keeper']) {
      const page = await open('hotel/', options);
      await act(page, ...FIRST, ...SECOND, ...BACK, W, W, 'hold', ending, 'reset');
      await page.waitForTimeout(600);
      const [above, below] = await page.evaluate(() => {
        const book = document.getElementById('guestbook').getBoundingClientRect(), question = document.getElementById('confirm').getBoundingClientRect();
        return [book.top - question.top, question.bottom - book.bottom];
      });
      assert.ok(above <= 0 && below <= 1, 'the question is cut by ' + above + ' px above and ' + below + ' px below');
      await page.locator('#confirm [type=submit]').click();
      assert.equal(await text(page, 'clock'), '23:55');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'room');
    }
  },

  async 'the reply to a choice is on screen'(open) {
    for (const [width, height] of [[844, 340], [667, 331], [932, 376], [390, 664], [320, 568]]) {
      const page = await open('hotel/', {...PHONE, viewport: {width, height}});
      for (const id of ['r1', 'waltz', 'r0', 'bell', W, 'again', 'r2']) {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.locator('[data-act="' + id + '"]').tap();
        const [top, bottom, y] = await page.evaluate(() => [document.getElementById('room').getBoundingClientRect().top, document.getElementById('prose').getBoundingClientRect().bottom, scrollY]);
        assert.ok(top >= 0 && bottom <= height, width + 'x' + height + ' after ' + id + ': text from ' + top + ' to ' + bottom);
        if (height > width) assert.equal(y, 0, 'the photograph has scrolled away');
      }
    }
  },

  async 'a line left after the boat has come is read out'(open) {
    const page = await open('hotel/'), line = 'Hold it at <b>23:57</b>';
    await act(page, ...FIRST, ...SECOND, ...BACK);
    assert.ok(!(await text(page, 'prose')).includes('handwriting'));
    await act(page, W, W, W, W, W);
    await page.locator('#note').click();
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
    assert.equal(await text(page, 'night').then(s => s.toLowerCase()), 'night v');
    assert.ok((await text(page, 'prose')).includes('A note in your handwriting reads “' + line + '”'));
  },

  async 'door hints match the clock'(open) {
    const page = await open('hotel/');
    const now = async possible => {
      const clock = await text(page, 'clock');
      assert.match(await tip(page), possible ? /^Tonight, / : /^On the next night, /, 'porter at ' + clock);
      if (clock !== '00:00') assert.match(await text(page, 'notice'), possible ? /^Hold the lobby door at 23:57/ : /on the next night\.$/, 'notice at ' + clock);
    };
    await act(page, ...FIRST, ...SECOND, ...BACK);
    await now(true);
    await act(page, W, W); await now(true);
    await act(page, W); await now(false);
    await act(page, W, W); await now(false);
    // From another room the last chance to walk back is at 23:56.
    await act(page, 'again', 'r1'); await now(true);
    await act(page, W); await now(false);
  },

  async 'midnight does not call white signals gold'(open) {
    const page = await open('hotel/');
    await act(page, ...FIRST);
    assert.equal(await page.locator('.beat .live').count(), 1);
    assert.match(await text(page, 'notice'), /will repeat/);
    assert.doesNotMatch(await text(page, 'notice'), /gold/);
  },

  async 'two signals in one minute come from two selves'(open) {
    const page = await open('hotel/');
    await act(page, ...FIRST, 'again', 'r1', W, W);
    assert.match(await text(page, 'prose'), /another you supplied the bell\./);
    await act(page, 'r2', W, ...SECOND, 'again', 'r2', W, W);
    assert.match(await text(page, 'prose'), /your other selves supplied the bell and the waltz\./);
  }
});
