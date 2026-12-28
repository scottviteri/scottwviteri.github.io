// Exercise the real instrument, recorder and MusicAr-L with synthetic
// Web MIDI inputs. No device access and no sound from the test browser.
'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const base = process.env.ELSEWHERE_BASE || 'http://127.0.0.1:8779/';
async function check(browser) {
  const p = await browser.newPage({viewport:{width:1240,height:780},reducedMotion:'reduce'});
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(8500);
  await p.addInitScript(() => {
    const inputs = new Map();
    const access = {inputs, get outputs(){ throw Error('Unexpected MIDI output'); }};
    window.plug = (id, name) => {
      const port = {id, name, type:'input', state:'connected', async open(){}, async close(){}};
      inputs.set(id,port);
      access.onstatechange?.({port});
    };
    window.unplug = id => {
      const port = inputs.get(id);
      port.state = 'disconnected';
      inputs.delete(id);
      access.onstatechange?.({port});
    };
    window.send = (id, data) => {
      const port = inputs.get(id);
      port.onmidimessage?.({target:port, data:Uint8Array.from(data)});
    };
    plug('through','Midi Through Port-0');
    window.permissions = [];
    Object.defineProperty(navigator, 'requestMIDIAccess', {configurable:true, value:async options => {
      permissions.push(options);
      if (permissions.length === 1) throw Error('Permission denied');
      return access;
    }});
    window.attacks = [];
    const start = AudioParam.prototype.exponentialRampToValueAtTime;
    AudioParam.prototype.exponentialRampToValueAtTime = function (hz, when) {
      if (hz > 1) attacks.push(Math.round(69 + 12 * Math.log2(hz/440)));
      return start.call(this,hz,when);
    };
    window.packets = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (data,...args) {
      packets.push(data);
      return post.call(this,data,...args);
    };
  });
  const state = s => p.waitForSelector('#midi[data-state=' + s + ']');
  const send = (...messages) => p.evaluate(list=>list.forEach(data=>send('akm',data)),messages);
  const lit = text => p.waitForFunction(s=>document.getElementById('you-notes').textContent === s,text);
  const notes = () => p.evaluate(()=>attacks.filter((_,i)=>i%3===0));
  await p.goto(new URL('sky/',base).href);
  await p.waitForSelector('body.ready');
  assert.deepEqual(await p.evaluate(()=>permissions),[]);
  await p.click('#midi');
  await state('error');
  await p.click('#midi-retry');
  await state('waiting');
  assert.deepEqual(await p.evaluate(()=>permissions[1]),{sysex:false,software:false});
  await p.evaluate(()=>plug('akm','midiplus AKM320'));
  await state('connected');
  assert.deepEqual(await notes(),[]);
  await send([0x90,61,30],[0x90,65,80],[0x90,68,124]);
  assert.equal(await p.textContent('#midi-notes'),'C♯4  F4  G♯4');
  await p.click('#midi-done');
  await lit('C♯4  F4  G♯4');
  assert.deepEqual(await notes(),[61,65,68]);
  await send([0xb0,64,127],[0x80,61,40],[0x90,65,0],[0x90,68,0]);
  await p.waitForTimeout(190);
  await lit('C♯4  F4  G♯4');
  await send([0x90,65,90],[0xb0,64,0]);
  await lit('F4');
  assert.deepEqual(await notes(),[61,65,68,65]);
  await send([0x91,65,90],[0x80,65,0]);
  await p.waitForTimeout(190);
  await lit('F4');
  await send([0x81,65,0]);
  await lit('–');
  await p.keyboard.down('q');
  await send([0x90,60,110],[0x90,91,75],[0xb0,123,0]);
  await lit('C4');
  await p.keyboard.up('q');
  await lit('–');
  await send([0x90,91,75]);
  await p.waitForSelector('[data-extra="G6"]');
  await p.evaluate(()=>unplug('akm'));
  await state('waiting');
  await lit('–');
  await p.evaluate(()=>{plug('akm','midiplus AKM320');plug('other','Second keyboard');});
  await state('connected');
  await p.click('#midi');
  await p.selectOption('#midi-input','other');
  await send([0x90,62,90]);
  assert.equal(await p.textContent('#midi-notes'),'–');
  await p.evaluate(()=>send('other',[0x90,63,90]));
  assert.equal(await p.textContent('#midi-notes'),'D♯4');
  await p.click('#midi-disconnect');
  await state('idle');
  await lit('–');
  await p.click('#midi');
  await state('connected');
  assert.equal(await p.inputValue('#midi-input'),'akm');
  await p.click('#midi-done');
  await send([0x90,61,65]);
  await lit('C♯4');
  await p.keyboard.press('Escape');
  await lit('–');
  await send([0x90,61,65]);
  await lit('C♯4');
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await lit('–');
  console.log('MIDI permission, hot-plug, velocity-zero release, pedal, channels, source changes and Stop passed.');

  await p.click('#help');
  await p.click('#forget');
  await p.click('#dismiss');
  await require('./sky-load.cjs')(p);
  await p.click('#duet');
  await p.selectOption('#timing','cue');
  await p.click('input[value=me] + span');
  await p.click('#start-duet');
  await p.click('#record');
  await p.waitForSelector('#record[aria-pressed=true]');
  await send([0x90,61,25],[0x90,65,80],[0x90,68,125],[0xb0,64,127]);
  await send([0x80,61,0],[0x80,65,0],[0x80,68,0]);
  await p.waitForTimeout(350);
  assert.equal(await p.evaluate(()=>packets.some(p=>p.input)),false);
  await send([0xb0,64,0]);
  await p.waitForFunction(()=>packets.some(p=>p.input));
  const {input,sync} = await p.evaluate(()=>({
    input:packets.find(p=>p.input).input,
    sync:packets.flatMap(p=>p.sync?.notes || [])
  }));
  assert.deepEqual(input.history.map(n=>n.key),[61,65,68]);
  assert(input.history.every(n=>n.duration>=300));
  assert.deepEqual(sync.map(n=>n[0]),[61,65,68]);
  assert(sync[0][1]<sync[1][1] && sync[1][1]<sync[2][1]);
  assert.equal(input.listen,false);
  await p.waitForSelector('#pass');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#piano .flower');
  assert.equal(await p.getAttribute('#engine','data-last'),'musicar');
  await p.click('#record');
  await p.waitForSelector('#library[open] #save[href]');
  const [download] = await Promise.all([p.waitForEvent('download'),p.click('#save')]);
  const bytes = await require('node:fs/promises').readFile(await download.path());
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert(new Int16Array(bytes.buffer,bytes.byteOffset+44,(bytes.length-44)/2).some(v=>Math.abs(v)>500));
  await p.click('#close-library');
  await p.keyboard.press('Escape');
  await p.click('#duet');
  await p.click('#solo');
  await p.click('#loop');
  await p.selectOption('#tempo','120');
  await p.selectOption('#beats','4');
  await p.evaluate(()=>attacks.length=0);
  await send([0x90,46,70],[0x90,53,80]);
  await p.waitForTimeout(140);
  await send([0x90,46,0],[0x90,53,0]);
  await p.waitForFunction(()=>attacks.length>=12);
  assert.deepEqual(await notes(),[46,53,46,53]);
  await p.keyboard.press('Escape');
  await p.click('#midi');
  await p.click('#midi-disconnect');
  await p.evaluate(()=>Object.defineProperty(navigator,'requestMIDIAccess',{value:undefined}));
  await p.click('#help');
  await p.click('#midi-guide');
  await state('unsupported');
  assert.deepEqual(errors,[]);
  console.log('MIDI pitch, dynamics, sustain timing, MusicAr-L reply, WAV and loop passed.');
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-audio-output','--mute-audio','--disable-background-networking']});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
