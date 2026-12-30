// Learning Atlas and Inside the Torus: dragging, zooming, keys, the prompt drawer, links and curation.
'use strict';
const assert = require('node:assert/strict');
const {run, engine, PHONE} = require('./lib.cjs');
const pages = engine === 'firefox' ? ['atlas/'] : ['atlas/', 'atlas-torus/']; // Firefox has no WebGL in the usual test container.
const TABLET = {...PHONE, viewport: {width: 820, height: 1180}};
const loaded = async page => { await page.waitForSelector('#loading', {state: 'hidden', timeout: 60000}); await page.waitForTimeout(200); return page; };
const ready = async (open, path, options) => loaded(await open(path, options));
// Horizontal and vertical position, then zoom.
const view = page => page.evaluate(() => {
  const world = document.getElementById('world');
  if (world) { const m = new DOMMatrix(world.style.transform); return [m.e, m.f, m.a]; }
  const d = document.getElementById('torus-canvas').dataset; return [+d.ringAngle, +d.tubeRotation, 1 / d.fov];
});
const number = page => page.$eval('#detail-number', e => document.querySelector('.details.is-open') ? e.textContent.slice(8) : '');
const scroller = page => page.$eval('.detail-scroll', e => [e.scrollLeft, e.scrollTop]);
const box = (page, selector) => page.$eval(selector, e => { const {left, top, right, bottom} = e.getBoundingClientRect(); return {left, top, right, bottom}; });
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
async function drag(page, [x, y], [dx, dy], hold = 0) {
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, {steps: 6}); if (hold) await page.waitForTimeout(hold);
  const end = await view(page); await page.mouse.up(); return end;
}
async function inspect(page, x = 700, y = 420) {
  await page.mouse.click(x, y); await page.waitForSelector('.details.is-open'); await page.waitForTimeout(400);
}

