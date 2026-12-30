# Downloads the photos of the second test into photos/ and writes picked.json. Run again to continue. python3 fetch.py
import io, json, pathlib, sys, time, urllib.parse, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(1, str(pathlib.Path(__file__).resolve().parent.parent))
import pick
from pick_cats import URL
from search import ask

OUT, MAX_FILE, MAX_ALL = pathlib.Path('photos'), 12_000_000, 170_000_000
OUT.mkdir(exist_ok=True)
sets = [dict(s, old=[dict(file=n) for n in s['old']], new=[dict(file=n) for n in s['new']]) for s in json.load(open('picked-cats.json'))]
for s in json.load(open('dogs-photos.json')):
    if s['name'] in ('Duke the dog', 'Baek Doo (rescue dog)'):
        old, new = pick.pick(s['photos'])
        sets.append(dict(species='dog', name=s['name'], old=old, new=new))
json.dump(sets, open('picked.json', 'w'), indent=1, ensure_ascii=False)

want = {OUT / f'{i:02}-{kind}-{k}.jpg': p['file'] for i, s in enumerate(sets) for kind in ('old', 'new') for k, p in enumerate(s[kind])}
links = {f: URL + urllib.parse.quote(f, safe='') for f in want.values() if not f.startswith('File:')}
for _ in range(4):
    if left := [f for f in want.values() if f not in links]:
        r = ask(action='query', titles='|'.join(left), prop='imageinfo', iiprop='url', iiurlwidth=960)
        links.update({p['title']: p['imageinfo'][0].get('thumburl') or p['imageinfo'][0]['url'] for p in r.get('pages', []) if p.get('imageinfo')})
total = sum(p.stat().st_size for p in OUT.iterdir())


def get(item):
    global total
    path, f = item
    if path.exists() or f not in links or total > MAX_ALL:
        return
    for wait in (10, 60, 0):
        try:
            data = urllib.request.urlopen(urllib.request.Request(links[f], headers={'User-Agent': 'photo-search/1.0'}), timeout=60).read(MAX_FILE + 1)
            break
        except OSError as e:
            print('waiting', path.name, e, flush=True)
            data = b''
            time.sleep(wait)
    if data[:2] == b'PK':       # Kaggle sends some files zipped
        with zipfile.ZipFile(io.BytesIO(data)) as z, z.open(z.namelist()[0]) as photo:
            data = photo.read(MAX_FILE + 1)
    if data[:3] != b'\xff\xd8\xff' or len(data) > MAX_FILE:
        print('skipped:', path.name, len(data), f, flush=True)
        return
    total += len(data)
    path.write_bytes(data)


with ThreadPoolExecutor(3) as three:
    list(three.map(get, [w for w in want.items() if not w[1].startswith('File:')]))
for w in want.items():       # Wikimedia: one at a time
    if w[1].startswith('File:') and not w[0].exists():
        get(w)
        time.sleep(2)
print('have', sum(p.exists() for p in want), 'of', len(want), 'photos,', round(total / 1e6), 'MB')
