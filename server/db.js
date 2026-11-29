// Persistance des personnages. SQLite (intégré à Node 22) pour le prototype ;
// l'interface est volontairement minimale pour passer à PostgreSQL plus tard.
import { DatabaseSync } from 'node:sqlite';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS characters (
    name TEXT PRIMARY KEY COLLATE NOCASE,
    pass TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  const qGet = db.prepare('SELECT pass, data FROM characters WHERE name = ?');
  const qInsert = db.prepare('INSERT INTO characters (name, pass, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)');
  const qUpdate = db.prepare('UPDATE characters SET data = ?, updated_at = ? WHERE name = ?');

  const hash = (pw) => {
    const salt = randomBytes(16).toString('hex');
    return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
  };
  const verify = (pw, stored) => {
    const [salt, h] = stored.split(':');
    const a = scryptSync(pw, salt, 32), b = Buffer.from(h, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  };

  return {
    exists: (name) => !!qGet.get(name),
    create(name, password, data) {
      const now = Date.now();
      qInsert.run(name, hash(password), JSON.stringify(data), now, now);
    },
    load(name, password) {
      const row = qGet.get(name);
      if (!row || !verify(password, row.pass)) return null;
      return JSON.parse(row.data);
    },
    save(name, data) { qUpdate.run(JSON.stringify(data), Date.now(), name); },
    close: () => db.close(),
  };
}
