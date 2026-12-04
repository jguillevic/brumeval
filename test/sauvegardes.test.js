// Emplacements de sauvegarde : une partie par personnage, sans écraser les autres (client/saves.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaves } from '../client/saves.js';

// Stockage factice à la manière de localStorage.
function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()],
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, raw: m,
  };
}
function clock() { let t = 1000; return () => ++t; }
const ids = (prefix = 's') => { let n = 0; return () => `${prefix}${++n}`; };
const perso = (name, level = 1) => ({ name, cls: 'guerrier', species: 'nain', level, portrait: null, xp: 0 });

test('créer un personnage ouvre un nouvel emplacement : l’ancien reste, avec son monde', () => {
  const st = memoryStorage();
  const s = createSaves(st, { now: clock(), newId: ids() });
  const a = s.create(); s.storeChar(perso('Aldric', 3), a); s.storeWorld({ clock: 5, respawns: [{ s: 6, at: 9 }] }, a);
  const y = s.create(); s.storeChar(perso('Ysolde'), y); s.storeWorld({ clock: 1, respawns: [] }, y);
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
  s.storeChar(perso('Aldric'), s.create());
  s.storeChar(perso('Ysolde'), s.create());
  s.select('s1'); s.storeChar(perso('Aldric', 2), 's1');
  assert.deepEqual(s.list().map((x) => `${x.name} ${x.level}`), ['Aldric 2', 'Ysolde 1']);
});

test('l’ancienne sauvegarde unique devient le premier emplacement', () => {
  const st = memoryStorage({ 'brumeval-solo-v1': perso('Ancien', 4), 'brumeval-solo-v1-monde': { clock: 42, respawns: [] } });
  const s = createSaves(st, { now: clock(), newId: ids() });
  assert.deepEqual(s.list().map((x) => x.name), ['Ancien']);
  assert.equal(s.loadChar().level, 4);
  assert.equal(s.loadWorld().clock, 42);
  // Reprise une seule fois : un nouveau personnage ne la fait pas revenir en double.
  s.storeChar(perso('Neuf'), s.create());
  const again = createSaves(st, { now: clock(), newId: ids() });
  assert.deepEqual(again.list().map((x) => x.name).sort(), ['Ancien', 'Neuf']);
});

test('supprimer : le personnage et son monde disparaissent, un autre devient le courant', () => {
  const st = memoryStorage();
  const s = createSaves(st, { now: clock(), newId: ids() });
  s.create(); s.storeChar(perso('Aldric'), 's1'); s.storeWorld({ clock: 1 }, 's1');
  s.create(); s.storeChar(perso('Ysolde'), 's2');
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
  s.storeChar(perso('Aldric'), s.create());
  s.create(); // création abandonnée
  assert.deepEqual(s.list().map((x) => x.name), ['Aldric']);
  assert.equal(s.loadChar(), null);
  assert.ok(s.select('s1'));
  assert.ok(!s.select('s2'), 'on ne choisit qu’un personnage de la liste');
});

