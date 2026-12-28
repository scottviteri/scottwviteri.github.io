// Physical QWERTY positions, in MIDI pitches. Middle C has two fingerings.
// The 15 positions used by the painting and Quartet are a separate coordinate.
const SkyPiano = (() => {
  'use strict';
  const low = 45, high = 79;
  const keys = Array.from({length: high - low + 1}, (_, i) => low + i);
  const rows = [
    ['1234567890-=', [null,61,63,null,66,68,70,null,73,75,null,78]],
    ['QWERTYUIOP[]', [60,62,64,65,67,69,71,72,74,76,77,79]],
    ["ASDFGHJKL;'", [null,46,null,49,51,null,54,56,58,null,null]],
    ['ZXCVBNM,./', [45,47,48,50,52,53,55,57,59,60]],
  ];
  const punctuation = {
    '-':'Minus', '=':'Equal', '[':'BracketLeft', ']':'BracketRight', ';':'Semicolon',
    "'":'Quote', ',':'Comma', '.':'Period', '/':'Slash',
  };
  const code = key => punctuation[key] || (/^[0-9]$/.test(key) ? 'Digit' : 'Key') + key.toUpperCase();
  const names = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
  const name = key => names[key % 12] + (Math.floor(key/12) - 1);
  function fit(key) {
    while (key < low) key += 12;
    while (key > high) key -= 12;
    return key;
  }
  function degree(key, scale) {
    let best = 0;
    for (let i = 1; i < scale.keys.length; i++) {
      if (Math.abs(scale.keys[i] - key) < Math.abs(scale.keys[best] - key)) best = i;
    }
    return best - 7;
  }
  // The names follow the harmony, even for an inverted chord such as C/E.
  function chordName(notes, scale) {
    const types = {'0,4,7':'', '0,3,7':'m', '0,3,6':'°', '0,4,8':'+', '0,5,7':'sus4', '0,2,7':'sus2'};
    const label = k => scale.names[(k - scale.root + 120) % 12];
    for (const root of notes) {
      const intervals = notes.map(k => (k-root+120)%12).sort((a,b) => a-b).join(',');
      if (intervals in types)
        return label(root) + types[intervals] + (root === notes[0] ? '' : '/' + label(notes[0]));
    }
    return notes.map(label).join('·');
  }
  function chords(scale) {
    // With every semitone available, use the tonic's major-key family.
    // Counting alternate chromatic steps would just give whole-tone clusters.
    if (scale.size === 12) {
      const music = typeof require === 'function' ? require('./music.js') : SkyMusic;
      scale = music.tuning(scale.root, [0,2,4,5,7,9,11]);
    }
    const steps = scale.steps;
    const root = 48 + scale.root;
    const nth = i => root + steps[i % steps.length] + 12 * Math.floor(i / steps.length);
    return Array.from({length:8}, (_,i) => {
      let notes;
      if (steps.length === 7 || steps.join() === '0,2,4,6,8,10') notes = [nth(i), nth(i+2), nth(i+4)];
      else if (steps.join() === '0,2,5,7,10') {
        const shape = [[0,5,7],[2,5,10],[5,10,12],[7,10,14],[10,14,17]][i%5];
        notes = shape.map(n => root + n + (i >= 5 ? 12 : 0));
      } else {
        // Favor compact, in-scale thirds and fifths. Sparse scales may
        // need a fourth, second or sixth to supply three distinct pitches.
        const bass = nth(i);
        let best = -Infinity;
        for (let j=i+1; j<i+steps.length-1; j++) {
          for (let k=j+1; k<i+steps.length; k++) {
            const a = nth(j)-bass, b = nth(k)-bass;
            const score = (b===7 ? 4 : 0) + ([3,4].includes(a) ? 3 : 0)
              - Math.abs(3.5-a) - Math.abs(b-7) - (b-a===1 ? 3 : 0);
            if (score > best) { best=score; notes=[bass,nth(j),nth(k)]; }
          }
        }
      }
      while (notes[2] > high) notes = notes.map(n => n - 12);
      return {notes, name:chordName(notes,scale)};
    });
  }
  return {rows, code, keys, low, high, name, fit, chords, degree};
})();
if (typeof module !== 'undefined') module.exports = SkyPiano;