const checks = {
  'a guess stays private and belongs to just one artwork': async open => {
    for(const path of pages){
      const page=await ready(open,path,{...PHONE,viewport:{width:320,height:568}});
      const note='an idea about a pendulum <b>alone</b>';
      const sent=[];
      page.on('request',r=>sent.push(decodeURI(r.url())+(r.postData()||'')));
      assert((await box(page,'#swap-view')).right<=320);
      await page.tap('#guess-toggle');
      await inspect(page,160,284);
      assert(await page.isVisible('#guess-text'));
      assert(await page.isHidden('#detail-title'));
      assert(await page.isHidden('#detail-prompt'));
      assert(!(await page.title()).includes(await page.textContent('#detail-title')));
      await page.fill('#guess-text',note);
      await page.press('#guess-text','Enter');
      assert(await page.isVisible('#detail-title'));
      assert(await page.isVisible('#detail-prompt'));
      assert.equal(await page.textContent('#guess-answer'),'Your guess · '+note);
      assert.equal(await page.locator('#guess-answer b').count(),0);
      await page.press('#detail-title','Escape');
      assert.equal(await page.textContent('#guess-answer'),'');
      await page.waitForTimeout(400);
      await inspect(page,160,284);
      assert.equal(await page.inputValue('#guess-text'),'');
      await page.tap('#guess-reveal');
      assert(await page.isVisible('#detail-prompt'));
      assert(!sent.join('').includes('pendulum'));
      assert(!(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,location.href]))).includes(note));
    }
  },
  'switching views keeps the last inspected picture': async open => {
    if (engine==='firefox') return;
    const page=await ready(open,'atlas-torus/#89',{...PHONE, viewport:{width:390,height:594}});
    const id=await number(page);
    await page.tap('#detail-close');
    await page.tap('#swap-view');
    await page.waitForURL('**/atlas/?at=*'); await loaded(page);
    await inspect(page,195,297);
    assert.equal(await number(page),id);
    const before=await view(page);
    const panel=page.locator('.detail-scroll');
    assert(await panel.evaluate(p=>p.scrollHeight>p.clientHeight),'The fixture needs a scrollable prompt');
    // The test driver has no mouse wheel for a WebKit phone. Send the page the same event.
    if (engine==='webkit') await page.evaluate(()=>document.elementFromPoint(170,90).dispatchEvent(
      new WheelEvent('wheel',{deltaY:180,clientX:170,clientY:90,bubbles:true,cancelable:true})));
    else { await page.mouse.move(170,90); await page.mouse.wheel(0,180); }
    await page.waitForTimeout(300);
    assert.deepEqual(await view(page),before);
    assert.ok((await scroller(page))[1]>0);
    await page.tap('#detail-close');
    await page.tap('#swap-view');
    await page.waitForURL('**/atlas-torus/?at=*'); await loaded(page);
    await inspect(page,195,297); assert.equal(await number(page),id);
  },
  'the fit button shows every artwork': async open => {
    for (const options of [PHONE, TABLET, {viewport: {width: 1366, height: 768}}]) {
      const page = await ready(open, 'atlas/', options); await page.click('#fit-world');
      const outside = await page.$$eval('.tile', tiles => tiles.filter(t => {
        const r = t.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight;
      }).length);
      assert.equal(outside, 0, `${outside} artworks are out of view at ${options.viewport.width}`);
    }
  },
  'a drag moves the map after the page was selected': async open => {
    for (const path of pages) {
      const page = await ready(open, path); await inspect(page);
      await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      for (let i = 0; i < 2; i++) {
        const [x] = await view(page), [end] = await drag(page, [700, 420], [-200, 0], 200), moved = Math.abs(end - x);
        assert.ok(Math.abs(moved - (path === 'atlas/' ? 200 : .32)) < .01, `${path} moved ${moved}`);
        await page.waitForTimeout(500);
      }
    }
  },
  'tabbing keeps the focused artwork in view': async open => {
    const page = await ready(open, 'atlas/');
    const focused = () => page.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect(), v = document.getElementById('viewport');
      return {id: document.activeElement.dataset.id, seen: r.left > -1 && r.top > -1 && r.right < innerWidth + 1 && r.bottom < innerHeight + 1, scroll: v.scrollLeft + v.scrollTop};
    });
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab'); await page.waitForTimeout(30);
      const {id, seen, scroll} = await focused(); assert.ok(seen && !scroll, `Artwork ${id} after ${i + 1} tabs`);
    }
    const {id} = await focused(); await page.keyboard.press('Enter'); assert.equal(await number(page), id);
    await page.keyboard.press('Escape'); assert.equal((await focused()).id, id);
  },
  'the closed drawer is skipped by Tab': async open => {
    for (const path of pages) {
      const page = await ready(open, path); await page.focus('.zoom-controls button:last-child'); await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.details')), false, path);
    }
  },
  'the drawer opens at the top and scrolls only down': async open => {
    for (const path of pages) {
      const page = await ready(open, path + '#225', {viewport: {width: 1340, height: 600}}); await page.waitForTimeout(400);
      await page.mouse.move(1150, 400); await page.mouse.wheel(60, 0); await page.mouse.wheel(0, 900); await page.waitForTimeout(400);
      const [x, y] = await scroller(page); assert.equal(x, 0, path + ' moved sideways'); assert.ok(y > 50, 'The prompt did not scroll');
      await inspect(page, 500, 300); assert.deepEqual(await scroller(page), [0, 0], path);
    }
  },
  'browser shortcuts reach the browser': async open => {
    for (const path of pages) {
      const page = await ready(open, path), before = await view(page);
      await page.evaluate(() => { window.held = []; addEventListener('keydown', e => { if (e.defaultPrevented) held.push(e.key); e.preventDefault(); }); });
      for (const key of ['Control+=', 'Control+-', 'Control+0', 'Meta+=', 'Alt+ArrowLeft', 'Meta+ArrowLeft']) await page.keyboard.press(key);
      await page.waitForTimeout(200);
      assert.deepEqual(await page.evaluate(() => held), [], path); assert.deepEqual(await view(page), before);
      await page.keyboard.press('='); await page.waitForTimeout(200); assert.notDeepEqual(await view(page), before);
    }
  },
  'a trackpad pinch zooms by the same factor': async open => {
    for (const path of pages) {
      const page = await ready(open, path), [,, before] = await view(page);
      await page.mouse.move(700, 420); await page.keyboard.down('Control');
      for (let i = 0; i < 23; i++) await page.mouse.wheel(0, -3); // 100 times the logarithm of 2.
      await page.keyboard.up('Control'); await page.waitForTimeout(300);
      const ratio = (await view(page))[2] / before; assert.ok(Math.abs(ratio - 2) < .05, `${path} zoomed ${ratio}`);
    }
  },
  'a flick glides and a drag held still does not': async open => {
    for (const path of pages) {
      const page = await ready(open, path); let glides = 0;
      for (let i = 0; i < 5 && path === 'atlas/'; i++) { // The torus draws too slowly in software for a scripted flick.
        const [end] = await drag(page, [700, 420], [-150, 0]); await page.waitForTimeout(600);
        if (end - (await view(page))[0] > 5) glides++;
      }
      if (path === 'atlas/') assert.ok(glides > 2, 'The map stops at once'); // A busy machine can release late.
      const end = await drag(page, [700, 420], [-150, 0], 500); await page.waitForTimeout(500); assert.deepEqual(await view(page), end, path);
    }
  },
  'the map lets go when the button is released on the bar': async open => {
    const page = await ready(open, 'atlas/'), {left, bottom} = await box(page, '.topbar');
    await page.mouse.move(left + 60, bottom + 3); await page.mouse.down(); await page.mouse.move(left + 60, bottom - 2); await page.mouse.up();
    const before = await view(page); await page.mouse.move(500, 500, {steps: 5}); assert.deepEqual(await view(page), before);
  },
  'the copy button says copy again': async open => {
    for (const path of pages) {
      const page = await ready(open, path + '#1'); await page.click('#copy-prompt'); await page.waitForTimeout(200); await page.click('#copy-prompt');
      assert.notEqual(await page.textContent('#copy-prompt'), 'copy'); await page.waitForTimeout(2000);
      assert.equal(await page.textContent('#copy-prompt'), 'copy', path);
    }
  },
  'short links open and marks from two tabs are kept': async open => {
    for (const [hash, id] of [['1', '01'], ['001', '01'], ['52', '052'], ['052', '052'], ['0', ''], ['311', ''], ['abc', '']])
      assert.equal(await number(await ready(open, 'atlas/#' + hash)), id, '#' + hash);
    const a = await ready(open, 'atlas/?curate=1'), b = await a.context().newPage(); await b.goto(a.url()); await loaded(b);
    const mark = async (page, x, y, count) => { await page.mouse.click(x, y); for (const tab of [a, b]) await tab.waitForSelector(`text="${count} marked for removal"`); };
    await mark(b, 200, 420, 1); await mark(b, 700, 420, 2); await mark(a, 1100, 420, 3); await mark(b, 700, 420, 2);
    await a.evaluate(() => { Storage.prototype.setItem = () => { throw Error('Storage is full'); }; });
    for (const x of [200, 700]) await a.mouse.click(x, 700);
    assert.equal(await a.textContent('#curation-count'), '4 marked for removal');
  },
  'instructions fit and match the device': async open => {
    for (const width of [320, 360, 375, 390]) {
      const page = await ready(open, 'atlas/', {...PHONE, viewport: {width, height: 700}});
      assert.ok(!overlap(await box(page, '#gesture-hint'), await box(page, '.zoom-controls')), 'The hint covers the controls at ' + width);
    }
    if (engine === 'firefox') return; // It does not emulate a touch screen without a mouse.
    for (const path of pages) assert.ok(await (await ready(open, path, TABLET)).isVisible('.touch-hint'), path);
    assert.doesNotMatch(await (await ready(open, 'atlas/?curate=1', TABLET)).textContent('body'), /shift-click/i);
  },
  'every title is whole and artwork 147 is one picture': async open => {
    const page = await open('atlas/'), {images} = await page.evaluate(() => fetch('manifest.json').then(r => r.json()));
    const words = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    for (const {id, title, prompt} of images) {
      assert.equal(title, title.trim(), id);
      assert.ok(!words(prompt).startsWith(words(title)) || !/[a-z]/.test(words(prompt)[words(title).length] || ''), `${id}: ${title}`);
    }
    const ratio = await page.evaluate(async file => { const i = new Image(); i.src = 'images/' + file; await i.decode(); return i.width / i.height; }, images[146].webFilename);
    assert.ok(Math.abs(ratio - 1.5) < .01, 'The shape is ' + ratio);
  }
};

