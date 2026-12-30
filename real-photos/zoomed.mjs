// Photos where the app found no animal, for the 11 pets missed because of it, tried once more with a box placed by eye (one try each).
// The photos were already seen, so this is a check of the box, not a score. node zoomed.mjs PAGE_URL [BOXES.json] > vectors-zoomed.json
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
// x and y of the middle, then size, as in square() in ../app/match.js
const BOX = process.argv[3] ? JSON.parse(readFileSync(process.argv[3])) : {
  '01-new-0': [.51, .87, .28], '01-old-0': [.52, .47, .65], '20-new-0': [.48, .485, .42], '20-old-0': [.39, .73, .78], '22-new-0': [.43, .52, .4], '22-old-0': [.53, .32, .46],
  '22-old-2': [.55, .63, 1], '37-old-1': [.51, .36, .28], '37-old-3': [.47, .6, .35], '41-old-0': [.55, .86, .11], '41-old-2': [.67, .8, .2], '54-new-0': [.68, .59, .2],
  '54-old-0': [.52, .895, .24], '54-old-2': [.57, .47, .6], '55-old-1': [.63, .47, .2], '55-old-2': [.81, .55, .85], '55-old-3': [.61, .73, .8], '60-new-0': [.8, .76, .25],
  '60-old-0': [.35, .7, .95], '60-old-2': [.65, .58, .42], '61-new-0': [.75, .74, .32], '61-old-0': [.71, .61, .25], '61-old-2': [.67, .71, .53], '61-old-3': [.19, .78, .42],
  '62-old-0': [.15, .57, .1], '62-old-1': [.91, .87, .11], '62-old-2': [.515, .47, .18], '62-old-3': [.485, .64, .26], '67-old-0': [.855, .48, .16], '67-old-2': [.5, .8, .3], '67-old-3': [.65, .5, .12],
};
const browser = await chromium.launch(), page = await browser.newPage(), out = JSON.parse(readFileSync('vectors.json'));
await page.goto(process.argv[2]);
await page.evaluate(async () => {
  const { square } = await import('./match.js'), w = new Worker('./vision.js', { type: 'module' });
  const ask = (blob) => new Promise((ok, no) => { w.onmessage = ({ data }) => data.error ? no(new Error(data.error)) : ok(data.result); w.postMessage({ id: 1, blob }); });
  await ask(null);
  window.describe = async (b64, [x, y, size]) => {       // the same as shrink(file, box) in app.js
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
    const { left, top, side } = square(bitmap.width, bitmap.height, { x, y, size }), k = Math.min(1, 640 / side), c = document.createElement('canvas');
    c.width = c.height = Math.max(1, Math.round(side * k));
    c.getContext('2d').drawImage(bitmap, left, top, side, side, 0, 0, c.width, c.height);
    return { ...await ask(await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .88))), side };
  };
});
let found = 0;
for (const [name, box] of Object.entries(BOX)) {
  const f = `${name}.jpg`, r = await page.evaluate(([b, box]) => window.describe(b, box), [readFileSync(`photos/${f}`).toString('base64'), box]);
  if (out[f].found) throw new Error(`${f} did not need a box`);
  found += r.found;
  console.error(f, r.found ? 'found' : 'still not found', `${r.side} pixels wide`);
  out[f] = r;
}
console.error(`animal found with a box: ${found} of ${Object.keys(BOX).length}`);
console.log(JSON.stringify(out));
await browser.close();
