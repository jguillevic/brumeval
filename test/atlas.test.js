// L'atlas des objets isolés (scripts/atlas-props.py) doit être à jour avec ses sources (_props/*.png, meta.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const SRC = 'client/assets/prerendu/batiments/_props';
const ATLAS = JSON.parse(readFileSync('client/assets/prerendu/batiments/_atlas/props.json', 'utf8'));

test('atlas des objets à jour (sinon : python3 scripts/atlas-props.py)', () => {
  const meta = JSON.parse(readFileSync(`${SRC}/meta.json`, 'utf8'));
  const pngs = new Set(readdirSync(SRC).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));
  const names = Object.keys(meta).filter((k) => pngs.has(k)).sort();
  const h = createHash('sha1').update(readFileSync(`${SRC}/meta.json`));
  for (const n of names) h.update(n).update(readFileSync(`${SRC}/${n}.png`));
  assert.equal(ATLAS.source, h.digest('hex'), 'atlas périmé : relancer python3 scripts/atlas-props.py');
  assert.deepEqual(Object.keys(ATLAS.frames).sort(), names);
});

test('cadres de l\'atlas dans l\'image, sans chevauchement', () => {
  const png = readFileSync('client/assets/prerendu/batiments/_atlas/props.png');
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  assert.equal(w, ATLAS.w); assert.equal(h, ATLAS.h);
  const frames = Object.values(ATLAS.frames);
  for (const f of frames) assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= w && f.y + f.h <= h);
  for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
    const a = frames[i], b = frames[j];
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'cadres qui se chevauchent');
  }
});
