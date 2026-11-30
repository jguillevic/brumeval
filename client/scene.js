// Rendu isométrique avec Phaser 3. Le client n'a aucune autorité : il affiche
// l'état envoyé par le serveur et transmet les clics.
import Phaser from 'phaser';
import { buildWorld, T } from '../shared/map.js';
import { MONSTERS } from '../shared/monsters.js';
import { NPCS } from '../shared/lore.js';
import { buildPixelArt, buildFurniture, block as pixelBlock, gfxMode } from './pixelart.js';
import { buildingAt } from '../shared/map.js';
import { SEASONS, skyDarkness } from '../shared/calendar.js';
import { WeatherFx } from './weather-fx.js';

// Polices de l'interface (chargées par la page) : noms en EB Garamond, lieux en Cinzel.
const FONT_NOM = '"EB Garamond", Garamond, Georgia, serif';
const FONT_LIEU = 'Cinzel, "Times New Roman", Georgia, serif';
import { preloadFeu, hasFeu, makeFeu } from './prerendu-feu.js';
import { preloadPrerendu, createPrerenduAnims, prerenduKey, prerenduMeta, flareDir } from './prerendu.js';
import { preloadPrerenduDecor, PrerenduDecor } from './prerendu-decor.js';
import { preloadBatiments, buildingRender, exteriorStrips, interiorImage, interiorMask, propTexture, shadowImage, viewRect, renderGlows, decorImage } from './prerendu-batiments.js';
import { fallbackProp } from './props-fallback.js';

const TW = 64, TH = 32;
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });
const unIso = (sx, sy) => ({ x: (sx / (TW / 2) + sy / (TH / 2)) / 2, y: (sy / (TH / 2) - sx / (TW / 2)) / 2 });
// Prérendu : main libre de Hugues (pied de la flamme de sa torche) selon la direction Flare 0..7.
const TORCH_HAND = [[11, -33], [-13, -35], [-9, -31], [1, -31], [-12, -31], [13, -32], [9, -33], [1, -31]];

// Palette « fantasy sombre » : couleurs éteintes, presque monochromes, la lumière vient des flammes.
const GROUND = {
  [T.GRASS]: [0x1e2620, 0x1b231d, 0x212a22],
  [T.PATH]: [0x3a3328, 0x362f25, 0x3e362a],
  [T.WATER]: [0x0a1117, 0x0b131a, 0x091015],
  [T.FLOOR]: [0x32302d, 0x2e2c29, 0x353230],
  [T.DEAD]: [0x1f1b1a, 0x221d1b, 0x1c1918],
  [T.DIRT]: [0x30281e, 0x2c251c, 0x332a20],
  [T.BFLOOR]: [0x3a2a1c, 0x36271a, 0x3e2d1e],
};
// Obscurité selon l'heure (0 = clair, 1 = noir) : même en plein jour, la cendre voile le ciel.
const darknessAt = (h) => {
  if (h >= 8 && h < 17) return 0.5;
  if (h >= 17 && h < 20) return 0.5 + ((h - 17) / 3) * 0.4;
  if (h >= 5 && h < 8) return 0.9 - ((h - 5) / 3) * 0.4;
  return 0.9;
};
const CLASS_COLORS = { guerrier: 0x9a3b32, magicien: 0x3d4f9a, clerc: 0xc9b46a };

const shadeHex = (hex, f) => {
  const v = parseInt(hex.slice(1, 7), 16);
  return `#${[(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => Math.min(255, Math.floor(c * f)).toString(16).padStart(2, '0')).join('')}`;
};

class WorldScene extends Phaser.Scene {
  constructor(callbacks) {
    super('world');
    this.cb = callbacks;
    this.world = buildWorld();
    this.views = new Map(); // id -> vue (joueurs, monstres, butin)
    this.myId = null;
    this.targetId = null;
  }

  // Les planches prérendues ne sont chargées que dans ce mode (le reste est généré dans create()).
  preload() {
    if (gfxMode() === 'prerendu') { preloadPrerendu(this); preloadPrerenduDecor(this); preloadFeu(this); preloadBatiments(this); }
  }

  create() {
    try {
      Promise.all(['600 13px "EB Garamond"', 'italic 14px "EB Garamond"', '600 11px "Cinzel"'].map((f) => document.fonts.load(f)))
        .then(() => document.fonts.ready).then(() => this.refreshFonts()).catch(() => {});
    } catch { /* pas de document.fonts */ }
    this.makeTextures();
    // Mode « prérendu » : personnages et décor rendus en 3D (Flare) ; le pixel art sert de repli.
    this.prerendu = gfxMode() === 'prerendu';
    this.pixel = gfxMode() !== 'ancien';
    if (this.pixel) buildPixelArt(this);
    if (this.prerendu) createPrerenduAnims(this);
    this.decor = this.prerendu ? new PrerenduDecor(this) : null;
    this.drawMap();
    this.cameras.main.setBackgroundColor('#0b0d10');
    // En pixel art, zoom entier pour des pixels nets.
    this.cameras.main.setZoom(this.pixel || Math.min(this.scale.width, this.scale.height) < 600 ? 1 : 1.25);
    this.cameras.main.roundPixels = this.pixel;
    const dbg = new URLSearchParams(location.search);
    if (this.renderer.type === Phaser.WEBGL && !dbg.has('novfx')) this.cameras.main.postFX.addVignette(0.5, 0.5, 0.85, 0.45);
    if (!dbg.has('noash')) this.makeAsh();
    this.ring = this.add.ellipse(0, 0, 44, 22).setStrokeStyle(2, 0xc9a45c).setVisible(false).setDepth(1);
    this.input.on('pointerdown', (p) => this.onClick(p));
    this.setupDarkness();
    this.weatherFx = new WeatherFx(this, this.world, this.uiCam);
    this.scale.on('resize', () => {
      const w = this.scale.width, h = this.scale.height;
      this.cameras.main.setSize(w, h);
      this.uiCam.setSize(w, h);
      this.darkRT.resize(w, h);
      this.applyFollowOffset();
    });
    this.ready = true;
    if (this.pending) this.applyState(this.pending);
  }

