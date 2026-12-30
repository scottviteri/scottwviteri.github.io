/* Draw a single fundamental domain. Geodesic legs are straight in the
   gnomonic chart. Position along a leg is still measured on the sphere. */
(() => {
  'use strict';
  const M=window.Fold, C=window.Chamber;
  const {PI,hypot}=Math;
  const firstPose=M.unit([.304302411,-.518746481,-.26604274,-.75334148]);
  const tint=t=>'rgb('+Math.round(255-128*t)+','+Math.round(178+43*t)+','+Math.round(80+175*t)+')';
  function room(g,frame,state,path,segments,flash,top,bottom) {
    const {w,h}=frame;
    const tall=w<=670 && h>500;
    const left=tall?0:Math.min(w*.34,390);
    const height=bottom-top;
    const cx=left+(w-left)*.5, cy=(top+bottom)*.5;
    const r=Math.max(25,.47*Math.min(w-left,height));
    const unit=r/.419;
    const numberSize=M.clamp(r*.037,9.5,13.8);
    const glyphs=[];
    const project=v=>{
      const [x,y,z]=M.rot(state.pose,v), k=unit/(1-.45*z);
      return {x:cx+k*x,y:cy-k*y,z,k};
    };
    const point=p=>project(C.flat(p));
    const verts=C.vertices.map(project);
    const sun=point(segments.at(-1).b), eye=point(segments[0].a);
    const line=(a,b)=>{g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();};
    const disk=(p,r,fill=true)=>{
      g.beginPath();g.arc(p.x,p.y,r,0,2*PI);fill?g.fill():g.stroke();
    };
    const shine=(p,rad,color,amount)=>{
      const gradient=g.createRadialGradient(p.x,p.y,0,p.x,p.y,rad);
      gradient.addColorStop(0,color);gradient.addColorStop(1,'transparent');
      g.globalAlpha=amount;g.fillStyle=gradient;disk(p,rad);g.globalAlpha=1;
    };
    const cap=(pos,k)=>M.dot(C.flat(pos),C.normals[k])>=C.faceDistance-1e-7;
    const wallEvents=[];
    for (let j=1;j<segments.length;j++) {
      const a=segments[j].a,b=segments[j-1].b;
      const delay=path.delay-M.duration*segments[j].start/PI;
      const n=segments.length-j;
      const color=tint(delay/path.delay);
      const age=flash-delay, glow=age>=0?Math.max(0,1-age/.48):0;
      for (const knot of [a,b]) {
        const p=point(knot);
        glyphs.push({...p,n,color,glow});
        const k=C.normals.findIndex((_,i)=>cap(knot,i));
        if (state.focus===n||glow>0) wallEvents[k]={color,glow};
      }
    }
    g.save();
    g.lineJoin='round';g.lineCap='round';
    // Faint reference circles around the model.
    g.strokeStyle='#849cb1';g.globalAlpha=.16;g.lineWidth=.7;
    disk(eye,r*1.012,false);
    g.setLineDash([1,5]);disk(eye,r*1.04,false);g.setLineDash([]);
    g.globalAlpha=1;
    const faceLayer=front=>{
      C.faces.forEach((f,i)=>{
        const n=M.rot(state.pose,C.normals[i]);
        const visible=n[2]>.45*C.faceDistance;
        if (front!==visible) return;
        g.beginPath();f.forEach((j,k)=>k?g.lineTo(verts[j].x,verts[j].y):g.moveTo(verts[j].x,verts[j].y));g.closePath();
        const p=project(M.scale(C.normals[i],C.faceDistance));
        if (!front) {
          const grad=g.createRadialGradient(p.x,p.y,1,p.x,p.y,r*.95);
          grad.addColorStop(0,'#142c41');grad.addColorStop(.7,'#0a1728');grad.addColorStop(1,'#233149');
          g.fillStyle=grad;g.globalAlpha=.75;g.fill();
        } else {
          g.globalAlpha=.019+.064*(1-n[2]);g.fillStyle='#83c5f5';g.fill();
        }
        const light=wallEvents[i];
        if(light) {g.fillStyle=light.color;g.globalAlpha=.14+.3*light.glow;g.fill();}
        g.lineWidth=front?1.25:.95;
        g.strokeStyle=light?light.color:front?'#bed3e7':'#7396b4';
        g.globalAlpha=light?.9:front?.64:.45;g.stroke();
        g.globalAlpha=1;
        const pointScale=.92;
        g.beginPath();
        f.forEach((j,k)=>{
          const x=p.x+pointScale*(verts[j].x-p.x),y=p.y+pointScale*(verts[j].y-p.y);
          k?g.lineTo(x,y):g.moveTo(x,y);
        });g.closePath();
        g.globalAlpha=front?.16:.21;g.lineWidth=.55;g.stroke();g.globalAlpha=1;
      });
    };
    faceLayer(false);
    for (const p of verts) {
      g.fillStyle=p.z>0?'#fff5dc':'#76a4c4';disk(p,p.z>0?1.65:1.2);
    }
    const rayAt=path.d-PI*flash/M.duration;
    let inFlight=null;
    for (let j=0;j<segments.length;j++) {
      const seg=segments[j];
      const a=point(seg.a),b=point(seg.b);
      const color=tint(1-(seg.start+seg.end)*.5/path.d);
      const subdued=state.focus!==null && state.focus!==segments.length-j && state.focus!==segments.length-j-1;
      const length=hypot(b.x-a.x,b.y-a.y);
      const alpha=subdued?.19:flash<0?.96:rayAt<seg.end?.92:.32;
      g.globalAlpha=alpha;
      if (length>1) {
        const grad=g.createLinearGradient(a.x,a.y,b.x,b.y);
        grad.addColorStop(0,tint(1-seg.start/path.d));
        grad.addColorStop(1,tint(1-seg.end/path.d));
        g.shadowColor=color;g.shadowBlur=10;g.strokeStyle=grad;g.lineWidth=1.65;line(a,b);
        g.shadowBlur=0;
        if (length>numberSize*4.3) {
          g.save();g.translate((a.x+b.x)*.5,(a.y+b.y)*.5);g.rotate(Math.atan2(a.y-b.y,a.x-b.x));
          const s=numberSize*.55;
          g.fillStyle=color;g.beginPath();g.moveTo(s,0);g.lineTo(-s,-.64*s);g.lineTo(-s,.64*s);g.closePath();g.fill();
          g.restore();
        }
      }
      g.globalAlpha=1;
      if (flash>=0 && rayAt>=seg.start && rayAt<=seg.end)
        inFlight=point(M.slerp(seg.a,seg.b,(rayAt-seg.start)/(seg.end-seg.start)));
    }
    faceLayer(true);
    if (inFlight) {
      shine(inFlight,numberSize*3.45,'#fff3b0',.68);
      g.fillStyle='#fffbdd';disk(inFlight,numberSize*.55);
    }
    // A ringed light source and a small observer at the center.
    const sr=numberSize*1.5;
    shine(sun,sr*3.8,'#ff802c',.45);
    const rim=g.createRadialGradient(sun.x,sun.y,0,sun.x,sun.y,sr);
    rim.addColorStop(0,'#391916');rim.addColorStop(.7,'#602814');rim.addColorStop(.91,'#fa8b2d');rim.addColorStop(1,'#fff2b3');
    g.fillStyle=flash>=0&&flash<.13?'#fffada':rim;disk(sun,sr);
    g.strokeStyle='#fcde95';g.lineWidth=1.25;g.beginPath();
    g.ellipse(sun.x,sun.y,sr*1.77,sr*.31,-.44,0,2*PI);g.stroke();
    const arrived=flash>=path.delay;
    if (arrived) shine(eye,sr*3,'#cceeff',.62);
    g.fillStyle=arrived?'#cceeff':'#0b1627';disk(eye,numberSize*.9);
    g.lineWidth=1.5;g.strokeStyle='#c7f0ff';disk(eye,numberSize*.9,false);
    g.fillStyle=arrived?'#0b1627':'#c7f0ff';disk(eye,numberSize*.36);
    // A crossing on the far wall can project directly behind a different number.
    // Separate the actual hit targets with the labels and retain the ray endpoints.
    const gap=numberSize*2.55;
    for(let k=0;k<18;k++){
      for(const [i,a] of glyphs.entries()){
        for(let j=0;j<i;j++){
          const b=glyphs[j],dx=a.x-b.x,dy=a.y-b.y,d=hypot(dx,dy);
          if(d>=gap)continue;
          const shift=(gap-d)*.5;
          const ux=d?dx/d:1,uy=d?dy/d:0;
          a.x+=ux*shift;a.y+=uy*shift;b.x-=ux*shift;b.y-=uy*shift;
        }
      }
      for(const a of glyphs){
        for(const [anchor,radius] of [[eye,gap],[sun,numberSize*3.2]]){
          const dx=a.x-anchor.x,dy=a.y-anchor.y,d=hypot(dx,dy);
          if(d>=radius)continue;
          a.x=anchor.x+(d?dx/d:1)*radius;
          a.y=anchor.y+(d?dy/d:0)*radius;
        }
        a.x=M.clamp(a.x,left+numberSize*1.35,w-numberSize*1.35);
        a.y=M.clamp(a.y,top+numberSize*1.35,bottom-numberSize*1.35);
      }
    }
    for(const [i,p] of glyphs.entries()){
      const j=1+Math.floor(i/2);
      const end=point(i%2?segments[j-1].b:segments[j].a);
      if(hypot(end.x-p.x,end.y-p.y)>numberSize){
        g.strokeStyle=p.color;g.lineWidth=1;line(end,p);
      }
    }
    glyphs.sort((a,b)=>a.z-b.z);
    for (const p of glyphs) {
      const focus=state.focus===p.n;
      g.globalAlpha=state.focus===null||focus?1:.34;
      const size=numberSize*(focus?1.19:1);
      if (p.glow>0) shine(p,size*3.4,p.color,.56*p.glow);
      const lit=focus||p.glow>.16;
      g.fillStyle=lit?p.color:'#08111e';disk(p,size);
      g.strokeStyle=p.color;g.lineWidth=focus?2:1.25;disk(p,size,false);
      g.fillStyle=lit?'#08111e':p.color;
      g.font='500 '+Math.round(size*1.18)+'px ui-monospace,monospace';
      g.textAlign='center';g.textBaseline='middle';g.fillText(String(p.n),p.x,p.y+.7);
    }
    g.restore();
    return {cx,cy,r,marks:glyphs};
  }
  window.GlassRoom={firstPose,draw:room};
})();
