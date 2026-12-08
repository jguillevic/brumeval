// DÉCOR prérendu (sol, arbres, murs, bâtiments, mobilier) :
// rendus 3D de Flare (CC-BY-SA 3.0, voir LICENSE-ASSETS.md), réduits à la grille 64×32
// et assombris par scripts hors dépôt. Module autonome : scene.js n'appelle que
// les textures déclarées ici (pr_sol, pr_obj) et les méthodes de PrerenduDecor (buildingTex, innerTex et
// furniture peuvent répondre null : scene.js prend alors un repli plus simple ou s'en passe).
import { T, WALLS } from '../shared/map.js';
import solUrl from './assets/prerendu/decor/sol.png';
import objUrl from './assets/prerendu/decor/objets.png';
import ATLAS from './assets/prerendu/decor/decor.json';
import { propImage, propFrame } from './prerendu-batiments.js';
import { declare } from './textures.js';

const TW = 64, TH = 32;
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });
// Hachage déterministe d'une case (variantes sans motif visible).
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const pick = (list, x, y, s) => list[Math.floor(hash(x, y, s) * list.length)];
const range = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}_${i}`);

const GROUND = {
  [T.GRASS]: range('grass', 8), [T.PATH]: range('path', 8), [T.WATER]: range('water', 4),
  [T.FLOOR]: range('floor', 6), [T.DEAD]: range('dead', 6), [T.DIRT]: range('dirt', 6), [T.BFLOOR]: range('wood', 4),
};
const PINES = range('tree_pine', 4), LEAVES = range('tree_leaf', 4), DEAD_TREES = range('tree_dead', 4);
const GRAVES = range('grave', 4);
const RUINS = ['wall_a', 'wall_b', 'ruin_broken', 'ruin_pillar', 'ruin_rubble', 'ruin_broken'];
const CAMP = ['tent_0', 'tent_1', 'crates', 'logs', 'crate_open'];
const CAMP_X0 = 47; // hors les murs : camp gobelin à l'est de cette colonne, ruines à l'ouest
const FURN = { autel: 'f_autel', banc: 'f_banc', comptoir: 'f_comptoir', table: 'f_table', tonneau: 'f_tonneau', foyer: 'f_foyer', etagere: 'f_etagere', lit: 'f_lit', enclume: 'f_enclume' };

// Atlas Flare : sol (carreaux) et objets ; les cadres sont ajoutés quand la texture entre dans Phaser.
declare('pr_sol', solUrl, { frames: ATLAS.sol });
declare('pr_obj', objUrl, { frames: ATLAS.objets });

// Enceinte du bourg (deux cases d'épaisseur) : morceau rendu selon le côté et la case (0 extérieure, 1 intérieure).
// Dans les angles, deux morceaux réunis : 'rempart_n0o1_<phases>'…
function rempartKey(x, y) {
  const V = WALLS;
  const part = (v, v0, v1, a, b) => (v === v0 ? a + '0' : v === v0 + 1 ? a + '1' : v === v1 ? b + '0' : v === v1 - 1 ? b + '1' : '');
  const ns = part(y, V.y0, V.y1, 'n', 's'), oe = part(x, V.x0, V.x1, 'o', 'e');
  // Phase : la photo de maçonnerie a une période de deux cases le long du mur (tools/blender/rempart.py).
  const phase = ns && oe ? `${x % 2}${y % 2}` : ns ? `${x % 2}` : `${y % 2}`;
  return `rempart_${ns + oe || 'n0'}_${phase}`;
}

// Crypte du Glas (carte `crypte`, shared/map.js buildCrypte ; rendus de tools/blender/crypte.py).
// Habillage imposé (world.dressing : niches, soupiraux, escalier, herse, linceuls du sergent et du septième…), sinon
// selon la salle de la case : la salle d'une case de mur est celle des cases ouvertes qui touchent ses faces vues
// (sud, puis est), sinon de n'importe quelle voisine. Un mur sans aucune case ouverte autour (huit voisines) est du
// remblai (crypte_roche) : massif sombre sans couronnement, pour que les murs des salles se détachent. Un mur entouré
// de sol sur trois ou quatre côtés est isolé : pile d'os dans l'ossuaire, pilier ailleurs (noyé dans la chapelle).
// Comme dans une vue en coupe, un mur qui ne montre aucune face à une salle (il la borde au sud ou à l'est : on n'en
// verrait que le dos) est coupé bas (crypte_mur_bas), comme le remblai : rien ne cache le fond des salles.
const ROOM = {
  'Le narthex': 'narthex', 'L’ossuaire des frères': 'ossuaire', 'La chapelle basse': 'chapelle',
  'Le caveau des abbés': 'caveau', 'La grille': 'antichambre', 'La salle des six linceuls': 'six',
};
const dressingOf = (w) => (w._dressing ??= new Map((w.dressing ?? []).filter((d) => d.key).map((d) => [d.y * w.W + d.x, d.key])));
// Sols imposés (cendre au pied de l'escalier, éboulis d'os, traînées, armes tombées) : peints avec le dallage.
const floorDressingOf = (w) => (w._solDressing ??= new Map((w.dressing ?? []).filter((d) => d.sol).map((d) => [d.y * w.W + d.x, d.sol])));
const openAt = (w, x, y) => x >= 0 && y >= 0 && x < w.W && y < w.H && w.tileAt(x, y) !== T.WALL;
// Salle d'une case ouverte : celle de la région nommée, 'boyau' pour les couloirs (dont le passage de la grille).
function roomAt(w, x, y) {
  const r = ROOM[w.regionName(x + 0.5, y + 0.5)] ?? 'boyau';
  // Les régions sont des rectangles : seules les cases de la salle elle-même comptent (pas le boyau qui la longe).
  if (r === 'antichambre' && y < 47) return 'boyau';
  if (r === 'six' && y < 55) return 'boyau';
  if (r === 'narthex' && (y < 3 || x < 18 || x > 29) && w.tileAt(x, y) !== T.PROP) return 'boyau'; // sauf les enfoncements meublés
  if (r === 'ossuaire' && (y > 28 || x < 3)) return x < 3 && y >= 25 && y <= 27 ? 'ossuaire' : 'boyau';
  return r;
}
function wallRoom(w, x, y) {
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    if (openAt(w, x + dx, y + dy)) return roomAt(w, x + dx, y + dy);
  }
  return null;
}
function cryptKey(w, t, x, y) {
  const forced = dressingOf(w).get(y * w.W + x);
  if (forced) return forced;
  if (t === T.GRAVE) return y >= 52 ? 'crypte_linceul' : 'crypte_tombeau';
  if (t !== T.WALL) return null;
  const room = wallRoom(w, x, y);
  if (!room) return 'crypte_roche';
  const n = openAt(w, x - 1, y) + openAt(w, x + 1, y) + openAt(w, x, y - 1) + openAt(w, x, y + 1);
  if (n >= 3 && room === 'ossuaire') return 'crypte_os';
  if (n === 4) return room === 'chapelle' ? 'crypte_pilier_noye' : 'crypte_pilier';
  // Mur dont aucune face vue (sud, est) ne donne sur une case ouverte : il est du côté de la caméra, coupé bas.
  if (!openAt(w, x, y + 1) && !openAt(w, x + 1, y) && !openAt(w, x + 1, y + 1)) return room === 'chapelle' ? 'crypte_mur_bas_noye' : 'crypte_mur_bas';
  return room === 'ossuaire' ? 'crypte_ossuaire' : room === 'chapelle' ? 'crypte_mur_noye' : 'crypte_mur';
}
// Le chemin des six dans la cendre du narthex : de l'escalier vers le sud, puis vers l'ouest (l'ossuaire).
const PAS = new Map([
  ...[4, 5, 6, 7].map((y) => [`23,${y}`, 'crypte_pas_s']),
  ...[22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11].map((x) => [`${x},8`, 'crypte_pas_o']),
  ...[9, 10, 11, 12, 13, 14, 15].map((y) => [`10,${y}`, 'crypte_pas_s']),
]);
// Sol d'une case de la crypte : clé d'objet rendu (variantes tirées par case).
function cryptFloor(w, x, y) {
  const forced = floorDressingOf(w).get(y * w.W + x);
  if (forced) return forced;
  if (PAS.has(`${x},${y}`)) return PAS.get(`${x},${y}`);
  // Le renfoncement de la petite caisse : dallage propre, à l'écart des os des frères.
  if (x < 3 && y >= 25 && y <= 27) return 'crypte_sol';
  const h = hash(x, y, 21);
  switch (roomAt(w, x, y)) {
    case 'narthex': return h < 0.55 ? 'crypte_cendre' : 'crypte_sol';
    case 'ossuaire': return h < 0.75 ? 'crypte_sol_os' : 'crypte_sol';
    case 'chapelle': return 'crypte_eau';
    case 'caveau': return h < 0.4 ? 'crypte_tombale' : 'crypte_sol';
    case 'antichambre': return 'crypte_sol';
    case 'six': return h < 0.2 ? 'crypte_tombale' : h < 0.55 ? 'crypte_cendre' : 'crypte_sol';
    default: return 'crypte_brut';
  }
}

export class PrerenduDecor {
  constructor(scene) {
    this.scene = scene;
    this.floorOf = null;
  }

  // Carte courante : celle de la scène (elle change à la descente dans la crypte, voir scene.changeMap).
  get world() { return this.scene.world; }

  // Cases des bâtiments en pierre de la carte courante : dallage au lieu du plancher.
  get stoneFloor() {
    if (this.floorOf !== this.world) {
      this.floorOf = this.world;
      this._stone = new Set();
      for (const b of this.world.buildings ?? []) if (b.stone) for (const k of b.tiles.keys()) this._stone.add(k);
    }
    return this._stone;
  }

  // Sol : [texture, cadre] ou null.
  groundFrame(t, x, y) {
    // Crypte : dallage rendu de la salle (cadre de l'atlas des objets, avec son point au sol).
    if (this.world.id === 'crypte') {
      const f = propFrame(this.world.tileAt(x, y) === T.WALL ? 'crypte_brut' : cryptFloor(this.world, x, y), x, y);
      if (f) return [f.key, f.frame, f.ox, f.oy];
    }
    if (t === T.BFLOOR && this.stoneFloor.has(`${x},${y}`)) return ['pr_sol', pick(range('church', 4), x, y, 1)];
    const list = GROUND[t];
    return list ? ['pr_sol', pick(list, x, y, t)] : null;
  }

  // Image ancrée au centre de la case (point d'ancrage Flare).
  image(name, x, y, depth, dy = 0) {
    const f = ATLAS.objets[name];
    const c = iso(x + 0.5, y + 0.5);
    return this.scene.add.image(c.x, c.y + dy, 'pr_obj', name).setOrigin(f.ax / f.w, f.ay / f.h).setDepth(depth);
  }

  // Sol sous un « mur » hors de l'enceinte : terre battue du camp gobelin ou terre morte des ruines
  // (et non le dallage gris des remparts, qui dessinait un losange sous chaque tente).
  wallGround(x) { return x >= CAMP_X0 ? T.DIRT : T.DEAD; }

  // Objets posés sur la carte. Renvoie true si la case est prise en charge.
  placeObject(t, x, y) {
    const depth = (x + y + 1) * 10;
    const base = iso(x + 1, y + 1);
    const w = this.world;
    // Crypte du Glas : décor rendu dans Blender (tools/blender/crypte.py), voir cryptKey.
    if (w.id === 'crypte') {
      const k = cryptKey(w, t, x, y);
      if (k && propImage(this.scene, k, x, y, depth)) return true;
    }
    // Objet rendu dans Blender (assets/prerendu/batiments/_props) prioritaire sur l'atlas Flare.
    const propKey = { [T.TREE]: 'tree', [T.GRAVE]: 'grave', [T.WELL]: 'puits' }[t] ?? (t === T.WALL && w.inSafeZone(x, y) ? rempartKey(x, y) : null);
    if (propKey && propImage(this.scene, propKey, x, y, depth)) return true;
    if (t === T.TREE) {
      const ruins = x <= 24 && y >= 45;
      const list = ruins ? DEAD_TREES : (y < 18 || hash(x, y, 3) < 0.7 ? PINES : LEAVES);
      const img = this.image(pick(list, x, y, 4), x, y, depth);
      const s = 0.9 + hash(x, y, 5) * 0.25;
      img.setScale(s).setFlipX(hash(x, y, 6) < 0.5);
      return true;
    }
    if (t === T.GRAVE) { this.image(pick(GRAVES, x, y, 7), x, y, depth); return true; }
    if (t === T.WELL) { this.image('puits', x, y, depth); return true; }
    if (t === T.WALL) {
      if (w.inSafeZone(x, y)) {
        this.scene.add.image(base.x, base.y, this.block(hash(x, y, 8) < 0.5 ? 'wall_a' : 'wall_b', 34)).setOrigin(0.5, 1).setDepth(depth);
      } else if (x >= CAMP_X0) this.image(pick(CAMP, x, y, 9), x, y, depth);
      else this.image(pick(RUINS, x, y, 10), x, y, depth);
      return true;
    }
    return false;
  }

  // Bloc de pierre 64×(32+side), ancré au coin bas (origine 0.5, 1) comme les blocs pixel art.
  // Recomposé colonne par colonne : chapeau et pied gardés, milieu répété (ou étiré pour une porte).
  block(src, side, { door = null, stretch = false } = {}) {
    const key = `pr_blk_${src}_${side}_${door ?? ''}`;
    const scene = this.scene;
    if (scene.textures.exists(key)) return key;
    const H = 32 + side;
    const tex = scene.textures.createCanvas(key, TW, H);
    const ctx = tex.getContext();
    const img = scene.textures.get('pr_obj').getSourceImage();
    const draw = (name, flip, x0, x1, stretchMid) => {
      const f = ATLAS.objets[name];
      const srcSide = Math.round(f.ay - 16);
      const K = Math.min(7, Math.floor(side / 3)), B = Math.min(12, Math.floor(side / 3));
      const M = side - K - B, P = srcSide - K - B;
      for (let cx = x0; cx < x1; cx++) {
        // Colonne de la source correspondant à la colonne cx du bloc (miroir si porte à droite).
        const sx = Math.round(flip ? (f.ax - (cx - 32) - 1) : (f.ax + (cx - 32)));
        if (sx < 0 || sx >= f.w) continue;
        const e = Math.floor(16 + (32 - Math.abs(cx + 0.5 - 32)) / 2); // bas du losange supérieur
        const col = (y, h, dy, dh = h) => { if (h > 0 && dh > 0) ctx.drawImage(img, f.x + sx, f.y + y, 1, h, cx, dy, 1, dh); };
        col(0, e + K, 0);                                 // dessus + premier rang
        if (stretchMid) col(e + K, P, e + K, M);          // milieu étiré
        else for (let d = 0; d < M; d += P) col(e + K, Math.min(P, M - d), e + K + d); // milieu répété
        col(e + srcSide - B, Math.min(B, H - (e + side - B)), e + side - B); // pied
      }
    };
    if (door) {
      draw('wall_a', false, door === 'left' ? 32 : 0, door === 'left' ? 64 : 32, false);
      draw('gate_l', door === 'right', door === 'left' ? 0 : 32, door === 'left' ? 32 : 64, true);
    } else draw(src, false, 0, 64, stretch);
    tex.refresh();
    return key;
  }

  // Bloc à colombages : pied de pierre, enduit, poutres sombres (peint, lissé, éclairage doux).
  timber(b, side, { door = null, shutters = false, windows = false, inner = false } = {}) {
    const key = `pr_tim_${b.id}_${side}_${door ?? ''}_${shutters ? 1 : 0}${windows ? 1 : 0}${inner ? 1 : 0}`;
    const scene = this.scene;
    if (scene.textures.exists(key)) return key;
    const base = this.block('wall_b', side);
    const H = 32 + side;
    const tex = scene.textures.createCanvas(key, TW, H);
    const ctx = tex.getContext();
    ctx.drawImage(scene.textures.get(base).getSourceImage(), 0, 0);
    const plinth = Math.min(8, Math.floor(side / 4));
    const face = (left) => {
      // Parallélogramme de la face : x de 0..32 (gauche) ou 32..64 (droite).
      ctx.save();
      const top = (x) => (left ? 16 + x / 2 : 32 - (x - 32) / 2);
      ctx.beginPath();
      const xa = left ? 0 : 32, xb = left ? 32 : 64;
      ctx.moveTo(xa, top(xa)); ctx.lineTo(xb, top(xb)); ctx.lineTo(xb, top(xb) + side - plinth); ctx.lineTo(xa, top(xa) + side - plinth); ctx.closePath();
      ctx.clip();
      const g = ctx.createLinearGradient(0, 16, 0, H);
      const lum = left ? 0.72 : 0.95;
      const c = (r, gg, bb, a = 1) => `rgba(${Math.round(r * lum)},${Math.round(gg * lum)},${Math.round(bb * lum)},${a})`;
      g.addColorStop(0, c(122, 110, 92)); g.addColorStop(1, c(88, 78, 64));
      ctx.fillStyle = g; ctx.fillRect(xa, 0, 32, H);
      // Grain d'enduit.
      for (let i = 0; i < 70; i++) {
        const px = xa + hash(i, side, left ? 1 : 2) * 32, py = 16 + hash(side, i, 3) * side;
        ctx.fillStyle = c(60, 52, 42, 0.25); ctx.fillRect(px, py, 1.5, 1);
      }
      // Poutres : sablières, poteaux, écharpes.
      ctx.strokeStyle = c(48, 32, 20); ctx.lineCap = 'square';
      const line = (x1, y1, x2, y2, w = 2.2) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
      const sl = (x, d) => top(x) + d;
      const mid = Math.floor((side - plinth) / 2);
      for (const d of [1, mid, side - plinth - 1]) line(xa, sl(xa, d), xb, sl(xb, d), 2.4);
      for (const x of [xa + 1, xa + 16, xb - 1]) line(x, sl(x, 0), x, sl(x, side - plinth), 2.2);
      line(xa + 1, sl(xa + 1, mid), xa + 16, sl(xa + 16, 1), 1.8);
      line(xb - 1, sl(xb - 1, mid), xa + 16, sl(xa + 16, 1), 1.8);
      // Fenêtres (volets clos ou lueur), porte.
      const onDoor = door === (left ? 'left' : 'right');
      if (!onDoor && (windows || shutters) && !inner && side >= 24) {
        const wx = xa + 7, wy = sl(wx, mid + 3);
        const wh = Math.min(9, side - plinth - mid - 6);
        ctx.fillStyle = shutters ? c(58, 40, 26) : 'rgba(232,160,64,0.9)';
        ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + 6, wy + (left ? 3 : -3)); ctx.lineTo(wx + 6, wy + (left ? 3 : -3) + wh); ctx.lineTo(wx, wy + wh); ctx.closePath(); ctx.fill();
      }
      if (onDoor) {
        const dx = xa + (left ? 18 : 6), dw = 9, dh = Math.min(20, side - 2);
        const y0 = sl(dx, side - dh), slope = left ? dw / 2 : -dw / 2;
        ctx.fillStyle = 'rgba(14,10,8,1)';
        ctx.beginPath(); ctx.moveTo(dx, y0); ctx.lineTo(dx + dw, y0 + slope); ctx.lineTo(dx + dw, y0 + slope + dh); ctx.lineTo(dx, y0 + dh); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = c(70, 48, 28); ctx.lineWidth = 1.5; ctx.stroke();
      }
      ctx.restore();
    };
    face(true); face(false);
    // Dessus : poutre / enduit sombre.
    ctx.fillStyle = 'rgba(40,30,24,1)';
    ctx.beginPath(); ctx.moveTo(32, 0); ctx.lineTo(64, 16); ctx.lineTo(32, 32); ctx.lineTo(0, 16); ctx.closePath(); ctx.fill();
    tex.refresh();
    return key;
  }

  // Bloc extérieur d'une case de bâtiment (hauteur h en pixels écran, porte 'left'/'right').
  buildingTex(b, h, door) {
    if (b.stone) return this.block('wall_a', h, { door });
    if (b.timber) return this.timber(b, h, { door, shutters: !!b.closed, windows: !b.closed });
    return null;
  }

  // Murs intérieurs (fond haut, ou bas devant : h ≤ 8).
  innerTex(b, h) {
    if (h < 16) return null;
    if (b.stone) return this.block('wall_a', h);
    if (b.timber) return this.timber(b, h, { inner: true });
    return null;
  }

  // Meuble : image prérendue, ou null pour garder le meuble par défaut.
  furniture(f) {
    const prop = propImage(this.scene, `f_${f.type}`, f.x, f.y, (f.x + f.y + 1) * 10);
    if (prop) return prop;
    const name = FURN[f.type];
    if (!name) return null;
    return this.image(name, f.x, f.y, (f.x + f.y + 1) * 10);
  }
}