  // ------------------------------------------------------------ textures générées
  makeTextures() {
    const g = this.add.graphics();
    const diamond = (color, key, edge = 0x000000) => {
      g.clear();
      g.fillStyle(color).fillPoints([{ x: 32, y: 0 }, { x: 64, y: 16 }, { x: 32, y: 32 }, { x: 0, y: 16 }], true);
      g.lineStyle(1, edge, 0.12).strokePoints([{ x: 32, y: 0 }, { x: 64, y: 16 }, { x: 32, y: 32 }, { x: 0, y: 16 }], true);
      for (let i = 0; i < 6; i++) {
        g.fillStyle(0x000000, 0.08).fillRect(14 + Math.random() * 36, 8 + Math.random() * 16, 2, 1);
      }
      g.generateTexture(key, 64, 32);
    };
    for (const [t, colors] of Object.entries(GROUND)) colors.forEach((c, i) => diamond(c, `g${t}_${i}`));

    const block = (key, top, left, right, h) => {
      g.clear();
      g.fillStyle(left).fillPoints([{ x: 0, y: 16 }, { x: 32, y: 32 }, { x: 32, y: 32 + h }, { x: 0, y: 16 + h }], true);
      g.fillStyle(right).fillPoints([{ x: 32, y: 32 }, { x: 64, y: 16 }, { x: 64, y: 16 + h }, { x: 32, y: 32 + h }], true);
      g.fillStyle(top).fillPoints([{ x: 32, y: 0 }, { x: 64, y: 16 }, { x: 32, y: 32 }, { x: 0, y: 16 }], true);
      g.generateTexture(key, 64, 32 + h);
    };
    block('wall', 0x403d39, 0x26241f, 0x312e2a, 30);
    block('temple', 0x4a3e2e, 0x2c241a, 0x382e22, 46);

    // Arbre : tronc + houppier sombre.
    g.clear();
    g.fillStyle(0x000000, 0.25).fillEllipse(32, 86, 40, 14);
    g.fillStyle(0x261b12).fillRect(28, 58, 8, 28);
    g.fillStyle(0x121a14).fillCircle(32, 40, 22);
    g.fillStyle(0x16201a).fillCircle(24, 32, 15);
    g.fillStyle(0x1a261d).fillCircle(38, 26, 13);
    g.generateTexture('tree', 64, 96);

    // Tombe.
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(32, 40, 26, 8);
    g.fillStyle(0x6a6762).fillRoundedRect(24, 14, 16, 26, { tl: 8, tr: 8, bl: 0, br: 0 });
    g.fillStyle(0x4a4844).fillRect(30, 20, 4, 12).fillRect(27, 23, 10, 3);
    g.generateTexture('grave', 64, 48);

    // Bâtiments du village.
    block('maison', 0x3a2420, 0x221815, 0x2b1e1a, 34);
    block('auberge', 0x4a2e1e, 0x2a1c13, 0x352418, 40);
    block('forge', 0x3a3836, 0x222120, 0x2c2a28, 30);
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(32, 34, 34, 12);
    g.fillStyle(0x3e3c3a).fillEllipse(32, 28, 30, 14).fillStyle(0x0a0c10).fillEllipse(32, 26, 20, 8);
    g.fillStyle(0x4a3a2a).fillRect(17, 6, 3, 22).fillRect(44, 6, 3, 22).fillRect(17, 6, 30, 3);
    g.generateTexture('puits', 64, 40);
    // Flamme (temple, forge, torches).
    g.clear();
    g.fillStyle(0xff7a20).fillTriangle(8, 20, 16, 0, 24, 20).fillStyle(0xffd060).fillTriangle(11, 20, 16, 7, 21, 20);
    g.fillStyle(0xff7a20).fillCircle(16, 20, 8).fillStyle(0xffd060).fillCircle(16, 21, 5);
    g.generateTexture('flamme', 32, 30);
    // Écrits : pupitre, stèle, note, tombe.
    g.clear();
    g.fillStyle(0x3a2a1c).fillRect(14, 14, 4, 18).fillStyle(0x4a3424).fillRect(6, 10, 20, 6);
    g.fillStyle(0xd8ccb0).fillRect(7, 6, 9, 5).fillRect(16, 6, 9, 5);
    g.generateTexture('lore_livre', 32, 34);
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(16, 44, 26, 8);
    g.fillStyle(0x55524e).fillRoundedRect(6, 4, 20, 40, { tl: 10, tr: 10, bl: 0, br: 0 });
    g.fillStyle(0x3a3835).fillRect(10, 14, 12, 2).fillRect(10, 19, 12, 2).fillRect(10, 24, 12, 2).fillRect(10, 29, 9, 2);
    g.generateTexture('lore_stele', 32, 48);
    g.clear();
    g.fillStyle(0xcfc2a2).fillTriangle(4, 14, 22, 8, 28, 18).fillTriangle(4, 14, 28, 18, 10, 22);
    g.fillStyle(0x6a5a40).fillRect(10, 13, 10, 1).fillRect(11, 16, 10, 1);
    g.generateTexture('lore_note', 32, 26);
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(20, 22, 38, 12);
    g.fillStyle(0x4e4b47).fillPoints([{ x: 2, y: 16 }, { x: 22, y: 6 }, { x: 38, y: 14 }, { x: 18, y: 24 }], true);
    g.lineStyle(1.5, 0x1a1a1a).lineBetween(14, 12, 26, 19);
    g.generateTexture('lore_tombe', 40, 30);
    // Lumière : dégradé radial blanc (sert à percer l'obscurité).
    {
      const tex = this.textures.createCanvas('light', 256, 256);
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.75)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 256);
      tex.refresh();
    }

    // Personnages (silhouette générique colorée par classe).
    const humanoid = (key, body, head = 0xc8a888, h = 44) => {
      g.clear();
      g.fillStyle(body).fillRoundedRect(8, h - 30, 16, 26, 5);
      g.fillStyle(0x000000, 0.35).fillRect(8, h - 10, 16, 6);
      g.fillStyle(head).fillCircle(16, h - 34, 7);
      g.generateTexture(key, 32, h);
    };
    for (const [cls, color] of Object.entries(CLASS_COLORS)) humanoid(`pc_${cls}`, color);
    // PNJ : silhouettes distinctes (capuche, casque, chapeau, tablier, enfant, dos voûté).
    for (const [key, def] of Object.entries(NPCS)) this.lookTexture(`npc_${key}`, def.look, g);
    for (const [type, def] of Object.entries(MONSTERS)) {
      if (def.shape === 'beast') {
        g.clear();
        g.fillStyle(def.color).fillEllipse(20, 22, 32, 14);
        g.fillStyle(def.color).fillTriangle(30, 12, 40, 18, 32, 22);
        g.fillStyle(0xd04030).fillCircle(36, 17, 1.5);
        g.generateTexture(`mob_${type}`, 44, 32);
      } else if (def.shape === 'small') humanoid(`mob_${type}`, def.color, 0x6e8a3a, 34);
      else humanoid(`mob_${type}`, def.color, type === 'squelette' ? 0xe8e0c8 : 0x8a9a7a, def.elite ? 50 : 44);
    }
    // Butin : coffre lumineux. Dépouille : sac et crâne.
    g.clear();
    g.fillStyle(0x6b4520).fillRect(4, 14, 32, 18);
    g.fillStyle(0x8a5a2a).fillRoundedRect(4, 6, 32, 12, { tl: 6, tr: 6, bl: 0, br: 0 });
    g.fillStyle(0xe3c27a).fillRect(4, 16, 32, 3).fillRect(18, 6, 4, 26);
    g.fillStyle(0xfff0b0).fillRect(18, 15, 4, 5);
    g.lineStyle(1.5, 0x2a1a0a).strokeRect(4, 6, 32, 26);
    g.generateTexture('loot', 40, 34);
    g.clear();
    g.fillStyle(0x4a3a2e).fillEllipse(20, 22, 34, 16);
    g.fillStyle(0x5e4a3a).fillEllipse(20, 18, 26, 12);
    g.fillStyle(0xe8e0c8).fillCircle(10, 14, 6);
    g.fillStyle(0x1a1a1a).fillCircle(8, 13, 1.6).fillCircle(12, 13, 1.6);
    g.generateTexture('corpse', 40, 32);
    // Halos en dégradé radial, déjà colorés (la teinte n'existe pas en mode Canvas).
    for (const [key, rgb] of [['glow_or', '255,200,80'], ['glow_mort', '220,60,50']]) {
      const tex = this.textures.createCanvas(key, 64, 64);
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, `rgba(${rgb},0.9)`); grad.addColorStop(0.5, `rgba(${rgb},0.35)`); grad.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64);
      tex.refresh();
    }
    // Cendre : petit éclat sombre et irrégulier (pas un flocon rond et clair).
    g.clear();
    g.fillStyle(0x4a4440).fillTriangle(0, 1, 4, 0, 2, 3);
    g.fillStyle(0x2e2a28).fillTriangle(2, 3, 4, 0, 4, 3);
    g.generateTexture('ash', 5, 4);
    g.destroy();
  }

  // Silhouette pixel art d'après un « look » (PNJ, ou villageois tant que sa planche prérendue manque).
  lookTexture(key, L, gfx = null) {
    if (this.textures.exists(key)) return key;
    const g = gfx ?? this.make.graphics({ add: false });
    const h = L.small ? 34 : 44, w = 32;
    const top = L.bent ? 4 : 0;
    g.clear();
    g.fillStyle(L.body).fillRoundedRect(L.small ? 10 : 8, h - (L.small ? 22 : 30) + top, L.small ? 12 : 16, L.small ? 20 : 26 - top, 5);
    if (L.apron) g.fillStyle(0x2a2016).fillRect(10, h - 22, 12, 16);
    g.fillStyle(0x000000, 0.35).fillRect(L.small ? 10 : 8, h - 8, L.small ? 12 : 16, 4);
    const hx = L.bent ? 20 : 16, hy = h - (L.small ? 26 : 34) + top;
    g.fillStyle(L.head).fillCircle(hx, hy, L.small ? 5.5 : 7);
    if (L.hood) g.fillStyle(L.body).fillTriangle(hx - 9, hy + 4, hx, hy - 11, hx + 9, hy + 4);
    if (L.helm) g.fillStyle(0x6a6e76).fillRect(hx - 7, hy - 8, 14, 6);
    if (L.hat) g.fillStyle(0x3a2a1a).fillRect(hx - 10, hy - 6, 20, 3).fillRect(hx - 5, hy - 12, 10, 7);
    g.generateTexture(key, w, h);
    if (!gfx) g.destroy();
    return key;
  }

  drawMap() {
    const { W, H, tiles } = this.world;
    // Sol découpé en morceaux de 16×16 cases (textures de 1024×512, compatibles avec les GPU modestes).
    const C = 16;
    const chunks = new Map();
    const chunkFor = (x, y) => {
      const cx = Math.floor(x / C), cy = Math.floor(y / C), k = `${cx},${cy}`;
      if (!chunks.has(k)) {
        const ox = (cx * C - cy * C - C) * (TW / 2), oy = (cx * C + cy * C) * (TH / 2);
        const rt = this.add.renderTexture(ox, oy, C * TW, C * TH).setOrigin(0).setDepth(-1000);
        chunks.set(k, { rt, ox, oy });
      }
      return chunks.get(k);
    };
    const n0 = this.children.list.length;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let t = tiles[y * W + x];
      if (t === T.PROP) t = this.world.propGround.get(y * W + x) ?? T.FLOOR; // objet de décor : dessiné à part
      const groundType = GROUND[t] ? t : (t === T.GRAVE ? T.DEAD : t === T.TREE ? T.GRASS : (t === T.BWALL || t === T.DOOR || t === T.FURN) ? T.BFLOOR : T.FLOOR);
      const v = (x * 7 + y * 13) % 3;
      const p = iso(x, y);
      const ch = chunkFor(x, y);
      const [gk, gf] = this.decor?.groundFrame(groundType, x, y) ?? [`g${groundType}_${v}`];
      ch.rt.drawFrame(gk, gf, p.x - TW / 2 - ch.ox, p.y - ch.oy);
      // Objets en hauteur : sprites séparés pour le tri de profondeur.
      const base = iso(x + 1, y + 1);
      const depth = (x + y + 1) * 10;
      if (this.decor?.placeObject(t, x, y)) continue;
      if (t === T.TREE) this.add.image(base.x, base.y - 6, 'tree').setOrigin(0.5, 1).setDepth(depth).setAlpha(0.97);
      else if (t === T.WALL) this.add.image(base.x, base.y, 'wall').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.TEMPLE) this.add.image(base.x, base.y, 'temple').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.GRAVE) this.add.image(base.x, base.y - 8, 'grave').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.HOUSE) this.add.image(base.x, base.y, 'maison').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.TAVERN) this.add.image(base.x, base.y, 'auberge').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.FORGE) this.add.image(base.x, base.y, 'forge').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.WELL) this.add.image(base.x, base.y - 6, 'puits').setOrigin(0.5, 1).setDepth(depth);
    }
    // Décor du monde (sol, arbres, murs…) : masqué dans un intérieur rendu, dont l'image couvre ce qui est derrière.
    this.mapObjects = this.children.list.slice(n0);
    // Feux permanents. Chaque feu appartient à un espace (dehors = null, ou un bâtiment).
    this.fires = [];
    const fire = (tx, ty, r, label, z = 0, scale = 1, opts = {}) => {
      const p = iso(tx, ty);
      const space = buildingAt(tx, ty);
      // Bâtiment rendu dans Blender : la flamme se pose à la hauteur indiquée par le rendu (ex. la coupe de l'autel).
      const fz = space && this.prerendu ? buildingRender(this, this.world.buildings.find((b) => b.id === space))?.meta.flammes?.[label] : undefined;
      if (fz !== undefined) z = fz * 39.19;
      let f;
      // Brasero rendu dans Blender : la vasque d'abord, la flamme posée sur les braises.
      const bras = opts.brasero && this.prerendu ? propTexture(this, 'brasero') : null;
      const extra = [];
      if (bras) { extra.push(this.add.image(p.x, p.y, bras.key).setDisplayOrigin(bras.ox, bras.oy).setDepth((tx + ty) * 10 + 11)); z += 0.72 * 39.19; }
      if (opts.lumiere) f = this.add.zone(p.x, p.y, 1, 1); // simple source de lumière (la lanterne est dans le rendu)
      else if (this.prerendu && hasFeu(this)) f = makeFeu(this, p.x, p.y - z, scale).setDepth((tx + ty) * 10 + 12);
      else {
        f = this.add.image(p.x, p.y - z, 'flamme').setOrigin(0.5, 1).setDepth((tx + ty) * 10 + 12);
        this.tweens.add({ targets: f, scaleY: { from: 0.85, to: 1.15 }, scaleX: { from: 1.05, to: 0.9 }, duration: 220, yoyo: true, repeat: -1 });
      }
      const objs = [f, ...extra];
      if (label) objs.push(this.add.text(p.x, p.y - 44 - z, label, { fontFamily: FONT_LIEU, fontSize: '11px', fontStyle: '600', color: '#d6b46a', stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5).setDepth(99999).setAlpha(0.75));
      this.fires.push({ x: p.x, y: p.y - 12 - z, r, space, objs });
    };
    for (const f of this.world.fires) fire(f.x, f.y, f.r, f.label ?? null, f.z ?? 0, f.s ?? 1, f);
    this.buildDecor();
    this.buildBuildings();
  }

  // Objets de décor du bourg : rendu Blender s'il existe, sinon l'atlas Flare (prérendu), sinon un dessin simple.
  // Profondeur : celle de la case de l'objet la plus proche du spectateur (comme les objets de la carte).
  buildDecor() {
    this.lamps = [];
    const flare = { arbre_village: (d) => `tree_leaf_${Math.floor(((d.x * 7 + d.y * 13) % 4 + 4) % 4)}`, caisses: () => 'crates', tas_bois: () => 'logs', tonneaux: () => 'f_tonneau', banc: () => 'f_banc' };
    for (const d of this.world.decor) {
      const far = Math.max(...d.cases.map(([cx, cy]) => cx + cy));
      const depth = d.blocks ? (d.x + d.y + 1 + far) * 10 : (d.x + d.y) * 10 - 2; // le potager reste sous les pieds
      let img = this.prerendu ? decorImage(this, d) : null;
      if (!img && this.decor && flare[d.key]) img = this.decor.image(flare[d.key](d), d.x, d.y, depth);
      img ??= fallbackProp(this, d);
      if (!img) continue;
      img.setDepth(depth);
      this.mapObjects.push(img);
      if (d.key === 'lanterne') {
        // Position de la flamme dans le rendu Blender (« lumiere » du méta : x, y depuis le coin de la case, hauteur).
        const [lx, ly, lz] = this.prerendu ? [0.88, 0.5, 1.97] : [0.5, 0.5, 56 / 39.19];
        const p = iso(d.x + lx, d.y + ly), hy = p.y - lz * 39.19;
        const glow = this.add.image(p.x, hy, 'glow_or').setScale(0.55).setAlpha(0.8).setDepth(depth + 1).setVisible(false);
        this.mapObjects.push(glow);
        this.lamps.push({ x: p.x, y: hy, glow });
      }
    }
  }

  // Bâtiments : vus de dehors comme un bloc fermé coiffé d'un toit ; dedans, toit retiré, murs bas devant, mobilier.
  buildBuildings() {
    buildFurniture(this);
    this.buildings = new Map();
    this.renderedLore ??= new Set();
    this.glows = [];
    this.space = null;
    for (const b of this.world.buildings) {
      const outside = [], inside = [];
      const style = { ...b.colors, timber: !!b.timber, stone: !!b.stone };
      const tex = (h, door) => {
        const k = `bld_${b.id}_${h}${door ? `_${door}` : ''}`;
        const pr = this.decor?.buildingTex(b, h, door);
        if (pr) return pr;
        if (!this.textures.exists(k)) pixelBlock(this, k, { ...style, height: h / 2, windows: !b.closed && b.id !== 'forge', door, shutters: !!b.closed });
        return k;
      };
      const inner = (h) => {
        const k = `iwall_${b.id}_${h}`;
        const pr = this.decor?.innerTex(b, h);
        if (pr) return pr;
        if (!this.textures.exists(k)) pixelBlock(this, k, { top: '#2a2420', left: shadeHex(b.colors.left, 1.25), right: shadeHex(b.colors.right, 1.25), height: h / 2, stone: !!b.stone, timber: !!b.timber });
        return k;
      };
      const low = `iwall_low_${b.id}`;
      if (!this.textures.exists(low)) pixelBlock(this, low, { top: '#2a2420', left: b.colors.left, right: b.colors.right, height: 4, bricks: false });
      // Mode prérendu : vues rendues dans Blender (extérieur en bandes, intérieur d'un seul tenant) si elles existent.
      const render = this.prerendu ? buildingRender(this, b) : null;
      if (render?.ext) outside.push(...exteriorStrips(this, b, render));
      if (render?.ombre) { const sh = shadowImage(this, render); if (sh) outside.push(sh); }
      if (render?.int && !b.closed) inside.push(interiorImage(this, render));
      for (const t of b.tiles.values()) {
        const base = iso(t.x + 1, t.y + 1), depth = (t.x + t.y + 1) * 10;
        const isDoor = b.door && t.x === b.door.x && t.y === b.door.y;
        const doorFace = isDoor ? (b.tiles.has(`${t.x + 1},${t.y}`) ? 'left' : 'right') : null;
        // Vu de dehors, seules les cases du bord avant (faces visibles) comptent : le toit couvre les autres.
        if (!render?.ext && t.front) outside.push(this.add.image(base.x, base.y, tex(t.height, doorFace)).setOrigin(0.5, 1).setDepth(depth));
        if (b.closed || isDoor || !t.wall || render?.int) continue;
        // Murs hauts seulement au fond du bâtiment (bords nord et ouest) ; partout ailleurs, murs bas pour bien voir.
        const tall = !t.front && (t.y === b.y0 || t.x === b.x0);
        inside.push(this.add.image(base.x, base.y, tall ? inner(Math.min(t.height, 52)) : low).setOrigin(0.5, 1).setDepth(depth));
      }
      if (!render?.ext) for (const r of b.rects) outside.push(r.roof === 'fleche' ? this.drawSpire(r) : r.roof === 'tour' ? this.drawSpire(r, { apex: 58, cross: false, bells: false }) : this.drawRoof(r));
      for (const f of render?.int ? [] : b.furniture) {
        const base = iso(f.x + 1, f.y + 1), depth = (f.x + f.y + 1) * 10;
        const pr = this.decor?.furniture(f);
        if (pr) { inside.push(pr); continue; }
        const small = ['tonneau', 'enclume', 'cierges'].includes(f.type);
        inside.push(this.add.image(small ? iso(f.x + 0.5, f.y + 0.5).x : base.x, small ? iso(f.x + 0.5, f.y + 0.5).y + 6 : base.y, `f_${f.type}`).setOrigin(0.5, 1).setDepth(depth));
      }
      for (const o of inside) o.setVisible(false);
      const mask = render?.int ? { img: interiorMask(this, render), m: viewRect(render, 'interieur') } : null;
      for (const id of render?.meta.lore ?? []) this.renderedLore.add(id);
      // Vitraux et fenêtres du rendu qui luisent dans l'obscurité, vus de dehors : [x, y, hauteur] en cases.
      if (render?.ext) for (const [x, y, zz] of renderGlows(render)) { const p = iso(x, y); this.glows.push({ x: p.x, y: p.y - zz * 39.19 }); }
      this.buildings.set(b.id, { def: b, outside, inside, mask });
    }
    this.refreshSpace(null, true);
  }

  // Toit à deux pans en ardoise ou en tuiles, faîtage dans le sens de la plus grande longueur.
  drawRoof(r) {
    const g = this.add.graphics();
    const h = r.height, rise = Math.min(46, 14 + Math.min(r.x1 - r.x0, r.y1 - r.y0) * 7);
    const P = (x, y, up = 0) => { const p = iso(x, y); return { x: p.x, y: p.y - up }; };
    const x0 = r.x0, y0 = r.y0, x1 = r.x1 + 1, y1 = r.y1 + 1;
    const col = Phaser.Display.Color.HexStringToColor(r.roofColor ?? '#3a3e44').color;
    const dark = Phaser.Display.Color.ValueToColor(col).darken(25).color;
    const light = Phaser.Display.Color.ValueToColor(col).lighten(8).color;
    const lines = Phaser.Display.Color.ValueToColor(col).darken(40).color;
    const alongY = (y1 - y0) >= (x1 - x0);
    let faces;
    if (alongY) {
      const mx = (x0 + x1) / 2;
      const R1 = P(mx, y0, h + rise), R2 = P(mx, y1, h + rise);
      faces = [
        { pts: [P(x0, y0, h), R1, R2, P(x0, y1, h)], c: dark },          // pan ouest
        { pts: [P(x1, y0, h), R1, R2, P(x1, y1, h)], c: light },         // pan est (visible)
        { pts: [P(x0, y1, h), R2, P(x1, y1, h)], c: 0x000000, gable: true }, // pignon
      ];
      g.setDepth((r.x1 + r.y1 + 1) * 10 + 5);
    } else {
      const my = (y0 + y1) / 2;
      const R1 = P(x0, my, h + rise), R2 = P(x1, my, h + rise);
      faces = [
        { pts: [P(x0, y0, h), R1, R2, P(x1, y0, h)], c: dark },
        { pts: [P(x0, y1, h), R1, R2, P(x1, y1, h)], c: light },
        { pts: [P(x1, y0, h), R2, P(x1, y1, h)], c: 0x000000, gable: true },
      ];
      g.setDepth((r.x1 + r.y1 + 1) * 10 + 5);
    }
    for (const f of faces) {
      const c = f.gable ? Phaser.Display.Color.HexStringToColor('#3a3228').color : f.c;
      g.fillStyle(c, 1).fillPoints(f.pts, true);
      g.lineStyle(1, 0x0a0806, 0.9).strokePoints(f.pts, true);
    }
    const xs = faces.flatMap((f) => f.pts.map((q) => q.x)), ys = faces.flatMap((f) => f.pts.map((q) => q.y));
    g._bounds = new Phaser.Geom.Rectangle(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    // Rangs d'ardoises / de tuiles parallèles au faîtage.
    g.lineStyle(1, lines, 0.55);
    for (const f of faces.slice(0, 2)) {
      const [a, r1, r2, d] = f.pts;
      for (let i = 1; i < 6; i++) {
        const t = i / 6;
        g.lineBetween(a.x + (r1.x - a.x) * t, a.y + (r1.y - a.y) * t, d.x + (r2.x - d.x) * t, d.y + (r2.y - d.y) * t);
      }
    }
    return g;
  }

  // Flèche de clocher : pyramide d'ardoise surmontée d'une croix.
  drawSpire(r, { apex: apexH = 150, cross = true, bells = true } = {}) {
    const g = this.add.graphics().setDepth((r.x1 + r.y1 + 1) * 10 + 6);
    const h = r.height;
    const P = (x, y, up = 0) => { const p = iso(x, y); return { x: p.x, y: p.y - up }; };
    const x0 = r.x0, y0 = r.y0, x1 = r.x1 + 1, y1 = r.y1 + 1;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const apex = P(cx, cy, h + apexH);
    const A = P(x0, y0, h), B = P(x1, y0, h), C = P(x1, y1, h), D = P(x0, y1, h);
    g.fillStyle(0x1e2228, 1).fillPoints([A, B, apex], true);
    g.fillStyle(0x23272e, 1).fillPoints([A, D, apex], true);
    g.fillStyle(0x2a2f36, 1).fillPoints([D, C, apex], true);   // face visible gauche
    g.fillStyle(0x363c44, 1).fillPoints([C, B, apex], true);   // face visible droite (éclairée)
    g.lineStyle(1, 0x0a0806, 1).strokePoints([D, C, apex], true).strokePoints([C, B, apex], true);
    g.lineStyle(1, 0x15181c, 0.6);
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      g.lineBetween(D.x + (apex.x - D.x) * t, D.y + (apex.y - D.y) * t, C.x + (apex.x - C.x) * t, C.y + (apex.y - C.y) * t);
      g.lineBetween(C.x + (apex.x - C.x) * t, C.y + (apex.y - C.y) * t, B.x + (apex.x - B.x) * t, B.y + (apex.y - B.y) * t);
    }
    // Abat-sons (ouvertures du beffroi) sous la flèche.
    const bell = (x, y) => g.fillStyle(0x0a0806, 1).fillRect(x - 3, y - 14, 6, 12);
    const mL = P(cx, y1, h - 14), mR = P(x1, cy, h - 14);
    if (bells) { bell(mL.x - 18, mL.y + 6); bell(mR.x + 18, mR.y + 6); }
    // Croix.
    if (cross) g.fillStyle(0x8a7a5a, 1).fillRect(apex.x - 1, apex.y - 16, 3, 16).fillRect(apex.x - 6, apex.y - 12, 13, 3);
    g._bounds = new Phaser.Geom.Rectangle(D.x, apex.y - 20, B.x - D.x, C.y - apex.y + 24);
    return g;
  }

  // Change ce qui est visible quand on entre ou sort d'un bâtiment.
  refreshSpace(space, force = false) {
    if (space === this.space && !force) return;
    this.space = space;
    // Dans un intérieur rendu (Blender), seul ce bâtiment est visible : le reste serait dessiné par-dessus son image.
    const hideWorld = !!this.buildings.get(space)?.mask;
    for (const o of this.mapObjects) this.want(o, !hideWorld);
    for (const [id, bl] of this.buildings) {
      const inHere = id === space;
      for (const o of bl.outside) this.want(o, !inHere && !hideWorld);
      for (const o of bl.inside) this.want(o, inHere);
    }
    for (const l of this.lamps ?? []) this.want(l.glow, !hideWorld && this.lampsOn);
    for (const f of this.fires) for (const o of f.objs) o.setVisible(f.space === space || (space === null && f.space === null));
    for (const f of this.fires) if (f.space !== null) for (const o of f.objs) o.setVisible(f.space === space);
  }

  // Visibilité d'un objet fixe = voulue (espace, nuit…) ET dans le champ de la caméra (voir cull).
  want(o, v) { o._want = v; o.setVisible(v && o._in !== false); }

  // Les objets fixes hors du champ ne sont pas dessinés (Phaser ne les écarte pas seul) : la carte est grande.
  cull(force = false) {
    const cam = this.cameras.main, v = cam.worldView;
    if (!force && this.cullAt && Math.abs(v.x - this.cullAt.x) < 48 && Math.abs(v.y - this.cullAt.y) < 48 && v.width === this.cullAt.w) return;
    this.cullAt = { x: v.x, y: v.y, w: v.width };
    const m = 260, x0 = v.x - m, y0 = v.y - m, x1 = v.right + m, y1 = v.bottom + m;
    if (!this.statics) {
      this.statics = [...this.mapObjects];
      for (const bl of this.buildings.values()) this.statics.push(...bl.outside, ...bl.inside);
      for (const o of this.statics) {
        o._bounds ??= o.getBounds ? o.getBounds() : null;
        if (o._want === undefined) o._want = o.visible;
      }
    }
    for (const o of this.statics) {
      const b = o._bounds;
      if (!b) continue;
      const inView = b.right >= x0 && b.x <= x1 && b.bottom >= y0 && b.y <= y1;
      if (inView !== o._in) { o._in = inView; o.setVisible(inView && o._want !== false); }
    }
  }

  makeAsh() {
    // Cendres qui tombent, attachées à la caméra.
    this.ash = this.add.particles(0, 0, 'ash', {
      x: { min: 0, max: 2000 }, y: -10, lifespan: 12000, speedY: { min: 8, max: 18 }, speedX: { min: -14, max: 6 },
      scale: { min: 0.5, max: 1 }, rotate: { start: 0, end: 540 }, alpha: { start: 0.7, end: 0 }, frequency: 420, quantity: 1,
    }).setScrollFactor(0).setDepth(100000);
  }

  // ------------------------------------------------------------ état serveur
  setMyId(id, name) { this.myId = id; if (name) this.myName = name; }

  applyState(state) {
    if (!this.ready) { this.pending = state; return; }
    // Intervalle moyen entre deux états du serveur (~100 ms), pour l'interpolation des déplacements.
    const now = this.time.now;
    if (this.lastStateAt) this.stateDt = Phaser.Math.Clamp((this.stateDt ?? 100) * 0.8 + (now - this.lastStateAt) * 0.2, 50, 300);
    this.lastStateAt = now;
    const seen = new Set();
    for (const p of state.players) { seen.add(p.id); this.upsert(p.id, 'player', p); }
    for (const m of state.monsters) { seen.add(m.id); this.upsert(m.id, 'monster', m); }
    for (const l of state.loot) { seen.add(l.id); this.upsert(l.id, 'loot', l); }
    this.hour = state.hour ?? 16;
    if (state.cal) this.cal = state.cal;
    if (state.meteo) this.meteo = state.meteo;
    for (const n of state.npcs ?? []) { seen.add(n.id); this.upsert(n.id, 'npc', n); }
    for (const o of state.lore ?? []) { seen.add(o.id); this.upsert(o.id, 'lore', o); }
    for (const [id, v] of this.views) if (!seen.has(id)) { v.container.destroy(); v.bubble?.destroy(); v.ghost?.destroy(); v.ghostLabel?.destroy(); this.views.delete(id); }
    const me = state.players.find((p) => p.id === this.myId);
    if (me) {
      this.targetId = me.target ?? (this.views.has(this.targetId) ? this.targetId : null);
      const v = this.views.get(this.myId);
      if (v && !this.followed) { this.cameras.main.startFollow(v.container, true, 0.12, 0.12); this.followed = true; this.applyFollowOffset(); }
    }
  }

  // Sur téléphone, le personnage est placé un peu au-dessus du centre : plus de place pour toucher vers le bas.
  applyFollowOffset() {
    const touch = this.sys.game.device.input.touch;
    this.cameras.main.setFollowOffset(0, touch ? -(this.scale.height * 0.1) / this.cameras.main.zoom : 0);
  }

  // Obscurité : une texture plein écran sur une seconde caméra, percée par les sources de lumière.
  setupDarkness() {
    const w = this.scale.width, h = this.scale.height;
    this.darkRT = this.add.renderTexture(0, 0, w, h).setOrigin(0).setDepth(200000);
    this.cameras.main.ignore(this.darkRT);
    this.uiCam = this.cameras.add(0, 0, w, h);
    this.uiCam.ignore(this.children.list.filter((o) => o !== this.darkRT));
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, (go) => { if (go !== this.darkRT) this.uiCam.ignore(go); });
    this.lightImg = this.make.image({ key: 'light', add: false }).setOrigin(0.5);
    this.hour = 16;
  }

  drawDarkness(time) {
    const cam = this.cameras.main, z = cam.zoom, rt = this.darkRT;
    const season = SEASONS.find((x) => x.id === this.cal?.season) ?? SEASONS[2];
    const wdark = { couvert: 0.05, brume: 0.05, pluie: 0.1, orage: 0.18, neige: 0.04, cendres: 0.12 }[this.meteo?.type] ?? 0;
    const dark = this.space ? 0.35 : Math.min(0.95, skyDarkness(this.hour, season) + wdark * (this.meteo?.intensity ?? 0));
    const lit = this.weatherFx?.flashLight ?? 0; // l'éclair illumine un instant toute la scène
    rt.clear();
    if (this.space) {
      // Dedans : tout est noir sauf l'intérieur du bâtiment (même empreinte que dehors).
      rt.fill(0x000000, 1);
      const bl = this.buildings.get(this.space), b = bl.def;
      if (bl.mask) {
        // Intérieur rendu : la zone visible est exactement celle de l'image (son alpha), faiblement voilée.
        const { img, m } = bl.mask;
        img.setScale(z).setAlpha(0.8);
        rt.erase(img, (m.left - cam.worldView.x) * z, (m.top - cam.worldView.y) * z);
        return;
      }
      const sc = (x, y, up = 0) => { const p = iso(x, y); return { x: (p.x - cam.worldView.x) * z, y: (p.y - up - cam.worldView.y) * z }; };
      this.maskG ??= this.make.graphics({ add: false });
      // Intérieur éclairé à la lanterne, uniformément ; aucune lumière ne déborde dehors.
      this.maskG.clear().fillStyle(0xffffff, 0.78);
      for (const r of b.rects) {
        const wh = Math.min(r.height, 52);
        this.maskG.fillPoints([sc(r.x0, r.y0, wh), sc(r.x1 + 1, r.y0, wh), sc(r.x1 + 1, r.y0), sc(r.x1 + 1, r.y1 + 1), sc(r.x0, r.y1 + 1), sc(r.x0, r.y1 + 1, wh)], true);
      }
      rt.erase(this.maskG);
      return;
    }
    rt.fill(0x030408, dark * (1 - 0.75 * lit));
    const light = (wx, wy, radius, strength = 1) => {
      const sx = (wx - cam.worldView.x) * z, sy = (wy - cam.worldView.y) * z;
      if (sx < -radius || sy < -radius || sx > cam.width + radius || sy > cam.height + radius) return;
      this.lightImg.setScale((radius * 2 * z) / 256).setAlpha(strength);
      rt.erase(this.lightImg, sx, sy);
    };
    const flick = (seed) => 1 + Math.sin(time / 130 + seed) * 0.03 + Math.sin(time / 57 + seed * 3) * 0.02;
    const me = this.views.get(this.myId);
    if (me) light(me.container.x, me.container.y - 20, (dark > 0.7 ? 190 : 330) * flick(1), 1);
    for (const f of this.fires) if (f.space === this.space) light(f.x, f.y, f.r * flick(f.x), 0.95);
    for (const g of this.glows) light(g.x, g.y, 34 * flick(g.x), 0.55);
    if (this.lampsOn) for (const l of this.lamps) light(l.x, l.y + 20, 125 * flick(l.x), 0.9);
    for (const v of this.views.values()) {
      if (!v.container.visible) continue;
      if (v.kind === 'npc' && v.data.torch) light(v.container.x, v.container.y - 30, 130 * flick(v.x), 0.95);
      else if (v.kind === 'loot') light(v.container.x, v.container.y, 70, 0.7);
      else if (v.kind === 'lore' && !v.data.read) light(v.container.x, v.container.y - 10, 55 * flick(v.y), 0.6);
    }
  }

  upsert(id, kind, data) {
    let v = this.views.get(id);
    if (!v) {
      const c = this.add.container(0, 0);
      let sprite;
      if (kind === 'npc' || kind === 'lore') return this.createStatic(id, kind, data);
      const pr = this.prerendu ? prerenduKey(this, kind, data) : null;
      if (pr) {
        const m = prerenduMeta(pr);
        sprite = this.add.sprite(0, 0, `pr_${pr}`, 6 * 16).setOrigin(m.ox, m.oy);
        sprite.play({ key: `pr_${pr}_idle_6`, startFrame: Math.floor(Math.random() * 4) });
      } else if (kind === 'player') sprite = this.add.image(0, 0, `pc_${data.cls}`).setOrigin(0.5, 1);
      else if (kind === 'monster') sprite = this.add.image(0, 0, `mob_${data.type}`).setOrigin(0.5, 1);
      else sprite = this.add.image(0, 0, data.corpse ? 'corpse' : 'loot').setOrigin(0.5, 0.8);
      const shadow = this.add.ellipse(0, 0, 26, 10, 0x000000, pr ? 0 : 0.35); // les sprites Flare ont déjà leur ombre
      if (kind === 'loot') {
        // Halo pulsant (doré : butin, rouge : dépouille) pour repérer le butin de loin.
        const glow = this.add.image(0, -2, data.corpse ? 'glow_mort' : 'glow_or').setScale(1.3, 0.65).setAlpha(0.7);
        this.tweens.add({ targets: glow, alpha: { from: 0.45, to: 1 }, scaleX: { from: 1.1, to: 1.6 }, scaleY: { from: 0.55, to: 0.8 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: sprite, y: -4, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        c.add(glow);
      }
      c.add([shadow, sprite]);
      if (kind !== 'loot') {
        const color = kind === 'player' ? (id === this.myId ? '#e8d9a8' : '#a8c4e8') : (data.elite ? '#e07a5f' : '#c8b8a8');
        const sh = pr ? prerenduMeta(pr).height : sprite.height;
        const label = this.add.text(0, -sh - 14, '', { fontFamily: FONT_NOM, fontSize: '13px', fontStyle: '600', color, stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5);
        const bar = this.add.graphics();
        c.add([label, bar]);
        v = { container: c, sprite, label, bar, kind, x: data.x, y: data.y, h: sh, pr, dir: 6, anim: 'idle', moveT: 0 };
      } else {
        const text = data.corpse ? data.label : (data.summary || data.label);
        const label = this.add.text(0, -40, text, {
          fontFamily: FONT_NOM, fontSize: '13px', color: data.corpse ? '#ff9a8a' : '#ffe08a',
          backgroundColor: 'rgba(10,10,12,0.75)', padding: { x: 5, y: 2 },
        }).setOrigin(0.5);
        c.add(label);
        v = { container: c, sprite, kind, x: data.x, y: data.y, h: 30 };
      }
      this.views.set(id, v);
      const p = iso(data.x, data.y);
      c.setPosition(p.x, p.y);
    }
    v.data = data;
    this.retarget(v, data.x, data.y);
    if (kind === 'npc') { v.torch?.setVisible(!!data.torch); return; }
    if (kind === 'lore') { v.glow?.setVisible(!data.read); return; }
    if (v.label && kind !== 'loot') {
      v.label.setText(kind === 'player' ? `${data.name} (${data.level})` : data.name);
      v.bar.clear();
      const w = 34, ratio = Math.min(1, Math.max(0, data.hp / data.hpMax));
      v.bar.fillStyle(0x000000, 0.6).fillRect(-w / 2, -v.h - 6, w, 4);
      v.bar.fillStyle(kind === 'player' ? 0x6fae5a : 0xb13a2f).fillRect(-w / 2, -v.h - 6, w * ratio, 4);
      v.sprite.setAlpha(data.dead ? 0.25 : 1);
      v.sprite.setAngle(data.prone ? 80 : 0);
      v.sprite.setTint(data.paralyzed ? 0x8899ff : 0xffffff);
    }
  }

  createStatic(id, kind, data) {
    const c = this.add.container(0, 0);
    let v;
    if (kind === 'npc') {
      // Prérendu : sprite animé comme les joueurs (attente / marche / direction via animatePrerendu).
      // Villageois : planche choisie par le serveur (data.sprite, variante), puis la planche de base, puis la silhouette.
      let pr = this.prerendu ? prerenduKey(this, kind, data) : null;
      if (!pr && this.prerendu && data.spriteBase && data.spriteBase !== data.sprite) pr = prerenduKey(this, kind, { ...data, sprite: data.spriteBase });
      let sprite, h;
      if (pr) {
        const m = prerenduMeta(pr);
        sprite = this.add.sprite(0, 0, `pr_${pr}`, 6 * 16).setOrigin(m.ox, m.oy);
        sprite.play({ key: `pr_${pr}_idle_6`, startFrame: Math.floor(Math.random() * 4) });
        if (data.key === 'melis') sprite.setAlpha(0.82); // l'enfant n'est pas tout à fait là
        h = m.height;
      } else {
        const tk = this.textures.exists(`npc_${data.key}`) ? `npc_${data.key}` : this.lookTexture(`vlg_${data.sprite ?? data.key}`, data.look ?? { body: 0x5a4a3a, head: 0xb09078 });
        sprite = this.add.image(0, 0, tk).setOrigin(0.5, 1);
        h = sprite.height;
      }
      // Les sprites Flare ont déjà leur ombre : l'ellipse ne sert qu'aux silhouettes pixel art.
      const shadow = pr ? null : this.add.ellipse(0, 0, 24, 9, 0x000000, 0.35);
      // Les villageois anonymes portent un nom plus discret que les PNJ de l'histoire.
      const label = this.add.text(0, -h - 10, data.name, { fontFamily: FONT_NOM, fontSize: data.villager ? '12px' : '13px', fontStyle: '600', color: data.villager ? '#b4a88e' : '#e0d0a8', stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5).setAlpha(data.villager ? 0.75 : 1);
      let torch;
      if (this.prerendu && hasFeu(this)) torch = makeFeu(this, 10, -30, 0.45).setVisible(!!data.torch);
      else {
        torch = this.add.image(10, -30, 'flamme').setScale(0.55).setOrigin(0.5, 1).setVisible(!!data.torch);
        this.tweens.add({ targets: torch, scaleY: { from: 0.45, to: 0.65 }, duration: 200, yoyo: true, repeat: -1 });
      }
      c.add([shadow, sprite, torch, label].filter(Boolean));
      v = { container: c, sprite, label, torch, kind, x: data.x, y: data.y, h, pr, dir: 6, anim: 'idle', moveT: 0 };
    } else {
      const pt = this.prerendu ? propTexture(this, `lore_${data.kind}`) : null;
      const sprite = pt ? this.add.image(0, 0, pt.key).setDisplayOrigin(pt.ox, pt.oy) : this.add.image(0, 0, `lore_${data.kind}`).setOrigin(0.5, 0.85);
      // Écrit déjà dessiné dans le rendu d'un bâtiment (ex. le registre sur son lutrin) : on ne garde que la lueur.
      if (this.renderedLore?.has(data.id)) sprite.setVisible(false);
      const glow = this.add.image(0, -6, 'glow_or').setScale(0.8, 0.45).setAlpha(0.5).setVisible(!data.read);
      this.tweens.add({ targets: glow, alpha: { from: 0.2, to: 0.6 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      c.add([glow, sprite]);
      v = { container: c, sprite, glow, kind, x: data.x, y: data.y, h: 24 };
    }
    v.data = data; this.retarget(v, data.x, data.y);
    const p = iso(data.x, data.y);
    c.setPosition(p.x, p.y);
    this.views.set(id, v);
  }

  // Bulle de parole au-dessus d'un PNJ.
  showBark(id, text) {
    const v = this.views.get(id);
    if (!v) return;
    v.bubble?.destroy();
    // Au plus 2 bulles dans un rayon (en pixels écran) : l'excédent attend quelques secondes.
    const near = (w) => w !== v && w.bubble && Math.hypot(w.container.x - v.container.x, w.container.y - v.container.y) < 150;
    if ([...this.views.values()].filter(near).length >= 2) {
      if (!v.pendingBark) { v.pendingBark = true; this.time.delayedCall(2500, () => { v.pendingBark = false; if (this.views.get(id) === v) this.showBark(id, text); }); }
      return;
    }
    const b = this.add.text(v.container.x, v.container.y - v.h - 30, text, {
      fontFamily: FONT_NOM, fontSize: '14px', fontStyle: 'italic', color: '#ece4d0', align: 'center',
      backgroundColor: 'rgba(12,12,14,0.85)', padding: { x: 7, y: 4 }, wordWrap: { width: 170 },
    }).setOrigin(0.5, 1).setDepth(99998);
    v.bubble = b;
    this.time.delayedCall(Math.min(7000, 2500 + text.length * 45), () => { if (v.bubble === b) { b.destroy(); v.bubble = null; } });
  }

  // Décalage vertical d'une bulle qui en recouvre une autre, visible, plus proche du fond (affichée sous elle).
  bubbleLift(v) {
    let lift = 0;
    for (const w of this.views.values()) {
      if (w === v || !w.bubble?.visible || !v.bubble) continue;
      if (Math.abs(w.container.x - v.container.x) < 150 && Math.abs(w.container.y - v.container.y) < 40 && (w.container.y < v.container.y || (w.container.y === v.container.y && w.container.x < v.container.x))) lift = Math.max(lift, w.bubble.height + 4);
    }
    return lift;
  }

  // Polices de l'interface : si elles ne sont pas encore chargées au moment de la création des textes, on les rafraîchit.
  refreshFonts() {
    const redo = (t) => { if (t?.type === 'Text') t.setFontFamily(t.style.fontFamily); };
    for (const v of this.views.values()) { redo(v.label); redo(v.bubble); }
    for (const f of this.fires) f.objs.forEach(redo);
  }

  update(time, delta) {
    if (!!this.wantFrozen !== !!this.frozen) this.applyFrozen(!!this.wantFrozen);
    if (!this.frozen) this.weatherFx?.update(delta / 1000, this.cal, this.meteo, !!this.space);
    if (this.ash) this.ash.frequency = this.meteo?.type === 'cendres' && !this.space ? Math.max(60, 420 - 360 * this.meteo.intensity) : 420;
    const meV = this.views.get(this.myId);
    if (meV && this.buildings) this.refreshSpace(buildingAt(meV.x, meV.y));
    if (this.buildings) {
      // Lanternes allumées du soir à l'aube.
      const on = !!this.cal && this.cal.period !== 'jour';
      if (on !== this.lampsOn) { this.lampsOn = on; const hide = !!this.buildings.get(this.space)?.mask; for (const l of this.lamps) this.want(l.glow, on && !hide); }
      this.cull();
    }
    // Personnages : visibles dans le même espace que nous, et seulement près du champ de la caméra.
    const wv = this.cameras.main.worldView, vm = 200;
    for (const v of this.views.values()) {
      const c = v.container;
      const near = c.x > wv.x - vm && c.x < wv.right + vm && c.y > wv.y - vm && c.y < wv.bottom + vm + 100;
      c.setVisible(near && buildingAt(v.x, v.y) === this.space);
    }
    if (this.darkRT) this.drawDarkness(time);
    // Chaque nouvelle position serveur est rejointe à vitesse constante en un peu plus d'un intervalle d'état :
    // la marche (clic ou clavier) reste continue d'un tick à l'autre, sans à-coups.
    const dur = (this.stateDt ?? 100) * 1.15;
    for (const v of this.views.values()) {
      if (v.t0 !== undefined) {
        const u = Math.min(1, (time - v.t0) / dur);
        v.x = v.fromX + (v.tx - v.fromX) * u; v.y = v.fromY + (v.ty - v.fromY) * u;
      }
      const p = iso(v.x, v.y);
      v.container.setPosition(p.x, p.y);
      if (v.pr && !this.frozen) this.animatePrerendu(v, time);
      if (v.pr && v.torch?.visible) v.torch.setPosition(...(TORCH_HAND[v.dir] ?? TORCH_HAND[6]));
      v.container.setDepth((v.x + v.y) * 10 + (v.kind === 'loot' ? 6 : v.kind === 'lore' ? 4 : 1));
      if (v.bubble) v.bubble.setPosition(v.container.x, v.container.y - v.h - 30 - this.bubbleLift(v)).setVisible(v.container.visible);
    }
    this.updateGhosts();
    const t = this.targetId && this.views.get(this.targetId);
    this.ring.setVisible(!!t);
    if (t) this.ring.setPosition(t.container.x, t.container.y).setDepth(t.container.depth - 1);
  }

  // Silhouette à travers les bâtiments (comme dans Baldur's Gate) : si un bâtiment situé devant un joueur
  // le recouvre réellement (pixel opaque de son image), on dessine une copie translucide par-dessus.
  updateGhosts() {
    if (!this.buildings) return;
    for (const v of this.views.values()) {
      if (v.kind !== 'player' && v.kind !== 'npc') continue;
      const occluded = v.container.visible && !this.space && this.isOccluded(v);
      if (occluded && !v.ghost) {
        v.ghost = this.add.sprite(0, 0, v.sprite.texture.key, v.sprite.frame.name).setDepth(150000);
        v.ghostLabel = this.add.text(0, 0, '', { fontFamily: FONT_NOM, fontSize: '13px', fontStyle: '600', color: '#e8d9a8', stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5).setDepth(150001);
      }
      if (!v.ghost) continue;
      v.ghost.setVisible(occluded);
      v.ghostLabel.setVisible(occluded && v.kind === 'player');
      if (!occluded) continue;
      const sp = v.sprite;
      v.ghost.setTexture(sp.texture.key, sp.frame.name).setOrigin(sp.originX, sp.originY)
        .setPosition(v.container.x + sp.x, v.container.y + sp.y).setScale(sp.scaleX, sp.scaleY).setFlipX(sp.flipX)
        .setAlpha(v.id === this.myId ? 0.7 : 0.4);
      if (this.renderer.type === Phaser.WEBGL) v.ghost.setTintFill(v.id === this.myId ? 0xd8c890 : 0x9aa8c0);
      v.ghostLabel.setText(v.label?.text ?? '').setPosition(v.container.x, v.container.y - v.h - 14).setAlpha(0.8);
    }
  }

  // Plusieurs points du corps (tête, buste, jambes, côtés) : il suffit que l'un soit caché.
  isOccluded(v) {
    const cx = Math.round(v.container.x), by = Math.round(v.container.y), d = v.container.depth, h = v.h;
    const pts = [[0, 0.75], [0, 0.45], [0, 0.15], [-6, 0.45], [6, 0.45]].map(([dx, f]) => [cx + dx, by - h * f]);
    for (const bl of this.buildings.values()) {
      // Boîte englobante des images rendues du bâtiment : on écarte d'emblée ceux qui sont loin.
      if (bl.box === undefined) {
        const imgs = bl.outside.filter((o) => o.type === 'Image' && o.texture.key.startsWith('bat_') && !o.texture.key.endsWith('_ombre'));
        bl.imgs = imgs;
        bl.box = imgs.length ? imgs.reduce((r, o) => Phaser.Geom.Rectangle.Union(r, o.getBounds(), r), imgs[0].getBounds()) : null;
      }
      if (!bl.box || cx < bl.box.x - 8 || cx > bl.box.right + 8 || by < bl.box.y || by - h > bl.box.bottom) continue;
      for (const o of bl.imgs) {
        if (!o.visible || o.depth <= d) continue;
        const key = o.texture.key;
        if (!key.startsWith('bat_') || key.endsWith('_ombre')) continue;
        for (const [px, py] of pts) {
          const lx = (px - o.x) / o.scaleX, ly = (py - o.y) / o.scaleY;
          if (lx < 0 || ly < 0 || lx >= o.frame.width || ly >= o.frame.height) continue;
          if (this.textures.getPixelAlpha(Math.floor(lx), Math.floor(ly), key, o.frame.name) > 120) return true;
        }
      }
    }
    return false;
  }

  // Nouvelle position serveur d'une entité : départ d'un segment d'interpolation depuis la position affichée.
  retarget(v, x, y) {
    if (v.tx === x && v.ty === y) return;
    v.tx = x; v.ty = y;
    if (Math.hypot(x - v.x, y - v.y) > 4) { v.x = x; v.y = y; } // téléportation (réapparition) : pas de glissade
    v.fromX = v.x; v.fromY = v.y; v.t0 = this.time.now;
  }

  // Marche / attente / direction déduites de l'écart entre la position affichée et la cible serveur.
  animatePrerendu(v, time) {
    const dx = v.tx - v.x, dy = v.ty - v.y;
    if (Math.hypot(dx, dy) > 0.06) { v.moveT = time; v.dir = flareDir(dx, dy); }
    if (v.data?.dead) { v.sprite.anims.stop(); return; }
    if (v.anim === 'swing' && v.sprite.anims.isPlaying) return; // laisser finir le coup
    const want = time - v.moveT < 160 ? 'run' : 'idle';
    const key = `pr_${v.pr}_${want}_${v.dir}`;
    if (v.anim !== want || v.sprite.anims.currentAnim?.key !== key || !v.sprite.anims.isPlaying) {
      v.sprite.play(key, true);
      v.anim = want;
    }
  }

  // L'attaquant se tourne vers sa cible et joue son coup.
  playAttack(s, v) {
    if (!s?.pr || s.data?.dead) return;
    const dx = v.x - s.x, dy = v.y - s.y;
    if (dx || dy) s.dir = flareDir(dx, dy);
    s.sprite.play(`pr_${s.pr}_swing_${s.dir}`);
    s.anim = 'swing';
  }

  // ------------------------------------------------------------ entrées
  onClick(pointer) {
    if (pointer.rightButtonDown()) return;
    const wx = pointer.worldX, wy = pointer.worldY;
    // Test en coordonnées écran sur le corps des sprites (priorité : monstre > butin > joueur).
    let best = null, bestD = this.sys.game.device.input.touch ? 40 : 26;
    for (const [id, v] of this.views) {
      if (id === this.myId) continue;
      const d = Math.hypot(wx - v.container.x, wy - (v.container.y - v.h / 2));
      const prio = v.kind === 'monster' ? 0 : v.kind === 'npc' ? 1 : v.kind === 'loot' ? 2 : v.kind === 'lore' ? 3 : 8;
      if (d + prio < bestD) { best = [id, v]; bestD = d + prio; }
    }
    if (best) {
      const [id, v] = best;
      if (v.kind === 'monster') { this.targetId = id; return this.cb.onClickMonster(id); }
      if (v.kind === 'loot') return this.cb.onClickLoot(id);
      if (v.kind === 'npc') return this.cb.onClickNpc(id);
      if (v.kind === 'lore') return this.cb.onClickLore(id);
      if (v.kind === 'player') return this.cb.onClickPlayer(id);
    }
    this.targetId = null;
    const t = unIso(wx, wy);
    this.cb.onClickGround(t.x, t.y);
    this.pulse(wx, wy);
  }

  clearTarget() { this.targetId = null; }

  // Pause tactique : sprites, flammes, lueurs (tweens) et particules (pluie, cendres) se figent ;
  // les nouveaux effets créés pendant la pause (repère de clic) restent figés jusqu'à la reprise.
  setFrozen(on) { this.wantFrozen = on; }
  applyFrozen(on) {
    this.frozen = on;
    const k = on ? 0 : 1;
    this.anims.globalTimeScale = k;
    this.tweens.timeScale = k;
    for (const o of this.children.list) if (o.type === 'ParticleEmitter') o.timeScale = k;
  }

  pulse(x, y) {
    const e = this.add.ellipse(x, y, 30, 15).setStrokeStyle(1.5, 0xc9a45c).setDepth(5);
    this.tweens.add({ targets: e, scale: 0.2, alpha: 0, duration: 400, onComplete: () => e.destroy() });
  }

  showFx({ kind, src, dst, amount }) {
    if (!this.ready) return;
    const v = this.views.get(dst);
    if (!v) return;
    const s = this.views.get(src);
    if (s && s !== v && kind !== 'heal') this.playAttack(s, v);
    if (s && s !== v && s.kind === 'player' && kind !== 'heal') {
      // Petite traînée entre l'attaquant et la cible.
      const line = this.add.line(0, 0, s.container.x, s.container.y - s.h / 2, v.container.x, v.container.y - v.h / 2, 0xc9a45c, 0.5).setOrigin(0).setDepth(99990);
      this.tweens.add({ targets: line, alpha: 0, duration: 250, onComplete: () => line.destroy() });
    }
    const text = kind === 'miss' ? 'raté' : kind === 'heal' ? `+${amount}` : `${amount}`;
    const color = kind === 'miss' ? '#9a9a9a' : kind === 'heal' ? '#7fdf6a' : kind === 'crit' ? '#ffb347' : (v.kind === 'player' ? '#ff6b5b' : '#ffffff');
    const t = this.add.text(v.container.x + (Math.random() * 16 - 8), v.container.y - v.h - 10, text, {
      fontFamily: 'Georgia', fontSize: kind === 'crit' ? '20px' : '15px', color, stroke: '#000', strokeThickness: 3, fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(99999);
    this.tweens.add({ targets: t, y: t.y - 34, alpha: 0, duration: 1000, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
    if (kind !== 'miss' && kind !== 'heal') {
      v.sprite.setTintFill(0xffffff);
      this.time.delayedCall(80, () => v.sprite.clearTint());
    }
  }
}

export function startGame(parent, callbacks) {
  const scene = new WorldScene(callbacks);
  new Phaser.Game({
    type: new URLSearchParams(location.search).has('canvas') ? Phaser.CANVAS : Phaser.AUTO, parent, backgroundColor: '#0b0d10',
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    scene, render: { antialias: true }, disableContextMenu: true,
  });
  if (new URLSearchParams(location.search).has('debug')) window.__scene = scene;
  return scene;
}
