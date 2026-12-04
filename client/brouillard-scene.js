// Brouillard de guerre dans la scène (solo) : un voile posé sur le sol, au-dessus du monde.
//
// Le voile est calculé à un pixel par case (opacité : 1 jamais vue, `DIM` vue mais hors de vue, 0 en vue), puis
// agrandi `K` fois et flouté dans la texture : les bords sont des fondus doux, pas des marches d'escalier en losange.
// Cette texture, tournée de 45° dans un conteneur aplati de moitié, donne exactement le repère isométrique
// (case (x, y) → iso(x, y)). Le voile est dessiné par la caméra d'interface, au-dessus de l'obscurité et de la brume
// météo (sinon la brume, posée sur le noir du jamais vu, y dessine des taches) : il est recalé sur la caméra du monde
// juste avant chaque rendu. Coût : une image de plus à l'écran, et la texture repeinte et renvoyée au GPU seulement
// quand le personnage change de case (ou de moment de la journée, ou entre dans un bâtiment).
// La logique est dans shared/brouillard.js.
import Phaser from 'phaser';
import { inSight, isSeen, reveal, revealTiles, veilAt, visionRadius } from '../shared/brouillard.js';

const DIM = 0.55;       // voile des cases déjà vues mais hors de vue
const SOFT = 2;         // largeur (en cases) du fondu au bord du cercle de vision
const K = 4;            // pixels de texture par case
const BLUR = 0.8;       // flou, en cases
const RGB = [11, 13, 16]; // couleur du fond de la scène (#0b0d10) : le noir du jamais vu se confond avec lui
const DEPTH = 200002;   // caméra d'interface : au-dessus de l'obscurité (200000) et de la brume ; sous les noms (200005)

export class FogLayer {
  // onReveal() : appelé quand des cases sont découvertes (pour l'enregistrer).
  constructor(scene, fog, { onReveal } = {}) {
    this.scene = scene; this.fog = fog; this.onReveal = onReveal;
    const { W, H } = fog;
    this.key = `brouillard_${Date.now().toString(36)}`;
    this.tex = scene.textures.createCanvas(this.key, W * K, H * K);
    this.tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.ctx = this.tex.getContext();
    this.small = document.createElement('canvas');
    this.small.width = W; this.small.height = H;
    this.sctx = this.small.getContext('2d');
    this.img = this.sctx.createImageData(W, H);
    const d = this.img.data;
    for (let i = 0; i < W * H; i++) { d[i * 4] = RGB[0]; d[i * 4 + 1] = RGB[1]; d[i * 4 + 2] = RGB[2]; }
    const s = 32 * Math.SQRT2 / K;
    const image = scene.make.image({ key: this.key, add: false }).setOrigin(0).setRotation(Math.PI / 4).setScale(s);
    this.layer = scene.add.container(0, 0, [image]).setScale(1, 0.5).setDepth(DEPTH);
    this.layer.cameraFilter = 0; // vu par la seule caméra d'interface
    scene.cameras.main.ignore(this.layer);
    this.follow = () => {
      const cam = scene.cameras.main, z = cam.zoom, wv = cam.worldView;
      this.layer.setPosition(-wv.x * z, -wv.y * z).setScale(z, 0.5 * z);
    };
    scene.cameras.main.on(Phaser.Cameras.Scene2D.Events.PRE_RENDER, this.follow);
    this.sight = null;
    this.at = '';
  }

  // Une fois par image : révèle autour du personnage (position en cases) et repeint si quelque chose a changé.
  // space : bâtiment où il se trouve (son intérieur est entièrement vu, le dehors ne l'est pas).
  // chandelle : une chandelle allumée (shared/rules.js, USABLES) éclaire la nuit.
  update(me, period, space, chandelle = false) {
    if (!me) return;
    const tx = Math.floor(me.x), ty = Math.floor(me.y), r = visionRadius(period, chandelle);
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
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[(y * W + x) * 4 + 3] = Math.round(veilAt(this.fog, x, y, sight, { dim: DIM, soft: SOFT }) * 255);
    this.sctx.putImageData(this.img, 0, 0);
    const c = this.ctx;
    c.clearRect(0, 0, W * K, H * K);
    c.imageSmoothingEnabled = true;
    c.filter = `blur(${BLUR * K}px)`;
    c.drawImage(this.small, 0, 0, W * K, H * K);
    c.filter = 'none';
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
    this.scene.cameras.main.off(Phaser.Cameras.Scene2D.Events.PRE_RENDER, this.follow);
    this.layer.destroy();
    this.scene.textures.remove(this.key);
  }
}
