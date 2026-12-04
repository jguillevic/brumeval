// Notes punaisées de la carte de zone (shared/notes-carte.js) : ajout, modification, suppression, limites, sauvegarde.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NOTES_MAX, NOTE_MAX, ajouterNote, chargerNotes, modifierNote, nettoyerTexte, noteSous, serialiserNotes, supprimerNote,
} from '../shared/notes-carte.js';

const MONDE = { W: 128, H: 128 };

test('ajouter : texte nettoyé, position gardée au dixième, identifiants croissants, entrée non modifiée', () => {
  const vide = [];
  const a = ajouterNote(vide, { x: 10.234, y: 20.06, texte: '  Gué\n  sous les saules  ' }, MONDE);
  assert.equal(a.ok, true);
  assert.deepEqual(a.note, { id: 1, x: 10.2, y: 20.1, texte: 'Gué sous les saules' });
  assert.equal(vide.length, 0);
  const b = ajouterNote(a.notes, { x: 1, y: 1, texte: 'Loups' }, MONDE);
  assert.equal(b.note.id, 2);
  const c = ajouterNote(supprimerNote(b.notes, 1), { x: 2, y: 2, texte: 'Tombe ouverte' }, MONDE);
  assert.equal(c.note.id, 3); // jamais un identifiant déjà donné à une note encore là
});

test('ajouter : refus du vide, du hors-carte et au-delà de la limite ; texte coupé à NOTE_MAX', () => {
  assert.equal(ajouterNote([], { x: 1, y: 1, texte: '   ' }, MONDE).ok, false);
  assert.equal(ajouterNote([], { x: -1, y: 1, texte: 'x' }, MONDE).ok, false);
  assert.equal(ajouterNote([], { x: 128, y: 1, texte: 'x' }, MONDE).ok, false);
  assert.equal(ajouterNote([], { x: NaN, y: 1, texte: 'x' }, MONDE).ok, false);
  let notes = [];
  for (let i = 0; i < NOTES_MAX; i++) notes = ajouterNote(notes, { x: i % 100, y: 3, texte: `n${i}` }, MONDE).notes;
  const trop = ajouterNote(notes, { x: 5, y: 5, texte: 'une de trop' }, MONDE);
  assert.equal(trop.ok, false);
  assert.match(trop.erreur, /Pas plus de/);
  assert.equal(nettoyerTexte('é'.repeat(NOTE_MAX + 20)).length, NOTE_MAX);
});

test('modifier et supprimer', () => {
  const { notes } = ajouterNote([], { x: 4, y: 4, texte: 'Puits' }, MONDE);
  const m = modifierNote(notes, 1, 'Puits à sec');
  assert.equal(m.ok, true);
  assert.equal(m.notes[0].texte, 'Puits à sec');
  assert.equal(notes[0].texte, 'Puits');
  assert.equal(modifierNote(notes, 1, ' ').ok, false);
  assert.equal(modifierNote(notes, 9, 'x').ok, false);
  assert.deepEqual(supprimerNote(m.notes, 1), []);
  assert.equal(supprimerNote(m.notes, 9).length, 1);
});

test('note sous le pointeur : la plus proche dans le rayon', () => {
  const notes = [{ id: 1, x: 0, y: 0, texte: 'a' }, { id: 2, x: 1, y: 0, texte: 'b' }];
  const ecran = (x, y) => ({ x: x * 20, y: y * 20 });
  assert.equal(noteSous(notes, 3, 0, ecran)?.id, 1);
  assert.equal(noteSous(notes, 16, 0, ecran)?.id, 2);
  assert.equal(noteSous(notes, 50, 50, ecran), null);
});

test('sauvegarde : aller-retour, et lecture tolérante d’une donnée abîmée', () => {
  let notes = ajouterNote([], { x: 4.5, y: 7.5, texte: 'Gibet' }, MONDE).notes;
  notes = ajouterNote(notes, { x: 100, y: 3, texte: 'Relais' }, MONDE).notes;
  const rangé = JSON.parse(JSON.stringify(serialiserNotes(notes)));
  assert.deepEqual(chargerNotes(rangé, MONDE), notes);
  assert.deepEqual(chargerNotes(null, MONDE), []);
  assert.deepEqual(chargerNotes({ v: 99, notes: [] }, MONDE), []);
  const abime = { v: 1, notes: [[1, 2, 2, 'ok'], [1, 3, 3, 'doublon'], [2, 500, 2, 'hors carte'], [3, 2, 2, ''], 'n’importe quoi', [4.5, 2, 2, 'id'], [5, 2, 2, 'x'.repeat(500)]] };
  const lu = chargerNotes(abime, MONDE);
  assert.deepEqual(lu.map((n) => n.id), [1, 5]);
  assert.equal(lu[1].texte.length, NOTE_MAX);
});

test('les notes sont rangées par personnage, suivent l’export et l’import, et ne bougent pas au chargement rapide', async () => {
  const { createSaves } = await import('../client/saves.js');
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  let n = 0;
  const saves = createSaves(storage, { newId: () => `p${++n}` });
  saves.storeChar({ name: 'Anne', cls: 'clerc', level: 1 }, saves.create());
  const { notes } = ajouterNote([], { x: 60, y: 40, texte: 'Puits asséché' }, MONDE);
  saves.storeNotes(serialiserNotes(notes), 'p1');
  assert.deepEqual(chargerNotes(saves.loadNotes(), MONDE), notes);
  saves.storeChar({ name: 'Bruno', cls: 'guerrier', level: 1 }, saves.create());
  assert.equal(saves.loadNotes(), null, 'un autre personnage n’a pas les notes d’Anne');
  saves.select('p1');
  assert.ok(saves.quickSave('p1'));
  saves.storeNotes(serialiserNotes([]), 'p1');
  saves.storeNotes(serialiserNotes(notes), 'p1');
  assert.ok(saves.quickLoad('p1'));
  assert.equal(chargerNotes(saves.loadNotes(), MONDE).length, 1);
  const fichier = saves.exportSlot('p1');
  const im = saves.importSlot(fichier, (c) => ({ ok: true, char: c }));
  assert.deepEqual(chargerNotes(saves.loadNotes(im.id), MONDE), notes);
  saves.remove('p1');
  assert.equal(store.has('brumeval-notes-p1'), false);
});
