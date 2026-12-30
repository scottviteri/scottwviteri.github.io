(() => {
  'use strict';
  const M=window.Fold, chart=window.SolarChart;
  const $=id=>document.getElementById(id);
  const body=document.body, glass=$('glass'), hud=glass.getContext('2d');
  const rail=$('position'), ruler=$('ticks'), ticks=ruler.getContext('2d');
  const notebook=$('notebook');
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const frame={w:0,h:0,cx:0,cy:0,f:0,zoom:1,phase:0,look:[0,0,0,1]};
  const vForward=[0,0,1];
  const room={active:false,pose:window.GlassRoom.firstPose,focus:null,trace:null,ray:null,plot:null};
  function roomTrace() {
    const ray=paths[selected];
    if (room.ray!==ray) {
      room.ray=ray;
      room.trace=window.Chamber.trace(frame.phase,ray);
    }
    return room.trace;
  }
  let world=$('world'), renderer, queued=0, dirty=true;
  let paths=M.paths(0), ordered=paths.slice().sort((a,b)=>b.d-a.d);
  let selected=null, hovered=null, turning=null, onChart=false, plotted=[];
  let running=false, flash=-1, flashStart=0, clockRunning=false, finalMessage=false;
  let last=0, hudScale=1, draggingRail=false, wheelTimer=0, picked=-1e4;
  let drawingTop=0, drawingBottom=0, spin=0;
  // Leave type and controls at full resolution. If a device struggles
  // during motion, reduce only the moving sky and refine it at rest.
  let budget=1400000, previousSky=0, slow=0, fast=0;
  function skyScale(dynamic,now) {
    const dpr=window.devicePixelRatio||1;
    if (!dynamic) {
      previousSky=0;slow=0;
      return Math.min(dpr,2,2600/Math.max(frame.w,frame.h));
    }
    const dt=now-previousSky;
    if (previousSky && dt>48 && dt<700) {
      slow++;fast=0;
      if (slow>=2) {
        const current=Math.min(budget,world.width*world.height);
        budget=Math.max(240000,Math.round(current*.61));
        slow=0;
      }
    } else if (previousSky && dt<24) {
      slow=0;
      if (++fast>100) {budget=Math.min(1700000,Math.round(budget*1.2));fast=0;}
    }
    previousSky=now;
    return Math.min(dpr,1.4,Math.sqrt(budget/(frame.w*frame.h)));
  }
  const held=new Set(), pointers=new Map();
  const speak=s=>{ $('announce').textContent=s; };
  const icon=(btn,name)=>btn.querySelector('use').setAttribute('href','#'+name);
  const caption=(btn,s)=>{btn.querySelector('span').textContent=s;};
  const seconds=p=>p.delay.toFixed(2)+' s';
  const pressed=(b,p)=>b.setAttribute('aria-pressed',p?'true':'false');

  // Render the pulse as one stereo buffer so even a slow GPU keeps the
  // timing. Antipodal rays pick the same scale degree, an octave apart.
  const score=(()=>{
    let audio=null, source=null, buffer=null, enabled=false;
    const Audio=window.AudioContext||window.webkitAudioContext;
    if (!Audio) $('sound').hidden=true;
    function silence() {
      if (!source) return;
      // A fade-out during the fade-in would be overridden, so wait for its end.
      const old=source, from=Math.max(audio.currentTime,old.full);
      old.gain.gain.setTargetAtTime(0,from,.008);
      old.sound.stop(from+.05);
      source=null;
    }
    function compose() {
      if (!paths[0].view) M.project(frame,paths);
      const sr=24000;
      buffer=audio.createBuffer(2,Math.ceil(sr*(M.duration+1.45)),sr);
      const left=buffer.getChannelData(0), right=buffer.getChannelData(1);
      const ratios=[1,9/8,5/4,3/2,5/3,2,9/4,5/2,3,10/3];
      for (const p of ordered) {
        const t=Math.floor(sr*p.delay);
        const pitch=ratios[Math.min(9,Math.floor(Math.abs(p.dir[1])*10+1e-8))];
        const hz=130.8128*pitch*(Math.abs(p.delay-3)<1e-9 ? (p.i<p.other?1:2) : (p.delay<3?1:2));
        const loud=.026*(1.03+4.2*p.angular);
        const w=2*Math.PI*hz/sr;
        const pan=M.clamp(.91*p.view[0]);
        const l=Math.sqrt(.5-.5*pan), r=Math.sqrt(.5+.5*pan);
        const fall=Math.exp(-3.4/sr), rise=Math.exp(-88/sr);
        // Two lightly inharmonic partials, struck and allowed to decay.
        const base=2*Math.cos(w), extra=2*Math.cos(w*2.009);
        let x=0,x0=-Math.sin(w),y=0,y0=-Math.sin(w*2.009),env=1,attack=1;
        for (let j=0; j<sr*1.4; j++) {
          const tone=(x+y*.34*env)*loud*env*(1-attack);
          left[t+j]+=tone*l;right[t+j]+=tone*r;
          const ax=base*x-x0, ay=extra*y-y0;
          x0=x;x=ax;y0=y;y=ay;
          env*=fall;attack*=rise;
        }
      }
    }
    function sound() {
      silence();
      if (!enabled || !clockRunning || flash<0 || document.hidden) return;
      if (!buffer) compose();
      const s=audio.createBufferSource(), gain=audio.createGain();
      s.buffer=buffer; s.connect(gain); gain.connect(audio.destination);
      const full=audio.currentTime+.032;
      gain.gain.setValueAtTime(0,audio.currentTime);
      gain.gain.linearRampToValueAtTime(.88,full);
      s.start(0,Math.min(flash,M.duration));
      source={sound:s,gain,full};
    }
    async function toggle() {
      try {
        if (!Audio) return;
        if (!audio) audio=new Audio();
        if (audio.state==='suspended') await audio.resume();
        enabled=!enabled;
        const label=enabled?'Mute sound':'Enable sound';
        $('sound').setAttribute('aria-label',label);
        $('sound').title=label+' (M)';
        pressed($('sound'),enabled);
        icon($('sound'),enabled?'sound-on':'sound-off');
        if (enabled && clockRunning) {
          // Compose first, then join the flash where it is now.
          if (!buffer) compose();
          flash=(performance.now()-flashStart)/1000;
        }
        sound();
        if (enabled && !clockRunning) {
          // A short, quiet tuning note confirms the gesture.
          const o=audio.createOscillator(), gain=audio.createGain(), now=audio.currentTime;
          o.frequency.value=523.251;
          gain.gain.setValueAtTime(.0001,now);
          gain.gain.exponentialRampToValueAtTime(.038,now+.018);
          gain.gain.exponentialRampToValueAtTime(.0001,now+.65);
          o.connect(gain);gain.connect(audio.destination);o.start();o.stop(now+.68);
        }
        speak(enabled?'Sound on. Flash the sun to hear the light paths.':'Sound off.');
      } catch {
        $('sound').disabled=true;
        speak('Audio is unavailable in this browser.');
      }
    }
    return {toggle,sound,silence,invalidate(){buffer=null;}};
  })();

  function request(scene=true) {
    dirty=dirty||scene;
    if (!queued && !document.hidden) queued=requestAnimationFrame(paint);
  }
  function setLens() {
    const {w,h,zoom}=frame;
    frame.cx=w*.5;
    frame.cy=h*(h>w*1.1?.485:.50);
    frame.f=.78*Math.min(h,w*1.02)*zoom;
  }
  function fit(canvas,g,w,h) {
    w=Math.round(w*hudScale);h=Math.round(h*hudScale);
    // Setting the size clears a canvas even when the size is the same.
    if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
    g.setTransform(hudScale,0,0,hudScale,0,0);
  }
  function layout() {
    frame.w=glass.clientWidth; frame.h=glass.clientHeight;
    if (!frame.w||!frame.h) return;
    hudScale=Math.min(window.devicePixelRatio||1,2.5);
    fit(glass,hud,frame.w,frame.h);
    drawingTop=document.querySelector('nav').getBoundingClientRect().bottom+3;
    drawingBottom=$('deck').getBoundingClientRect().top-7;
    setLens();request();
  }
  function aimAt(dir) {
    const from=M.rot(frame.look,vForward);
    return M.unit(M.mul(M.arc(from,dir),frame.look));
  }
  function setPhase(t) {
    if ((t<0 || t>1) && selected!==null) selected=paths[selected].other;
    frame.phase=t<0?t+1:t>1?t-1:t;
    paths=M.paths(frame.phase);ordered=paths.slice().sort((a,b)=>b.d-a.d);
    if (selected!==null && !onChart && !room.active) frame.look=aimAt(paths[selected].dir);
    room.focus=null;
    hovered=null; turning=null;finalMessage=false;
    score.invalidate();request();
  }
  function setZoom(z) {
    frame.zoom=M.clamp(z,.57,2.35);hovered=null;setLens();request();
  }
  function setButtons() {
    const pulse=flash>=0, active=pulse?clockRunning:running;
    body.classList.toggle('pulse',pulse);
    body.classList.toggle('charting',onChart);
    body.classList.toggle('inRoom',room.active&&!onChart);
    $('roomIntro').hidden=!room.active||onChart;
    pressed($('room'),room.active);
    caption($('room'),room.active?'View sky':'Room');
    $('room').title=room.active?'Return to the sky (G)':'Trace a ray through one room (G)';
    $('room').querySelector('small').textContent=room.active?'Sky':'Room';
    glass.setAttribute('aria-label',onChart?'Two equal-area charts of opposite directions':
      room.active?'One room with a light ray crossing paired walls':'View of the folded sky');
    const playLabel=pulse?(active?'Pause the flash':'Play the flash'):(active?'Pause the orbit':'Travel along the orbit');
    icon($('travel'),active?'pause':'play');
    $('travel').setAttribute('aria-label',playLabel);$('travel').title=playLabel+' (P)';
    caption($('flash'),pulse?'End flash':'Flash the sun');
    $('flash').title=(pulse?'End flash':'Flash the sun')+' (Space)';
    icon($('flash'),pulse?'stop':'spark');
    pressed($('chart'),onChart);
    caption($('chart'),onChart?(room.active?'Back to room':'See the sky'):'Sky chart');
    $('chart').querySelector('small').textContent=onChart?(room.active?'Room':'Sky'):'Chart';
    $('chart').title=(onChart?(room.active?'Back to room':'See the sky'):'Sky chart')+' (C)';
    rail.max=pulse?String(M.duration):'180'; rail.step=pulse?'0.01':'0.1';
    rail.setAttribute('aria-label',pulse?'Seconds since the flash':'Position along a closed orbit');
    $('mode').textContent=pulse?'Light time':'Your orbit';
  }
  function stopMotion() {
    running=false; clockRunning=false; score.silence(); setButtons();
  }
  function startClock() {
    clockRunning=true;
    if (flash>=M.duration) flash=0;
    score.invalidate();score.sound();
    flashStart=performance.now()-flash*1000;
    request();
  }
  function togglePlay() {
    if (flash>=0) {
      if (clockRunning) {clockRunning=false;score.silence();}
      else startClock();
    } else {
      running=!running;
      if (running) {last=performance.now();hovered=null;turning=null;finalMessage=false;}
    }
    setButtons();request();
  }
  function endPulse(complete=false) {
    clockRunning=false;flash=-1;score.silence();score.invalidate();
    finalMessage=complete;
    if (complete) speak('All 120 light paths have arrived.');
    setButtons();request();
  }
  function togglePulse() {
    if (flash>=0) {endPulse();return;}
    running=false; finalMessage=false;hovered=null;
    room.focus=null;flash=0;startClock();setButtons();
    speak('The sun flashed once. Watch its light reach you by 120 different paths.');
  }
  function setRoom(active) {
    room.active=active;onChart=false;hovered=turning=null;room.focus=null;
    if (active && selected===null) selected=ordered[0].i;
    if (!active && selected!==null) frame.look=aimAt(paths[selected].dir);
    glass.style.cursor='';
    setButtons();request();
    if (active) {
      const n=roomTrace().length-1;
      speak('The star sends a ray to the central observer. Travel time '+seconds(paths[selected])+'. The ray makes '+n+' wall crossings. Use a number key to highlight a pair.');
    }
  }
  function roomMark(x,y) {
    let best=null, min=22;
    for (const m of room.plot?.marks || []) {
      const d=Math.hypot(x-m.x,y-m.y);
      if (d<min) {min=d;best=m.n;}
    }
    return best;
  }
  function markFace(n) {
    const count=roomTrace().length-1;
    if (n>count) return;
    room.focus=n===room.focus?null:n;
    if (room.focus!==null) speak('Highlighting both faces of crossing '+n+' out of '+count+'.');
    else speak('Showing all the crossings.');
    request(false);
  }
  function setChart(v) {
    onChart=v;hovered=null;turning=null;plotted=[];
    room.focus=null;
    glass.style.cursor='';
    if (!onChart && room.active && selected===null) selected=ordered[0].i;
    if (!onChart && !room.active && selected!==null) frame.look=aimAt(paths[selected].dir);
    setButtons();request();
  }
  function select(i, leaveChart=true) {
    if (i==null) return;
    running=false; hovered=null; finalMessage=false;
    // Leave the old chart orientation intact during the glide to the new ray.
    if (leaveChart && onChart) {selected=null;setChart(false);}
    selected=i;room.focus=null;
    if (!onChart && !room.active) {
      const target=aimAt(paths[i].dir);
      const angle=Math.acos(M.clamp(Math.abs(M.dot(frame.look,target))));
      if (motion.matches || angle<.006) {frame.look=target;turning=null;}
      else turning={from:frame.look,to:target,start:performance.now(),length:320+angle*325};
    }
    setButtons();request();
    speak('The light takes '+seconds(paths[i])+'. The opposite ray takes '+seconds(paths[paths[i].other])+'.');
  }
  function hit(x,y,touch=false) {
    // A reset followed by another gesture can precede the next paint.
    if (!paths[0].view) M.project(frame,paths);
    if (onChart) {
      let min=touch?22:16, pick=null;
      for (const s of plotted) {
        const d=Math.hypot(x-s.x,y-s.y);
        if (d<min) {min=d;pick=s.i;}
      }
      return pick;
    }
    let pick=null, min=touch?14:3;
    for (let j=ordered.length-1;j>=0;j--) {
      const p=ordered[j];
      if (!p.on) continue;
      const d=Math.hypot(x-p.x,y-p.y)-p.r;
      if (d<=0) return p.i;
      if (d<min) {min=d;pick=p.i;}
    }
    return pick;
  }
  function centerPath() {
    if (!paths[0].view) M.project(frame,paths);
    return selected??(onChart?null:hit(frame.cx,frame.cy))??paths.reduce((a,b)=>a.view[2]>b.view[2]?a:b).i;
  }
  function reverse() {select(paths[centerPath()].other);}
  function nextPath(dir) {
    const index=ordered.findIndex(p=>p.i===centerPath());
    select(ordered[(index+dir+ordered.length)%ordered.length].i,false);
  }
  function reset() {
    stopMotion(); endPulse();
    selected=null;hovered=null;turning=null;held.clear();spin=0;
    room.active=false;room.pose=window.GlassRoom.firstPose;room.focus=null;
    frame.look=[0,0,0,1];setChart(false);setZoom(1);setPhase(0);
    speak('Returned to the starting sky.');
  }
  function turn(q) {
    if (room.active&&!onChart) {
      room.pose=M.unit(M.mul(q,room.pose));
      request(false);return;
    }
    selected=null;hovered=null;turning=null;finalMessage=false;
    frame.look=M.unit(M.mul(frame.look,q));request();
  }
  function updateHud() {
    let text;
    const target=hovered??selected;
    if (flash>=0) {
      const count=paths.reduce((n,p)=>n+(p.delay<=flash?1:0),0);
      text=count+' of 120 paths have arrived.';
      if (count===1) text='The first of 120 paths has arrived.';
      if (!clockRunning) text+='  Time is paused.';
    } else if (onChart) {
      text=room.active?'Tap a direction to trace it in the room.':'Tap a direction to face it in the sky.';
    } else if (target!==null) {
      const p=paths[target];
      text=seconds(p)+' this way  ·  '+seconds(paths[p.other])+' opposite. Room shows the path.';
    } else if (finalMessage) text='One flash arrived 120 ways. Try the sky chart.';
    else if (running) text='The orbit closes at 180°. Watch the sky return.';
    else text='Drag the sky. Tap a sun for times. Room shows its path.';
    if (room.active&&!onChart) {
      const p=paths[selected], n=roomTrace().length-1;
      const value=seconds(p)+' · '+n+(n===1?' crossing':' crossings');
      if ($('journey').textContent!==value) $('journey').textContent=value;
      if (flash>=0) text=flash>=p.delay?'This ray reached you in '+seconds(p)+'.':'Follow the flash through matching numbers.';
      else if (room.focus!==null) text='Crossing '+room.focus+' · Out one wall, in the other.';
      else if (!n) text='This ray reaches you without a crossing.';
      else text=frame.w<500?'Tap a number to see both walls.':'Drag to rotate. Pick a number to see both walls.';
    }
    if ($('clue').textContent!==text) $('clue').textContent=text;
    const amount=flash>=0?Math.min(M.duration,flash):frame.phase*180;
    rail.value=String(amount);
    const value=amount.toFixed(flash>=0?2:1)+(flash>=0?' s':'°');
    if ($('measure').textContent!==value) {
      $('measure').textContent=value;
      rail.setAttribute('aria-valuetext',value);
    }
    const w=ruler.clientWidth,h=ruler.clientHeight;
    fit(ruler,ticks,w,h);
    chart.ruler(ticks,w,h,paths,frame.phase,Math.min(flash,M.duration));
  }
  function paint(now) {
    queued=0;
    if (document.hidden || !frame.w || !frame.h) return;
    const dt=M.clamp((now-last)/1000,0,.16);last=now;
    if (running) {setPhase(frame.phase+dt/54);spin+=dt;}
    if (clockRunning) {
      flash=(now-flashStart)/1000;
      if (flash>=M.duration+.62) endPulse(true);
      else flash=Math.max(0,flash);
    }
    if (turning) {
      const k=M.clamp((now-turning.start)/turning.length,0,1);
      frame.look=M.slerp(turning.from,turning.to,k*k*(3-2*k));
      if (k===1) turning=null;
    }
    if (held.size) {
      const x=Number(held.has('ArrowRight'))-Number(held.has('ArrowLeft'));
      const y=Number(held.has('ArrowDown'))-Number(held.has('ArrowUp'));
      if (x || y) turn(M.axisAngle(M.unit([y,x,0]),1.18*dt/frame.zoom));
    }
    M.project(frame,paths);
    frame.reduced=motion.matches;
    const active=running||clockRunning||turning||held.size;
    if (onChart||room.active) previousSky=0;
    if (renderer && !onChart && !room.active && dirty) {
      const dynamic=active||draggingRail||pointers.size||wheelTimer;
      const dpr=skyScale(dynamic,now);
      const width=Math.max(1,Math.round(frame.w*dpr)),height=Math.max(1,Math.round(frame.h*dpr));
      if (world.width!==width || world.height!==height) {world.width=width;world.height=height;}
      renderer.draw(frame,ordered,spin,flash);
      body.classList.add('ready');
      dirty=false;
    }
    hud.clearRect(0,0,frame.w,frame.h);
    const target=hovered??selected;
    if (onChart) plotted=chart.almanac(hud,frame,paths,drawingTop,drawingBottom,target,flash);
    else if (room.active) {
      const top=frame.w<=670&&frame.h>500 ? $('roomIntro').getBoundingClientRect().bottom+4 : drawingTop;
      room.plot=window.GlassRoom.draw(hud,frame,room,paths[selected],roomTrace(),flash,top,drawingBottom);
    } else if (target!==null) chart.sightline(hud,frame,paths[target]);
    updateHud();
    if (active) request();
  }
  function seek(value) {
    stopMotion();
    if (flash>=0) {flash=M.clamp(value,0,M.duration);request();}
    else setPhase(M.clamp(value/180,0,1));
  }
  rail.addEventListener('pointerdown',()=>{draggingRail=true;stopMotion();});
  rail.addEventListener('input',()=>seek(+rail.value));
  window.addEventListener('pointerup',()=>{if (draggingRail){draggingRail=false;request();}});
  window.addEventListener('pointercancel',()=>{if (draggingRail){draggingRail=false;request();}});

  const spread=()=>{
    const [a,b]=pointers.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  glass.addEventListener('pointerdown',e=>{
    if (e.button!==0) return;
    glass.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,moved:false});
    if (pointers.size>1) for (const p of pointers.values()) p.moved=true;
    hovered=null;request(false);
  });
  glass.addEventListener('pointermove',e=>{
    const p=pointers.get(e.pointerId),x=e.clientX,y=e.clientY;
    if (!p) {
      if (e.pointerType==='touch') return;
      if (room.active&&!onChart) {
        glass.style.cursor=roomMark(x,y)!==null?'pointer':'';
        return;
      }
      if (turning) return;
      const i=hit(x,y);
      glass.style.cursor=i==null?'':'pointer';
      if (hovered!==i) {hovered=i;request(false);}
      return;
    }
    const pinch=pointers.size===2, previous=pinch?spread():0;
    if (Math.hypot(x-p.startX,y-p.startY)>5) p.moved=true;
    if (p.moved && !onChart && pointers.size===1) {
      if (room.active) {
        const dx=x-p.x,dy=y-p.y,dist=Math.hypot(dx,dy);
        if(dist>0) turn(M.axisAngle([dy/dist,dx/dist,0],dist/(room.plot?.r||150)));
      } else turn(M.arc(M.unproject(frame,x,y),M.unproject(frame,p.x,p.y)));
      glass.style.cursor='grabbing';
    }
    p.x=x;p.y=y;
    if (pinch && previous>0 && !onChart && !room.active) setZoom(frame.zoom*spread()/previous);
  });
  function release(e) {
    const p=pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    // The second press of a double-click must not undo the choice.
    if (p && !p.moved && e.type==='pointerup' && e.timeStamp-picked>500) {
      if (room.active&&!onChart) {
        const n=roomMark(e.clientX,e.clientY);
        markFace(n);glass.style.cursor='';return;
      }
      const i=hit(e.clientX,e.clientY,e.pointerType==='touch');
      if (i!=null) {picked=e.timeStamp;select(i);}
      else {hovered=selected=null;turning=null;}
    }
    glass.style.cursor='';request();
  }
  glass.addEventListener('pointerup',release);
  glass.addEventListener('pointercancel',release);
  glass.addEventListener('lostpointercapture',e=>{if (pointers.has(e.pointerId)) release(e);});
  glass.addEventListener('pointerleave',()=>{hovered=null;request(false);});
  glass.addEventListener('wheel',e=>{
    if (onChart || room.active || e.ctrlKey) return;
    e.preventDefault();
    setZoom(frame.zoom*Math.exp(-.001*e.deltaY*(e.deltaMode===1?24:1)));
    clearTimeout(wheelTimer);
    wheelTimer=setTimeout(()=>{wheelTimer=0;request();},170);
  },{passive:false});

  // Explore the selected pair in the notebook without disturbing a paused flash.
  let trialRay;
  function sketch(show) {
    const angle=Number($('trialOrbit').value), rays=M.paths(angle/180);
    const p=rays[trialRay],q=rays[p.other];
    const short=Math.min(p.delay,q.delay),long=Math.max(p.delay,q.delay);
    const a=2*Math.PI*short/M.duration;
    const x=160-140*Math.sin(a),y=77+55*Math.cos(a);
    $('tinyEye').setAttribute('transform','translate('+x+' '+y+')');
    $('shortArc').setAttribute('d','M160 132 A140 55 0 0 1 '+x+' '+y);
    $('shortTime').textContent=short.toFixed(2)+' s';
    $('longTime').textContent=show?long.toFixed(2)+' s':'? s';
    $('circuit').textContent=show?(short+long).toFixed(2)+' s':'';
    $('trialPosition').textContent=angle.toFixed(1)+'°';
    $('revealTime').disabled=show;
    $('pair').textContent=show?short.toFixed(2)+' + '+long.toFixed(2)+' = '+(short+long).toFixed(2)+' s':'How long the other way?';
  }
  $('trialOrbit').oninput=()=>sketch(false);
  $('revealTime').onclick=()=>sketch(true);
  function notes() {
    stopMotion();held.clear();
    if (turning) {frame.look=turning.to;turning=null;}
    trialRay=centerPath();
    $('trialOrbit').value=frame.phase*180;
    sketch(true);
    notebook.showModal();notebook.scrollTop=0;
  }
  $('read').onclick=notes;
  $('close').onclick=$('resume').onclick=()=>notebook.close();
  notebook.addEventListener('click',e=>{if(e.target===notebook) notebook.close();});
  $('sound').onclick=score.toggle;
  $('flash').onclick=togglePulse;
  $('opposite').onclick=reverse;
  $('home').onclick=reset;
  $('chart').onclick=()=>setChart(!onChart);
  $('room').onclick=()=>setRoom(!room.active);
  $('shorter').onclick=()=>nextPath(1);
  $('longer').onclick=()=>nextPath(-1);
  $('travel').onclick=togglePlay;
  window.addEventListener('keydown',e=>{
    const k=e.key;
    if (notebook.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target===rail && ['Home','End','PageUp','PageDown','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k)) return;
    if ((e.target.closest('button,a')) && [' ','Enter'].includes(k)) return;
    if (k.startsWith('Arrow') && !onChart) {
      e.preventDefault();
      if (!held.has(k)) {
        held.add(k);
        const x=Number(k==='ArrowRight')-Number(k==='ArrowLeft');
        const y=Number(k==='ArrowDown')-Number(k==='ArrowUp');
        turn(M.axisAngle([y,x,0],.035/frame.zoom));last=performance.now();
      }
      return;
    }
    if (e.repeat && !['w','s','[',']'].includes(k.toLowerCase())) return;
    if (room.active && !onChart && /^[1-8]$/.test(k)) {markFace(+k);e.preventDefault();return;}
    switch(k.toLowerCase()) {
      case ' ':togglePulse();break;
      case 'm':score.toggle();break;
      case 'r':reverse();break;
      case 'c':setChart(!onChart);break;
      case 'g':setRoom(!room.active);break;
      case 'p':togglePlay();break;
      case '?':notes();break;
      case 'home':reset();break;
      case 'escape':if (onChart) setChart(false); else if (room.active) setRoom(false); else {selected=hovered=turning=null;request();}break;
      case 'enter':select(centerPath());break;
      case 'w':case 's':
        seek((flash>=0?flash:frame.phase*180)+(k.toLowerCase()==='w'?1:-1)*(flash>=0?.08:1.5));break;
      case ']':case '[':{
        nextPath(k===']'?-1:1);
        break;
      }
      default:return;
    }
    e.preventDefault();
  });
  window.addEventListener('keyup',e=>{if(held.delete(e.key)) request();});
  window.addEventListener('blur',()=>{held.clear();draggingRail=false;request();});
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {stopMotion();held.clear();cancelAnimationFrame(queued);queued=0;}
    else request();
  });
  window.addEventListener('resize',layout);
  motion.addEventListener?.('change',()=>request());
  new ResizeObserver(layout).observe($('deck'));
  document.fonts.ready.then(layout);
  layout();setButtons();
  window.SolarRenderer.init(world,(replacement,r)=>{
    world=replacement;renderer=r;request();
  }).then(r=>{renderer=r;request();});
})();