// --- qa-5 : échecs d'écriture signalés ---------------------------------------------------------------------
test('stockage indisponible : rien ne plante, l’échec est dit une fois', () => {
  const broken = { getItem: () => { throw new Error('privé'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  const echecs = [];
  const s = createSaves(broken, { now: clock(), newId: ids(), onFail: (e) => echecs.push(e.message) });
  assert.equal(s.storeChar(perso('Aldric'), s.create()), false, 'l’écriture dit qu’elle a échoué');
  assert.deepEqual(s.list().map((x) => x.name), ['Aldric'], 'la liste vit en mémoire le temps de la page');
  assert.equal(s.loadChar(), null);
  assert.equal(s.storeWorld({ clock: 1 }, 's1'), false);
  assert.deepEqual(echecs, ['quota'], 'un seul avertissement, au premier échec');
  const tard = [];
  s.onFail((e) => tard.push(e.message));
  assert.deepEqual(tard, ['quota'], 'qui s’abonne après l’échec est prévenu tout de suite');
});

test('stockage plein en cours de partie : storeChar renvoie false et prévient', () => {
  const st = memoryStorage();
  let plein = false;
  const set = st.setItem;
  st.setItem = (k, v) => { if (plein) throw new Error('QuotaExceededError'); set(k, v); };
  let alerte = null;
  const s = createSaves(st, { now: clock(), newId: ids(), onFail: (e) => { alerte = e.message; } });
  const id = s.create();
  assert.equal(s.storeChar(perso('Aldric'), id), true);
  plein = true;
  assert.equal(s.storeChar(perso('Aldric', 2), id), false);
  assert.equal(alerte, 'QuotaExceededError');
  assert.equal(s.loadChar(id).level, 1, 'l’ancienne sauvegarde reste lisible');
});

// --- tech-1 : un deuxième onglet n'écrase plus un autre personnage ------------------------------------------
test('deux onglets : chacun écrit dans l’emplacement ouvert, pas dans le « courant » choisi par l’autre', () => {
  const st = memoryStorage();
  const ongletA = createSaves(st, { now: clock(), newId: ids('a') });
  const ongletB = createSaves(st, { now: clock(), newId: ids('b') });
  // A joue Ysolde ; B crée Bertrand (ce qui change l'emplacement « courant ») ; A sauvegarde ensuite.
  const slotA = ongletA.create(); ongletA.storeChar(perso('Ysolde', 5), slotA); ongletA.storeWorld({ clock: 50 }, slotA);
  const slotB = ongletB.create(); ongletB.storeChar(perso('Bertrand'), slotB); ongletB.storeWorld({ clock: 1 }, slotB);
  assert.equal(ongletA.currentId(), slotB, 'le courant a bougé sous les pieds de A');
  ongletA.storeChar(perso('Ysolde', 6), slotA); ongletA.storeWorld({ clock: 60 }, slotA); ongletA.storeFog({ v: 1 }, slotA);
  // B clique sur des personnages à l'accueil : A écrit toujours chez lui.
  ongletB.select(slotA); ongletB.select(slotB);
  ongletA.storeChar(perso('Ysolde', 7), slotA);
  assert.deepEqual(ongletA.list().map((x) => `${x.name} ${x.level}`).sort(), ['Bertrand 1', 'Ysolde 7']);
  assert.equal(ongletB.loadChar(slotB).name, 'Bertrand');
  assert.equal(ongletB.loadWorld(slotB).clock, 1, 'le monde de Bertrand est intact');
  assert.equal(ongletB.loadFog(slotB), null);
  assert.equal(ongletA.loadWorld(slotA).clock, 60);
});

test('écritures sans emplacement explicite : refusées, rien n’est écrit', () => {
  const st = memoryStorage();
  const s = createSaves(st, { now: clock(), newId: ids() });
  s.storeChar(perso('Aldric'), s.create());
  const avant = JSON.stringify([...st.raw]);
  assert.equal(s.storeChar(perso('Intrus')), false);
  assert.equal(s.storeWorld({ clock: 9 }), false);
  assert.equal(s.storeFog({ v: 1 }), false);
  assert.equal(s.storeNotes([]), false);
  assert.equal(s.quickSave(), false);
  assert.equal(s.quickLoad(), false);
  assert.equal(JSON.stringify([...st.raw]), avant);
});

test('sauvegarde rapide : sur l’emplacement donné seulement', () => {
  const s = createSaves(memoryStorage(), { now: clock(), newId: ids() });
  s.storeChar(perso('Aldric', 2), s.create()); s.storeWorld({ clock: 2 }, 's1');
  s.storeChar(perso('Ysolde', 4), s.create());
  assert.ok(s.quickSave('s1'));
  s.storeChar(perso('Aldric', 3), 's1');
  assert.equal(s.quickInfo('s1').level, 2);
  assert.equal(s.quickInfo('s2'), null);
  assert.ok(s.quickLoad('s1'));
  assert.equal(s.loadChar('s1').level, 2);
  assert.equal(s.loadChar('s2').level, 4, 'l’autre personnage n’est pas touché');
});

// --- tech-6 : index illisible ----------------------------------------------------------------------------
test('index illisible : la liste est reconstruite d’après les personnages, l’index est gardé en copie', () => {
  const st = memoryStorage();
  const s = createSaves(st, { now: clock(), newId: ids() });
  s.storeChar(perso('Aldric', 3), s.create()); s.storeWorld({ clock: 5 }, 's1');
  s.storeChar(perso('Ysolde'), s.create());
  const abime = st.getItem('brumeval-parties').slice(0, -3); // écriture tronquée
  st.setItem('brumeval-parties', abime);
  const apres = createSaves(st, { now: clock(), newId: ids() });
  assert.deepEqual(apres.list().map((x) => x.name).sort(), ['Aldric', 'Ysolde']);
  assert.equal(st.getItem('brumeval-parties-illisible'), abime, 'jamais écrasé sans copie');
  assert.equal(apres.loadWorld('s1').clock, 5);
  // Un second incident ne remplace pas la première copie.
  st.setItem('brumeval-parties', '{"list": 3}');
  const encore = createSaves(st, { now: clock(), newId: ids() });
  assert.equal(encore.list().length, 2);
  assert.equal(st.getItem('brumeval-parties-illisible'), abime);
  assert.ok(st.keys().some((k) => k.startsWith('brumeval-parties-illisible-')), 'la seconde copie est rangée à côté');
});

test('index effacé : les personnages restent dans la liste', () => {
  const st = memoryStorage();
  const s = createSaves(st, { now: clock(), newId: ids() });
  s.storeChar(perso('Aldric'), s.create());
  st.removeItem('brumeval-parties');
  assert.deepEqual(createSaves(st, { now: clock(), newId: ids() }).list().map((x) => x.name), ['Aldric']);
});
