// One flock, one clock. A bird flips its side bit exactly as it crosses a window edge.
((root) => {
  'use strict';
  const population=347;
  const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
  function random(seed){
    let a=seed|0;
    return ()=>{
      a=(a+0x6d2b79f5)|0;
      let z=Math.imul(a^a>>>15,1|a);
      z^=z+Math.imul(z^z>>>7,61|z);
      return ((z^z>>>14)>>>0)/4294967296;
    };
  }
  function route(a,b) {
    const dx=b.x+b.w*.5-a.x-a.w*.5, dy=b.y+b.h*.5-a.y-a.h*.5;
    if(Math.max(Math.abs(dx),Math.abs(dy))<36)return [1,0];
    return Math.abs(dx)*(a.h+b.h)>=Math.abs(dy)*(a.w+b.w)?[Math.sign(dx),0]:[0,Math.sign(dy)];
  }
  const {sin,cos}=Math;
  class Flock {
    constructor(){
      this.time=0;
      this.call=[null,null];
      this.vector=[1,0];
      this.columns=42;
      this.head=new Int16Array(2*this.columns*this.columns);
      this.next=new Int16Array(population);
      const r=random(2468);
      this.birds=Array.from({length:population},(_,i)=>{
        const b={side:0,aim:0,due:0,u:i/(population-1)*2-1,
          p:r()*6.283,q:r()*6.283,dx:(r()+r()+r()-1.5),dy:(r()+r()+r()-1.5),
          depth:r(),vx:.06,vy:-.03,x:0,y:0};
        const [x,y]=this.course(b);
        b.x=x;b.y=y;
        return b;
      });
    }
    course(b) {
      const {u,p,q,side}=b, t=this.time+side*4;
      // The broad sweep contracts, unfurls, then folds back over itself.
      const h=t*.55+u*2.7;
      const breadth=.051+.046*(1+cos(u*7-h*.78));
      let x=.621+.077*sin(.49*t)+.282*u*cos(.33*t)+.113*sin(h-.46*t)+.068*sin(t*.31-u*2.4);
      let y=.427+.129*sin(3.56*u+t*.69)+.069*cos(t*.47+u*2.32)-.085*u*cos(.53*t)+.032*sin(4*h*.51);
      x+=breadth*b.dx+.025*sin(.94*t+p)+.012*sin(1.91*t+q);
      y+=breadth*b.dy+.025*cos(1.09*t+q)+.012*cos(2.04*t+p);
      const call=this.call[side];
      if(call){
        const age=this.time-call.time, a=clamp(1-(age-3.4)/4.2,0,1);
        const angle=u*5.2+p*.3+t*(.94+.26*b.depth);
        const radius=.04+.11*b.depth+.044*b.dy;
        x+=a*(call.x+radius*cos(angle)-x);
        y+=a*(call.y+radius*sin(angle*1.01)-y);
      }
      // Smoothly turn back near the edges unless a flight to the other sky is active.
      const bound=(n,lo,hi)=>n<lo?lo-.055*Math.tanh((lo-n)/.055):n>hi?hi+.055*Math.tanh((n-hi)/.055):n;
      return [bound(x,.08,.924),bound(y,.135,.675)];
    }
    divide(){
      for(let i=0;i<population;i++){
        const b=this.birds[i];
        b.aim=i%2;
        b.due=this.time+.04+.68*(1-b.u)+.32*b.depth;
      }
    }
    summon(side,x=.54,y=.435) {
      this.call[side]={x,y,time:this.time};
      for(const b of this.birds){
        if(b.aim!==side)b.due=this.time+.04+.62*(1-b.u)+.24*b.depth;
        b.aim=side;
      }
    }
    reunite(){
      for(const b of this.birds){
        if(b.side===1){
          const [vx,vy]=this.vector;
          if(vx){b.x=vx===1?.995:.005;b.vx=-vx*.2;}
          else{b.y=vy===1?.995:.005;b.vy=-vy*.2;}
        }
        b.side=0;b.aim=0;
      }
      this.call=[null,null];
    }
    step(dt){
      // Bound the integration step even if the OS dropped a frame.
      while(dt>1e-7){const d=Math.min(.023,dt);this.tick(d);dt-=d;}
    }
    tick(dt){
      this.time+=dt;
      const {head,next,birds,columns:n}=this;
      const cell=b=>b.side*n*n+Math.floor(b.y*n)*n+Math.floor(b.x*n);
      head.fill(-1);
      for(let i=0;i<population;i++){
        const k=cell(birds[i]);next[i]=head[k];head[k]=i;
      }
      for(const b of birds) {
        const outbound=b.side!==b.aim && this.time>=b.due;
        let tx,ty;
        let speed=.46;
        if(outbound){
          const exit=this.vector.map(d=>d*(1-2*b.side));
          const lane=.468+.122*b.u+.058*b.dy+.052*cos(this.time*1.5+b.u*3);
          tx=exit[0]?.5+.82*exit[0]:lane;
          ty=exit[1]?.5+.82*exit[1]:lane;
          speed=.44+.17*b.depth;
        } else [tx,ty]=this.course(b);
        // Align with neighbours and leave a little room for wings on either side.
        const k=cell(b);
        let rx=0,ry=0,ax=0,ay=0,total=0;
        for(let ky=-1;ky<=1;ky++)for(let kx=-1;kx<=1;kx++){
          for(let i=head[k+ky*n+kx];i>=0;i=next[i]){
            const a=birds[i];
            if(a===b||a.side!==b.side)continue;
            const dx=b.x-a.x,dy=b.y-a.y,sq=dx*dx+dy*dy;
            if(sq>.00052)continue;
            const avoid=Math.max(0,1-sq/.000135);
            rx+=dx*avoid;ry+=dy*avoid;
            ax+=a.vx;ay+=a.vy;total++;
          }
        }
        const slope=outbound?2.9:2.65, align=total?.17:0;
        let vx=(tx-b.x)*slope,vy=(ty-b.y)*slope;
        const f=Math.max(1,Math.hypot(vx,vy)/speed);
        const avoid=outbound?5:12;
        vx=(1-align)*vx/f+rx*avoid+align*ax/(total||1);
        vy=(1-align)*vy/f+ry*avoid+align*ay/(total||1);
        const s=1-Math.exp(-dt*(outbound?7.4:5.1));
        b.ux=b.vx+(vx-b.vx)*s;b.uy=b.vy+(vy-b.vy)*s;
      }
      for(const b of birds){
        b.vx=b.ux;b.vy=b.uy;
        b.x+=b.vx*dt;b.y+=b.vy*dt;
        if(b.side!==b.aim && this.time>=b.due) {
          const sign=1-2*b.side, vx=this.vector[0]*sign, vy=this.vector[1]*sign;
          if((vx&&(b.x-.5)*vx>=.5)||(vy&&(b.y-.5)*vy>=.5)){
            b.x-=vx;b.y-=vy;b.side=b.aim;
          }
        }
        b.x=clamp(b.x,.0001,.9999);b.y=clamp(b.y,.0001,.9999);
      }
    }
    pack(){
      const result=new Float32Array(population*6);
      let i=0;
      for(const b of this.birds) {
        result[i++]=b.side;result[i++]=b.x;result[i++]=b.y;
        result[i++]=Math.atan2(b.vy,b.vx);
        result[i++]=b.depth;
        result[i++]=sin(this.time*(13+4*b.depth)+b.p)*(.62+.32*sin(this.time*2.7+b.q));
      }
      return result;
    }
  }
  const api={Flock,route,random,population};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.Flight=api;
})(globalThis);
