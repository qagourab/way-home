// Pure logic, no browser parts: tested by test.mjs.
export const SHORTLIST = 10;
export const REPORTS_PER_DAY = 5;
const SAME_PHOTO_BITS = 10;   // of 64: closer than this is the same picture again

// Measured on 1,067 pets of rescuers the matcher never saw (cutoffs.py). Above STRONG: 59% of right pets, about 0.13% of
// other pets. Above POSSIBLE: 84% and about 2%.
export const STRONG = 0.55, POSSIBLE = 0.4;

export const AREAS = {
  'Petaling Jaya': [3.107, 101.607], 'Kuala Lumpur': [3.139, 101.687], 'Shah Alam': [3.073, 101.518], 'Subang Jaya': [3.057, 101.585],
  'Klang': [3.045, 101.446], 'Kajang': [2.993, 101.787], 'Ampang': [3.150, 101.767], 'Seremban': [2.726, 101.938],
  'Ipoh': [4.597, 101.090], 'George Town': [5.414, 100.329], 'Melaka': [2.190, 102.250], 'Johor Bahru': [1.493, 103.741],
  'Kuantan': [3.808, 103.326], 'Kota Kinabalu': [5.980, 116.073], 'Kuching': [1.553, 110.359],
};

export function km(a, b) {
  const [p, q] = [AREAS[a], AREAS[b]], r = Math.PI / 180;
  const h = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
}

export const similarity = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const label = (s) => s >= STRONG ? 'Strong match' : s >= POSSIBLE ? 'Possible match' : 'Weak match';

// Same species within the distance, closest-looking first. An entry scores by its best photo.
export function shortlist(photo, entries, maxKm = Infinity) {
  return entries
    .filter((e) => e.species === photo.species && km(e.area, photo.area) <= maxKm)
    .map((e) => ({ entry: e, km: km(e.area, photo.area), score: Math.max(...e.vectors.map((v) => similarity(v, photo.vector))) }))
    .sort((a, b) => b.score - a.score);
}

export const samePhoto = (a, b) => [...a].filter((c, i) => c !== b[i]).length <= SAME_PHOTO_BITS;

// The square a person placed on a w x h photo, kept inside it. x and y are its middle, size its share of the shorter side; all 0 to 1.
export function square(w, h, { x, y, size }) {
  const side = Math.max(1, Math.round(Math.min(w, h) * size)), from = (middle, whole) => Math.round(Math.min(Math.max(middle * whole - side / 2, 0), whole - side));
  return { left: from(x, w), top: from(y, h), side };
}

export const NO_ANIMAL = 'No cat or dog found in this photo. Try one where the whole animal shows.';

// Why a found report is refused, or null. `reports` are the ones made on this device.
export function refuse(photo, reports, now) {
  if (!photo.found) return NO_ANIMAL;
  if (reports.some((r) => samePhoto(r.hash, photo.hash))) return 'This photo has already been reported.';
  if (reports.filter((r) => now - r.at < 864e5).length >= REPORTS_PER_DAY) return `Limit reached: ${REPORTS_PER_DAY} reports a day from one device.`;
  return null;
}
