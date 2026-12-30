# Scores the second photo test by the rules in README.md. python3 score.py
import json, pathlib, sys
sys.path.insert(1, str(pathlib.Path(__file__).resolve().parent.parent))
import importlib.util
from by_eye import LEFT_OUT, OTHER_PLACE
spec = importlib.util.spec_from_file_location('first', '../score.py')
first = importlib.util.module_from_spec(spec)
spec.loader.exec_module(first)
MISS = 10 ** 6


def load(sets, seen, out):       # a pet needs 3 usable owner photos and 1 found; the app then needs an animal in at least 2
    pets = []
    for i, s in enumerate(sets):
        old, new = ([f for k in range(4) if (f := f'{i:02}-{kind}-{k}.jpg') in seen and f not in out] for kind in ('old', 'new'))
        if len(old) >= 3 and new:
            pets.append(dict(species=s['species'], name=s['name'], i=i, new=new, vectors=[seen[f]['vector'] for f in old if seen[f]['found']][:3]))
    return pets


sets, samples = json.load(open('picked.json')), [dict(species=s['species'], vectors=s['vectors'][1:]) for s in first.sample_pets('../../app/model/samples.json')]
before = load(json.load(open('../picked.json')), json.load(open('../vectors-zoomed.json')), json.load(open('../left-out.json')))
for title, file in (('WITHOUT ZOOMING', 'vectors.json'), ('WITH ZOOMING', 'vectors-zoomed.json')):
    if not pathlib.Path(file).exists():
        continue
    seen = json.load(open(file))
    pets = load(sets, seen, LEFT_OUT)
    ready = [p for p in pets if len(p['vectors']) >= 2]
    print(f"\n{title}: {len(pets)} pets, {len(ready)} registered")
    for name, extra in (('', []), ('  harder, first test added', [p for p in before if len(p['vectors']) >= 2])):
        def find(p, k=0):
            pool = [q for q in ready + samples + extra if q['species'] == p['species']]
            return first.rank(seen[p['new'][k]]['vector'], p, pool) if p in ready and seen[p['new'][k]]['found'] else MISS
        first.line('all pets' + name, [find(p) for p in pets])
        first.line('MAIN other place' + name, [find(p) for p in pets if p['i'] in OTHER_PLACE])
        first.line('second found photo' + name, [find(p, 1) for p in pets if len(p['new']) > 1])
        print('  not in the top 3:', [(p['i'], find(p)) for p in pets if find(p) > 3])
    print('no animal found:', [f for p in pets for f in seen if f.startswith(f"{p['i']:02}-") and f not in LEFT_OUT and not seen[f]['found']])
