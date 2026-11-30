// Style pixel art : sprites dessinés pixel par pixel (grilles de lettres) et textures
// procédurales sur une grille basse résolution, agrandies ×2 sans lissage.
import Phaser from 'phaser';

const PAL = {
  k: '#120e0c', // contour
  s: '#c89a78', S: '#9a6e52', h: '#3a2a1e',
  m: '#b4b8c0', M: '#737880', n: '#43474e',
  r: '#8a2a24', R: '#561814',
  b: '#6a4a2e', B: '#3e2a1a',
  y: '#c9a45c', Y: '#8a6a30',
  w: '#d8d0b8', W: '#9a9280', e: '#e04030',
  g: '#6b6b6e', G: '#46464b', l: '#909094',
  c: '#d8d4c8', C: '#9c968a',
  f: '#ff7a20', F: '#ffd060', o: '#c03818',
  x: '#34458a', X: '#202a58',
};

// --- Sprites (une lettre = un pixel ; « . » = transparent) ----------------------
const GUERRIER = [
  '......kkkk......',
  '.....kmmmMk.....',
  '....kmmmmMMk....',
  '....kMskskMk....',
  '....kMssssMk....',
  '.....kSSSSk.....',
  '...kkkrrrrkkk...',
  '..kmMkrrrrkMmk..',
  '..kMnkrRRrknMk..',
  '..kskrrrrrkmmmk.',
  '..kskrRRrrkmyMk.',
  '..kyykrrrrkmyMk.',
  '.kmkbbbbbbkmyMk.',
  '.kmkrrrrrrkmmMk.',
  '.kmkrRrrRrkkMk..',
  '.kmkrrkkrrk.kk..',
  '.kmkMnk.kMnk....',
  '.kmkMnk.kMnk....',
  '.kmkMnk.kMnk....',
  '..kkMnk.kMnk....',
  '...kbbk.kbbk....',
  '..kbbbk.kbbbk...',
  '..kkkkk.kkkkk...',
];

const MAGICIEN = [
  '......kkk.......',
  '.....kxxxk......',
  '....kxxxxxk.....',
  '...kxXkkkXxk....',
  '...kxkssskxk....',
  '...kxkskskxk....',
  '...kXkssskXk....',
  '..kxxXkkkXxxk...',
  'kFkxxxxyxyxxxxk.',
  'kbkxxxxyxxxxXk..',
  'kbkxXxxyxxXxXk..',
  'kskxXxxyxxXxXk..',
  'kbkxXxxxxxXxXk..',
  'kbkxXxxxxxXxXk..',
  'kbkxXxxyxxXxXk..',
  'kbkxXxxyxxXxXk..',
  'kbkxXxxxxxxXXk..',
  'kbkxXxxxxxxXXk..',
  'kbkXxxxxxxxXXk..',
  'kbkXXxxxxxXXXk..',
  'kbkkXXXXXXXXkk..',
  'kbk.kkkkkkkk....',
  '.k..............',
];

const SQUELETTE = [
  '......kkkk......',
  '.....kwwwwk.....',
  '....kwwwwwwk....',
  '....kwekkewk....',
  '....kwwwwwwk....',
  '.....kwkwkk.....',
  '......kwwk......',
  '...kkkwWwkkk....',
  '..kwk.kwk.kwk...',
  '..kwkkwWwkkwk...',
  '..kwk.kwk.kwk...',
  '..kwkkwWwkkwk...',
  '..kMk.kwk.kwk...',
  '.kmMk.kwk..kk...',
  '.kmk.kwwwk......',
  '.kmk.kwkwk......',
  '.kmk.kw.wk......',
  '.kk..kw.wk......',
  '.....kw.wk......',
  '.....kw.wk......',
  '....kww.wwk.....',
  '....kkk.kkk.....',
];

const LOUP = [
  '........................',
  '..................kk....',
  '.................kgGk...',
  '................kggggk..',
  '...............kglggek..',
  '..kk..........kgggggggk.',
  '.kGgk.......kkgggggkkk..',
  'kGgggkkkkkkkgggggggk....',
  '.kgggggggggggggggGk.....',
  '..kgglllgggggggGGk......',
  '..kgGkkkkkkkkgGgk.......',
  '..kgk.kgk...kgk.kgk.....',
  '..kGk.kGk...kGk.kGk.....',
  '..kk..kk....kk..kk......',
];

const ALDEGONDE = [
  '......kkkk......',
  '.....kcccck.....',
  '....kccCCcck....',
  '...kcCkkkkCck...',
  '...kcksSSskck...',
  '...kckSkkSkck...',
  '...kCksssskCk...',
  '..kccCkkkkCcck..',
  '..kcccccyccccck.',
  '.kccCccyyycCcck.',
  '.kcCcccyccccCck.',
  '.kcCccccccccCck.',
  '.ksCccccccccCsk.',
  '.kcCccccccccCck.',
  '.kcCccccccccCck.',
  '.kcCCccccccCCck.',
  '.kcCCccccccCCck.',
  '.kCCCccccccCCCk.',
  '.kCCCCccccCCCCk.',
  '..kCCCCCCCCCCk..',
  '..kkkkkkkkkkkk..',
];

