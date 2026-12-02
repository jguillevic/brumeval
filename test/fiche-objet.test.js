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
  assert.ok(f.alertes.some((a) => /ne maîtrisez pas/.test(a)));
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

const guerrier = buildCharacter({ name: 'Brann', species: 'humain', cls: 'guerrier', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 8, sag: 10, cha: 12 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } });
const copie = (c, inv = {}) => ({ ...structuredClone(c), inventory: { ...inv } });
const imp = (f, k) => f.impact.lignes.find((l) => l.k === k);

test('impact : une armure plus légère baisse la CA (moins bien) et lève le désavantage en Discrétion (mieux)', () => {
  const c = copie(guerrier, { cuir_cloute: 1 });
  const f = ficheObjet('cuir_cloute', c);
  assert.equal(f.impact.titre, 'Si vous l’équipez');
  assert.equal(imp(f, 'CA').sens, -1);
  assert.equal(imp(f, 'Discrétion').sens, 1);
  assert.equal(imp(f, 'Discrétion').apres, 'normale');
  assert.ok(imp(f, 'Dextérité dans la CA'));
  // les lignes qui ne changent pas n'y sont pas, et le vrai personnage n'a pas bougé
  assert.equal(f.impact.lignes.some((l) => l.avant === l.apres), false);
  assert.equal(c.equipment.torse.id, 'cotte_mailles');
  assert.equal(c.inventory.cuir_cloute, 1);
});

test('impact : le poids ne change que pour un objet qui ne vient pas du sac', () => {
  const f = ficheObjet('cuir_cloute', copie(guerrier)); // commerce, dépouille : il s'ajoute, la cotte part au sac
  assert.ok(imp(f, 'Poids porté'));
  const dusac = ficheObjet('cuir_cloute', copie(guerrier, { cuir_cloute: 1 })); // du sac au corps, la cotte au sac : même poids
  assert.equal(imp(dusac, 'Poids porté'), undefined);
  const meme = ficheObjet('chemise_mailles', copie(guerrier, { chemise_mailles: 1 }));
  assert.equal(imp(meme, 'Poids porté'), undefined);
});

test('impact : sur le mannequin, ce qu’on perdrait en ôtant l’objet', () => {
  const slot = Object.keys(guerrier.equipment).find((s) => guerrier.equipment[s].id === 'bouclier');
  assert.ok(slot, 'le guerrier porte un bouclier');
  const f = ficheObjet('bouclier', copie(guerrier), slot);
  assert.equal(f.impact.titre, 'Si vous l’ôtez');
  assert.equal(imp(f, 'CA').sens, -1);
  assert.equal(imp(f, 'Bouclier').apres, '—');
});

test('impact : refus expliqué, et pas d’impact pour ce qui ne se porte pas', () => {
  const f = ficheObjet('cotte_mailles', copie(magicien, { cotte_mailles: 1 }));
  assert.ok(f.impact.refus);
  assert.equal(f.impact.lignes.length, 0);
  assert.equal(ficheObjet('potion_soins', guerrier).impact, null);
  assert.equal(ficheObjet('epee_longue').impact, null);
});

test('impact : une arme sans maîtrise perd le bonus d’attaque', () => {
  const c = copie(magicien, { epee_longue: 1 });
  const f = ficheObjet('epee_longue', c);
  assert.ok(imp(f, 'Attaque'));
  assert.equal(imp(f, 'Maîtrise de l’arme').apres, 'non');
});

test('consommables et écrits : ce qu’ils font', () => {
  assert.match(ficheObjet('potion_soins').effet, /Rend 2d4\+2 PV.*Communion/);
  assert.match(ficheObjet('clochette').effet, /fige les squelettes/);
  const lettre = ficheObjet('lettre_regent');
  assert.match(lettre.effet, /Se lit/);
  assert.equal(ligne(lettre, 'Valeur'), 'ne se vend pas');
});

test('rendu HTML de la fiche (client/ui-fiche.js) : une seule source pour la bulle et le détail du sac', async () => {
  const { ficheHtml } = await import('../client/ui-fiche.js');
  const f = ficheObjet('epee_longue', magicien);
  const html = ficheHtml(f);
  assert.match(html, /^<b>Épée longue<\/b>/);
  assert.match(html, /<dl class="fiche"><dt>Dégâts<\/dt><dd>1d8 tranchant/);
  assert.match(html, /<div class="impact"><h4>Si vous l’équipez<\/h4>/);
  assert.match(html, /<p class="alerte">Vous ne maîtrisez pas/);
  assert.doesNotMatch(ficheHtml(f, { titre: false }), /^<b>/);
  assert.match(ficheHtml({ ...f, desc: '<i>"x" & y</i>' }), /&lt;i&gt;&quot;x&quot; &amp; y&lt;\/i&gt;/);
});
