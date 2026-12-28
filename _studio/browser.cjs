// Run with Playwright installed and a local server at ELSEWHERE_BASE.
// A URL may also point at a published copy. All sessions use a temporary browser profile.
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const root=new URL(process.env.ELSEWHERE_BASE||'http://127.0.0.1:8779/');
const url=path=>new URL(path,root).href;
const worlds=['orrery','undertow','estuary','umbra','aftergrowth','hotel','murmur','sky'];
const heading=async p=>(await p.locator('article.active').getAttribute('id'));
const val=(p,s)=>p.locator(s).textContent();
const check=async (p,s,text)=>assert.equal((await val(p,s)).trim(),text,s);
const until=(p,sel,value)=>p.waitForFunction(([s,v])=>document.querySelector(s)?.textContent.trim()===v,[sel,String(value)],{timeout:15000});
const click=(p,s)=>p.locator(s).click();
async function file(p,s,extension) {
  const [download]=await Promise.all([p.waitForEvent('download'),click(p,s)]);
  assert.equal(await download.failure(),null);
  assert.ok(download.suggestedFilename().endsWith(extension));
  return fs.readFile(await download.path());
}
function checkPage(p,errors){
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(p.url()+' '+e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
  p.on('request',r=>{
    if(/^https?:/i.test(r.url())&&new URL(r.url()).origin!==root.origin)errors.push('External dependency '+r.url());
  });
}
async function page(browser,options={}){
  const errors=[];
  const ctx=await browser.newContext({viewport:{width:1340,height:820},reducedMotion:'reduce',acceptDownloads:true,...options});
  ctx.on('page',p=>checkPage(p,errors));
  const p=await ctx.newPage();
  const done=async()=>{await ctx.close();assert.deepEqual(errors,[]);};
  return {p,done};
}
async function portal(browser){
  const {p,done}=await page(browser);
  await p.goto(url(''));
  const tabs=p.locator('.tab');
  const catalog=await p.locator('main article').evaluateAll(nodes=>nodes.map(el=>el.id));
  assert.equal(await tabs.count(),catalog.length);
  assert.equal(new Set(catalog).size,catalog.length);
  for(const w of worlds)assert.ok(catalog.includes(w));
  const entries=await p.locator('#all a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
  assert.deepEqual(entries,catalog.map(w=>w+'/'));
  for(const [width,height] of [[320,480],[320,568],[375,560],[393,852],[480,320],[568,320],[844,390],[740,850],[768,1024],[890,660],[960,690],[971,650],[1040,680],[1180,680],[1181,687],[1280,800],[1440,900],[1920,1080]]){
    await p.setViewportSize({width,height});
    const problems=await p.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const issues=[];
      const box=el=>el.getBoundingClientRect();
      const list=[...document.querySelectorAll('.tab')];
      function hit(el,x,y){return el.contains(document.elementFromPoint(x,y))}
      const labels=list.map(el=>box(el.querySelector('.tab-label')));
      for(let i=1;i<labels.length;i++)if(labels[i].width&&labels[i].left-labels[i-1].right<2)issues.push('crowded labels '+i);
      for(const el of list){
        el.click();
        const link=document.querySelector('article.active a.enter'), r=box(link);
        for(const x of [r.left+26,r.x+r.width/2,r.right-26])for(const y of [r.y+7,r.bottom-7]){
          if(!hit(link,x,y))issues.push('blocked link '+el.title);
        }
        const t=box(el);
        const rack=box(el.parentNode);
        if(t.left>=rack.left&&t.right<=rack.right&&t.bottom<=innerHeight&&!hit(el,t.x+t.width/2,t.y+t.height/2))issues.push('blocked tab '+el.title);
        if(box(document.querySelector('.active .copy')).top<box(document.querySelector('.mast')).bottom-2)issues.push('crowded mast '+el.title);
      }
      if(document.documentElement.scrollHeight>innerHeight+1)issues.push('page height');
      if(document.body.scrollWidth>innerWidth+1)issues.push('page overflow '+document.body.scrollWidth+' '+[...document.querySelectorAll('body>*')].filter(e=>box(e).right>innerWidth+1).map(e=>e.id));
      return issues;
    });
    assert.deepEqual(problems,[],width+'x'+height+': '+problems);
  }
  await p.keyboard.press('Home');assert.equal(await heading(p),'orrery');
  await p.keyboard.press('ArrowLeft');assert.equal(await heading(p),catalog.at(-1));
  await p.keyboard.press('ArrowRight');assert.equal(await heading(p),'orrery');
  await click(p,'#sound');assert.equal(await p.getAttribute('#sound','aria-pressed'),'true');await click(p,'#sound');
  await click(p,'#directory');assert.equal(await p.locator('#index').isVisible(),true);
  assert.equal(await p.locator('#index .extra a').count(),9);
  await p.keyboard.press('Escape');
  await done();
  const simple=await page(browser,{javaScriptEnabled:false,viewport:{width:375,height:712}});
  await simple.p.goto(url(''));
  assert.equal(await simple.p.locator('article a:visible').count(),catalog.length);
  await simple.done();
}
async function extension(browser){
  // Append sample sites in this temporary browser context only.
  const {p,done}=await page(browser);
  const source=await (await p.request.get(url(''))).text();
  const sample=source.match(/<article id="orrery"[\s\S]*?<\/article>/)[0];
  const extra=Array.from({length:6},(_,i)=>sample.replace(' class="active"','')
    .replace('id="orrery"','id="test-'+i+'"').replace('href="orrery/"','href="test-'+i+'/"')
    .replace('A Single <em>Sun</em>', 'World '+i)).join('\n');
  await p.route(url(''),route=>route.fulfill({contentType:'text/html',body:source.replace('</main>',extra+'</main>')}));
  await p.route(url('test-5/'),route=>route.fulfill({contentType:'text/html',body:'<a href="../#test-5">Return</a>'}));
  await p.goto(url('#test-5'));
  async function visible(){
    await p.waitForFunction(()=>{
      const bar=document.querySelector('#tabs').getBoundingClientRect();
      const tab=document.querySelector('.tab[aria-controls="test-5"][aria-pressed="true"]');
      if(!tab)return false;
      const r=tab.getBoundingClientRect();
      return r.left>=bar.left-1&&r.right<=bar.right+1;
    });
  }
  await visible();
  for(const [width,height] of [[320,568],[834,780],[1440,900]]){
    await p.setViewportSize({width,height});
    await visible();
    await p.keyboard.press('Home');await p.keyboard.press('End');await visible();
    await click(p,'article.active a.enter');await p.waitForURL(url('test-5/'));
    await click(p,'a');await p.waitForSelector('#test-5.active');await visible();
  }
  await done();
}
async function sky(browser){
  const {p,done}=await page(browser,{viewport:{width:820,height:1180},hasTouch:true,isMobile:true});
  await p.goto(url(''));
  await p.tap('#directory');
  await p.tap('#all a[href="sky/"]');
  await p.waitForURL(url('sky/'));
  await p.waitForSelector('body.ready');
  // Keep exercising the reflected melody and its follow-up question.
  // sky-audio.cjs covers the learned partner, recorder and mobile keys.
  await p.waitForSelector('#engine[data-state=ready]');
  assert.equal(await p.inputValue('#engine'),'quartet');
  await p.selectOption('#engine','original');
  assert.equal(await p.getAttribute('#sound','aria-pressed'),'true');
  const touch=await p.context().newCDPSession(p);
  const fingers=(type,...touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints});
  const surface=p.locator('#garden canvas');
  // Observe the actual oscillator attacks. A note has three partials and
  // slides change their frequencies without adding additional attacks.
  await p.evaluate(()=>{
    window.attacks=[];
    const start=OscillatorNode.prototype.start;
    OscillatorNode.prototype.start=function(at){
      window.attacks.push(at);
      return start.call(this,at);
    };
  });
  const attacks=()=>p.evaluate(()=>window.attacks.slice());
  const reset=()=>p.evaluate(()=>{window.attacks=[]});
  const hint=fragment=>p.waitForFunction(s=>document.querySelector('#hint').textContent.includes(s),fragment);
  await p.tap('#help');await p.waitForSelector('#guide[open]');
  await p.tap('#dismiss');
  await p.tap('#loop');
  await until(p,'#hint','First note starts the loop');
  await check(p,'#period','5.00 s loop');
  await p.waitForTimeout(270);
  assert.deepEqual(await attacks(),[]);
  await p.tap('#loop');
  await p.tap('#duet');
  await p.tap('#solo');
  await until(p,'#duet span','Solo');
  for(const [width,height] of [[820,1180],[1180,820],[390,844]]){
    await p.setViewportSize({width,height});
    await p.waitForFunction(()=>document.querySelector('#garden canvas').width===innerWidth*devicePixelRatio);
    await reset();
    await p.tap('#garden');
    await check(p,'#position','The daisy is below.');
    assert.equal((await attacks()).length,3);
    await p.tap('#turn');
    await until(p,'#position','The lantana is below.');
    await p.tap('#dive');await until(p,'#dive span','Return');
    await fingers('touchStart',{x:width/2,y:height/2});
    await fingers('touchMove',{x:width/2,y:height/2-60});
    await fingers('touchEnd');
    await check(p,'#position','The lantana is below. The drop is magnified.');
    await p.tap('#garden');await until(p,'#position','The lantana is below.');
    await p.tap('#turn');await until(p,'#position','The daisy is below.');
    assert.equal((await attacks()).length,3);
  }
  const box=await surface.boundingBox();
  const x=box.x+box.width/2, y=box.y+box.height/2;
  await reset();
  await fingers('touchStart',{id:1,x:x-70,y:y+90},{id:2,x:x+70,y:y-90});
  await p.waitForTimeout(435);
  await check(p,'#position','The daisy is below.');
  for(let i=1;i<=6;i++){
    await fingers('touchMove',{id:1,x:x-70+i*6,y:y+90-i*24},{id:2,x:x+70+i*5,y:y-90+i*20});
  }
  await fingers('touchEnd');
  await p.waitForSelector('#score:visible');
  assert.equal((await attacks()).length,6);

  // Starting with an earlier drawing in memory also leaves an empty loop.
  await p.tap('#loop');await hint('First note');
  await p.selectOption('#beats','4');await p.selectOption('#tempo','120');
  await until(p,'#period','2.00 s loop');
  await reset();
  await p.waitForTimeout(415);
  assert.deepEqual(await attacks(),[]);
  await p.tap('#garden');
  await until(p,'#hint','Recording');
  assert.equal(await p.isDisabled('#tempo'),true);
  await p.waitForSelector('#clock:visible');
  await until(p,'#hint','Play along');
  const times=await attacks();
  assert.equal(times.length,6);
  assert.ok(Math.abs(times[3]-times[0]-2)<.07);
  await p.tap('#layer');
  await until(p,'#hint','Layering');
  await p.tap('#garden');
  await p.tap('#layer');
  await p.tap('#clear');
  await hint('First note');
  assert.equal(await p.isDisabled('#tempo'),false);
  await reset();
  await p.tap('#duet');await p.tap('#start-duet');await p.tap('#garden');
  await hint('leads');
  await hint('Your turn');
  assert.ok((await attacks()).length>=15);
  await p.tap('#garden');
  await p.tap('#play');
  await p.waitForFunction(()=>document.querySelector('#loop').getAttribute('aria-pressed')==='false');
  await reset();
  await p.tap('#play');
  await p.waitForFunction(()=>window.attacks.length>=3);
  await p.waitForTimeout(230);
  assert.equal((await attacks()).length,3,'Replay keeps the recorded note without the partner or the live answer');
  await p.tap('#play');

  await p.tap('#duet');await p.tap('#invite');await hint('leads');await hint('Your turn');
  await p.tap('#garden');await hint('answers');await hint('leads');await hint('Your turn');
  await p.keyboard.press('Escape');
  await reset();
  await p.keyboard.press('c');
  assert.equal((await attacks()).length,3);
  await p.keyboard.press('Escape');
  await p.tap('#sound');assert.equal(await p.getAttribute('#sound','aria-pressed'),'false');
  await reset();
  await p.tap('#garden');
  assert.deepEqual(await attacks(),[]);
  await p.focus('header a');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#sky.active');
  await done();
}
async function tour(browser){
  for(const mobile of [false,true]){
    const {p,done}=await page(browser,mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{});
    const go=s=>mobile?p.tap(s):p.click(s);
    for(const name of worlds){
      await p.goto(url('#'+name));
      await p.waitForSelector('article.active#'+name);
      await go('article.active a.enter');
      await p.waitForURL(url(name+'/'));
      await p.waitForLoadState('load');
      await p.evaluate(()=>document.fonts.ready);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow');
      assert.ok(await p.evaluate(()=>Array.from(document.images).every(el=>el.complete&&el.naturalWidth>0)),name+' image');
      await go('a[href="../#'+name+'"]');
      await p.waitForSelector('article.active#'+name);
    }
    await done();
  }
}
async function umbra(browser){
  for(const software of [false,true]){
    const {p,done}=await page(browser);
    if(software)await p.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){return type.includes('webgl')?null:get.call(this,type,...args);};
    });
    await p.goto(url('umbra/'));
    await check(p,'#match','All three shadows match');
    await until(p,'#blocks','2,318 blocks');
    await p.locator('#amount').press('End');
    await until(p,'#blocks','327 blocks');
    await click(p,'#right');await click(p,'#free');
    await click(p,'#save');
    const share=await p.inputValue('#url');
    const obj=(await file(p,'#object','.obj')).toString();
    assert.ok(obj.split('\n').filter(l=>l.startsWith('f ')).length>100);
    await p.keyboard.press('Escape');await click(p,'#next');
    await p.goto(share);await until(p,'#blocks','327 blocks');
    await p.reload();await until(p,'#blocks','327 blocks');
    await click(p,'#fill');assert.ok((await val(p,'#match')).includes('impossible'));
    await click(p,'#extend');await check(p,'#match','All three shadows match');
    await click(p,'#undo');await click(p,'#trim');await check(p,'#match','All three shadows match');
    await click(p,'#next');assert.ok((await val(p,'#subject')).length);
    await done();
  }
}
async function aftergrowth(browser){
  const {p,done}=await page(browser);
  await p.goto(url('aftergrowth/'));
  assert.match(await val(p,'#cells'),/32,647/);
  await click(p,'#edit');
  await p.keyboard.press('Tab');
  const active=()=>p.evaluate(()=>document.activeElement.getAttribute('aria-label')||document.activeElement.id);
  assert.equal(await active(),'Straight on beat 1');
  await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowRight');
  assert.equal(await active(),'Left on beat 2');
  await p.keyboard.press('Space');await p.keyboard.press('Tab');await p.keyboard.press('Tab');
  assert.equal(await active(),'plant');
  await p.keyboard.press('Enter');await check(p,'#generation','01');
  await click(p,'#compare');assert.ok(await p.isDisabled('#time'));
  await click(p,'#compare');await click(p,'#undoBtn');await check(p,'#generation','00');
  const plot=p.locator('#bloom');await plot.press('ArrowRight');await plot.press('Enter');
  await check(p,'#seeds','2 seeds');
  await click(p,'#children button:first-child');
  await click(p,'.dyes button:nth-of-type(2)');
  const signature=await val(p,'#sig'),cells=await val(p,'#cells');
  await click(p,'#save');
  const share=await p.inputValue('#url');
  const pic=await file(p,'#print','.png');
  assert.equal(pic.readUInt32BE(16),2400);assert.equal(pic.readUInt32BE(20),2400);
  await p.keyboard.press('Escape');await click(p,'#new');
  await p.goto(share);await until(p,'#sig',signature);await p.reload();
  await check(p,'#seeds','2 seeds');await check(p,'#generation','01');
  await check(p,'#sig',signature);await check(p,'#cells',cells);
  await done();
}
async function hotel(browser){
  const {p,done}=await page(browser);
  await p.goto(url('hotel/'));
  const act=async(...moves)=>{for(const move of moves)await click(p,'[data-act="'+move+'"]')};
  const note='I heard <b>two</b> bells.';
  await act('stay','bell','stay','stay','stay');
  await p.fill('#note',note);
  await act('again','r1','waltz');await p.reload();
  await check(p,'#clock','23:57');await check(p,'#night','Night II');
  await click(p,'#open');
  assert.ok((await val(p,'#pages')).includes(note));
  assert.equal(await p.locator('#pages blockquote b').count(),0);
  await p.keyboard.press('Escape');
  await act('stay','stay','stay','again','r2','light','return','stay','hold','aboard');
  const text=(await file(p,'[data-act="copy"]','.txt')).toString();
  assert.ok(text.includes(note)&&text.includes('Hold the door')&&text.includes('Night IV'));
  await act('reset');await click(p,'#confirm [type=submit]');
  await check(p,'#night','Night I');await check(p,'#clock','23:55');
  await done();
}
async function murmur(browser){
  const {p,done}=await page(browser,{reducedMotion:'no-preference'});
  await p.goto(url('murmur/'));
  const [night]=await Promise.all([p.waitForEvent('popup'),click(p,'#open')]);
  await until(p,'#sunCount',174);await until(night,'#moonCount',173);
  await click(night,'#toNight');await until(p,'#sunCount',0);await until(night,'#moonCount',347);
  await night.reload();await until(night,'#moonCount',347);
  await click(p,'#toDay');await until(night,'#moonCount',0);await until(p,'#sunCount',347);
  await click(night,'#freeze');
  await p.waitForSelector('#freeze[aria-label="Resume flight"]');
  await night.close();await p.waitForSelector('#open:visible');
  await click(p,'#split');await until(p,'#sunCount',174);
  await click(p,'#toNight');await until(p,'#moonCount',347);
  await click(p,'#join');await until(p,'#sunCount',347);
  await done();
  const phone=await page(browser,{isMobile:true,hasTouch:true,viewport:{width:375,height:667}});
  await phone.p.addInitScript(()=>{window.open=()=>null});
  await phone.p.goto(url('murmur/'));
  await phone.p.tap('#open');await phone.p.waitForSelector('body.split');
  await phone.p.tap('#toNight');await until(phone.p,'#moonCount',347);
  await phone.p.tap('#join');await until(phone.p,'#sunCount',347);
  await phone.done();
}
async function orrery(browser){
  const {p,done}=await page(browser);
  await p.goto(url('orrery/'));
  await click(p,'#read');await p.waitForSelector('#notebook[open]');await click(p,'#close');
  await click(p,'#chart');await p.waitForSelector('#chart[aria-pressed=true]');
  await click(p,'#chart');await click(p,'#room');await p.waitForSelector('#room[aria-pressed=true]');
  await click(p,'#opposite');await click(p,'#flash');
  await done();
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--disable-dev-shm-usage','--enable-unsafe-swiftshader','--disable-background-networking','--disable-audio-output']});
  const selected=process.argv.slice(2);
  try{
    for(const test of [portal,extension,umbra,aftergrowth,hotel,orrery,murmur,sky,tour]){
      if(selected.length&&!selected.includes(test.name))continue;
      try{await test(browser);console.log('PASS',test.name);}
      catch(err){console.error('FAIL',test.name,err);process.exitCode=1;}
    }
  }finally{await browser.close();}
})();
