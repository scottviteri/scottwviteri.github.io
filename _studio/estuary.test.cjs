// From the repository root: node --test _studio/estuary.test.cjs
// Optional real-browser run: ESTUARY_BROWSER=1 with playwright available.
// CHROMIUM_PATH may point at an existing Chromium installation.
const test=require('node:test');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const root=resolve('estuary');
require(resolve(root,'tides.js'));
const {next,trace,read,distance,reply,examples}=globalThis.Tides;

test('All 126 possible journeys have shortest replies for both observers',()=>{
  const all=Array.from({length:6},(_,i)=>
    Array.from({length:1<<(i+1)},(_,n)=>Array.from({length:i+1},(_,j)=>n>>j&1?1:-1))).flat();
  assert.equal(all.length,126);
  for(const path of all){
    for(const second of all){
      if(next(0,path)!==next(0,second)||path.length%2===second.length%2)continue;
      const probe=Tides.thirdRoute(path,second);
      assert.equal(next(0,probe),next(0,path));
      assert.ok(![path.length,second.length].includes(probe.length));
      assert.equal([path,second].filter(p=>reply(p,true).join()===reply(probe,true).join()).length,1);
    }
    for(const arms of [false,true]){
      const answer=reply(path,arms);
      assert.ok(answer.length>=1&&answer.length<=3);
      assert.equal(next(0,path),next(0,answer));
      if(arms)assert.equal(answer.length%2,path.length%2);
      assert.ok(!all.some(x=>x.length<answer.length&&next(0,x)===next(0,path)&&
        (!arms||x.length%2===path.length%2)));
    }
    const probe=all.find(y=>y.length<=3&&next(0,y)===next(0,path)&&
      reply(path,true).join()!==reply(y,true).join());
    assert.ok(probe,'Every reference message admits a distinguishing probe of at most three marks');
    assert.deepEqual(reply(path),reply(probe));
  }
});

test('All stencil pairs are distinct and tolerate a reversed, resized or imperfect copy',()=>{
  assert.equal(trace([[3,2],[3,2]]),null);
  assert.equal(trace([[0,1],[Infinity,0]]),null);
  for(const a of examples)for(const b of examples){
    if(a===b)continue;
    assert.ok(distance(a.points,b.points)>.115);
    const sample=trace(a.points.map(([x,y],i)=>[
      270+50*x+Math.sin(3.4*i),180+50*y+Math.cos(i)
    ]).reverse());
    const observed=read(sample,{1:a.points,[-1]:b.points});
    assert.equal(observed.unknown,false);
    assert.equal(observed.closest,1);
  }
});

test('An ambiguous sign remains unread',()=>{
  const mark=examples[0].points;
  assert.ok(read(mark,{1:mark,[-1]:mark}).unknown);
});

test('Play the story, collect the plate, distinguish the two observers and erase progress',
  {skip:!process.env.ESTUARY_BROWSER,timeout:90000},async()=>{
    const {chromium}=require('playwright');
    const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
    try{
      for(const mobile of [false,true]){
        const page=await browser.newPage({
          viewport:mobile?{width:390,height:844}:{width:1366,height:768},
          isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',acceptDownloads:true
        });
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('request',r=>{if(/^https?:/i.test(r.url()))errors.push('External call: '+r.url())});
        page.setDefaultTimeout(6000);
        const click=s=>mobile?page.tap(s):page.click(s);
        const advance=()=>click('#advance:not(:disabled)');
        const bell=n=>mobile?click('[data-bell="'+(n-1)+'"]'):page.keyboard.press(String(n));
        try{
          await page.goto(pathToFileURL(resolve(root,'index.html')).href);
          await page.waitForSelector('#advance:not(:disabled)');
          assert.equal(await page.getAttribute('.back','href'),'../#estuary');
          assert.equal(await page.getAttribute('html','data-light'),'deep');
          await click('#light');assert.equal(await page.getAttribute('html','data-light'),'day');await click('#light');
          await advance();await advance();await advance();await advance();await advance();
          await bell(1);await advance();await bell(2);await advance();
          await click('#options');await click('#extras [aria-label="Peak"]');await advance();await advance();
          await click('#options');assert.ok(await page.isDisabled('#extras [aria-label="Peak"]'));
          await click('#extras [aria-label="Loop"]');await advance();await advance();
          await click('#extras [aria-label="Clockwise"]');await advance();
          await bell(1);await page.waitForSelector('#swap');
          const route = () => page.locator('#work .row').allTextContents();
          const before=await route();
          await click('#swap');
          const after=await route();
          assert.equal(before[0],after[0]);assert.notEqual(before[1],after[1]);
          await click('#swap');assert.deepEqual(await route(),before);
          await advance();await bell(1);await advance();
          assert.equal(await page.textContent('h1'),'Ask the jellyfish');
          await click('[data-part="dome"]');await click('[data-part="arms"]');
          assert.match(await page.innerText('#verse'),/Both arrive at III/);
          const [download]=await Promise.all([page.waitForEvent('download'),advance()]);
          assert.equal(await download.failure(),null);
          assert.match(download.suggestedFilename(),/\.png$/);
          await click('#swim');await click('#right');await click('#right');await advance();
          await click('#deeper');await click('#left');await advance();
          await page.waitForSelector('#probe');
          assert.equal(await page.locator('.reflection').count(),0);
          await click(mobile?'[data-guess="0"]':'[data-guess="1"]');
          await page.waitForSelector('.reflection');
          assert.equal(await page.locator('#record tbody tr').count(),3);
          assert.match(await page.innerText('#verse'),mobile?/You called it/:/You picked trip 2/);
          assert.equal(await page.textContent('h1'),'A second heartbeat');
          await click('[data-replay="1"]');
          await page.waitForFunction(()=>document.querySelector('#legend').textContent.includes('journey 2'));
          await click('#return');await page.reload();await advance();
          assert.equal(await page.textContent('h1'),'Ask the jellyfish');
          await click('#openNotes');await click('#restart');await click('#eraseAll');
          assert.equal(await page.evaluate(()=>localStorage.getItem('elsewhere.estuary.signs.1')),null);
          assert.deepEqual(errors,[]);
        }finally{await page.close()}
      }
    }finally{await browser.close()}
  });
