// node test-server.mjs: privacy, limits and bad input, against a server in memory
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { decide, open } from './moderate.mjs';
import { createApp } from './server.mjs';

let clock = Date.UTC(2027, 0, 1, 12);
const DAY = 864e5, unit = (i, mix = 0) => Array.from({ length: 384 }, (_, k) => k === i ? Math.sqrt(1 - mix * mix) : k === 300 ? mix : 0);
const sample = { id: 'sample-0', sample: true, name: 'S', species: 'cat', area: 'Klang', vectors: [unit(5)], photos: ['/model/samples/0-1.jpg'] };
async function serve(file, more) {
  const server = createApp({ file, samples: [sample], now: () => clock, ...more });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const phone = () => {
    let cookie = '';
    return async (method, path, input, headers = {}) => {
      const r = await fetch(`${base}/api/${path}`, { method, headers: { origin: base, cookie, ...(input && { 'content-type': 'application/json' }), ...headers }, body: input && (typeof input === 'string' ? input : JSON.stringify(input)) });
      const set = r.headers.get('set-cookie');
      if (set) { assert.match(set, /HttpOnly; SameSite=Strict/); cookie = set.split(';')[0]; }
      return { status: r.status, ...(r.headers.get('content-type') === 'application/json' ? await r.json() : { bytes: (await r.arrayBuffer()).byteLength, type: r.headers.get('content-type') }) };
    };
  };
  return { server, base, phone };
}
let n = 0;
const photo = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, ++n)]).toString('base64');
const finger = () => [...randomBytes(64)].map((b) => b & 1).join('');
const pet = (i, more) => ({ name: 'Tom', species: 'cat', area: 'Klang', mark: 'white paw', photos: [photo(), photo()], vectors: [unit(i), unit(i, .1)], hashes: [finger(), finger()], ...more });
const report = (i, more) => ({ species: 'cat', area: 'Shah Alam', photo: photo(), vector: unit(i, .2), hash: finger(), km: 50, ...more });

const { server, base, phone } = await serve();
const owner = phone(), finder = phone(), stranger = phone();

// a stranger's phone is not remembered until it does something
assert.deepEqual((await stranger('GET', 'me')).pets, []);

// register on one phone, find on another
assert.equal((await owner('POST', 'pets', pet(1))).refused, null);
const found = await finder('POST', 'reports', report(1));
assert.equal(found.results[0].name, 'Tom'); assert.equal(found.compared, 2);
assert.ok(!/white paw|device|vector|mark/.test(JSON.stringify(found)), 'the secret mark must not reach a finder');
assert.equal((await finder('GET', found.results[0].photo.slice(5))).type, 'image/jpeg');
let me = await owner('GET', 'me');
assert.equal(me.pets[0].mark, 'white paw'); assert.equal(me.pets[0].alike[0].report, found.report); assert.equal(me.fund.left, 498);
assert.ok(!/device/.test(JSON.stringify(me)));

// messages in both directions, seen by those two only
const start = { pet: found.results[0].pet, report: found.report, text: 'I have your cat' };
assert.equal((await stranger('POST', 'threads', start)).status, 404);
const { id } = await finder('POST', 'threads', start);
assert.equal((await finder('POST', 'threads', start)).status, 409);
assert.equal((await owner('POST', 'threads', start)).status, 409);
assert.equal((await owner('POST', 'messages', { thread: id, text: '<b>Thank you</b>' })).status, 200);
assert.equal((await stranger('POST', 'messages', { thread: id, text: 'hi' })).status, 404);
assert.deepEqual((await finder('GET', 'me')).threads[0].messages.map((m) => [m.mine, m.text]), [[true, 'I have your cat'], [false, '<b>Thank you</b>']]);
assert.deepEqual((await stranger('GET', 'me')).threads, []);
assert.equal((await owner('GET', 'me')).pets[0].alike.length, 0);

// the owner can write first, but only about an animal that looks like the pet
const second = await finder('POST', 'reports', report(1, { vector: unit(1, .3) })), unlike = await finder('POST', 'reports', report(9));
assert.equal((await owner('POST', 'threads', { ...start, report: unlike.report })).status, 404);
assert.equal((await owner('POST', 'threads', { ...start, report: second.report })).status, 200);

