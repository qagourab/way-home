// Runs in a worker so the page stays responsive. Photos never leave the device.
// Same steps as export_demo.py: squeeze to 224, cut out the animal, stretch its box to 224, describe it with 384 numbers.
import * as ort from './vendor/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
ort.env.wasm.numThreads = 1;
const SIZE = 224, MIN_ANIMAL = .03, GREY = .5;
let models;

const load = () => models ??= Promise.all(['cutter', 'matcher'].map((n) => ort.InferenceSession.create(new URL(`./model/${n}.onnx`, import.meta.url).href)));

function pixels(bitmap, w, h) {
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  Object.assign(g, { imageSmoothingEnabled: true, imageSmoothingQuality: 'high' });
  g.drawImage(bitmap, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

function fingerprint(bitmap) {
  const p = pixels(bitmap, 9, 8), grey = (i) => p[4 * i] * .299 + p[4 * i + 1] * .587 + p[4 * i + 2] * .114;
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += grey(y * 9 + x + 1) > grey(y * 9 + x) ? 1 : 0;
  return bits;
}

function cutOut(photo, mask) {
  let top = SIZE, left = SIZE, bottom = -1, right = -1, count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < .5) continue;
    const y = Math.floor(i / SIZE), x = i % SIZE;
    count++; top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
  }
  if (count / mask.length < MIN_ANIMAL) return null;
  const h = bottom - top + 1, w = right - left + 1, out = new Float32Array(3 * SIZE * SIZE);
  const at = (c, y, x) => { const i = (top + y) * SIZE + left + x; return mask[i] < .5 ? GREY : photo[c * SIZE * SIZE + i]; };
  const spot = (i, n) => { const s = Math.min(Math.max((i + .5) * n / SIZE - .5, 0), n - 1), a = Math.floor(s); return [a, Math.min(a + 1, n - 1), s - a]; };
  for (let y = 0; y < SIZE; y++) {
    const [y0, y1, fy] = spot(y, h);
    for (let x = 0; x < SIZE; x++) {
      const [x0, x1, fx] = spot(x, w);
      for (let c = 0; c < 3; c++) {
        out[(c * SIZE + y) * SIZE + x] = (at(c, y0, x0) * (1 - fx) + at(c, y0, x1) * fx) * (1 - fy) + (at(c, y1, x0) * (1 - fx) + at(c, y1, x1) * fx) * fy;
      }
    }
  }
  return out;
}

const run = async (model, data) => (await model.run({ photo: new ort.Tensor('float32', data, [1, 3, SIZE, SIZE]) })).out.data;

async function describe(blob) {
  const [cutter, matcher] = await load();
  const bitmap = await createImageBitmap(blob);
  const p = pixels(bitmap, SIZE, SIZE), photo = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 3; c++) photo[c * SIZE * SIZE + i] = p[4 * i + c] / 255;
  const hash = fingerprint(bitmap), animal = cutOut(photo, await run(cutter, photo));
  bitmap.close();
  return animal ? { found: true, hash, vector: [...await run(matcher, animal)] } : { found: false, hash };
}

let queue = Promise.resolve();     // one photo at a time
self.onmessage = ({ data: { id, blob } }) => {
  queue = queue.then(async () => {
    try { self.postMessage({ id, result: blob ? await describe(blob) : (await load(), true) }); }
    catch (e) { self.postMessage({ id, error: String(e?.message ?? e) }); }
  });
};