const COFFRE = [
  '..kkkkkkkkkkkk..',
  '.kbbbbbbbbbbbbk.',
  'kbBbbbbyybbbbBbk',
  'kbBbbbbyybbbbBbk',
  'kyyyyyyFFyyyyyyk',
  'kbBbbbbyybbbbBbk',
  'kbBbbbbbbbbbbBbk',
  'kBBBBBBBBBBBBBBk',
  '.kkkkkkkkkkkkkk.',
];

const FLAMME = [
  '...F....',
  '..FF....',
  '..FfF...',
  '.FffF...',
  '.FfffF..',
  'FffoffF.',
  'FfoooffF',
  '.FfooF..',
  '..ffff..',
];

// --- Outils de dessin ----------------------------------------------------------
function makeCanvasTexture(scene, key, w, h, scale) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w * scale, h * scale);
  return tex;
}

function sprite(scene, key, rows, { scale = 2, swap = {} } = {}) {
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const tex = makeCanvasTexture(scene, key, w, h, scale);
  const ctx = tex.getContext();
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const col = PAL[swap[ch] ?? ch];
    if (col) { ctx.fillStyle = col; ctx.fillRect(x * scale, y * scale, scale, scale); }
  }));
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

function paint(scene, key, w, h, fn, scale = 2) {
  const tex = makeCanvasTexture(scene, key, w, h, scale);
  const ctx = tex.getContext();
  const px = (x, y, col) => { if (col) { ctx.fillStyle = col; ctx.fillRect(Math.floor(x) * scale, Math.floor(y) * scale, scale, scale); } };
  fn(px, w, h);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

function rng(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

// Losange isométrique 32×16 sur la grille basse résolution.
const inDiamond = (x, y) => Math.abs(x - 15.5) / 16 + Math.abs(y - 7.5) / 8 <= 1;

const TILE_STYLES = {
  0: { base: '#1e2620', dark: '#161d18', light: '#2c3b2d', pattern: 'herbe' },
  1: { base: '#3a3328', dark: '#2c261e', light: '#4c4436', pattern: 'cailloux' },
  2: { base: '#0b1218', dark: '#070c10', light: '#1a2a36', pattern: 'eau' },
  4: { base: '#33302d', dark: '#211f1c', light: '#3e3a36', pattern: 'dalles' },
  6: { base: '#201c1b', dark: '#121010', light: '#4a4644', pattern: 'fissures' },
  9: { base: '#30281e', dark: '#241e16', light: '#3e3428', pattern: 'terre' },
};

function tile(scene, key, style, seed) {
  const r = rng(seed * 977 + 13);
  paint(scene, key, 32, 16, (px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
      if (!inDiamond(x, y)) continue;
      let col = style.base;
      const n = r();
      switch (style.pattern) {
        case 'herbe': if (n < 0.18) col = style.dark; else if (n > 0.94) col = style.light; break;
        case 'cailloux': if (n < 0.14) col = style.dark; else if (n > 0.88) col = style.light; break;
        case 'eau': if ((y + Math.floor(x / 6) + seed) % 5 === 0 && n > 0.4) col = style.light; else if (n < 0.1) col = style.dark; break;
        case 'dalles': {
          const u = x / 2 + y, v = y - x / 2 + 16;
          if (Math.floor(u) % 8 === 0 || Math.floor(v) % 8 === 0) col = style.dark;
          else if (n > 0.93) col = style.light;
          break;
        }
        case 'fissures': if (n < 0.08) col = style.dark; else if (n > 0.97) col = style.light; break;
        case 'terre': if (n < 0.2) col = style.dark; else if (n > 0.92) col = style.light; break;
      }
      px(x, y, col);
    }
    // Brins d'herbe et fissures (détails en relief).
    if (style.pattern === 'herbe') for (let i = 0; i < 5; i++) {
      const x = 6 + Math.floor(r() * 20), y = 4 + Math.floor(r() * 8);
      if (inDiamond(x, y) && inDiamond(x, y - 1)) { px(x, y, style.light); px(x, y - 1, '#36483a'); }
    }
    if (style.pattern === 'fissures') {
      let x = 8 + Math.floor(r() * 16), y = 4 + Math.floor(r() * 8);
      for (let i = 0; i < 8; i++) { if (inDiamond(x, y)) px(x, y, style.dark); x += r() < 0.5 ? 1 : -1; y += r() < 0.5 ? 0 : (r() < 0.5 ? 1 : -1); }
    }
  });
}

// Bloc isométrique (murs, bâtiments) : dessus, faces gauche et droite, motif de briques.
export function block(scene, key, { top, left, right, height, bricks = true, roof = null, windows = false, door = null, timber = false, stone = false, shutters = false }) {
  if (timber) bricks = false;
  const H = 16 + height;
  paint(scene, key, 32, H, (px) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < 32; x++) {
      // Faces latérales : sous l'arête inférieure du losange du dessus.
      const topEdge = x < 16 ? 8 + x / 2 : 8 + (31 - x) / 2; // bord bas du losange
      if (y >= topEdge && y < topEdge + height) {
        const isLeft = x < 16;
        let col = isLeft ? left : right;
        const yy = y - topEdge;
        if (bricks && (yy % 5 === 0 || (Math.floor(yy / 5) % 2 ? x % 8 === 3 : x % 8 === 7))) col = '#00000055';
        if (bricks && col === '#00000055' && door && ((door === 'left' && isLeft) || (door === 'right' && !isLeft))) {
          const fx = isLeft ? x : 31 - x;
          if (fx >= 4 && fx <= 11 && yy >= height - 13) col = isLeft ? left : right;
        }
        // Colombages : poutres sombres sur enduit clair (maisons de village).
        if (timber && (yy === 0 || yy === height - 1 || yy === Math.floor(height / 2) || x % 16 === 0 || x % 16 === 15 || (x % 16 === yy % 16 && yy < height / 2))) col = '#2a1c12';
        // Pierre de taille : grands blocs.
        if (stone && (yy % 6 === 0 || (Math.floor(yy / 6) % 2 ? x % 12 === 5 : x % 12 === 11))) col = '#00000055';
        if (windows && yy > height * 0.3 && yy < height * 0.62 && (x % 10 === 4 || x % 10 === 5)) col = '#e8a040';
        if (shutters && yy > height * 0.3 && yy < height * 0.6 && x % 10 >= 3 && x % 10 <= 6) col = '#3a2a1a';
        // Porte : une ouverture sombre et un encadrement de bois sur la face choisie.
        const onDoorFace = (door === 'left' && isLeft) || (door === 'right' && !isLeft);
        if (onDoorFace) {
          const fx = isLeft ? x : 31 - x;
          if (fx >= 4 && fx <= 11 && yy >= height - 13) col = (fx === 4 || fx === 11 || yy === height - 13) ? '#5a3d22' : '#0c0806';
        }
        px(x, y, col === '#00000055' ? (isLeft ? shade(left) : shade(right)) : col);
      }
    }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
      if (!inDiamond(x, y)) continue;
      px(x, y, roof && (x + y) % 4 === 0 ? roof : top);
    }
    // Contour
    for (let x = 0; x < 32; x++) {
      const topEdge = x < 16 ? 8 + x / 2 : 8 + (31 - x) / 2;
      px(x, topEdge + height - 1, '#120e0c');
    }
  });
}
const shade = (hex) => {
  const v = parseInt(hex.slice(1, 7), 16);
  const f = (c) => Math.max(0, Math.floor(c * 0.7));
  return `#${[(v >> 16) & 255, (v >> 8) & 255, v & 255].map(f).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
};

function pin(scene) {
  // Sapin sombre, saupoudré de cendre.
  const r = rng(7);
  paint(scene, 'tree', 24, 44, (px) => {
    for (let y = 0; y < 6; y++) px(12 - 4 + y % 2, 44 - 6 + y, null);
    for (let y = 34; y < 42; y++) { px(11, y, '#2a1e14'); px(12, y, '#1c140d'); }
    for (let x = 6; x < 18; x++) px(x, 42, '#00000044');
    const layers = [[2, 14, 5], [9, 23, 8], [17, 35, 11]];
    for (const [y0, y1, half] of layers) {
      for (let y = y0; y <= y1; y++) {
        const w = Math.round(((y - y0) / (y1 - y0)) * half) + 1;
        for (let x = 12 - w; x <= 11 + w; x++) {
          let col = x < 12 ? '#1a2a1e' : '#111b14';
          if (x === 12 - w || x === 11 + w || y === y1) col = '#0a110c';
          else if (r() > 0.92) col = '#26382a';
          px(x, y, col);
        }
        if (r() > 0.6) px(12 - w + 1 + Math.floor(r() * 2), y, '#6a6662'); // cendre posée
      }
    }
  });
}

// --- Point d'entrée ---------------------------------------------------------------
export function buildPixelArt(scene) {
  sprite(scene, 'pc_guerrier', GUERRIER);
  sprite(scene, 'pc_clerc', GUERRIER, { swap: { r: 'c', R: 'C', m: 'y', M: 'Y' } });
  sprite(scene, 'pc_magicien', MAGICIEN);
  sprite(scene, 'mob_squelette', SQUELETTE);
  sprite(scene, 'mob_loup', LOUP);
  sprite(scene, 'npc_aldegonde', ALDEGONDE);
  sprite(scene, 'loot', COFFRE, { scale: 2 });
  sprite(scene, 'flamme', FLAMME, { scale: 3 });
  pin(scene);
  for (const [t, style] of Object.entries(TILE_STYLES)) for (let v = 0; v < 3; v++) tile(scene, `g${t}_${v}`, style, Number(t) * 3 + v + 1);
  block(scene, 'wall', { top: '#403c37', left: '#26231f', right: '#312d29', height: 15 });
  block(scene, 'temple', { top: '#4a3e2e', left: '#2c241a', right: '#382e22', height: 23, roof: '#3a3024', windows: true });
  block(scene, 'maison', { top: '#3a2420', left: '#221815', right: '#2b1e1a', height: 17, roof: '#2a1814' });
  block(scene, 'auberge', { top: '#4a2e1e', left: '#2a1c13', right: '#352418', height: 20, roof: '#3a2216', windows: true });
  block(scene, 'forge', { top: '#3a3836', left: '#222120', right: '#2c2a28', height: 15 });
}

// Style graphique : l'adresse (#prerendu, #pixel, #ancien) prime, puis le réglage mémorisé, sinon « prérendu ».
// L'adresse sert de secours quand le navigateur refuse le stockage local (aperçus, navigation privée).
export const GFX_KEY = 'brumeval-graphismes-v2';
const GFX_VALID = ['prerendu', 'pixel', 'ancien'];
export function gfxMode() {
  const h = location.hash.slice(1);
  if (GFX_VALID.includes(h)) return h;
  try { const v = localStorage.getItem(GFX_KEY); if (GFX_VALID.includes(v)) return v; } catch { /* stockage indisponible */ }
  return 'prerendu';
}
export function setGfxMode(m) {
  try { localStorage.setItem(GFX_KEY, m); } catch { /* ignoré */ }
  location.hash = m;
}

// --- Mobilier d'intérieur ---------------------------------------------------------
const TONNEAU = [
  '...kkkkkk...',
  '..kbBbbBbk..',
  '.kyyyyyyyyk.',
  '.kbBbbbbBbk.',
  '.kbBbbbbBbk.',
  '.kyyyyyyyyk.',
  '.kbBbbbbBbk.',
  '..kbBbbBbk..',
  '...kkkkkk...',
];
const ENCLUME = [
  '..kkkkkkkkkkk..',
  '.kmmmmmmmmmmMk.',
  'kmmmmmmmmmmMMMk',
  '.kkkMMMMMMkkkk.',
  '....kMnnMk.....',
  '....kMnnMk.....',
  '...kBBBBBBk....',
  '..kBbbbbbbBk...',
  '..kkkkkkkkkk...',
];
const CIERGES = [
  '..F....F....',
  '..f.F..f....',
  '..w.f..w.F..',
  '..w.w..w.f..',
  '.kwkwkkwkwk.',
  '.kWkWkkWkWk.',
  '.kkkkkkkkkk.',
];
export function buildFurniture(scene) {
  block(scene, 'f_autel', { top: '#8a8478', left: '#4a4640', right: '#5a564e', height: 8, bricks: false, roof: '#7a2a24' });
  block(scene, 'f_banc', { top: '#5a4028', left: '#2e2014', right: '#3a2a1a', height: 3, bricks: false });
  block(scene, 'f_comptoir', { top: '#6a4a2e', left: '#3a2818', right: '#4a321e', height: 8, bricks: false });
  block(scene, 'f_table', { top: '#5e4228', left: '#33241a', right: '#3e2c1c', height: 5, bricks: false });
  block(scene, 'f_foyer', { top: '#2a2826', left: '#3a3632', right: '#46423c', height: 7 });
  block(scene, 'f_etagere', { top: '#4a3420', left: '#2a1c10', right: '#36261a', height: 16, bricks: true });
  block(scene, 'f_lit', { top: '#6a2a24', left: '#3a2818', right: '#4a321e', height: 4, bricks: false, roof: '#8a3a30' });
  sprite(scene, 'f_tonneau', TONNEAU);
  sprite(scene, 'f_enclume', ENCLUME);
  sprite(scene, 'f_cierges', CIERGES);
  // Boulangerie et échoppe.
  block(scene, 'f_four', { top: '#3a3430', left: '#4a3a30', right: '#5a4638', height: 12, roof: '#2a2420' });
  block(scene, 'f_petrin', { top: '#7a6a50', left: '#3a2818', right: '#4a321e', height: 6, bricks: false });
  block(scene, 'f_coffre', { top: '#5a3a20', left: '#2e1e10', right: '#3a2818', height: 5, bricks: false });
}
