// Runs the app's own matcher, unchanged, on every photo. Start the app first. node match.mjs PAGE_URL > vectors.json
import { readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const browser = await chromium.launch(), page = await browser.newPage(), out = {};
await page.goto(process.argv[2]);
await page.evaluate(async () => {
  const w = new Worker('./vision.js', { type: 'module' });
  let n = 0;
  const ask = (blob) => new Promise((ok, no) => { const id = ++n; w.onmessage = ({ data }) => data.error ? no(new Error(data.error)) : ok(data.result); w.postMessage({ id, blob }); });
  await ask(null);
  window.describe = async (b64) => {       // the same shrinking as shrink() in app.js
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
    const k = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bitmap.width * k)); c.height = Math.max(1, Math.round(bitmap.height * k));
    c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
    return ask(await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .88)));
  };
});
for (const f of readdirSync('photos').sort()) out[f] = await page.evaluate((b) => window.describe(b), readFileSync(`photos/${f}`).toString('base64'));
console.log(JSON.stringify(out));
await browser.close();
