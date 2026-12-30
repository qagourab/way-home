# Folders of one named dog on Wikimedia Commons that the first search missed, found by folder name. Descriptions only.
# python3 dogs_list.py > dogs.json
import json, pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import search

WORDS = ['intitle:"dog" -intitle:"dogs" incategory:"Individual dogs"', 'intitle:"(dog)"', 'intitle:"the dog"', 'intitle:"dog named"', 'intitle:"\'s dog"', 'intitle:"my dog"', 'intitle:"(police dog)"',
         'intitle:"(rescue dog)"', 'intitle:"(Labrador)"', 'intitle:"(Shiba Inu)"', 'intitle:"(Golden Retriever)"', 'intitle:"(Border Collie)"', 'intitle:"(Jack Russell Terrier)"', 'intitle:"(perro)"', 'intitle:"(Hund)"', 'intitle:"(chien)"']
known = {s['name'] for s in json.load(open('../candidates.json'))}
folders = {}
for w in WORDS:
    r = search.ask(action='query', generator='search', gsrsearch=w, gsrnamespace=14, gsrlimit=200, prop='categoryinfo')
    folders.update({p['title'][9:]: p.get('categoryinfo', {}).get('files', 0) for p in r.get('pages', [])})
names = [n for n, files in folders.items() if files >= 4 and n not in known and not search.SKIP.search(n)]
print(len(folders), 'folders,', len(names), 'new with 4 or more files', file=sys.stderr, flush=True)
for n in names:
    print(folders[n], n, file=sys.stderr)
json.dump(names, sys.stdout, ensure_ascii=False)
