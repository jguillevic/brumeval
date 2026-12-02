import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../shared/rules.js';
import { MATIERES, matiere } from '../shared/matieres.js';

test('chaque objet du jeu a une matière connue', () => {
  for (const id of Object.keys(ITEMS)) assert.ok(MATIERES.includes(matiere(id)), id);
});

test('matières attendues par genre', () => {
  assert.equal(matiere('epee_longue'), 'metal');
  assert.equal(matiere('cotte_mailles'), 'metal');
  assert.equal(matiere('armure_cuir'), 'cuir');
  assert.equal(matiere('cape'), 'tissu');
  assert.equal(matiere('bottes'), 'cuir');
  assert.equal(matiere('potion_soins'), 'verre');
  assert.equal(matiere('lettre_regent'), 'parchemin');
  assert.equal(matiere('or'), 'or');
  assert.equal(matiere('objet_inconnu'), 'cuir');
});
