// The score and the drawing share a coordinate system. Every chamber is
// parameterised by the angle along the coil t, and depth from its seam v.
'use strict';
window.Nautilus = (() => {
  const TAU = Math.PI * 2, { sin, cos, exp, PI, atan2, hypot, log } = Math;
  const ink = '#102f43', red = '#d14d2e', cream = '#fbefd0';
  const bound = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const mod = (x, n) => (x % n + n) % n;
  const rng = (start) => {
    let s = start;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  };
  function drawLine(c, color, width, points) {
    c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function disc(c, color, x, y, r, outline = 0) {
    c.beginPath();
    c.arc(x,y,r,0,TAU);
    if (outline) {
      c.strokeStyle = color;
      c.lineWidth = outline;
      c.stroke();
    } else {
      c.fillStyle = color;
      c.fill();
    }
  }

  function texture() {
    const image = document.createElement('canvas');
    image.width = image.height = 360;
    const c = image.getContext('2d'), grain = c.createImageData(360,360);
    const rnd = rng(87103);
    for (let i=0;i<grain.data.length;i+=4) {
      const v = 60 + 195 * (1-(rnd()*rnd()));
      grain.data[i] = v; grain.data[i+1] = v-4; grain.data[i+2] = v-10; grain.data[i+3] = 255;
    }
    c.putImageData(grain,0,0);
    for (let i=0;i<280;i++) {
      let x = rnd()*360, y = rnd()*360;
      drawLine(c,'#65472b62',.68,[[x,y],[x+rnd()*6-3,y+rnd()*3-1.5]]);
    }
    document.querySelector('.grain').style.backgroundImage = 'url(' + image.toDataURL() + ')';
  }

  function seabird(c,x,y,w,tilt) {
    c.save();
    c.translate(x,y); c.rotate(tilt); c.scale(w,w);
    c.fillStyle=ink;
    c.beginPath();
    c.moveTo(-.54,-.21);
    c.bezierCurveTo(-.3,-.23,-.18,-.13,-.018,-.028);
    c.bezierCurveTo(.11,-.18,.247,-.245,.48,-.2);
    c.bezierCurveTo(.2,-.183,.15,-.105,.02,.042);
    c.lineTo(-.037,.042);
    c.quadraticCurveTo(-.34,-.21,-.54,-.21);
    c.fill();
    c.restore();
  }
  function drawSea(canvas) {
    const {width:w, height:h} = canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w*scale); canvas.height = Math.round(h*scale);
    const c = canvas.getContext('2d');
    c.scale(scale,scale);
    const rnd = rng(503);
    c.lineJoin = 'round';
    const mobile=w<850, bend = mobile?1.75:1;
    const cut = (x,d) => {
      let t=(x/w);
      return h*(.385 + .64*d + .049*sin(17*t/bend + d*2.8-.89) + .064*cos(9*t/bend - d*7) +
        .021*sin(30*t/bend + 12*d + 1.3) - .165*Math.pow(Math.abs(t*2-1),4) +
        .01*sin(.18*x + d*34) + .006*cos(.41*x - d*26));
    };
    const xboat=w*(mobile?.32:.52), yboat=cut(xboat,.103);
    const boatSize = Math.min(h/1.95,90);
    // A cutter on the horizon.
    c.save(); c.translate(xboat,yboat); c.scale(boatSize/100,boatSize/100); c.rotate(-.065);
    c.fillStyle=ink;
    c.beginPath(); c.moveTo(-42,-8);
    c.quadraticCurveTo(-2,-2,36,-10);
    c.lineTo(20,5); c.lineTo(-27,5); c.fill();
    drawLine(c,ink,1.75,[[-9,-6],[-6,-83]]);
    drawLine(c,ink,1,[[-35,-6],[-6,-80],[40,-7]]);
    c.fillStyle=red;
    c.beginPath(); c.moveTo(-4,-76); c.lineTo(-6,-10); c.lineTo(28,-13); c.quadraticCurveTo(3,-49,-4,-76); c.fill();
    c.fillStyle=cream;
    c.beginPath(); c.moveTo(-11,-63); c.lineTo(-14,-12); c.lineTo(-31,-14); c.closePath(); c.fill();
    c.strokeStyle=ink; c.lineWidth=1; c.stroke();
    c.fillStyle=ink;
    c.beginPath(); c.moveTo(-6,-83); c.lineTo(-24,-79); c.lineTo(-6,-76); c.fill();
    c.restore();
    seabird(c,xboat-boatSize*.94,yboat-boatSize*.63,boatSize*.27,-.32);
    seabird(c,xboat-boatSize*1.45,yboat-boatSize*.4,boatSize*.18,.15);
    seabird(c,xboat-boatSize*1.19,yboat-boatSize*.3,boatSize*.20,-.15);
    const palette=['#668783','#2d6e76','#1f5868','#18485a','#163f53','#0f3247'];
    for (let layer=0;layer<6;layer++) {
      const d=layer*.16;
      const level = (x,depth) => cut(x,d+depth*.16) + (layer===0?0:4)*sin(.033*x+4*depth+layer*4.33);
      c.beginPath(); c.moveTo(-1,h);
      for (let x=-1;x<=w+3;x+=2) c.lineTo(x,level(x,0)+rnd());
      c.lineTo(w+3,h); c.closePath();
      c.fillStyle=palette[layer]; c.fill();
      c.lineWidth=1.1 + rnd()*.9; c.strokeStyle=cream; c.stroke();
      for (let j=0;j<7;j++) {
        const y=(j+1)/9;
        let x=-3;
        while (x<w) {
          const end=x+rnd()*135+10, opacity=.15+rnd()*(.81-j*.079);
          c.beginPath();
          for (;x<=end;x+=2) c.lineTo(x,level(x,y)+1.3*sin(.21*x+2*j+layer)+rnd()*1.32);
          c.strokeStyle='rgba(254,243,217,'+opacity+')';
          c.lineWidth=.24 + rnd()*.72;
          c.stroke();
          x+=rnd()*18;
        }
      }
      for (let i=0;i<w/4;i++) {
        const x=rnd()*w;
        disc(c,'#faefd1c0',x,level(x,0)+rnd()*4-2,.1+rnd()*.83);
      }
    }
  }

  const A=.151, START=.85;
  const coil = (t,v) => [
    exp(-A*(t + TAU*(1-v))),
    START - t + .314*sin(PI*v)-.048*sin(TAU*v)
  ];
  const S=496, X=401, Y=463;
  const point = (t,v) => {
    const [r,a]=coil(t,v);
    return [X+S*r*cos(a),Y+S*r*sin(a)];
  };
  const arcAt = (t,v) => {
    const [r]=coil(t,v);
    return S*r;
  };
  const edges=[0,.34,.69,1.045,1.41,1.79,2.175,2.575,2.99,3.415,3.855,4.31,4.78,5.27,5.78,6.31,6.86,7.43,8.02];
  for (let i=1;i<50;i++) edges.push(edges[18]+i*.588);
  const boundary = (p) => {
    const base=Math.floor(p);
    return edges[base]+(p-base)*(edges[base+1]-edges[base]);
  };
  const inShell = (x,y) => {
    x-=X; y-=Y;
    const L=-log(hypot(x,y)/S)/A;
    if (!Number.isFinite(L)) return {note:17,v:.45};
    const delta=mod(atan2(y,x)-START+L,TAU);
    let lo=0,hi=1;
    for (let i=0;i<16;i++) {
      const v=.5*(lo+hi);
      if (TAU*(1-v)+.314*sin(PI*v)-.048*sin(TAU*v)>delta) lo=v;
      else hi=v;
    }
    const v=(lo+hi)/2, t=L-TAU*(1-v);
    if (t<0) {
      // Give the outside lip a few pixels of tolerance on a small screen.
      if (t >= -.032) return {note:0,v};
      if (t < -TAU || v>.04) return null;
      const note = edges.findIndex(a=>a>t+TAU)-1;
      return {note:Math.max(0,note),v:1};
    }
    const n=t>=edges[18]?17:edges.findIndex(e=>e>t)-1;
    return {note:n,v};
  };
  const radial = (c,t,start=0,end=1,steps=42) => {
    for (let z=0;z<=steps;z++) c.lineTo(...point(t,start+(end-start)*(z/steps)));
  };
  const tangent = (c,t0,t1,v,steps=18) => {
    for (let z=0;z<=steps;z++) c.lineTo(...point(t0+(t1-t0)*(z/steps),v));
  };
  function cell(c,t0,t1) {
    c.beginPath(); radial(c,t0); tangent(c,t0,t1,1);
    radial(c,t1,1,0); tangent(c,t1,t0,0); c.closePath();
  }

  const washes=[
    ['#0f2b40','#295669','#6a8a8b','#f8eccd','#123449'],
    ['#0b444c','#157577','#74aca0','#f9efcf','#143f46'],
    ['#932e23','#d15736','#e8a469','#f8e5bc','#802c20'],
    ['#122f42','#17616d','#619294','#f7e3b4','#153947']
  ];
  function plate(c) {
    const rnd=rng(37091);
    const P=1000;
    c.clearRect(0,0,P,P);
    c.lineCap='round'; c.lineJoin='round';
    // Sun, rays and registration marks are printed behind the coil.
    const sun=[723,292], sr=175;
    c.save();
    disc(c,red,...sun,sr);
    c.clip();
    for (let j=0;j<150;j++) {
      const y=117+j*2.37;
      drawLine(c,'#ffdda344',.4+rnd()*.5,[[533,y],[920,y+rnd()*3]]);
      for (let k=0;k<15;k++) disc(c,'#f6dfab85',544+rnd()*370,y+rnd()*2,.3+rnd()*.7);
    }
    c.restore();
    disc(c,red,...sun,sr+6,1.25);
    for (let k=0;k<90;k++) {
      let a=k*TAU/93;
      drawLine(c,'#b9422699',.8,[[sun[0]+cos(a)*(sr+13),sun[1]+sin(a)*(sr+13)],
        [sun[0]+cos(a)*(sr+21+(k%3?0:11)),sun[1]+sin(a)*(sr+21+(k%3?0:11))]]);
    }
    for (const r of [416,443,464]) {
      c.setLineDash(r===443?[1.5,6]:[]);
      disc(c,'#1b414d80',500,500,r,r===464?.85:1.2); c.setLineDash([]);
    }
    for(let j=0;j<180;j++) {
      const a=TAU*j/180;
      const r=j%15===0?488:j%5===0?479:470;
      drawLine(c,'#21464fbb',j%5===0?1.15:.9,[[500+cos(a)*464,500+sin(a)*464],[500+cos(a)*r,500+sin(a)*r]]);
    }
    for(const [x,y,s] of [[180,173,26],[142,220,9],[153,149,8],[829,816,21],[860,780,10],[842,786,5],[344,46,8]]) {
      c.fillStyle=ink;
      c.beginPath(); c.moveTo(x,y-s);
      for (const [dx,dy] of [[s*.63,0],[0,s],[-s*.63,0],[0,-s]]) {
        c.quadraticCurveTo(x,y,x+dx,y+dy);
      }
      c.fill();
    }
    // Main, septate body. Individual fibres are sampled along the true
    // curved surfaces rather than clipped out of a rectangular line grid.
    for(let n=edges.length-2;n>=0;n--) {
      const direction=n<18?Math.floor(n/6):3;
      const t0=edges[n], t1=edges[n+1], span=t1-t0;
      const width=arcAt(t0,1);
      const [deep,base,mid,light,edge]=washes[direction];
      const inside=point(t0+span*.5,.05),outside=point(t0+span*.5,.95);
      const grad=c.createLinearGradient(...inside,...outside);
      grad.addColorStop(0,deep);
      grad.addColorStop(.16,base);
      grad.addColorStop(.54,mid);
      grad.addColorStop(.78,light);
      grad.addColorStop(1,base);
      cell(c,t0,t1); c.fillStyle=grad; c.fill();
      c.strokeStyle=deep; c.lineWidth=1.75; c.stroke();
      const fibres=Math.max(5,Math.floor(width*span/2.72));
      c.save(); c.clip();
      for (let i=0;i<fibres;i++) {
        const f=(i+rnd()*.64)/fibres, t=t0+span*f;
        c.beginPath(); radial(c,t,0,1,32);
        c.strokeStyle=f<.12?light:edge;
        c.globalAlpha=.26+rnd()*.4;
        c.lineWidth=.65+rnd()*.77;
        c.stroke();
        const shadow=Math.max(0,Math.pow(Math.abs(f*2-1),1.55)-.01);
        c.beginPath(); radial(c,t,.01,.22+.65*shadow+rnd()*.14,24);
        c.strokeStyle=deep;
        c.globalAlpha=.7+(.3*rnd()); c.lineWidth=1.1+1.9*shadow;
        c.stroke();
        c.beginPath(); radial(c,t,1,.94-.12*shadow-.14*rnd(),10);
        c.strokeStyle=deep; c.lineWidth=1.28; c.stroke();
        c.beginPath();
        radial(c,t,.48+rnd()*.22,.93-rnd()*.17,12);
        c.strokeStyle=light;
        c.lineWidth=1.13;
        c.globalAlpha=.8-rnd()*.5;
        c.stroke();
      }
      c.globalAlpha=1;
      const rings=Math.floor(width*.26);
      for(let i=0;i<rings;i++) {
        const v=i/rings+.0012*rnd(), reach=rnd();
        c.beginPath();
        tangent(c,t0,t0+span*(.03+.17*reach),v,6);
        c.strokeStyle=deep; c.lineWidth=.48+rnd()*.4; c.stroke();
        c.beginPath();
        tangent(c,t1-span*(.06+.24*reach),t1,v,6);
        c.strokeStyle='#ffedc2b5'; c.lineWidth=.52+rnd()*.7; c.stroke();
      }
      for(let i=0;i<width*.65;i++) {
        const v=rnd(),t=t0+rnd()*span;
        disc(c,rnd()<.5?'#f7e6b8a6':'#0d2c3d5a',...point(t,v),.25+rnd()*.85);
      }
      for(const [v,thick,col] of [[.017,2.6,deep],[.042,1.8,light],[.934,1.5,light],[.96,2.1,deep],[.983,1.9,light]]) {
        c.beginPath(); tangent(c,t0,t1,v); c.strokeStyle=col; c.lineWidth=thick;
        c.stroke();
      }
      c.restore();
      const seam=Math.max(.7,Math.min(4.25,width/90));
      c.beginPath(); radial(c,t0); c.strokeStyle=ink; c.lineWidth=seam*2.6; c.stroke();
      c.strokeStyle=light; c.lineWidth=seam*1.42; c.stroke();
      c.strokeStyle=edge; c.lineWidth=seam*.43; c.stroke();
      if(n<18) {
        const t=boundary(n+.48);
        c.beginPath(); radial(c,t,.08,.94);
        c.lineWidth=5.3; c.strokeStyle=edge; c.stroke();
        c.lineWidth=2.4; c.strokeStyle='#ffe2a1'; c.stroke();
        for (const v of [.08,.94]) {
          const [x,y]=point(t,v);
          const peg=Math.max(4.2,Math.min(8.6,width/50));
          disc(c,ink,x,y,peg+1.75); disc(c,cream,x,y,peg);
          disc(c,base,x,y,peg*.62); disc(c,'#fff2ba',x-peg*.21,y-peg*.25,peg*.22);
        }
      }
    }
    disc(c,ink,X,Y,5);
    disc(c,cream,X,Y,2.5);
    c.beginPath(); tangent(c,0,TAU,1,220); c.lineWidth=4; c.strokeStyle=ink; c.stroke();
    c.beginPath(); tangent(c,0,TAU,1.013,220); c.lineWidth=1.3; c.strokeStyle=ink; c.stroke();
    for(let j=0;j<540;j++) {
      let t=TAU*j/540;
      drawLine(c,ink,.75,[point(t,1.002),point(t,1.014)]);
    }
  }
  class Harp {
    constructor() {
      this.shell=document.getElementById('shell');
      this.print=document.getElementById('print');
      this.tone=Array(18).fill(-10000);
      this.vibration=[];
      this.hover=-1;
      this.reduced=matchMedia('(prefers-reduced-motion: reduce)');
      this.pointer=document.getElementById('pitch');
      this.halo=null;
      this.clock=0;
      this.loop=this.loop.bind(this);
      this.resize();
      texture();
      new ResizeObserver(() => this.resize()).observe(this.shell);
      new ResizeObserver(() => drawSea(document.getElementById('water'))).observe(document.getElementById('water'));
    }
    resize() {
      const rect=this.shell.getBoundingClientRect();
      const size=Math.min(2300,Math.round(rect.width*Math.max(1.6,window.devicePixelRatio||1)));
      if (size===this.size || !size) return;
      this.size=size;
      this.shell.width=this.shell.height=this.print.width=this.print.height=size;
      const c=this.print.getContext('2d');
      c.scale(size/1000,size/1000);
      plate(c);
      this.ctx=this.shell.getContext('2d');
      this.ctx.scale(size/1000,size/1000);
      this.wake();
    }
    locate(x,y,r=this.shell.getBoundingClientRect()) {
      return inShell((x-r.left)*1000/r.width,(y-r.top)*1000/r.height);
    }
    still() {
      this.tone.fill(-10000);
      this.vibration.length=0;
      this.halo=null;
      this.wake();
    }
    light(note, strength=1) {
      const now=performance.now();
      this.tone[note]=now;
      if(!this.reduced.matches) {
        const [x,y]=point(boundary(note+.48),.94);
        this.vibration.push({x,y,now,strength});
      }
      this.wake();
    }
    harmonics(pair) {
      this.halo=pair?{pair,now:performance.now()}:null;
      this.wake();
    }
    focus(note,label) {
      if (this.hover===note) return;
      this.hover=note;
      this.pointer.hidden=note<0;
      this.shell.classList.toggle('hover',note>=0);
      if(note>=0) {
        const [x,y]=point(boundary(note+.48),.78);
        this.pointer.style.left=x/10+'%'; this.pointer.style.top=y/10+'%';
        this.pointer.textContent=label;
      }
      this.wake();
    }
    wake() {
      if(!this.frame) this.frame=requestAnimationFrame(this.loop);
    }
    loop(now) {
      this.frame=0;
      const c=this.ctx;
      c.clearRect(0,0,1000,1000); c.lineCap='round';
      let live=false;
      for (let n=0;n<18;n++) {
        const age=Math.max(0,now-this.tone[n]);
        const hover=n===this.hover;
        if(age>1400&&!hover) continue;
        let energy=age>1400?0:exp(-age/410);
        live=live || energy>0;
        const t=boundary(n+.48), start=edges[n], end=edges[n+1];
        cell(c,start,end);
        c.fillStyle='rgba(255,213,100,'+(hover?.17+.41*energy:.58*energy)+')'; c.fill();
        c.beginPath();
        for(let j=0;j<=35;j++) {
          const k=j/35, v=.08+.86*k;
          const vib=this.reduced.matches?0:.036*sin(age*.073)*energy*sin(k*PI);
          c.lineTo(...point(t+vib,v));
        }
        c.lineWidth=4+energy*3; c.strokeStyle=n<12?red:ink; c.stroke();
        c.lineWidth=1.8+energy*2.5; c.strokeStyle='#fff6ba'; c.stroke();
      }
      this.vibration=this.vibration.filter(p=>now-p.now<1200);
      for(const p of this.vibration) {
        const t=Math.max(0,(now-p.now)/1200);
        const r=6+(1-(1-t)**2)*58*p.strength;
        c.globalAlpha=(1-t)**1.6;
        disc(c,'#fff3c4',p.x,p.y,r,3.8);
        disc(c,ink,p.x,p.y,r+2,.9);
        disc(c,'#fff3c4',p.x,p.y,9.5*(1-t));
      }
      c.globalAlpha=1;
      if(this.halo) {
        const age=Math.max(0,now-this.halo.now);
        if(age<1550) {
          live=true;
          const {low,high}=this.halo.pair;
          c.globalAlpha=Math.min(1,(1550-age)/700);
          for(const note of [low,high]) {
            const [x,y]=point(boundary(note+.48),.94);
            const a=(X+x)/2+(Y-y)*.17, b=(Y+y)/2-(X-x)*.17;
            c.beginPath(); c.moveTo(x,y); c.quadraticCurveTo(a,b,X,Y);
            c.lineWidth=4.6; c.strokeStyle='#7c421889'; c.stroke();
            c.lineWidth=2.1; c.strokeStyle='#fff3b9'; c.stroke();
            const k=this.reduced.matches?.3:Math.min(1,age/530), l=1-k;
            disc(c,'#fff6bb',l*l*x+2*l*k*a+k*k*X,l*l*y+2*l*k*b+k*k*Y,7);
          }
          c.globalAlpha=1;
        } else this.halo=null;
      }
      // The three satellites read the actual audio clock.
      const count=this.clock;
      [11,7,5].forEach((period,i)=>{
        const a=TAU*count/period-PI/2, radius=[416,443,464][i];
        const x=500+radius*cos(a), y=500+radius*sin(a);
        disc(c,cream,x,y,11);
        disc(c,ink,x,y,11,1.6);
        disc(c,[ink,'#147676',red][i],x,y,7.8);
        disc(c,cream,x-2,y-2,2.1);
      });
      if(live||this.vibration.length) this.wake();
    }
  }
  return {Harp};
})();
