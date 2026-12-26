/* Shafts of sunlight scattered by an imaginary sheet of ice.
   Only redraw when the viewport changes. The living motes have their own
   small animation layer around the animal. */
(() => {
  'use strict';
  const sea=document.getElementById('sea');
  function castLight(){
    if(document.documentElement.dataset.light!=='deep')return;
    const width=innerWidth,height=innerHeight;
    const dpr=Math.min(1.4,devicePixelRatio||1);
    sea.width=Math.round(dpr*width);sea.height=Math.round(dpr*height);
    const c=sea.getContext('2d');
    c.scale(dpr,dpr);
    const ox=sea.width*(width>820?.82:.8);
    const rng=Engraving.random(611);
    // Sample the angular radiance only once. Interpolating in floating
    // point avoids the banding produced by hundreds of low-alpha layers.
    const intensity=new Float32Array(4096);
    for(let i=0;i<460;i++){
      const k=rng()+rng()-1;
      const size=.003+.19*Math.pow(rng(),4);
      const a=(.02+.055*rng())*Math.pow(1-Math.abs(k),2.5)*
              (.14+.86*Math.pow(.5+.5*Math.sin(51*k),2));
      const lo=Math.max(0,Math.floor((k-2.8*size+1)*2048));
      const hi=Math.min(4096,Math.ceil((k+2.8*size+1)*2048));
      for(let j=lo;j<hi;j++){
        const x=(j/2048-1-k)/size;
        intensity[j]+=a*Math.exp(-x*x);
      }
    }
    const glow=c.createImageData(sea.width,sea.height);
    for(let y=0;y<sea.height;y++){
      const t=y/sea.height,w=sea.width*.31+y*.76;
      const center=ox-.39*y;
      const slope=2048/w;
      const alpha=(1-t)**2.7*127;
      if(alpha<.6)break;
      const start=Math.max(0,Math.floor(center-w)),end=Math.min(sea.width,Math.ceil(center+w));
      for(let x=start;x<end;x++){
        const j=2048+(x-center)*slope;
        const lo=Math.floor(j);
        const value=intensity[lo]+(j-lo)*(intensity[lo+1]-intensity[lo]);
        const o=(y*sea.width+x)*4;
        glow.data[o]=66;glow.data[o+1]=223;glow.data[o+2]=242;
        glow.data[o+3]=alpha*value;
      }
    }
    c.putImageData(glow,0,0);
    c.globalCompositeOperation='lighter';
    // Small lights at different depths. Larger motes are out of focus.
    for(let i=0;i<Math.floor(width*height/1750);i++){
      const x=width*rng(),y=height*rng();
      const size=.28+1.35*rng()**3;
      const col=i%7===0?'255,173,95':'91,239,226';
      const strength=(.025+.48*rng()**1.5)*(.44+.56*x/width);
      if(i%13===0){
        const r=size*(3.8+6*rng());
        const g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,`rgba(${col},${strength*.44})`);
        g.addColorStop(.4,`rgba(${col},${strength*.26})`);
        g.addColorStop(1,`rgba(${col},0)`);
        c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
      }else{
        c.fillStyle=`rgba(${col},${strength})`;
        c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill();
      }
    }
  }
  let timer;
  addEventListener('resize',()=>{
    clearTimeout(timer);timer=setTimeout(castLight,130);
  });
  globalThis.castLight=castLight;
})();
