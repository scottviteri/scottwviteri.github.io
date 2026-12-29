// Only an explicit download may fetch weights. When restoring a saved
// copy the worker stops if a cache entry disappears during startup.
const SkyChoice = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cacheName = 'sky-musicar-7a864a793d29', expectedParts = 9;
  function attach(button, history, received, changed) {
    const dialog = $('download'), label = button.querySelector('span');
    const load = $('load-model'),
      cancel = $('cancel-model'),
      hide = $('hide-model');
    const save = $('cache-model'),
      remove = $('remove-model');
    const notice = $('model-notice'),
      meter = $('model-progress');
    let worker = null, stalled, messageTimer, stored = 0;
    const isReady = () => button.dataset.state === 'ready';
    function state(value, title) {
      button.dataset.state = value;
      button.title = title;
      button.setAttribute('aria-label', title);
      button.setAttribute('aria-controls', isReady() ? 'partners' : 'download');
      label.textContent = 'MusicAr-L';
    }
    function say(message) {
      clearTimeout(messageTimer);
      notice.textContent = message;
      notice.hidden = false;
      messageTimer = setTimeout(() => {
        notice.hidden = true;
      }, 4800);
    }
    function showStored(parts) {
      stored = parts;
      remove.hidden = !stored || !!(worker && !isReady());
    }
    async function checkCache() {
      try {
        showStored((await caches.has(cacheName)) ? (await (await caches.open(cacheName)).keys()).length : 0);
      } catch {
        save.checked = false;
        save.disabled = true;
        showStored(0);
      }
      return stored;
    }
    function stop() {
      clearTimeout(stalled);
      worker?.terminate();
      worker = null;
      delete button.dataset.context;
      delete button.dataset.pending;
      $('reading').textContent = $('storage-model').textContent = '';
      state('idle', 'Load MusicAr-L for a duet');
      if (dialog.open) dialog.close();
      checkCache();
    }
    function fail() {
      stop();
      state('error', 'Retry MusicAr-L');
      say('MusicAr-L unavailable. Play solo or tap MusicAr-L to retry.');
      changed(false);
    }
    function progress(percent) {
      clearTimeout(stalled);
      stalled = setTimeout(fail, 90000);
      meter.value = percent;
      $('model-amount').textContent = 'Loading · ' + percent + '%';
      state('loading', 'Loading MusicAr-L · ' + percent + '%');
      label.textContent = 'Load ' + percent + '%';
    }
    function reading(context, pending) {
      button.dataset.context = String(context);
      button.dataset.pending = String(pending);
      const status =
        pending > 0
          ? 'MusicAr-L is reading ' + pending + ' more ' + (pending === 1 ? 'note' : 'notes') + '…'
          : '';
      $('reading').textContent = status;
      const old = label.textContent;
      if (pending > 12) {
        const progress = Math.floor((100 * context) / (context + pending));
        const title = 'Read ' + progress + '%';
        if (old !== title) label.textContent = title;
      } else if (old !== 'MusicAr-L') {
        label.textContent = 'MusicAr-L';
      }
    }
    function begin(cacheOnly = false) {
      notice.hidden = true;
      $('storage-model').textContent = '';
      load.hidden = true;
      save.disabled = true;
      hide.hidden = meter.hidden = $('model-amount').hidden = false;
      cancel.textContent = 'Cancel loading';
      progress(0);
      try {
        const task = (worker = new Worker('large/worker.js?v=16'));
        remove.hidden = true;
        task.onmessage = ({data}) => {
          if (task !== worker) return;
          if (data.error) return fail();
          if (data.percent !== undefined) return progress(data.percent);
          if (data.ready) {
            clearTimeout(stalled);
            state('ready', 'MusicAr-L · Duet options · 2,048-note window');
            reading(0, history.size);
            worker.postMessage({sync: history.delta()});
            if (dialog.open) dialog.close();
            showStored(data.saved ? expectedParts : stored);
            changed(true);
            const note = history.size > 12 ? 'Listening to earlier notes…' : 'Ready to play';
            say(
              save.checked && !data.saved ? 'MusicAr-L ready · Download wasn’t saved' : 'MusicAr-L · ' + note
            );
            return;
          }
          const status = data.status || data;
          reading(status.context, status.pending);
          if (data.id !== undefined) received(data);
        };
        task.onerror = () => {
          if (task === worker) fail();
        };
        task.postMessage({load: true, cacheOnly, cacheName: save.checked ? cacheName : null});
        if (dialog.open) hide.focus();
      } catch {
        fail();
      }
    }
    function choose() {
      if (worker) {
        if (!isReady()) dialog.showModal();
        return;
      }
      const retry = button.dataset.state === 'error';
      notice.hidden = true;
      state('confirm', 'Load MusicAr-L for a duet');
      hide.hidden = meter.hidden = $('model-amount').hidden = true;
      load.hidden = false;
      load.textContent = 'Load 269 MB';
      cancel.textContent = 'Play solo';
      save.disabled = false;
      save.checked = true;
      $('storage-model').textContent = '';
      dialog.showModal();
      dialog.scrollTop = 0;
      // WebKit may scroll to the focused button after the dialog opens.
      setTimeout(() => (dialog.scrollTop = 0));
      function describeLoad() {
        if (!dialog.open || worker) return;
        load.textContent = !save.checked || !stored ? 'Load 269 MB' :
          stored === expectedParts ? (retry ? 'Retry download' : 'Load saved model') : 'Resume download';
      }
      save.onchange = describeLoad;
      checkCache().then(describeLoad);
    }
    load.onclick = () => begin();
    hide.onclick = () => dialog.close();
    cancel.onclick = stop;
    dialog.oncancel = e => {
      e.preventDefault();
      stop();
    };
    remove.onclick = async () => {
      try {
        await caches.delete(cacheName);
        showStored(0);
        $('storage-model').textContent = isReady()
          ? 'Download removed. MusicAr-L stays active until you leave this page.'
          : 'Download removed.';
      } catch {
        $('storage-model').textContent = 'This browser couldn’t remove the download.';
      }
    };
    save.checked = true;
    state('idle', 'Load MusicAr-L for a duet');
    checkCache().then(parts => {
      if (parts === expectedParts && button.dataset.state === 'idle') begin(true);
    });
    return {
      choose,
      say,
      isReady,
      checkCache,
      send(data) {
        if (isReady()) worker.postMessage(data);
      },
    };
  }
  return {attach};
})();
