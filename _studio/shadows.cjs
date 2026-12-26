// Run with node _studio/shadows.cjs
const assert = require('node:assert/strict');
const {n,area,len,keys,solve,measure,occupied,extend,carve,pack,unpack,presets}=require('../umbra/geometry.js');
let seed=7331;
const random = () => ((seed = Math.imul(seed, 1664525)+1013904223 >>> 0)/4294967296);
function verify(mask) {
  const result=solve(mask);
  const original=occupied(measure(result.full));
  assert.deepEqual(original,result.seen);
  for(const p of result.missing) assert.equal(mask[p]-original[p],1);
  for(let i=0;i<len;i++){
    const allowed=keys[i].every(p=>mask[p]);
    assert.equal(allowed,!!result.full[i]);
  }
  for(const amount of [0,.01,.36,.81,1]){
    const {volume,count}=carve(result,amount);
    assert.equal(volume.reduce((a,b)=>a+b,0),count);
    const counts=measure(volume);
    assert.deepEqual(occupied(counts),original);
    if(amount===1)volume.forEach((v,i)=>{if(v) assert.ok(keys[i].some(p=>counts[p]===1));});
    assert.deepEqual(unpack(pack(mask,amount)),{mask,amount});
  }
  assert.equal(solve(original).missing.length,0);
  const more=extend(mask);
  assert.equal(solve(more).missing.length,0);
  assert.ok(mask.every((v,i)=>more[i]>=v));
}
for(const [name,mask] of presets){
  const result=solve(mask);
  console.log(name,result.total,carve(result,1).count);
  assert.equal(result.missing.length,0);
  verify(mask);
}
for(let i=0;i<100;i++)verify(Uint8Array.from({length:3*area},()=>random()<i*.01?1:0));
for(const bad of ['bad','<tag>','a'.repeat(182),'_'.repeat(183),'aaaaaaaa?','']) assert.equal(unpack(bad),undefined);
console.log('Checked every preset and 100 generated sets of three shadows.');
