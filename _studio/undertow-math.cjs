// Run with Node. A site directory can be given as argv[2].
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(process.argv[2] || path.join(__dirname, '../undertow'));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const host = vm.createContext({window:{}});
function inspect(file, marker, fields) {
  const source = read(file);
  if (!source.includes(marker)) throw Error('Missing test hook in ' + file);
  vm.runInContext(source.replace(marker, 'window.inspect = {' + fields + '}; return;'), host, {filename:file});
  return host.window.inspect;
}
const audio = inspect('strings.js', 'return {Instrument,name,record,recordingLength,harmonic};', 'pluckedString,harmonic,pitch');
const score = inspect('score.js', "const transport=$('transport-button'), link=$('link');", 'studies,lengths,pack,unpack,alphabet');
const shape = inspect('engraving.js','return {Harp};','point,boundary,inShell');
let sampleCount=0;
for(let n=0;n<18;n++) for(let i=1;i<20;i++) for(let j=1;j<20;j++) {
  const pt=shape.point(shape.boundary(n+i/20),j/20);
  const actual=shape.inShell(...pt);
  assert.equal(actual.note,n);
  assert(Math.abs(actual.v-j/20)<.00001);
  sampleCount++;
}
assert.equal(shape.inShell(25,25),null);
assert.equal(shape.inShell(982,982),null);
console.log('Checked',sampleCount,'positions on the eighteen strings.');
assert.equal(score.alphabet.length,48);
assert.equal(new Set(score.alphabet).size,48);
for(const symbol of score.alphabet) {
  const code=symbol.repeat(23);
  assert.equal(score.pack(score.unpack(code)),code);
}
for(let n=1;n<=385;n++) {
  const together=score.lengths.every(k=>n%k===0);
  assert.equal(together,n===385);
}
for(const study of score.studies) {
  const {title,bpm,loops,notes}=study;
  assert.equal(notes.length,18);
  assert(notes.every((v,j)=>!j||v>notes[j-1]));
  assert(bpm>=44 && bpm<=120);
  loops.forEach((row,i)=>{
    assert.equal(row.length,score.lengths[i]);
    assert(row.every(s=>s.note>=6*i&&s.note<6*(i+1)&&s.colour>=0&&s.colour<=3));
  });
  assert.deepEqual(score.unpack(score.pack(loops)),loops);
  assert.equal(audio.harmonic(study,0),null);
  study.pearl=true;
  let matches=0;
  for(let t=0;t<385;t++) {
    const h=audio.harmonic(study,t);
    if(!h) continue;
    assert(h.a>0&&h.b>0&&h.a<=12&&h.b<=12);
    assert(h.hz>=225&&h.hz<=1380);
    const f1=audio.pitch(notes[h.low])*h.a;
    const f2=audio.pitch(notes[h.high])*h.b;
    assert(Math.abs(1200*Math.log2(f1/f2))<=16);
    assert(Math.abs(h.hz-Math.sqrt(f1*f2))<1e-8);
    matches++;
  }
  assert(matches>0);
  console.log(title, 'has',matches,'shared overtones selected in 385 pulses.');
}
// A synthetic D3 + A3 dyad must find the 3:2 near-coincidence.
const dyad={notes:[50,57],bpm:72,pearl:true,loops:[[{note:0,on:true}],[{note:1,on:true}],[{on:false}]]};
assert.equal(audio.harmonic(dyad,0).a,3);
assert.equal(audio.harmonic(dyad,0).b,2);
dyad.loops[0][0].on=false;
assert.equal(audio.harmonic(dyad,0),null);

function strength(samples,sampleRate,f) {
  const step=4;
  const start=Math.round(.07*sampleRate),end=Math.round(1.65*sampleRate);
  const angle=2*Math.PI*f/sampleRate*step;
  const dr=Math.cos(angle),di=Math.sin(angle);
  let re=0,im=0,r=1,i=0;
  for(let j=start;j<end;j+=step) {
    const s=samples[j]*(.5-.5*Math.cos(2*Math.PI*(j-start)/(end-start)));
    re+=r*s;
    im+=i*s;
    const tmp=r*dr-i*di;
    i=r*di+i*dr;
    r=tmp;
  }
  return Math.hypot(re,im)*step/(end-start);
}
const allNotes=new Set(score.studies.flatMap(s=>s.notes));
let worst=0,tests=0;
for (const sampleRate of [44100,48000]) {
  const ctx={sampleRate,createBuffer(ch,n) {
    assert.equal(ch,1);
    const values=new Float32Array(n);
    return {getChannelData(){return values}};
  }};
  for(const midi of allNotes) for(let c=0;c<4;c++) {
    const values=audio.pluckedString(ctx,midi,c).getChannelData(0);
    const f=audio.pitch(midi);
    let best=-Infinity,cents=0;
    for(let step=-10;step<=10;step++) {
      const cent=step/5;
      const level=strength(values,sampleRate,f*2**(cent/1200));
      if(level>best){best=level;cents=cent;}
    }
    assert(best>.0001,'No fundamental for MIDI '+midi);
    assert(Math.abs(cents)<=1,'Out of tune at MIDI '+midi+' / '+sampleRate+' Hz, '+cents+' cents');
    worst=Math.max(worst,Math.abs(cents)); tests++;
  }
}
console.log('Measured',tests,'waveguides across two sample rates. Largest tuning offset on a 0.2-cent grid:',worst,'cents.');
