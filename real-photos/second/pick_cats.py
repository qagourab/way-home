# Second photo test: 38 cats in a fixed random order, chosen December 30, 2026 before any photo was seen. python3 pick_cats.py > picked-cats.json
# Owner photos: the first 4 by number (1 spare). Found photos: the last 2, the very last one first. The files carry no dates.
import json, random, sys
from collections import defaultdict

WANT = 38
URL = 'https://www.kaggle.com/api/v1/datasets/download/timost1234/cat-individuals/'

if __name__ == '__main__':
    cats, sizes = defaultdict(list), json.load(open('cats.json'))
    for n in sorted(sizes):
        if n.lower().endswith(('.jpg', '.jpeg')):
            cats[n.split('/')[1]].append(n)
    order = sorted(k for k, v in cats.items() if len(v) >= 8)
    random.Random(20261230).shuffle(order)
    out = [dict(species='cat', name=k, old=cats[k][:4], new=cats[k][:-3:-1]) for k in order[:WANT]]
    json.dump(out, sys.stdout, indent=1)
    print(len(out), 'cats, MB', round(sum(sizes[f] for s in out for f in s['old'] + s['new']) / 1e6), file=sys.stderr)
