(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {Flock,population,route}=Flight;
  const rooms=[$('day'),$('night')];
  const counts=[$('sunCount'),$('moonCount')];
  const flight=new Flock();
  let peer=null, token='', child=false, linked=false, split=false, otherBox=null;
  const nightId=/^#night-([a-f0-9]{24})$/.exec(location.hash);
  if(nightId&&window.opener){
    try {
      if(window.opener.location.origin===location.origin){
        child=true;token=nightId[1];peer=window.opener;
      }
    } catch {}
  }
  let paused=matchMedia('(prefers-reduced-motion:reduce)').matches;
  let slow=false;
  let last=0,heartbeat=0,remoteTime=0,resizeFrame,deadline,noticeTimer,peerFrame=0;
  let audio,master,audible=false,reloading=false;
  let draw=[], calls=[null,null], positions=flight.pack();
  let lastCount=-1;
  function announce(txt) {
    clearTimeout(noticeTimer);
    $('notice').textContent=txt;$('notice').hidden=false;
    noticeTimer=setTimeout(()=>$('notice').hidden=true,4800);
  }
  function send(kind,data={}){
    if(!peer||peer.closed)return;
    peer.postMessage({tag:'murmur',token,kind,...data},location.origin);
  }
  function box(){return {x:window.screenX,y:window.screenY,w:window.outerWidth||innerWidth,h:window.outerHeight||innerHeight};}
  function count(n){
    if(lastCount===n)return;
    lastCount=n;
    counts.forEach((el,i)=>{
      const v=i?n:population-n;
      el.textContent=v;
      el.nextElementSibling.textContent=(v===1?'bird':'birds')+' in '+(i?'moonlight':'daylight');
    });
    document.title='Murmur · '+(child?n:population-n)+' in '+(child?'moonlight':'daylight');
  }
  function display(){
    draw.forEach((ink,i)=>{if(ink)ink(positions,child?remoteTime:flight.time,calls[i]);});
    let visitors=0;
    for(let i=0;i<positions.length;i+=6)visitors+=positions[i];
    count(visitors);
  }
  function pauseLabel(){
    const title=paused?'Resume flight':'Pause flight';
    $('freeze').setAttribute('aria-label',title);$('freeze').title=title;
    $('freeze').querySelector('path').setAttribute('d',paused?'M5 3l11 7-11 7Z':'M6 3v14M14 3v14');
  }
  function direction(){
    if(split){
      const day=rooms[0].getBoundingClientRect(),night=rooms[1].getBoundingClientRect();
      flight.vector=night.top>day.top?[0,1]:[1,0];
    }
    if(linked&&!child&&otherBox)flight.vector=route(box(),otherBox);
  }
  function resize(){
    cancelAnimationFrame(resizeFrame);
    resizeFrame=requestAnimationFrame(()=>{
      direction();
      draw=rooms.map((room,i)=>{
        if(!room.clientWidth)return null;
        Silk.paint(room.querySelector('.land'),Boolean(i));
        return Silk.ink(room.querySelector('.sky'),Boolean(i));
      });
      display();
    });
  }
  function arrange(){
    document.body.classList.toggle('child',child);
    document.body.classList.toggle('linked',linked);
    document.body.classList.toggle('split',split);
    pauseLabel();
    resize();
  }
  function push(){
    if(linked&&!child&&!reloading)send('frame',{positions,calls,time:flight.time,paused,slow});
  }
  function speed(state){
    slow=state;
    $('speed').setAttribute('aria-pressed',String(slow));
    $('speed').textContent=slow?'¼×':'1×';
    $('speed').title=slow?'Return to normal speed':'Slow flight to quarter speed';
    push();
  }
  $('speed').onclick=()=>child?send('speed',{slow:!slow}):speed(!slow);
  function toggle(state){
    if(child){send('pause',{paused:state});return;}
    paused=state;pauseLabel();push();
  }
  function whistle(side,pitch=.45){
    if(!audible||!audio)return;
    const note=(side?659.26:493.88)*Math.pow(2,(.5-pitch)*1.35);
    [1,1.5,1.125].forEach((r,i)=>{
      const o=audio.createOscillator(),v=audio.createGain(),at=audio.currentTime+i*.135;
      o.frequency.setValueAtTime(note*r*.91,at);
      o.frequency.exponentialRampToValueAtTime(note*r,at+.064);
      o.frequency.exponentialRampToValueAtTime(note*r*.97,at+.3);
      v.gain.setValueAtTime(0,at);v.gain.linearRampToValueAtTime(.068/(i+1),at+.045);
      v.gain.exponentialRampToValueAtTime(.0001,at+.39);
      o.connect(v).connect(master);o.start(at);o.stop(at+.4);
      o.onended=()=>{o.disconnect();v.disconnect();};
    });
  }
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)$('sound').hidden=true;
  $('sound').onclick=async()=>{
    if(!audio){
      audio=new Audio();master=audio.createGain();master.gain.value=0;master.connect(audio.destination);
    }
    await audio.resume();
    audible=!audible;master.gain.setTargetAtTime(audible?.86:0,audio.currentTime,.045);
    const label=audible?'Sound on':'Sound off';
    $('sound').setAttribute('aria-label',label);$('sound').setAttribute('aria-pressed',String(audible));
    $('sound').querySelector('span').textContent=label;
    if(audible)whistle(+child);
  };
  function call(side,x=.55,y=.438,drag=false,heard=false){
    if(side===1&&!split&&!linked)return;
    if(!drag&&!heard)whistle(side,y);
    if(child){send('call',{side,x,y,drag,heard:audible});return;}
    if(paused)toggle(false);
    flight.summon(side,x,y);
    if(!drag)calls[side]={x,y,time:flight.time};
  }
  rooms.forEach((section,i)=>{
    const sky=section.querySelector('.sky');
    let side=i;
    const aim=e=>{
      // The original canvas still owns the pointer after the finger crosses over.
      const other=split && rooms[1-i].querySelector('.sky').getBoundingClientRect();
      const across=other && e.clientX>=other.left && e.clientX<other.right
        && e.clientY>=other.top && e.clientY<other.bottom;
      const r=across?other:sky.getBoundingClientRect();
      const next=across?1-i:i;
      const unit=x=>Math.max(0,Math.min(1,x));
      call(next,unit((e.clientX-r.left)/r.width),unit((e.clientY-r.top)/r.height),
        e.type==='pointermove' && side===next);
      side=next;
    };
    sky.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      sky.setPointerCapture(e.pointerId);aim(e);
    };
    sky.onpointermove=e=>{if(e.isPrimary&&sky.hasPointerCapture(e.pointerId))aim(e);};
  });
  function reunite(signal=true){
    if(signal){send('home');token='';}
    clearTimeout(deadline);
    peer=null;linked=false;otherBox=null;split=false;child=false;reloading=false;
    lastCount=-1;
    if(flight.birds.some(b=>b.side))paused=false;
    flight.reunite();calls=[null,null];positions=flight.pack();
    arrange();
  }
  function divide(fallback=false){
    split=true;arrange();direction();
    flight.divide();toggle(false);
    if(fallback)announce('The second window couldn’t open. Both skies are here instead.');
  }
  document.querySelector('.back').onclick=e=>{
    if(child&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey)send('leave');
  };
  $('open').onclick=()=>{
    if(peer||child||split)return;
    token=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    const target=new URL(location.href);
    target.hash='night-'+token;
    const w=Math.round(Math.max(410,Math.min(940,screen.availWidth*.48)));
    const h=Math.round(Math.max(510,Math.min(840,innerHeight)));
    const left=Math.max(0,Math.round(window.screenX+window.outerWidth-w*.8));
    try{peer=window.open(target.href,'_blank','popup,width='+w+',height='+h+',left='+left+',top='+Math.max(0,window.screenY));}catch {peer=null;}
    if(!peer||peer.closed){peer=null;divide(true);return;}
    deadline=setTimeout(()=>{if(!linked){peer.close();reunite(false);divide(true);}},9000);
  };
  $('split').onclick=()=>{if(peer){peer.close();reunite(false);}divide();};
  $('join').onclick=()=>reunite();
  $('return').onclick=()=>{send('leave');window.close();};
  $('toDay').onclick=()=>call(0);
  $('toNight').onclick=()=>call(1);
  $('freeze').onclick=()=>toggle(!paused);
  $('guide').onclick=()=>$('notes').showModal();
  $('close').onclick=()=>$('notes').close();
  let outside=false;
  $('notes').onpointerdown=e=>{
    const r=$('notes').getBoundingClientRect();
    outside=e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
  };
  $('notes').onclick=()=>{if(outside)$('notes').close();};
  // A button pressed with a pointer gives up focus, so Space still pauses.
  document.addEventListener('click',e=>{if(e.detail)e.target.closest('button,a')?.blur();},true);
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat||$('notes').open)return;
    if(e.key.toLowerCase()==='d')call(0);
    if(e.key.toLowerCase()==='n')call(1);
    if(e.key===' '&&!e.target.closest('button,a')){e.preventDefault();toggle(!paused);}
  });
  function orphan(){
    reunite(false);
    history.replaceState(null,'',location.pathname+location.search);
    announce('The other window is gone. The flock has come home.');
  }
  function animate(now){
    if(!child&&(now-last>=15||!last)){
      const elapsed=Math.min(.095,(now-last)/1000);
      last=now;
      if(!paused){
        direction();
        flight.step(slow?elapsed/4:elapsed);positions=flight.pack();display();push();
      }
    }
  }
  window.addEventListener('message',e=>{
    const m=e.data;
    if(!token||e.origin!==location.origin||!m||m.tag!=='murmur'||m.token!==token)return;
    // A night window that left can come back with the same token, until One sky is chosen.
    if(!peer&&!split&&m.kind==='hello')peer=e.source;
    // The last message from a closing page arrives without a source.
    const closing=!e.source&&['sleep','leave','home'].includes(m.kind);
    if(!peer||(!closing&&e.source!==peer))return;
    if(child){
      if(m.kind==='home'){window.close();return;}
      if(m.kind!=='frame')return;
      if(!linked){linked=true;clearTimeout(deadline);}
      if(paused!==m.paused){paused=m.paused;pauseLabel();}
      if(slow!==m.slow)speed(m.slow);
      positions=m.positions;remoteTime=m.time;calls=m.calls;peerFrame++;
      return;
    }
    if(m.kind==='hello'){
      clearTimeout(deadline);
      reloading=false;otherBox=m.box;
      if(!linked){
        linked=true;arrange();direction();flight.divide();toggle(false);
      }
      push();
    }
    if(m.kind==='tick'){
      otherBox=m.box;
      // A background tab may not get animation frames. Its visible companion keeps time.
      if(document.hidden||performance.now()-last>60)animate(performance.now());
    }
    if(m.kind==='call')call(m.side,m.x,m.y,m.drag,m.heard);
    if(m.kind==='pause')toggle(m.paused);
    if(m.kind==='speed')speed(m.slow);
    if(m.kind==='sleep'){
      // Keep bird identities through a refresh of the night window.
      reloading=true;
      clearTimeout(deadline);
      deadline=setTimeout(()=>reunite(false),6500);
    }
    if(m.kind==='leave')reunite(false);
  });
  function frame(now){
    requestAnimationFrame(frame);
    if(peer&&peer.closed){if(child)orphan();else reunite(false);}
    if(child){
      if(now-heartbeat>=30){send('tick',{box:box()});heartbeat=now;}
      if(peerFrame){display();peerFrame=0;}
    } else animate(now);
  }
  window.addEventListener('pagehide',()=>{
    if(peer)send(child?'sleep':'home');
    if(audio)audio.suspend();
  });
  function greet(){
    linked=false;
    send('hello',{box:box()});
    deadline=setTimeout(()=>{if(!linked)orphan();},9000);
  }
  window.addEventListener('pageshow',e=>{
    if(!e.persisted)return;
    if(child)greet();else reunite(false);
    if(audio&&audible)audio.resume();
  });
  window.addEventListener('resize',resize);
  arrange();
  if(child)greet();
  requestAnimationFrame(frame);
})();
