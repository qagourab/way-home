// Way Home server: node server.mjs, then open http://127.0.0.1:8765/. No packages needed (Node 22).
// Reachable from this computer only, unless HOST is set.
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { FREE_PETS, PLUS_PETS, PLUS_RM, REWARD, SHARES, SPONSOR, passedOn, plusUntil, sponsorLeft, sponsorRefuses } from './app/fund.js';
import { AREAS, POSSIBLE, SHORTLIST, refuse, samePhoto, shortlist } from './app/match.js';

const HERE = dirname(fileURLToPath(import.meta.url)), APP = join(HERE, 'app');
const DAY = 864e5, KEEP_REPORTS = 90 * DAY, MAX_BODY = 2e6, MAX_PHOTO = 6e5, MAX_STORED = 5000, MESSAGES_PER_DAY = 30, OWNERS_PER_REPORT = 3, FLAGS_PER_DAY = 5, PAUSE_AT = 3, REWARD_EVERY = 30 * DAY;
const REASONS = ['money', 'rude', 'fake', 'other'];
const PER_ADDRESS = { minute: 300, devices: 20, reports: 30, sponsored: 6, flags: 1 };       // all but the first are per day; flags: per reported person
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
const SAFE = {
  'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
};
const SCHEMA = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS pets (id TEXT PRIMARY KEY, device TEXT NOT NULL, name TEXT NOT NULL, species TEXT NOT NULL, area TEXT NOT NULL, mark TEXT NOT NULL, vectors TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, device TEXT NOT NULL, species TEXT NOT NULL, area TEXT NOT NULL, vectors TEXT NOT NULL, hash TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, pet TEXT REFERENCES pets ON DELETE CASCADE, report TEXT REFERENCES reports ON DELETE CASCADE, jpeg BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, pet TEXT NOT NULL REFERENCES pets ON DELETE CASCADE, report TEXT NOT NULL REFERENCES reports ON DELETE CASCADE, UNIQUE (pet, report));
  CREATE TABLE IF NOT EXISTS messages (thread TEXT NOT NULL REFERENCES threads ON DELETE CASCADE, device TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, device TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, amount INTEGER NOT NULL, hashes TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS rewards (thread TEXT PRIMARY KEY REFERENCES threads ON DELETE CASCADE, amount INTEGER NOT NULL, passed INTEGER, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS blocks (device TEXT NOT NULL, other TEXT NOT NULL, PRIMARY KEY (device, other));
  CREATE TABLE IF NOT EXISTS abuse (id TEXT PRIMARY KEY, device TEXT NOT NULL, accused TEXT NOT NULL, reason TEXT NOT NULL, messages TEXT NOT NULL, jpeg BLOB, counts INTEGER NOT NULL, verdict TEXT, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS photo_pet ON photos (pet);
  CREATE INDEX IF NOT EXISTS photo_report ON photos (report);
  CREATE INDEX IF NOT EXISTS message_thread ON messages (thread);`;

class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }
const need = (ok, message, status = 400) => { if (!ok) throw new Refused(status, message); };
const newId = () => randomBytes(16).toString('hex');

// ---- checks on everything that comes in
const text = (v, max, what) => { need(typeof v === 'string' && v.trim() && v.length <= max, `Please enter ${what} (up to ${max} characters).`); return v.trim(); };
const place = (b) => { need(['cat', 'dog'].includes(b.species), 'Please choose dog or cat.'); need(Object.hasOwn(AREAS, b.area), 'Please choose an area.'); return { species: b.species, area: b.area }; };
const hash = (v) => { need(typeof v === 'string' && /^[01]{64}$/.test(v), 'Bad photo fingerprint.'); return v; };
function vector(v) {
  need(Array.isArray(v) && v.length === 384 && v.every(Number.isFinite), 'Bad photo description.');
  const size = Math.hypot(...v);
  need(size > .5 && size < 2, 'Bad photo description.');
  return v.map((x) => x / size);
}
function jpeg(v) {
  need(typeof v === 'string' && v.length <= MAX_PHOTO * 1.4, 'This photo is too large.');
  const b = Buffer.from(v, 'base64');
  need(b.length > 100 && b.length <= MAX_PHOTO && b.readUIntBE(0, 3) === 0xffd8ff, 'This file could not be read as a photo.');
  return b;
}
async function body(req) {
  need(/^application\/json/.test(req.headers['content-type'] ?? ''), 'Expected JSON.', 415);
  const parts = [];
  let size = 0;
  for await (const p of req) { size += p.length; need(size <= MAX_BODY, 'Too large.', 413); parts.push(p); }
  let v;
  try { v = JSON.parse(Buffer.concat(parts)); } catch { throw new Refused(400, 'Expected JSON.'); }
  need(v && typeof v === 'object' && !Array.isArray(v), 'Expected JSON.');
  return v;
}

// origin: the public https address, if there is one. proxies: how many servers stand in front and add the visitor's address.
export function createApp({ file = ':memory:', samples = [], now = Date.now, origin = '', proxies = 0 } = {}) {
  const db = new DatabaseSync(file), prepared = new Map();
  db.exec(SCHEMA);
  const q = (sql) => prepared.get(sql) ?? prepared.set(sql, db.prepare(sql)).get(sql);
  const parsed = (r) => ({ ...r, vectors: JSON.parse(r.vectors) });
  const payments = () => q('SELECT * FROM payments').all().map((p) => ({ ...p, hashes: JSON.parse(p.hashes) }));
  const photosOf = (kind, id) => q(`SELECT id FROM photos WHERE ${kind} = ? ORDER BY rowid`).all(id).map((p) => `/api/photos/${p.id}`);
  const together = (work) => { db.exec('BEGIN'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  const room = () => need(q('SELECT count(*) n FROM photos').get().n < MAX_STORED, 'This demo is full for now. Sample photos still work.', 503);
  const addressOf = (req) => (proxies && (req.headers['x-forwarded-for'] ?? '').split(',').at(-proxies)?.trim()) || req.socket.remoteAddress;       // earlier entries can be invented by the visitor

  // shortcut: counted in memory by network address, so a restart resets the counts; use the database if that is abused
  const counts = new Map();
  function under(address, what, span) {
    const key = `${what} ${address}`, slot = Math.floor(now() / span), c = counts.get(key);
    if (counts.size > 1e5) counts.clear();
    if (c?.slot === slot) return ++c.n <= PER_ADDRESS[what];
    counts.set(key, { slot, n: 1 });
    return true;
  }

  const say = (thread, device, words) => {
    need(q('SELECT count(*) n FROM messages WHERE device = ? AND at > ?').get(device, now() - DAY).n < MESSAGES_PER_DAY, `Limit reached: ${MESSAGES_PER_DAY} messages a day.`, 429);
    q('INSERT INTO messages VALUES (?, ?, ?, ?)').run(thread, device, words, now());
  };

  const blocked = (device) => new Set(q('SELECT other id FROM blocks WHERE device = ?1 UNION SELECT device FROM blocks WHERE other = ?1').all(device).map((r) => r.id));       // both ways
  const paused = () => new Set(q(`SELECT accused FROM abuse GROUP BY accused HAVING max(verdict = 'upheld') = 1 OR count(DISTINCT CASE WHEN counts = 1 AND verdict IS NULL THEN device END) >= ${PAUSE_AT}`).all().map((r) => r.accused));
  const hiddenFrom = (device) => blocked(device).union(paused());
  function talk(device, id) {       // a conversation this person takes part in
    const t = q('SELECT t.id, t.pet, p.device owner, r.device finder FROM threads t JOIN pets p ON p.id = t.pet JOIN reports r ON r.id = t.report WHERE t.id = ?').get(String(id)), away = blocked(device);
    need(t && [t.owner, t.finder].includes(device) && !away.has(t.owner) && !away.has(t.finder), 'This conversation is gone.', 404);
    return t;
  }

  const routes = {
    'GET me': ({ device }) => {
      const pay = payments(), away = blocked(device), hidden = hiddenFrom(device), reports = q('SELECT * FROM reports WHERE at > ?').all(now() - KEEP_REPORTS).map(parsed);
      const threads = q(`SELECT t.id, t.pet, t.report, p.name, p.device owner, r.device finder, r.area FROM threads t JOIN pets p ON p.id = t.pet JOIN reports r ON r.id = t.report
        WHERE p.device = ?1 OR r.device = ?1`).all(device).filter((t) => !away.has(t.owner) && !away.has(t.finder)).map((t) => ({
        id: t.id, pet: t.pet, report: t.report, name: t.name, area: t.area, owner: t.owner === device, finder: t.finder === device, photo: photosOf('report', t.report)[0],
        reward: q('SELECT amount, passed FROM rewards WHERE thread = ?').get(t.id) ?? null,
        messages: q('SELECT device, text, at FROM messages WHERE thread = ? ORDER BY rowid').all(t.id).map((m) => ({ mine: m.device === device, text: m.text, at: m.at })),
      }));
      return {
        pets: q('SELECT * FROM pets WHERE device = ? ORDER BY at').all(device).map(parsed).map((pet) => ({
          id: pet.id, name: pet.name, species: pet.species, area: pet.area, mark: pet.mark, photos: photosOf('pet', pet.id),
          alike: alike(pet, reports.filter((r) => !hidden.has(r.device))).filter((r) => !threads.some((t) => t.pet === pet.id && t.report === r.entry.id)).slice(0, SHORTLIST)
            .map((r) => ({ report: r.entry.id, score: r.score, km: r.km, area: r.entry.area, at: r.entry.at, photo: photosOf('report', r.entry.id)[0] })),
        })),
        reports: reports.filter((r) => r.device === device).map((r) => ({ id: r.id, species: r.species, area: r.area, at: r.at, photo: photosOf('report', r.id)[0] })),
        threads, paused: paused().has(device), blocks: q('SELECT count(*) n FROM blocks WHERE device = ?').get(device).n, plus: plusUntil(pay.filter((p) => p.device === device), now()),
        fund: { total: pay.reduce((s, p) => s + p.amount, 0), left: sponsorLeft(pay), latest: pay.sort((a, b) => b.at - a.at).slice(0, 20).map((p) => ({ name: p.name, amount: p.amount })) },
      };
    },
    'POST pets': ({ device, input, address }) => {
      const where = place(input), name = text(input.name, 30, 'a name'), mark = text(input.mark, 80, 'a mark');
      const several = (v) => Array.isArray(v) && v.length === input.photos?.length;
      need(several(input.photos) && [2, 3].includes(input.photos.length) && several(input.vectors) && several(input.hashes), 'Please add 2 or 3 photos.');
      const photos = input.photos.map(jpeg), hashes = input.hashes.map(hash), pet = { ...where, device, hashes, vectors: input.vectors.map(vector) };
      const pay = payments(), mine = q('SELECT * FROM pets WHERE device = ?').all(device).map(parsed), plus = plusUntil(pay.filter((p) => p.device === device), now());
      need(mine.length < (plus ? PLUS_PETS : FREE_PETS), plus ? `Limit reached: ${PLUS_PETS} pets.` : `You have ${FREE_PETS} pets registered for free. Plus allows up to ${PLUS_PETS}.`, 409);
      room();
      const refused = sponsorRefuses(pet, mine, pay) ?? (under(address, 'sponsored', DAY) ? null : 'too many new pets from this network today'), id = newId();
      together(() => {
        q('INSERT INTO pets VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, device, name, where.species, where.area, mark, JSON.stringify(pet.vectors), now());
        photos.forEach((p) => q('INSERT INTO photos VALUES (?, ?, NULL, ?)').run(newId(), id, p));
        if (!refused) q('INSERT INTO payments VALUES (?, ?, ?, ?, ?, ?, ?)').run(newId(), device, 'sponsor', `${SPONSOR.name}, one new pet`, SPONSOR.perPet, JSON.stringify(hashes), now());
      });
      return { refused };
    },
    'POST reports': ({ device, input, address }) => {
      const where = place(input), seen = { ...where, vector: vector(input.vector), hash: hash(input.hash), found: true };
      const km = Number(input.km) > 0 ? Number(input.km) : Infinity;
      const mine = q('SELECT * FROM reports WHERE device = ?').all(device), old = mine.find((r) => r.species === where.species && samePhoto(r.hash, seen.hash)), id = old?.id ?? newId();
      if (input.sample !== true && !old) {        // a sample search stores nothing and sees sample pets only; the same photo again only searches
        const photo = jpeg(input.photo), reason = refuse(seen, mine, now());
        need(!reason, reason, 409);
        room();
        need(under(address, 'reports', DAY), 'Too many reports from this network today.', 429);
        together(() => {
          q('INSERT INTO reports VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, device, where.species, where.area, JSON.stringify([seen.vector]), seen.hash, now());
          q('INSERT INTO photos VALUES (?, NULL, ?, ?)').run(newId(), id, photo);
        });
      }
      const hidden = hiddenFrom(device), pets = input.sample === true ? [] : q('SELECT * FROM pets WHERE species = ?').all(where.species).filter((p) => !hidden.has(p.device)).map(parsed);
      const ranked = shortlist(seen, [...pets, ...samples], km);
      return {
        report: input.sample === true ? null : id, compared: ranked.length, place: ranked.findIndex((r) => r.entry.id === input.sampleOf) + 1,
        results: ranked.slice(0, SHORTLIST).map(({ entry, score, km: far }) => ({ pet: entry.id, sample: Boolean(entry.sample), mine: entry.device === device, name: entry.name, area: entry.area, km: far, score, photo: entry.photos?.[0] ?? photosOf('pet', entry.id)[0] })),
      };
    },
    'POST threads': ({ device, input }) => {
      const words = text(input.text, 300, 'a message'), pet = q('SELECT * FROM pets WHERE id = ?').get(String(input.pet)), report = q('SELECT * FROM reports WHERE id = ?').get(String(input.report));
      need(pet && report && pet.species === report.species && [pet.device, report.device].includes(device), 'This pet or report is gone.', 404);
      const hidden = hiddenFrom(device);
      need(!hidden.has(pet.device) && !hidden.has(report.device), 'This pet or report is gone.', 404);
      if (report.device === device) need(q('SELECT count(*) n FROM threads WHERE report = ?').get(report.id).n < OWNERS_PER_REPORT, `You can write to ${OWNERS_PER_REPORT} owners for each photo.`, 429);
      else need(alike(parsed(pet), [parsed(report)]).length, 'This pet or report is gone.', 404);
      need(!q('SELECT 1 FROM threads WHERE pet = ? AND report = ?').get(pet.id, report.id), 'You are already in touch. See the messages.', 409);
      const id = newId();
      together(() => { q('INSERT INTO threads VALUES (?, ?, ?)').run(id, pet.id, report.id); say(id, device, words); });
      return { id };
    },
    'POST messages': ({ device, input }) => {
      const words = text(input.text, 300, 'a message');
      say(talk(device, input.thread).id, device, words);
      return {};
    },
    // The owner offers a reward once the pet is home. Simulated, and nothing is paid until the finder chooses.
    'POST rewards': ({ device, input }) => {
      const { amount } = input, t = talk(device, input.thread);
      need(t.owner === device && t.finder !== device, 'Only the owner can offer a reward, and not to themselves.', 403);
      need(Number.isInteger(amount) && amount >= REWARD.min && amount <= REWARD.max, `Please enter whole ringgit, from ${REWARD.min} to ${REWARD.max}.`);
      need(q('SELECT count(DISTINCT device) n FROM messages WHERE thread = ?').get(t.id).n === 2, 'You can offer a reward once you have both written.', 409);
      need(!q('SELECT 1 FROM rewards w JOIN threads t ON t.id = w.thread WHERE t.pet = ? AND w.at > ?').get(t.pet, now() - REWARD_EVERY), 'You already offered a reward for this pet.', 409);
      q('INSERT OR REPLACE INTO rewards VALUES (?, ?, NULL, ?)').run(t.id, amount, now());
      return {};
    },
    'DELETE rewards': ({ device, id }) => {
      need(talk(device, id).owner === device && q('DELETE FROM rewards WHERE thread = ? AND passed IS NULL').run(id).changes, 'This offer can no longer be taken back.', 409);
      return {};
    },
    // The finder decides, once. The amount they saw is sent along, in case the owner changed the offer meanwhile.
    'POST choices': ({ device, input }) => {
      const t = talk(device, input.thread), { amount, share } = input;
      need(typeof share === 'string' && Object.hasOwn(SHARES, share), 'Please choose what to do with the reward.');
      need(t.finder === device && t.owner !== device, 'Only the finder can choose.', 403);
      const offer = q('SELECT amount FROM rewards WHERE thread = ? AND passed IS NULL').get(t.id);
      need(offer && offer.amount === amount, 'This offer has changed. Please look again.', 409);
      const passed = passedOn(offer.amount, share);
      together(() => {
        q('UPDATE rewards SET passed = ? WHERE thread = ?').run(passed, t.id);
        if (passed) q('INSERT INTO payments VALUES (?, ?, ?, ?, ?, ?, ?)').run(newId(), t.owner, 'reward', 'Reward passed on by a finder', passed, '[]', now());
      });
      return {};
    },
    // Blocks the other person of a conversation, a found pet or a found-animal photo; with a reason, also reports them.
    'POST blocks': ({ device, input, address }) => {
      const { reason } = input, one = (sql, id) => q(sql).get(String(id));
      need(reason === undefined || REASONS.includes(reason), 'Please choose a reason.');
      const t = input.thread !== undefined && one('SELECT t.id, t.pet, t.report, p.device owner, r.device finder FROM threads t JOIN pets p ON p.id = t.pet JOIN reports r ON r.id = t.report WHERE t.id = ?', input.thread);
      need(input.thread === undefined || (t && [t.owner, t.finder].includes(device)), 'This conversation is gone.', 404);
      const owner = t ? t.finder === device : input.pet !== undefined, kind = owner ? 'pet' : 'report', id = t ? t[kind] : input[kind];
      const entry = one(`SELECT * FROM ${kind}s WHERE id = ?`, id);
      need(entry && entry.device !== device, 'This pet or report is gone.', 404);
      if (!t && !owner) need(q('SELECT * FROM pets WHERE device = ?').all(device).some((p) => alike(parsed(p), [parsed(entry)]).length), 'This pet or report is gone.', 404);
      const other = entry.device;
      together(() => {
        q('INSERT OR IGNORE INTO blocks VALUES (?, ?)').run(device, other);
        if (!reason) return;
        need(q('SELECT count(*) n FROM abuse WHERE device = ? AND at > ?').get(device, now() - DAY).n < FLAGS_PER_DAY, `Limit reached: ${FLAGS_PER_DAY} reports of people a day. You can still block without a reason.`, 429);
        const talk = t ? q('SELECT device, text FROM messages WHERE thread = ? ORDER BY rowid').all(t.id).map((m) => ({ from: m.device === device ? 'reporter' : 'accused', text: m.text })) : [];
        // only someone they really wrote to counts towards a pause, and once a day per network: fake phones cannot silence an owner
        const counts = talk.some((m) => m.from === 'accused') && !paused().has(device) && under(`${address} ${other}`, 'flags', DAY);
        q('INSERT INTO abuse VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)').run(newId(), device, other, reason, JSON.stringify(talk), q(`SELECT jpeg FROM photos WHERE ${kind} = ? ORDER BY rowid`).get(entry.id)?.jpeg ?? null, Number(counts), now());
      });
      return {};
    },
    'DELETE blocks': ({ device }) => { q('DELETE FROM blocks WHERE device = ?').run(device); return {}; },
    'POST plus': ({ device }) => {        // simulated: nothing is charged
      need(!plusUntil(payments().filter((p) => p.device === device), now()), 'Plus is already on.', 409);
      q('INSERT INTO payments VALUES (?, ?, ?, ?, ?, ?, ?)').run(newId(), device, 'plus', 'Way Home Plus, 1 year', PLUS_RM, '[]', now());
      return {};
    },
    'DELETE pets': ({ device, id }) => { need(q('DELETE FROM pets WHERE id = ? AND device = ?').run(id, device).changes, 'This pet is gone.', 404); return {}; },
    'DELETE reports': ({ device, id }) => { need(q('DELETE FROM reports WHERE id = ? AND device = ?').run(id, device).changes, 'This report is gone.', 404); return {}; },
  };

  async function api(req, res, [what, id]) {
    const address = addressOf(req);
    need(under(address, 'minute', 6e4), 'Too many requests. Please wait a minute.', 429);
    if (req.method === 'GET' && what === 'photos') {       // ids cannot be guessed; they are given only to people comparing
      const p = q('SELECT jpeg FROM photos WHERE id = ?').get(id ?? '');
      need(p, 'This photo is gone.', 404);
      return res.writeHead(200, { ...SAFE, 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' }).end(p.jpeg);
    }
    const route = routes[`${req.method} ${what}`];
    need(route, 'Not found.', 404);
    const extra = {};
    let key = /(?:^|; )way=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
    if (req.method !== 'GET') {
      let from;
      try { from = new URL(req.headers.origin).host; } catch { /* no origin: refused below */ }
      need(origin ? req.headers.origin === origin : from && from === req.headers.host, 'Requests must come from the Way Home page.', 403);
      if (!key) {
        need(under(address, 'devices', DAY), 'Too many new devices from this network today.', 429);
        key = randomBytes(32).toString('hex');
        extra['set-cookie'] = `way=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${origin.startsWith('https:') ? '; Secure' : ''}`;
      }
    }
    const device = createHash('sha256').update(key ?? newId()).digest('hex');       // the key itself is never stored
    need(req.method !== 'POST' || what === 'blocks' || !paused().has(device), 'Paused after several reports from other people, until a person has checked them.', 403);
    const answer = route({ device, id, address, input: req.method === 'POST' ? await body(req) : {} });
    res.writeHead(200, { ...SAFE, ...extra, 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(answer));
  }

  async function file_(res, path) {
    const full = normalize(join(APP, path === '/' ? 'index.html' : path));
    need(full.startsWith(APP + sep) && TYPES[extname(full)], 'Not found.', 404);
    const info = await stat(full).catch(() => { throw new Refused(404, 'Not found.'); });
    need(info.isFile(), 'Not found.', 404);
    res.writeHead(200, { ...SAFE, 'content-type': TYPES[extname(full)], 'cache-control': /^\/(model|vendor)\//.test(path) ? 'max-age=86400' : 'no-cache', 'content-length': info.size });
    createReadStream(full).on('error', () => res.destroy()).pipe(res);       // the model files are 23 MB each: never whole in memory
  }

  const server = createServer(async (req, res) => {
    try {
      let path;
      try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { throw new Refused(400, 'Bad address.'); }
      if (path.startsWith('/api/')) return await api(req, res, path.slice(5).split('/'));
      need(req.method === 'GET', 'Not found.', 404);
      await file_(res, path);
    } catch (e) {
      if (!(e instanceof Refused)) console.error(e);
      if (res.headersSent) return res.destroy();
      res.writeHead(e.status ?? 500, { ...SAFE, 'content-type': 'application/json', connection: 'close' }).end(JSON.stringify({ error: e instanceof Refused ? e.message : 'Something went wrong. Please try again.' }));
    }
  });
  const forget = () => {
    q('DELETE FROM reports WHERE at < ?').run(now() - KEEP_REPORTS);
    q("DELETE FROM abuse WHERE at < ? AND verdict IS NOT 'upheld'").run(now() - KEEP_REPORTS);
    q("UPDATE abuse SET messages = '[]', jpeg = NULL WHERE at < ?").run(now() - KEEP_REPORTS);
  }, hourly = setInterval(forget, 36e5).unref();
  forget();
  server.on('close', () => { clearInterval(hourly); db.close(); });
  return server;
}

// Found animals that look like this pet, best first.
// shortcut: compares with every stored report; fine for thousands, use a vector index beyond that
function alike(pet, reports) {
  const best = new Map();
  for (const v of pet.vectors) for (const r of shortlist({ vector: v, species: pet.species, area: pet.area }, reports)) if (r.score >= POSSIBLE && r.score > (best.get(r.entry.id)?.score ?? 0)) best.set(r.entry.id, r);
  return [...best.values()].sort((a, b) => b.score - a.score);
}

const NAMES = 'Milo Luna Coco Bobo Oreo Mochi Kopi Tigger Bella Rusty Simba Nala Teh Ginger Socks Lucky Biscuit Max Daisy Pepper'.split(' ');
export function readSamples(path = join(APP, 'model/samples.json')) {
  if (!existsSync(path)) return [];
  const places = Object.keys(AREAS);
  return JSON.parse(readFileSync(path)).map((s, i) => ({
    id: `sample-${i}`, sample: true, name: `${NAMES[i % NAMES.length]}${i < NAMES.length ? '' : ' II'}`, species: s.species, area: places[i % 7],
    vectors: s.vectors.slice(1), photos: [1, 2].map((n) => `/model/samples/${i}-${n}.jpg`),
  }));
}

// Settings for a public server: ORIGIN=https://its.address PROXIES=1 DATA=/a/folder/outside/the/site
export function start({ HOST = '127.0.0.1', PORT = 8765, DATA = join(HERE, 'server-data'), ORIGIN = '', PROXIES = 0 } = process.env) {
  if (ORIGIN && new URL(ORIGIN).origin !== ORIGIN) throw new Error('ORIGIN must look like https://example.com');
  mkdirSync(DATA, { recursive: true, mode: 0o700 });
  return createApp({ file: join(DATA, 'wayhome.db'), samples: readSamples(), origin: ORIGIN, proxies: Number(PROXIES) }).listen(Number(PORT), HOST, () => console.log(`Way Home: ${ORIGIN || `http://${HOST}:${PORT}`}/`));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) start();
