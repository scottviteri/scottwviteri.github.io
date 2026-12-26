// Paint each landscape only on resize. Bird silhouettes, wind strokes and calls are live.
(() => {
  'use strict';
  const {cos,sin,abs,pow,PI}=Math;
  const TAU=2*PI;
  const day=['#efe2be','#dfc6aa','#b0b4a6','#809b9a','#568389','#356271','#194459','#0d3042'];
  const night=['#ae8ca4','#83759d','#676994','#4d5682','#303e64','#252d50','#191f3a','#121429'];
  const lerp=(a,b,t)=>a+t*(b-a);
  function noise1(rand){
    const d=Array.from({length:4096},()=>rand()-.5);
    const one=x=>{
      const i=Math.floor(x), f=x-i;
      return lerp(d[i&4095],d[(i+1)&4095],f*f*(3-2*f));
    };
    return (x,steps=6)=>{
      let y=0,s=1;
      for(let i=0;i<steps;i++){y+=s*one(x);x=2.07*x+13.17;s*=.56;}
      return y;
    };
  }
  const circle=(c,x,y,r)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.fill();};
  function paint(canvas,dark) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const d=Math.min(2,window.devicePixelRatio||1,2600/w,2250/h);
    if(!w||!h)return null;
    canvas.width=w*d;canvas.height=h*d;
    const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
    c.setTransform(d,0,0,d,0,0);
    const k=Math.min(w,h*1.45), small=w<630||h<485;
    const rand=Flight.random(dark?912409:2136), noise=noise1(rand);
    const colors=dark?night:day;
    const sunX=w*(small?.705:.733),sunY=h*(small?.442:.43),sunR=Math.max(25,Math.min(h*.132,w*.113));
    const horizon=h*.78;
    const grad=(top,bottom,colors)=>{
      const g=c.createLinearGradient(0,top,0,bottom);
      colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));return g;
    };
    c.fillStyle=grad(0,horizon,dark?['#0f1534','#232656','#624e85','#b07e9e','#e4aba1']:['#9ac8d0','#c5dad1','#f3e6c9','#ffdaac','#ffb280']);
    c.fillRect(0,0,w,h);
    const glow=c.createRadialGradient(sunX,sunY,sunR*.83,sunX,sunY,sunR*3.54);
    glow.addColorStop(0,dark?'#ffdcbe28':'#ffe8ac94');
    glow.addColorStop(1,'#ffe2b900');
    c.fillStyle=glow;c.fillRect(0,0,w,h);
    if(dark){
      // A thin milky way and a few stars large enough to diffract.
      for(let i=0;i<w*2.8;i++){
        const x=rand()*w, y=h*(i<w*1.5?rand()*.65:.53-.48*x/w+(rand()+rand()-1)*.233);
        const r=.2+rand()**6*1;
        c.fillStyle='rgba(255,243,214,'+(.1+rand()*.67)+')';
        circle(c,x,y,r);
        if(r>1.16){
          c.globalAlpha=.65;c.fillRect(x-.4,y-4,.8,8);c.fillRect(x-3,y-.35,6,.7);c.globalAlpha=1;
        }
      }
    }
    c.save();
    c.beginPath();
    c.arc(sunX,sunY,sunR,0,TAU);
    if(dark){
      c.clip();
      c.moveTo(sunX+sunR*1.43,sunY-.25*sunR);
      c.arc(sunX+.43*sunR,sunY-.25*sunR,sunR,0,TAU,true);
    }
    c.fillStyle=grad(sunY-sunR,sunY+sunR,dark?['#fff9d0','#ffe4b8']:['#ef7451','#ff9569','#ffad78']);
    c.fill('evenodd');c.restore();
    if(!dark){
      c.strokeStyle='#ffe3ae';c.lineWidth=.75;c.beginPath();c.arc(sunX,sunY,sunR+2.5,0,TAU);c.stroke();
    }
    // The irregular edge of a cloud is built out of many dry horizontal strokes.
    for(let i=0;i<23;i++){
      const x=rand()*w,y=h*(.17+.47*rand()), span=k*(.024+rand()**2*.26), thick=span*(.04+rand()*.075);
      const shift=1024*rand();
      for(let j=0;j<span*2.3;j++){
        const t=rand()*2-1, dx=span*t;
        const dy=thick*(noise(2*t+shift,4)*.44+(rand()**1.5-.83)*(1-t*t))+.027*dx;
        c.fillStyle=dark?'#efd0df0c':'#fff7e425';
        c.fillRect(x+dx,y+dy,(.05+rand()*.56)*span,.4+rand()*1.12);
      }
    }
    function pine(x,y,size,angle=0) {
      c.save();c.translate(x,y);c.rotate(angle);
      const wid=size*(.09+.061*rand());
      c.beginPath();c.moveTo(-size*.014,1);c.lineTo(0,-size);c.lineTo(size*.016,1);c.fill();
      for(const s of [-1,1]){
        c.beginPath();c.moveTo(0,-size);
        for(let j=0;j<12;j++){
          const t=(j+1)/14;
          const length=(.18+t)*wid*(.7+.5*rand());
          c.lineTo(s*length*.37,size*(t-1-.076));
          c.lineTo(s*length,size*(t-1+.088*rand()));
          c.lineTo(s*length*.48,size*(t-1+.046*rand()));
        }
        c.lineTo(0,-size*.19);c.fill();
      }
      c.restore();
    }
    for(let i=0;i<8;i++){
      const seed=400*rand(), dir=i%2?1:-1;
      const profile=x=>{
        const u=x/w, m=dir===1?u:1-u;
        const sh=.53+.035*i;
        const peak=.26*Math.pow(m,2.15);
        const far=(i<3?.056:.007)*sin(7.2*u+12.6*i);
        return h*Math.min(.792,sh+.089+far-peak*.50+(u-.6)**2*(-.17)+
          (i>3?.14*(1-m):0)+noise(seed+u*(2.8+i*.1),8)*(.18-.009*i));
      };
      const y=Array.from({length:w+1},(_,x)=>profile(x));
      c.beginPath();c.moveTo(0,horizon);
      for(let x=0;x<=w;x++)c.lineTo(x,y[x]);
      c.lineTo(w,horizon);c.closePath();
      const shade=grad(h*(.43+i*.026),horizon,[colors[i],i<6?colors[Math.max(0,i-2)]:colors[i]]);
      c.fillStyle=shade;c.fill();
      c.save();c.clip();
      // Groups of fine diagonal hatch marks pick out the slopes nearest the lake.
      for(let j=0;j<w*.85;j++){
        const x=Math.floor(rand()*w);
        const slope=y[Math.min(w,x+12)]-y[Math.max(0,x-12)];
        const length=h*(.015+.2*rand());
        c.strokeStyle=slope<0?(dark?'#0e12330e':'#0624380e'):(dark?'#ffecff0a':'#fff4c80f');
        c.lineWidth=rand()*1.3+.28;
        c.beginPath();c.moveTo(x,y[x]);
        for(let u=1;u<=6;u++)c.lineTo(x+length*u/6*(.36+slope/48)+rand()*3,y[x]+length*u/6);
        c.stroke();
      }
      c.restore();
      if(i>=4){
        c.fillStyle=shade;
        for(let x=0;x<w;x+=.8+rand()*1.8){
          const top=y[Math.floor(x)];
          if(top>=horizon)continue;
          pine(x,top+2,(.001+rand()*.004)*(i-2)*h,rand()*.1-.05);
        }
      }
    }
    // Still water. The displacements widen and the reflections break up near the shore.
    const bg=document.createElement('canvas');bg.width=canvas.width;bg.height=canvas.height;
    bg.getContext('2d').drawImage(canvas,0,0);
    c.fillStyle=grad(horizon,h,dark?['#aa859f','#534d77','#232646']:['#f1d8b1','#95b7b1','#34707c']);
    c.fillRect(0,horizon,w,h-horizon);
    for(let j=0;j<Math.ceil((h-horizon)*d);j++){
      const dep=j/d, y=horizon+dep, x=(rand()-.5)*(4+dep*.5);
      c.globalAlpha=.48+rand()*.22;
      c.drawImage(bg,0,Math.floor((horizon-dep*.78)*d),w*d,1,x,y,w,1.25/d);
    }
    c.globalAlpha=1;
    for(let j=0;j<.005*w*h;j++){
      const z=rand(), y=horizon+(h-horizon)*z;
      const x=rand()*w, distance=abs(x-sunX)/(sunR*(.56+z));
      c.fillStyle=distance<rand()?(dark?'#ffebb6a1':'#ffe7aeee'):rand()<.5?'#fffad532':'#112b4222';
      c.fillRect(x,y,rand()*w*(.009+.02*z),.36+rand()*.81);
    }
    // A very small sail lends scale to the pass.
    const sx=w*(dark?.61:.52),sy=h*.824, mast=Math.min(k*.026,h*.045);
    c.fillStyle=colors[7];
    c.beginPath();c.moveTo(sx-mast*.49,sy);c.lineTo(sx+mast*.45,sy);c.lineTo(sx+mast*.19,sy+mast*.115);c.lineTo(sx-mast*.30,sy+mast*.098);c.fill();
    c.fillRect(sx,sy-mast,.8,mast);
    c.fillStyle=dark?'#ffe2c6':'#fff6d6';
    c.beginPath();c.moveTo(sx-1,sy-mast);c.quadraticCurveTo(sx-mast*.35,sy-mast*.58,sx-mast*.41,sy-2);c.lineTo(sx-1,sy-2);c.fill();
    c.beginPath();c.moveTo(sx+1,sy-mast*.72);c.lineTo(sx+mast*.29,sy-2);c.lineTo(sx+1,sy-2);c.fill();
    c.fillStyle='#ffedbf9a';
    for(let j=0;j<13;j++)c.fillRect(sx-mast*rand()*.56,sy+2+rand()*mast*.75,rand()*mast*.65,.8);
    // The close, dark spurs bookend the painting.
    for(let i=0;i<2;i++) {
      c.fillStyle=colors[7];
      c.save();if(i){c.translate(w,0);c.scale(-1,1);}
      const tail=x=>h*(.72+.53*x/w+noise(x/k*4+i*6)*.051+.043*i);
      c.beginPath();c.moveTo(0,h);
      for(let x=0;x<w*.64;x++)c.lineTo(x,tail(x));
      c.lineTo(w*.64,h);c.fill();
      for(let x=0;x<w*.42;x+=2+rand()*6){
        pine(x,tail(x)+8,(.45-x/w)*k*(.02+.16*rand()),rand()*.14-.07);
      }
      for(const [x,z] of [[.04,.22],[.063,.133],[.116,.18],[.152,.12]])pine(x*w,tail(x*w)+4,z*k*(i?.58:.83),rand()*.11-.056);
      c.restore();
    }
    // Paper tooth is fixed in the landscape, so a paused sky stays completely still.
    const grain=c.getImageData(0,0,canvas.width,canvas.height), bytes=grain.data;
    for(let i=0;i<bytes.length;i+=4) {
      const v=(rand()+rand()-1)*(dark?10:15);
      bytes[i]+=v;bytes[i+1]+=v;bytes[i+2]+=v;
    }
    c.putImageData(grain,0,0);
  }
  function ink(canvas,dark) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const d=Math.min(2,window.devicePixelRatio||1);
    canvas.width=w*d;canvas.height=h*d;
    const c=canvas.getContext('2d'), size=Math.max(.54,Math.min(w/1080,h/690,1.7));
    const color=dark?'#fff2ca':'#0c2736';
    return function render(birds,now,pulse){
      c.setTransform(d,0,0,d,0,0);
      c.clearRect(0,0,w,h);
      if(pulse){
        const t=now-pulse.time;
        if(t>=0&&t<2.1)for(let j=0;j<3;j++){
          const z=t-.22*j;
          if(z<0||z>1.55)continue;
          c.strokeStyle=color;c.lineWidth=1;
          c.globalAlpha=.44*(1-z/1.55);
          c.beginPath();c.arc(pulse.x*w,pulse.y*h,4+z*108*size,0,TAU);c.stroke();
        }
      }
      c.fillStyle=color;
      for(let i=0;i<birds.length;i+=6){
        if(birds[i]!==+dark)continue;
        const x=birds[i+1]*w, y=birds[i+2]*h;
        const a=birds[i+3],z=birds[i+4],beat=birds[i+5];
        const direction=cos(a)<0?-1:1;
        const s=d*size*(2.9+4.2*z+11.7*z**17);
        const angle=.86*sin(a)*direction;
        const ca=s*cos(angle), sa=s*sin(angle);
        c.setTransform(ca*direction,sa*direction,-sa,ca,x*d,y*d);
        c.globalAlpha=.56+.44*z;
        const span=1.04-.27*abs(beat);
        // Far wing, forked tail, head, then the foreshortened near wing.
        c.beginPath();
        c.moveTo(.49,0);c.quadraticCurveTo(.34,-.18,.15,-.108);
        c.quadraticCurveTo(-.09,-.55-.53*beat,-span,-.39-.73*beat);
        c.quadraticCurveTo(-.48,-.25-.32*beat,-.25,.012);
        c.lineTo(-.73,.24);c.lineTo(-.43,.172);c.lineTo(-.62,.345);
        c.quadraticCurveTo(-.2,.18,.018,.132);
        c.quadraticCurveTo(.37,.34+.42*beat,span,.17+.71*beat);
        c.quadraticCurveTo(.59,.08+.34*beat,.22,.035);
        c.lineTo(.49,0);c.fill();
      }
      c.globalAlpha=1;
    };
  }
  window.Silk={paint,ink};
})();
