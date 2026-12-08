// Habillage de la crypte du Glas (shared/map.js, CRYPTE_DRESSING ; rendus de tools/blender/crypte.py). Les objets
// muraux sont sur une face que la caméra voit (sud ou est) et qui donne sur une case ouverte ; le mobilier qui barre le
// passage est une vraie collision (T.PROP), tout le reste se traverse ; chaque lumière tombe dans une case où l'on peut
// aller (ou sur une tombe). Les salles sont meublées sans fermer les couloirs, les lieux nommés, les points
// d'apparition ni l'aire du sergent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, T } from '../shared/map.js';
import { PLACES_BY_MAP } from '../shared/lieux.js';
import { findPath } from '../server/pathfinding.js';

const MURAUX = new Set(['crypte_niche', 'crypte_soupirail', 'crypte_torche', 'crypte_ossuaire_niche', 'crypte_exvoto', 'crypte_enfeu',
  'crypte_plaques', 'crypte_banniere']);
const SALLES = ['Le narthex', 'L’ossuaire des frères', 'La chapelle basse', 'Le caveau des abbés', 'La grille', 'La salle des six linceuls'];
const w = buildWorld('crypte');
const open = (x, y) => w.tileAt(x, y) !== T.WALL;

test('habillage de la crypte : objets muraux vus de face, mobilier en vraie collision, lumières dans les salles', () => {
  assert.ok(w.dressing.length > 100, 'habillage présent');
  const objets = new Set(), sols = new Set();
  for (const d of w.dressing) {
    const k = `${d.x},${d.y}`;
    if (d.key) { assert.ok(!objets.has(k), `${k} : deux objets sur la même case`); objets.add(k); }
    if (d.sol) {
      assert.ok(!sols.has(k), `${k} : deux sols sur la même case`); sols.add(k);
      assert.ok(w.walkable(d.x, d.y), `${d.sol} ${k} : un sol imposé se traverse`);
    }
    if (!d.key) continue;
    const t = w.tileAt(d.x, d.y);
    if (MURAUX.has(d.key)) {
      assert.equal(t, T.WALL, `${d.key} ${k} : objet mural hors d'un mur`);
      assert.ok(open(d.x, d.y + 1) || open(d.x + 1, d.y), `${d.key} ${k} : aucune face vue ne donne sur une salle`);
    } else if (d.bloque) {
      assert.equal(t, T.PROP, `${d.key} ${k} : un meuble qui bloque est une case infranchissable`);
      assert.ok(!w.walkable(d.x, d.y) && !w.playerWalkable(d.x, d.y));
      assert.equal(w.propGround.get(d.y * w.W + d.x), T.FLOOR, `${d.key} ${k} : dallage dessous`);
    }
    if (d.key.startsWith('crypte_linceul') || d.key === 'crypte_herse' || d.key === 'crypte_tombeau_helier') {
      assert.equal(t, T.GRAVE, `${d.key} ${k} : doit rester une tombe (collision)`);
    }
    if (d.key === 'crypte_cierges' || d.key === 'crypte_cierge_pascal') assert.equal(t, T.FLOOR, `${d.key} ${k} : sol`);
  }
  // Rien d'autre que le mobilier ne change de case : aucune case T.PROP sans son meuble.
  for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) {
    if (w.tileAt(x, y) === T.PROP) assert.ok(w.dressing.some((d) => d.x === x && d.y === y && d.bloque), `${x},${y} : collision sans meuble`);
  }
  assert.equal(w.tileAt(29, 41), T.GRAVE);
  assert.ok(w.dressing.some((d) => d.x === 29 && d.y === 41 && d.key === 'crypte_tombeau_helier'), 'tombeau vide d’Hélier');
  assert.ok(w.dressing.some((d) => d.x === 30 && d.y === 64 && d.key === 'crypte_linceul_vide'), 'septième linceul vide');
  for (const f of w.fires) {
    const t = w.tileAt(Math.floor(f.x), Math.floor(f.y));
    assert.ok(w.walkable(Math.floor(f.x), Math.floor(f.y)) || t === T.GRAVE, `lumière ${f.from} (${f.x}, ${f.y}) hors des salles`);
    assert.ok(f.r >= 60 && f.r <= 200, `lumière ${f.from} : rayon ${f.r}`);
  }
  for (const salle of SALLES) assert.ok(w.fires.some((f) => w.regionName(f.x, f.y) === salle), `${salle} : aucune lumière`);
});

test('salles meublées : chacune a son mobilier, sans fermer couloirs, lieux, apparitions ni aire du boss', () => {
  // Densité : chaque salle a au moins une dizaine d'objets ou de sols habillés (hors murs génériques).
  for (const salle of SALLES) {
    const n = w.dressing.filter((d) => {
      const [cx, cy] = MURAUX.has(d.key) ? [d.x + (open(d.x, d.y + 1) ? 0 : 1), d.y + (open(d.x, d.y + 1) ? 1 : 0)] : [d.x, d.y];
      return w.regionName(cx + 0.5, cy + 0.5) === salle;
    }).length;
    assert.ok(n >= 10, `${salle} : ${n} éléments d'habillage seulement`);
  }
  const pw = { ...w, walkable: w.playerWalkable };
  const lieux = PLACES_BY_MAP.crypte;
  const depart = lieux.arrivee;
  for (const [nom, p] of Object.entries(lieux)) {
    assert.ok(w.walkable(Math.floor(p.x), Math.floor(p.y)), `lieu ${nom} sur une case libre`);
    if (nom === 'raccourci' || nom === 'arrivee') continue; // derrière la grille fermée ; le départ lui-même
    assert.ok(findPath(pw, depart.x, depart.y, p.x, p.y, 20000)?.length, `lieu ${nom} hors d'atteinte`);
  }
  for (const s of w.spawns) assert.ok(w.walkable(s.x, s.y), `apparition ${s.id} sur une case libre`);
  // Les étapes du bot de la crypte (tools/simulation/crypte.mjs) restent sur des cases libres.
  for (const [x, y] of [[34.5, 9.5], [39.5, 13], [43.5, 23], [31.5, 9.5], [17.5, 8], [9.5, 14], [9.5, 19.5], [9.5, 25.5], [4.5, 31],
    [4.5, 44.5], [14.5, 44.5], [14.5, 41], [22.5, 40.5], [22.5, 44], [22.5, 53.5], [29, 12.5], [31.5, 15], [31.5, 46]]) {
    assert.ok(w.walkable(Math.floor(x), Math.floor(y)), `étape du bot (${x}, ${y}) bloquée`);
  }
  // L'aire du sergent : tout le cœur de la salle des six est libre, hors des huit tombes des linceuls.
  for (let y = 56; y <= 67; y++) for (let x = 16; x <= 31; x++) {
    const t = w.tileAt(x, y);
    assert.ok(t === T.FLOOR || t === T.GRAVE, `salle des six : (${x}, ${y}) encombrée`);
  }
  // L'allée du caveau et le pourtour du gisant à la masse et du tombeau d'Hélier restent dégagés.
  for (let y = 33; y <= 42; y++) for (const x of [21, 22, 23]) assert.equal(w.tileAt(x, y), T.FLOOR, `allée du caveau (${x}, ${y})`);
  for (const [x, y] of [[14, 33], [15, 33], [16, 33], [14, 34], [16, 34], [14, 35], [15, 35], [16, 35], [28, 40], [28, 41], [28, 42], [29, 40], [29, 42]]) {
    assert.equal(w.tileAt(x, y), T.FLOOR, `abords du gisant ou du tombeau d’Hélier (${x}, ${y})`);
  }
});
