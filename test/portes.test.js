// Règle : toute entrée qu'on peut franchir se vise comme une porte (curseur « porte », contour de l'ouverture au
// survol, client/scene.js : pickView et updateHighlights). Le client s'appuie sur ces données : un bâtiment ouvert est
// dans world.doors, avec sa porte au bord de l'emprise et une case praticable devant ; un passage « porte » (le
// mausolée du Glas) est posé sur la porte d'un bâtiment, avec sa case d'entrée praticable ; un passage « baie »
// (l'escalier de la crypte) est une case de porte vue de face.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, T } from '../shared/map.js';

for (const [id, m] of Object.entries(MAPS)) {
  test(`portes visables (${id}) : chaque bâtiment ouvert a sa porte, chaque passage « porte » sa façade`, () => {
    const w = m.build();
    const doors = new Set((w.doors ?? []).map((b) => b.id));
    for (const b of w.buildings ?? []) {
      if (b.closed) continue;
      assert.ok(b.door, `${b.id} : bâtiment ouvert sans porte`);
      assert.ok(doors.has(b.id), `${b.id} : porte absente de world.doors (pas de curseur au survol)`);
      const d = w.doors.find((x) => x.id === b.id);
      assert.ok(d.entry && w.walkable(d.entry.x, d.entry.y), `${b.id} : pas de case praticable devant la porte`);
    }
    for (const ps of w.passages ?? []) {
      assert.ok(w.walkable(ps.entry.x, ps.entry.y), `${ps.id} : case d'entrée impraticable`);
      if (ps.look === 'baie') {
        // Baie dans un mur rendu (l'escalier de la crypte) : case de porte, l'entrée juste devant sa face sud ou est.
        assert.equal(w.tileAt(ps.x, ps.y), T.DOOR, `${ps.id} : baie hors d'une case de porte`);
        assert.ok((ps.entry.x === ps.x && ps.entry.y === ps.y + 1) || (ps.entry.x === ps.x + 1 && ps.entry.y === ps.y),
          `${ps.id} : la baie doit être vue de face (entrée au sud ou à l'est)`);
        continue;
      }
      if (ps.look !== 'porte') continue;
      const b = (w.buildings ?? []).find((x) => x.door?.x === ps.x && x.door?.y === ps.y);
      assert.ok(b, `${ps.id} : passage « porte » qui n'est sur la porte d'aucun bâtiment`);
      assert.ok(ps.ferme || !ps.gate, `${ps.id} : passage fermé au public sans réponse au clic (ferme)`);
    }
  });
}
