// The processor only sees short lists of note events. A failed download
// or unsupported worker must leave the original partner playable.
'use strict';
importScripts('quartet.js?v=3', 'harmony.js?v=8', 'phrasing.js?v=12');
let model;
const ready = fetch('weights.json?v=3')
  .then(r => {
    if (!r.ok) throw Error('Model unavailable');
    return r.json();
  })
  .then(tensors => {
    model = Quartet.load(tensors);
    postMessage({ready: true});
  })
  .catch(() => postMessage({error: true}));

onmessage = async ({data}) => {
  await ready;
  if (!model) return;
  try {
    const notes = SkyPhrasing.plan(model, data.input);
    postMessage({id: data.id, notes});
  } catch {
    postMessage({error: true});
  }
};
