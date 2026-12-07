// Habillage de la crypte du Glas (shared/map.js, CRYPTE_DRESSING ; rendus de tools/blender/crypte.py) : purement
// visuel. Il ne change aucune case, ses objets muraux sont sur une face que la caméra voit (sud ou est) et qui donne
// sur une case ouverte, et chaque lumière tombe dans une case où l'on peut aller (ou sur une tombe).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, T } from '../shared/map.js';

const MURAUX = new Set(['crypte_niche', 'crypte_soupirail', 'crypte_torche', 'crypte_ossuaire_niche']);

test('habillage de la crypte : visuel seulement, objets muraux vus de face, lumières dans les salles', () => {
  const w = buildWorld('crypte');
  const open = (x, y) => w.tileAt(x, y) !== T.WALL;
  assert.ok(w.dressing.length > 20, 'habillage présent');
  const seen = new Set();
  for (const d of w.dressing) {
    const k = `${d.x},${d.y}`;
    assert.ok(!seen.has(k), `${k} : deux habillages sur la même case`);
    seen.add(k);
    const t = w.tileAt(d.x, d.y);
    if (MURAUX.has(d.key)) {
      assert.equal(t, T.WALL, `${d.key} ${k} : objet mural hors d'un mur`);
      assert.ok(open(d.x, d.y + 1) || open(d.x + 1, d.y), `${d.key} ${k} : aucune face vue ne donne sur une salle`);
    }
    if (d.key.startsWith('crypte_linceul') || d.key === 'crypte_herse' || d.key === 'crypte_tombeau_helier') {
      assert.equal(t, T.GRAVE, `${d.key} ${k} : doit rester une tombe (collision)`);
    }
    if (d.key === 'crypte_cierges' || d.key === 'crypte_cierge_pascal') assert.equal(t, T.FLOOR, `${d.key} ${k} : sol`);
  }
  assert.equal(w.tileAt(29, 41), T.GRAVE);
  assert.ok(w.dressing.some((d) => d.x === 29 && d.y === 41 && d.key === 'crypte_tombeau_helier'), 'tombeau vide d’Hélier');
  assert.ok(w.dressing.some((d) => d.x === 30 && d.y === 64 && d.key === 'crypte_linceul_vide'), 'septième linceul vide');
  for (const f of w.fires) {
    const t = w.tileAt(Math.floor(f.x), Math.floor(f.y));
    assert.ok(w.walkable(Math.floor(f.x), Math.floor(f.y)) || t === T.GRAVE, `lumière ${f.from} (${f.x}, ${f.y}) hors des salles`);
    assert.ok(f.r >= 60 && f.r <= 200, `lumière ${f.from} : rayon ${f.r}`);
  }
  // Chaque salle a sa lumière (la crypte reste sombre, mais on lit les salles).
  for (const salle of ['Le narthex', 'L’ossuaire des frères', 'La chapelle basse', 'Le caveau des abbés', 'La grille', 'La salle des six linceuls']) {
    assert.ok(w.fires.some((f) => w.regionName(f.x, f.y) === salle), `${salle} : aucune lumière`);
  }
});
