# Lists named cats and dogs on Wikimedia Commons with 3 photos and a later one at least 14 days on. Reads descriptions only.
# Run: python3 search.py > candidates.json
import html, json, re, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import date

API = 'https://commons.wikimedia.org/w/api.php?format=json&formatversion=2&maxlag=5&'
ROOTS = {'cat': ['Individual cats'], 'dog': ['Individual dogs']}
SKIP = re.compile(r'fiction|statue|memorial|grave|monument|sculpture|painting|book|film|logo|stamp|taxiderm|skeleton|video|audio|mascot|horse', re.I)


def ask(**p):
    for wait in (5, 20, 60, 0):       # one request at a time, and longer waits when the site asks for them
        time.sleep(1)
        try:
            req = urllib.request.Request(API + urllib.parse.urlencode(p), headers={'User-Agent': 'photo-search/1.0'})
            r = json.load(urllib.request.urlopen(req, timeout=30))
            if 'error' not in r:
                return r.get('query', {})
            problem = r['error']
        except OSError as e:
            problem, asked = e, e.headers.get('Retry-After', '') if isinstance(e, urllib.error.HTTPError) else ''
            wait = max(wait, int(asked)) if asked.isdigit() and wait else wait
        time.sleep(wait)
    print('gave up:', p, problem, file=sys.stderr)
    return {}


def subs(title):
    r = ask(action='query', generator='categorymembers', gcmtype='subcat', gcmlimit=500, gcmtitle='Category:' + title, prop='categoryinfo')
    return {c['title'][9:]: c.get('categoryinfo', {}) for c in r.get('pages', []) if not SKIP.search(c['title'])}


def plain(meta, key):
    return html.unescape(re.sub('<[^>]+>', '', str(meta.get(key, {}).get('value', '')))).strip()


def photos(title):
    r = ask(action='query', generator='categorymembers', gcmtype='file', gcmlimit=200, gcmtitle='Category:' + title,
            prop='imageinfo', iiprop='extmetadata|size|mime|url', iiextmetadatafilter='DateTimeOriginal|LicenseShortName|Artist')
    out = []
    for p in r.get('pages', []):
        i = p.get('imageinfo', [{}])[0]
        m = i.get('extmetadata', {})
        day = re.search(r'(\d{4})-(\d\d)-(\d\d)', plain(m, 'DateTimeOriginal'))
        if i.get('mime') != 'image/jpeg' or not day or min(i['width'], i['height']) < 300:
            continue
        try:
            date(*map(int, day.groups()))
        except ValueError:
            continue
        out.append(dict(file=p['title'], day=day[0], by=plain(m, 'Artist')[:80], licence=plain(m, 'LicenseShortName'), page=i['descriptionurl'], size=[i['width'], i['height']]))
    return sorted(out, key=lambda x: x['day'])


def usable(ps):       # 3 photos, then one at least 14 days after the third
    return len(ps) >= 4 and (date.fromisoformat(ps[-1]['day']) - date.fromisoformat(ps[2]['day'])).days >= 14


if __name__ == '__main__':
    found = []
    for species, level in ROOTS.items():
        seen = {}
        for _ in range(3):
            new = {n: i for c in level for n, i in subs(c).items() if n not in seen}
            seen.update(new)
            level = [n for n, i in new.items() if i.get('subcats')]
        names = [n for n, i in seen.items() if i.get('files', 0) >= 4]
        print(species, 'folders', len(seen), 'with 4 or more files', len(names), file=sys.stderr, flush=True)
        good = [dict(species=species, name=n, photos=p) for n in names if usable(p := photos(n))]
        print(species, 'usable', len(good), file=sys.stderr, flush=True)
        found += good
    json.dump(found, sys.stdout, indent=1, ensure_ascii=False)