// nobody can delete what is not theirs; removing a pet removes its photos and messages
assert.equal((await stranger('DELETE', `pets/${start.pet}`)).status, 404);
assert.equal((await stranger('DELETE', `reports/${found.report}`)).status, 404);
const again = pet(2);
await owner('POST', 'pets', again);
assert.match((await owner('POST', 'pets', pet(3))).error, /Plus allows/);
assert.equal((await owner('POST', 'plus', {})).status, 200); assert.equal((await owner('POST', 'plus', {})).status, 409);
assert.match((await owner('POST', 'pets', pet(3))).refused, /per owner/);
assert.equal((await owner('DELETE', `pets/${start.pet}`)).status, 200);
assert.equal((await finder('GET', found.results[0].photo.slice(5))).status, 404);
assert.deepEqual((await finder('GET', 'me')).threads, []);
assert.match((await stranger('POST', 'pets', pet(4, { hashes: again.hashes }))).refused, /sponsored before/);     // same photos, other phone
assert.equal((await owner('GET', 'me')).fund.total, 28);

// a sample search stores nothing and shows no real pets
const before = (await stranger('GET', 'me')).reports.length, trial = await stranger('POST', 'reports', report(2, { sample: true, photo: undefined, km: 0, sampleOf: 'sample-0' }));
assert.deepEqual([trial.compared, trial.place, trial.report], [1, 1, null]); assert.equal((await stranger('GET', 'me')).reports.length, before);

// limits
assert.equal((await finder('POST', 'reports', report(1, { hash: finger() }))).status, 200);
const same = report(1), first = await finder('POST', 'reports', same); assert.equal((await finder('POST', 'reports', { ...same, km: 0 })).report, first.report);     // a wider search, one report
assert.match((await finder('POST', 'reports', { ...same, species: 'dog' })).error, /already been reported/);
assert.match((await finder('POST', 'reports', report(1))).error, /Limit reached/);
clock += DAY; assert.equal((await finder('POST', 'reports', report(1))).status, 200);
clock += 91 * DAY; assert.equal((await finder('GET', 'me')).reports.length, 0);

// bad input
const bad = async (input, headers) => (await stranger('POST', 'pets', input, headers)).status;
for (const more of [{ species: 'fox' }, { area: 'toString' }, { name: ' ' }, { name: 'x'.repeat(31) }, { mark: 5 }, { photos: [photo()] }, { photos: 'ab' }, { photos: null }, { vectors: [unit(1)] }, { vectors: [[1], [1]] },
  { vectors: [unit(1), Array(384).fill('1')] }, { vectors: [Array(384).fill(0), unit(1)] }, { hashes: ['1', '0'] }, { photos: [Buffer.from('<svg onload=alert(1)>'.repeat(20)).toString('base64'), photo()] }]) assert.equal(await bad(pet(1, more)), 400, JSON.stringify(more).slice(0, 60));
for (const raw of ['{', '[]', 'null', '"a"']) assert.equal(await bad(raw), 400);
assert.equal(await bad(pet(1), { 'content-type': 'text/plain' }), 415);
assert.equal(await bad(JSON.stringify({ name: 'x'.repeat(2.1e6) })), 413);
assert.equal(await bad(pet(1), { origin: 'https://evil.example' }), 403);
assert.equal((await finder('POST', 'messages', { thread: "' OR 1=1 --", text: 'x' })).status, 404);
assert.equal((await stranger('GET', 'constructor')).status, 404); assert.equal((await stranger('GET', 'photos')).status, 404);

// only the page's own files are served
const raw = (path) => new Promise((ok) => { const s = connect(server.address().port, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)); let t = ''; s.on('data', (d) => { t += d; }).on('close', () => ok(Number(t.split(' ')[1]))); });
for (const p of ['/../server.mjs', '/%2e%2e/server.mjs', '/..%2fserver.mjs', '/%2e%2e%2fserver-data/wayhome.db', '/%00', '/%', '/model']) assert.ok([400, 404].includes(await raw(p)), p);
assert.equal(await raw('/'), 200); assert.equal(await raw('/match.js'), 200);
assert.match((await fetch(base)).headers.get('content-security-policy'), /default-src 'self'/);
server.close(); server.closeAllConnections();

// old reports and their photos are deleted from the disk
const file = join(mkdtempSync(join(tmpdir(), 'way-')), 'way.db'), db = new DatabaseSync(file);
createApp({ file }).emit('close');
db.prepare('INSERT INTO reports VALUES (?, ?, ?, ?, ?, ?, ?)').run('old', 'd', 'cat', 'Klang', '[]', '', clock - 91 * DAY);
db.prepare('INSERT INTO photos VALUES (?, NULL, ?, ?)').run('p', 'old', Buffer.from('x'));
createApp({ file, now: () => clock }).emit('close');
assert.deepEqual(['reports', 'photos'].map((t) => db.prepare(`SELECT count(*) n FROM ${t}`).get().n), [0, 0]);
db.close();

