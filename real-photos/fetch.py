# Downloads the picked photos, at most 960 wide, about one every two seconds. Run again to continue. python3 fetch.py
import json, pathlib, sys, time, urllib.error, urllib.request
from search import ask

OUT, MAX_FILE, MAX_ALL = pathlib.Path('photos'), 4_000_000, 100_000_000
OUT.mkdir(exist_ok=True)
WIDE = {p['file']: p['size'][0] for s in json.load(open('picked.json')) for p in s['old'] + s['new']}
want = {OUT / f'{i:02}-{kind}-{k}.jpg': p['file'] for i, s in enumerate(json.load(open('picked.json'))) for kind in ('old', 'new') for k, p in enumerate(s[kind])}
todo = {path: f for path, f in want.items() if not path.exists()}
links, files = {}, sorted(set(todo.values()))
for _ in range(4):       # the site may answer only part of a batch, so ask again for the rest
    for width in (960, 500):       # Wikimedia's standard sizes; originals are strictly limited
        left = [f for f in files if f not in links and (WIDE[f] > 960) == (width == 960)]
        for i in range(0, len(left), 25):
            r = ask(action='query', titles='|'.join(left[i:i + 25]), prop='imageinfo', iiprop='url', iiurlwidth=width)
            links.update({p['title']: p['imageinfo'][0].get('thumburl') or p['imageinfo'][0]['url'] for p in r.get('pages', []) if p.get('imageinfo')})
print('links', len(links), 'of', len(files), flush=True)
total = sum(p.stat().st_size for p in OUT.iterdir())
for path, f in todo.items():
    if f not in links or not links[f].startswith(('https://thumb.wikimedia.org/', 'https://upload.wikimedia.org/')):
        print('no link:', f)
        continue
    for wait in (10, 30, 90, 0):
        time.sleep(2)
        try:
            data = urllib.request.urlopen(urllib.request.Request(links[f], headers={'User-Agent': 'photo-search/1.0'}), timeout=60).read(MAX_FILE + 1)
            break
        except OSError as e:
            data = b''
            asked = e.headers.get('Retry-After', '') if isinstance(e, urllib.error.HTTPError) else ''
            print('waiting', path.name, e, asked, flush=True)
            time.sleep(max(wait, int(asked)) if asked.isdigit() and wait else wait)
    if data[:3] != b'\xff\xd8\xff' or len(data) > MAX_FILE:
        print('skipped:', path.name, len(data), f, flush=True)
        continue
    total += len(data)
    if total > MAX_ALL:
        sys.exit('stopped: more than expected')
    path.write_bytes(data)
print('have', sum(p.exists() for p in want), 'of', len(want), 'photos,', round(total / 1e6), 'MB')
