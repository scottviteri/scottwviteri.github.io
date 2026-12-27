"""Fetch only CC0 MusicXML scores, pinned and verified against the upstream tree."""

import argparse, concurrent.futures, hashlib, json, pathlib, re, subprocess, time, urllib.parse

MANIFEST = json.loads(pathlib.Path(__file__).with_name('sources.json').read_text())
REF = '2614b0b2958dd1ce3f52e172a43e5f4d0e29570f'
assert MANIFEST['revision'] == REF
SCORES = MANIFEST['scores']


def get(entry):
    name = entry['path'].split('/')[-1]
    assert re.fullmatch(r'[a-zA-Z0-9_-]+\.mxl', name)
    url = (
        'https://raw.githubusercontent.com/OpenScore/StringQuartets/'
        + REF
        + '/'
        + urllib.parse.quote(entry['path'])
    )
    file = dest / name
    for attempt in range(3):
        if file.exists():
            data = file.read_bytes()
        else:
            r = subprocess.run(
                ['curl', '--silent', '--fail', '--max-time', '25', '--max-filesize', '2000000', url],
                capture_output=True,
            )
            data = r.stdout
        expected = b'blob ' + str(len(data)).encode() + b'\0' + data
        if len(data) == entry['size'] and hashlib.sha1(expected).hexdigest() == entry['sha']:
            if not file.exists():
                file.write_bytes(data)
            return True
        time.sleep(attempt + 1)
    print('Could not verify', name, flush=True)
    return False


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('cache', type=pathlib.Path)
    dest = p.parse_args().cache
    dest.mkdir(parents=True, exist_ok=True)
    assert len({pathlib.Path(s['path']).name for s in SCORES}) == len(SCORES)
    n = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for i, ok in enumerate(pool.map(get, SCORES)):
            n += int(ok)
            if (i + 1) % 40 == 0:
                print('verified', n, 'of', len(SCORES), flush=True)
    print('usable:', n, 'of', len(SCORES))
    if n != len(SCORES):
        raise SystemExit(1)
