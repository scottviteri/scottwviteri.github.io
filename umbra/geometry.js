// Coordinates are right-handed with front toward +Z. Each shadow is a binary orthographic image.
// In photo coordinates the first row is at the top, the first column at the left.
(function (scope) {
  'use strict';
  const n = 19, area = n*n, len = n*n*n;
  const zeros = () => new Uint8Array(3*area);
  const index = (x, y, z) => x + n*y + area*z;
  const inside = (x,y,z) => x>=0 && x<n && y>=0 && y<n && z>=0 && z<n;
  const xyz = i => [i%n,Math.floor(i/n)%n,Math.floor(i/area)];
  const rays = Array.from({length:3*area},()=>[]);
  const keys = Array.from({length:len}, (_,i) => {
    const [x,y,z] = xyz(i);
    const ids = [(n-1-y)*n+x, area+(n-1-y)*n+n-1-z, 2*area+z*n+x];
    ids.forEach(k=>rays[k].push(i));
    return ids;
  });
  function measure(volume) {
    const counts = zeros();
    for(let i=0;i<len;i++) if(volume[i]) for(const r of keys[i]) counts[r]++;
    return counts;
  }
  function occupied(counts) { return counts.map(x=>x>0?1:0); }
  function rand(i) {
    i = Math.imul(279470273, i+137);
    i ^= i>>>16;
    i = Math.imul(0x45d9f3b,i);
    return ((i ^ (i>>>16))>>>0)/4294967296;
  }
  // The intersection of the three extrusions is the largest possible solid. Its projected
  // pixels are exactly the requests that can coexist without adding any new shadow pixels.
  function solve(mask) {
    const full = new Uint8Array(len);
    const cubes = [];
    const counts = zeros();
    for(let i=0;i<len;i++) {
      const [a,b,c] = keys[i];
      if(mask[a] && mask[b] && mask[c]){
        full[i]=1; cubes.push(i);
        counts[a]++; counts[b]++; counts[c]++;
      }
    }
    const seen = occupied(counts);
    const missing = [];
    for(let p=0;p<mask.length;p++) if(mask[p] && !seen[p]) missing.push(p);
    // Greedy thinning, not a minimum cover. An erased block leaves another witness
    // for each of the three occupied pixels. The final set is inclusion-minimal.
    const density = new Float32Array(len);
    for(const i of cubes){
      const [a,b,c] = keys[i];
      density[i] = Math.min(counts[a],counts[b],counts[c]) + rand(i)*7;
    }
    const order = [];
    cubes.sort((i,j)=>density[j]-density[i]);
    for(const i of cubes) {
      const [a,b,c] = keys[i];
      if(counts[a]>1 && counts[b]>1 && counts[c]>1) {
        order.push(i); counts[a]--;counts[b]--;counts[c]--;
      }
    }
    return {full,seen,missing,order,total:cubes.length};
  }
  function carve(solution, amount) {
    const v = solution.full.slice();
    const removed = Math.round(solution.order.length * Math.max(0,Math.min(1,amount)));
    for(let j=0;j<removed;j++) v[solution.order[j]]=0;
    return {volume:v, count:solution.total-removed};
  }
  // Make the requested pixels possible by adding supporting rays. Each added pixel has
  // an immediate witness. Prefer to help other still unsupported rays with each step.
  function extend(mask) {
    const result=mask.slice();
    const supported=solve(mask).seen;
    for(let r=0;r<mask.length;r++) if(result[r] && !supported[r]){
      let best=Infinity, winner;
      for(const i of rays[r]) {
        let cost=0;
        for(const k of keys[i]) cost += !result[k] ? 10 : !supported[k] ? -1 : 0;
        const [x,y,z]=xyz(i);
        cost += ((x-9)**2 + (y-9)**2 + (z-9)**2)/300;
        if(cost<best){best=cost; winner=i;}
      }
      for(const k of keys[winner]) {result[k]=1;supported[k]=1;}
    }
    return result;
  }
  function shape(fn) {
    return Uint8Array.from({length:area},(_,i)=>+!!fn(i%n-9,Math.floor(i/n)-9));
  }
  function from(a,b,c) {
    const mask = zeros();
    [a,b,c].forEach((f,j)=>mask.set(shape(f),j*area));
    return solve(mask).seen;
  }
  const heart=(x,y)=> {
    const a=Math.abs(x);
    return y < -2 ? (a-4)**2+(y+3.8)**2<=22 : a<=Math.min(8,8.65-.99*y);
  };
  const halo=(x,y)=>x*x+y*y<=80 && x*x+y*y>=9;
  const coin=(x,y)=>x*x+y*y<75;
  const star=(x,y)=>Math.abs(x)<4 || Math.abs(y)<6;
  const dome=(x,y)=>y>=0 || x*x+y*y<74;
  const arch=(x,y)=>dome(x,y) && (y<0? x*x+y*y>15 : Math.abs(x)>=4);
  const stairs=(x,y)=>y>=Math.floor((x+9)/4)*4-8;
  const weave=(x,y)=>Math.abs(x-y)<4||Math.abs(x+y)<4;
  const ripple=(x,y)=>Math.abs(y-4.3*Math.cos(x*.55))<4.15 || Math.abs(x)<2;
  const checker=(x,y)=>(Math.floor((x+10)/4)+Math.floor((y+10)/4))%2===0;
  const raw=(x,y)=>Math.abs(x)<=8&&Math.abs(y)<=8;
  const presets=[
    ['Sweet spot',from(heart,halo,star)],
    ['Arcade',from(arch,stairs,(x,y)=>raw(x,y) && (Math.abs(x)>5||Math.abs(y)>5))],
    ['Over & under',from(weave,coin,ripple)],
    ['Negative space',from(halo,halo,halo)],
    ['Switchboard',from(checker,weave,checker)],
    ['Fresh block',from(raw,raw,raw)]
  ];
  function pack(mask, amount) {
    const bytes = new Uint8Array(1+Math.ceil(mask.length/8));
    bytes[0] = Math.min(100, Math.round(amount*100));
    mask.forEach((v,k) => bytes[1+(k>>3)] |= (v&1)<<(k%8));
    return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  }
  function unpack(hash) {
    if (!/^[A-Za-z0-9_-]{183}$/.test(hash)) return;
    try {
      const bytes = atob(hash.replaceAll('-','+').replaceAll('_','/'));
      if(bytes.length!==137||bytes.charCodeAt(0)>100) return;
      const mask = zeros();
      for(let k=0;k<mask.length;k++) mask[k]=(bytes.charCodeAt(1+(k>>3))>>(k%8))&1;
      return {mask,amount:bytes.charCodeAt(0)/100};
    }catch{}
  }
  const api={n,area,len,index,inside,xyz,keys,measure,occupied,solve,carve,extend,from,presets,pack,unpack};
  if (typeof module!=='undefined' && module.exports) module.exports = api;
  else scope.Shadows=api;
})(globalThis);
