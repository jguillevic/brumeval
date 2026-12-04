// Interface (lot 3 de la revue du POC) : double-clic du sac et du commerce, Tab et Entrée laissés aux panneaux,
// focus rendu après un redessin, et feuille de style sans erreur de syntaxe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';
import { doubleClicSouris, ordreDoubleClicCommerce, ordreDoubleClicSac } from '../client/ui-double-clic.js';
import { toucheInterface } from '../client/clavier.js';
import { selecteurStable } from '../client/ui-focus.js';

// Faux élément : des attributs data-*, et closest() qui comprend les sélecteurs [data-a][data-b], séparés par des virgules.
function faux(data, parent = null) {
  const el = {
    dataset: data,
    closest(sel) {
      for (let e = el; e; e = e.parent) {
        const ok = sel.split(',').some((s) => [...s.matchAll(/\[data-([\w-]+)\]/g)]
          .every(([, k]) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase()) in e.dataset));
        if (ok) return e;
      }
      return null;
    },
  };
  el.parent = parent;
  return el;
}

test('double-clic : le deuxième clic à la souris, jamais au doigt', () => {
  assert.equal(doubleClicSouris({ detail: 2, pointerType: 'mouse' }), true);
  assert.equal(doubleClicSouris({ detail: 2 }), true); // navigateur sans pointerType sur click
  assert.equal(doubleClicSouris({ detail: 1, pointerType: 'mouse' }), false);
  assert.equal(doubleClicSouris({ detail: 3, pointerType: 'mouse' }), false);
  assert.equal(doubleClicSouris({ detail: 2, pointerType: 'touch' }), false);
});

test('double-clic du sac : équiper une pile équipable, ôter un objet porté, rien ailleurs', () => {
  const equipable = (id) => id === 'epee_longue';
  const icone = faux({}, faux({ pile: '3', id: 'epee_longue' })); // l'icône dans la case
  assert.deepEqual(ordreDoubleClicSac(icone, equipable),
    { geste: 'equiper', id: 'epee_longue', ordre: { t: 'equip', item: 'epee_longue', i: 3 } });
  assert.equal(ordreDoubleClicSac(faux({ pile: '1', id: 'potion_soins' }), equipable), null);
  assert.deepEqual(ordreDoubleClicSac(faux({ slot: 'torse', id: 'cotte_mailles' }), equipable),
    { geste: 'oter', id: 'cotte_mailles', ordre: { t: 'unequip', slot: 'torse' } });
  assert.equal(ordreDoubleClicSac(faux({ slot: 'tete' }), equipable), null); // emplacement vide
  assert.equal(ordreDoubleClicSac(faux({ sort: '' }), equipable), null);
});

test('double-clic du commerce : acheter chez le marchand, vendre une unité de la pile', () => {
  assert.deepEqual(ordreDoubleClicCommerce(faux({ buy: 'chandelle' }), 'fennec'), { t: 'buy', shop: 'fennec', item: 'chandelle' });
  assert.deepEqual(ordreDoubleClicCommerce(faux({ pile: '0', id: 'arc_court' }), 'fennec'),
    { t: 'sell', shop: 'fennec', item: 'arc_court', i: 0 });
  assert.equal(ordreDoubleClicCommerce(faux({}), 'fennec'), null);
  assert.equal(ordreDoubleClicCommerce(faux({ buy: 'chandelle' }), null), null); // commerce fermé
});

// Faux contrôle pour toucheInterface : ce qu'il « matche » et le panneau qui le contient.
const controle = ({ tag = 'BUTTON', visible = false, panneau = null } = {}) => ({
  tagName: tag,
  matches: (sel) => (sel === ':focus-visible' ? visible : /button/.test(sel) && tag === 'BUTTON'),
  closest: () => panneau,
});

test('Tab et Entrée : au jeu sur la page, à l’interface sur un bouton de panneau ou atteint au clavier', () => {
  assert.equal(toucheInterface(null), false);
  assert.equal(toucheInterface(controle({ tag: 'CANVAS' })), false);
  assert.equal(toucheInterface(controle()), false); // bouton de la barre cliqué à la souris : Entrée ouvre le chat
  assert.equal(toucheInterface(controle({ visible: true })), true); // atteint au clavier
  assert.equal(toucheInterface(controle({ panneau: {} })), true); // « Ranger » dans le sac ouvert
});

test('focus après redessin : un sélecteur stable, sans l’infobulle posée après coup', () => {
  const el = (tag, attrs, classes = []) => ({
    tagName: tag, id: attrs.id ?? '', classList: classes,
    attributes: Object.entries(attrs).filter(([k]) => k !== 'id').map(([name, value]) => ({ name, value })),
    getAttributeNode(n) { return this.attributes.find((a) => a.name === n) ?? null; },
    hasAttribute(n) { return this.attributes.some((a) => a.name === n); },
  });
  assert.equal(selecteurStable(el('BUTTON', { 'data-sort': '', 'data-tip': 'Regrouper' }, ['use', 'sort'])), 'button[data-sort]');
  assert.equal(selecteurStable(el('BUTTON', { 'data-pile': '2', 'data-id': 'arc_court' })), 'button[data-pile="2"][data-id="arc_court"]');
  assert.equal(selecteurStable(el('BUTTON', { 'aria-label': 'Augmenter Force' })), 'button[aria-label="Augmenter Force"]');
  assert.equal(selecteurStable(el('BUTTON', { 'aria-label': 'Fermer', 'data-tip': 'Fermer (Échap)' }, ['fermer'])), 'button.fermer');
  assert.equal(selecteurStable(el('BUTTON', { id: 'menu-btn' })), '[id="menu-btn"]');
  assert.equal(selecteurStable(el('DIV', {})), null);
});

test('style.css : aucune erreur de syntaxe (une règle cassée tomberait en silence)', async () => {
  const css = readFileSync(new URL('../client/style.css', import.meta.url), 'utf8');
  const { warnings } = await transform(css, { loader: 'css', minify: true });
  assert.deepEqual(warnings.map((w) => `${w.location?.line}: ${w.text}`), []);
});
