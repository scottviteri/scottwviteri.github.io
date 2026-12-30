'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
  const lengths=[11,7,5], cycle=385;
  const keys='zxcvbnasdfghqwerty';
  const roman=['I','II','III','IV'];
  const tuning=[
    {
      title:'First light', bpm:74, room:.36,
      notes:[38,45,47,50,52,54, 57,59,62,64,66,69, 71,74,76,78,81,83],
      parts:['1..2.4.3..2','5.31.4.','2..1.'],
    },{
      title:'Night ferry', bpm:59, room:.49,
      notes:[35,42,45,47,50,52, 54,57,59,62,64,66, 69,71,74,76,78,81],
      parts:['1...2.3..4.','4..21.3','..2..'],
    },{
      title:'Salt garden', bpm:103, room:.21,
      notes:[40,44,47,49,51,54, 56,59,61,63,66,68, 71,73,75,78,80,83],
      parts:['12.3..5.41.','3.254.2','.3.12'],
    },{
      title:'Still water', bpm:49, room:.61,
      notes:[36,43,48,50,55,57, 60,62,67,69,72,74, 76,79,81,84,86,91],
      parts:['1....2..4..','..31...','...1.'],
    }
  ];
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijkl';
  const fresh=i=>{
    const {title,bpm,room,notes,parts}=tuning[i];
    const loops=parts.map((part,row)=>[...part].map((ch,step)=>({
      note:6*row+(ch==='.' ? (row*2+step*3+i)%5 : Number(ch)-1),
      colour:(i===3?0:(row+step+i)%3)+Number(i===2),
      on:ch!=='.'
    })));
    return {title,bpm,room,notes,loops,pearl:false};
  };
  function pack(part) {
    return part.flat().map(({note,colour,on})=>alphabet[(on?0:24)+4*(note%6)+colour]).join('');
  }
  function unpack(code) {
    let k=0;
    return lengths.map((n,i)=>Array.from({length:n},()=>{
      const v=alphabet.indexOf(code[k++]);
      return {note:i*6+Math.floor(v%24/4),colour:v%4,on:v<24};
    }));
  }

  const studies=tuning.map((_,i)=>fresh(i));
  const histories=tuning.map(()=>[]);
  let current=0, study=studies[0];
  const transport=$('transport-button'), link=$('link');
  const art=new Nautilus.Harp();
  const curves=[];
  const ui=study.loops.map((row,i)=>{
    const wrapper=document.createElement('div');
    wrapper.className='row';
    wrapper.setAttribute('role','group');
    wrapper.setAttribute('aria-label',['Low','Middle','High'][i]+' current, '+row.length+' pulses');
    const label=document.createElement('strong');
    label.textContent=row.length;
    const dots=document.createElement('div');
    dots.className='slots';
    const wave=document.createElementNS('http://www.w3.org/2000/svg','svg');
    wave.setAttribute('viewBox','0 -3 '+row.length+' 6');
    wave.setAttribute('preserveAspectRatio','none');
    wave.setAttribute('aria-hidden','true');
    const line=document.createElementNS(wave.namespaceURI,'path');
    line.setAttribute('vector-effect','non-scaling-stroke');
    wave.append(line);
    dots.append(wave);
    curves.push(line);
    wrapper.append(label,dots);
    $('currents').append(wrapper);
    return row.map((_,j)=>{
      const b=document.createElement('button');
      b.tabIndex=j===0?0:-1;
      dots.append(b);
      return b;
    });
  });
  const empty=()=>study.loops.every(row=>row.every(s=>!s.on));
  let written=null,writeTimer;
  function clearWritten(){
    clearTimeout(writeTimer);
    written?.classList.remove('written');written=null;
    $('number').textContent='Study '+roman[current];
  }
  function showWritten(i,j){
    clearWritten();
    written=ui[i][j];written.classList.add('written');
    const note=study.loops[i][j];
    $('number').textContent=(note.on?noteName(note.note):'Muted')+' · dot '+(j+1)+' of '+ui[i].length;
    writeTimer=setTimeout(clearWritten,2200);
  }
  const noteName=n=>Strings.name(study.notes[n]);
  const label=n=>noteName(n)+' · '+keys[n].toUpperCase();
  let noticeTimeout=0;
  function notify(text) {
    clearTimeout(noticeTimeout);
    $('notice').textContent=text;
    $('notice').classList.add('visible');
    noticeTimeout=setTimeout(()=>$('notice').classList.remove('visible'),2500);
  }
  function refresh() {
    clearWritten();
    $('pearl').setAttribute('aria-pressed',String(study.pearl));
    $('pearl').title=study.pearl?'Silence shared harmonics (O)':'Listen for shared harmonics (O)';
    $('track').textContent=study.title;
    $('number').textContent='Study '+roman[current];
    $('tempo').value=study.bpm;
    const code=pack(study.loops);
    $('undo-button').disabled=!histories[current].some(old=>old!==code);
    const clear=$('reset');
    clear.querySelector('span').textContent=empty()?'Restore':'Clear';
    clear.title=empty()?'Restore the original study':'Clear all three currents';
    study.loops.forEach((row,i)=>{
      let d='', prior=0;
      row.forEach((slot,j)=>{
        const dot=ui[i][j];
        const pitch=noteName(slot.note);
        const y=slot.on?2.5-slot.note%6:0;
        d+=j===0?'M.5 '+y:' C'+j+' '+prior+' '+j+' '+y+' '+(j+.5)+' '+y;
        prior=y;
        dot.style.setProperty('--bend',(y/6)+'em');
        dot.title=pitch+' · Tap to '+(slot.on?'silence':'play')+' · Drag vertically to retune';
        dot.setAttribute('aria-pressed',slot.on?'true':'false');
        dot.setAttribute('aria-label','Pulse '+(j+1)+', '+pitch+'. Up or down to retune.');
      });
      curves[i].setAttribute('d',d);
    });
  }
  function checkpoint() {
    const history=histories[current], code=pack(study.loops);
    if(history.at(-1)!==code) history.push(code);
    if(history.length>128) history.shift();
  }

  let ctx=null, synth=null, muted=false;
  let running=false, origin=0, frozen=0, next=0, frame=0, timer=0;
  let pending=[], skip=[-1,-1,-1], last=-1;
  const step=()=>30/study.bpm;
  const position=()=>running?Math.max(0,(ctx.currentTime-origin)/step()):frozen;

  // Keep sample scheduling independent of painting. Only the UI follows
  // requestAnimationFrame. A throttled tab gets a longer scheduling horizon.
  function schedule(ahead=document.hidden?1.8:.1) {
    if(!running) return;
    const now=ctx.currentTime;
    next=Math.max(next,Math.ceil((now-origin-.035)/step()));
    while(origin+next*step()<now+ahead) {
      const when=Math.max(origin+next*step(),now+.001);
      study.loops.forEach((row,i)=>{
        const slot=row[next%row.length];
        if(slot.on&&skip[i]!==next) {
          const at=synth.strike(slot,next,i,when);
          pending.push({at,note:slot.note,pulse:next,row:i});
        }
      });
      const pair=Strings.harmonic(study,next);
      if(pair) {
        synth.resonate(pair,next,when);
        pending.push({at:when,pair,pulse:next,row:3});
      }
      next++;
    }
    if(pending.length>65) pending=pending.slice(-45);
  }
  function reschedule() {
    if(!running) return;
    const from=Math.floor(position())+1;
    for(let n=from;n<next;n++) synth.cancel(n);
    pending=pending.filter(h=>h.pulse<from);
    next=from;
    schedule();
  }
  function heads(n) {
    if(n===last) return;
    ui.forEach(row=>{
      if(last>=0) row[last%row.length].classList.remove('on');
      if(n>=0) row[n%row.length].classList.add('on');
    });
    last=n;
    if($('guide').open) countdown();
  }
  function paint() {
    if(!running) return;
    const now=ctx.currentTime;
    const phase=position();
    const pulse=Math.floor(phase);
    heads(pulse);
    pending=pending.filter(hit=>{
      if (hit.at>now) return true;
      if(now-hit.at<.16) {
        if(hit.pair) reveal(hit.pair);
        else art.light(hit.note,.87);
      }
      return false;
    });
    const movement=art.reduced.matches?0:phase;
    if(movement!==art.clock) {
      art.clock=movement;
      art.wake();
    }
    frame=requestAnimationFrame(paint);
  }
  function interrupted() {
    if(ctx.state!=='running'&&running&&!document.hidden) {
      pause();
      notify('Audio paused. Tap Play to resume.');
    }
  }
  function unlock() {
    try {
      if(!ctx) {
        const Audio=window.AudioContext||window.webkitAudioContext;
        ctx=new Audio({latencyHint:'interactive'});
        ctx.addEventListener('statechange',interrupted);
      }
      if(ctx.state!=='running') ctx.resume().catch(()=>notify('Tap Play again to allow sound.'));
      if(!synth) {
        synth=new Strings.Instrument(ctx);
        synth.tune(study);
        synth.volume(muted,0);
      } else synth.volume(muted);
      return true;
    } catch {
      notify('This browser could not start Web Audio.');
      return false;
    }
  }
  function syncTransport() {
    const description=running?'Pause':'Play';
    transport.setAttribute('aria-label',description);
    transport.title=description+' (P)';
    transport.classList.toggle('playing',running);
  }
  function start() {
    if(running||!unlock()) return;
    running=true;
    origin=ctx.currentTime+.054-frozen*step();
    next=Math.ceil(frozen);
    timer=setInterval(schedule,25);
    schedule(); paint();
    syncTransport();
  }
  function pause(rewind=false) {
    if(running||rewind) {
      frozen=rewind?0:position();
      running=false;
      clearInterval(timer); cancelAnimationFrame(frame);
      pending=[]; skip.fill(-1); reveal(null);
      if(synth) {
        const fading=synth;
        synth=null;
        fading.volume(true,.006);
        fading.cancel();
        setTimeout(()=>fading.release(),90);
      }
      art.still();
      if(rewind) {
        heads(-1);
        art.clock=0;
        art.wake();
      }
      syncTransport();
    }
  }
  function toggle() {
    if(running) pause();
    else {
      start();
      if(empty()) notify('Strum a string to write the first note.');
    }
  }
  function changeStudy(i) {
    const restart=running;
    const edited=histories[current].length>0;
    pause(true);
    current=(i+studies.length)%studies.length; study=studies[current];
    art.focus(-1);
    refresh();
    if(edited)notify('Your edits will be here when you switch back.');
    if(restart) start();
  }
  function tempo(n) {
    const value=clamp(Math.round(n)||study.bpm,44,120);
    if(value===study.bpm) {
      $('tempo').value=value;
      return;
    }
    const phase=position();
    study.bpm=value;
    $('tempo').value=value;
    if(running) origin=ctx.currentTime-phase*step();
    synth?.tempo(value);
    reschedule();
  }
  function undo() {
    let old=histories[current].pop();
    const code=pack(study.loops);
    while(old===code) old=histories[current].pop();
    if(!old) return;
    study.loops=unpack(old);
    if(empty()) pause(true);
    refresh(); reschedule();
  }
  function reset() {
    checkpoint();
    const restore=empty();
    pause(true);
    if(restore) study.loops=fresh(current).loops;
    else study.loops.flat().forEach(slot=>slot.on=false);
    refresh();
    notify(restore?'Original notes restored.':'Strum the shell to begin a new score.');
  }
  function mute() {
    muted=!muted;
    synth?.volume(muted);
    const button=$('sound');
    button.title=muted?'Unmute':'Mute';
    button.setAttribute('aria-label',button.title);
    button.querySelector('use').setAttribute('href',muted?'#quiet':'#speaker');
  }
  let harmonyTimeout=0;
  function reveal(pair) {
    clearTimeout(harmonyTimeout);
    art.harmonics(pair);
    $('harmony').hidden=!pair;
    if(!pair) return;
    $('frequency').textContent=Math.round(pair.hz)+' Hz';
    $('pair').textContent=pair.a+'×'+noteName(pair.low)+' ≈ '+pair.b+'×'+noteName(pair.high);
    harmonyTimeout=setTimeout(()=>$('harmony').hidden=true,2400);
  }
  function pearl() {
    study.pearl=!study.pearl;
    if(study.pearl) {
      if(!running&&!empty()) start();
      if(study.loops.filter(row=>row.some(slot=>slot.on)).length<2) {
        notify('Play notes in two currents for the pearl to sing.');
      } else notify('Pearl on · Listening for shared harmonics');
    } else {
      synth?.cancel(null,3);
      pending=pending.filter(h=>!h.pair);
      reveal(null);
      notify('Pearl off');
    }
    refresh();
    reschedule();
  }
  function preview(slot) {
    if(!unlock()) return;
    synth.pluck(slot.note,slot.colour,ctx.currentTime+.002,1.1);
    art.light(slot.note);
  }

  let lastStrum=0;
  function play(note,v=.6) {
    const rowIndex=Math.floor(note/6);
    if(!running) {
      skip[rowIndex]=Math.round(frozen);
      start();
    }
    if(!running) return;
    const row=study.loops[rowIndex], now=ctx.currentTime;
    const when=clamp(lastStrum+.014,now+.002,now+.122);
    lastStrum=when;
    const pulse=Math.max(0,Math.round((when-origin)/step()));
    // Hear the finger immediately. Only the return voyage is quantised.
    const slot=row[pulse%row.length];
    slot.on=true; slot.note=note; slot.colour=clamp(Math.floor(v*4),0,3);
    skip[rowIndex]=pulse;
    synth.cancel(pulse,rowIndex);
    pending=pending.filter(h=>h.pulse!==pulse||h.row!==rowIndex);
    synth.pluck(note,slot.colour,when,1.12);
    // The pearl may have answered this pulse already. Let it hear the new note.
    const pair=pulse<next&&Strings.harmonic(study,pulse);
    if(pair&&(pair.low===note||pair.high===note)) {
      synth.cancel(pulse,3);
      pending=pending.filter(h=>h.pulse!==pulse||!h.pair);
      synth.resonate(pair,pulse,when);
      pending.push({at:when,pair,pulse,row:3});
    }
    art.light(note,1.18);
    refresh();
    showWritten(rowIndex,pulse%row.length);
  }
  const harp=$('shell');
  const fingers=new Map();
  let selected=0;
  function hover(n) {
    if(n>=0) selected=n;
    art.focus(n,n<0?'':label(n));
  }
  harp.addEventListener('pointerdown',e=>{
    if(e.button!==0) return;
    const hit=art.locate(e.clientX,e.clientY);
    // Leave any focused control. This also commits a typed tempo.
    if(document.activeElement!==harp) document.activeElement?.blur();
    harp.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,note:hit?.note??-1});
    checkpoint();
    if(!hit) return;
    e.preventDefault();
    hover(hit.note);
    play(hit.note,hit.v);
  });
  harp.addEventListener('pointermove',e=>{
    const touch=fingers.get(e.pointerId);
    if(!touch) {
      const hit=art.locate(e.clientX,e.clientY);
      if(e.pointerType!=='touch') hover(hit?.note??-1);
      return;
    }
    const x=e.clientX,y=e.clientY, dx=x-touch.x,dy=y-touch.y;
    const rect=harp.getBoundingClientRect();
    const count=clamp(Math.ceil(Math.hypot(dx,dy)/6),1,64);
    for(let i=1;i<=count;i++) {
      const hit=art.locate(touch.x+dx*i/count,touch.y+dy*i/count,rect);
      const n=hit?.note??-1;
      if(n!==touch.note) {
        touch.note=n;
        hover(n);
        if(hit) play(n,hit.v);
      }
    }
    touch.x=x;touch.y=y;
  });
  for(const type of ['pointercancel','lostpointercapture','pointerup']) {
    harp.addEventListener(type,e=>{
      fingers.delete(e.pointerId);
      if(e.pointerType!=='mouse'&&!fingers.size) hover(-1);
    });
  }
  harp.addEventListener('pointerleave',e=>{
    if(!fingers.has(e.pointerId)) hover(-1);
  });
  harp.addEventListener('blur',()=>hover(-1));
  function announce() {
    $('selection').textContent='String '+(selected+1)+' of 18, '+noteName(selected)+', key '+keys[selected].toUpperCase();
  }
  harp.addEventListener('focus',()=>{hover(selected);announce();});
  harp.addEventListener('keydown',e=>{
    if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault();
      hover((selected+(['ArrowRight','ArrowUp'].includes(e.key)?1:17))%18);
      announce();
    } else if(e.key==='Enter'&&!e.repeat) {
      e.preventDefault(); checkpoint(); play(selected,e.shiftKey?.94:.6);
    }
  });
  function editStep(i,j,from) {
    const slot=study.loops[i][j];
    if(slot.on) preview(slot);
    refresh(); reschedule();
    showWritten(i,j);
    if(from!==undefined&&from!==slot.note)
      $('number').textContent=noteName(from)+' → '+noteName(slot.note)+' · dot '+(j+1);
    else if(!running)$('number').textContent=(slot.on?noteName(slot.note):'Muted')+' · drag ↕ to tune';
  }
  function slotName(i,j,button) {
    const rect=button.getBoundingClientRect(), tip=$('slot-preview');
    tip.textContent=noteName(study.loops[i][j].note);
    tip.style.left=(rect.x+rect.width/2)+'px';
    tip.style.top=rect.top+'px';
    tip.hidden=false;
  }
  ui.forEach((row,i)=>row.forEach((button,j)=>{
    let drag=null;
    button.addEventListener('focus',()=>row.forEach(b=>b.tabIndex=b===button?0:-1));
    button.addEventListener('keydown',e=>{
      if(['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault();
        row[(j+(e.key==='ArrowLeft'?-1:1)+row.length)%row.length].focus();
      }
      if(['ArrowUp','ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const slot=study.loops[i][j];
        const from=slot.on?slot.note:undefined;
        checkpoint();
        slot.note=i*6+clamp(slot.note%6+(e.key==='ArrowUp'?1:-1),0,5);
        slot.on=true;
        editStep(i,j,from);
        slotName(i,j,button);
      }
    });
    button.addEventListener('blur',()=>$('slot-preview').hidden=true);
    button.addEventListener('pointerdown',e=>{
      if(e.button!==0) return;
      button.setPointerCapture(e.pointerId);
      drag={start:e.clientY,initial:study.loops[i][j].note,on:study.loops[i][j].on,moved:false};
      slotName(i,j,button);
    });
    button.addEventListener('pointermove',e=>{
      if(!drag||!button.hasPointerCapture(e.pointerId)) return;
      const steps=Math.round((drag.start-e.clientY)/18);
      if(!drag.moved&&!steps) return;
      if(!drag.moved) checkpoint();
      drag.moved=true;
      const slot=study.loops[i][j];
      const nextNote=i*6+clamp(drag.initial%6+steps,0,5);
      if(nextNote===slot.note&&slot.on) return;
      slot.note=nextNote;
      slot.on=true;
      editStep(i,j,drag.on?drag.initial:undefined);
      slotName(i,j,button);
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      button.addEventListener(event,()=>$('slot-preview').hidden=true);
    }
    button.addEventListener('click',e=>{
      if(drag?.moved&&e.detail!==0) {
        drag=null;
        return;
      }
      checkpoint();
      const slot=study.loops[i][j]; slot.on=!slot.on;
      editStep(i,j);
      drag=null;
    });
  }));

  function scoreLink() {
    const location=new URL(window.location.href);
    location.search='';
    location.hash='u1.'+current+'.'+study.bpm+'.'+pack(study.loops)+(study.pearl?'.p':'');
    return location.protocol==='file:'?location.hash:location.href;
  }
  function openLink() {
    const fragment=window.location.hash.slice(1);
    if(!fragment) return;
    const parsed=fragment.match(/^u1\.([0-3])\.(\d{2,3})\.([0-9A-Za-l]{23})(\.p)?$/);
    if(!parsed||Number(parsed[2])<44||Number(parsed[2])>120) {
      notify('Could not read this score. Opening the study instead.');
      return;
    }
    pause(true);
    const index=Number(parsed[1]);
    studies[index].bpm=Number(parsed[2]);
    studies[index].loops=unpack(parsed[3]);
    studies[index].pearl=Boolean(parsed[4]);
    histories[index].length=0;
    changeStudy(index);
  }
  const stamp=seconds=>Math.floor(seconds/60)+'∶'+String(Math.floor(seconds%60)).padStart(2,'0');
  function countdown() {
    $('alignment').textContent=stamp(Math.ceil((cycle-position()%cycle)*step()));
  }
  function guide() {
    countdown();
    $('guide').showModal();
  }
  const isFile=location.protocol==='file:';
  let rendering=false;
  const duration=pulses=>Strings.recordingLength(study,pulses);
  const selectedLength=()=>Number($('length').querySelector(':checked').value);
  function updateExport() {
    for(const [id,pulses] of [['excerpt',77],['complete',385]]) {
      const seconds=duration(pulses);
      $(id).textContent=stamp(seconds)+' · '+Math.ceil(seconds*176400/1048576)+' MiB';
    }
    $('export').disabled=rendering||empty();
    $('length').disabled=rendering||empty();
    $('export').textContent=rendering?'Recording…':'Save WAV · '+stamp(duration(selectedLength()));
  }
  function save() {
    $('save-title').textContent=study.title;
    $('save-result').textContent=empty()?'Add a note to record this score.':'';
    link.value=scoreLink();
    $('copy').textContent=isFile?'Copy score code':'Copy link';
    if(isFile) $('link-description').textContent='This is a local copy. Append the score code to the web address of Undertow to replay your music.';
    updateExport();
    $('save-sheet').showModal();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link.value);
    } catch {
      link.focus(); link.select();
      if(!document.execCommand?.('copy')) {
        $('save-result').textContent='Select Copy on your device to keep the link.';
        return;
      }
    }
    $('copy').textContent='Copied';
  }
  async function render() {
    if($('export').disabled) return;
    const pulses=selectedLength();
    rendering=true;
    updateExport();
    $('save-result').textContent='';
    const snapshot=JSON.parse(JSON.stringify(study));
    try {
      const wav=await Strings.record(snapshot,pulses,fraction=>{
        $('export').textContent='Recording · '+Math.round(fraction*100)+'%';
      });
      const a=document.createElement('a');
      a.href=URL.createObjectURL(wav);
      a.download='undertow-'+snapshot.title.toLowerCase().replaceAll(' ','-')+'-'+snapshot.bpm+(pulses===385?'-complete':'')+'.wav';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      $('save-result').textContent='Recording ready · '+(wav.size/1048576).toFixed(1)+' MiB';
    } catch {
      $('save-result').textContent='Recording is unavailable here. You can still save the score link.';
    } finally {
      rendering=false;
      updateExport();
    }
  }

  document.querySelectorAll('dialog').forEach(d=>{
    d.querySelectorAll('.close,[data-close]').forEach(b=>b.addEventListener('click',()=>d.close()));
    let outside=false;
    d.addEventListener('pointerdown',e=>outside=e.target===d);
    d.addEventListener('click',e=>{if(outside&&e.target===d) d.close();});
  });
  transport.addEventListener('click',toggle);
  $('prev').addEventListener('click',()=>changeStudy(current-1));
  $('next').addEventListener('click',()=>changeStudy(current+1));
  $('reset').addEventListener('click',reset);
  $('undo-button').addEventListener('click',undo);
  $('faster').addEventListener('click',()=>tempo(study.bpm+2));
  $('slower').addEventListener('click',()=>tempo(study.bpm-2));
  $('tempo').addEventListener('change',e=>tempo(Number(e.target.value)));
  $('tempo').addEventListener('keydown',e=>{if(e.key==='Enter') e.target.blur();});
  $('sound').addEventListener('click',mute);
  $('pearl').addEventListener('click',pearl);
  $('help').addEventListener('click',guide);
  $('share').addEventListener('click',save);
  $('copy').addEventListener('click',copy);
  $('length').addEventListener('change',updateExport);
  $('export').addEventListener('click',render);
  link.addEventListener('click',()=>link.select());
  window.addEventListener('hashchange',openLink);
  // Redrawing the engraving can hold up the page. Schedule past it.
  window.addEventListener('resize',()=>schedule(1.5));
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||e.target.closest('input,textarea')) return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z') {
      e.preventDefault();
      undo();
      return;
    }
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat) return;
    if(e.key.toLowerCase()==='o') {
      e.preventDefault();
      pearl();
    } else if(e.key.toLowerCase()==='p'||(e.key===' '&&!e.target.closest('button,a'))) {
      e.preventDefault();
      toggle();
    } else {
      const index=keys.indexOf(e.key.toLowerCase());
      if(index>=0&&e.key.length===1) {
        e.preventDefault();
        checkpoint(); hover(index); announce(); play(index,e.shiftKey?.94:.46);
      }
    }
  });
  document.addEventListener('keyup',e=>{
    if(keys.indexOf(e.key.toLowerCase())===art.hover&&e.target!==harp) hover(-1);
  });
  // Some browsers allow sound only once the first touch has lifted.
  for(const type of ['pointerup','touchend','click','keydown']) {
    document.addEventListener(type,()=>{if(synth&&ctx.state!=='running') ctx.resume().catch(()=>{});});
  }
  window.addEventListener('pagehide',()=>pause(true));
  document.addEventListener('visibilitychange',()=>{
    if(!running) return;
    schedule();
    if(document.hidden||ctx.state==='running') return;
    ctx.resume().catch(()=>{});
    setTimeout(interrupted,400);
  });
  openLink();
  refresh();
})();
