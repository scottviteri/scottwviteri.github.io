(() => {
  'use strict';
  const {Crystal,derive,geneString,read,valid,start,get,coords}=Garden;
  const $=id=>document.getElementById(id);
  const limit=162;
  const body=$('bloom'), glass=$('glass'), plate=new Ink.Plate(body,limit);
  const crystal=new Crystal(), sprout=new Crystal(), offspring=[...document.querySelectorAll('#children button')];
  const originalBrief=$('brief').textContent;
  let changes=[];
  const stains=[...document.querySelectorAll('.dyes button')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const originals=[93,38,13,63,44,51,6,25,9,2,29,61,19,66,17,1,22,5];
  const phrases=['Velvet Signal','Glass Spine','Copper Lace','Quiet Choir','Ghost Vine','Solar Flock','Honey Ink','Night Loom','Dawn Vessel','Soft Alloy','Rain Wheel','Amber Rose','Frail Sun','Pale Lantern','June Chime','Silk Star','False Fern','Deep Aurora'];
  const names=new Map(originals.map((v,i)=>[geneString(derive(v)),phrases[i]]));
  const adjectives='Sleepy Hollow Winter Tender Prism Feral Spiral Indigo Lunar Silent Other Fever Bronze Indigo Lush Bright Vapor Liquid Woven Royal Silver Echo Opal Faint Soft Last Inner First Bitter Fern'.split(' ');
  const nouns='Signal Loom Reef Crown Veil Choir Frost Voice Spire Kite Thorn Vine Tangle Lace Tide Arrow Ghost Hymn Honey Fork Pulse Temple Gate Wheel Star Wing Garden Flame Circuit Thread'.split(' ');
  const specimens=[];
  let strain=0, level=0, hue=0, rule=derive(originals[0]), seeds=[start];
  let tick=limit, timer=0, pending=0, running=false, parent=null, compared=false;
  let children=[], draft, film=0, last=0, mark=[0,0];
  const toss = n=>Math.floor(Math.random()*n);
  function label(score) {
    const code=geneString(score);
    if(names.has(code)) return names.get(code);
    let k=23;
    for(const c of score)k=(Math.imul(k,401)+c)>>>0;
    return adjectives[k%adjectives.length]+' '+nouns[Math.floor(k/31)%nouns.length];
  }
  function encode(){
    return [geneString(rule),hue,level,...seeds.map(i=>i.toString(36))].join('.');
  }
  function decode(){
    const value=location.hash.slice(1);
    if(!value||value.length>145)return;
    const [score,color,generation,...locations]=value.split('.');
    if(!valid(score)||!/^[0-3]$/.test(color)||!/^\d{1,5}$/.test(generation)||locations.length<1||locations.length>12)return;
    const points=locations.map(s=>/^[0-9a-z]{1,4}$/.test(s)?parseInt(s,36):-1);
    if(points[0]!==start||!points.every(i=>Math.hypot(...coords(i))<=limit)||new Set(points).size!==points.length)return;
    rule=read(score);hue=Number(color);level=+generation;seeds=points;
    return true;
  }
  function historyEntry(){return {rule:rule.slice(),hue,level,seeds:seeds.slice(),strain};}
  function keep(item=historyEntry()) {
    specimens.push(item);
    if(specimens.length>48)specimens.shift();
  }
  function generate(){
    const s=geneString(rule);
    const ids=new Set([s]),counts=new Set([crystal.total]);
    children=[];
    for(let index=0;index<3;index++){
      let newRule;
      for(let i=0;i<18;i++){
        newRule=rule.slice();
        const changes=1+index+(i>9?2:0);
        for(let j=0;j<changes;j++){
          const beat=toss(12),bit=[1,2,3,7,4,5,1,2,3,6][toss(10)];
          newRule[beat]^=1<<bit;
        }
        // Recover from a manually edited early extinction in the next generation.
        if(crystal.max<24||i>11) newRule=newRule.map(b=>b|1);
        if(ids.has(geneString(newRule)))continue;
        sprout.grow(newRule,limit,seeds);
        if(sprout.total>=1200 && !counts.has(sprout.total))break;
      }
      if(ids.has(geneString(newRule))||counts.has(sprout.total)||sprout.total<1200) {
        newRule=rule.map(v=>v|1);
        newRule[1+index]|=1<<(1+index%2);
        newRule[3+index]^=1<<7;
        sprout.grow(newRule,limit,seeds);
      }
      ids.add(geneString(newRule));counts.add(sprout.total);
      children.push(newRule);
      const b=offspring[index];
      const title=label(newRule);
      b.title='Grow '+title;
      b.setAttribute('aria-label','Grow '+title+', offspring '+(index+1));
      Ink.preview(b.querySelector('canvas'),sprout,limit,hue);
    }
  }
  function choose(i) {
    if(!children[i])return;
    keep();rule=children[i].slice();level=Math.min(99999,level+1);grow(true);
  }
  const lastStep=()=>compared?Math.max(parent.max,crystal.max):crystal.max;
  function clock(){
    const max=lastStep();
    $('run').querySelector('use').setAttribute('href',running?'#pause':tick>=max?'#circle':'#play');
    $('run').setAttribute('aria-label',running?'Pause growth':tick>=max?'Replay growth':'Continue growth');
    $('step').textContent=String(tick).padStart(3,'0');
    $('time').value=tick;
    $('time').style.setProperty('--pct',(100*tick/max)+'%');
    const count=crystal.steps[Math.min(tick,crystal.max)];
    $('cells').textContent=count.toLocaleString('en-US');
    $('cells').nextSibling.textContent=count===1?' cell ':' cells ';
  }
  function draw(time){
    tick=Math.min(lastStep(),Math.max(0,Math.round(time)));
    if(compared){
      const {gained,lost}=plate.difference(parent.when,tick);
      $('gained').textContent=gained+' gained';
      $('lost').textContent=lost+' lost';
    }else if(tick!==plate.phase) plate.update(tick);
    plate.draw(body,compared);clock();
  }
  function pause(){
    cancelAnimationFrame(film);running=false;clock();
  }
  function animate(begin) {
    cancelAnimationFrame(pending);cancelAnimationFrame(film);
    running=true;
    last=0;
    const from=Math.min(begin,lastStep());
    draw(from);
    const step=()=>{
      if(!running)return;
      const now=performance.now();
      last||=now; // The first frame can come late. Count from there.
      const next=from+Math.floor((now-last)/24);
      if(next>tick)draw(next);
      if(tick===lastStep()){pause();return;}
      film=requestAnimationFrame(step);
    };
    film=requestAnimationFrame(step);
  }
  function compare(on){
    compared=on && !!parent;
    $('compare').setAttribute('aria-pressed',compared);
    $('key').hidden=!compared;
    $('compare').lastChild.textContent=compared?'End comparison':'Compare with previous';
    $('time').max=lastStep();
    if(compared){
      let first=Infinity;
      for(let i=0;i<parent.when.length;i++){
        const a=parent.when[i],b=crystal.when[i];
        if(a!==b)first=Math.min(first,a<0?b:b<0?a:Math.min(a,b));
      }
      $('fork').disabled=!Number.isFinite(first);
      $('fork').textContent=Number.isFinite(first)?'First difference':'Same at every step';
      $('fork').onclick=()=>{cancelAnimationFrame(pending);pause();draw(first);};
    }
  }
  function grow(play,announce=true) {
    cancelAnimationFrame(film);cancelAnimationFrame(pending);
    running=false;
    // A change of stain leaves nothing to compare.
    const old=specimens.findLast(s=>[s.rule,s.seeds].join()!==[rule,seeds].join());
    changes=[];
    if(old && level===old.level+1){
      rows.forEach(([name],i)=>rule.forEach((bits,j)=>{
        if(((bits^old.rule[j])>>i)&1)changes.push({index:12*i+j,text:name+' '+(j+1)+((bits>>i)&1?' on':' off')});
      }));
    }
    $('brief').textContent=changes.length?
      'From '+label(old.rule)+' · '+changes.slice(0,3).map(c=>c.text).join(', ')+(changes.length>3?' and '+(changes.length-3)+' more':'')+'. See Edit rule for the outlined switches.':originalBrief;
    // The offspring thumbnails reuse sprout, so keep a copy of the birth times.
    parent=null;
    if(old){
      sprout.grow(old.rule,limit,old.seeds);
      parent={when:sprout.when.slice(),max:sprout.max};
      const seedsBefore=old.seeds.length+(old.seeds.length===1?' seed':' seeds');
      $('baseline').textContent='vs '+label(old.rule)+' · '+seedsBefore;
    }
    $('compare').hidden=!parent;
    crystal.grow(rule,limit,seeds);
    plate.use(crystal,hue);compare(false);
    $('generation').textContent=String(level).padStart(2,'0');
    glass.querySelectorAll('.mark').forEach(dot=>dot.remove());
    for (const seed of seeds.slice(1)) {
      const [x,y]=coords(seed);
      const marker=document.createElement('span');
      marker.className='mark';marker.setAttribute('aria-hidden','true');
      marker.style.left=(50+(x*.8660254+y*.5)*100/(2.12*limit))+'%';
      marker.style.top=(50+(y*.8660254-x*.5)*100/(2.12*limit))+'%';
      glass.appendChild(marker);
    }
    $('seeds').textContent=seeds.length+(seeds.length===1?' seed':' seeds');
    const title=label(rule);
    $('name').replaceChildren(title.split(' ')[0]+' ',document.createElement('br'),title.split(' ')[1]);
    $('sig').textContent=geneString(rule).match(/.{4}/g).join(' ');
    $('undoBtn').disabled=!specimens.length;
    stains.forEach((b,i)=>b.setAttribute('aria-pressed',i===hue));
    if(play&&!reduced.matches&&crystal.max>1) animate(0);
    else draw(crystal.max);
    if(announce)$('status').textContent=title+', generation '+level+', '+crystal.total+(crystal.total===1?' mature cell.':' mature cells.');
    generate();
  }
  function sow(x,y,reach=7) {
    const cos=.8660254037844386;
    const cell=get(cos*x-.5*y,x*.5+cos*y);
    const center=coords(cell);
    if(Math.hypot(...center)>limit){hint('Sow inside the ring');return;}
    let near=0;
    seeds.forEach((i,k)=>{
      const p=coords(i),far=Math.hypot(p[0]-center[0],p[1]-center[1]);
      if(k>0&&far<reach){near=k;reach=far;}
    });
    if(near>=1) {keep();seeds.splice(near,1);hint('Seed removed');}
    else if(cell===start){compare(false);animate(0);return;}
    else if(seeds.length>=12) {hint('Twelve seeds · tap a seed to lift it');return;}
    else {keep();seeds.push(cell);hint('Seed planted');}
    grow(true);
  }
  function hint(msg){
    clearTimeout(timer);
    $('hint').textContent=msg;$('hint').hidden=false;
    timer=setTimeout(()=>$('hint').hidden=true,1550);
  }
  function scale(){
    const dpr=Math.min(devicePixelRatio||1,2);
    const width=glass.getBoundingClientRect().width;
    const w=Math.min(1800,Math.round(dpr*width));
    if(w<8)return;
    body.width=body.height=w;
    const frame=$('reticle');frame.width=frame.height=w;
    const c=frame.getContext('2d');
    c.translate(w/2,w/2); c.scale(w/1000,w/1000);
    c.lineWidth=1.25;
    for(const radius of [110,230,355,471,493]){
      c.beginPath();c.strokeStyle=radius<460?'#b0d7bd18':'#b7f0a831';
      if(radius<460)c.setLineDash([2,8]);else c.setLineDash([]);
      c.arc(0,0,radius,0,Math.PI*2);c.stroke();
    }
    for(let i=0;i<180;i++){
      c.rotate(Math.PI/90);c.strokeStyle=i%15===14?'#d9f4c9a3':'#b6e0aa45';
      c.beginPath();c.moveTo(0,492);c.lineTo(0,i%15===14?471:i%5===4?479:485);c.stroke();
    }
    const rand=Garden.random(905);
    for(let i=0;i<460;i++){
      const a=rand()*2*Math.PI,r=rand()**.5*467;
      c.fillStyle=i%6===0?'#d5ffa863':'#d2fa7028';
      c.beginPath();c.arc(r*Math.sin(a),r*Math.cos(a),rand()*1.5+.3,0,2*Math.PI);c.fill();
    }
    if(compared||plate.phase>=0) plate.draw(body,compared);
  }
  $('undoBtn').onclick=()=>{
    const item=specimens.pop();
    if(!item)return;
    ({rule,hue,level,seeds,strain}=item);grow(false);
  };
  $('new').onclick=()=>{
    keep();
    const old=geneString(rule);
    do{
      strain++;
      rule=strain<originals.length?derive(originals[strain]):derive(1+toss(1e7));
    }while(geneString(rule)===old);
    level=0;seeds=[start];hue=(hue+1)%4;
    grow(true);
  };
  $('reshuffle').onclick=()=>{generate();hint('Three more possibilities');};
  offspring.forEach((b,i)=>b.onclick=()=>choose(i));
  $('compare').onclick=()=>{
    cancelAnimationFrame(pending);pause();
    compare(!compared);
    draw(tick);
    if(compared)document.querySelector('.scope').scrollIntoView({block:'nearest'});
  };
  stains.forEach((b,i)=>b.onclick=()=>{
    if(i===hue)return;
    pause();keep();hue=i;
    $('undoBtn').disabled=false;
    stains.forEach((e,k)=>e.setAttribute('aria-pressed',k===i));
    plate.use(crystal,hue);draw(tick);
    children.forEach((r,k)=>Ink.preview(offspring[k].querySelector('canvas'),sprout.grow(r,limit,seeds),limit,hue));
  });
  $('time').oninput=e=>{
    const t=e.target.valueAsNumber;
    running=false;cancelAnimationFrame(film);cancelAnimationFrame(pending);
    pending=requestAnimationFrame(()=>draw(t));
  };
  $('run').onclick=()=>{if(running)pause();else animate(tick===lastStep()?0:tick);};
  body.onclick=e=>{
    if(e.detail===0)return;
    const a=body.getBoundingClientRect();
    // Lifting a seed takes a tap within 12 pixels, even on a small glass.
    sow(((e.clientX-a.x)/a.width-.5)*limit*2.12,((e.clientY-a.y)/a.height-.5)*limit*2.12,Math.max(7,12*limit*2.12/a.width));
  };
  function aim(){
    $('target').hidden=false;
    $('target').style.left=50+100*mark[0]/(limit*2.12)+'%';
    $('target').style.top=50+100*mark[1]/(limit*2.12)+'%';
  }
  body.onfocus=()=>{if(body.matches(':focus-visible'))aim();};
  body.onblur=()=>$('target').hidden=true;
  body.onkeydown=e=>{
    if(e.key==='Enter'){aim();sow(...mark);return;}
    const dirs={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowRight:[1,0],ArrowLeft:[-1,0]};
    if(!dirs[e.key])return;
    e.preventDefault();
    const p=mark.map((v,k)=>v+dirs[e.key][k]*(e.shiftKey?1:8));
    if(Math.hypot(...p)<limit)mark=p;
    aim();
  };
  const rows=[
    ['Straight','A single neighbour carries a straight stem or the seed sends its first shoots.'],
    ['Left','A single neighbour lies one turn to the left of the incoming stem.'],
    ['Right','A single neighbour lies one turn to the right of the incoming stem.'],
    ['Pair','Two neighbours share an edge. One is older than the other.'],
    ['Gap','Two occupied neighbours are separated by an empty place.'],
    ['Cluster','Three neighbours are occupied, including a pair that touch.'],
    ['Crowd','All other patterns, such as four neighbours, or three in alternating positions.'],
    ['Twins','Two adjacent neighbours arrived together on the previous beat.']
  ];
  function trial() {
    switches.forEach((b,i)=>{
      b.setAttribute('aria-pressed',Boolean((draft[i%12]>>(i/12|0))&1));
      b.classList.toggle('inherited',changes.some(c=>c.index===i));
    });
    sprout.grow(draft,limit,seeds);
    const stopped=sprout.steps.at(-1)===sprout.steps.at(-2);
    const zoom=stopped && sprout.total<120;
    Ink.preview($('trial'),sprout,limit,hue,zoom);
    $('stopped').textContent=stopped?'No new cells on beat '+sprout.max+'. Only new cells can start the next beat.':'';
    $('count').textContent=sprout.total.toLocaleString('en-US')+(sprout.total===1?' cell':' cells');
    $('plant').disabled=geneString(rule)===geneString(draft);
  }
  const matrix=$('matrix');
  matrix.appendChild(document.createElement('span'));
  for(let i=1;i<=12;i++){
    const t=document.createElement('span');t.textContent=i;matrix.appendChild(t);
  }
  rows.forEach(([title,desc],k)=>{
    const tag=document.createElement('span');tag.textContent=title;tag.className='title';matrix.appendChild(tag);
    // Arrow navigation through the switches reads the same help without eight extra tab stops.
    tag.tabIndex=-1;tag.setAttribute('role','button');
    tag.onclick=()=>{$('detail').textContent=desc;};
    tag.onkeydown=e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();tag.click();}
    };
    for(let j=0;j<12;j++){
      const b=document.createElement('button');
      b.setAttribute('aria-label',title+' on beat '+(j+1));b.title=desc;b.setAttribute('aria-describedby','detail');
      b.onfocus=b.onmouseenter=()=>$('detail').textContent=desc;
      b.onclick=()=>{draft[j]^=1<<k;trial();};
      matrix.appendChild(b);
    }
  });
  const switches=[...matrix.querySelectorAll('button')];
  let selected=0;
  switches.forEach((button,i)=>{
    button.tabIndex=i===0?0:-1;
    button.addEventListener('focus',()=>{
      switches[selected].tabIndex=-1;
      selected=i;
      button.tabIndex=0;
    });
    button.addEventListener('keydown',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      const row=Math.floor(i/12), col=i%12;
      const next={
        ArrowUp:(row+7)%8*12+col, ArrowDown:(row+1)%8*12+col,
        ArrowLeft:row*12+(col+11)%12, ArrowRight:row*12+(col+1)%12,
        Home:row*12,End:row*12+11
      }[e.key];
      if(next===undefined)return;
      e.preventDefault();
      switches[next].focus();
    });
  });
  $('guide').onclick=()=>$('notes').showModal();
  $('edit').onclick=()=>{pause();draft=rule.slice();trial();$('genes').showModal();};
  $('restore').onclick=()=>{draft=rule.slice();trial();};
  $('plant').onclick=()=>{
    keep();level=Math.min(99999,level+1);rule=draft.slice();$('genes').close();grow(true);
  };
  $('save').onclick=()=>{
    pause();$('saveTitle').textContent=label(rule);
    $('url').value=location.href.split('#')[0]+'#'+encode();$('message').textContent='';
    $('saveBox').showModal();
  };
  $('url').onclick=()=>$('url').select();
  $('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText($('url').value);$('message').textContent='Specimen link copied.';}
    catch{$('url').select();$('message').textContent='Copy the selected link.';}
  };
  $('print').onclick=()=>{
    const page=Ink.canvas(2400);
    const at=tick;
    plate.update(crystal.max);plate.draw(page,false,true);plate.update(at);
    const title=label(rule).toLowerCase().replaceAll(' ','-');
    page.toBlob(blob=>{
      if(!blob){$('message').textContent='Could not encode this image.';return;}
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='aftergrowth-'+title+'.png';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      $('message').textContent='Full-grown specimen · 2,400 × 2,400 pixels';
    });
  };
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]'))return;
    if(e.metaKey||e.ctrlKey){
      if(e.key.toLowerCase()==='z'){e.preventDefault();$('undoBtn').click();}
      return;
    }
    if(e.key===' '&&!e.target.closest('a,button,input:not([type=range])')){e.preventDefault();$('run').click();}
    if(/^[1-3]$/.test(e.key)) choose(+e.key-1);
  });
  // A clicked button would keep the focus and take the next Space for itself.
  // This runs first, so a dialog does not hand the focus back to its button either.
  document.addEventListener('click',e=>{
    if(e.detail&&!document.querySelector('dialog[open]'))e.target.closest('button')?.blur();
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)pause();});
  addEventListener('hashchange',()=>{
    const old=historyEntry();
    if(location.hash){
      if(!decode())return;
    }else{
      rule=derive(originals[0]);seeds=[start];hue=0;level=0;
    }
    strain=0;
    document.querySelector('dialog[open]')?.close();
    keep(old);
    grow(false);
  });
  decode();scale();grow(false,false);
  new ResizeObserver(scale).observe(glass);
})();