// block: both sides disappear for each other, the other person is not told, and it can be undone
const shared = join(mkdtempSync(join(tmpdir(), 'way-')), 'way.db'), safe = await serve(shared), look = new DatabaseSync(shared);
const rude = safe.phone(), victims = Array.from({ length: 4 }, () => safe.phone()), bystander = safe.phone();
const talks = [];
for (const [i, v] of victims.entries()) {
  await v('POST', 'pets', pet(20 + i));
  const r = await rude('POST', 'reports', report(20 + i)), target = r.results.find((x) => !x.sample);
  const t = await (i < 3 ? rude : v)('POST', 'threads', { pet: target.pet, report: r.report, text: `Pay me ${i}` });
  talks.push({ thread: t.id, report: r.report, pet: target.pet });
}
await bystander('POST', 'pets', pet(60));
assert.equal((await bystander('POST', 'blocks', { thread: talks[0].thread })).status, 404);       // not their conversation
assert.equal((await bystander('POST', 'blocks', { report: talks[0].report })).status, 404);       // a photo they were never shown
assert.equal((await victims[0]('POST', 'blocks', { pet: talks[0].pet })).status, 404);            // yourself
assert.equal((await victims[0]('POST', 'blocks', { thread: talks[0].thread, reason: 'x' })).status, 400);
assert.equal((await victims[0]('POST', 'blocks', { thread: talks[0].thread })).status, 200);
const after = await victims[0]('GET', 'me');
assert.deepEqual([after.threads.length, after.pets[0].alike.length, after.blocks], [0, 0, 1]);
assert.ok(!(await rude('GET', 'me')).threads.some((t) => t.id === talks[0].thread)); assert.equal((await rude('GET', 'me')).blocks, 0);
assert.equal((await rude('POST', 'messages', { thread: talks[0].thread, text: 'hey' })).status, 404); assert.equal((await victims[0]('POST', 'messages', { thread: talks[0].thread, text: 'hey' })).status, 404);
assert.equal((await victims[0]('DELETE', 'blocks')).status, 200); assert.equal((await victims[0]('GET', 'me')).threads.length, 1);

// report: three people they wrote to pause someone; a report without a message from them does not count
clock += 1000;
assert.equal((await victims[3]('POST', 'blocks', { thread: talks[3].thread, reason: 'rude' })).status, 200);
for (const i of [0, 1]) { assert.equal((await victims[i]('POST', 'blocks', { thread: talks[i].thread, reason: 'money' })).status, 200); clock += DAY; }
assert.equal((await rude('GET', 'me')).paused, false);
assert.equal((await rude('DELETE', `reports/${talks[0].report}`)).status, 200);       // deleting the photo does not delete the evidence
assert.equal((await victims[2]('POST', 'blocks', { thread: talks[2].thread, reason: 'fake' })).status, 200);
assert.equal((await rude('GET', 'me')).paused, true);
assert.equal((await rude('POST', 'reports', report(60))).status, 403); assert.equal((await rude('POST', 'pets', pet(61))).status, 403);
const cases = open(look);
assert.equal(cases.length, 4); assert.deepEqual(cases.map((c) => c.counts).sort(), [0, 1, 1, 1]);
assert.deepEqual(cases.find((c) => c.reason === 'money').messages, [{ from: 'accused', text: 'Pay me 0' }]);
assert.ok(look.prepare('SELECT min(length(jpeg)) n FROM abuse').get().n > 100);
decide(look, cases.find((c) => c.reason === 'fake').id, 'dismissed'); assert.equal((await rude('GET', 'me')).paused, false);
decide(look, cases.find((c) => c.reason === 'money').id, 'upheld'); assert.deepEqual([(await rude('GET', 'me')).paused, (await rude('GET', 'me')).reports.length], [true, 0]);
assert.throws(() => decide(look, cases.find((c) => c.reason === 'money').id, 'dismissed'), /No open report/);

// a paused person's pet is not shown to finders
look.prepare("UPDATE abuse SET accused = (SELECT device FROM pets WHERE id = ?) WHERE verdict = 'upheld'").run(talks[3].pet);
assert.ok(!(await bystander('POST', 'reports', report(23))).results.some((r) => r.pet === talks[3].pet));
assert.equal((await victims[3]('GET', 'me')).paused, true); assert.equal((await rude('GET', 'me')).paused, false);

// reports by one phone are limited, a plain block is not; old evidence is wiped but a decision stays
const many = await Promise.all(Array.from({ length: 6 }, (_, i) => safe.phone()('POST', 'pets', pet(70 + i)))); assert.ok(many.every((m) => m.status === 200));
clock += DAY;
const flags = (await bystander('POST', 'reports', report(70))).results.filter((r) => !r.sample && !r.mine).map((r) => r.pet).filter((p) => p !== talks[1].pet).slice(0, 5);
assert.equal(flags.length, 5);
for (const p of flags) assert.equal((await bystander('POST', 'blocks', { pet: p, reason: 'fake' })).status, 200);
assert.equal((await bystander('POST', 'blocks', { pet: talks[1].pet, reason: 'fake' })).status, 429); assert.equal((await bystander('POST', 'blocks', { pet: talks[1].pet })).status, 200);
assert.equal(look.prepare('SELECT sum(counts) n FROM abuse WHERE reason = ?').get('fake').n, 1);
clock += 91 * DAY; safe.server.close(); safe.server.closeAllConnections();
createApp({ file: shared, now: () => clock }).emit('close');
assert.deepEqual({ ...look.prepare('SELECT count(*) n, max(messages) m, max(jpeg) j FROM abuse').get() }, { n: 1, m: '[]', j: null });
look.close();

