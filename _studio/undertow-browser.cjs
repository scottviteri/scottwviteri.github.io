// Usage: node _studio/undertow-browser.cjs [site-directory] [--full]
// No web server is needed. All requests are served from the supplied directory.
// Set CHROMIUM_BIN for a system Chromium. Otherwise Playwright's default is used.
'use strict';
const {chromium}=require('playwright');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const assert=require('node:assert/strict');
const root=path.resolve(process.argv.slice(2).find(x=>!x.startsWith('--'))||path.join(__dirname,'../undertow'));
const base='https://undertow.test/undertow/';
const issues=[];
const output=process.env.UNDERTOW_TEST_OUT || fs.mkdtempSync(path.join(os.tmpdir(),'undertow-'));
const full=process.argv.includes('--full');
fs.mkdirSync(output,{recursive:true});
const shot=(p,name)=>p.screenshot({path:path.join(output,name+'.png'),fullPage:true});
async function page(b,opts={},fragment='') {
  const p=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true,...opts});
  p.on('pageerror',err=>issues.push(err.message));
  p.on('console',msg=>{if(msg.type()==='error')issues.push(msg.text())});
  await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://undertow.test'||!url.pathname.startsWith('/undertow/')) {
      issues.push(url.href);
      return route.abort();
    }
    const rel=url.pathname.slice('/undertow/'.length)||'index.html';
    if(rel.includes('..'))return route.abort();
    return route.fulfill({path:path.join(root,rel)});
  });
  await p.addInitScript(()=>{
    const Audio=window.AudioContext;
    window.AudioContext=class extends Audio {
      constructor(...args) {
        super(...args);
        window.testAudio=this;
      }
    };
  });
  await p.goto(base+fragment);
  await p.evaluate(()=>document.fonts.ready);
  assert(await p.evaluate(()=>!window.testAudio),'Audio started before a gesture');
  assert.equal(await p.getAttribute('#home','href'),'../#undertow');
  return p;
}
async function mask(p){
  return p.evaluate(()=>Array.from(document.querySelectorAll('.slots button'),b=>b.getAttribute('aria-pressed')==='true'?1:0).join(''));
}
async function score(p) {
  await p.click('#share');
  const link=await p.inputValue('#link');
  await p.keyboard.press('Escape');
  assert(link.startsWith(base+'#u1.'));
  return link;
}
async function wav(p,pulses) {
  const bpm=Number(await p.inputValue('#tempo'));
  await p.click('#share');
  await p.check('input[value="'+pulses+'"]');
  const download=p.waitForEvent('download',{timeout:120000});
  await p.click('#export');
  const d=await download;
  const destination=path.join(output,d.suggestedFilename());
  await d.saveAs(destination);
  const r=fs.readFileSync(destination);
  assert.equal(r.subarray(0,4).toString(),'RIFF');
  assert.equal(r.subarray(8,12).toString(),'WAVE');
  assert.equal(r.readUInt16LE(22),2);
  assert.equal(r.readUInt32LE(24),44100);
  assert.equal(r.readUInt16LE(34),16);
  assert.equal(r.length,44+4*Math.ceil(44100*(pulses*30/bpm+4)));
  let peak=0,stereo=false;
  for(let i=44;i<r.length;i+=4) {
    const l=r.readInt16LE(i),rgt=r.readInt16LE(i+2);
    peak=Math.max(peak,Math.abs(l),Math.abs(rgt));
    if(l!==rgt)stereo=true;
  }
  assert(stereo&&peak>8000&&peak<32000,'Unexpected stereo level');
  console.log(d.suggestedFilename(),r.length,'bytes');
  await p.keyboard.press('Escape');
}

