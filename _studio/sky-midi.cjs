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
    // Observe the actual detune values and oscillator waveform. A wheel
    // message must change the signal without restarting the note.
    window.oscs = [];
    const begin = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.frequency.value !== 5.5) oscs.push(this);
      return begin.apply(this,args);
    };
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
  assert(await p.isVisible('#piano'));
  assert(await p.isHidden('#midi-piano'));
  assert.deepEqual(await p.evaluate(()=>permissions[1]),{sysex:false,software:false});
  await p.evaluate(()=>plug('akm','midiplus AKM320'));
  await state('connected');
  assert.deepEqual(await notes(),[]);
  await send([0x90,61,30],[0x90,65,80],[0x90,68,124]);
  assert.equal(await p.textContent('#midi-notes'),'C♯4  F4  G♯4');
  await p.click('#midi-done');
  await lit('C♯4  F4  G♯4');
  assert(await p.isHidden('#piano'));
  assert.equal(await p.locator('#midi-piano .white:visible').count(),52);
  assert.equal(await p.locator('#midi-piano .black:visible').count(),36);
  const active = () => p.locator('#midi-piano .you:visible').evaluateAll(keys =>
    keys.map(k=>Number(k.dataset.midi)));
  assert.deepEqual(await active(),[61,65,68]);
  assert.equal(await p.locator('#midi-piano .you.black').count(),2);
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
  await send([0x90,21,75],[0x90,60,75],[0x90,72,75],[0x90,91,75],[0x90,108,75]);
  await lit('A0  C4  C5  G6  C8');
  assert.deepEqual(await active(),[21,60,72,91,108]);
  for (const color of await p.locator('#midi-piano .you').evaluateAll(keys =>
    keys.map(k=>getComputedStyle(k).backgroundColor))) assert.equal(color,'rgb(194, 154, 247)');
  await send([0x90,0,75],[0x90,127,75]);
  await p.waitForSelector('#midi-piano [data-midi="127"].you');
  assert.deepEqual(await active(),[0,21,60,72,91,108,127]);
  await p.evaluate(()=>unplug('akm'));
  await state('waiting');
  await lit('–');
  assert(await p.isVisible('#piano'));
  assert(await p.isHidden('#midi-piano'));
  await p.click('#keys-toggle');
  await p.evaluate(()=>{plug('akm','midiplus AKM320');plug('other','Second keyboard');});
  await state('connected');
  assert.equal(await p.locator('#midi-piano button:visible').count(),88);
  // A sharp straddles the seam. Clicking either key is independent of
  // the computer octave, even with a shifted QWERTY note held.
  const middle = await p.locator('#midi-piano [data-midi="60"]').boundingBox();
  const sharp = await p.locator('#midi-piano [data-midi="61"]').boundingBox();
  assert(Math.abs(sharp.x+sharp.width/2-middle.x-middle.width)<1);
  assert(sharp.height < middle.height*.7);
  await p.keyboard.down('ShiftRight');
  await p.keyboard.down('q');
  await p.mouse.move(sharp.x+sharp.width/2,sharp.y+sharp.height/2);
  await p.mouse.down();
  await lit('C♯4  C5');
  assert.deepEqual(await active(),[61,72]);
  await p.mouse.up();
  await p.mouse.move(middle.x+middle.width/2,middle.y+middle.height*.8);
  await p.mouse.down();
  await lit('C4  C5');
  await p.mouse.up();
  await p.keyboard.up('q');
  await p.keyboard.up('ShiftRight');
  await lit('–');
  assert.equal(await p.locator('#midi-piano [tabindex="0"]:visible').count(),1);
  await p.focus('#midi-piano [tabindex="0"]');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.down('Enter');
  await lit('B3');
  await p.keyboard.up('Enter');
  await lit('–');
  await p.click('#midi');
  await p.selectOption('#midi-input','other');
  await send([0x90,62,90]);
  assert.equal(await p.textContent('#midi-notes'),'–');
  await p.evaluate(()=>send('other',[0x90,63,90]));
  assert.equal(await p.textContent('#midi-notes'),'D♯4');
  await p.click('#midi-disconnect');
  await state('idle');
  assert(await p.isHidden('#keyboard'), 'restore a previously hidden computer layout');
  await p.click('#keys-toggle');
  await p.waitForSelector('#piano:visible');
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

  await wheels(p,send,lit,notes);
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
  await send([0xe0,0,96],[0xb0,1,95],[0xe0,0,64],[0xb0,1,0]);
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
  await p.waitForSelector('#midi-piano .flower');
  assert.equal(await p.locator('#midi-piano .flower').first().evaluate(k =>
    getComputedStyle(k).backgroundColor),'rgb(255, 206, 114)');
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
  await send([0xe0,0,0],[0xb0,1,60]);
  await p.waitForTimeout(400);
  await send([0x90,46,0],[0x90,53,0],[0xe0,0,64],[0xb0,1,0]);
  await p.waitForFunction(()=>attacks.length>=12);
  assert.deepEqual(await notes(),[46,53,46,53]);
  await p.waitForFunction(()=>oscs.slice(-6).every(o=>o.detune.value === -200));
  await p.keyboard.press('Escape');
  await p.click('#midi');
  await send([0xe0,0,0],[0xb0,1,127]);
  await p.click('#midi-disconnect');
  await p.click('#midi');
  await state('connected');
  assert.equal(await p.textContent('#bend-value'),'0.00 st');
  assert.equal(await p.textContent('#mod-value'),'0%');
  await p.click('#midi-disconnect');
  await p.evaluate(()=>Object.defineProperty(navigator,'requestMIDIAccess',{value:undefined}));
  await p.click('#help');
  await p.click('#midi-guide');
  await state('unsupported');
  assert.deepEqual(errors,[]);
  console.log('MIDI pitch, dynamics, sustain timing, MusicAr-L reply, WAV and loop passed.');
}
async function touch(browser) {
  const p = await browser.newPage({viewport:{width:792,height:260},hasTouch:true});
  p.setDefaultTimeout(7000);
  await p.addInitScript(() => {
    const input = {id:'i61',name:'i61',state:'connected',async open(){},async close(){}};
    Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>({inputs:new Map([[input.id,input]])})});
  });
  await p.goto(new URL('sky/',base).href);
  await p.waitForSelector('body.ready');
  await p.click('#help');
  await p.click('#midi-guide');
  await p.waitForSelector('#midi-monitor');
  await p.click('#midi-done');
  await p.click('#loop');
  assert(await p.isHidden('#thumbs'));
  assert((await p.locator('#garden').boundingBox()).height >= 150);
  await p.click('#loop');
  await p.tap('#midi-piano [data-midi="61"]');
  await p.waitForSelector('#midi-piano [data-midi="61"].you');
  for (const [width,height] of [[390,810],[844,390]]) {
    await p.setViewportSize({width,height});
    await p.waitForSelector('#midi-piano:visible');
    const rect = await p.locator('#midi-piano').boundingBox();
    assert(rect.x >= 0 && rect.x+rect.width <= width && rect.y+rect.height <= height);
  }
  await p.click('#help');
  await p.click('#midi-guide');
  await p.click('#midi-disconnect');
  await p.waitForSelector('#thumbs');
  assert(await p.isHidden('#keyboard'));
  await p.close();
  console.log('MIDI piano tap, short landscape loop, rotation and thumb key restoration passed.');
}
async function wheels(p,send,lit,notes) {
  await p.evaluate(()=>{oscs.length=0;attacks.length=0;});
  await p.click('#midi');
  // i61 channel 3. The two bytes, including the low bits, span a full
  // fourteen-bit pitch wheel. Exercise pre-bend, a chord and the pedal.
  await send([0xe2,127,127],[0xb2,1,64]);
  await p.waitForFunction(()=>document.getElementById('bend-value').textContent==='+2.00 st');
  assert.equal(await p.textContent('#mod-value'),'50%');
  await send([0x92,61,85],[0x92,68,105],[0x91,69,110]);
  await p.waitForFunction(()=>oscs.length===9 && oscs[0].detune.value===200);
  await p.selectOption('#bend-range','12');
  await p.waitForFunction(()=>oscs.slice(0,6).every(o=>o.detune.value>1199));
  await send([0xb2,64,127],[0x82,61,0],[0xe2,64,64]);
  await p.waitForFunction(()=>oscs.slice(0,6).every(o=>Math.abs(o.detune.value-9.376)<.01));
  assert(await p.evaluate(()=>oscs.slice(6).every(o=>o.detune.value===0)));
  await send([0xb2,121,0]);
  await lit('G♯4  A4');
  await p.waitForFunction(()=>oscs[3].detune.value<.01);
  assert.equal(await p.textContent('#mod-value'),'0%');
  await send([0x82,68,0],[0x81,69,0]);
  assert.deepEqual(await notes(),[61,68,69]);
  await p.selectOption('#bend-range','2');
  await p.click('#midi-done');
  await p.keyboard.press('Escape');

  // Measure the first partial directly, using interpolated zero crossings
  // so the result is independent of output sample rate and device clocks.
  await p.evaluate(()=>{oscs.length=0;attacks.length=0;});
  await send([0x92,69,102]);
  await p.waitForTimeout(100);
  await p.evaluate(()=>{
    const first=oscs[0], meter=first.context.createAnalyser();
    meter.fftSize=1024;
    const wave=new Float32Array(meter.fftSize);
    first.connect(meter);
    window.hz=()=>{
      meter.getFloatTimeDomainData(wave);
      const crossings=[];
      for(let i=1;i<wave.length;i++)if(wave[i-1]<0&&wave[i]>=0)
        crossings.push(i-wave[i]/(wave[i]-wave[i-1]));
      return (crossings.length-1)*first.context.sampleRate/(crossings.at(-1)-crossings[0]);
    };
  });
  await p.waitForFunction(()=>Math.abs(hz()-440)<.3);
  await send([0xe2,127,127]);
  await p.waitForFunction(()=>Math.abs(hz()-493.88)<.4);
  await send([0xb2,1,127]);
  await p.waitForFunction(()=>hz()>503);
  await p.waitForFunction(()=>hz()<484);
  await send([0xb2,1,0],[0xe2,0,64]);
  await p.waitForFunction(()=>Math.abs(hz()-440)<.3);
  await send([0x82,69,0]);
  assert.deepEqual(await notes(),[69]);
  await p.keyboard.press('Escape');
  await p.click('#play');
  await p.waitForFunction(()=>oscs.length===6 && oscs[3].detune.value>195);
  await p.waitForFunction(()=>oscs[3].detune.value<.1);
  assert.deepEqual(await notes(),[69,69]);
  await p.keyboard.press('Escape');
  console.log('i61 pitch, chord, channel isolation, pedal, 440 to 494 Hz bend, vibrato and Replay passed.');
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-audio-output','--mute-audio','--disable-background-networking']});
  try { await check(browser); await touch(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
