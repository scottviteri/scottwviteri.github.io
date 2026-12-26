// Check the lattice independently of its renderer.
'use strict';
const assert = require('node:assert/strict');
const {Crystal,get,coords,start,index,derive,geneString,valid,read,neighbours} = require('../aftergrowth/life.js');
const limit=162;
const sample = new Crystal();
const stem=Array(12).fill(1);
assert.equal(sample.grow(stem,limit).total,1+6*limit);
assert.equal(sample.grow(Array(12).fill(0),limit).total,1);
assert.equal(sample.grow(Array(12).fill(255),limit).total,1+3*limit*(limit+1));
assert.equal(sample.grow(derive(93),limit).total,32647);
assert.equal(sample.steps.at(-1),sample.total);
assert.ok(!valid('deadbeef'));
assert.ok(!valid('a'.repeat(23)+'z'));
for(let r=-limit;r<=limit;r+=3)for(let q=-limit;q<=limit;q+=3){
  const i=index(q,r);
  assert.equal(get(...coords(i)),i);
}
let births=0;
const seedPositions=[start,index(21,-5),index(39,44),index(20,-36)];
for(const seed of [93,38,13,63,44,51,6,25,9,2,29,61,19,66,17,1,22,5]){
  const rule=derive(seed);
  assert.ok(valid(geneString(rule)));
  assert.deepEqual(read(geneString(rule)),rule);
  for(const seeds of [[start],seedPositions]){
    sample.grow(rule,limit,seeds);
    const {when,energy,mode,steps,total,order}=sample;
    assert.deepEqual(when,new Crystal().grow(rule,limit,[...seeds].reverse()).when);
    assert.equal(steps[0],seeds.length);
    assert.equal(steps.at(-1),total);
    assert.equal(new Set(order.subarray(0,total)).size,total);
    for(let j=seeds.length;j<total;j++){
      const i=order[j],t=when[i];
      assert.ok(t>0&&t<=limit&&steps[t-1]<=j&&j<steps[t]);
      assert.ok((rule[(t-1)%12]>>mode[i])&1);
      assert.ok(neighbours.some(d=>when[i+d]===t-1&&energy[i+d]>energy[i]));
      if(seeds.length===1){
        const r=Math.floor(i/421)-210,q=i%421-210;
        assert.equal(when[index(-r,q+r)],t);
      }
      births++;
    }
  }
}
console.log('Aftergrowth |',births,'births, rotation, seed order, coordinates, switch encodings and timeline checked.');
