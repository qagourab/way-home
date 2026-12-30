# Tests on photos from elsewhere

The photos are not in this repository. `picked.json` lists every one, and the scripts fetch them from Wikimedia Commons and Kaggle.

| First found photo, right pet in the top 3 | Without zooming | With zooming |
|---|---|---|
| Test 1: 44 pets on Wikimedia Commons, found photo at least two weeks later | **31 (70%, 95% interval 56 to 82%)** | 40, on photos already seen |
| Test 2: 26 new pets, 25 of them cats | 22 | 26 |
| Test 2, only pets found in a different place (the main number) | 5 of 7 | 7 of 7 |

**This is not a claim of 100%.** Most cats in test 2 were photographed in one place, which is easier. The builder placed the boxes, not the
public. In test 1, without zooming, 4 of 10 dogs and 6 of 14 pets with another photographer listed were in the top 3. Test 2 had one dog.

## Rules

Fixed before any of these photos was seen, unless it says otherwise.

- **Choosing:** `pick.py` and `second/pick_cats.py` choose photos from descriptions and file numbers alone.
- **Leaving out:** by eye, before the matcher ran, a photo was left out only if it showed no live animal, the wrong or several animals, or was a
  collage or a copy. The reasons are in `leave_out.py` and `second/by_eye.py`. Blurry, dark and small animals stayed in.
- **Usable pets:** 3 usable owner photos and 1 found photo. That left 44 of 68 pets in test 1, and 26 of 40 in test 2.
- **As in the app:** at least 2 owner photos in which the animal is found, or the pet counts as a miss. So does a found photo with no animal.
- **Search:** among the test pets of that kind plus the live demo's sample pets, 60 pets or fewer. No tuning on these photos.
- **Test 2, different place:** the rule was first "a later day", but the cat files carry no dates. It was changed before any photo was seen.
  Fewer than 10 pets qualified, so by the rule there is no percentage.
- **Test 2, zooming:** where the app found no animal, one box was placed by eye, with one try, and written down in `second/boxes.json` before
  any score was seen. It found the animal in 16 of 18 photos.

In 11 of the 13 misses in test 1, the app had found no animal in the found photo or in enough owner photos. Zooming was added because of that,
so its score on test 1 is not a fair one.

## Run it

You need Python 3.11 or newer, Pillow for the contact sheets, and Playwright (`npm install playwright`, then `npx playwright install chromium`).
Start the app first with `node server.mjs`, in another window. The photos take about 100 MB and 160 MB.

```
cd real-photos
python3 fetch.py
node match.mjs http://127.0.0.1:8765/ > vectors.json
python3 score.py
node zoomed.mjs http://127.0.0.1:8765/ > vectors-zoomed.json
python3 score.py vectors-zoomed.json

cd second
python3 fetch.py
node ../match.mjs http://127.0.0.1:8765/ > vectors.json
node ../zoomed.mjs http://127.0.0.1:8765/ boxes.json > vectors-zoomed.json
python3 score.py
```

The 40 sample pets come from PetFinder.my and cannot be shared, so your searches cover fewer pets and the scores can be higher.
`search.py`, `pick.py`, `second/cats_list.py`, `second/dogs_list.py`, `second/dogs_photos.py` and `second/pick_cats.py` show how the pets were
chosen. Running them again may give other photos, because both sites change.

## Photos by others

- Wikimedia Commons: each photo's author, licence and page are in `picked.json`.
- [Cat Individual Images](https://www.kaggle.com/datasets/timost1234/cat-individuals), collected by Tzu-Yuan Lin, CC BY 4.0.
