// Fiche d'un objet au survol (shared/fiche-objet.js) : ce qu'il est, ce qu'il fait, ce qu'il changerait.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, buildCharacter } from '../shared/rules.js';
import { LORE_ITEMS } from '../shared/lore.js';
import { ficheObjet } from '../shared/fiche-objet.js';

const magicien = buildCharacter({ name: 'Ysolde', species: 'humain', cls: 'magicien', background: 'sage',
  scores: { for: 8, dex: 14, con: 13, int: 15, sag: 12, cha: 10 }, bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } });
const ligne = (f, k) => f.lignes.find(([x]) => x === k)?.[1];

test('chaque objet connu a une fiche (titre, poids), et un objet inconnu n’en a pas', () => {
  for (const id of [...Object.keys(ITEMS), ...Object.keys(LORE_ITEMS)]) {
    const f = ficheObjet(id, magicien);
    assert.ok(f && f.titre && f.sous, id);
  }
  for (const id of Object.keys(ITEMS)) assert.ok(ligne(ficheObjet(id), 'Poids'), `poids de ${id}`);
  assert.equal(ficheObjet('nimporte_quoi'), null);
});

test('une arme : dégâts, propriétés, maîtrise ; sans maîtrise, l’avertissement', () => {
  const f = ficheObjet('epee_longue', magicien);
  assert.equal(ligne(f, 'Dégâts'), '1d8 tranchant (1d10 à deux mains)');
  assert.match(f.effet, /^Sape/);
  assert.match(f.compare, /attaque/);
  assert.ok(f.alertes.some((a) => /Sans maîtrise/.test(a)));
  const arc = ficheObjet('arc_court', magicien);
  assert.match(ligne(arc, 'Portée'), /10 cases/);
});

test('une armure : CA, Dextérité maximale, Force requise ; la comparaison avec ce qu’on porte', () => {
  const f = ficheObjet('cotte_mailles', magicien);
  assert.equal(ligne(f, 'CA'), '16');
  assert.equal(ligne(f, 'Force requise'), '13');
  assert.match(f.compare, /CA \d+ → 16/);
  assert.equal(ligne(ficheObjet('chemise_mailles'), 'CA'), '13 + Dextérité (max 2)');
  assert.equal(ligne(ficheObjet('bouclier'), 'CA'), '+2');
});

test('consommables et écrits : ce qu’ils font', () => {
  assert.match(ficheObjet('potion_soins').effet, /Rend 2d4\+2 PV.*Communion/);
  assert.match(ficheObjet('clochette').effet, /fige les squelettes/);
  const lettre = ficheObjet('lettre_regent');
  assert.match(lettre.effet, /Se lit/);
  assert.equal(ligne(lettre, 'Valeur'), 'ne se vend pas');
});