if (engine !== 'firefox') Object.assign(checks, {
  'the torus follows a vertical drag': async open => {
    const page = await ready(open, 'atlas-torus/');
    // The height at which the artwork under the pointer changes.
    const edge = async () => {
      let first; for (let y = 340; y < 700; y += 4) {
        await page.mouse.move(670, y); const id = await page.textContent('#hover-number'); first ??= id; if (id !== first) return y;
      }
    };
    for (const shift of [false, true]) {
      await page.click('#reset-view'); await page.waitForTimeout(300); const before = await edge();
      if (shift) await page.keyboard.down('Shift'); await drag(page, [300, 400], [0, 40], 300); if (shift) await page.keyboard.up('Shift');
      await page.waitForTimeout(300); const after = await edge(); assert.ok(after > before, `The picture went from ${before} to ${after}`);
    }
  },
  'the hover card names what a click opens': async open => {
    const page = await ready(open, 'atlas-torus/');
    for (const change of [() => page.mouse.wheel(0, -700), () => page.keyboard.press('ArrowRight')]) {
      await page.mouse.move(250, 600); await change(); await page.waitForTimeout(500);
      const id = await page.textContent('#hover-number'); await page.mouse.down(); await page.mouse.up();
      assert.equal(await number(page), id); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    }
    for (const width of [844, 1024, 1366, 1440]) {
      await page.setViewportSize({width, height: 600});
      assert.ok(!overlap(await box(page, '#gesture-hint'), await box(page, '#hover-card')), 'The card covers the hint at ' + width);
    }
  },
  'key 0 resets a gliding torus': async open => {
    const page = await ready(open, 'atlas-torus/'), start = await view(page);
    await drag(page, [700, 420], [-240, -120]); await page.keyboard.press('0'); await page.waitForTimeout(800);
    assert.deepEqual(await view(page), start);
  },
  'a new prompt never keeps the old picture': async open => {
    const page = await ready(open, 'atlas-torus/#1'), figure = page.locator('.detail-figure');
    await page.route('**/images/*', () => {}); await inspect(page, 500, 420); assert.notEqual(await number(page), '01');
    const shown = await figure.screenshot(); await page.$eval('#detail-image', e => { e.style.visibility = 'hidden'; });
    assert.ok(shown.equals(await figure.screenshot()), 'A picture is shown');
  }
});
if (engine === 'chromium') checks['a cancelled touch opens nothing'] = async open => {
  const page = await ready(open, 'atlas-torus/', PHONE), client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: 200, y: 420}]});
  await client.send('Input.dispatchTouchEvent', {type: 'touchCancel', touchPoints: []});
  await page.waitForTimeout(300); assert.equal(await number(page), '');
  await page.touchscreen.tap(200, 420); await page.waitForSelector('.details.is-open');
};
run(checks);