async function run(b) {
  const p=await page(b);
  await shot(p,'start');
  const initial=await score(p);
  const firstMask=await mask(p);
  assert.equal(firstMask.length,23);
  await p.click('#transport-button');
  assert.equal(await p.getAttribute('#transport-button','aria-label'),'Pause');
  await p.waitForFunction(()=>window.testAudio?.state==='running'&&window.testAudio.currentTime>.6);
  await p.waitForFunction(()=>document.querySelectorAll('.slots button.on').length===3);
  await shot(p,'play');
  const shell=await p.locator('#shell').boundingBox();
  const point=(x,y)=>[shell.x+x*shell.width/1000,shell.y+y*shell.height/1000];
  await p.mouse.move(...point(575,720));
  await p.mouse.down();
  await p.mouse.move(...point(250,310),{steps:20});
  await p.mouse.up();
  await shot(p,'sweep');
  await p.click('#transport-button');
  assert.equal(await p.getAttribute('#transport-button','aria-label'),'Play');
  assert.notEqual(await score(p),initial);
  await p.click('#undo-button');
  assert.equal(await score(p),initial);
  await p.click('#reset');
  assert.equal(await mask(p),'0'.repeat(23));
  assert.equal(await p.textContent('#reset'),'Restore');
  await p.click('#reset');
  assert.equal(await mask(p),firstMask);
  await p.keyboard.press('Control+z');
  assert.equal(await mask(p),'0'.repeat(23));
  await p.keyboard.press('Control+z');
  assert.equal(await mask(p),firstMask);
  await p.click('#faster');
  assert.equal(await p.inputValue('#tempo'),'76');
  await p.click('#slower');
  assert.equal(await p.inputValue('#tempo'),'74');
  await p.fill('#tempo','200');
  await p.press('#tempo','Enter');
  assert.equal(await p.inputValue('#tempo'),'120');
  await p.fill('#tempo','74');
  await p.press('#tempo','Enter');
  await p.click('#sound');
  assert.equal(await p.getAttribute('#sound','aria-label'),'Unmute');
  await p.click('#sound');
  assert.equal(await p.getAttribute('#sound','aria-label'),'Mute');
  const dot=p.locator('.slots button').first();
  await dot.click();
  assert.equal((await mask(p))[0],'0');
  await dot.click();
  assert.equal((await mask(p))[0],'1');
  const box=await dot.boundingBox();
  await p.mouse.move(box.x+8,box.y+10);await p.mouse.down();
  await p.mouse.move(box.x+8,box.y-45,{steps:5});await p.mouse.up();
  assert.notEqual(await score(p),initial);
  await p.click('#undo-button');
  assert.equal(await score(p),initial);
  await dot.press('ArrowUp');
  assert.notEqual(await score(p),initial);
  await dot.press('ArrowDown');
  assert.equal(await score(p),initial);
  await p.click('#reset');
  for(const key of ['z','f','y'])await p.keyboard.press(key);
  assert.equal((await mask(p)).split('1').length,4);
  const typed=await score(p);
  await p.click('#next');
  assert.equal(await p.textContent('#track'),'Night ferry');
  await p.click('#prev');
  assert.equal(await score(p),typed);
  await p.keyboard.press('p');
  await p.reload();
  await p.click('#pearl');
  await p.waitForFunction(()=>!document.querySelector('#harmony').hidden);
  assert.match(await p.textContent('#harmony'),/Hz.*×.*≈.*×/);
  await shot(p,'pearl');
  const pearlLink=await score(p);
  assert.match(pearlLink,/\.p$/);
  await p.keyboard.press('p');
  if(full)await wav(p,385);
  await p.keyboard.press('o');
  assert.equal(await p.getAttribute('#pearl','aria-pressed'),'false');
  for(let i=0;i<4;i++) {
    assert.equal((await mask(p)).length,23);
    if(i===0||full)await wav(p,77);
    await p.click('#next');
  }
  await p.close();

  const q=await page(b,{viewport:{width:390,height:844},isMobile:true,hasTouch:true},new URL(typed).hash);
  assert.equal(await score(q),typed);
  await q.tap('#transport-button');
  await q.waitForFunction(()=>window.testAudio?.currentTime>.1);
  await q.tap('#shell');
  assert.notEqual(await score(q),typed);
  await q.tap('#help');
  await shot(q,'guide-mobile');
  await q.tap('#guide .close');
  await q.tap('#share');
  await shot(q,'save-mobile');
  await q.tap('#save-sheet .close');
  await q.tap('#transport-button');
  await q.goto(pearlLink);
  assert.equal(await q.getAttribute('#pearl','aria-pressed'),'true');
  for(const [width,height] of [[320,568],[375,667],[390,844],[844,390],[820,1180],[1366,768]]) {
    await q.setViewportSize({width,height});
    await q.waitForTimeout(80);
    const fits=await q.evaluate(()=>{
      const body=document.body, art=document.querySelector('#shell').getBoundingClientRect();
      const actions=document.querySelector('#actions').getBoundingClientRect();
      return body.scrollWidth<=innerWidth && art.left>=-2 && art.right<=innerWidth+2 && actions.bottom<=innerHeight+1;
    });
    assert(fits,'Layout overflows at '+width+'×'+height);
    await shot(q,'size-'+width+'x'+height);
  }
  await q.close();
  const bad=await page(b,{reducedMotion:'reduce'},'#u1.0.120.XXXXXXXXXXXXXXXXXXXXXXXX');
  assert.equal(await score(bad),initial);
  await bad.close();
  assert.deepEqual(issues,[]);
}
(async()=>{
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_BIN||undefined,
    args:['--disable-dev-shm-usage','--disable-audio-output','--autoplay-policy=user-gesture-required']
  });
  try {
    await run(browser);
    console.log('Undertow browser checks passed. Artifacts written to',output);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
