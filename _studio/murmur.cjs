// Run a flight with four different placements, a reversal and a window closing in transit.
'use strict';
const assert=require('node:assert/strict');
const {Flock,population,route}=require('../murmur/flight.js');
const flock=new Flock(), ids=new Set(flock.birds);
const a={x:0,y:0,w:512,h:512};
const count=()=>flock.birds.reduce((sum,b)=>sum+b.side,0);
function run(frames){
  for(let i=0;i<frames;i++){
    flock.step(i%3===0?.061:.022);
    for(const b of flock.birds){
      assert.ok(ids.has(b));assert.ok(b.side===0||b.side===1);
      assert.ok(b.x>=0&&b.x<=1&&b.y>=0&&b.y<=1);
    }
  }
  assert.equal(flock.birds.length,population);
  assert.equal(flock.pack().length,6*population);
  assert.ok(flock.pack().every(Number.isFinite));
}
for(const [x,y] of [[1,0],[0,1],[-1,0],[0,-1]]){
  assert.deepEqual(route(a,{...a,x:512*x,y:512*y}),[x,y]);
  flock.vector=[x,y];
  flock.divide();run(164);assert.equal(count(),Math.floor(population/2));
  flock.summon(1);run(164);assert.equal(count(),population);
  flock.summon(0);run(50);
  assert.ok(count()>0&&count()<population);
  flock.summon(1);run(164);assert.equal(count(),population);
  flock.summon(0);run(164);assert.equal(count(),0);
  flock.summon(1);run(58);flock.reunite();run(35);assert.equal(count(),0);
}
console.log('Murmur | All',population,'birds accounted for at four edges, including reversals and sudden closures.');
