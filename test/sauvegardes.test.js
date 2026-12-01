// Emplacements de sauvegarde : une partie par personnage, sans écraser les autres (client/saves.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaves } from '../client/saves.js';

// Stockage factice à la manière de localStorage.
function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
}
function clock() { let t = 1000; return () => ++t; }
const ids = () => { let n = 0; return () => `s${++n}`; };
const perso = (name, level = 1) => ({ name, cls: 'guerrier', species: 'nain', level, portrait: null, xp: 0 });

test('créer un personnage ouvre un nouvel emplacement : l’ancien reste, avec son monde', () => {
  const st = memoryStorage();
  const s = createSaves(st, { now: clock(), newId: ids() });
  s.create(); s.storeChar(perso('Aldric', 3)); s.storeWorld({ clock: 5, respawns: [{ s: 6, at: 9 }] });
  s.create(); s.storeChar(perso('Ysolde')); s.storeWorld({ clock: 1, respawns: [] });
  assert.deepEqual(s.list().map((x) => x.name), ['Ysolde', 'Aldric'], 'le plus récent d’abord');
  assert.equal(s.loadChar().name, 'Ysolde');
  // Revenir à Aldric : son personnage et son monde, intacts.
  s.select('s1');
  assert.equal(s.loadChar().name, 'Aldric');
  assert.equal(s.loadChar().level, 3);
  assert.deepEqual(s.loadWorld(), { clock: 5, respawns: [{ s: 6, at: 9 }] });
});

test('jouer un personnage le remonte en tête de liste et met à jour son résumé', () => {
  const s = createSaves(memoryStorage(), { now: clock(), newId: ids() });
  s.create(); s.storeChar(perso('Aldric'));
  s.create(); s.storeChar(perso('Ysolde'));
  s.select('s1'); s.storeChar(perso('Aldric', 2));
  assert.deepEqual(s.list().map((x) => `${x.name} ${x.level}`), ['Aldric 2', 'Ysolde 1']);
});

test('l’ancienne sauvegarde unique devient le premier emplacement', () => {
  const st = memoryStorage({ 'brumeval-solo-v1': perso('Ancien', 4), 'brumeval-solo-v1-monde': { clock: 42, respawns: [] } });
  const s = createSaves(st, { now: clock(), newId: ids() });
  assert.deepEqual(s.list().map((x) => x.name), ['Ancien']);
  assert.equal(s.loadChar().level, 4);
  assert.equal(s.loadWorld().clock, 42);
  // Reprise une seule fois : un nouveau personnage ne la fait pas revenir en double.
  s.create(); s.storeChar(perso('Neuf'));
  const again = createSaves(st, { now: clock(), newId: ids() });
  assert.deepEqual(again.list().map((x) => x.name).sort(), ['Ancien', 'Neuf']);
});

test('supprimer : le personnage et son monde disparaissent, un autre devient le courant', () => {
  const st = memoryStorage();
  const s = createSaves(st, { now: clock(), newId: ids() });
  s.create(); s.storeChar(perso('Aldric')); s.storeWorld({ clock: 1 });
  s.create(); s.storeChar(perso('Ysolde'));
  s.remove('s2');
  assert.deepEqual(s.list().map((x) => x.name), ['Aldric']);
  assert.equal(s.currentId(), 's1');
  assert.ok(!st.keys().includes('brumeval-perso-s2'));
  s.remove('s1');
  assert.deepEqual(s.list(), []);
  assert.equal(s.loadChar(), null);
  assert.ok(!st.keys().some((k) => k.startsWith('brumeval-monde-')));
});

test('un emplacement ouvert mais jamais rempli n’apparaît pas dans la liste', () => {
  const s = createSaves(memoryStorage(), { now: clock(), newId: ids() });
  s.create(); s.storeChar(perso('Aldric'));
  s.create(); // création abandonnée
  assert.deepEqual(s.list().map((x) => x.name), ['Aldric']);
  assert.equal(s.loadChar(), null);
  assert.ok(s.select('s1'));
  assert.ok(!s.select('s2'), 'on ne choisit qu’un personnage de la liste');
});

test('stockage indisponible : rien ne plante', () => {
  const broken = { getItem: () => { throw new Error('privé'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  const s = createSaves(broken, { now: clock(), newId: ids() });
  s.create(); s.storeChar(perso('Aldric'));
  assert.deepEqual(s.list().map((x) => x.name), ['Aldric'], 'la liste vit en mémoire le temps de la page');
  assert.equal(s.loadChar(), null);
});
