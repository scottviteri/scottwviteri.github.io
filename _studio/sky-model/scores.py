"""Turn the CC0 OpenScore MusicXML into aligned, monophonic staff streams.
No network activity. Each time step is a sixteenth note. Positive numbers
denote attacks, negative numbers tied/sustained pitch, and zero silence.
"""

import argparse, concurrent.futures, io, json, re
import pathlib, xml.etree.ElementTree as ET, zipfile
import numpy as np
from fetch_scores import SCORES

PC = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
STEP = 4


def read_score(file):
    with zipfile.ZipFile(file) as z:
        body = max(
            [
                n
                for n in z.infolist()
                if n.filename.endswith(('.xml', '.musicxml')) and not n.filename.startswith('META-INF/')
            ],
            key=lambda n: n.file_size,
        )
        if body.file_size > 100_000_000:
            raise ValueError('oversize')
        data = z.read(body)
        if b'<!ENTITY' in data:
            raise ValueError('unexpected XML')
    parts = []
    for event, node in ET.iterparse(io.BytesIO(data), events=('start', 'end')):
        if event == 'start':
            if node.tag == 'part':
                staff = []
                divisions, fifths, beats, unit = 1, 0, 4, 4
            continue
        if node.tag == 'part':
            parts.append(staff)
            node.clear()
        if node.tag != 'measure':
            continue
        clock = last = extent = 0.0
        notes = []
        for e in node:
            if e.tag == 'attributes':
                divisions = int(e.findtext('divisions', divisions))
                fifths = int(e.findtext('key/fifths', fifths))
                # Some movements print the new time signature in parentheses.
                numerator = str(e.findtext('time/beats', beats))
                beats = sum(map(int, re.findall(r'\d+', numerator.split(')')[-1] or numerator))) or beats
                unit = int(re.findall(r'\d+', str(e.findtext('time/beat-type', unit)))[-1])
            elif e.tag in ('forward', 'backup', 'note'):
                if e.find('grace') is not None:
                    continue
                duration = int(e.findtext('duration', 0)) / divisions
                if e.tag == 'forward':
                    clock += duration
                elif e.tag == 'backup':
                    clock -= duration
                else:
                    if e.find('chord') is None:
                        last = clock
                        clock += duration
                    pitch = e.find('pitch')
                    if pitch is not None and duration > 0:
                        p = (
                            PC[pitch.findtext('step')]
                            + (int(pitch.findtext('octave')) + 1) * 12
                            + round(float(pitch.findtext('alter', 0)))
                        )
                        tied = any(t.get('type') == 'stop' for t in e.findall('tie'))
                        notes.append(
                            (max(0, round(last * STEP)), round((last + duration) * STEP), p, tied)
                        )
                extent = max(extent, clock)
        staff.append((round(extent * STEP), round(16 * beats / unit), (7 * fifths + 6) % 12 - 6, notes))
        node.clear()
    return parts


def extract(file):
    parts = read_score(file)
    # Two files add separate cue staves. Each of those staves contains
    # fewer than 20 pitches versus over 1,300 on each player staff.
    if len(parts) > 4:
        parts = [s for s in parts if sum(len(bar[3]) for bar in s) >= 20]
    counts = [len(p) for p in parts]
    if len(parts) != 4 or len(set(counts)) != 1:
        return None, 'part sizes ' + str(counts)
    spans = []
    cuts = 0
    prev = [0] * 4
    for group in zip(*parts):
        size, nominal, key, _ = group[0]
        lengths = [p[0] for p in group]
        if len(set(lengths)) > 1:
            cuts += 1
        size = max(lengths)
        if size <= 0 or size > 128:
            continue
        bar = np.zeros((size, 6), dtype=np.int16)
        bar[:, 4] = (np.arange(size) + max(0, nominal - size)) % 16
        bar[:, 5] = key
        for i, (_, _, _, events) in enumerate(group):
            # Keep the highest sounding voice in double stops. Grace notes
            # occupy no grid time. Stop ties continue a matching prior pitch.
            for start, end, p, tied in sorted(events, key=lambda n: n[2]):
                if start >= size or p < 1 or p > 127:
                    continue
                end = min(size, max(start + 1, end))
                bar[start:end, i] = -p
                if not tied:
                    bar[start, i] = p
            for j, v in enumerate(bar[:, i]):
                if v < 0 and prev[i] != -v:
                    bar[j, i] = -v
                prev[i] = abs(v)
        spans.append(bar)
    if not spans:
        return None, 'no time steps'
    return np.concatenate(spans), {'unequal_measures': cuts, 'measures': len(spans)}


def run(args):
    path, out = args
    f = pathlib.Path(path.split('/')[-1])
    try:
        result, meta = extract(root / f)
    except (ValueError, KeyError, ET.ParseError, ZeroDivisionError) as err:
        return dict(file=f.name, error=str(err))
    if result is None:
        return dict(file=f.name, error=meta)
    np.save(out / (f.stem + '.npy'), result)
    return dict(
        file=f.name,
        composer=path.split('/')[1],
        path=path,
        frames=len(result),
        onsets=int(np.sum(result[:, :4] > 0)),
        **meta,
    )


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('cache', type=pathlib.Path)
    p.add_argument('out', type=pathlib.Path)
    args = p.parse_args()
    root = args.cache
    args.out.mkdir(exist_ok=True, parents=True)
    # Use fork on Linux to share imports across a small number of workers.
    import multiprocessing as mp

    with concurrent.futures.ProcessPoolExecutor(
        max_workers=3, mp_context=mp.get_context('fork')
    ) as pool:
        result = []
        for i, r in enumerate(pool.map(run, [(s['path'], args.out) for s in SCORES])):
            if 'error' in r:
                print(r, flush=True)
            result.append(r)
            if (i + 1) % 30 == 0:
                print('Processed', i + 1, 'of', len(SCORES), flush=True)
    (args.out / 'manifest.json').write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
    print(
        'Usable:',
        sum('error' not in x for x in result),
        'steps:',
        sum(x.get('frames', 0) for x in result),
        'onsets:',
        sum(x.get('onsets', 0) for x in result),
    )
