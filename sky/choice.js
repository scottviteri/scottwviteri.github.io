// Opt-in model download. Merely visiting the garden never requests it.
// The small worker remains available during loading and on a slow turn.
const SkyChoice = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cacheName = 'sky-musicar-7a864a793d29';
  function attach(select, history, received, unavailable) {
    // Ignore a restored form value after refresh. Model loading is always
    // an explicit choice, even if the files have been kept on this device.
    select.value = 'quartet';
    const dialog = $('download'),
      option = select.querySelector('option[value=musicar]');
    const load = $('load-model'),
      cancel = $('cancel-model'),
      hide = $('hide-model');
    const save = $('cache-model'),
      remove = $('remove-model');
    const notice = $('model-notice'),
      meter = $('model-progress');
    let worker = null,
      ready = false,
      previous = 'quartet',
      small = 'loading';
    let stalled,
      messageTimer,
      stored = false,
      parts = 0;
    const selected = () => select.value === 'musicar';
    const isReady = () => selected() && ready;
    function say(message) {
      clearTimeout(messageTimer);
      notice.textContent = message;
      notice.hidden = false;
      messageTimer = setTimeout(() => {
        notice.hidden = true;
      }, 4800);
    }
    function showStored(value) {
      stored = value;
      remove.hidden = !stored || !!(worker && !ready);
    }
    async function checkCache() {
      try {
        showStored(await caches.has(cacheName));
        parts = stored ? (await (await caches.open(cacheName)).keys()).length : 0;
      } catch {
        save.checked = false;
        save.disabled = true;
      }
    }
    function label() {
      load.textContent =
        !save.checked || !parts ? 'Load 269 MB' : parts === 9 ? 'Load saved model' : 'Resume download';
    }
    function stop() {
      clearTimeout(stalled);
      worker?.terminate();
      worker = null;
      ready = false;
      option.textContent = 'MusicAr-L';
      delete select.dataset.context;
      delete select.dataset.pending;
      $('reading').textContent = $('storage-model').textContent = '';
      showStored(stored);
    }
    function restore() {
      stop();
      // Closing returns focus to the menu. WebKit won't report a later pick
      // of the partner it finds selected there, so change it back first.
      select.value = previous === 'quartet' && small === 'fallback' ? 'original' : previous;
      if (dialog.open) dialog.close();
      select.dataset.state = small;
      select.title = 'How the other flower improvises';
      checkCache();
    }
    function fail() {
      previous = 'quartet';
      restore();
      const fallback = small === 'fallback' ? 'Original' : 'Quartet AI';
      select.title = 'MusicAr-L unavailable. ' + fallback + ' is active.';
      say('MusicAr-L couldn’t load. ' + fallback + ' is playing.');
      unavailable();
    }
    function progress(percent) {
      clearTimeout(stalled);
      stalled = setTimeout(fail, 90000);
      meter.value = percent;
      $('model-amount').textContent = 'Loading · ' + percent + '%';
      option.textContent = 'Load ' + percent + '%';
      select.title = 'Loading MusicAr-L · ' + percent + '%. Choose a different partner to cancel.';
    }
    function reading(context, pending) {
      select.dataset.context = String(context);
      select.dataset.pending = String(pending);
      const status =
        pending > 0
          ? 'MusicAr-L is reading ' + pending + ' more ' + (pending === 1 ? 'note' : 'notes') + '…'
          : '';
      $('reading').textContent = status;
      const old = option.textContent;
      if (pending > 12) {
        const progress = Math.floor((100 * context) / (context + pending));
        const title = 'Read ' + progress + '%';
        if (old !== title) option.textContent = title;
      } else if (old !== 'MusicAr-L') {
        option.textContent = 'MusicAr-L';
      }
    }
    function begin() {
      load.hidden = true;
      save.disabled = true;
      hide.hidden = meter.hidden = $('model-amount').hidden = false;
      cancel.textContent = 'Cancel download';
      select.dataset.state = 'loading';
      progress(0);
      try {
        const task = (worker = new Worker('large/worker.js?v=13'));
        remove.hidden = true;
        task.onmessage = ({data}) => {
          if (task !== worker) return;
          if (data.error) return fail();
          if (data.percent !== undefined) return progress(data.percent);
          if (data.ready) {
            clearTimeout(stalled);
            ready = true;
            option.textContent = 'MusicAr-L';
            select.dataset.state = 'ready';
            reading(0, history.size);
            select.title = 'MusicAr-L · local · 2,048-note window';
            worker.postMessage({sync: history.delta()});
            if (dialog.open) dialog.close();
            showStored(data.saved || stored);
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
        task.postMessage({load: true, cacheName: save.checked ? cacheName : null});
        hide.focus();
      } catch {
        fail();
      }
    }
    function choose() {
      stop();
      notice.hidden = true;
      if (!selected()) {
        previous = select.value;
        select.dataset.state = small;
        select.title = 'How the other flower improvises';
        return;
      }
      select.dataset.state = 'confirm';
      hide.hidden = meter.hidden = $('model-amount').hidden = true;
      load.hidden = false;
      load.textContent = 'Load 269 MB';
      cancel.textContent = 'Go back';
      save.disabled = false;
      save.checked = true;
      dialog.showModal();
      dialog.scrollTop = 0;
      // WebKit scrolls down to the focused button a moment later.
      setTimeout(() => (dialog.scrollTop = 0));
      checkCache().then(label);
    }
    save.onchange = label;
    load.onclick = begin;
    hide.onclick = () => dialog.close();
    cancel.onclick = restore;
    dialog.oncancel = e => {
      e.preventDefault();
      restore();
    };
    remove.onclick = async () => {
      try {
        await caches.delete(cacheName);
        showStored(false);
        $('storage-model').textContent = ready
          ? 'Download removed. You can still play until you switch partners.'
          : 'Download removed.';
      } catch {
        $('storage-model').textContent = 'This browser couldn’t remove the download.';
      }
    };
    return {
      choose,
      selected,
      isReady,
      checkCache,
      send(data) {
        if (isReady()) worker.postMessage(data);
      },
      small(state) {
        small = state;
        if (state === 'fallback') {
          select.querySelector('option[value=quartet]').disabled = true;
          if (select.value === 'quartet') {
            select.value = 'original';
            select.title = 'Quartet unavailable. The original partner is active.';
          }
        }
        if (!selected()) select.dataset.state = state;
      },
    };
  }
  return {attach};
})();
