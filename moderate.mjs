// For the person who checks reports of abuse:
//   node moderate.mjs                    lists the open reports
//   node moderate.mjs photo ID out.jpg   saves the reported photo
//   node moderate.mjs dismiss ID         nothing wrong: this report no longer counts
//   node moderate.mjs uphold ID          the person stays paused; their pets, reports and messages are deleted
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const open = (db) => db.prepare(`SELECT id, reason, messages, counts, at, (SELECT count(*) FROM abuse b WHERE b.accused = a.accused AND b.verdict IS NULL) against
  FROM abuse a WHERE verdict IS NULL ORDER BY against DESC, at`).all().map((r) => ({ ...r, messages: JSON.parse(r.messages) }));

export function decide(db, id, verdict) {
  if (!['dismissed', 'upheld'].includes(verdict)) throw new Error('Choose dismissed or upheld.');
  const r = db.prepare('SELECT accused FROM abuse WHERE id = ? AND verdict IS NULL').get(id);
  if (!r) throw new Error('No open report with this id.');
  db.exec('PRAGMA foreign_keys = ON; BEGIN');
  try {
    db.prepare('UPDATE abuse SET verdict = ? WHERE id = ?').run(verdict, id);
    if (verdict === 'upheld') for (const t of ['pets', 'reports']) db.prepare(`DELETE FROM ${t} WHERE device = ?`).run(r.accused);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { DATA = join(dirname(fileURLToPath(import.meta.url)), 'server-data') } = process.env, file = join(DATA, 'wayhome.db');
  if (!existsSync(file)) { console.error(`No data yet: ${file}`); process.exit(1); }
  const db = new DatabaseSync(file, { timeout: 5000 }), [verb, id, out] = process.argv.slice(2);
  try {
    if (!verb) {
      const list = open(db);
      console.log(`${list.length} open report(s)`);
      for (const r of list) {
        console.log(`\n${r.id}  ${new Date(r.at).toLocaleString()}  reason: ${r.reason}  open reports against this person: ${r.against}`);
        for (const m of r.messages) console.log(`  ${m.from}: ${JSON.stringify(m.text)}`);       // quoted, so a message cannot control the terminal
      }
    } else if (verb === 'photo' && out) {
      const r = db.prepare('SELECT jpeg FROM abuse WHERE id = ?').get(id ?? '');
      if (!r?.jpeg) throw new Error('No photo kept for this id.');
      writeFileSync(out, r.jpeg, { flag: 'wx' });
    } else if (['dismiss', 'uphold'].includes(verb)) {
      decide(db, id ?? '', verb === 'dismiss' ? 'dismissed' : 'upheld');
      console.log('done');
    } else throw new Error('Use: node moderate.mjs [photo ID out.jpg | dismiss ID | uphold ID]');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
  db.close();
}
