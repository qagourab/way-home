# Picks photos by a fixed rule, before any photo is seen. Run: python3 pick.py (reads candidates.json, writes picked.json and list.md)
# Rule: 4 owner photos (1 spare) up to the middle of the pet's timeline, so not only its kitten or puppy days; then 4 found photos (2 spare)
# at least 14 days later, by another photographer if there is one within two years. Different days first. Photos since 1990 only.
import json
from datetime import date

# One living pet per folder. Left out: Ellie and Taro (already used in our video), statues, art, groups, Ville Viking (a costume), and Big Floppa (a caracal).
NAMES = '''Socks (cat)|Larry the cat|Gillie (cat)|Miyako (cat)|Alpha (cat)|Fiumi (cat)|Ms. Squeaky (cat)|Miss Stevie Nicks (cat)|Rum Tum Tugger (red tabby cat)
Miss Truffles (cat)|Stephanie (cat)|SuzieQ (cat)|Prickles (Asian cat)|Tesla (Ragdoll cat)|Miss Kitty (black silver cat)|Bella (cat)|Víkingur (NFO cat)|Samouraï (cat)
Loki (cat)|Nanouk (cat)|Leerie (Asian cat)|Kater Stanislaus|Francine (cat)|Poseidon (cat)|Caramel (red tabby cat)|Onapromise Pyanfar (cat)|Osiris (Bengal cat)|Uthello (Sphynx cat)
Peach (red tabby and white cat)|Cola (solid black cat)|Sarah Blacksmoke inside|Naro (cat)|Oiseau (cat)|Rambo (cat)|Tama (cat)|Bus (cat)|Willow (Joe Biden's cat)
Grumpy Cat|Palmerston (cat)|Gladstone (cat)|Sockington|Gli (cat)|Knäcken|Mikan (cat)|Doorkins Magnificat|Hodge (Southwark Cathedral cat)|George de Jolival
Bo (dog)|Sunny (dog)|Buddy (dog)|Eddi (dog)|Vorli|Major (dog)|Champ (dog)|Commander (dog)|Zazu the dog|Reks|Bailey (Elizabeth Warren's dog)|Patron (dog)|Resistência (dog)
Babydog|Koni|Andromeda Galaktika|Yume|Pecas|Erdmann|Eli (military working dog)|Fidèle (dog)'''.replace('\n', '|').split('|')
GAP, NEAR = 14, 730
day = lambda p: date.fromisoformat(p['day'])


def spread(photos, n):       # different days first, then more from the same days
    seen, first, rest = set(), [], []
    for p in photos:
        (rest if p['day'] in seen else first).append(p)
        seen.add(p['day'])
    return (first + rest)[:n]


def pick(photos):
    ps = [p for p in photos if p['day'] >= '1990']
    for cut in [len(ps) // 2, *range(3, len(ps))]:
        old = spread(ps[:cut][::-1], 4)
        if len(old) < 3:
            continue
        last, people = max(map(day, old)), {p['by'] for p in old}
        later = [p for p in ps if (day(p) - last).days >= GAP]
        other = [p for p in later if p['by'] not in people and (day(p) - last).days <= NEAR]
        if later:
            return old, spread(other + [p for p in later if p not in other], 4)
    return None


if __name__ == '__main__':
    sets = {s['name']: s for s in json.load(open('candidates.json'))}
    out, size = [], 0
    for n in NAMES:
        got = pick(sets[n]['photos'])
        if not got:
            print('dropped, not enough photos since 1990:', n)
            continue
        old, new = got
        assert min(map(day, new)) >= max(map(day, old)) or (min(map(day, new)) - max(map(day, old))).days >= GAP
        out.append(dict(species=sets[n]['species'], name=n, old=old, new=new, stranger=new[0]['by'] not in {p['by'] for p in old}, days=(day(new[0]) - max(map(day, old))).days))
        size += sum(min(1, 960 / p['size'][0]) ** 2 * p['size'][0] * p['size'][1] * .2 for p in old + new)
    json.dump(out, open('picked.json', 'w'), indent=1, ensure_ascii=False)
    with open('list.md', 'w') as f:
        f.write('# Photos chosen for the real photo test\n\nAll from Wikimedia Commons. Chosen by the rule in `pick.py`, before seeing any of them.\n')
        for s in out:
            f.write(f"\n## {s['name']} ({s['species']}), found {s['days']} days later{', by another photographer' if s['stranger'] else ''}\n\n")
            for kind in ('old', 'new'):
                for p in s[kind]:
                    f.write(f"- {'owner' if kind == 'old' else 'found'}, {p['day']}, {p['licence']}, {p['by']}: [{p['file'][5:]}]({p['page'].replace('(', '%28').replace(')', '%29')})\n")
    gaps = sorted(s['days'] for s in out)
    for k in ('cat', 'dog'):
        print(k, sum(s['species'] == k for s in out), 'of which another photographer', sum(s['species'] == k and s['stranger'] for s in out))
    print('photos', sum(len(s['old'] + s['new']) for s in out), 'about MB', round(size / 1e6), 'days between: median', gaps[len(gaps) // 2], 'range', gaps[0], gaps[-1])
    print('licences', sorted({p['licence'] for s in out for p in s['old'] + s['new']}))
