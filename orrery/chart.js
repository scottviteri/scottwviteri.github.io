/* The two disks are antipodal Lambert equal-area maps. The rear disk is
   deliberately mirrored so opposite sightlines share chart coordinates. */
(() => {
  'use strict';
  const { PI,sin,cos,sqrt }=Math;
  const M=window.Fold;
  const circle=(g,x,y,r,fill=false)=>{
    g.beginPath(); g.arc(x,y,r,0,PI*2); fill ? g.fill() : g.stroke();
  };
  const segment=(g,x0,y0,x1,y1)=>{
    g.beginPath(); g.moveTo(x0,y0); g.lineTo(x1,y1); g.stroke();
  };
  function almanac(g,frame,paths,top,bottom,chosen,flash) {
    const {w}=frame, height=bottom-top;
    const stacked = w < height*1.08;
    const cols=stacked?1:2, rows=stacked?2:1;
    const width=Math.min(w-14,2.45*height);
    const cellW=width/cols, cellH=height/rows;
    const titleHeight=Math.min(48,cellH*.16);
    const r=Math.max(8,Math.min(cellW*.46-6,(cellH-titleHeight)*.49-8));
    const areas=[0,1].map(i=>({
      x:(w-width)/2 + cellW*(.5+(stacked?0:i)),
      y:top + cellH*(.5+(stacked?i:0)) + titleHeight*.45
    }));
    const focus=chosen==null ? -1 : paths[chosen].other;
    g.save();
    for (const [i,{x,y}] of areas.entries()) {
      g.save();g.translate(x,y);
      const paper=g.createRadialGradient(0,0,0,0,0,r);
      paper.addColorStop(0,'rgba(24,42,65,.82)');
      paper.addColorStop(1,'rgba(10,18,30,.95)');
      g.fillStyle=paper;circle(g,0,0,r,true);
      g.lineWidth=.75;g.strokeStyle='rgba(143,173,196,.22)';
      for (let j=1;j<6;j++) circle(g,0,0,r*Math.SQRT2*sin(PI*j/24));
      for (let j=0;j<8;j++) {
        const a=PI*j/8, dx=cos(a)*r,dy=sin(a)*r;
        segment(g,-dx,-dy,dx,dy);
      }
      g.strokeStyle='rgba(225,208,182,.66)';
      circle(g,0,0,r);
      g.strokeStyle='rgba(215,196,162,.48)';
      for (let j=0;j<180;j++){
        const a=j*PI/90, len=j%15===0?9:j%5===0?6:3,dx=cos(a),dy=sin(a);
        segment(g,(r+2)*dx,(r+2)*dy,(r+len)*dx,(r+len)*dy);
      }
      g.fillStyle='#f7e7ca';g.textAlign='center';g.textBaseline='middle';
      g.font='italic '+M.clamp(titleHeight*.7,15,32)+'px Sun, Georgia, serif';
      g.fillText(i?'Behind':'Ahead',0,-r-titleHeight*.66);
      g.restore();
    }
    const plotted=[];
    for (const p of paths) {
      const d=p.view, s=Math.abs(d[2])<1e-10?(p.i<p.other?1:-1):Math.sign(d[2]);
      const c=areas[s===1?0:1], k=s*r/sqrt(1+Math.abs(d[2]));
      const x=c.x+d[0]*k,y=c.y-d[1]*k;
      const size=M.clamp(r/83,1.6,3.1)*(1+2.8*p.angular);
      const age=flash-p.delay;
      const focused=p.i===chosen || p.i===focus;
      const shade=M.clamp((p.delay-1.05)/3.9,0,1);
      const hue=[Math.round(255-121*shade),Math.round(185+21*shade),Math.round(91+164*shade)];
      const ink='rgb('+hue.join(',')+')';
      const halo=g.createRadialGradient(x,y,.1,x,y,size*4.7);
      halo.addColorStop(0,ink);halo.addColorStop(1,'transparent');
      g.fillStyle=halo;g.globalAlpha=flash>=0&&age<0?.045:.32;
      circle(g,x,y,size*4.7,true);
      g.globalAlpha=flash>=0&&age<0?.38:1;
      g.lineWidth=1.25;g.strokeStyle=ink;
      g.fillStyle=flash>=0&&age>=0?ink:'#0d1524';
      circle(g,x,y,size,true);circle(g,x,y,size);
      g.globalAlpha=1;
      if (age>=0&&age<1&&!frame.reduced) {
        g.globalAlpha=1-age;g.strokeStyle='#e1f8ff';g.fillStyle='#fff5d3';
        circle(g,x,y,size*1.35,true);
        circle(g,x,y,size+age*r*.15);
      }
      if (focused) {
        g.globalAlpha=1;
        g.strokeStyle='#f9edd2';g.lineWidth=1.25;
        circle(g,x,y,size+5);
        g.fillStyle='#fff5d3';circle(g,x,y,size*.55,true);
      }
      plotted.push({x,y,i:p.i,size});
    }
    g.restore();
    return plotted;
  }
  function sightline(g,frame,p) {
    if (!p || !p.on) return;
    const {x,y,r}=p;
    g.save();g.translate(x,y);
    const radius=r+Math.max(9,Math.min(26,r*.18));
    const arc=Math.min(.48,28/radius);
    g.strokeStyle='#fff2d9';g.lineWidth=1.25;
    g.shadowColor='#050910';g.shadowBlur=4;
    for (let j=0;j<4;j++) {
      let a=j*PI*.5;
      g.beginPath();g.arc(0,0,radius,a-arc*.5,a+arc*.5);g.stroke();
      segment(g,(radius-3)*cos(a),(radius-3)*sin(a),(radius+5)*cos(a),(radius+5)*sin(a));
    }
    const toLeft=x+radius+100>frame.w;
    if (toLeft && x-radius<100) {g.restore();return;}
    const sign=toLeft?-1:1;
    const dx=sign*(radius+34);
    g.lineWidth=.8;
    const up=y-radius*.4>110?-1:1;
    const lineY=up*(radius*.38+18);
    g.beginPath();g.moveTo(sign*radius*.926,up*radius*.378);
    g.lineTo(dx-sign*15,lineY);g.lineTo(dx,lineY);g.stroke();
    g.fillStyle='#fff4e0';g.font='13px ui-monospace,monospace';g.textAlign=toLeft?'right':'left';g.textBaseline='middle';
    g.fillText(p.delay.toFixed(2)+' s',dx+6*sign,lineY);
    g.restore();
  }
  function ruler(g,w,h,paths,phase,flash) {
    const observing=flash>=0;
    const amount=observing?flash/M.duration:phase;
    const line=w-16;
    const x=8+line*amount;
    g.clearRect(0,0,w,h);
    g.lineWidth=1;
    g.strokeStyle='rgba(219,220,222,.47)';segment(g,8,19,w-8,19);
    g.strokeStyle=observing?'#b8dbf2':'#ebc790';segment(g,8,19,x,19);
    if (observing) {
      for (const p of paths) {
        const a=8+line*p.delay/M.duration;
        g.strokeStyle=p.delay<=flash?'#a8ddff':'rgba(204,217,235,.39)';
        segment(g,a,19,a,15-8*Math.abs(p.view[1]));
      }
    } else {
      const count=line<190?36:line<450?90:180;
      for (let j=0;j<=count;j++) {
        const a=8+j*line/count;
        const big=j%(count/6)===0;
        g.strokeStyle=j/count<=phase?'#f8d398':'rgba(231,225,211,'+(big?.87:.54)+')';
        segment(g,a,19,a,big?4:j%(count/18)===0?9:14);
      }
    }
    g.strokeStyle=observing?'#b6dcfa':'#f4d4a1';g.lineWidth=1.5;segment(g,x,2,x,28);
    g.fillStyle='#09111e';circle(g,x,19,5.5,true);
    circle(g,x,19,5.5);g.fillStyle=g.strokeStyle;circle(g,x,19,2.5,true);
  }
  window.SolarChart={almanac,sightline,ruler};
})();
