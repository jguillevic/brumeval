// Icônes de la barre d'action rendues dans Blender (tools/blender/icones_actions.py → client/assets/icones/actions.*).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ABILITY_DEFS, WEAPONS } from '../shared/rules.js';

const ATLAS = JSON.parse(readFileSync('client/assets/icones/actions.json', 'utf8'));
const OBJETS = JSON.parse(readFileSync('client/assets/icones/objets.json', 'utf8'));

test('chaque action de la barre a son icône rendue (l’attaque : l’arme tenue, ou le poing)', () => {
  for (const id of Object.keys(ABILITY_DEFS)) {
    if (id === 'arme') continue;
    assert.ok(ATLAS.cadres[id], `icône d’action manquante : ${id}`);
  }
  assert.ok(ATLAS.cadres.poing, 'le poing, pour l’attaque à mains nues');
  // L'attaque montre l'arme de corps à corps tenue, prise dans l'atlas des objets.
  for (const [w, d] of Object.entries(WEAPONS)) if (!d.unarmed && !d.ranged) assert.ok(OBJETS.cadres[w] && OBJETS.boites[w], `arme sans rendu : ${w}`);
});

test('atlas des actions : cadres carrés dans l’image, rendus maîtres gardés dans le dépôt', () => {
  const [W, H] = ATLAS.taille;
  for (const [id, [x, y, w, h]] of Object.entries(ATLAS.cadres)) {
    assert.equal(w, h, `${id} : carré`);
    assert.ok(x >= 0 && y >= 0 && x + w <= W && y + h <= H, `${id} : dans l’atlas`);
    assert.ok(existsSync(`tools/blender/icones_actions/${id}.png`), `${id} : rendu maître`);
  }
  assert.ok(existsSync('client/assets/icones/actions.webp'));
});
