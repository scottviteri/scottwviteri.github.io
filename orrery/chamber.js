/* One observer-centered Dirichlet domain in a gnomonic chart.
   On the hemisphere w > 0, the chart (v,w) ↦ v/w takes great circles
   to lines. It takes the twelve bisectors to ordinary pentagonal faces. */
(() => {
  'use strict';
  const M=window.Fold;
  const {sin,cos,PI,atan2,hypot}=Math;
  const faceDistance=Math.tan(PI/10);
  const normals=M.group.filter(g=>Math.abs(g[3]-cos(PI/5))<1e-8)
    .map(g=>M.unit(g.slice(0,3)));
  const vertices=[];
  const faces=normals.map(()=>[]);
  const edges=[];
  for (let i=0;i<12;i++) for (let j=i+1;j<12;j++) for (let k=j+1;k<12;k++) {
    const a=normals[i],b=normals[j],c=normals[k];
    if (Math.min(M.dot(a,b),M.dot(a,c),M.dot(b,c))<.44) continue;
    const v=a.map((x,d)=>x+b[d]+c[d]);
    for (const f of [i,j,k]) faces[f].push(vertices.length);
    vertices.push(M.scale(v,faceDistance/M.dot(v,a)));
  }
  for (const [i,face] of faces.entries()) {
    const n=normals[i];
    const y=M.unit(M.cross(n,vertices[face[0]])), x=M.cross(y,n);
    const angle=k=>atan2(M.dot(vertices[k],y),M.dot(vertices[k],x));
    face.sort((a,b)=>angle(a)-angle(b));
    for (let j=0;j<face.length;j++) {
      const a=face[j],b=face[(j+1)%face.length];
      if (a<b) edges.push([a,b]);
    }
  }

  function trace(phase,path) {
    const eye=M.eye(phase), undo=M.inv(eye);
    // Rotate the observer's axes by conjugation to keep the chart fixed.
    // The ray is now R(t)=exp(t u). The 120 candidate cell centers are g.
    const u=M.rot(eye,path.dir);
    const scores=M.group.map(g=>[g[3],M.dot(u,g)]);
    const ray=t=>[...M.scale(u,sin(t)),cos(t)];
    const at=(cell,t)=>M.mul(M.inv(M.group[cell]),ray(t));
    const segments=[];
    let cell=0,start=0;
    for (let step=0;step<M.group.length;step++) {
      let end=path.d, next=-1, strength=0;
      // A center is closest when R(t)·g is largest. Two scores exchange
      // order at a cos(t)+b sin(t)=0. Keep only the descending crossing.
      for (let i=0;i<scores.length;i++) {
        if (i===cell) continue;
        const a=scores[cell][0]-scores[i][0],b=scores[cell][1]-scores[i][1];
        const t=atan2(a,-b);
        if (t<start+1e-9 || t>=path.d-1e-9 || t>end+1e-9) continue;
        const speed=hypot(a,b);
        if (t<end-1e-9 || speed>strength) {next=i;end=t;strength=speed;}
      }
      segments.push({cell,start,end,a:at(cell,start),b:at(cell,end)});
      if (next<0) break;
      start=end;cell=next;
    }
    return segments;
  }
  const flat=p=>M.scale(p.slice(0,3),1/p[3]);
  window.Chamber={faceDistance,normals,vertices,faces,edges,trace,flat};
})();
