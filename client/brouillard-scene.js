// Brouillard de guerre dans la scène (solo) : un voile posé sur le sol, au-dessus du monde.
//
// Une seule petite texture de 128 × 128 pixels, un pixel par case (opacité : 1 jamais vue, `DIM` vue mais hors de
// vue, 0 en vue), étirée sur le losange du monde : l'image tournée de 45° dans un conteneur aplati de moitié donne
// exactement le repère isométrique (case (x, y) → iso(x, y)). Le filtrage linéaire fond les bords d'une case à l'autre.
// Coût : une image de plus à l'écran, et 64 Ko repeints et renvoyés au GPU seulement quand le personnage change de
// case (ou de moment de la journée, ou entre dans un bâtiment). La logique est dans shared/brouillard.js.
import Phaser from 'phaser';
import { inSight, isSeen, reveal, revealTiles, veilAt, visionRadius } from '../shared/brouillard.js';

const DIM = 0.55;       // voile des cases déjà vues mais hors de vue
const RGB = [11, 13, 16]; // couleur du fond de la scène (#0b0d10) : le noir du jamais vu se confond avec lui
const DEPTH = 99999.5;  // au-dessus du monde, des noms et des lueurs ; sous les bulles, chiffres et silhouettes

export class FogLayer {
  // onReveal() : appelé quand des cases sont découvertes (pour l'enregistrer).
  constructor(scene, fog, { onReveal } = {}) {
    this.scene = scene; this.fog = fog; this.onReveal = onReveal;
    const { W, H } = fog;
    this.key = `brouillard_${Date.now().toString(36)}`;
    this.tex = scene.textures.createCanvas(this.key, W, H);
    this.tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.ctx = this.tex.getContext();
    this.img = this.ctx.createImageData(W, H);
    const d = this.img.data;
    for (let i = 0; i < W * H; i++) { d[i * 4] = RGB[0]; d[i * 4 + 1] = RGB[1]; d[i * 4 + 2] = RGB[2]; }
    const s = 32 * Math.SQRT2;
    const image = scene.make.image({ key: this.key, add: false }).setOrigin(0).setRotation(Math.PI / 4).setScale(s);
    this.layer = scene.add.container(0, 0, [image]).setScale(1, 0.5).setDepth(DEPTH);
    this.sight = null;
    this.at = '';
  }

  // Une fois par image : révèle autour du personnage (position en cases) et repeint si quelque chose a changé.
  // space : bâtiment où il se trouve (son intérieur est entièrement vu, le dehors ne l'est pas).
  update(me, period, space) {
    if (!me) return;
    const tx = Math.floor(me.x), ty = Math.floor(me.y), r = visionRadius(period);
    const at = `${tx},${ty},${r},${space ?? ''}`;
    this.layer.setVisible(!space); // dedans, l'obscurité de la scène masque déjà tout le reste
    if (at === this.at) return;
    this.at = at;
    let n;
    if (space) {
      const b = this.scene.world.buildings.find((x) => x.id === space);
      const tiles = b ? [...b.tiles.values()] : [];
      n = revealTiles(this.fog, tiles);
      this.sight = { inside: new Set(tiles.map((t) => `${t.x},${t.y}`)) };
    } else {
      // Centre de la case : la vision ne tremble pas d'un pas à l'autre dans une même case.
      n = reveal(this.fog, tx + 0.5, ty + 0.5, r);
      this.sight = { x: tx + 0.5, y: ty + 0.5, r };
    }
    if (n) this.onReveal?.(n);
    this.paint();
  }

  paint() {
    const { W, H } = this.fog, d = this.img.data, sight = this.sight;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[(y * W + x) * 4 + 3] = Math.round(veilAt(this.fog, x, y, sight, { dim: DIM }) * 255);
    this.ctx.putImageData(this.img, 0, 0);
    this.tex.refresh();
  }

  // Une vue (monstre, PNJ, autre joueur, butin, écrit) est-elle montrée ? Les créatures seulement en vue ;
  // butin et écrits dès que leur case a été vue.
  shows(v) {
    const s = this.sight;
    if (!s) return true;
    if (v.kind === 'loot' || v.kind === 'lore') return isSeen(this.fog, v.x, v.y);
    if (s.inside) return true; // même bâtiment : déjà vérifié par la scène
    return inSight(s.x, s.y, Math.floor(v.x), Math.floor(v.y), s.r);
  }

  destroy() {
    this.layer.destroy();
    this.scene.textures.remove(this.key);
  }
}
