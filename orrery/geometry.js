/* A Single Sun — geometry of the spherical quotient.
   Vectors in the sky have three coordinates. Quaternions have a fourth
   coordinate, their real part, at the end. The curvature radius is one. */
(() => {
  'use strict';
  const { sin, cos, acos, asin, hypot, PI } = Math;
  const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
  const scale = (a, k) => a.map(x => x * k);
  const unit = a => scale(a, 1 / hypot(...a));
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x*b[i], 0);
  const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
  const inv = ([x,y,z,w]) => [-x,-y,-z,w]; // for unit quaternions
  function mul([x,y,z,w], [a,b,c,d]) {
    return [w*a+d*x+y*c-z*b, w*b+d*y+z*a-x*c, w*c+d*z+x*b-y*a, w*d-x*a-y*b-z*c];
  }
  const rot = (q, v) => mul(mul(q, [...v,0]), inv(q)).slice(0,3);
  const axisAngle = (n, t) => [...scale(n, sin(t/2)), cos(t/2)];
  function arc(a, b) {
    const w = dot(a,b) + 1;
    if (w < 1e-8) return axisAngle(unit(cross(a, Math.abs(a[1]) < .9 ? [0,1,0] : [1,0,0])), PI);
    return unit([...cross(a,b), w]);
  }
  function slerp(a, b, t) {
    let d = dot(a,b);
    if (d < 0) {d = -d; b = scale(b,-1);}
    const theta = acos(clamp(d));
    if (theta < .0001) return b;
    const x = sin((1-t)*theta), y = sin(t*theta);
    return unit(a.map((v,i) => v*x + b[i]*y));
  }

  // The 120 unit quaternions of I*. The last 96 are the even permutations
  // of (0, ±1/2, ±φ/2, ±1/(2φ)). Left multiplication is the deck action.
  function icosians() {
    const group = [[0,0,0,1],[0,0,0,-1]];
    for (let i=0; i<3; i++) for (const sign of [1,-1]) {
      const q = [0,0,0,0];
      q[i] = sign;
      group.push(q);
    }
    for (let i=0; i<16; i++) group.push([1,2,4,8].map(bit => (i & bit) ? .5 : -.5));
    const permute = xs => xs.length ? xs.flatMap(x =>
      permute(xs.filter(y => y!==x)).map(p => [x,...p])) : [[]];
    const phi = (1+Math.sqrt(5))/2;
    for (const p of permute([0,1,2,3])) {
      const inversions = p.reduce((sum,x,i) => sum + p.slice(i+1).filter(y => y<x).length, 0);
      if (inversions%2) continue;
      for (let i=0; i<8; i++) {
        const values = [0, (i&1 ? .5 : -.5), (i&2 ? .5 : -.5)*phi, (i&4 ? .5 : -.5)/phi];
        group.push(p.map(j => values[j]));
      }
    }
    return group;
  }
  const group = icosians();
  const opposite = group.map(a => group.findIndex(b => dot(a,b)<-.999999));
  // A chosen great circle that stays clear of all 120 images and their rings.
  // At t = 1 we reach -start, the same place and frame in the quotient.
  const start = [...scale(unit([.153,.031,1]), -sin(.157)), cos(.157)];
  const tangent = unit([-.7864683826599892,.6092427867465015,.10144313615783683,0]);
  const eye = t => start.map((x,i) => x*cos(PI*t) + tangent[i]*sin(PI*t));
  const radius = .043;
  const ringAxis = unit([-.39,.87,.265]);
  const duration = 6;
  function paths(t) {
    // In the observer's frame q*(i,j,k), the great circle from q to g
    // starts in direction Im(q⁻¹g)/|Im(q⁻¹g)| and has length acos Re(q⁻¹g).
    const qInv = inv(eye(t));
    return group.map((g,i) => {
      const c = mul(qInv,g), d = acos(clamp(c[3])), r = sin(d);
      return {i, c, d, dir: scale(c.slice(0,3),1/r), delay: duration*d/PI,
              angular: asin(sin(radius)/r), other:opposite[i]};
    });
  }
  // Stereographic projection makes a round apparent disk a round image,
  // including near the edge of the field. cx, cy and f are in CSS pixels.
  function project({w,h,f,cx,cy,look}, lifted) {
    const undo = inv(look);
    for (const p of lifted) {
      const a = p.view = rot(undo,p.dir);
      const z = Math.max(.00001, a[2]+cos(p.angular));
      p.x = cx+2*f*a[0]/z;
      p.y = cy-2*f*a[1]/z;
      p.r = 2*f*sin(p.angular)/z;
      p.on = a[2]+cos(p.angular) > 0 && p.x+p.r>0 && p.x-p.r<w && p.y+p.r>0 && p.y-p.r<h;
    }
  }
  function unproject({cx,cy,f},x,y) {
    const a = (x-cx)/f, b = (cy-y)/f, r = (a*a+b*b)/4;
    return [a/(1+r), b/(1+r), (1-r)/(1+r)];
  }
  window.Fold = {clamp,scale,unit,dot,cross,inv,mul,rot,arc,axisAngle,slerp,group,opposite,
                 eye,radius,ringAxis,duration,paths,project,unproject};
})();