// reward: only the owner offers, only the finder chooses, once; only the part passed on reaches the fund
const thanks = await serve(), [mum, kind, thief] = [thanks.phone(), thanks.phone(), thanks.phone()];
await mum('POST', 'pets', pet(1));
const seen = await kind('POST', 'reports', report(1)), chat = (await kind('POST', 'threads', { pet: seen.results[0].pet, report: seen.report, text: 'Found' })).id;
const offer = async (amount, who = mum) => (await who('POST', 'rewards', { thread: chat, amount })).status, choose = async (share, amount, who = kind) => (await who('POST', 'choices', { thread: chat, share, amount })).status;
const fund = async () => (await thief('GET', 'me')).fund.total, rewardOf = async (who) => (await who('GET', 'me')).threads[0].reward;
assert.equal(await offer(100), 409);       // the owner has not written yet
await mum('POST', 'messages', { thread: chat, text: 'Mine!' });
for (const amount of [9, 1001, -50, 10.5, '100', null, undefined]) assert.equal(await offer(amount), 400, String(amount));
assert.deepEqual([await offer(100, kind), await offer(100, thief), await choose('all', 100)], [403, 404, 409]);
assert.equal(await offer(500), 200); assert.equal(await offer(100), 409);
assert.deepEqual(await rewardOf(kind), { amount: 500, passed: null }); assert.equal(await fund(), 2);       // an offer is not money yet
assert.equal((await kind('DELETE', `rewards/${chat}`)).status, 409); assert.equal((await thief('DELETE', `rewards/${chat}`)).status, 404);
assert.equal((await mum('DELETE', `rewards/${chat}`)).status, 200); assert.equal(await offer(25), 200);
assert.deepEqual([await choose('half', 500), await choose('toString', 25), await choose('half', 25, mum), await choose('half', 25, thief)], [409, 400, 403, 404]);       // the first saw the old offer
assert.equal(await choose('half', 25), 200); assert.equal(await choose('all', 25), 409); assert.equal(await fund(), 15);
assert.deepEqual(await rewardOf(mum), { amount: 25, passed: 13 }); assert.equal((await mum('DELETE', `rewards/${chat}`)).status, 409); assert.equal(await offer(100), 409);
clock += 31 * DAY; assert.equal(await offer(100), 200); assert.equal(await choose('none', 100), 200); assert.equal(await fund(), 15);       // lost and found again later
assert.equal((await mum('DELETE', `pets/${seen.results[0].pet}`)).status, 200); assert.equal(await fund(), 15);
const own = await mum('POST', 'pets', pet(2)), self = await mum('POST', 'reports', report(2)), alone = (await mum('POST', 'threads', { pet: self.results[0].pet, report: self.report, text: 'me' })).id;
assert.equal(own.status, 200); assert.equal((await mum('POST', 'rewards', { thread: alone, amount: 50 })).status, 403);
thanks.server.close(); thanks.server.closeAllConnections();

// behind a proxy, over https: secure cookie, own address only, and an invented visitor address does not reset the limits
const live = await serve(undefined, { origin: 'https://way.example', proxies: 1 }), post = (from, origin = 'https://way.example') => fetch(`${live.base}/api/plus`, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': from }, body: '{}' });
assert.match((await post('1.1.1.1')).headers.get('set-cookie'), /; Secure$/);
assert.equal((await post('1.1.1.1', live.base)).status, 403);
const tries = [];
for (let i = 0; i < 20; i++) tries.push((await post(`9.9.9.${i}, 1.1.1.1`)).status);
assert.deepEqual([tries[18], tries[19]], [200, 429]); assert.equal((await post('2.2.2.2')).status, 200);
live.server.close(); live.server.closeAllConnections();

// floods from one network
const flood = await serve(), codes = [];
for (let i = 0; i < 21; i++) codes.push((await flood.phone()('POST', 'plus', {})).status);
assert.deepEqual([codes[19], codes[20]], [200, 429]);
const calm = flood.phone(); let last;
for (let i = 0; i < 300; i++) last = (await calm('GET', 'me')).status;
assert.equal(last, 429);
flood.server.close(); flood.server.closeAllConnections();
console.log('server checks passed');
