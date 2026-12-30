// node test.mjs
import assert from 'node:assert/strict';
import { SPONSOR, passedOn, plusUntil, sponsorLeft, sponsorRefuses } from './fund.js';
import { AREAS, km, refuse, samePhoto, shortlist, square } from './match.js';

assert.equal(km('Klang', 'Klang'), 0);
assert.ok(Math.abs(km('Kuala Lumpur', 'George Town') - 293) < 10);
assert.ok(Object.values(AREAS).every(([lat, lng]) => lat > 0 && lat < 8 && lng > 99 && lng < 120));

const pet = (id, species, area, ...vectors) => ({ id, species, area, vectors });
const pets = [pet('a', 'dog', 'Klang', [1, 0], [0, 1]), pet('b', 'dog', 'Klang', [.6, .8]), pet('c', 'cat', 'Klang', [0, 1]), pet('d', 'dog', 'Kuching', [0, 1])];
const photo = { species: 'dog', area: 'Klang', vector: [0, 1] };
assert.deepEqual(shortlist(photo, pets, 50).map((r) => r.entry.id), ['a', 'b']);       // best photo counts, no cats, nobody far away
assert.deepEqual(shortlist(photo, pets).map((r) => r.entry.id), ['a', 'd', 'b']);
assert.deepEqual(shortlist(photo, []), []);

const h = '0'.repeat(64), other = '1'.repeat(64), day = 864e5;
assert.ok(samePhoto(h, '1'.repeat(10) + '0'.repeat(54)) && !samePhoto(h, '1'.repeat(11) + '0'.repeat(53)));
const ok = { found: true, hash: h };
assert.equal(refuse(ok, [], 0), null);
assert.match(refuse({ found: false, hash: h }, [], 0), /No cat or dog/);
assert.match(refuse(ok, [{ hash: h, at: 0 }], 9 * day), /already/);
const five = Array(5).fill({ hash: other, at: 0 });
assert.match(refuse(ok, five, day - 1), /Limit/);
assert.equal(refuse(ok, five, day), null);
const now = 1e12, plus = { kind: 'plus', at: now, amount: 24 }, paid = (n, hash) => ({ kind: 'sponsor', amount: SPONSOR.perPet, hashes: [hash], at: n });
assert.equal(plusUntil([], now), null);
assert.ok(plusUntil([plus], now + 364 * day) && !plusUntil([plus], now + 365 * day));
const tom = { species: 'cat', hashes: [h], vectors: [[1, 0]] };
assert.equal(sponsorRefuses(tom, [], []), null);
assert.match(sponsorRefuses(tom, [], [paid(1, h)]), /sponsored before/);
assert.match(sponsorRefuses(tom, [pet('x', 'cat', 'Klang', [.8, .6])], []), /already registered/);
assert.equal(sponsorRefuses(tom, [pet('x', 'dog', 'Klang', [.8, .6]), pet('y', 'cat', 'Klang', [0, 1])], []), null);
assert.match(sponsorRefuses(tom, [], [paid(1, other), paid(2, other)]), /per owner/);
assert.match(sponsorRefuses(tom, [], [{ ...paid(1, other), amount: SPONSOR.budget - 1 }]), /used up/);
assert.equal(sponsorLeft([plus, paid(1, h), { amount: 12 }]), SPONSOR.budget - SPONSOR.perPet);
assert.deepEqual(['all', 'half', 'none'].map((s) => passedOn(25, s)), [25, 13, 0]);
assert.deepEqual(square(800, 600, { x: .5, y: .5, size: .5 }), { left: 250, top: 150, side: 300 });
assert.deepEqual(square(800, 600, { x: 1, y: 0, size: .5 }), { left: 500, top: 0, side: 300 });       // stays inside the photo
assert.deepEqual(square(600, 800, { x: .1, y: .9, size: 1 }), { left: 0, top: 200, side: 600 });
console.log('all checks passed');
