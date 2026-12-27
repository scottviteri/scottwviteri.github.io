// Record only the instrument. PCM is playable immediately and needs no
// browser-specific encoder, remote service, microphone, or permission prompt.
const SkyRecorder = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const pad = n => String(n).padStart(2, '0');
  const clock = seconds => Math.floor(seconds / 60) + ':' + pad(Math.floor(seconds % 60));

  function wave(parts, bytes, rate) {
    const data = new DataView(new ArrayBuffer(44));
    function text(offset, word) {
      for (let i = 0; i < word.length; i++) data.setUint8(offset + i, word.charCodeAt(i));
    }
    const word = (offset, value) => data.setUint16(offset, value, true);
    const size = (offset, value) => data.setUint32(offset, value, true);
    text(0, 'RIFF');
    size(4, 36 + bytes);
    text(8, 'WAVE');
    text(12, 'fmt ');
    size(16, 16);
    word(20, 1);
    word(22, 2);
    size(24, rate);
    size(28, rate * 4);
    word(32, 4);
    word(34, 16);
    text(36, 'data');
    size(40, bytes);
    return new Blob([data, ...parts], {type: 'audio/wav'});
  }

  // Keep the index separate from the audio so opening the garden never
  // loads the sound from earlier sessions. Only a chosen take is read.
  function library() {
    const temporary = new Map();
    const db = new Promise(resolve => {
      try {
        const request = indexedDB.open('sky-recordings', 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('takes', {keyPath: 'id'});
          request.result.createObjectStore('audio');
        };
        request.onsuccess = () => resolve(request.result);
        request.onblocked = request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    async function run(mode, operation) {
      const store = await db;
      return new Promise((resolve, reject) => {
        if (!store) {
          reject();
          return;
        }
        const tx = store.transaction(['takes', 'audio'], mode);
        tx.onabort = tx.onerror = reject;
        const request = operation(tx.objectStore('takes'), tx.objectStore('audio'));
        tx.oncomplete = () => resolve(request.result);
      });
    }
    const range = id => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
    return {
      list: () => run('readonly', takes => takes.getAll()).catch(() => []),
      append(take, packets) {
        // Some WebKit stores can clone bytes but reject Blob objects.
        // Commit the length and matching sound in one transaction.
        return run('readwrite', (takes, audio) => {
          takes.put(take);
          return audio.put(packets, [take.id, take.blocks]);
        });
      },
      retain: file => temporary.set(file.id, file),
      local: id => !temporary.has(id),
      async read({id, rate, blocks, bytes}) {
        const data =
          temporary.get(id)?.copies || (await run('readonly', (_, audio) => audio.getAll(range(id))));
        if (data.length < blocks) throw Error('Missing audio');
        return wave(data.slice(0, blocks).flat(), bytes, rate);
      },
      async erase(id) {
        if (!temporary.has(id) || temporary.get(id).stored) {
          await run('readwrite', (takes, audio) => {
            takes.delete(id);
            return audio.delete(range(id));
          });
        }
        temporary.delete(id);
      },
    };
  }

  // A fresh AudioContext after an interruption needs its own processor.
  const modules = new WeakMap();
  async function tap(audio, source, receive, error) {
    let node, close;
    if (audio.audioWorklet && window.AudioWorkletNode) {
      try {
        if (!modules.has(audio)) modules.set(audio, audio.audioWorklet.addModule('wave-worklet.js?v=3'));
        await modules.get(audio);
        node = new AudioWorkletNode(audio, 'sky-wave', {
          channelCount: 2,
          channelCountMode: 'explicit',
          outputChannelCount: [2],
        });
      } catch {
        /* Try the compatibility path below. */
      }
    }
    if (node) {
      let done;
      const flushed = new Promise(resolve => {
        done = resolve;
      });
      node.port.onmessage = ({data}) => (data === 'done' ? done() : receive(data));
      node.onprocessorerror = () => {
        done();
        error();
      };
      close = async () => {
        node.port.postMessage('finish');
        // A suspended audio thread (screen lock, app switch) may never answer.
        const timeout = setTimeout(done, 400);
        await flushed;
        clearTimeout(timeout);
        node.port.close();
      };
    } else {
      const pcm = new SkyPCM(receive);
      node = audio.createScriptProcessor(4096, 2, 2);
      node.onaudioprocess = ({inputBuffer: b}) => pcm.write(b.getChannelData(0), b.getChannelData(1));
      close = () => {
        node.onaudioprocess = null;
        pcm.flush();
      };
    }
    source.connect(node);
    node.connect(audio.destination);
    return {
      kind: node.port ? 'worklet' : 'compatibility',
      async stop() {
        await close();
        source.disconnect(node);
        node.disconnect();
      },
    };
  }

  function attach(music) {
    const record = $('record'),
      takes = $('takes'),
      label = record.querySelector('span');
    const dialog = $('library'),
      pick = $('take'),
      preview = $('preview'),
      save = $('save');
    const share = $('share'),
      store = library();
    let index = [],
      url,
      file,
      active,
      selection = 0;
    record.hidden = !music.supported;

    function count() {
      $('total').hidden = !index.length;
      $('total').textContent = index.length;
      takes.setAttribute('aria-label', 'Recordings (' + index.length + ')');
    }
    const loaded = store.list().then(rows => {
      index = rows.sort((a, b) => b.id - a.id);
      count();
    });

    function message(value) {
      $('message').hidden = !value;
      $('message').textContent = value;
    }
    function release() {
      selection++;
      preview.pause();
      music.preview(false);
      preview.removeAttribute('src');
      preview.load();
      save.removeAttribute('href');
      if (url) URL.revokeObjectURL(url);
      url = file = null;
      share.hidden = true;
      $('confirm').hidden = true;
    }
    async function choose() {
      release();
      const id = Number(pick.value);
      const current = selection;
      const take = index.find(t => t.id === id);
      if (!take) return;
      $('storage').textContent = store.local(id)
        ? 'Saved in this browser on this device. Download a copy to keep it if site data is cleared.'
        : 'This take is only in this tab. Download it before you leave or refresh.';
      try {
        const blob = await store.read(take);
        if (!dialog.open || current !== selection) return;
        url = URL.createObjectURL(blob);
        preview.src = save.href = url;
        save.download = take.name;
        if (navigator.share && navigator.canShare && window.File) {
          file = new File([blob], take.name, {type: blob.type});
          try {
            share.hidden = !navigator.canShare({files: [file]});
          } catch {
            share.hidden = true;
          }
        }
      } catch {
        message('Couldn’t open this take. Try reopening Recordings.');
      }
    }
    function populate() {
      $('empty').hidden = !!index.length;
      $('listen').hidden = !index.length;
      pick.replaceChildren(
        ...index.map(
          t =>
            new Option(
              new Date(t.id).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
                second: '2-digit',
              }) +
                ' · ' +
                clock(t.duration),
              t.id
            )
        )
      );
      if (index.length) choose();
      else release();
    }
    async function open(info = '') {
      await loaded;
      if (active) return;
      message(info);
      if (!dialog.open) dialog.showModal();
      populate();
    }
    $('close-library').onclick = () => dialog.close();
    dialog.onclose = release;
    preview.onplay = () => music.preview(true);
    preview.onpause = preview.onended = () => music.preview(false);
    pick.onchange = () => {
      message('');
      choose();
    };
    share.onclick = async () => {
      try {
        await navigator.share({files: [file]});
      } catch (e) {
        if (e.name !== 'AbortError') message('Sharing is unavailable. Try Download WAV.');
      }
    };
    $('erase').onclick = () => {
      $('confirm').hidden = false;
      $('keep').focus();
    };
    $('keep').onclick = () => {
      $('confirm').hidden = true;
      $('erase').focus();
    };
    $('remove').onclick = async () => {
      const id = Number(pick.value);
      try {
        await store.erase(id);
        index = index.filter(t => t.id !== id);
        count();
        message('');
        populate();
      } catch {
        message('The recording couldn’t be deleted.');
      }
    };
    takes.onclick = () => open();

    function newFile() {
      const id = Date.now();
      const date = new Date(id);
      const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join('');
      const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
      return {id, name: 'Garden-' + day + '-' + time + '.wav', bytes: 0, pending: [], copies: []};
    }

    // Checkpoint about every two seconds. If a phone closes the page, every
    // completed block is already playable. Roll over long files without a
    // gap. Keep a tab-local fallback in case storage fills during a take.
    function checkpoint(session, final) {
      const {rate, file} = session;
      const {id, name, bytes, pending} = file;
      if (!bytes) return;
      if (pending.length) {
        file.copies.push(new Blob(pending));
        file.pending = [];
      }
      const take = {id, name, bytes, rate, blocks: file.copies.length, duration: bytes / (rate * 4)};
      if (final) session.file = newFile();
      session.saved = session.saved.then(async () => {
        if (pending.length && !file.full) {
          try {
            await store.append(take, pending);
            file.stored = true;
          } catch {
            file.full = true;
          }
        }
        if (final) {
          if (file.full) store.retain(file);
          index.unshift(take);
          count();
        }
      });
    }

    async function finish(show = true, info = '') {
      const session = active;
      if (!session || session.closing) return;
      session.closing = true;
      record.disabled = true;
      label.textContent = 'Saving…';
      if (!show && session.file.pending.length) checkpoint(session, false);
      session.audio?.removeEventListener('statechange', interrupted);
      try {
        await session.ready;
        if (session.tap) await session.tap.stop();
      } catch {
        info ||= 'Recording was interrupted.';
      }
      music.capture(false);
      checkpoint(session, true);
      await session.saved;
      record.setAttribute('aria-pressed', 'false');
      record.removeAttribute('aria-label');
      record.title = 'Record the music';
      label.textContent = 'Record';
      record.disabled = takes.disabled = false;
      active = null;
      if (show && !document.hidden)
        open(info || (session.frames ? '' : 'No audio arrived. Please record a little longer.'));
    }

    function interrupted() {
      if (active?.audio?.state !== 'running') {
        finish(!document.hidden, 'Audio was interrupted. Any music captured so far is below.');
      }
    }

    async function start() {
      const session = (active = {file: newFile(), frames: 0, saved: loaded});
      record.disabled = takes.disabled = true;
      label.textContent = 'Starting…';
      try {
        const {audio, source, ready} = music.capture(true);
        session.rate = audio.sampleRate;
        session.ready = (async () => {
          await Promise.race([ready, new Promise(resolve => setTimeout(resolve, 1500))]);
          if (audio.state !== 'running') throw new Error('Audio suspended');
          session.tap = await tap(
            audio,
            source,
            packet => {
              if (session.closing && !session.tap) return;
              const file = session.file;
              file.pending.push(packet);
              file.bytes += packet.byteLength;
              session.frames += packet.byteLength / 4;
              if (!session.closing) {
                const time = clock(session.frames / session.rate);
                if (label.textContent !== time) label.textContent = time;
              }
              if (file.bytes >= session.rate * 4 * 300) checkpoint(session, true);
              else if (file.pending.length >= 24) checkpoint(session, false);
            },
            () => finish(true, 'Audio was interrupted. Any music captured so far is below.')
          );
        })();
        await session.ready;
        if (session.closing) return;
        session.audio = audio;
        audio.addEventListener('statechange', interrupted);
        record.dataset.method = session.tap.kind;
        record.disabled = false;
        record.setAttribute('aria-pressed', 'true');
        record.setAttribute('aria-label', 'Finish recording');
        record.title = 'Finish recording';
        label.textContent = '0:00';
      } catch {
        finish(true, 'Recording couldn’t start. Tap a note to enable sound, then try Record again.');
      }
    }
    record.onclick = () => (active ? finish() : start());
    window.addEventListener('pagehide', () => finish(false));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) preview.pause();
    });
    return {finish};
  }

  return {attach, wave};
})();
