// Registre des panneaux (client/panneaux.js) : Échap, panneaux de gauche exclusifs, fermeture quand on agit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPanneaux } from '../client/panneaux.js';

// Panneau factice : un drapeau « ouvert », et un refus de fermer possible (dialogue obligatoire).
const faux = (id, opts = {}) => {
  const p = { id, etat: !!opts.ouvert, refuse: false, ...opts };
  p.ouvert = () => p.etat;
  if (opts.fermable !== false) p.fermer = () => { if (p.refuse) return false; p.etat = false; };
  return p;
};

test('ouvrir un panneau de gauche ferme les autres panneaux de gauche, pas les autres', () => {
  const fiche = faux('fiche', { lateral: true, ouvert: true }), sac = faux('sac', { lateral: true }), partie = faux('partie', { ouvert: true });
  const r = createPanneaux().ajouter(fiche, sac, partie);
  sac.etat = true; r.ouvrirLateral('sac');
  assert.equal(fiche.etat, false);
  assert.equal(sac.etat, true);
  assert.equal(partie.etat, true);
});

test('Échap : le menu ouvert se ferme seul, sinon tout ce qu’Échap ferme', () => {
  const menu = faux('menu', { echap: 'seul', ouvert: true }), fiche = faux('fiche', { echap: true, ouvert: true });
  const r = createPanneaux().ajouter(menu, fiche);
  assert.equal(r.echap(), true);
  assert.equal(menu.etat, false);
  assert.equal(fiche.etat, true);
  assert.equal(r.echap(), true);
  assert.equal(fiche.etat, false);
  assert.equal(r.echap(), false); // plus rien : main.js ouvre alors le menu
});

test('Échap : un panneau prioritaire passe avant tout, un refus ne compte pas comme fermé', () => {
  const niveau = faux('niveau', { echap: 'prioritaire', ouvert: true }), dlg = faux('dialogue', { echap: true, ouvert: true });
  const r = createPanneaux().ajouter(niveau, dlg);
  assert.equal(r.echapPrioritaire(), true);
  assert.equal(niveau.etat, false);
  assert.equal(dlg.etat, true);
  assert.equal(r.echapPrioritaire(), false);
  dlg.refuse = true;
  assert.equal(r.fermerTout(), false);
});

test('agir dans le monde ferme les panneaux « jeu » ; modal et panneau non fermable', () => {
  const carte = faux('carte', { jeu: true, modal: true, ouvert: true }), sac = faux('sac', { ouvert: true });
  const mort = faux('mort', { modal: () => true, fermable: false });
  const r = createPanneaux().ajouter(carte, sac, mort);
  assert.equal(r.modalOuvert(), true);
  r.fermerJeu();
  assert.equal(carte.etat, false);
  assert.equal(sac.etat, true);
  assert.equal(r.modalOuvert(), false);
  mort.etat = true;
  assert.equal(r.modalOuvert(), true);
  assert.equal(r.fermerTout(), false);
});
