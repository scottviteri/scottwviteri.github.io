// Reuse the exact browser kernels and weight files without a server.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
function load(dir) {
  const api = require(path.join(dir, 'network.js'));
  const read = file => fs.readFileSync(path.join(dir, file));
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  const man = read('manifest.json');
  assert.equal(sha(man), api.manifestSHA);
  const manifest = JSON.parse(man);
  const {weights, network} = api.arena(manifest, new WebAssembly.Module(read('music.wasm')));
  let pos = 0;
  for (const part of manifest.parts) {
    const buf = read(part.file);
    assert.equal(buf.length, part.bytes);
    assert.equal(sha(buf), part.sha256);
    weights.set(buf, pos);
    pos += buf.length;
  }
  assert.equal(pos, weights.length);
  return network();
}
module.exports = load;
