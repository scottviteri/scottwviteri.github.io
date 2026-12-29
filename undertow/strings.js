// Digital waveguides for a plucked string and a quieter, slightly detuned
// transverse mode. Every sound, including the room response, is made here.
'use strict';
window.Strings = (() => {
  const TAU = Math.PI * 2;
  const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
  const random = seed => () => {
    seed = (Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/2147483648-1;
  };
  const pitch = midi => 440 * 2 ** ((midi-69)/12);
  const name = midi => ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][midi%12] + (Math.floor(midi/12)-1);

  function waveguide(out,rate,f,bright,duration,amplitude,rand) {
    const period=rate/f;
    const w=TAU/period;
    // The low-pass at the bridge costs phase as well as amplitude. Compensate
    // at the fundamental, then tune the last fraction with a first-order allpass.
    const lossPerCycle=(.65-.47*bright)/(f*w*w);
    const q=clamp(2*lossPerCycle/(1+2*lossPerCycle+Math.sqrt(1+4*lossPerCycle)),.009,.69-.32*bright);
    const lag=Math.atan2(q*Math.sin(w),1-q*Math.cos(w))/w;
    const length=Math.floor(period-lag-.5);
    const fraction=Math.tan((period-lag-length)*w/2)/Math.tan(w/2);
    const a=(1-fraction)/(1+fraction);
    const bridgeGain=(1-q)/Math.sqrt(1-2*q*Math.cos(w)+q*q);
    const loss=Math.min(.99996,Math.exp(-6.908/(f*duration))/bridgeGain);
    const ring=new Float32Array(length), noise=new Float32Array(length);
    const pluck=.264-bright*.143+.014*rand();
    const interval=Math.round(length*pluck);
    let mean=0;
    for (let i=0;i<length;i++) noise[i]=rand();
    for (let i=0;i<length;i++) {
      const x=i/length;
      const initial=(x<pluck?x/pluck:(1-x)/(1-pluck))-.5;
      const contact=(x<pluck?1-pluck:-pluck)*(.43+.49*bright);
      const roughness=noise[i]-noise[(i+interval)%length];
      ring[i]=initial*1.46+contact+roughness*(.085+bright*.245);
      mean+=ring[i];
    }
    for(let i=0;i<length;i++) ring[i]-=mean/length;
    let prevInput=ring[length-1], prevOutput=prevInput, smooth=prevInput, pos=0;
    for(let i=0;i<out.length;i++) {
      const sample=ring[pos];
      const delayed=a*(sample-prevOutput)+prevInput;
      prevOutput=delayed;
      prevInput=sample;
      smooth=delayed*(1-q)+smooth*q;
      ring[pos]=loss*smooth;
      out[i]+=sample*amplitude;
      if(++pos===length) pos=0;
    }
  }

  function pluckedString(ctx,midi,colour) {
    const bright=colour/3, f=pitch(midi), rate=ctx.sampleRate;
    const rand=random(972881 + midi*501 + colour*3679);
    const duration=clamp(4.35*(210/f)**.33,2.15,6.1);
    const buffer=ctx.createBuffer(1,Math.ceil(duration*rate),rate);
    const samples=buffer.getChannelData(0);
    waveguide(samples,rate,f,bright,duration,1,rand);
    waveguide(samples,rate,f*1.0019,bright*.69,duration*.89,.29,rand);
    const attack=rate*.0016, tail=rate*.05;
    let sum=0;
    const calibration=Math.floor(rate*.095);
    // Remove the stationary component left by the initial bridge state.
    const dc=Math.exp(-TAU*20/rate);
    let offset=0;
    for(let i=0;i<samples.length;i++) {
      offset=(1-dc)*samples[i]+dc*offset;
      samples[i]-=offset;
      if(i<calibration) sum+=samples[i]*samples[i];
    }
    const scale=.257/Math.sqrt(sum/calibration);
    for(let i=0;i<samples.length;i++) {
      samples[i]*=scale*Math.min(1,i/attack,(samples.length-i)/tail);
    }
    return buffer;
  }

  function chamber(ctx) {
    const rate=ctx.sampleRate;
    const response=ctx.createBuffer(2,Math.floor(rate*3.9),rate);
    const rand=random(11862);
    for(let ch=0;ch<2;ch++) {
      const data=response.getChannelData(ch);
      let fast=0,slow=0,verySlow=0;
      const onset=Math.floor((.024+.004*ch)*rate);
      for(let i=onset;i<data.length;i++) {
        const t=(i-onset)/rate;
        const sample=rand();
        fast=.46*sample+.54*fast;
        slow=.118*sample+.882*slow;
        verySlow=.016*sample+.984*verySlow;
        const reflections=(fast-slow)*Math.exp(-t*3.05)+(slow-verySlow)*Math.exp(-t*1.8);
        data[i]=reflections*Math.min(1,t*16);
      }
      [.027,.046,.063,.089].forEach((offset,i) => {
        data[Math.floor(rate*(offset+ch*(i%2?.004:-.006)))]+=i%2===0?1.4:-1;
      });
    }
    return response;
  }

  // At each pulse, the pearl compares the last ringing note in each pair
  // of voices. Its own pitch is their midpoint in logarithmic frequency.
  function harmonic(study,pulse) {
    if(!study.pearl) return null;
    const ringing=study.loops.map(row=>{
      const limit=Math.min(row.length-1,pulse,Math.floor(1.8*study.bpm/30));
      for(let age=0;age<=limit;age++) {
        const slot=row[(pulse-age)%row.length];
        if(slot.on) return {note:slot.note,age,f:pitch(study.notes[slot.note])};
      }
      return null;
    });
    let best=null;
    for(let i=0;i<2;i++) for(let j=i+1;j<3;j++) {
      const lo=ringing[i],hi=ringing[j];
      if(!lo || !hi || (lo.age && hi.age)) continue;
      for(let a=1;a<=12;a++) {
        const first=a*lo.f;
        const b=Math.round(first/hi.f);
        if(b<1||b>12) continue;
        const second=b*hi.f;
        const gap=Math.abs(1200*Math.log2(first/second));
        const hz=Math.sqrt(first*second);
        if(gap>16 || hz<225 || hz>1380) continue;
        const weight=gap*.16+(a+b)*.53+(lo.age+hi.age)*1.3+Math.abs(Math.log2(hz/540));
        if(!best||weight<best.weight) best={low:lo.note,high:hi.note,a,b,hz,weight};
      }
    }
    return best;
  }

  class Instrument {
    constructor(ctx) {
      this.ctx=ctx;
      this.cache=new Map();
      this.active=new Set();
      this.nodes=[];
      const node=n=>{this.nodes.push(n);return n};
      const gain=g=>{const n=node(ctx.createGain());n.gain.value=g;return n};
      const filter=(type,f,q,g=0)=>{
        const n=node(ctx.createBiquadFilter());
        n.type=type; n.frequency.value=f; n.Q.value=q; n.gain.value=g;
        return n;
      };
      this.lines=[-.23,.13,.32].map(pan=>{
        const p=node(ctx.createStereoPanner());
        p.pan.value=pan;
        return p;
      });
      const body=filter('highpass',53,.72);
      const bus=gain(1);
      this.lines.forEach(line=>line.connect(body));
      body.connect(filter('peaking',115,1.3,-.8))
          .connect(filter('peaking',337,1.8,1.2))
          .connect(filter('peaking',1190,.88,1.4))
          .connect(filter('lowpass',7900,.63)).connect(bus);
      const mix=gain(.95);
      bus.connect(mix);
      const room=node(ctx.createConvolver());
      room.buffer=chamber(ctx);
      this.reflections=gain(.28);
      bus.connect(room).connect(this.reflections).connect(mix);

      // A decaying pair of reflected fingerpicks in the gaps between pulses.
      this.delays=[1.5,2.5].map((multiplier,index)=>{
        const pan=node(ctx.createStereoPanner());
        pan.pan.value=index?.55:-.55;
        const delay=node(ctx.createDelay(2));
        const send=gain(index?.105:.15);
        const low=filter('lowpass',index?2650:3450,.5);
        bus.connect(send).connect(delay).connect(low).connect(pan).connect(mix);
        pan.connect(gain(.33)).connect(delay);
        return {delay,multiplier};
      });
      const compressor=node(ctx.createDynamicsCompressor());
      compressor.threshold.value=-14;
      compressor.knee.value=11;
      compressor.ratio.value=5;
      compressor.attack.value=.003;
      compressor.release.value=.165;
      this.master=gain(.9);
      mix.connect(compressor).connect(this.master).connect(ctx.destination);
    }
    tune(study) {
      this.study=study;
      this.reflections.gain.value=study.room;
      this.tempo(study.bpm,true);
    }
    tempo(value,initial=false) {
      const now=this.ctx.currentTime;
      this.delays.forEach(({delay,multiplier})=>{
        const duration=30/value*multiplier;
        if (initial) {
          delay.delayTime.cancelScheduledValues(now);
          delay.delayTime.setValueAtTime(duration,now);
        }
        else delay.delayTime.setTargetAtTime(duration,now,.24);
      });
    }
    volume(muted,seconds=.012) {
      const g=this.master.gain, now=this.ctx.currentTime;
      g.cancelScheduledValues(now);
      if(seconds===0) g.setValueAtTime(muted?0:.9,now);
      else g.setTargetAtTime(muted?0:.9,now,seconds);
    }
    pluck(note,colour,when,force=1,tag=null) {
      const ctx=this.ctx, midi=this.study.notes[note];
      const cacheKey=midi*4+colour;
      if(!this.cache.has(cacheKey)) {
        if(this.cache.size>=48) this.cache.delete(this.cache.keys().next().value);
        this.cache.set(cacheKey,pluckedString(ctx,midi,colour));
      }
      const string=ctx.createBufferSource();
      string.buffer=this.cache.get(cacheKey);
      const row=Math.floor(note/6), gain=ctx.createGain();
      // A little pitch sag as the initial tension releases.
      string.detune.setValueAtTime(3+colour,when);
      string.detune.setTargetAtTime(0,when+.001,.032);
      gain.gain.value=force*[.29,.33,.26][row]*(1-.08*colour/3);
      string.connect(gain).connect(this.lines[row]);
      const active={string,gain,row,when,tag};
      this.active.add(active);
      string.onended=()=>{
        this.active.delete(active);
        string.disconnect();
        gain.disconnect();
      };
      string.start(when);
    }
    strike(slot,count,row,when) {
      const p=count%385;
      // Each phrase accents its own downbeat. The other two phases colour it.
      const [a,b]=[[7,5],[5,11],[11,7]][row];
      const beat=p%[11,7,5][row];
      const force=(beat===0?1.1:.86)+.12*Math.cos(p*TAU/a)+.06*Math.sin(p*TAU/b);
      const lag=[.001,.012,.022][row]+.005*Math.sin(p*TAU/b);
      const start=when+lag;
      this.pluck(slot.note,slot.colour,start,force,p);
      return start;
    }
    resonate(pair,pulse,when) {
      const ctx=this.ctx;
      const level=.039*(500/pair.hz)**.32;
      const rise=30/this.study.bpm*.86;
      const duration=rise+2.75;
      for(const [factor,force,line] of [[1,1,2],[1,.46,0],[2,.1,1]]) {
        const string=ctx.createOscillator(), gain=ctx.createGain();
        string.frequency.value=pair.hz*factor;
        if(line===0) {
          string.detune.setValueAtTime(-4,when);
          string.detune.linearRampToValueAtTime(3,when+duration);
        }
        gain.gain.setValueAtTime(0,when);
        gain.gain.linearRampToValueAtTime(level*force,when+rise);
        gain.gain.exponentialRampToValueAtTime(.00001,when+duration);
        string.connect(gain).connect(this.lines[line]);
        const active={string,gain,row:3,when,tag:pulse%385};
        this.active.add(active);
        string.onended=()=>{
          this.active.delete(active); string.disconnect(); gain.disconnect();
        };
        string.start(when);
        string.stop(when+duration+.02);
      }
    }
    cancel(pulse=null,row=null) {
      const now=this.ctx.currentTime;
      for (const item of this.active) {
        if (pulse!==null && item.tag!==pulse%385) continue;
        if (row!==null && row!==item.row) continue;
        // Notes already sounding ring on. A pulse has only one pearl.
        if (pulse!==null && row!==3 && item.when<=now) continue;
        if (item.when>now) item.string.stop(now);
        else {
          const g=item.gain.gain;
          if(g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now);
          else {
            const level=g.value;
            g.cancelScheduledValues(now);
            g.setValueAtTime(level,now);
          }
          g.setTargetAtTime(0,now,.008);
          item.string.stop(now+.075);
        }
      }
    }
    release() {
      this.cancel();
      this.nodes.forEach(n=>n.disconnect());
      this.nodes.length=0;
      this.cache.clear();
    }
  }

  function wav(buffer) {
    const frames=buffer.length, rate=buffer.sampleRate;
    const data=new ArrayBuffer(44+frames*4);
    const header=new DataView(data);
    const id=(offset,value)=>[...value].forEach((s,i)=>header.setUint8(offset+i,s.charCodeAt(0)));
    const u16=(offset,n)=>header.setUint16(offset,n,true);
    const u32=(offset,n)=>header.setUint32(offset,n,true);
    id(0,'RIFF'); u32(4,36+frames*4); id(8,'WAVE');
    id(12,'fmt '); u32(16,16); u16(20,1); u16(22,2);
    u32(24,rate); u32(28,rate*4); u16(32,4); u16(34,16);
    id(36,'data'); u32(40,frames*4);
    const l=buffer.getChannelData(0),r=buffer.getChannelData(1);
    let peak=.0001;
    for (let i=0;i<frames;i++) peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));
    const scale=23300/peak;
    for (let i=0;i<frames;i++) {
      const s=scale*Math.min(1,(frames-i)/(rate*.35));
      header.setInt16(44+i*4,Math.round(l[i]*s),true);
      header.setInt16(46+i*4,Math.round(r[i]*s),true);
    }
    return new Blob([data],{type:'audio/wav'});
  }

  const recordingLength=(study,pulses=77)=>pulses*30/study.bpm+4;
  async function record(study,pulses=77,progress=()=>{}) {
    const rate=44100;
    const seconds=recordingLength(study,pulses);
    const ctx=new OfflineAudioContext(2,Math.ceil(rate*seconds),rate);
    const synth=new Instrument(ctx);
    synth.tune(study);
    const step=30/study.bpm;
    function write(from,to) {
      for(let pulse=from;pulse<to;pulse++) {
        const time=.01+pulse*step;
        for(const [i,row] of study.loops.entries()) {
          const slot=row[pulse%row.length];
          if(slot.on) synth.strike(slot,pulse,i,time);
        }
        const pair=harmonic(study,pulse);
        if(pair) synth.resonate(pair,pulse,time);
      }
    }
    // Keep only a short stretch of the score in the render graph. Suspending
    // an offline context does not advance its audio clock or break echo tails.
    const batch=typeof ctx.suspend==='function' && typeof ctx.resume==='function'?16:pulses;
    const breaks=[];
    for(let from=batch;from<pulses;from+=batch) {
      const time=from*step-.11;
      breaks.push(ctx.suspend(time).then(()=>{
        progress(time/seconds);
        write(from,Math.min(from+batch,pulses));
        return ctx.resume();
      }));
    }
    write(0,Math.min(batch,pulses));
    const [buffer]=await Promise.all([ctx.startRendering(),...breaks]);
    synth.release();
    return wav(buffer);
  }
  return {Instrument,name,record,recordingLength,harmonic};
})();
