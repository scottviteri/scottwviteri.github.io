// Replays, exact signal timing, legal actions and every ending.
'use strict';
const assert=require('node:assert/strict');
const {fresh,move,again,end,load,time,available,chorus}=require('../hotel/ledger.js');
const restored=state=>assert.deepEqual(load(JSON.stringify(state)),state);
function visit(state,...moves){
  for(const command of moves) {
    assert.ok(available(state).includes(command));
    state=move(state,command);restored(state);
  }
  return state;
}
assert.equal(time(0),'23:55');
assert.equal(time(4),'23:59');
assert.equal(time(5),'00:00');
const g=fresh();
assert.equal(move(g,'waltz'),g);
assert.equal(again(g),g);
assert.equal(end(g,'alone'),g);
assert.deepEqual(load('not valid'),g);
assert.deepEqual(load('{"nights":[],"moves":["light"]}'),g);
for(let t=1;t<=4;t++){
  const wait=n=>Array(n).fill('stay');
  const first=visit(g,...wait(t),'bell',...wait(4-t));
  assert.equal(first.phase,'midnight');
  const marked=again(first,'  Wait for me…  ');
  assert.equal(marked.nights[0].note,'Wait for me…');
  const second=visit(marked,'r1',...wait(t-1),'waltz',...wait(4-t));
  const third=again(second);
  assert.deepEqual(chorus(third,t,false),['bell','waltz']);
  const missed=visit(third,'r2',...wait(4));
  assert.equal(missed.phase,'midnight');
  const signal=visit(third,'r2',...wait(t-1),'light');
  assert.equal(signal.phase,'boat');
  assert.equal(signal.tide,t);
  const solo=end(signal,'alone');restored(solo);
  assert.equal(solo.ending,'alone');
  const more=again(signal);
  assert.ok(available(more).includes('hold'));
  const reunion=visit(more,...wait(t),'hold');
  assert.equal(reunion.phase,'together');
  for(const ending of ['keeper','aboard']){
    const final=end(reunion,ending);restored(final);
    assert.equal(final.ending,ending);assert.deepEqual(available(final),[]);
  }
}
console.log('The Last Hotel | All 3 endings and 4 possible signal times, missed crossings, notes and replay checked.');
