# Way Home

A photo of a found cat or dog finds its owner, and sponsors fund the rescuers.

Built for the Kaggle hackathon "PetFinder.my - AI Fur Good". Live demo: https://wayhome.servplz.co.in/

**This is a demo. The sponsor, every payment and the payout are simulated. No real money moves.**

## Run it

You need Node.js 22.13 or newer. There is nothing to install.

```
node server.mjs
```

Open http://127.0.0.1:8765/. The first photo takes longer, because the browser loads about 60 MB of model files.

To try it alone, register a pet under "My pets", then open a private window and report a different photo of the same pet under
"I found a pet".

Run the checks with `npm test`.

## How it works

1. The browser cuts the animal out of the photo (DeepLabV3 with MobileNetV3).
2. It describes the animal with 384 numbers (DINOv2-small and one trained 384 x 384 table).
3. The server compares those numbers with registered pets nearby and returns up to ten, closest first. A person decides.

On 1,500 pets from rescuers the model had never seen, the right pet was in the top 10 for 71.0% of photos, against 60.2% without
training. On harder photos, taken in places that look different, it was 67.8% against 53.5%.

When the app finds no animal, it asks the person to put a box around it. On 44 pets from Wikimedia Commons, photographed at least two weeks
apart, the right pet was in the top 3 for 31 (70%) before zooming was added. `real-photos/` has the rules, both tests and their limits.

Once a pet is home, its owner can offer the finder a reward, and the finder can pass some or all of it on to rescuers.

## Files

| File | What it does |
|---|---|
| `app/` | The page. `vision.js` runs the models, `match.js` ranks pets, `fund.js` holds the rules for sponsors and rewards |
| `app/model/` | The two models in ONNX format |
| `server.mjs` | Pets, reports, messages, payments and limits, stored in SQLite |
| `start.mjs` | Entry file for hosting |
| `moderate.mjs` | For the person who checks abuse reports |
| `way_home.ipynb` | Training, tests and export of both models. Runs on Kaggle, on a processor, in about two and a half hours |
| `income.py`, `income.md` | The income estimates and their sources |
| `real-photos/` | Two tests on photos from elsewhere: rules, scripts and lists, without the photos |

## Put it online

Start `start.mjs` with these settings. The page needs https, and the data folder must not be inside a public folder.

```
ORIGIN=https://your.address PROXIES=1 DATA=/a/private/folder node start.mjs
```

`PROXIES` is the number of servers in front that add the visitor's address. Use 0 if there are none.

## What is not here

The live demo also shows 40 sample pets with photos from PetFinder.my. The contest does not allow that data to be passed on, so the
photos and the "Try a sample photo" button are missing here. The notebook reads the data from the contest page on Kaggle, after you
have accepted its rules.

## Known limits

- There are no accounts. An owner who clears their browser loses access to their pets.
- The server trusts the numbers a phone sends with its photo.
- It has not been tried on animals that were really lost, and one dog in the second test says nothing about dogs.

## Licence

Code and trained table: Apache 2.0, see `LICENSE`. Texts: CC BY 4.0. Work by others: see `THIRD-PARTY.md`.

Built with Claude Code, an AI coding assistant.
