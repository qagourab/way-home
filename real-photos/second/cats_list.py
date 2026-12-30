# Names and sizes of the files in the CC BY 4.0 set "Cat Individual Images" (518 cats, Taipei shelters). No photo is fetched.
# python3 cats_list.py > cats.json
import json, sys, time, urllib.parse, urllib.request

URL = 'https://www.kaggle.com/api/v1/datasets/list/timost1234/cat-individuals?'
out, token = {}, ''
while True:
    q = urllib.parse.urlencode({'pageSize': 1000, **({'pageToken': token} if token else {})})
    r = json.load(urllib.request.urlopen(urllib.request.Request(URL + q, headers={'User-Agent': 'photo-search/1.0'}), timeout=60))
    out.update({f['name']: f['totalBytes'] for f in r['datasetFiles']})
    token = r.get('nextPageTokenNullable')
    print(len(out), file=sys.stderr, flush=True)
    if not token:
        break
    time.sleep(.5)
json.dump(out, sys.stdout, indent=0)
