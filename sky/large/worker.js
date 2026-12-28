// One isolated worker owns weights, inference and short-lived note state.
// The optional Cache Storage entry contains only verified public weight files.
'use strict';
importScripts('../music.js?v=11', '../piano.js?v=11', '../timing.js?v=12', '../harmony.js?v=8', 'network.js?v=4', 'line.js?v=10', 'continuation.js?v=11', 'session.js?v=12');
let active,
  scheduled = false,
  started = false,
  lastProgress = -1;
const fail = () => {
  postMessage({error: true});
  close();
};

async function digest(data) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
}

async function get(file) {
  const r = await fetch(file, {cache: 'no-store', credentials: 'omit'});
  if (!r.ok) throw Error('File unavailable');
  return r;
}

function progress(bytes) {
  const percent = Math.min(99, Math.floor((100 * bytes) / SkyNetwork.bytes));
  if (percent !== lastProgress) postMessage({percent});
  lastProgress = percent;
}

async function read(response, weights, offset, part) {
  let used = 0;
  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      if (used + value.length > part.bytes) return false;
      weights.set(value, offset + used);
      used += value.length;
      progress(offset + used);
    }
  } else {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== part.bytes) return false;
    weights.set(bytes, offset);
    used = bytes.length;
    progress(offset + used);
  }
  return used === part.bytes && (await digest(weights.subarray(offset, offset + used))) === part.sha256;
}

async function load(cacheName, cacheOnly) {
  if (!self.crypto?.subtle || !self.WebAssembly) throw Error('Unsupported');
  const wasm = await WebAssembly.compile(await (await get('music.wasm?v=4')).arrayBuffer());
  const source = await (await get('manifest.json?v=4')).arrayBuffer();
  if ((await digest(source)) !== SkyNetwork.manifestSHA) throw Error('Model version mismatch');
  const manifest = JSON.parse(new TextDecoder().decode(source));
  const {weights, network} = SkyNetwork.arena(manifest, wasm);
  let cache,
    offset = 0,
    cached = 0;
  if (cacheName) {
    try {
      const {quota, usage} = (await navigator.storage?.estimate?.()) || {};
      if (!quota || quota - usage > SkyNetwork.bytes + 64000000 || (await caches.has(cacheName)))
        cache = await caches.open(cacheName);
    } catch {
      /* This tab can still play without a persistent download. */
    }
  }
  for (const part of manifest.parts) {
    const url = new URL(part.file, location.href).href;
    let found = false;
    try {
      const saved = await cache?.match(url);
      if (saved) found = await read(saved, weights, offset, part);
    } catch {
      /* A partial cache entry can be fetched again. */
    }
    if (!found) {
      if (cacheOnly) throw Error('Saved weights unavailable');
      if (!(await read(await get(url), weights, offset, part))) throw Error('Incomplete weights');
      if (cache) {
        try {
          await cache.put(
            url,
            new Response(weights.subarray(offset, offset + part.bytes), {
              headers: {'Content-Type': 'application/octet-stream'},
            })
          );
        } catch {
          cache = null;
        }
      }
    } else cached += part.bytes;
    offset += part.bytes;
  }
  if (offset !== SkyNetwork.bytes) throw Error('Missing weights');
  active = SkySession.session(network(), {singleTrack: true});
  postMessage({ready: true, cached, saved: !!cache});
}

// Yield to interruptions after every note, even when catching up on a
// long session. Stream partial answers so one late note cannot delay a beat.
const tasks = new MessageChannel();
function schedule() {
  if (!scheduled && active?.more()) {
    scheduled = true;
    tasks.port2.postMessage(0);
  }
}
tasks.port1.onmessage = () => {
  scheduled = false;
  if (!active?.more()) return;
  try {
    const result = active.advance();
    const status = active.status();
    if (result && (result.notes.at(-1).offset > 0 || result.done)) postMessage({...result, ...status});
    else if (result?.forecast !== undefined) postMessage({id: result.id, forecast: result.forecast, ...status});
    else if (!result && status.pending % 8 === 0) postMessage({status});
    schedule();
  } catch {
    fail();
  }
};
onmessage = ({data}) => {
  if (data.load && !started) {
    started = true;
    load(data.cacheName, data.cacheOnly).catch(fail);
    return;
  }
  if (!active) return;
  try {
    if (data.reset) active.reset();
    if (data.cancel) active.cancel();
    if (data.sync) active.sync(data.sync);
    if (data.input) active.plan(data.id, data.input);
    schedule();
  } catch {
    fail();
  }
};
