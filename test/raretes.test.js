// Raretés des objets (shared/raretes.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../shared/rules.js';
import { RARETES, nomRarete, rangRarete, rarete } from '../shared/raretes.js';
import { ficheObjet } from '../shared/fiche-objet.js';

test('chaque objet a une rareté connue, et la plupart restent communs', () => {
  const ids = Object.keys(ITEMS);
  for (const id of ids) assert.ok(RARETES.includes(rarete(id)), id);
  assert.ok(ids.filter((id) => rarete(id) === 'commun').length > ids.length / 2);
  assert.equal(rarete('potion_soins'), 'commun');
  assert.equal(rarete('lettre_regent'), 'rare');
  assert.equal(rarete('anneau_fer'), 'peu_commun');
});

test('objet inconnu ou entrée absurde : commun', () => {
  assert.equal(rarete('nimporte_quoi'), 'commun');
  assert.equal(rarete('epee_longue', 42), 'commun');
  assert.equal(rarete('epee_longue', { rarete: 'mythique', bonus: 'x' }), 'commun');
  assert.equal(rarete('__proto__'), 'commun');
});

test('un exemplaire à bonus monte en rareté : +1 peu commun, +2 rare, +3 très rare, +4 légendaire', () => {
  assert.equal(rarete('epee_longue', { id: 'epee_longue', bonus: { attaque: 1 } }), 'peu_commun');
  assert.equal(rarete('epee_longue', { bonus: { attaque: 1, degats: 1 } }), 'rare');
  assert.equal(rarete('epee_longue', { bonus: { ca: 1, for: 2 } }), 'tres_rare');
  assert.equal(rarete('epee_longue', { bonus: { attaque: 3, degats: 3 } }), 'legendaire');
  assert.equal(rarete('epee_longue', { bonus: { attaque: -2 } }), 'commun'); // une malédiction n'est pas un trésor
});

test('la rareté de l’exemplaire et celle de l’objet : la plus haute l’emporte', () => {
  assert.equal(rarete('anneau_fer', { rarete: 'commun' }), 'peu_commun');
  assert.equal(rarete('anneau_fer', { rarete: 'legendaire' }), 'legendaire');
  assert.equal(rarete('anneau_fer', { bonus: { ca: 1 } }), 'peu_commun');
});

test('rang et nom', () => {
  assert.equal(rangRarete('epee_longue'), 0);
  assert.equal(rangRarete('epee_longue', { rarete: 'tres_rare' }), 3);
  assert.equal(nomRarete('tres_rare'), 'Très rare');
  assert.equal(nomRarete('zzz'), 'Commun');
});

test('la fiche donne la rareté', () => {
  assert.equal(ficheObjet('lettre_regent').rarete, 'rare');
  assert.equal(ficheObjet('dague').rarete, 'commun');
  const char = { equipment: { main: { id: 'epee_longue', bonus: { attaque: 3, degats: 3 } } } };
  assert.equal(ficheObjet('epee_longue', char, 'main').rarete, 'legendaire'); // l'exemplaire porté
  assert.equal(ficheObjet('epee_longue', char).rarete, 'commun');
});
