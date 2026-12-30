/* A one-example visual vocabulary. Traces have no privileged origin,
   absolute size or writing speed. Rotation is part of a sign. */
(() => {
  'use strict';
  const mod=(n,m)=>((n%m)+m)%m;
  const next=(from,steps)=>mod(steps.reduce((p,d)=>p+d,from),3);
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

  // Interpolate at equal distances along the stroke. Center the bounding
  // box and keep its aspect ratio. Reject a tap or a trace without extent.
  function trace(points) {
    if (!Array.isArray(points) || points.length < 2) return null;
    const lengths=[0];
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(let i=0;i<points.length;i++){
      const [x,y]=points[i];
      if(!Number.isFinite(x)||!Number.isFinite(y))return null;
      l=Math.min(l,x);r=Math.max(r,x);
      t=Math.min(t,y);b=Math.max(b,y);
      if(i)lengths.push(lengths[i-1]+dist(points[i],points[i-1]));
    }
    const diameter=Math.max(r-l,b-t),len=lengths[lengths.length-1];
    if(diameter<1e-5)return null;
    const out=[];
    let i=1;
    for(let j=0;j<48;j++) {
      const at=len*j/47;
      while(i<lengths.length-1&&lengths[i]<=at)i++;
      const w=(at-lengths[i-1])/(lengths[i]-lengths[i-1]||1);
      const p=points[i-1],q=points[i];
      out.push([ (p[0]+w*(q[0]-p[0])-(l+r)/2)/diameter,
                 (p[1]+w*(q[1]-p[1])-(t+b)/2)/diameter ]);
    }
    return out;
  }
  function distance(a,b) {
    if(!a||!b||a.length!==b.length||!a.length)return Infinity;
    // Symmetric mean closest-point distance lets a loop be started
    // anywhere. A lighter order term distinguishes self-crossing strokes.
    const n=a.length;
    let ab=0,ba=0,f=0,rev=0;
    for(let i=0;i<n;i++) {
      let da=Infinity,db=Infinity;
      for(let j=0;j<n;j++) {
        da=Math.min(da,dist(a[i],b[j]));
        db=Math.min(db,dist(b[i],a[j]));
      }
      ab+=da;ba+=db;
      f+=dist(a[i],b[i]);rev+=dist(a[i],b[n-i-1]);
    }
    return (.4*(ab+ba)+.2*Math.min(f,rev))/n;
  }
  function read(mark,alphabet) {
    const right=distance(mark,alphabet[1]), left=distance(mark,alphabet[-1]);
    const closest=right<left?1:-1;
    return {closest,right,left,unknown:Math.min(right,left)>.24||Math.abs(right-left)<.025};
  }

  // Both voices give a shortest nonempty answer. A full circuit of
  // three steps preserves the landing, but flips the state of the arms.
  const forms=[[1],[-1],[-1,1],[1,1],[-1,-1],[1,1,1]];
  function reply(path,arms=false) {
    const end=next(0,path);
    return forms.find(answer=>next(0,answer)===end&&
      (!arms||answer.length%2===path.length%2)).slice();
  }
  function thirdRoute(first,second) {
    // Reach the same stop with a previously unseen step count, using a detour.
    const end=next(0,first);
    for(let length=4;length<=6;length++){
      if(length===first.length||length===second.length)continue;
      const path=Array(length).fill(1);
      for(let i=0;next(0,path)!==end;i++)path[i]=-1;
      return path;
    }
  }
  const examples = [
    ['Peak', [[0,1],[.5,0],[1,1]]],
    ['Loop',Array.from({length:55},(_,i)=>[Math.cos(i*Math.PI/27),Math.sin(i*Math.PI/27)])],
    ['Bolt',[[.86,0],[0,.51],[.95,.51],[0,1]]],
    ['Fork',[[0,0],[.25,1],[.5,.32],[.75,1],[1,0]]],
    ['Ray',[[0,1],[1,0]]],
    ['Hook',[[0,0],[.7,0],[.9,.07],[1,.28],[.98,.5],[.79,.64],[.45,.68],[.45,1]]]
  ].map(([name,raw])=>({name,points:trace(raw)}));
  globalThis.Tides=Object.freeze({trace,distance,read,next,reply,thirdRoute,examples});
})();
