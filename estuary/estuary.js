/* A Grammar of Tides — three movements for two observers.
   The animal and the drawer both have to predict the destination.
   The only input to the animal's surface prediction is the drawn sign. */
(() => {
  'use strict';
  const $=selector=>document.querySelector(selector);
  const water=$('#water'), animal=$('#animal'), gates=$('#gates'),
        sky=$('#sky'), shine=$('#shine'), message=$('#message'), lens=$('#lens'),
        chapter=$('#chapter'),verse=$('#verse'),work=$('#work'),actions=$('#actions'),
        legend=$('#legend'),notes=$('#notes');
  const bells=[...gates.querySelectorAll('button')];
  const numerals=['I','II','III'];
  const {sin,cos,PI,min,max,abs,hypot}=Math;
  const tau=PI*2,sector=tau/3;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const key='elsewhere.estuary.signs.1';
  const introTitle=chapter.innerHTML,introText=verse.innerHTML;
  const u=(id,cls='')=>`<svg aria-hidden="true" class="${cls}"><use href="#${id}"/></svg>`;
  const direction=d=>d===1?'clockwise':'counterclockwise';
  const turnArrow=d=>u('cw',d<0?'ccw':'');
  const result=Tides.next;
  const pw=1000;
  const point=(a,r=410)=>[500+r*sin(a),500-r*cos(a)];
  const announce=text=>{$('#announce').textContent=text};
  const fresh=()=>({step:0,marks:{},sent:null,trial:0,attempts:0,achieved:0});
  let state=fresh(),step=0,mode='welcome',busy=false,round=null,job=0,turn=null;
  const plates={};
  let deep=true;
  let artifact,glassHeld=false,center=[.5,.37],lastTouch=0;
  const inGallery=()=>mode==='welcome'||mode==='end';
  const validMark=m=>Array.isArray(m)&&m.length===48&&m.every(p=>
    Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&abs(v)<=.51));
  try{
    const s=JSON.parse(localStorage.getItem(key));
    if(s&&Number.isInteger(s.step)&&s.step>0&&s.step<=10
        &&s.marks&&typeof s.marks==='object'&&!Array.isArray(s.marks)
        &&Number.isInteger(s.trial)&&s.trial>=0&&s.trial<1e6
        &&Number.isInteger(s.achieved)&&s.achieved>=0&&s.achieved<=10
        &&(s.step<6||validMark(s.marks[1]))
        &&(s.step<7||validMark(s.marks[-1]))
        &&(s.step!==8||validMark(s.sent))){
      state={...fresh(),...s};
    }
  }catch{}
  function store(){
    try{localStorage.setItem(key,JSON.stringify(state))}catch{}
  }
  function reset(){
    try{localStorage.removeItem(key)}catch{}
    state=fresh();
    if(notes.open)notes.close();
    play(0);
  }

  // A quiet glass tone that only exists after an explicit request for sound.
  let audio=null,sounding=false;
  function note(pitch=392,after=0,length=.79,volume=.057){
    if(!sounding||!audio||document.hidden)return;
    const at=audio.currentTime+after;
    for(const [harmonic,weight] of [[1,1],[2.004,.27],[3.03,.11],[4.84,.052]]) {
      const osc=audio.createOscillator(),gain=audio.createGain();
      const tail=length/Math.sqrt(harmonic);
      osc.type='sine';osc.frequency.value=pitch*harmonic;
      gain.gain.setValueAtTime(.00001,at);
      gain.gain.exponentialRampToValueAtTime(volume*weight,at+.012);
      gain.gain.exponentialRampToValueAtTime(.00001,at+tail);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);osc.stop(at+tail+.01);
    }
  }
  const chime=(d,delay=0)=>{note(d===1?349.23:523.25,delay);note(d===1?523.25:349.23,delay+.145)};
  $('#sound').addEventListener('click',async()=>{
    try{
      if(!audio)audio=new (window.AudioContext||window.webkitAudioContext)();
      if(!sounding){
        // Without an audio device, resume() can stay pending forever.
        await Promise.race([audio.resume(),new Promise((_,fail)=>setTimeout(fail,4000))]);
        // An earlier click may have stopped waiting and disabled the button.
        sounding=true;$('#sound').disabled=false;chime(1);
      }else{sounding=false;await audio.suspend()}
      $('#sound').setAttribute('aria-pressed',String(sounding));
      $('#sound span').textContent=sounding?'Sound on':'Sound off';
    }catch{
      $('#sound span').textContent='Sound unavailable';
      $('#sound').disabled=true;
      announce('Sound is unavailable in this browser.');
    }
  });

  // The colony has two signs. A visitor can bring any two distinct strokes.
  const nativeForm={
    '1':'M 50 89 C 48 71 28 71 18 53 C 6 31 24 11 44 20 C 65 30 52 57 39 49 C 32 45 37 34 43 39 M 55 67 Q 86 57 84 24 Q 65 31 62 49 M 40 80 Q 34 70 21 69',
    '-1':'M 50 86 Q 45 56 50 17 M 19 33 C 15 59 40 69 50 69 C 67 68 85 56 81 32 M 31 22 Q 28 48 50 51 Q 71 47 69 22 M 45 86 H 55'
  };
  const signName=d=>d===1?'Spiral':'Crown';
  const shape=(p,extent=78)=>
    p.map(([x,y],i)=>`${i?'L':'M'}${(50+extent*x).toFixed(2)} ${(50+extent*y).toFixed(2)}`).join(' ');
  function sign(d,points=null,title=''){
    const path=points?shape(points):nativeForm[d];
    const label=title||(points?'Your mark':signName(d));
    return `<svg role="img" aria-label="${label}" class="glyph ${points?'human':''}" viewBox="0 0 100 100">
        <path d="${path}"/>${!points&&d===-1?'<circle cx="50" cy="15" r="5" fill="currentColor" stroke="none"/>':''}</svg>`;
  }
  const native=d=>({d}), own=d=>({d,p:state.marks[d],label:'Your '+direction(d)+' mark'});
  const signs=parts=>parts.map(a=>sign(a.d,a.p,a.label)).join('');
  function signal(...parts){
    message.hidden=!parts.length;
    message.dataset.length=parts.length;
    message.innerHTML=signs(parts);
  }
  function course(from,steps){
    const route=[from];
    for(const d of steps)route.push(result(route[route.length-1],[d]));
    return `<span class="trajectory" aria-label="${route.map(i=>'Stop '+numerals[i]).join(' to ')}">${route.map(i=>`<span>${numerals[i]}</span>`).join(u('arrow','arrow'))}</span>`;
  }
  function row(parts,from,ds,detail=''){
    return `<div class="row">${signs(parts)}${course(from,ds)}${detail?`<small>${detail}</small>`:''}</div>`;
  }
  function specimen(night) {
    if(!plates[night])plates[night]=Engraving.plate(1580,273,night);
    return plates[night];
  }
  function illuminate(night){
    deep=night;closeGlass();
    document.documentElement.dataset.light=deep?'deep':'day';
    document.querySelector('meta[name="theme-color"]').content=deep?'#061521':'#f3eddb';
    $('#light').title=deep?'Switch to a daylight plate':'Return beneath the ice';
    $('#light span').textContent=deep?'Daylight':'Dive';
    $('#light use').setAttribute('href',deep?'#sun':'#moon');
    castLight();
    artifact=specimen(deep);
    animal.replaceChildren(mode==='end'?repaintMarks(artifact,state.marks):artifact);
    background();render(performance.now());
    $('.ink canvas')?.dispatchEvent(new Event('relight'));
  }
  $('#light').onclick=()=>illuminate(!deep);
  function repaintMarks(base,marks){
    const sheet=document.createElement('canvas');
    sheet.width=sheet.height=base.width;
    const c=sheet.getContext('2d');
    c.scale(base.width/1000,base.width/1000);
    c.drawImage(base,0,0,1000,1000);
    for(const [d,x,y,a] of [[1,442,282,.16],[-1,598,282,-.16]]){
      c.save();c.translate(x,y);c.rotate(a);
      c.beginPath();c.ellipse(0,0,32,57,0,0,tau);c.fillStyle=deep&&base===artifact?'#9e3719':'#792e1f';c.fill();
      c.strokeStyle='#ffd08b';c.lineWidth=2.7;c.stroke();
      c.lineWidth=1;c.beginPath();c.ellipse(0,0,27,49,0,0,tau);c.stroke();
      for(let i=0;i<18;i++){
        const f=tau*i/18;
        c.beginPath();c.arc(29*sin(f),52*cos(f),2.3,0,tau);
        c.fillStyle='#fff3cd';c.fill();
      }
      c.translate(-25,-25);c.scale(.5,.5);
      c.strokeStyle='#fff6ca';c.lineWidth=8.5;c.lineCap='round';c.lineJoin='round';
      c.stroke(new Path2D(shape(marks[d],85)));
      c.restore();
    }
    return sheet;
  }
  const rng=Engraving.random(809);
  const motes=Array.from({length:98},()=>[rng()*tau,316+rng()*164,rng()*tau,1+rng()*3.1]);
  const specs=[[370,301],[450,281],[520,251],[599,285],[675,300],[516,57]];

  function orb(c,x,y,r,fill,border,width=1){
    c.beginPath();c.arc(x,y,r,0,tau);
    if(fill){c.fillStyle=fill;c.fill()}
    if(border){c.strokeStyle=border;c.lineWidth=width;c.stroke()}
  }
  function straight(c,a,b,width=1,col='#365652'){
    c.beginPath();c.moveTo(...a);c.lineTo(...b);
    c.strokeStyle=col;c.lineWidth=width;c.stroke();
  }
  function background(){
    const c=sky.getContext('2d');
    c.clearRect(0,0,pw,pw);
    if(inGallery()){
      for(const [a,b,r] of [[.02,.63,429],[.96,1.59,429],[1.94,2.67,423],[3.37,4.36,423],[4.86,5.93,428]]){
        c.save();c.strokeStyle=deep?'#70d6cf4c':'#1b57543d';c.lineWidth=.95;
        c.setLineDash([3,7]);c.beginPath();c.arc(500,500,r,a,b);c.stroke();c.restore();
      }
      for(const j of [.26,1.73,3.4,4.2,5.78]){
        const p=point(j,430);orb(c,...p,3.2,deep?'#ffad73cc':'#ab512a91');
        orb(c,...p,8.2,null,deep?'#efa86488':'#6943306a',1);
      }
      return;
    }
    for(const [r,ink,w] of [[410,deep?'#98efe2a8':'#183d3fba',2],[419,deep?'#b9e8e552':'#1b46472f',1.2],[363,deep?'#62d2d158':'#3760604a',.9]]){
      orb(c,500,500,r,null,ink,w);
    }
    for(let i=0;i<180;i++){
      const a=tau*i/180;
      straight(c,point(a,407),point(a,i%15===0?371:i%5===0?386:398),
               i%15===0?2:1.2,deep?(i%5===0?'#7fe0d8b3':'#57cec169'):(i%5===0?'#164446aa':'#16444662'));
      if(i%15===0)orb(c,...point(a,362),3.7,deep?'#f8ae68':'#8c4d28');
    }
    for(const a of [PI/3,PI,PI*5/3]){
      diamond(c,...point(a),9,deep?'#80eada':'#163f40');
      orb(c,...point(a),3.4,deep?'#10354a':'#f7eddb');
    }
  }
  function diamond(c,x,y,r,ink){
    c.beginPath();c.moveTo(x-r,y);c.lineTo(x,y+r);c.lineTo(x+r,y);c.lineTo(x,y-r);c.closePath();
    c.fillStyle=ink;c.fill();
  }
  // The pearl follows an actual arc between stations. Keep a separate
  // track for each tide, so an outward path and its return stay visible.
  function trails(c,route){
    if(!route)return;
    let a=route.from*sector;
    route.steps.forEach((d,i)=>{
      if(i>route.index)return;
      const r=410+(i?12:-10),q=i===route.index?route.progress:1;
      const b=a+d*sector*q;
      c.beginPath();c.arc(500,500,r,a-PI/2,b-PI/2,d<0);
      c.lineWidth=6;c.strokeStyle=deep?(i?'#52e2ce':'#ffac69'):(i?'#117471':'#ac4a24');c.stroke();
      if(q>.53){
        const angle=a+d*sector/2;
        const p=point(angle,r);
        c.save();c.translate(...p);c.rotate(angle+(d<0?PI:0));
        c.fillStyle=c.strokeStyle;c.beginPath();
        c.moveTo(20,0);c.lineTo(-12,-13);c.lineTo(-8,0);c.lineTo(-12,13);c.closePath();c.fill();c.restore();
      }
      if(i===route.index&&q<1){
        const [x,y]=point(b,r);
        const g=c.createRadialGradient(x-4,y-7,2,x,y,22);
        g.addColorStop(0,'#fff6ca');g.addColorStop(.29,'#ffb648');g.addColorStop(1,'#b14220');
        orb(c,x,y,22,g,'#8a3018',2);orb(c,x,y,26,null,'#ffedc4',3);
      }
      a+=sector*d;
    });
  }
  let sceneClock=0,frame=0,appeared=0,pulsed=-2000;

  // A wave of light runs along the centerline of each feeding arm.
  // In the last experiment every step toggles the arms' visible state.
  function phosphors(c,now){
    if(!artifact||!deep&&mode!=='echo')return;
    const age=reduced.matches?2:(now-appeared)*.001;
    if(age<.78)return;
    const echo=mode==='echo';
    const on=echo&&turn&&(turn.index+(turn.progress>=.65?1:0))%2===1;
    if(echo&&!on)return;
    const t=reduced.matches?0:now*.001;
    c.save();
    c.translate(500,inGallery()?500:510);
    if(inGallery()){c.rotate(11*PI/180);c.scale(.965,.965)}
    else c.scale(.625,.625);
    c.translate(-500,-500);
    c.globalCompositeOperation=deep?'lighter':'source-over';
    const fade=min(1,(age-.78)/.52);
    for(const [i,points] of artifact.arms.entries()){
      if(on){
        c.globalAlpha=deep?.61:.86;
        c.beginPath();for(const p of points)c.lineTo(...p);
        c.lineWidth=deep?6:7;c.strokeStyle=deep?'#30e7cc':'#b3441f';c.stroke();
        c.lineWidth=19;c.globalAlpha=deep?.17:.2;c.stroke();
      }
      const p=(!reduced.matches&&now-pulsed<1240?(now-pulsed)/1160:
        ((t+i*.57)%5.2)/2.45);
      if(p>1||p<0)continue;
      const end=Math.floor(p*(points.length-1));
      const [x,y]=points[end];
      const f=fade*sin(p*PI)*(on?.94:.61);
      c.globalAlpha=f;
      const g=c.createRadialGradient(x,y,.4,x,y,24);
      g.addColorStop(0,'#bfffe9');
      g.addColorStop(.3,'#91ffec8a');
      g.addColorStop(1,'#70ffe000');
      orb(c,x,y,24,g);
      for(let k=0;k<12&&end>=k;k++){
        c.globalAlpha=f*(1-k/12);
        orb(c,...points[end-k],max(.4,3.7-k*.23),'#bbffe8');
      }
    }
    c.restore();
  }


  function render(now){
    const c=shine.getContext('2d');
    c.clearRect(0,0,pw,pw);
    const t=reduced.matches?1:now*.001;
    for(const [a,r,k,radius] of motes) {
      const [x,y]=point(a,r+18*sin(t*.32+k));
      c.globalAlpha=(.63+.35*sin(k+t))*(inGallery()?1:.46);
      const ink=deep?(k>3.5?'#ffc477df':'#7bffeaba'):(k>3.5?'#a1502e9b':'#22504d7c');
      if(radius>3.47)orb(c,x+7*cos(k+.4*t),y,radius,null,ink,1.2);
      else orb(c,x,y,radius*.88,ink);
    }
    c.globalAlpha=1;
    if(inGallery()){
      c.save();c.translate(500,500);c.rotate(11*PI/180);c.scale(.965,.965);c.translate(-500,-500);
      for(const [i,[x,y]] of specs.entries()) {
        if(mode==='end'&&(i===1||i===3))continue;
        const life=Math.pow(max(0,sin(t*1.36-i*.42)),4);
        if(life<.02)continue;
        const g=c.createRadialGradient(x,y,2,x,y,33);
        g.addColorStop(0,'#fff7aa');g.addColorStop(.27,'#ffba79b8');g.addColorStop(1,'#ff863000');
        c.globalAlpha=life;orb(c,x,y,33,g);
      }
      c.restore();
    }
    phosphors(c,now);trails(c,turn);
  }
  function tick(now){
    frame=0;
    if(document.hidden)return;
    if(now-sceneClock>65||reduced.matches){render(now);sceneClock=now}
    if(!reduced.matches&&!notes.open)frame=requestAnimationFrame(tick);
  }
  function wake(){
    cancelAnimationFrame(frame);sceneClock=0;frame=requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange',wake);
  reduced.addEventListener?.('change',wake);

  // The loupe samples the full-resolution engraving, independent of CSS
  // scaling. It can be placed by touch or moved with the keyboard.
  function glass(x,y){
    x=max(.15,min(.85,x));y=max(.14,min(.86,y));center=[x,y];
    const c=lens.getContext('2d');
    lens.hidden=false;water.classList.add('magnifying');
    lens.style.left=x*100+'%';lens.style.top=y*100+'%';
    c.clearRect(0,0,lens.width,lens.height);
    c.save();c.translate(lens.width/2,lens.height/2);
    const scale=lens.width/.38*2.35;
    c.scale(scale,scale);c.translate(.5-x,.5-y);c.rotate(11*PI/180);c.scale(.965,.965);
    c.drawImage(animal.firstChild,-.5,-.5,1,1);c.restore();
    const g=c.createRadialGradient(255,245,150,275,275,278);
    g.addColorStop(0,'#ffffff00');g.addColorStop(1,'#18373747');
    c.fillStyle=g;c.fillRect(0,0,lens.width,lens.height);
    if(glassHeld&&$('#zoom'))$('#zoom').setAttribute('aria-pressed','true');
  }
  function closeGlass(){
    glassHeld=false;lens.hidden=true;water.classList.remove('magnifying');
    $('#zoom')?.setAttribute('aria-pressed','false');
  }
  function positionGlass(e){
    const b=water.getBoundingClientRect();
    glass((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height);
  }
  water.addEventListener('pointermove',e=>{
    if(mode==='welcome'&&e.pointerType==='mouse'&&!glassHeld&&performance.now()-lastTouch>420)positionGlass(e);
  });
  water.addEventListener('pointerleave',()=>{if(!glassHeld)closeGlass()});
  water.addEventListener('click',e=>{
    if(!inGallery()||mode==='end'&&!glassHeld)return;
    lastTouch=performance.now();
    // A tap on the lens puts it away. A tap elsewhere moves it.
    const held=glassHeld,[x,y]=center;
    glassHeld=true;positionGlass(e);
    if(held&&hypot(center[0]-x,center[1]-y)<.19)closeGlass();
  });
  function caption(){
    legend.innerHTML=`<span class="num">${mode==='end'?'Your marks':'Jellyfish'}</span><em>Pelagia xenoglossa</em><span class="part"></span>
      <button class="loupe" id="zoom" aria-label="Magnify the specimen" aria-pressed="false" title="Use the arrow keys to move the lens">${u('glass')}<span>Magnify</span></button>`;
    $('#zoom').onclick=()=>{
      if(glassHeld)closeGlass();
      else{
        glassHeld=true;glass(.5,.35);
        announce('Magnifying glass on. Use the arrow keys to move it. Escape closes the lens.');
      }
    };
  }
  function live(bell){
    bells.forEach((b,i)=>{
      b.classList.toggle('live',bell===i);
      b.setAttribute('aria-label','Stop '+numerals[i]+(bell===i?', holding the pearl':''));
    });
  }
  function board(from,parts,active=false){
    gates.hidden=false;live(from);signal(...parts);
    bells.forEach(b=>b.disabled=!active);
  }
  function changeScene(name){
    const wasGallery=inGallery();
    mode=name;
    if(inGallery()!==wasGallery)appeared=performance.now();
    animal.setAttribute('aria-label',name==='end'?
      'A jellyfish with your two handwritten signs inlaid among its amber light organs.':
      'An engraved jellyfish with amber lights, ribbed blue-green bells and a wreath of curling, feathered arms.');
    document.body.dataset.scene=name;turn=null;
    closeGlass();
    $('#askParts')?.remove();
    gates.hidden=true;$('#labels').hidden=true;
    for(const b of bells){b.disabled=true;b.className=''}
    signal();legend.innerHTML='';legend.style.minHeight='';
    if(name==='end'){
      animal.replaceChildren(repaintMarks(artifact,state.marks));
      caption();
    }else{
      if(animal.firstChild!==artifact)animal.replaceChildren(artifact);
      if(inGallery())caption();
    }
    background();wake();
  }
  function page(name,section,title,text){
    changeScene(name);
    chapter.innerHTML=`<p class="kicker">${section}</p><h1 tabindex="-1">${title}</h1>`;
    verse.innerHTML=`<p>${text}</p>`;work.innerHTML='';actions.innerHTML='';
  }
  function nextButton(text,fn,extra='',icon=u('arrow','arrow')){
    actions.innerHTML=`<button id="advance" class="primary">${text}${icon}</button>${extra}`;
    $('#advance').onclick=fn;
  }
  function onChange(){
    if (window.scrollY>0) window.scrollTo({top:0,behavior:'instant'});
    if(step>0)chapter.querySelector('h1').focus({preventScroll:true});
    announce(verse.textContent);
  }
  function cue(text){
    actions.innerHTML=`<span class="cue">${text}</span>`;
  }
  function hintLink(){
    return '<button class="plain" id="hint">A hint</button>';
  }
  function connectHint(){
    if($('#hint'))$('#hint').onclick=()=>book(true);
  }
  function delay(ms){
    return new Promise(resolve=>setTimeout(resolve,reduced.matches?0:ms));
  }
  async function travel(from,steps,wait=70,sequence=null){
    const id=job,long=steps.length>2;busy=true;
    for(const b of bells)b.disabled=true;
    turn={from,steps,index:0,progress:0};
    await delay(wait);
    for(const [i,d] of steps.entries()){
      if(id!==job)return false;
      live(null);
      turn.index=i;turn.progress=0;
      if(sequence)signal(sequence[i]);
      const pair=message.querySelectorAll('.glyph');
      if(pair.length===steps.length&&pair.length>1)pair.forEach((el,k)=>el.classList.toggle('quiet',k!==i));
      const start=performance.now();
      chime(d);pulsed=performance.now();
      await new Promise(done=>{
        function glide(now){
          if(id!==job){done();return}
          const t=reduced.matches?1:min(1,max(0,(now-start)/(long?438:755)));
          turn.progress=t*t*(3-2*t);
          render(now);
          if(t<1)requestAnimationFrame(glide);else done();
        }
        requestAnimationFrame(glide);
      });
      if(id!==job)return false;
      const here=result(from,steps.slice(0,i+1));
      live(here);
      if(mode==='echo')legend.textContent='Step '+(i+1)+' · Arms '+(i%2?'dark':'lit');
      note([392,466.16,587.33][here],0,.94);
      await delay(i===steps.length-1?145:long?149:310);
    }
    if(id!==job)return false;
    message.querySelectorAll('.quiet').forEach(el=>el.classList.remove('quiet'));
    busy=false;return true;
  }


  const sections=['I   ·   Listening','II   ·   Your alphabet','III   ·   The crossing'];
  function play(n,reference=null){
    job++;step=n;busy=false;round=null;
    if(n>0&&n<=10){state.step=n;store()}
    if(n===0){
      changeScene('welcome');chapter.innerHTML=introTitle;verse.innerHTML=introText;
      work.innerHTML='';
      const label=state.step===10?'See your marks':state.step?'Continue the exchange':'Find the pearl';
      nextButton(label,()=>play(state.step||1),state.step?'<button id="startOver" class="plain">Start again</button>':'');
      if($('#startOver'))$('#startOver').onclick=()=>book(false,true);
    }else if(n<=2)observe(n);
    else if(n===3||n===4||n===8||n===9)question(n);
    else if(n<=7)write(n);
    else if(n===10)end();
    else openWater(reference);
    onChange();
  }
  function complete(){
    state.achieved=max(state.achieved,step);state.trial=0;
    state.step=min(10,step+1);store();
  }
  async function observe(n,run=false){
    const first=n===1,d=first?1:-1,from=first?0:1;
    page('observe',sections[0],first?'Find the pearl':'A different sign',
      first?'The orange bead is the pearl. It sits at <em>I</em>, one of three stops on the ring. Look at the sign on the jellyfish before you let the pearl go.':
      'The pearl is at <em>II</em>. The jellyfish now shows a crown. Will the water carry the pearl the same way?');
    board(from,[native(d)]);
    if(!run){
      $('#labels').hidden=!first;
      const release=()=>{
        bells[from].onclick=null;
        observe(n,true);
      };
      bells[from].disabled=false;
      bells[from].onclick=release;
      bells[from].setAttribute('aria-label','Release the pearl at '+numerals[from]);
      nextButton('Release the pearl',release);
      return;
    }
    cue('Watch the orange pearl.');
    if(!await travel(from,[d],260))return;
    chapter.querySelector('h1').textContent=first?'One stop over':'Back to I';
    verse.innerHTML=first?'<p>The spiral appeared, then the pearl moved from <em>I</em> to <em>II</em>. Each tide carries it one stop.</p>':
      '<p>The crown came before a move the other way. Can you predict a move from a new starting point?</p>';
    work.innerHTML=row([native(1)],0,[1],'First tide')+(first?'':row([native(-1)],1,[-1],'Second tide'));
    nextButton(first?'See the next sign':'Make a prediction',()=>play(n+1),
      '<button class="plain" id="replay">Watch again</button>');
    $('#replay').onclick=()=>observe(n,true);
    complete();
    onChange();
  }
  function question(n){
    const t=state.trial%3;
    let from,ds,parts,story;
    if(n===3){
      from=(2+t)%3;ds=[1];parts=[native(1)];
      story=['Where next?',`The pearl starts at <em>${numerals[from]}</em>. The jellyfish shows the spiral again. Tap the stop where you think the pearl will land.`];
    }else if(n===4){
      from=t;ds=[-1,-1];parts=[native(-1),native(-1)];
      story=['Two moves',`Start at <em>${numerals[from]}</em>. Read the signs from left to right. Move one stop for each, starting the second move where the first ends.`];
    }else if(n===8){
      from=(1+t)%3;ds=[1,1];parts=[native(1)];
      story=['Where will it land?',`Start at <em>${numerals[from]}</em>. The surface moves the pearl one stop. From there, the deep current moves it one more. You and the jellyfish each get one guess.`];
    }else{
      from=t;ds=[-1,1];parts=[own(-1),native(1)];
      story=['Your mark returns',`Start at <em>${numerals[from]}</em>. The jellyfish flashes one of your marks, then one of its own. Where do those two moves take the pearl?`];
    }
    page('guess',n<5?sections[0]:sections[2],...story);
    board(from,parts,true);
    round={n,from,ds,parts};
    if(n===3||n===4)work.innerHTML=row([native(1)],0,[1],n===4?'Clockwise':'First tide')+
      row([native(-1)],1,[-1],'Second tide');
    else if(n===8)work.innerHTML=`<div class="row">1 · Surface ${turnArrow(1)}<small>You saw clockwise</small></div>
      <div class="row">2 · Deep ${sign(1)}<small>It shows a spiral</small></div>`;
    else work.innerHTML=`<div class="row">1 ${signs(parts.slice(0,1))} ${u('arrow','arrow')} 2 ${signs(parts.slice(1))}<small>One stop each</small></div>`;
    cue(n===3?'Tap I, II or III.':'Tap the final stop.');
    actions.insertAdjacentHTML('beforeend',hintLink());connectHint();
  }
  async function answer(choice){
    if(busy||mode!=='guess'||!round)return;
    const {from,ds,parts,n}=round;
    round=null;const target=result(from,ds);
    // The upper tide is visible to you. The animal has to infer it.
    const partner=n===8?result(from,[Tides.read(state.sent,state.marks).closest,ds[1]]):null;
    const ok=choice===target,partnerOK=partner===null||partner===target;
    bells[choice].classList.add('me');
    if(partner!==null)bells[partner].classList.add('them');
    cue('Watch the tide.');
    if(!await travel(from,ds))return;
    const success=ok&&partnerOK;
    const rejoin=n===8?(partnerOK?8:7):n;
    const texts={
      3:['One stop clockwise','The spiral predicts a clockwise move. From III the pearl goes to I.'],
      4:['Two steps back','Each crown means one stop counterclockwise. The second move starts where the first ended.'],
      8:['Both caught it',`You read its spiral. It read your mark as clockwise. You both picked <em>${numerals[target]}</em>.`],
      9:['A word for <em>stay</em>','Your mark took the pearl one stop back. The spiral brought it home. Two moves, no change of place.']
    };
    let [title,text]=texts[n];
    if(!success){
      state.trial++;state.attempts++;state.step=rejoin;store();
      if(!partnerOK){
        title=ok?'It guessed wrong':'Both missed';
        text=`The jellyfish read your mark as counterclockwise and chose ${numerals[partner]}. The surface still moved clockwise. The pearl landed at ${numerals[target]}.`;
      }else{
        title='A different stop';
        text=n===3?'The spiral means one step clockwise. The ring joins III to I.':
             n===4?'The crown means counterclockwise. Take one step back for each of the two crowns.':
             n===8?'The jellyfish caught the pearl at '+numerals[target]+'. Both currents moved it clockwise, one step each.':
             'Your mark means counterclockwise. The spiral means clockwise. Try the two moves in order.';
      }
    }else{complete();if(n===9){note(523,.21,1.7);note(784,.42,2.5)}}
    mode='result';document.body.dataset.scene='result';
    chapter.querySelector('h1').innerHTML=title;
    verse.innerHTML=`<p>${text}</p>`;
    work.innerHTML=row(n===8?[]:parts,from,ds,'Pearl')+`<div class="summary">
      <span><i></i>You chose ${numerals[choice]}</span>${partner===null?'':`<span><i class="diamond"></i>Jellyfish chose ${numerals[partner]}</span>`}</div>`;
    const labels={3:'Try two moves',4:'Draw your signs',8:'Read its next message',9:'Find your marks'};
    nextButton(success?labels[n]:!partnerOK?'Send another mark':'Try a fresh pearl',
      ()=>play(success?n+1:rejoin),n===8?'<button id="swap" class="plain">What if I sent the other mark?</button>':'');
    if(n===8){
      const guessed=Tides.read(state.sent,state.marks).closest;
      const original=verse.innerHTML;
      let swapped=false;
      const show=()=>{
        const d=swapped?-guessed:guessed;
        const where=result(from,[d,ds[1]]);
        bells.forEach((b,i)=>b.classList.toggle('them',where===i));
        work.innerHTML=row([],from,ds,'Pearl')+row([own(d),native(ds[1])],from,[d,ds[1]],'Jellyfish')+
          `<div class="summary"><span><i></i>You chose ${numerals[choice]}</span><span><i class="diamond"></i>Jellyfish ${swapped?'would pick':'chose'} ${numerals[where]}</span></div>`;
        chapter.querySelector('h1').textContent=swapped?'A different guess':title;
        verse.innerHTML=swapped?`<p>Your other mark means ${direction(d)}. The jellyfish would wait at <em>${numerals[where]}</em>. The pearl would still land at <em>${numerals[target]}</em>.</p>`:original;
        $('#swap').textContent=swapped?'Back to my mark':'What if I sent the other mark?';
        announce(verse.textContent);
      };
      $('#swap').onclick=()=>{swapped=!swapped;show()};
      show();
    }
    onChange();
  }
  bells.forEach((b,i)=>b.addEventListener('click',()=>answer(i)));

  // A single-stroke lamp. Stencils offer the same operation without
  // requiring a pointer or fine motor control. Neither path sends data.
  function write(n){
    const lesson=n<7, d=n===6?-1:1;
    const from=n===6?2:(1+(lesson?0:state.trial%3))%3;
    const title=n===5?'Your first mark':n===6?'The other way':'Two currents';
    const description=n===5?'The jellyfish can’t see the surface current. Invent a mark to tell it “one stop clockwise”. Draw any shape you can repeat.':
      n===6?'Now draw a different shape for “one stop counterclockwise”. The jellyfish will remember one example of each.':
      'Send your sign for the first move. The jellyfish will show you the second. Your mark changes its guess, never the water.';
    page('write',lesson?sections[1]:sections[2],title,description);
    board(from,[]);
    work.innerHTML=`<div class="line">${turnArrow(d)}<span>${lesson?'One stop ':'1 · Surface moves '}${direction(d)}</span>
        ${n===6?`<span class="ref">${sign(1,state.marks[1],'Previous mark')}Clockwise</span>`:''}</div>
      <div class="ink"><span>Draw in one stroke</span>
        <canvas aria-label="Drawing area. You may also use the buttons below." width="950" height="400"></canvas>
      </div>
      <div class="padControls"><button id="options" aria-expanded="false" aria-controls="extras">${lesson?'Use a stencil':'Recall my marks'}</button>
        <button id="clear">${turnArrow(-1)}Clear</button></div>
      <div id="extras"></div>
      <div id="warning" role="status"></div>`;
    const pad=$('.ink canvas'),ctx=pad.getContext('2d'),placeholder=$('.ink span'),
          warn=$('#warning'),extras=$('#extras'),options=$('#options');
    nextButton(lesson?'Teach this mark':'Send my mark',send);
    const submit=$('#advance');submit.disabled=true;
    let raw=[],mark=null,shown=null,pointer=null;
    function padSize(){
      const b=pad.getBoundingClientRect();
      const scale=min(3,devicePixelRatio||1);
      pad.width=Math.round(b.width*scale);pad.height=Math.round(b.height*scale);
      ctx.setTransform(scale,0,0,scale,0,0);
      if(shown)paint(shown,true);
    }
    padSize();
    pad.addEventListener('relight',()=>{if(shown)paint(shown,true);else if(raw.length)paint(raw)});
    const observer=new ResizeObserver(()=>{
      if(!pad.isConnected){observer.disconnect();return}
      if(!pointer)padSize();
    });
    observer.observe(pad);
    function paint(points,normalize=false){
      const w=pad.clientWidth,h=pad.clientHeight;
      const span=min(w,h)*.78;
      ctx.clearRect(0,0,w,h);
      if(!points.length)return;
      ctx.strokeStyle=deep?'#ffba79':'#953918';ctx.lineWidth=4.5;ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
      for(const [x,y] of points){
        if(normalize)ctx.lineTo(w/2+x*span,h/2+y*span);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    function apply(p,normalize=true){
      if(busy)return;
      mark=shown=p;warn.textContent='';
      if(p) {
        placeholder.hidden=true;
        if(normalize)paint(p,true);
        signal({d,p,label:'Your mark'});
        if(n===6&&Tides.distance(p,state.marks[1])<.115) {
          warn.textContent='Those two marks look too alike. Try a different shape.';
          mark=null;
        }
      }
      submit.disabled=!mark;
    }
    function clear(){
      if(busy)return;
      mark=shown=null;raw=[];pointer=null;warn.textContent='';paint([]);signal();
      placeholder.hidden=false;submit.disabled=true;
    }
    function capture(e){
      const b=pad.getBoundingClientRect();
      const x=min(b.width,max(0,e.clientX-b.left)),y=min(b.height,max(0,e.clientY-b.top));
      const last=raw[raw.length-1];
      if(last&&hypot(last[0]-x,last[1]-y)<1.4)return;
      raw.push([x,y]);
      if(raw.length>2300)raw=raw.filter((_,i)=>i%2===0);
      paint(raw);
    }
    function finish(e){
      if(busy||e.pointerId!==pointer)return;
      capture(e);pointer=null;
      const good=raw.some(p=>hypot(p[0]-raw[0][0],p[1]-raw[0][1])>12);
      const normalized=good?Tides.trace(raw):null;
      if(!normalized){
        clear();warn.textContent='Draw a longer line, or use the choices below the lamp.';return;
      }
      apply(normalized,false);
    }
    pad.onpointerdown=e=>{
      if(busy||pointer!==null||e.button!==0)return;
      // Removing a warning now would move the pad under the pen.
      const said=warn.textContent;clear();warn.textContent=said;
      pointer=e.pointerId;
      pad.setPointerCapture(pointer);placeholder.hidden=true;
      capture(e);
    };
    pad.onpointermove=e=>{if(e.pointerId===pointer)capture(e)};
    pad.onpointerup=finish;
    pad.onpointercancel=e=>{if(e.pointerId===pointer)clear()};
    pad.onlostpointercapture=e=>{if(e.pointerId===pointer)clear()};
    $('#clear').onclick=clear;
    options.onclick=()=>{
      if(busy)return;
      if(extras.childElementCount){
        extras.innerHTML='';options.setAttribute('aria-expanded','false');return;
      }
      options.setAttribute('aria-expanded','true');
      const choices=lesson?Tides.examples:[{name:'Clockwise',points:state.marks[1]},{name:'Counterclockwise',points:state.marks[-1]}];
      for(const a of choices){
        const b=document.createElement('button');
        b.title=a.name;
        b.setAttribute('aria-label',a.name);
        b.innerHTML=sign(0,a.points,a.name);
        if(!lesson){b.className='saved';b.append(a.name)}
        b.onclick=()=>{apply(a.points);note(440,0,.31,.03)};
        if(n===6&&Tides.distance(a.points,state.marks[1])<.115)b.disabled=true;
        extras.append(b);
      }
      if(n===7)warn.textContent='';
    };
    if(!lesson){
      options.textContent='Use a saved mark';
      placeholder.textContent='Redraw your mark here';
      // Show the two possible surface reports before either one is sent.
      options.click();
      options.textContent='My saved marks';
    }
    async function send(){
      if(!mark||busy)return;
      if(!lesson){
        const guess=Tides.read(mark,state.marks);
        if(guess.unknown){
          warn.textContent='The jellyfish can’t tell which mark you meant. Try again or pick a saved mark.';
          signal();
          return;
        }
        state.sent=mark;state.trial%=3;
        observer.disconnect();note(440);play(8);return;
      }
      state.marks[d]=mark;
      observer.disconnect();
      work.innerHTML=`<div class="line">${turnArrow(d)}One stop ${direction(d)}</div>`;
      cue('The jellyfish watches.');
      if(!await travel(from,[d],330))return;
      complete();
      changeScene('learned');board(result(from,[d]),[own(d)]);
      turn={from,steps:[d],index:0,progress:1};render(performance.now());
      chapter.querySelector('h1').textContent=n===5?'Your first signal':'A shared alphabet';
      verse.innerHTML=`<p>${n===5?'The jellyfish copies your mark. You can now use it to report a clockwise move.':
        'Two currents will move the same pearl, one after the other. Each of you can see only one move. Exchange signs so you can both catch it.'}</p>`;
      work.innerHTML=row([own(1)],1,[1],'Clockwise')+(n===6?row([own(-1)],2,[-1],'Counterclockwise'):'');
      nextButton(n===5?'Teach a second mark':'Catch a pearl together',()=>play(n+1));onChange();
    }
  }


  function end(){
    state.achieved=10;store();
    page('end','IV   ·   Your marks','Ask the jellyfish',
      'Your marks are on its dome. Try I → II → III. Tap the dome and the arms to see how each remembers this trip.');
    const parts=document.createElement('div');
    parts.id='askParts';
    parts.innerHTML='<button data-part="dome"><span>Dome</span></button><button data-part="arms"><span>Arms</span></button>';
    water.append(parts);
    // The same landing can take one step or two. Use the same translation as free play.
    const trip=[1,1];
    work.innerHTML='<div id="answers" aria-live="polite"></div>';
    for(const button of parts.children){
      const arms=button.dataset.part==='arms', name=button.textContent;
      const answer=Tides.reply(trip,arms);
      const reply=document.createElement('div');
      reply.innerHTML=`<span>${name}</span><div class="answer">Tap ${name.toLowerCase()}</div>`;
      $('#answers').append(reply);
      button.onclick=e=>{
        e.stopPropagation();
        closeGlass();
        button.dataset.answered='yes';
        const path=course(0,answer);
        reply.querySelector('.answer').innerHTML=signs(translated(trip,arms))+path;
        reply.classList.add('shown');
        answer.forEach((d,i)=>note(d===1?587.33:392,i*.24,.65));
        if(parts.querySelectorAll('[data-answered]').length===2){
          verse.innerHTML='<p>Both arrive at III. The dome takes a shortcut. The arms keep both steps. What if you send a different route?</p>';
        }
      };
    }
    nextButton('Save picture',savePlate,'<button class="primary" id="swim">Test another route</button>',u('download'));
    $('#advance').className='plain';
    actions.prepend($('#swim'));
    $('#swim').onclick=()=>play(11);
  }

  function translated(path,arms=false) {
    const answer=Tides.reply(path,arms);
    return answer.length===2&&answer[0]!==answer[1]?[own(-1),native(1)]:answer.map(native);
  }
  function replies(paths){
    const rows=paths.map((p,i)=>`<tr>
        <td><div>${signs(p.map(own))}</div></td><td>${numerals[result(0,p)]}</td>
        <td><div>${signs(translated(p))}</div></td>
        <td><div>${signs(translated(p,true))}</div><small>${p.length} · ${p.length%2?'lit':'dark'}</small></td>
        <td><button class="listen" aria-label="Replay journey ${i+1}" data-replay="${i}" title="Replay journey ${i+1}">${u('cw')}</button></td></tr>`).join('');
    return `<table class="echoes" aria-label="Two responses to each journey">
      <thead><tr><th>Your signs</th><th>End</th><th>Dome</th><th>Arms</th><th><span class="sr">Replay</span></th></tr></thead>
      <tbody>${rows}</tbody></table>`;
  }
  function openWater(reference=null){
    const echo=reference!==null;
    let ledger=echo?[reference]:[];
    const place=echo?numerals[result(0,reference)]:'';
    if(echo)page('echo','A second voice','Watch the arms',
      `Try another route from I to ${place}. The arms switch on or off at each step. Can you change their reply?`);
    else page('free','After the crossing','Plan a trip',
      'Start at I. The dome gives the shortest route to your stop, using at least one sign. Then try the arms.');
    board(0,[]);
    const words=[];
    work.innerHTML=`<div id="record">${echo?replies([reference]):''}</div>
      <div id="sentence" class="phrase" aria-live="polite"></div>
      <div class="letters">
        <button id="right">${signs([own(1)])}Clockwise</button>
        <button id="left">${signs([own(-1)])}Counterclockwise</button>
        <button class="plain" id="erase">Undo</button>
      </div>`;
    const back='<button class="plain" id="return">See picture</button>';
    nextButton('Send',send,(echo?hintLink():'')+back);
    connectHint();$('#return').onclick=()=>play(10);
    const sentence=$('#sentence');
    function compose(){
      if(busy)return;
      turn=null;render(performance.now());
      sentence.innerHTML=words.length?signs(words.map(own)):'<span>Choose up to six marks.</span>';
      board(0,words.length?[own(words[words.length-1])]:[]);
      $('#advance').disabled=!words.length;
      $('#erase').disabled=!words.length;
      $('#right').disabled=$('#left').disabled=words.length>=6;
      // The buttons below stay in place when the caption empties.
      legend.style.minHeight=legend.offsetHeight+'px';legend.textContent='';
    }
    function add(d){
      if(busy||words.length>=6)return;
      words.push(d);compose();chime(d);
    }
    $('#right').onclick=()=>add(1);$('#left').onclick=()=>add(-1);
    $('#erase').onclick=()=>{if(!busy){words.pop();compose()}};
    if(echo)$('#record').onclick=async e=>{
      const button=e.target.closest('button[data-replay]');
      if(!button||busy)return;
      const path=ledger[Number(button.dataset.replay)];
      const resuming=$('.letters')!==null;
      if(resuming)for(const id of ['#right','#left','#erase','#advance'])$(id).disabled=true;
      board(0,[]);legend.textContent='Arms start dark.';
      if(!await travel(0,path,150,path.map(own)))return;
      signal(...translated(path,true));
      legend.textContent='Arms '+(path.length%2?'lit':'dark')+' · journey '+(Number(button.dataset.replay)+1);
      if(resuming){
        $('#advance').disabled=!words.length;$('#erase').disabled=!words.length;
        $('#right').disabled=$('#left').disabled=words.length>=6;
      }
    };
    function compare(path){
      const sameEnd=result(0,path)===result(0,reference);
      const sameReply=Tides.reply(path,true).join()===Tides.reply(reference,true).join();
      ledger=[reference,path];$('#record').innerHTML=replies(ledger);
      if(!sameEnd||sameReply){
        const feedback=!sameEnd?
          `You arrived at ${numerals[result(0,path)]}. Find another path from I to ${place} so the dome gives the same reply.`:
          `Both replies match the first journey. Try taking ${path.length%2?'an even':'an odd'} number of steps to reach ${place}.`;
        words.length=0;compose();legend.textContent=feedback;
        announce(feedback);
        return;
      }
      // A successful pair can be accidental. Ask for a prediction at a new length.
      const probe=Tides.thirdRoute(reference,path);
      board(0,[]);turn=null;
      legend.style.minHeight='';legend.textContent='Arms start dark. One switch per step.';
      chapter.querySelector('h1').textContent='Which reply?';
      verse.innerHTML=`<p>All three trips end at ${place}. On this new trip of ${probe.length} steps, which reply will the arms give?</p>`;
      work.querySelector('.letters').remove();sentence.remove();
      work.insertAdjacentHTML('beforeend',`<div class="phrase" id="probe"><span>From I</span>${signs(probe.map(own))}</div>`);
      actions.innerHTML=ledger.map((p,i)=>`<button class="predict" data-guess="${i}">Trip ${i+1} ${signs(translated(p,true))}</button>`).join('');
      actions.querySelectorAll('.predict').forEach((b,i)=>b.onclick=async()=>{
        if(busy)return;
        actions.querySelectorAll('button').forEach(k=>k.disabled=true);
        board(0,[]);
        if(!await travel(0,probe,180,probe.map(own)))return;
        ledger.push(probe);
        $('#probe').remove();
        $('#record').innerHTML=replies(ledger);
        signal(...translated(probe,true));
        const matched=ledger.findIndex(p=>Tides.reply(p,true).join()===Tides.reply(probe,true).join());
        legend.textContent='Trip 3 · Arms '+(probe.length%2?'lit':'dark');
        chapter.querySelector('h1').textContent='A second heartbeat';
        verse.innerHTML=`<p>${matched===i?'You called it.':'You picked trip '+(i+1)+'.'} Trips ${matched+1} and 3 both took an ${probe.length%2?'odd':'even'} number of steps. The arms send the shortest reply that keeps both the stop and the light state.</p>`;
        finish();
      });
      onChange();
    }
    function finish(){
      work.insertAdjacentHTML('beforeend',`<details class="reflection"><summary>What did we find out?</summary>
        <p>A rule based only on the last stop cannot account for these two replies from the arms. Other rules could fit the pair. The arms here use one extra bit, flipping between light and dark with every tide.</p>
        <p>Each voice gives the shortest nonempty reply that preserves what it remembers. The three possible landings become six distinctions for the arms.</p></details>`);
      nextButton('Try another pair',()=>play(11),back);
      $('#return').onclick=()=>play(10);note(392,.02,1.5);note(587.33,.21,1.7);note(784,.48,2.1);
      onChange();
    }
    async function send(){
      if(busy||!words.length)return;
      const id=job;
      const path=[...words];
      const goal=result(0,path);
      const reply=Tides.reply(path);
      const returned=translated(path);
      for(const b of [$('#right'),$('#left'),$('#advance'),$('#erase')])b.disabled=true;
      legend.textContent=echo?'Arms start dark.':'Your journey from I';
      if(!await travel(0,path,70,path.map(own)))return;
      if(echo){compare(path);return}
      await delay(290);if(job!==id)return;
      legend.textContent='The dome’s reply from I';
      board(0,returned);
      if(!await travel(0,reply,290))return;
      legend.textContent=`Both paths end at stop ${numerals[goal]}.`;
      verse.innerHTML=`<p>${goal===0?'The dome uses both our signs for “stay”.':
          path.length===1?'The dome answered with a single step.':
          'The dome can fold the whole journey into a single flash.'}</p>
          <p>Now try the trailing arms. Will they give the same reply?</p>`;
      sentence.innerHTML=signs(path.map(own))+`<span class="exchange">${u('arrow','arrow')}${signs(returned)}</span>`;
      nextButton('Another journey',()=>play(11),
        '<button class="primary" id="deeper">Compare the arms</button>'+back);
      $('#advance').className='plain';actions.prepend($('#deeper'));
      $('#deeper').onclick=()=>play(12,path);$('#return').onclick=()=>play(10);
      work.querySelector('.letters').remove();
      announce(verse.textContent);
    }
    compose();
  }


  // Marginalia and solutions appear only as the corresponding observation
  // is made. Resetting removes this visit's local vocabulary.
  function book(hint=false,resetOnly=false){
    closeGlass();
    const pages=$('#pages');
    const level=state.achieved;
    const observations=[
      [native(1),0,[1],level>2?'Clockwise':'First tide'],
      [native(-1),1,[-1],level>3?'Counterclockwise':'Second tide'],
      [own(1),1,[1],'Your clockwise'],
      [own(-1),2,[-1],'Your counterclockwise']
    ].filter((_,i)=>level>=[1,2,5,6][i]);
    const current=step||state.step;
    const tips={
      3:'Compare I → II with II → I. The spiral means one step clockwise. After III the next stop is I.',
      4:'The crown means one step counterclockwise. Begin at the glowing pearl. Go back one stop, then go back one more.',
      5:'A good sign has a recognizable shape even when small. Try a peak or a loop. You can also choose a stencil.',
      6:'Give the jellyfish two shapes you can tell apart. It reads the geometry of a mark, so writing a line backwards looks almost the same.',
      7:'Copy your clockwise sign from these notes. To send your exact original, choose “Clockwise” below the drawing pad.',
      8:'Move one stop clockwise for the surface, then one more clockwise for the spiral. If the jellyfish misses, send your original clockwise mark.',
      9:'Read the marks from left to right. Your first sign here moves back a stop. The jellyfish’s spiral moves forward. Where does the pearl finish?',
      11:'Try two clockwise signs, then three. Which different paths have the same destination?',
      12:'Begin at I. To reach II, try one step clockwise or two counterclockwise. To reach III reverse those directions. To reach I, compare one step out and back with three steps clockwise. Change the number of marks from odd to even or the reverse.'
    };
    const guide=`<h3>In these waters</h3>
      <p>The orange bead is the pearl. Each current moves it one stop. Clockwise goes from I to II to III and back to I. The jellyfish in the middle signals which way it will go.</p>
      <p>Tap a numbered stop or press 1, 2 or 3 to predict where the pearl will land. Draw a stroke or choose a stencil to teach a sign. You can play the entire exchange with a keyboard.</p>`;
    pages.innerHTML=`${!level?guide:''}
      ${level?`<h3>Observed tides</h3>${observations.map(([m,s,ds,label])=>
        `<div class="record">${signs([m])}${course(s,ds)}<em>${label}</em></div>`).join('')}
        ${level>=9?`<div class="record">${signs([own(-1),native(1)])}<em>Stay</em></div>`:''}`:''}
      ${tips[current]?`<details ${hint?'open':''}><summary>A hint for this tide</summary><p>${tips[current]}</p></details>`:''}
      ${level?`<details><summary>How to play</summary>${guide}</details>`:''}
      <details><summary>How the jellyfish learns</summary>
        <p>This is a fictional species. Its small recognition system runs here in your browser. Each stroke becomes 48 equally spaced points. Size, position and speed fall away. Rotation still matters.</p>
        <p>The jellyfish keeps one sample for each direction. To read a new mark it compares the distance between the shapes in both directions, with a little extra weight on the order of the points. A close call leaves it silent.</p>
        <p>The drawing comes from curved lines, branching ribbons and dots of ink. Tap the magnifying glass to see the fine work. Move it with the arrow keys or tap the illustration. Close the glass to ask the dome and arms for their routes.</p>
      </details>
      <details><summary>What stays here</summary>
        <p>Your progress and the shapes you teach are saved in this browser when local storage is available. Nothing you draw is sent away. Starting again clears the saved shapes and progress.</p>
      </details>
      <div id="resetArea">${state.step?'<button class="plain" id="restart">Start again</button>':''}
        <button class="plain" id="resume">Close notes</button></div>`;
    function confirm(){
      $('#resetArea').innerHTML=`<p class="warning">Erase your marks and progress on this device?</p>
        <button class="plain" id="eraseAll">Erase and start again</button><button class="plain" id="keep">Keep playing</button>`;
      $('#keep').onclick=()=>notes.close();$('#eraseAll').onclick=reset;
      $('#keep').focus();
    }
    if($('#restart'))$('#restart').onclick=confirm;
    $('#resume').onclick=()=>notes.close();
    if(!notes.open)notes.showModal();
    notes.scrollTop=0;
    if(hint)pages.querySelector('details[open]')?.scrollIntoView({block:'nearest'});
    if(resetOnly)confirm();
  }
  $('#openNotes').onclick=()=>book();
  $('#closeNotes').onclick=()=>notes.close();
  notes.addEventListener('close',wake);
  notes.addEventListener('click',e=>{
    const b=notes.getBoundingClientRect();
    if(e.target===notes&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))notes.close();
  });
  document.addEventListener('keydown',e=>{
    if(notes.open||e.ctrlKey||e.altKey||e.metaKey||e.repeat&&!glassHeld)return;
    if(e.key==='Escape')closeGlass();
    if(glassHeld&&e.key.startsWith('Arrow')){
      e.preventDefault();
      glass(center[0]+(e.key==='ArrowRight'?.07:e.key==='ArrowLeft'?-.07:0),center[1]+(e.key==='ArrowDown'?.07:e.key==='ArrowUp'?-.07:0));return;
    }
    if(mode==='guess'&&/^[123]$/.test(e.key)&&!busy)answer(Number(e.key)-1);
  });

  // A visitor's two marks are set into the ocelli of the specimen and
  // printed beneath it. All components of the keepsake are local.
  async function savePlate(){
    const button=$('#advance'),id=job;
    button.disabled=true;
    let file;
    try{
      await document.fonts.ready;
      const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=2400;
      const c=canvas.getContext('2d');
      c.scale(2,2);c.fillStyle='#f3eddb';c.fillRect(0,0,900,1200);
      c.fillStyle=c.createPattern(fiber,'repeat');c.fillRect(0,0,900,1200);
      const ink='#133e3c',red='#963f21';
      function type(txt,x,y,font,color=ink) {
        c.fillStyle=color;c.textAlign='center';c.font=font;c.fillText(txt,x,y);
      }
      c.lineWidth=1;c.strokeStyle=ink;c.strokeRect(28,28,844,1144);
      c.lineWidth=.5;c.strokeRect(34,34,832,1132);
      type('L Y R    /    T H E   B E L L   C O L O N Y',450,77,'14px Plex',red);
      type('A Grammar of Tides',450,146,'61px Book');
      const adult=repaintMarks(specimen(false),state.marks);
      c.save();c.translate(450,505);c.rotate(11*PI/180);c.drawImage(adult,-365,-365,730,730);c.restore();
      type('Plate II.  Pelagia xenoglossa',450,880,'italic 30px Book');
      straight(c,[74,909],[826,909],.7,ink);
      function icon(x,y,path,color){
        c.save();c.translate(x-34,y-34);c.scale(.68,.68);
        c.strokeStyle=color;c.lineWidth=5;c.lineCap='round';c.lineJoin='round';
        c.stroke(new Path2D(path));
        if(path===nativeForm[-1])orb(c,50,15,5,color);
        c.restore();
      }
      for(const [x,d] of [[191,1],[450,-1],[709,0]]){
        icon(x-39,976,shape(state.marks[d||-1]),red);
        icon(x+39,976,nativeForm[d||1],ink);
        if(d===0)type('+',x,982,'22px Book');
        type(d===1?'Clockwise':d===-1?'Counterclockwise':'Stay',x,1042,'italic 25px Book');
      }
      type('The first word we wrote together.',450,1120,'29px Book',ink);
      file=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!file)throw new Error('Unable to make plate');
      if(job!==id)return;
      const url=URL.createObjectURL(file),link=document.createElement('a');
      link.href=url;link.download='A-Grammar-of-Tides.png';link.target='_blank';link.rel='noopener';
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      announce('Your illustrated plate has been prepared for download.');
    }catch{
      if(job===id)legend.textContent='This browser could not save the plate. Try again in a full browser.';
    }finally{button.disabled=false}
  }
  const fiber=Engraving.paper();
  document.documentElement.style.setProperty('--fiber','url('+fiber.toDataURL('image/png')+')');
  illuminate(true);
  play(0);
})();
