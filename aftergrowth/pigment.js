(() => {
  'use strict';
  const {size,neighbours,coords}=Garden;
  const palettes=[
    ['#142e26','#115c48','#29946c','#9fdd6d','#ecff9b','#fffdd3'],
    ['#231539','#503290','#9751bd','#eb8cd0','#ffce98','#ffffd6'],
    ['#3c110d','#812316','#da421c','#fa802f','#ffd376','#fff8dd'],
    ['#0f2550','#194a86','#3284c0','#48d8e4','#b1fdff','#faffff']
  ];
  const ramp = stops=>{
    const rgb=stops.map(s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)));
    return Array.from({length:256},(_,j)=>{
      const p=j*(rgb.length-1)/255,i=Math.min(rgb.length-2,Math.floor(p));
      return 'rgb('+rgb[i].map((v,k)=>Math.round(v+(p-i)*(rgb[i+1][k]-v))).join(',')+')';
    });
  };
  const inks=palettes.map(ramp);
  const unit=v=>Math.min(1,Math.max(0,v));
  const canvas=w=>{
    const c=document.createElement('canvas');c.width=c.height=w;return c;
  };
  function paint(g,crystal,count,limit,scheme,from=0){
    const {when,order,mode,energy}=crystal;
    const w=g.canvas.width, z=w/(limit*2.12),h=w/2,scale=z/5;
    const colors=inks[scheme];
    const small=w<400;
    // The rendering can inspect already-grown neighbours for relief. Growth itself never
    // inspects the rendering. The color of a cell is independent of viewing speed.
    for(let j=from;j<count;j++){
      const i=order[j],y=Math.floor(i/size)-210,x=i%size-210+y*.5;
      const a=h+x*z,b=h+y*z*.8660254037844386;
      const born=when[i],type=mode[i],power=energy[i];
      const ring=Math.cos(.17*born+.065*power),spiral=Math.sin(.35*born+.05*power);
      const edge=2-(+(when[i+1]>=0))-(+(when[i-size]>=0));
      const twist=Math.sin(Math.atan2(y*.866,x)*6+.056*born);
      const noise=Math.sin(i*343.58+born*504.6);
      const tone=.335+.118*ring+.055*spiral+.038*noise+.07*twist+.135*edge+
        (type===0?.17:type===2?.25:type===1?.31:type===7?.08:-.025)+(power<2?.17:0);
      const radius=small?Math.max(.78,.56*z):z*(.46+.045*noise+(type===0?.03:0));
      if(!small){
        // A few hairline ligaments join each cell to earlier neighbours.
        g.strokeStyle=colors[Math.round(unit(tone*.77)*255)];g.lineWidth=scale*1.85;
        g.beginPath();
        for(let d=0;d<6;d++) {
          const then=when[i+neighbours[d]];
          if(then!==born-1||then<0)continue;
          g.moveTo(a,b);
          g.lineTo(a+z*[1,.5,-.5,-1,-.5,.5][d],b+z*[0,.866,.866,0,-.866,-.866][d]);
        }
        g.stroke();
      }
      g.fillStyle=colors[Math.round(unit(tone)*255)];
      if(small)g.fillRect(a-radius,b-radius,2*radius,2*radius);
      else{
        g.beginPath();g.arc(a,b,radius,0,Math.PI*2);g.fill();
        if(type!==0||power<3){
          g.fillStyle=colors[Math.round(unit(tone+.24)*255)];
          g.beginPath();g.arc(a-.17*radius,b-.24*radius,radius*.46,0,Math.PI*2);g.fill();
        }
      }
    }
  }
  function preview(c,crystal,limit,scheme,magnify=false) {
    const g=c.getContext('2d');
    g.clearRect(0,0,c.width,c.height);
    g.save();g.translate(c.width/2,c.height/2);g.rotate(-Math.PI/6);g.translate(-c.width/2,-c.height/2);
    if(magnify){
      // Keep sparse cells visible even when two seeds are far apart.
      let radius=5;
      for(let j=0;j<crystal.total;j++)radius=Math.max(radius,Math.hypot(...coords(crystal.order[j]))+1);
      const full=c.width/(radius*2.12);
      for(let j=0;j<crystal.total;j++){
        const i=crystal.order[j],[x,y]=coords(i);
        g.fillStyle=crystal.when[i]===0?'#fff':palettes[scheme][4];
        g.beginPath();g.arc(c.width/2+x*full,c.height/2+y*full,Math.max(3,.42*full),0,Math.PI*2);g.fill();
      }
    }else paint(g,crystal,crystal.total,limit,scheme);
    g.restore();
  }
  // Safari has no canvas filter. There, shrink the image until a pixel is about the size of the blur.
  const shrunk='filter' in CanvasRenderingContext2D.prototype?[]:[220,110,55,27].map(canvas);
  function blot(c,img,w,opacity,blur){
    c.save();
    c.globalCompositeOperation='screen';
    c.globalAlpha=opacity;
    c.filter='blur('+blur+'px)';
    for(const s of shrunk){
      if(img.width<w/blur)break;
      const g=s.getContext('2d');
      g.clearRect(0,0,s.width,s.width);g.drawImage(img,0,0,s.width,s.width);img=s;
    }
    c.drawImage(img,0,0,w,w);
    c.restore();
  }
  class Plate {
    constructor(output,limit) {
      this.c=output;this.limit=limit;
      this.source=canvas(1664);
      this.glow=canvas(440);
      this.diff=canvas(1152);
      this.phase=-1;
    }
    use(crystal,scheme){
      this.crystal=crystal;this.scheme=scheme;this.phase=-1;
    }
    update(age){
      age=Math.min(this.crystal.max,age|0);
      const count=this.crystal.steps[age],g=this.source.getContext('2d');
      let start=this.phase>=0&&age>=this.phase?this.crystal.steps[this.phase]:0;
      if(!start)g.clearRect(0,0,this.source.width,this.source.height);
      paint(g,this.crystal,count,this.limit,this.scheme,start);
      this.phase=age;
      const s=this.glow.width,glow=this.glow.getContext('2d');
      glow.clearRect(0,0,s,s);
      glow.drawImage(this.source,0,0,s,s);
    }
    difference(baseline,age){
      const c=this.diff.getContext('2d'),w=this.diff.width,h=w*.5,z=w/(this.limit*2.12);
      c.clearRect(0,0,w,w);
      const live=this.crystal.when;
      let gained=0,lost=0;
      // Batch dots by color so the time slider can scrub dense specimens.
      const dots=[new Path2D(),new Path2D(),new Path2D()];
      for(let i=0;i<live.length;i++) {
        const now=live[i]>=0&&live[i]<=age, before=baseline[i]>=0&&baseline[i]<=age;
        if(!now&&!before)continue;
        const [x,y]=coords(i);
        const both=now&&before, r=both?.33*z:.55*z;
        const path=dots[both?0:now?1:2];
        if(!before)gained++;
        if(!now)lost++;
        path.moveTo(h+x*z+r,h+y*z);
        path.arc(h+x*z,h+y*z,r,0,Math.PI*2);
      }
      ['#53605a','#d3ff5b','#fb6a93'].forEach((color,i)=>{c.fillStyle=color;c.fill(dots[i]);});
      if(gained+lost<=12)for(const i of [1,2]){
        c.strokeStyle=i===1?'#d3ff5b99':'#fb6a9399';c.lineWidth=2*z;c.stroke(dots[i]);
      }
      return {gained,lost};
    }
    draw(c=this.c,compare=false,forPrint=false){
      const g=c.getContext('2d'),w=c.width,h=w/2;
      g.clearRect(0,0,w,w);
      if(forPrint){g.fillStyle='#060a0a';g.fillRect(0,0,w,w);}
      g.save();g.translate(h,h);g.rotate(-Math.PI/6);g.translate(-h,-h);
      if(compare)g.drawImage(this.diff,0,0,w,w);
      else {
        g.drawImage(this.source,0,0,w,w);
        blot(g,this.glow,w,.43,.0055*w);
        if(this.phase===this.crystal.max||forPrint)blot(g,this.glow,w,.25,.024*w);
        else{
          const {order,steps}=this.crystal;
          const z=w/(this.limit*2.12);
          g.fillStyle=inks[this.scheme][251];
          for(let i=(steps[this.phase-1]||0);i<steps[this.phase];i++){
            const [x,y]=coords(order[i]);
            g.beginPath();g.arc(h+x*z,h+y*z,z*.7,0,Math.PI*2);g.fill();
          }
        }
      }
      g.restore();
    }
  }
  window.Ink={Plate,preview,canvas,palettes};
})();
