(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {n,area,presets,solve,extend,carve,pack,unpack}=Shadows;
  const model=$('model'), grid=$('grid'), sculpt=gallery(model);
  const directions=[...document.querySelectorAll('[data-side]')];
  const colors=[...document.querySelectorAll('.paint button')];
  const labels=['Front','Right','Top'];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const state=unpack(location.hash.slice(1));
  let study=0,custom=!!state,mask=state?state.mask:presets[0][1].slice(),amount=state?state.amount:0;
  let active=0, mode='draw', result, gliding=false, frame, moving, stroke, pointer, fixed=-1;
  let yaw=.68,pitch=.405, cursor={x:9,y:9},kbd=false,sliding=false, repaint=0;
  const undo=[],redo=[];
  const total=v=>v.toLocaleString('en-US');
  function store(){
    return {mask:mask.slice(),custom,study,amount};
  }
  function remember(entry=store()){
    undo.push(entry);
    if(undo.length>80) undo.shift();
    redo.length=0;sliding=false;
  }
  function restore(entry) {
    ({mask,custom,study,amount}=entry);
    stroke=null;sliding=false;
    refresh();
  }
  function undoStroke(from,to){
    if(!from.length) return;
    to.push(store());
    restore(from.pop());
  }
  function drawMask(canvas,side,large=false) {
    const dpr=Math.max(1,Math.min(3,devicePixelRatio||1));
    const size=large?Math.round(canvas.clientWidth*dpr):152;
    if(!size)return;
    if(canvas.width!==size || canvas.height!==size) canvas.width=canvas.height=size;
    const c=canvas.getContext('2d');
    c.clearRect(0,0,size,size);
    const unit=size/n;
    const on=side===active;
    for(let y=0;y<n;y++) for(let x=0;x<n;x++){
      const index=side*area+y*n+x;
      const left=Math.round(x*unit),top=Math.round(y*unit),w=Math.round((x+1)*unit)-left,h=Math.round((y+1)*unit)-top;
      if(mask[index]){
        c.fillStyle=!result.seen[index]?'#dc541f':on?'#2740c8':'#292928';
        c.fillRect(left,top,w,h);
        if (!result.seen[index] && large) {
          c.strokeStyle='#fff7';c.lineWidth=dpr;
          c.beginPath();c.moveTo(left+1,top+h-1);c.lineTo(left+w-1,top+1);c.stroke();
        }
      }
      if(large) {
        c.strokeStyle=mask[index]?'rgba(255,255,255,.25)':'#dbdcd6';
        c.lineWidth=Math.min(dpr,1.5);
        c.strokeRect(left+.5,top+.5,w,h);
      }
    }
    if(large&&(pointer||kbd)){
      c.lineWidth=Math.max(2,2*dpr);c.strokeStyle='#ff9332';
      c.strokeRect(cursor.x*unit+1,cursor.y*unit+1,unit-2,unit-2);
    }
  }
  function masks(){
    directions.forEach((button,i)=>{
      button.setAttribute('aria-pressed',i===active);
      drawMask(button.querySelector('canvas'),i);
    });
    grid.setAttribute('aria-label',labels[active]+' shadow, 19 by 19. Use arrow keys and Space. Column '+(cursor.x+1)+', row '+(cursor.y+1)+'. '+(mask[active*area+cursor.y*n+cursor.x]?'Occupied.':'Empty.'));
    drawMask(grid,active,true);
  }
  function renderSculpture(){
    repaint=0;
    const {count,volume}=carve(result,amount);
    sculpt.set(volume);
    $('empty').hidden=count>0;
    $('blocks').textContent=total(count)+(count===1?' block':' blocks');
    $('object').disabled=!count;
    const removed=result.total-count;
    $('amount').value=Math.round(amount*100);
    $('amount').style.setProperty('--pct',$('amount').value+'%');
    $('removed').textContent=(result.total?Math.round(100*removed/result.total):0)+'% removed';
    $('insight').textContent=!result.total?'Add some blocks first.':amount===0?
      'How much can disappear before a shadow changes?':
      total(removed)+' of '+total(result.total)+' blocks are gone. All three shadows stayed the same.';
    if(amount===1&&count) $('insight').textContent='The same shadows. Take away any one of the last '+total(count)+' blocks and a shadow changes.';
    $('trial').hidden=!count || amount!==1;
    $('evidence').hidden=$('restoreBlock').hidden=true;
    $('testBlock').textContent='Try removing one more';
    $('lost').textContent='';
  }
  $('jump').onclick=()=>{
    $('amount').scrollIntoView({block:'center'});
    $('amount').focus({preventScroll:true});
  };
  // An experiment on a copy. Editing, undo and export still refer to the drawing.
  let trialIndex=0;
  $('testBlock').onclick=()=>{
    const {volume,count}=carve(result,amount);
    if(!count || amount!==1)return;
    const remaining=[];
    volume.forEach((v,i)=>{if(v)remaining.push(i);});
    // Step across the model rather than picking adjacent cubes on the same edge.
    const index=trialIndex++%count;
    const offsets=[0,Math.ceil(count/3),count-Math.floor(count/3)];
    const block=remaining[offsets[index%3]+Math.floor(index/3)];
    volume[block]=0;
    const after=Shadows.measure(volume);
    const lost=[];
    $('evidence').hidden=$('restoreBlock').hidden=false;
    $('testBlock').textContent='Try a different block';
    $('evidence').querySelectorAll('canvas').forEach((canvas,side)=>{
      const unit=10;
      canvas.width=canvas.height=n*unit;
      const c=canvas.getContext('2d');
      for(let i=0;i<area;i++){
        const key=side*area+i;
        if(!result.seen[key])continue;
        const x=(i%n)*unit,y=Math.floor(i/n)*unit;
        if(after[key]){
          c.fillStyle='#2740c8';c.fillRect(x,y,unit,unit);
          if(key===Shadows.keys[block][side]){
            c.fillStyle='#fff';c.fillRect(x+2,y+2,unit-4,unit-4);
          }
        }else{
          lost.push(labels[side]);
          c.strokeStyle='#ed4b10';c.lineWidth=4;c.strokeRect(x-1,y-1,unit+2,unit+2);
        }
      }
    });
    const views=Shadows.keys[block].map((key,i)=>labels[i]+' '+(after[key]+1)+' → '+after[key]);
    $('lost').textContent='Preview · '+(count-1)+' blocks. '+views.join(', ')+'. Only one block cast the square outlined in '+lost.join(' and ')+'.';
    $('trial').scrollIntoView({block:'nearest'});
  };
  $('restoreBlock').onclick=()=>{renderSculpture();$('testBlock').focus({preventScroll:true});};
  function refresh(){
    result=solve(mask);
    $('subject').textContent=custom?'Your sculpture':presets[study][0];
    $('edition').textContent=custom?'Atelier':'Study 0'+(study+1);
    $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
    const k=result.missing.length;
    $('match').textContent=k?total(k)+(k===1?' impossible square':' impossible squares'):result.total?'All three shadows match':'All shadows empty';
    $('report').classList.toggle('conflict',!!k);
    // This panel can move the grid, so it waits for the end of a stroke.
    if(!stroke) $('fix').hidden=k===0;
    $('amount').disabled=!result.order.length;
    masks();
    cancelAnimationFrame(repaint);repaint=requestAnimationFrame(renderSculpture);
  }
  function changeStudy(step) {
    remember();
    study=(study+presets.length+step)%presets.length;
    mask=presets[study][1].slice();
    custom=false;amount=0;
    refresh(); aim(-1);
  }
  $('prev').onclick=()=>changeStudy(-1);$('next').onclick=()=>changeStudy(1);
  $('undo').onclick=()=>undoStroke(undo,redo);
  $('redo').onclick=()=>undoStroke(redo,undo);
  $('extend').onclick=()=>{remember();custom=true;mask=extend(mask);refresh();};
  $('trim').onclick=()=>{remember();custom=true;mask=result.seen.slice();refresh();};
  $('amount').oninput=e=>{
    if(!sliding){remember();sliding=true;refresh();}
    amount=e.target.valueAsNumber/100;cancelAnimationFrame(repaint);repaint=requestAnimationFrame(renderSculpture);
  };
  $('fill').onclick=()=>{
    if(mask.subarray(area*active,area*(active+1)).every(v=>v)) return;
    remember();custom=true;mask.fill(1,area*active,area*(active+1));refresh();
  };
  directions.forEach((button,i)=>button.onclick=()=>{
    active=i;masks();
    if(fixed!==-1) aim(i);
  });
  function tool(name){
    mode=name;
    for(const k of ['draw','erase']) $(k).setAttribute('aria-pressed',k===mode);
  }
  $('draw').onclick=()=>tool('draw');$('erase').onclick=()=>tool('erase');
  function coords(e){
    const rect=grid.getBoundingClientRect();
    const col=(v,l,w)=>Math.floor(n*(v-l)/w);
    return {x:col(e.clientX,rect.left,rect.width),y:col(e.clientY,rect.top,rect.height)};
  }
  const clamp=({x,y})=>({x:Math.max(0,Math.min(n-1,x)),y:Math.max(0,Math.min(n-1,y))});
  const id=pos=>area*active+pos.y*n+pos.x;
  function dab(next) {
    const dx=next.x-stroke.x,dy=next.y-stroke.y;
    const steps=Math.max(1,Math.abs(dx),Math.abs(dy));
    for(let d=1;d<=steps;d++){
      const p={x:Math.round(stroke.x+dx*d/steps),y:Math.round(stroke.y+dy*d/steps)};
      if(p.x<0||p.x>=n||p.y<0||p.y>=n||mask[id(p)]===stroke.value) continue;
      if(stroke.before){remember(stroke.before);stroke.before=null;}
      mask[id(p)]=stroke.value;custom=true;
    }
    stroke.x=next.x;stroke.y=next.y;refresh();
  }
  grid.oncontextmenu=e=>e.preventDefault();
  grid.onpointerdown=e=>{
    if(stroke||!e.isPrimary)return;
    grid.setPointerCapture(e.pointerId);
    kbd=false;pointer=true;
    cursor=clamp(coords(e));
    const value=e.button===2||mode==='erase'?0:1;
    stroke={...cursor,value,id:e.pointerId,before:store()};dab(cursor);
  };
  grid.onpointermove=e=>{
    if(!e.isPrimary)return;
    const at=coords(e);
    kbd=false;pointer=true;cursor=clamp(at);
    if(stroke && stroke.id===e.pointerId) dab(at);
    else drawMask(grid,active,true);
  };
  grid.onlostpointercapture=()=>{stroke=null;pointer=false;refresh();};
  grid.onpointerleave=()=>{pointer=false;drawMask(grid,active,true);};
  grid.onfocus=()=>{kbd=true;drawMask(grid,active,true);};
  grid.onblur=()=>{kbd=false;drawMask(grid,active,true);};
  grid.onkeydown=e=>{
    const dirs={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
    if(dirs[e.key]){
      e.preventDefault();kbd=true;
      cursor.x=(cursor.x+n+dirs[e.key][0])%n;cursor.y=(cursor.y+n+dirs[e.key][1])%n;masks();
    } else if(e.key===' '||e.key==='Enter'){
      e.preventDefault();remember();custom=true;mask[id(cursor)]^=1;refresh();
    }
  };
  new ResizeObserver(()=>drawMask(grid,active,true)).observe(grid);
  const views=[$('front'),$('right'),$('top'),$('free')];
  const inspection=document.querySelectorAll('#inspect button');
  const angles=[[0,0],[Math.PI/2,0],[0,Math.PI/2],[.68,.405]];
  function indicate(which){
    fixed=which;
    views.forEach((b,i)=>b.setAttribute('aria-pressed',which===(i===3?-1:i)));
    inspection.forEach(b=>b.setAttribute('aria-pressed',which===Number(b.dataset.angle)));
    $('spin').setAttribute('aria-pressed',gliding);
  }
  function stop() {
    gliding=false;cancelAnimationFrame(frame);
    indicate(-1);
  }
  function aim(which) {
    stop();indicate(which);
    if(which>=0){active=which;masks();}
    const [a,b]=angles[which<0?3:which];
    const dx=Math.atan2(Math.sin(a-yaw),Math.cos(a-yaw)),dy=b-pitch,fromX=yaw,fromY=pitch;
    const start=performance.now();
    function move(t) {
      const r=reduced.matches?1:Math.min(1,(t-start)/460),f=r*r*(3-2*r);
      yaw=fromX+dx*f; pitch=fromY+dy*f;
      sculpt.point(yaw,pitch);
      if(r<1) frame=requestAnimationFrame(move);
    }
    move(start);
  }
  views.forEach((b,i)=>b.onclick=()=>aim(i===3?-1:i));
  inspection.forEach(b=>b.onclick=()=>aim(Number(b.dataset.angle)));
  $('spin').onclick=()=>{
    if(gliding){stop();return;}
    stop();gliding=true;indicate(-2);
    let last=performance.now();
    if(Math.abs(pitch)>1.4)pitch=.405;
    function tick(t) {
      if (!document.hidden && t-last>=(sculpt.slow?46:16)){
        yaw+=Math.min(t-last,80)*.00035;last=t;sculpt.point(yaw,pitch);
      }
      if(gliding)frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  };
  function rotate(dx,dy){
    stop();yaw+=dx;pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,pitch+dy));
    sculpt.point(yaw,pitch);
  }
  model.onpointerdown=e=>{
    if(!e.isPrimary)return;
    if(gliding)stop();
    model.setPointerCapture(e.pointerId);moving={x:e.clientX,y:e.clientY,yaw,pitch,fixed};
  };
  model.onpointermove=e=>{
    if(!moving||!e.isPrimary)return;
    const s=Math.PI/Math.max(240,Math.min(650,model.clientWidth*.62));
    rotate((moving.x-e.clientX)*s,(e.clientY-moving.y)*s);moving.x=e.clientX;moving.y=e.clientY;
  };
  // A swipe that scrolls the page starts as a small turn. Take it back.
  model.onpointercancel=e=>{
    if(!moving||!e.isPrimary)return;
    ({yaw,pitch}=moving);sculpt.point(yaw,pitch);
    if(moving.fixed>=0)aim(moving.fixed);
  };
  model.onlostpointercapture=()=>moving=null;
  model.ondblclick=()=>aim(-1);
  colors.forEach(b=>b.onclick=()=>{
    colors.forEach(o=>o.setAttribute('aria-pressed',b===o));
    sculpt.tint(b.dataset.color.split(' ').map(Number));
  });
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||e.altKey)return;
    const key=e.key.toLowerCase();
    if(e.ctrlKey||e.metaKey){
      if(key==='z'||key==='y'){
        e.preventDefault();$(key==='y'||e.shiftKey?'redo':'undo').click();
      }
      return;
    }
    if(key==='d'||key==='e'){tool(key==='d'?'draw':'erase');return;}
    if(['f','r','t'].includes(key)){if(!stroke)aim(['f','r','t'].indexOf(key));return;}
    if(e.target===model&&e.key.startsWith('Arrow')){
      e.preventDefault();
      rotate((e.key==='ArrowRight')*.12-(e.key==='ArrowLeft')*.12,(e.key==='ArrowUp')*.12-(e.key==='ArrowDown')*.12);
    }
  });
  $('info').onclick=()=>$('explain').showModal();
  $('save').onclick=()=>{
    $('url').value=location.href.split('#')[0]+'#'+pack(mask,amount);
    $('saved').textContent='';$('export').showModal();
  };
  $('copy').onclick=async()=>{
    try {await navigator.clipboard.writeText($('url').value);$('saved').textContent='Link copied.';}
    catch {$('url').select();$('saved').textContent='Copy the selected link.';}
  };
  $('url').onclick=()=>$('url').select();
  $('object').onclick=()=>{
    const blob=new Blob([sculpt.obj()],{type:'text/plain'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='three-shadows.obj';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
    $('saved').textContent='Your OBJ is ready.';
  };
  // Keep a small live view above the editor as the visitor scrolls down on a phone.
  const display=document.querySelector('.display'), stage=$('stage');
  const phone=matchMedia('(max-width:860px) and (min-height:560px)');
  function dock(){
    if(!phone.matches){display.classList.remove('compact');return;}
    const h=display.offsetHeight, peek=Math.min(280,innerHeight*.28,h*.63);
    const offset=h-peek, move=Math.min(1,Math.max(0,(scrollY-document.querySelector('header').offsetHeight)/offset));
    display.style.setProperty('--stick-top',-offset+'px');
    display.style.setProperty('--dock-y',move*(h-peek/2-12-(stage.offsetTop+stage.offsetHeight/2))+'px');
    display.style.setProperty('--dock-scale',1-move*(1-Math.min(1,(peek-30)/(.84*Math.min(stage.offsetWidth,stage.offsetHeight)))));
    display.style.setProperty('--bar-opacity',Math.max(0,1-move*2.25));
    display.classList.toggle('compact',move>.45);
  }
  addEventListener('scroll',dock,{passive:true});addEventListener('resize',dock);
  addEventListener('hashchange',()=>{
    const shared=location.hash?unpack(location.hash.slice(1)):{mask:presets[0][1].slice(),amount:0};
    if(!shared)return;
    document.querySelector('dialog[open]')?.close();
    remember();
    restore({...shared,custom:!!location.hash,study:0});
  });
  dock(); refresh();
})();
