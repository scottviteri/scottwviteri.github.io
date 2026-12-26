/* Run from the repository root with node _studio/orrery-geometry.cjs.
   Optional first argument is the path to the independent orrery site. */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(process.argv[2] || 'orrery');
globalThis.window = globalThis;
require(path.join(root, 'geometry.js'));
require(path.join(root, 'chamber.js'));
const M = globalThis.Fold, C = globalThis.Chamber;
const pi = Math.PI;
const close = (a,b,eps=2e-9) => assert.ok(Math.abs(a-b) < eps, a+' differs from '+b);
const same = (a,b,tol) => a.forEach((x,i)=>close(x,b[i],tol));
const center = [0,0,0,1];
const geodesic = (p,t) => [...M.scale(p.dir,Math.sin(t)),Math.cos(t)];
assert.equal(M.group.length,120);
assert.equal(new Set(M.group.map(g => g.join())).size,120);
for (const [i,g] of M.group.entries()) {
  close(M.dot(g,g),1);
  assert.equal(M.opposite[M.opposite[i]],i);
  same(M.group[M.opposite[i]],M.scale(g,-1));
  for (const h of M.group) {
    const gh=M.mul(g,h);
    assert.ok(M.group.some(x=>M.dot(x,gh)>1-1e-9));
  }
}
// Lifts must never cross the radius of the actual rings on this orbit.
// The maximum dot product along the entire great circle is analytic.
const start=M.eye(0), tangent=M.eye(.5);
close(M.dot(start,tangent),0);
same(M.eye(1),M.scale(start,-1));
for (const g of M.group) {
  const nearest=Math.acos(Math.hypot(M.dot(start,g),M.dot(tangent,g)));
  assert.ok(nearest>=.156999);
}
assert.equal(C.normals.length,12);
assert.equal(C.vertices.length,20);
assert.equal(C.edges.length,30);
assert.equal(C.faces.length,12);
for (const [i,f] of C.faces.entries()) {
  assert.equal(f.length,5);
  for (const j of f) close(M.dot(C.normals[i],C.vertices[j]),C.faceDistance);
}
for (const [a,b] of C.edges) {
  assert.equal(C.faces.filter(f=>f.includes(a)&&f.includes(b)).length,2);
}
let total = 0, crossings = 0, maxCrossings=0;
const poses=[0,.01,1/6,.25,.333333333333,.5,.55,2/3,.75,.999999,1];
for(let i=0;i<60;i++)poses.push((i*.6180339887+.0312)%1);
for (const t of poses) {
  const q=M.eye(t), paths=M.paths(t);
  close(M.dot(q,q),1);
  assert.equal(paths.length,120);
  const frame={w:1440,h:900,cx:720,cy:450,f:697,look:M.axisAngle(M.unit([1,2,3]),t*2*pi)};
  M.project(frame,paths);
  for (const p of paths) {
    const paired=paths[p.other];
    close(p.delay+paired.delay,M.duration);
    same(p.dir,M.scale(paired.dir,-1));
    same(M.mul(q,geodesic(p,p.d)),M.group[p.i]);
    if(p.on){
      const v=M.unproject(frame,p.x+p.r,p.y);
      close(M.dot(v,p.view),Math.cos(p.angular));
    }
    const segments=C.trace(t,p);
    total++;crossings+=segments.length-1;
    maxCrossings=Math.max(maxCrossings,segments.length-1);
    same(segments[0].a,center); close(segments[0].start,0);
    close(segments.at(-1).end,p.d);
    const L=M.mul(M.inv(M.group[segments.at(-1).cell]),M.mul(q,M.mul(p.c,M.inv(q))));
    same(segments.at(-1).b,L);
    const last=segments.at(-1).b;
    // Every ray ends at the same sun modulo the group, including at
    // the measure-zero phases when a star lies exactly on a shared face.
    assert.ok(M.group.some(g=>M.dot(M.mul(last,q),g)>1-1e-8));
    close(last[3],Math.max(...paths.map(x=>Math.cos(x.d))),2e-8);
    for (const [i,s] of segments.entries()) {
      assert.ok(s.end>s.start);
      close(Math.acos(M.clamp(M.dot(s.a,s.b))),s.end-s.start,4e-8);
      for (const x of [s.a,s.b]) {
        const v=C.flat(x);
        for (const n of C.normals) assert.ok(M.dot(v,n)<=C.faceDistance+5e-8);
      }
      if (!i) continue;
      const prev=segments[i-1];
      close(prev.end,s.start); same(M.mul(M.group[prev.cell],prev.b),M.mul(M.group[s.cell],s.a));
      const shift=M.mul(M.inv(M.group[prev.cell]),M.group[s.cell]);
      close(shift[3],Math.cos(pi/5));
      const n=M.unit(shift.slice(0,3)), a=C.flat(prev.b), b=C.flat(s.a);
      close(M.dot(a,n),C.faceDistance,5e-8);
      close(M.dot(b,n),-C.faceDistance,5e-8);
      const from=a.map((x,j)=>x-C.faceDistance*n[j]);
      const to=b.map((x,j)=>x+C.faceDistance*n[j]);
      same(M.rot(M.axisAngle(n,-pi/5),from),to,5e-8);
    }
  }
}
console.log('Verified group closure, the collision-free orbit, all 12 faces, '+total+' rays and '+crossings+' paired 36-degree wall crossings. Longest crossing count '+maxCrossings+'.');
