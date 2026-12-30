# Scores the real photo test by the rules in README.md. python3 score.py [vectors.json] (also reads picked.json, left-out.json)
import json, math, os, sys

MAIN = 3


def wilson(k, n, z=1.96):
    p, d = k / n, 1 + z * z / n
    mid, half = (p + z * z / (2 * n)) / d, z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return f'{k} of {n} = {p:.0%} ({mid - half:.0%} to {mid + half:.0%})'


def rank(vector, right, pool):       # 1 is best; a pet scores by its best photo, as in the app
    score = lambda pet: max(sum(a * b for a, b in zip(vector, v)) for v in pet['vectors'])
    mine = score(right)
    return 1 + sum(score(p) > mine for p in pool if p is not right)


def sample_pets(path):       # the 40 sample pets of the live demo cannot be shared; without them each search covers fewer pets
    if not os.path.exists(path):
        print('no sample pets here, so the scores can be higher than in README.md')
        return []
    return json.load(open(path))


def line(title, ranks):
    if ranks:
        print(f'{title:44}', *(f'top {k}: {wilson(sum(r <= k for r in ranks), len(ranks))}  ' for k in (1, MAIN, 10)))


if __name__ == '__main__':
    sets, seen, out = json.load(open('picked.json')), json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'vectors.json')), json.load(open('left-out.json'))
    pets, dropped = [], []
    for i, s in enumerate(sets):
        old, new = ([f for k in range(4) if (f := f'{i:02}-{kind}-{k}.jpg') in seen and f not in out] for kind in ('old', 'new'))
        if len(old) < 3 or not new:
            dropped.append(f"{s['name']} (usable: {len(old)} owner, {len(new)} found)")
            continue
        vectors = [seen[f]['vector'] for f in old if seen[f]['found']][:3]       # the app asks for another photo when it finds no animal
        pets.append(dict(s, i=i, vectors=vectors, new=new[:2]))
    samples = [dict(species=s['species'], vectors=s['vectors'][1:], own=s['vectors'][0]) for s in sample_pets('../app/model/samples.json')]
    ready = [p for p in pets if len(p['vectors']) >= 2]       # the app needs 2; other pets count as misses
    pool = {k: [p for p in ready + samples if p['species'] == k] for k in ('cat', 'dog')}
    MISS = 10 ** 6
    find = lambda p, f: rank(seen[f]['vector'], p, pool[p['species']]) if p in ready and seen[f]['found'] else MISS
    first = [find(p, p['new'][0]) for p in pets]
    print('pets', len(pets), 'could not be registered', len(pets) - len(ready), 'group sizes', {k: len(v) for k, v in pool.items()}, 'no animal found in the first new photo', sum(not seen[p['new'][0]]['found'] for p in pets))
    line('MAIN: all pets, first new photo', first)
    for k in ('cat', 'dog'):
        line(f'  {k}s', [r for r, p in zip(first, pets) if p['species'] == k])
    stranger = lambda p: sets[p['i']]['new'][int(p['new'][0][-5])]['by'] not in {q['by'] for q in p['old']}
    line('  listed under another photographer', [r for r, p in zip(first, pets) if stranger(p)])
    line('  animal found in the new photo', [r for r, p in zip(first, pets) if seen[p['new'][0]]['found']])
    line('second new photo', [find(p, p['new'][1]) for p in pets if len(p['new']) > 1])
    line('sample pets, same groups (easier)', [rank(s['own'], s, pool[s['species']]) for s in samples])
    print('left out photos', len(out), '| pets dropped', len(dropped), *dropped, sep='\n  ')
    print('misses:', *(f"{p['name']} {'no animal' if not seen[p['new'][0]]['found'] else r}" for r, p in zip(first, pets) if r > MAIN), sep='\n  ')
    # Decided after seeing the result, so only an explanation, not the test's score
    print('\nexplanation: only pets that could be registered and an animal was found in the new photo')
    both = [(r, p) for r, p in zip(first, pets) if r < MISS]
    line('  all', [r for r, p in both])
    line('  listed under another photographer', [r for r, p in both if stranger(p)])
    line('  dogs', [r for r, p in both if p['species'] == 'dog'])
    print('  owner photos with no animal found:', sum(not seen[f]['found'] for f in seen if '-old-' in f and f not in out), 'of', sum('-old-' in f and f not in out for f in seen))
