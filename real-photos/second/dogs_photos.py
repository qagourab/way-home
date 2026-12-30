# Dates, licences and sizes of the photos of the new dogs. Descriptions only. python3 dogs_photos.py > dogs-photos.json
# NAMES are the folders in dogs.json that are about one real dog, chosen by folder name alone.
import json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import search

NAMES = '''Lola (dog)|Ranger (dog)|Fido (dog)|Grits (dog)|Vicky (dog)|Pasha (dog)|Ulk (dog)|Oh Boy (dog)|King Tut (dog)|Madsen the dog (Esbjerg)|Sansão (dog)|Médor (dog)|Mathilda (dog)|Skinna (dog)
Jirō (Inejirō Asanuma's dog)|Charlie (dog)|Clipper (dog)|Shannon (dog)|Whoopie (dog)|Victory (dog)|Freebo (dog)|Millie (dog of Ronald Reagan)|Monk (dog)|Tip (dog)|Duffy (dog)|Thunder (dog)|Kazan (dog)
Odis dog|Duke the dog|Sirius (police dog)|Baek Doo (rescue dog)|Frida (rescue dog)|Seal chien malinois d'ABG'''.replace('\n', '|').split('|')

whole = search.ask


def in_parts(**p):       # Wikimedia describes at most about 50 photos per answer, so list the names first and then ask for 40 at a time
    if p.get('gcmtype') != 'file':
        return whole(**p)
    names = [m['title'] for m in whole(action='query', list='categorymembers', cmtype='file', cmlimit=500, cmtitle=p['gcmtitle']).get('categorymembers', [])]
    about = {k: v for k, v in p.items() if not k.startswith(('gcm', 'generator'))}
    return {'pages': [q for i in range(0, len(names), 40) for q in whole(**about, titles='|'.join(names[i:i + 40])).get('pages', [])]}


if __name__ == '__main__':
    assert set(NAMES) <= set(json.load(open('dogs.json')))
    search.ask = in_parts
    known, tried, level = {s['name'] for s in json.load(open('../candidates.json'))}, {}, search.ROOTS['dog']
    for _ in range(3):       # the folders the first search saw but found too few dated photos in
        new = {n: i for c in level for n, i in search.subs(c).items() if n not in tried}
        tried.update(new)
        level = [n for n, i in new.items() if i.get('subcats')]
    out, more = [], [n for n, i in tried.items() if i.get('files', 0) >= 4 and n not in known and n not in NAMES]
    print('again:', len(more), file=sys.stderr, flush=True)
    for n in NAMES + more:
        ps = [p for p in search.photos(n) if p['day'] >= '1990']
        out.append(dict(species='dog', name=n, photos=ps))
        if len(ps) >= 4:
            print(n, len(ps), ps[0]['day'], ps[-1]['day'], len({p['day'] for p in ps}), 'days', 'USABLE' if search.usable(ps) else '', file=sys.stderr, flush=True)
    json.dump(out, sys.stdout, indent=1, ensure_ascii=False)
