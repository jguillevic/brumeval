// Rendu isométrique avec Phaser 3. Le client n'a aucune autorité : il affiche
// l'état envoyé par le serveur et transmet les clics.
import Phaser from 'phaser';
import { sceneCursor } from './curseurs.js';
import { MAIN_MAP, buildWorld, T } from '../shared/map.js';
import { MONSTERS } from '../shared/monsters.js';
import { CONDITIONS } from '../shared/rules.js';
import { NPCS } from '../shared/lore.js';
import { SEASONS, skyDarkness } from '../shared/calendar.js';
import { WeatherFx } from './weather-fx.js';
import { FogLayer } from './brouillard-scene.js';

// Écran tactile (classe posée par main.js) : bulles et chiffres plus compacts et plus brefs, pour ne pas masquer les ennemis.
const touchUi = () => document.body.classList.contains('touch');

// Polices de l'interface (chargées par la page) : noms en EB Garamond, lieux en Cinzel.
const FONT_NOM = '"EB Garamond", Garamond, Georgia, serif';
// Teinte d'une entité selon son état : paralysé, puis le premier état actif (CONDITIONS), sinon sa teinte propre.
const PENDU_TINT = 0xa8b0a0; // le pendu emprunte la planche du Levé : plus gris, plus pâle
function stateTint(data) {
  if (data?.paralyzed) return 0x8899ff;
  const first = data?.etats?.find((id) => !CONDITIONS[id]?.bienfait); // une chandelle ou une lame affûtée ne teintent pas
  if (first && CONDITIONS[first]) return CONDITIONS[first].color;
  return MONSTERS[data?.type]?.floating ? PENDU_TINT : 0xffffff;
}
const FONT_LIEU = 'Cinzel, "Times New Roman", Georgia, serif';
import { makeFeu } from './prerendu-feu.js';
import { createPrerenduAnims, removePrerenduAnims, prerenduKey, prerenduMeta, flareDir } from './prerendu.js';
import { PrerenduDecor } from './prerendu-decor.js';
import { declared, ensureTexture, forget, hasFailed, heldImages, release, request } from './textures.js';
import { ZONE, ENTER_MARGIN, LEAVE_MARGIN, TALL, indexWorld, planZones, zoneBox, zonesNear } from './zones.js';
import { BASE_KEYS as BASE_TEXTURES, frugal } from './preload.js';
import { buildingKeys, buildingRender, opacityMask, forgetMask, exteriorStrips, interiorImage, interiorMask, propTexture, shadowImage, viewRect, renderGlows, decorImage } from './prerendu-batiments.js';

// Couleur du contour des éléments interactifs, par type de vue.
const HIGHLIGHT = { monster: 0xe0503c, npc: 0xf0dca0, loot: 0xffd060, lore: 0xa8d4ff, player: 0x8fbce8, door: 0xf0c060 };
// Ouverture des portes dans les rendus (voir doorQuad) ; l'église a un grand portail, le mausolée une porte en ogive
// posée sur son socle (tools/blender/mausolee.py : baie de 0,8 case, 0,24 de socle, sommet de l'arc à 1,9 unité).
const DOOR_SHAPE = {
  defaut: { w0: 0.08, w1: 0.92, h: 66, lift: 0 },
  eglise: { w0: 0.05, w1: 1.5, h: 98, lift: 6 },
  mausolee_glas: { w0: 0.1, w1: 0.9, h: 66, lift: 9 },
  crypte_sortie: { w0: 0.15, w1: 0.85, h: 44, lift: 0 }, // baie de l'escalier (tools/blender/crypte.py, escalier)
};
const TW = 64, TH = 32;
// Obscurité : recalculée au plus toutes les DARK_PERIOD ms dehors ; texture plus grande que l'écran de DARK_MARGIN px
// de chaque côté, décalée du défilement de la caméra entre deux calculs (voir drawDarkness).
const DARK_PERIOD = 33, DARK_MARGIN = 24;
// Sous terre : obscurité de fond et rayon (pixels) de la lumière que porte le personnage.
const UNDERGROUND_DARK = 0.95, UNDERGROUND_TORCH = 210;
const AREA_DEPTH = 200010; // aperçu et effet des sorts de zone : au-dessus de l’obscurité (200000), comme un repère de visée
const FAR = 26; // au-delà (en cases), une entité n'a pas de vue : elle est hors de l'écran
const FAR_PREFETCH = 42; // jusque-là (en cases), la planche d'une entité lointaine est déjà téléchargée et décodée
// Délai avant de libérer une texture devenue inutile (ms) : un villageois qui sort de l'écran et revient, ou un bâtiment
// au bord de la vue, ne repassent pas par un nouveau téléversement (une vingtaine de ms, soit une saccade).
const HOLD_SHEET = 45000, HOLD_BUILDING = 15000;
// Plafond des textures libérables (bâtiments, planches) sur téléphone, en octets (voir collectTextures) ; sans plafond
// sur ordinateur.
const TEX_BUDGET = { touch: 96 * 2 ** 20, frugal: 48 * 2 ** 20 };
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });
const unIso = (sx, sy) => ({ x: (sx / (TW / 2) + sy / (TH / 2)) / 2, y: (sy / (TH / 2) - sx / (TW / 2)) / 2 });
// Points de test des silhouettes (tableau réutilisé à chaque appel).
const OCC_DX = [0, 0, 0, -6, 6], OCC_F = [0.75, 0.45, 0.15, 0.45, 0.45];
const OCC_PTS = OCC_DX.map(() => [0, 0]);
// Prérendu : main libre de Hugues (pied de la flamme de sa torche) selon la direction Flare 0..7.
const TORCH_HAND = [[11, -33], [-13, -35], [-9, -31], [1, -31], [-12, -31], [13, -32], [9, -33], [1, -31]];

// Types de case qui ont leur propre sol (les autres prennent celui de leur voisinage, voir buildZone).
const GROUND = new Set([T.GRASS, T.PATH, T.WATER, T.FLOOR, T.DEAD, T.DIRT, T.BFLOOR]);
// Obscurité selon l'heure (0 = clair, 1 = noir) : même en plein jour, la cendre voile le ciel.
const darknessAt = (h) => {
  if (h >= 8 && h < 17) return 0.5;
  if (h >= 17 && h < 20) return 0.5 + ((h - 17) / 3) * 0.4;
  if (h >= 5 && h < 8) return 0.9 - ((h - 5) / 3) * 0.4;
  return 0.9;
};
const CLASS_COLORS = { guerrier: 0x9a3b32, magicien: 0x3d4f9a, clerc: 0xc9b46a };
// Butin : petit coffre dessiné pixel par pixel (une lettre = un pixel, agrandi ×2 sans lissage).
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
const COFFRE_PAL = { k: '#120e0c', b: '#6a4a2e', B: '#3e2a1a', y: '#c9a45c', F: '#ffd060' };

// Noms, barres de vie et états des personnages : au-dessus du décor et de l’obscurité (200000), sous la météo à l’écran
// (voir plate, updatePlates).
const PLATE_DEPTH = 200005;

class WorldScene extends Phaser.Scene {
  constructor(callbacks) {
    super('world');
    this.cb = callbacks;
    // Carte affichée (shared/map.js, MAPS) : le monde ouvert au départ ; changeMap() en change, sans recharger la page.
    this.mapId = MAIN_MAP;
    this.world = buildWorld(MAIN_MAP);
    this.views = new Map(); // id -> vue (joueurs, monstres, butin)
    this.myId = null;
    this.targetId = null;
  }

  // Planches et décor prérendus (Flare, Blender) : chargés hors de Phaser (textures.js), dès l'écran titre ;
  // les petites textures d'appoint sont générées dans create().
  create() {
    try {
      Promise.all(['600 13px "EB Garamond"', 'italic 14px "EB Garamond"', '600 11px "Cinzel"'].map((f) => document.fonts.load(f)))
        .then(() => document.fonts.ready).then(() => this.refreshFonts()).catch(() => {});
    } catch { /* pas de document.fonts */ }
    this.makeTextures();
    this.texBudget = frugal() ? TEX_BUDGET.frugal : this.sys.game.device.input.touch ? TEX_BUDGET.touch : 0;
    for (const k of BASE_TEXTURES) ensureTexture(this, k, 0); // chargées avant l'entrée en jeu (voir preload.js)
    this.decor = new PrerenduDecor(this);
    this.setupWorld();
    this.cameras.main.setBackgroundColor('#0b0d10');
    // Zoom 1 et positions entières : les rendus gardent leur netteté d'origine.
    this.cameras.main.setZoom(1);
    this.cameras.main.roundPixels = true;
    const dbg = new URLSearchParams(location.search);
    if (this.renderer.type === Phaser.WEBGL && !dbg.has('novfx')) this.cameras.main.postFX.addVignette(0.5, 0.5, 0.85, 0.45);
    if (!dbg.has('noash')) this.makeAsh();
    this.ring = this.add.ellipse(0, 0, 44, 22).setStrokeStyle(2, 0xc9a45c).setVisible(false).setDepth(1);
    this.makeDestMark();
    this.input.on('pointerdown', (p) => this.onClick(p));
    // Survol à la souris : contour de l'élément sous le pointeur (pas sur écran tactile, où le doigt glisse).
    if (!this.sys.game.device.input.touch) this.input.on('pointermove', (p) => this.onHover(p));
    this.setupDarkness();
    this.weatherFx = new WeatherFx(this, this.world, this.uiCam);
    this.scale.on('resize', () => {
      const w = this.scale.width, h = this.scale.height;
      this.cameras.main.setSize(w, h);
      this.uiCam.setSize(w, h);
      // Rotation, barre d'adresse qui glisse : une rafale d'évènements. L'obscurité (deux textures plein écran) est
      // recréée au premier, puis une seule fois quand la taille est stable (150 ms sans changement).
      const settle = () => {
        if (!this.sys.game) return; // jeu détruit entre-temps
        this.makeDarkness();
        // Pendant un dialogue, la fenêtre change de taille avec l'écran : on recalcule la place de celui qui parle.
        if (this.followed) this.focusOn(this.focusId); else this.applyFollowOffset();
      };
      if (!this.resizeTimer) settle();
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => { this.resizeTimer = null; settle(); }, 150);
    });
    // Idem quand la fenêtre de dialogue s'ouvre, se ferme ou change de hauteur (texte, portrait, polices chargées).
    const dlg = document.getElementById('dialogue');
    if (dlg && window.ResizeObserver) new ResizeObserver(() => { if (this.followed) this.focusOn(this.focusId); }).observe(dlg);
    this.ready = true;
    if (this.fogData) this.setFog(this.fogData.fog, this.fogData.opts);
    if (this.pending) this.applyState(this.pending);
  }

  // Brouillard de guerre (solo seulement, client/brouillard-scene.js) : fog = createFog/decodeFog (shared/brouillard.js).
  setFog(fog, opts = {}) {
    this.fogData = { fog, opts };
    if (!this.ready) return;
    this.fogLayer?.destroy();
    this.fogLayer = new FogLayer(this, fog, opts);
  }

  // ------------------------------------------------------------ textures générées
  // Textures d'appoint (écrits, butin, lumières, cendre) : tout le reste vient des rendus.
  makeTextures() {
    const g = this.add.graphics();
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
    // Petite caisse clouée (la crypte du Glas), en attendant son rendu.
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(16, 24, 28, 8);
    g.fillStyle(0x5a4630).fillRect(5, 10, 22, 13).fillStyle(0x6e5638).fillRect(4, 7, 24, 5);
    g.fillStyle(0x9a9aa0).fillRect(7, 8, 2, 2).fillRect(23, 8, 2, 2);
    g.lineStyle(1, 0x2a1e12).strokeRect(5, 10, 22, 13);
    g.generateTexture('lore_caisse', 32, 28);
    // Éclat d'Ossanne : un morceau de la cloche fêlée posé à terre.
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(16, 20, 26, 8);
    g.fillStyle(0x7a5a2a).fillPoints([{ x: 5, y: 17 }, { x: 13, y: 6 }, { x: 26, y: 9 }, { x: 24, y: 19 }, { x: 12, y: 22 }], true);
    g.fillStyle(0xc9a050).fillPoints([{ x: 9, y: 15 }, { x: 13, y: 9 }, { x: 22, y: 11 }], true);
    g.lineStyle(1, 0x3a2a10).lineBetween(14, 13, 20, 17);
    g.generateTexture('lore_cloche', 32, 26);
    // Passage vers une autre carte : une dalle sombre, trois marches qui descendent (losange d'une case).
    g.clear();
    g.fillStyle(0x16120e).fillPoints([{ x: 32, y: 0 }, { x: 64, y: 16 }, { x: 32, y: 32 }, { x: 0, y: 16 }], true);
    g.lineStyle(2, 0x4a4038, 0.9);
    for (const k of [0.3, 0.5, 0.7]) g.lineBetween(32 * k, 16 + 16 * k, 32 + 32 * k, 16 * k);
    g.lineStyle(1, 0x6a5e50, 0.8).strokePoints([{ x: 32, y: 0 }, { x: 64, y: 16 }, { x: 32, y: 32 }, { x: 0, y: 16 }], true);
    g.generateTexture('passage', 64, 32);
    // Lumière : dégradé radial blanc (sert à percer l'obscurité).
    {
      const tex = this.textures.createCanvas('light', 256, 256);
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.75)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 256);
      tex.refresh();
    }

    // Butin : coffre. Dépouille : sac et crâne.
    {
      const tex = this.textures.createCanvas('loot', COFFRE[0].length * 2, COFFRE.length * 2);
      const ctx = tex.getContext();
      COFFRE.forEach((row, y) => [...row].forEach((ch, x) => {
        if (COFFRE_PAL[ch]) { ctx.fillStyle = COFFRE_PAL[ch]; ctx.fillRect(x * 2, y * 2, 2, 2); }
      }));
      tex.refresh();
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    g.clear();
    g.fillStyle(0x4a3a2e).fillEllipse(20, 22, 34, 16);
    g.fillStyle(0x5e4a3a).fillEllipse(20, 18, 26, 12);
    g.fillStyle(0xe8e0c8).fillCircle(10, 14, 6);
    g.fillStyle(0x1a1a1a).fillCircle(8, 13, 1.6).fillCircle(12, 13, 1.6);
    g.generateTexture('corpse', 40, 32);
    // Tas posé au sol (dépôt depuis le sac) : un baluchon de toile et un bout de bois, sans éclat, à peine plus
    // grand qu'une case ; seuls le contour et le curseur au survol le signalent.
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(14, 19, 26, 8);
    g.fillStyle(0x5a4a36).fillRect(3, 14, 18, 3);
    g.fillStyle(0x7a6a52).fillEllipse(15, 14, 18, 11);
    g.fillStyle(0x8e7c60).fillEllipse(13, 12, 11, 6);
    g.fillStyle(0x4a3c2c).fillTriangle(15, 8, 12, 4, 18, 5);
    g.lineStyle(1, 0x3a2e22, 1).lineBetween(10, 10, 20, 11);
    g.generateTexture('tas', 28, 22);
    // Halos en dégradé radial, déjà colorés (la teinte n'existe pas en mode Canvas).
    for (const [key, rgb] of [['glow_or', '255,200,80'], ['glow_mort', '220,60,50'], ['glow_froid', '170,195,235']]) {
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

  // Silhouette simple d'après un « look » : repli pour un personnage dont la planche prérendue manque.
  lookTexture(key, L) {
    if (this.textures.exists(key)) return key;
    const g = this.make.graphics({ add: false });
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
    g.destroy();
    return key;
  }

  // ------------------------------------------------------------ zones
  // Le monde est découpé en zones de ZONE × ZONE cases (client/zones.js). Seules les zones proches de la caméra
  // existent dans Phaser (sol, arbres, remparts, décor) ; les bâtiments existent tant qu'une de leurs zones existe,
  // et leurs textures se chargent à l'approche puis sont libérées quand on s'éloigne.
  setupWorld() {
    this.zoneIndex = indexWorld(this.world, ZONE);
    this.zones = new Map();     // clé -> { objs, lamps }
    this.zoneQueue = [];        // zones à construire, les plus proches d'abord
    this.statics = new Set();   // objets fixes vivants (pour le tri hors champ, voir cull)
    this.lamps = [];
    this.glows = [];
    this.space = null;
    this.buildings = new Map();
    this.renderedLore = new Set();
    for (const b of this.world.buildings) {
      const r = buildingRender(this, b, true);
      for (const id of r?.meta.lore ?? []) this.renderedLore.add(id);
      this.buildings.set(b.id, { def: b, keys: buildingKeys(b), zones: this.zoneIndex.buildingZones.get(b.id) ?? [],
        outside: [], inside: [], mask: null, glows: [], built: false, insideBuilt: false, hasInt: !!(r?.int && !b.closed) });
    }
    // Feux permanents (une poignée) : créés une fois. Chaque feu appartient à un espace (dehors = null, ou un bâtiment).
    this.fires = [];
    const fire = (tx, ty, r, label, z = 0, scale = 1, opts = {}) => {
      const p = iso(tx, ty);
      const space = this.world.buildingAt(tx, ty);
      // Bâtiment rendu dans Blender : la flamme se pose à la hauteur indiquée par le rendu (ex. la coupe de l'autel).
      const fz = space ? buildingRender(this, this.world.buildings.find((b) => b.id === space), true)?.meta.flammes?.[label] : undefined;
      if (fz !== undefined) z = fz * 39.19;
      let f;
      // Brasero rendu dans Blender : la vasque d'abord, la flamme posée sur les braises.
      const bras = opts.brasero ? propTexture(this, 'brasero') : null;
      const extra = [];
      if (bras) { extra.push(this.add.image(p.x, p.y, bras.key, bras.frame).setDisplayOrigin(bras.ox, bras.oy).setDepth((tx + ty) * 10 + 11)); z += 0.72 * 39.19; }
      if (opts.lumiere) f = this.add.zone(p.x, p.y, 1, 1); // simple source de lumière (la lanterne est dans le rendu)
      // Jour froid d'un soupirail (crypte) : une flaque bleutée au sol, sous les personnages.
      if (opts.froid) extra.push(this.add.image(p.x, p.y + 4, 'glow_froid').setScale(r / 40, r / 80).setAlpha(0.32).setDepth(-900));
      else f = makeFeu(this, p.x, p.y - z, scale).setDepth((tx + ty) * 10 + 12);
      const objs = [f, ...extra];
      if (label) objs.push(this.add.text(p.x, p.y - 44 - z, label, { fontFamily: FONT_LIEU, fontSize: '11px', fontStyle: '600', color: '#d6b46a', stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5).setDepth(99999).setAlpha(0.75));
      this.fires.push({ x: p.x, y: p.y - 12 - z, r, space, objs });
    };
    for (const f of this.world.fires) fire(f.x, f.y, f.r, f.label ?? null, f.z ?? 0, f.s ?? 1, f);
    // Passages vers une autre carte (escalier, trappe) : une dalle sombre au sol, cliquable comme une porte.
    // look 'porte' : la porte d'un bâtiment (le mausolée du Glas) ; pas de dalle, on clique la porte dessinée sur le mur.
    // Un passage fermé au public (ps.gate) reste caché tant que le serveur n'en a pas ouvert l'accès (setAcces).
    this.passages = (this.world.passages ?? []).map((ps) => {
      // Porte d'un bâtiment : visée, contour et curseur « porte » comme une porte de bâtiment ouvert (doorQuad), même
      // quand le passage est fermé au public : le serveur répond alors que la porte est scellée (ps.ferme).
      // look 'baie' : une baie dans un mur rendu (l'escalier de la crypte), visée de la même façon (DOOR_SHAPE[ps.id]).
      const b = ps.look === 'porte' ? this.world.buildings.find((x) => x.door?.x === ps.x && x.door?.y === ps.y) : null;
      const porte = ps.look === 'porte' || ps.look === 'baie' ? { id: b?.id ?? ps.id, door: { x: ps.x, y: ps.y }, entry: ps.entry } : null;
      const c = iso(ps.x + 0.5, ps.y + 0.5);
      const img = this.add.image(c.x, c.y, 'passage').setDepth((ps.x + ps.y) * 10 + 1).setAlpha(porte ? 0 : 1)
        .setVisible(!ps.gate || !!this.acces?.has(ps.gate));
      return { def: ps, img, mark: null, porte };
    });
    // Grilles (world.gates) : barreaux dessinés sur leurs cases, fermés ou levés selon notre personnage (setAcces).
    this.gateViews = (this.world.gates ?? []).map((g) => ({ def: g, gfx: this.add.graphics(), img: null, mark: null, open: null }));
    this.drawGates();
    this.refreshSpace(null, true);
  }

  // Changement de carte (message « map » du serveur, ou premier état reçu sur une autre carte) : tout le décor de
  // l'ancienne carte est démonté (zones, bâtiments, feux, passages, vues), puis la nouvelle est construite autour du
  // personnage, comme au chargement. Les textures inutiles partent ensuite d'elles-mêmes (collectTextures).
  changeMap(id) {
    if (id === this.mapId) return false;
    this.mapId = id;
    this.world = buildWorld(id);
    if (!this.ready) return true; // create() construira directement la bonne carte
    for (const k of [...this.zones.keys()]) this.dropZone(k);
    this.zoneQueue = [];
    for (const bl of this.buildings.values()) { this.dropBuilding(bl); this.dropInside(bl); }
    for (const f of this.fires) for (const o of f.objs) o.destroy();
    for (const ps of this.passages ?? []) { ps.img.destroy(); ps.mark?.destroy(); }
    for (const gv of this.gateViews ?? []) { gv.gfx.destroy(); gv.img?.destroy(); gv.mark?.destroy(); }
    for (const g of this.doorMarks?.values() ?? []) g.destroy();
    this.doorMarks = null;
    for (const [vid, v] of [...this.views]) this.dropView(vid, v);
    this.cameras.main.stopFollow();
    this.followed = false; this.zonesAt = null; this.hoverId = null; this.targetId = null;
    this.setupWorld();
    if (this.weatherFx) this.weatherFx.world = this.world;
    this.cameras.main.fadeIn(450, 0, 0, 0);
    return true;
  }

  // Accès ouverts par la partie (state.me.acces) et grilles ouvertes par notre personnage (state.me.grilles).
  setAcces(acces = [], grilles = []) {
    const key = `${acces.join(',')}|${grilles.join(',')}`;
    if (key === this.accesKey) return;
    this.accesKey = key;
    this.acces = new Set(acces);
    this.grilles = new Set(grilles);
    for (const ps of this.passages ?? []) if (ps.def.gate) ps.img.setVisible(this.acces.has(ps.def.gate));
    this.drawGates();
  }

  // Barreaux de chaque grille, sur la ligne de ses cases : fermée, ils touchent le sol ; ouverte, ils sont levés.
  drawGates() {
    for (const gv of this.gateViews ?? []) {
      const open = !!this.grilles?.has(gv.def.id);
      if (gv.open === open) continue;
      gv.open = open;
      const cs = gv.def.cells, xs = cs.map(([x]) => x), ys = cs.map(([, y]) => y);
      const vertical = new Set(xs).size === 1; // grille le long d'une colonne (sinon d'une rangée)
      const a = vertical ? { x: xs[0] + 0.5, y: Math.min(...ys) } : { x: Math.min(...xs), y: ys[0] + 0.5 };
      const b = vertical ? { x: xs[0] + 0.5, y: Math.max(...ys) + 1 } : { x: Math.max(...xs) + 1, y: ys[0] + 0.5 };
      const g = gv.gfx.clear().setDepth((b.x + b.y) * 10 + 5);
      // Grille rendue (crypte_grille, crypte_grille_levee : deux cases le long d'une colonne, ancrée sur la première).
      const pt = vertical && cs.length === 2 && propTexture(this, open ? 'crypte_grille_levee' : 'crypte_grille');
      gv.img?.destroy(); gv.img = null;
      if (pt) {
        const c = iso(xs[0] + 0.5, Math.min(...ys) + 0.5);
        gv.img = this.add.image(c.x, c.y, pt.key, pt.frame).setDisplayOrigin(pt.ox, pt.oy).setDepth((b.x + b.y) * 10 + 5);
        continue;
      }
      const lift = open ? 34 : 0, h = 46;
      const n = cs.length * 5;
      for (let i = 0; i <= n; i++) {
        const p = iso(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
        g.lineStyle(2.5, 0x1a1b1e, 1).lineBetween(p.x, p.y - lift, p.x, p.y - h);
        g.lineStyle(1, 0x8a8e96, 0.9).lineBetween(p.x - 0.5, p.y - lift, p.x - 0.5, p.y - h);
      }
      const pa = iso(a.x, a.y), pb = iso(b.x, b.y);
      for (const k of open ? [h] : [h, h * 0.55, 6]) g.lineStyle(3, 0x3a3c42, 1).lineBetween(pa.x, pa.y - k, pb.x, pb.y - k);
    }
  }

  // Centre (écran) d'une grille, pour la viser au clic.
  gateCenter(g) {
    const n = g.cells.length;
    return iso(g.cells.reduce((s, [x]) => s + x + 0.5, 0) / n, g.cells.reduce((s, [, y]) => s + y + 0.5, 0) / n);
  }

  // Sous terre ou dans un bâtiment : ni pluie, ni cendre qui tombe.
  sheltered() { return !!this.space || !!this.world.underground; }

  // Visibilité voulue d'un objet du décor extérieur (masqué dans un intérieur rendu, qui couvre tout).
  hideWorld() { return !!this.buildings.get(this.space)?.mask; }

  addStatic(o, want) {
    o._bounds = o.getBounds ? o.getBounds() : null;
    o._in = undefined;
    this.statics.add(o);
    this.want(o, want);
    this.cullOne(o);
  }
  dropStatics(list) { for (const o of list) { this.statics.delete(o); o.destroy(); } }

  // Construit une zone : sol (une texture de rendu), objets des cases (arbres, tombes, remparts, puits), décor.
  buildZone(key) {
    const [zx, zy] = key.split(',').map(Number);
    const { W, tiles } = this.world, C = ZONE;
    const z = { objs: [], lamps: [] };
    const ox = (zx * C - zy * C - C) * (TW / 2), oy = (zx * C + zy * C) * (TH / 2);
    const rt = this.add.renderTexture(ox, oy, C * TW, C * TH).setOrigin(0).setDepth(-1000);
    z.rt = rt; z.zx = zx; z.zy = zy;
    this.paintGround(z);
    const n0 = this.children.list.length;
    for (let y = zy * C; y < Math.min(this.world.H, zy * C + C); y++) for (let x = zx * C; x < Math.min(W, zx * C + C); x++) {
      // Objets en hauteur (arbres, tombes, murs, puits) : sprites séparés pour le tri de profondeur.
      this.decor.placeObject(tiles[y * W + x], x, y);
    }
    z.objs.push(rt, ...this.children.list.slice(n0));
    // Objets de décor du bourg : rendu Blender s'il existe, sinon l'atlas Flare (des caisses pour un objet inconnu).
    // Profondeur : celle de la case de l'objet la plus proche du spectateur (comme les objets de la carte).
    const flare = { arbre_village: (d) => `tree_leaf_${Math.floor(((d.x * 7 + d.y * 13) % 4 + 4) % 4)}`, caisses: () => 'crates', tas_bois: () => 'logs', tonneaux: () => 'f_tonneau', banc: () => 'f_banc' };
    for (const i of this.zoneIndex.get(key).decor) {
      const d = this.world.decor[i];
      const far = Math.max(...d.cases.map(([cx, cy]) => cx + cy));
      const depth = d.blocks ? (d.x + d.y + 1 + far) * 10 : (d.x + d.y) * 10 - 2; // le potager reste sous les pieds
      const img = decorImage(this, d) ?? this.decor.image(flare[d.key]?.(d) ?? 'crates', d.x, d.y, depth);
      img.setDepth(depth);
      z.objs.push(img);
      if (d.key === 'lanterne') {
        // Position de la flamme dans le rendu Blender (« lumiere » du méta : x, y depuis le coin de la case, hauteur).
        const [lx, ly, lz] = [0.88, 0.5, 1.97];
        const p = iso(d.x + lx, d.y + ly), hy = p.y - lz * 39.19;
        const glow = this.add.image(p.x, hy, 'glow_or').setScale(0.55).setAlpha(0.8).setDepth(depth + 1);
        z.lamps.push({ x: p.x, y: hy, glow });
      }
    }
    const hide = this.hideWorld();
    for (const o of z.objs) this.addStatic(o, !hide);
    for (const l of z.lamps) this.addStatic(l.glow, !hide && !!this.lampsOn);
    this.zones.set(key, z);
    this.lightsDirty = true;
  }

  // Sol d'une zone, peint dans sa texture de rendu, avec la teinte de saison par-dessus (le losange de la zone).
  paintGround(z) {
    const { W, H, tiles } = this.world, C = ZONE, rt = z.rt, ox = rt.x, oy = rt.y;
    const x0 = z.zx * C, y0 = z.zy * C, x1 = Math.min(W, x0 + C), y1 = Math.min(H, y0 + C);
    rt.clear();
    rt.beginDraw();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      let t = tiles[y * W + x];
      if (t === T.PROP) t = this.world.propGround.get(y * W + x) ?? T.FLOOR; // objet de décor : dessiné à part
      const groundType = GROUND.has(t) ? t : (t === T.GRAVE ? T.DEAD : t === T.TREE ? T.GRASS : (t === T.BWALL || t === T.DOOR || t === T.FURN) ? T.BFLOOR
        : t === T.WALL && !this.world.inSafeZone(x, y) ? this.decor.wallGround(x) : T.FLOOR);
      const p = iso(x, y);
      const [gk, gf, fx, fy] = this.decor.groundFrame(groundType, x, y);
      // Cadre avec point au sol (sols rendus de la crypte) : posé au centre de la case.
      if (fx !== undefined) rt.batchDrawFrame(gk, gf, p.x - fx - ox, p.y + TH / 2 - fy - oy);
      else rt.batchDrawFrame(gk, gf, p.x - TW / 2 - ox, p.y - oy);
    }
    const tint = this.weatherFx?.groundTint;
    if (tint) {
      this.tintG ??= this.make.graphics({ add: false });
      const pt = (x, y) => { const p = iso(x, y); return { x: p.x - ox, y: p.y - oy }; };
      this.tintG.clear().fillStyle(tint.color, tint.alpha).fillPoints([pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)], true);
      rt.batchDraw(this.tintG, 0, 0);
    }
    rt.endDraw();
    z.tint = tint;
  }

  dropZone(key) {
    const z = this.zones.get(key);
    if (!z) return;
    this.dropStatics(z.objs);
    this.dropStatics(z.lamps.map((l) => l.glow));
    this.zones.delete(key);
    this.lightsDirty = true;
  }

  // Textures d'un bâtiment : 'ok' (dans Phaser), 'wait' (chargement demandé) ou 'fail' (introuvable : rendu de repli).
  texState(key, priority) {
    if (!key) return 'ok';
    if (ensureTexture(this, key, priority)) return 'ok';
    return hasFailed(key) ? 'fail' : 'wait';
  }

  // Bâtiment dont une zone existe : construit dès que ses textures sont là.
  tryBuilding(bl, priority) {
    if (bl.built) return true;
    const k = bl.keys;
    const states = [this.texState(k?.ext, priority), this.texState(k?.ombre, priority + 1)];
    if (states.includes('wait')) return false;
    const b = bl.def;
    const render = buildingRender(this, b);
    const outside = [];
    if (render?.ext) outside.push(...exteriorStrips(this, b, render));
    if (render?.ombre) { const sh = shadowImage(this, render); if (sh) outside.push(sh); }
    if (!render?.ext) {
      // Repli pour un bâtiment encore sans rendu (ou dont le rendu n'a pas pu être chargé) : un volume de pierre ou
      // de colombages (toutes ses cases à pleine hauteur).
      for (const t of b.tiles.values()) {
        const base = iso(t.x + 1, t.y + 1), depth = (t.x + t.y + 1) * 10;
        const isDoor = b.door && t.x === b.door.x && t.y === b.door.y;
        const door = isDoor ? (b.tiles.has(`${t.x + 1},${t.y}`) ? 'left' : 'right') : null;
        const tk = this.decor.buildingTex(b, t.height, door) ?? this.decor.block('wall_a', t.height, { door });
        outside.push(this.add.image(base.x, base.y, tk).setOrigin(0.5, 1).setDepth(depth));
      }
    }
    bl.outside = outside;
    // Vitraux et fenêtres du rendu qui luisent dans l'obscurité, vus de dehors : [x, y, hauteur] en cases.
    bl.glows = render?.ext ? renderGlows(render).map(([x, y, zz]) => { const p = iso(x, y); return { x: p.x, y: p.y - zz * 39.19 }; }) : [];
    bl.built = true;
    bl.box = undefined; // boîte des silhouettes, recalculée (voir isOccluded)
    const hide = this.hideWorld(), inHere = this.space === b.id;
    for (const o of outside) this.addStatic(o, !inHere && !hide);
    if (!bl.hasInt) this.buildInside(bl); // intérieur de repli (sans rendu) : murs du fond et mobilier de l'atlas
    this.lightsDirty = true;
    return true;
  }

  // Intérieur : vue rendue d'un seul tenant (texture chargée à l'approche de la porte), ou repli : murs hauts au fond
  // (bords nord et ouest) et mobilier de l'atlas Flare.
  buildInside(bl) {
    if (bl.insideBuilt) return;
    const b = bl.def;
    const render = bl.hasInt ? buildingRender(this, b) : null;
    if (bl.hasInt && !render?.int) return;
    const inside = [];
    if (render?.int) inside.push(interiorImage(this, render));
    else if (!b.closed) {
      for (const t of b.tiles.values()) {
        const base = iso(t.x + 1, t.y + 1), depth = (t.x + t.y + 1) * 10;
        const isDoor = b.door && t.x === b.door.x && t.y === b.door.y;
        if (isDoor || !t.wall || t.front || (t.y !== b.y0 && t.x !== b.x0)) continue;
        const k = this.decor.innerTex(b, Math.min(t.height, 52));
        if (k) inside.push(this.add.image(base.x, base.y, k).setOrigin(0.5, 1).setDepth(depth));
      }
      for (const f of b.furniture) { const img = this.decor.furniture(f); if (img) inside.push(img); }
    }
    bl.inside = inside;
    bl.mask = render?.int ? { img: interiorMask(this, render), m: viewRect(render, 'interieur') } : null;
    bl.insideBuilt = true;
    for (const o of inside) this.addStatic(o, this.space === b.id);
    // On est déjà dedans (intérieur arrivé après nous) : le reste du monde disparaît derrière l'image.
    if (this.space === b.id && bl.mask) this.refreshSpace(this.space, true);
  }

  dropInside(bl) {
    if (!bl.insideBuilt) return;
    this.dropStatics(bl.inside);
    bl.mask?.img.destroy();
    bl.inside = []; bl.mask = null; bl.insideBuilt = false;
  }

  dropBuilding(bl) {
    if (!bl.built) return;
    this.dropStatics(bl.outside);
    this.dropInside(bl);
    bl.outside = []; bl.glows = []; bl.built = false; bl.box = undefined; bl.imgs = null;
    this.lightsDirty = true;
  }

  // Une fois par image : zones à créer ou à détruire, au plus quelques millisecondes de construction
  // (tout d'un coup pendant l'écran de chargement), textures à l'approche, intérieurs près des portes.
  updateZones(force = false) {
    // Vue calculée depuis le défilement courant (worldView n'est mis à jour qu'au rendu : un temps de retard).
    const cam = this.cameras.main, w = cam.width / cam.zoom, h = cam.height / cam.zoom;
    const v = { x: cam.scrollX + (cam.width - w) / 2, y: cam.scrollY + (cam.height - h) / 2, width: w, height: h };
    v.centerX = v.x + w / 2; v.centerY = v.y + h / 2;
    const moved = !this.zonesAt || Math.abs(v.x - this.zonesAt.x) > 32 || Math.abs(v.y - this.zonesAt.y) > 32 || v.width !== this.zonesAt.w || v.height !== this.zonesAt.h;
    if (force || moved) {
      this.zonesAt = { x: v.x, y: v.y, w: v.width, h: v.height };
      const active = new Set([...this.zones.keys(), ...this.zoneQueue]);
      const plan = planZones(active, v, { W: this.world.W, H: this.world.H, size: ZONE, enter: ENTER_MARGIN, leave: LEAVE_MARGIN, tall: TALL });
      for (const k of plan.remove) { this.dropZone(k); this.zoneQueue = this.zoneQueue.filter((q) => q !== k); }
      this.zoneQueue = [...this.zoneQueue, ...plan.add];
      // Les plus proches du centre d'abord.
      const cx = v.centerX, cy = v.centerY;
      const d = (k) => { const [zx, zy] = k.split(',').map(Number), b = zoneBox(zx, zy, ZONE); return Math.hypot((b.left + b.right) / 2 - cx, (b.top + b.bottom) / 2 - cy); };
      this.zoneQueue.sort((a, b) => d(a) - d(b));
      if (plan.remove.length) {
        // Bâtiments dont plus aucune zone n'existe : détruits.
        for (const bl of this.buildings.values()) if (bl.built && !bl.zones.some((k) => this.zones.has(k) || this.zoneQueue.includes(k))) this.dropBuilding(bl);
      }
      this.prefetch(v);
    }
    const budget = this.shown ? 5 : 1e9;
    const t0 = performance.now();
    while (this.zoneQueue.length && (performance.now() - t0 < budget || !this.zones.size)) this.buildZone(this.zoneQueue.shift());
    // Bâtiments des zones construites, en attente de leurs textures.
    let waiting = 0;
    // Bâtiments : au chargement tous d'un coup ; ensuite un budget de quelques ms par image (au moins un), car l'analyse de
    // leurs pixels et la création des bandes coûtent cher d'un seul bloc (pointe en sortant d'un bâtiment).
    const tb = performance.now();
    for (const bl of this.buildings.values()) {
      if (bl.built || !bl.zones.some((k) => this.zones.has(k))) continue;
      if (this.shown && performance.now() - tb > 4) { waiting++; continue; }
      if (!this.tryBuilding(bl, 2)) waiting++;
    }
    this.buildingsWaiting = waiting;
    if (!this.shown) this.cb.onBuildProgress?.(this.zones.size / Math.max(1, this.zones.size + this.zoneQueue.length + waiting));
    this.updateInteriors();
    if (this.lightsDirty) this.rebuildLights();
  }

  // Préchargement à l'approche : textures des bâtiments des zones un peu plus loin que celles qui existent.
  prefetch(v) {
    const near = zonesNear(v, { W: this.world.W, H: this.world.H, size: ZONE, margin: LEAVE_MARGIN + 256, tall: TALL });
    const wanted = new Set();
    for (const k of near) for (const id of this.zoneIndex.get(k).buildings) {
      const keys = this.buildings.get(id).keys;
      for (const key of [keys?.ext, keys?.ombre]) if (key) { wanted.add(key); request(key, 20).catch(() => {}); }
    }
    this.wantedTextures = wanted;
  }

  // Intérieurs rendus : texture demandée quand le joueur approche de la porte, libérée quand il s'éloigne.
  updateInteriors() {
    const me = this.views.get(this.myId);
    if (!me) return;
    for (const bl of this.buildings.values()) {
      if (!bl.hasInt) continue;
      const b = bl.def, door = b.door ?? { x: b.x0, y: b.y0 };
      const d = Math.hypot(me.x - door.x, me.y - door.y);
      const here = this.space === b.id;
      if (here || (bl.built && d < 14)) {
        if (!bl.insideBuilt && this.texState(bl.keys.int, here ? 0 : 3) === 'ok') this.buildInside(bl);
      } else if (bl.insideBuilt && d > 22) {
        this.dropInside(bl);
      }
    }
  }

  // Libère les textures de bâtiments et les planches de personnages dont plus rien ne se sert (toutes les 3 s).
  // Sur téléphone, plafond (TEX_BUDGET) : au-delà, les textures inutiles partent sans attendre leur délai, et les
  // planches décodées d'avance sont oubliées, les plus lointaines (ou inutiles depuis le plus longtemps) d'abord.
  collectTextures(time) {
    if (time - (this.gcAt ?? 0) < 3000) return;
    this.gcAt = time;
    const used = new Set(this.wantedTextures ?? []);
    for (const bl of this.buildings.values()) {
      if (bl.built) for (const k of [bl.keys?.ext, bl.keys?.ombre]) if (k) used.add(k);
      if (bl.insideBuilt && bl.keys?.int) used.add(bl.keys.int);
    }
    for (const v of this.views.values()) if (v.pr || v.sheet) used.add(`pr_${v.pr ?? v.sheet}`);
    const lastUse = (this.texLastUse ??= new Map());
    const drop = (key) => {
      lastUse.delete(key);
      if (key.startsWith('pr_')) removePrerenduAnims(this, key.slice(3));
      else forgetMask(key);
      release(this, key);
    };
    const spare = []; // inutiles mais gardées : [clé, octets, éloignement]
    let total = 0;
    for (const key of this.textures.getTextureKeys()) {
      if (!key.startsWith('bat_') && !key.startsWith('pr_')) continue;
      const bytes = this.textures.get(key).source.reduce((n, s) => n + s.width * s.height * 4, 0);
      total += bytes;
      if (used.has(key) || !declared(key) || BASE_TEXTURES.includes(key)) { lastUse.delete(key); continue; }
      // Inutile depuis peu : gardée encore un moment.
      if (!lastUse.has(key)) lastUse.set(key, time);
      if (time - lastUse.get(key) < (key.startsWith('pr_') ? HOLD_SHEET : HOLD_BUILDING)) { spare.push([key, bytes, this.texDistance(key, time - lastUse.get(key))]); continue; }
      total -= bytes;
      drop(key);
    }
    const held = heldImages().filter(([k]) => !used.has(k));
    for (const [, bytes] of held) total += bytes;
    if (!this.texBudget || total <= this.texBudget) return;
    for (const [key, bytes] of held) spare.push([key, bytes, this.texDistance(key, Infinity), true]);
    spare.sort((a, b) => b[2] - a[2]);
    for (const [key, bytes, , img] of spare) {
      if (total <= this.texBudget) break;
      total -= bytes;
      if (img) forget(key); else drop(key);
    }
  }

  // Éloignement d'une texture inutile (pour le plafond) : distance en cases du bâtiment le plus proche qui s'en sert ;
  // une planche n'a plus de personnage visible, la plus anciennement inutile passe d'abord.
  texDistance(key, idle) {
    if (key.startsWith('pr_')) return 1000 + Math.min(idle, 1e6) / 1000;
    const me = this.focus ?? { x: 0, y: 0 };
    let d = Infinity;
    for (const bl of this.buildings.values()) {
      const k = bl.keys;
      if (k && (k.ext === key || k.int === key || k.ombre === key)) d = Math.min(d, Math.hypot((bl.def.x0 + bl.def.x1) / 2 - me.x, (bl.def.y0 + bl.def.y1) / 2 - me.y));
    }
    return Math.min(d, 999);
  }

  // Lumières du décor (lanternes, vitraux) des zones et bâtiments vivants.
  rebuildLights() {
    this.lightsDirty = false;
    this.lamps = [...this.zones.values()].flatMap((z) => z.lamps);
    this.glows = [...this.buildings.values()].flatMap((bl) => bl.glows);
  }

  // Le décor autour de la caméra est construit (et ses bâtiments ont leurs textures) : fin de l'écran de chargement.
  worldReady() { return this.zones.size > 0 && !this.zoneQueue.length && !this.buildingsWaiting; }

  // Change ce qui est visible quand on entre ou sort d'un bâtiment.
  refreshSpace(space, force = false) {
    if (space === this.space && !force) return;
    this.space = space;
    // Dans un intérieur rendu (Blender), seul ce bâtiment est visible : le reste serait dessiné par-dessus son image.
    const hideWorld = this.hideWorld();
    for (const z of this.zones.values()) for (const o of z.objs) this.want(o, !hideWorld);
    for (const [id, bl] of this.buildings) {
      const inHere = id === space;
      for (const o of bl.outside) this.want(o, !inHere && !hideWorld);
      for (const o of bl.inside) this.want(o, inHere);
    }
    for (const l of this.lamps) this.want(l.glow, !hideWorld && this.lampsOn);
    for (const f of this.fires) for (const o of f.objs) o.setVisible(f.space === space || (space === null && f.space === null));
    for (const f of this.fires) if (f.space !== null) for (const o of f.objs) o.setVisible(f.space === space);
  }

  // Visibilité d'un objet fixe = voulue (espace, nuit…) ET dans le champ de la caméra (voir cull).
  want(o, v) { o._want = v; o.setVisible(v && o._in !== false); }

  // Les objets fixes hors du champ ne sont pas dessinés (Phaser ne les écarte pas seul).
  cullOne(o) {
    const b = o._bounds, r = this.cullRect;
    if (!b || !r) return;
    const inView = b.right >= r.x0 && b.x <= r.x1 && b.bottom >= r.y0 && b.y <= r.y1;
    if (inView !== o._in) { o._in = inView; o.setVisible(inView && o._want !== false); }
  }
  cull(force = false) {
    const cam = this.cameras.main, v = cam.worldView;
    if (!force && this.cullAt && Math.abs(v.x - this.cullAt.x) < 48 && Math.abs(v.y - this.cullAt.y) < 48 && v.width === this.cullAt.w) return;
    this.cullAt = { x: v.x, y: v.y, w: v.width };
    const m = 260;
    this.cullRect = { x0: v.x - m, y0: v.y - m, x1: v.right + m, y1: v.bottom + m };
    for (const o of this.statics) this.cullOne(o);
    // Flammes hors du champ : animation suspendue.
    const r = this.cullRect;
    for (const f of this.fires) {
      const s = f.objs[0];
      if (!s?.anims) continue;
      const on = f.x >= r.x0 && f.x <= r.x1 && f.y >= r.y0 && f.y <= r.y1;
      if (on === !s.anims.isPaused) continue;
      if (on) s.anims.resume(); else s.anims.pause();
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
    if (state.me) this.setAcces(state.me.acces, state.me.grilles);
    // Intervalle moyen entre deux états du serveur (~100 ms), pour l'interpolation des déplacements.
    const now = this.time.now;
    if (this.lastStateAt) this.stateDt = Phaser.Math.Clamp((this.stateDt ?? 100) * 0.8 + (now - this.lastStateAt) * 0.2, 50, 300);
    this.lastStateAt = now;
    // Point de référence pour les entités lointaines : notre personnage, sinon le centre de la caméra.
    const meS = state.players.find((p) => p.id === this.myId);
    if (meS) this.focus = { x: meS.x, y: meS.y };
    const seen = new Set();
    for (const p of state.players) { seen.add(p.id); this.upsert(p.id, 'player', p); }
    for (const m of state.monsters) { seen.add(m.id); this.upsert(m.id, 'monster', m); }
    for (const l of state.loot) { seen.add(l.id); this.upsert(l.id, 'loot', l); }
    this.hour = state.hour ?? 16;
    if (state.cal) this.cal = state.cal;
    if (state.meteo) this.meteo = state.meteo;
    for (const n of state.npcs ?? []) { seen.add(n.id); this.upsert(n.id, 'npc', n); }
    for (const o of state.lore ?? []) { seen.add(o.id); this.upsert(o.id, 'lore', o); }
    for (const [id, v] of this.views) if (!seen.has(id) || (id !== this.myId && id !== this.targetId && this.distance(v.data) > FAR + 10)) this.dropView(id, v);
    const me = state.players.find((p) => p.id === this.myId);
    if (me) {
      this.targetId = me.target ?? (this.views.has(this.targetId) ? this.targetId : null);
      const v = this.views.get(this.myId);
      if (v && !this.followed) { this.cameras.main.startFollow(v.container, true, 0.12, 0.12); this.followed = true; this.applyFollowOffset(); }
    }
  }

  // Dialogue façon Baldur's Gate : la caméra glisse vers le PNJ qui parle, puis revient au personnage.
  // id : vue à suivre ; null (ou vue absente) : retour au personnage du joueur.
  // startFollow de Phaser recentre la caméra d'un coup : on fait d'abord un vrai travelling (pan, accéléré puis
  // ralenti), et l'on ne reprend le suivi qu'une fois arrivé, quand le recentrage ne se voit plus.
  focusOn(id) {
    const me = this.views.get(this.myId);
    const v = (id && this.views.get(id)) || me;
    if (!v || !this.followed) return;
    const focusId = v === me ? null : id;
    const cam = this.cameras.main;
    const oy = this.followOffsetY();
    // Même personne, même cadrage (la fenêtre de dialogue n'a pas bougé) : rien à faire, le travelling en cours continue.
    if (this.focusId === focusId && Math.abs(oy - cam.followOffset.y) < 2) return;
    this.focusId = focusId;
    cam.setFollowOffset(0, oy);
    const x = v.container.x - cam.followOffset.x, y = v.container.y - cam.followOffset.y;
    const d = Math.hypot(x - cam.midPoint.x, y - cam.midPoint.y);
    cam.stopFollow();
    // startFollow remet le décalage à zéro s'il n'est pas redonné.
    const follow = () => { if (v.container.active) cam.startFollow(v.container, true, 0.12, 0.12, 0, cam.followOffset.y); };
    if (d < 4) return follow();
    const ms = Math.min(1100, 450 + d * 1.2); // plus c'est loin, plus le glissement dure (sans traîner)
    cam.pan(x, y, ms, 'Sine.easeInOut', true, (_c, k) => { if (k === 1) follow(); });
  }

  applyFollowOffset() {
    this.cameras.main.setFollowOffset(0, this.followOffsetY());
  }

  // Décalage vertical du suivi (unités du monde ; négatif : la personne suivie monte à l'écran).
  // Sur téléphone, le personnage est placé un peu au-dessus du centre : plus de place pour toucher vers le bas.
  // Pendant un dialogue, le PNJ qui parle est posé au milieu de l'espace libre entre le
  // haut de l'écran (sous le portrait sur téléphone) et le haut de la fenêtre de dialogue, pour ne pas être caché.
  followOffsetY() {
    const cam = this.cameras.main, h = this.scale.height, z = cam.zoom;
    const touch = this.sys.game.device.input.touch;
    const box = document.getElementById('dialogue');
    if (box && !box.classList.contains('hidden')) {
      const view = this.game.canvas.getBoundingClientRect();
      const bottom = box.getBoundingClientRect().top - view.top;
      const hud = touch ? document.getElementById('portrait')?.getBoundingClientRect() : null;
      const top = hud && hud.height ? hud.bottom - view.top : 0;
      // La position suivie est aux pieds : on vise le milieu du corps (~60 px de haut, bulle et nom au-dessus).
      const feet = Math.min(bottom - 12, (top + bottom) / 2 + 30 * z);
      if (bottom > 40) return (feet - h / 2) / z;
    }
    return touch ? -(h * 0.1) / z : 0;
  }

  // Obscurité : une texture plein écran sur une seconde caméra, percée par les sources de lumière.
  setupDarkness() {
    const w = this.scale.width, h = this.scale.height;
    this.uiCam = this.cameras.add(0, 0, w, h);
    this.uiCam.ignore(this.children.list);
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, (go) => this.uiCam.ignore(go));
    // Les noms suivent la caméra : recalculés aussi quand elle se recale sur sa cible (sinon une image de retard en marchant).
    this.cameras.main.on(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, () => { for (const v of this.views.values()) this.updatePlates(v); });
    this.makeDarkness();
    this.lightImg = this.make.image({ key: 'light', add: false }).setOrigin(0.5);
    this.hour = 16;
  }

  // Dehors, l'obscurité est un dégradé doux : calculée en demi-résolution (4 fois moins de pixels à effacer et
  // remplir à chaque image), puis agrandie (écart mesuré : 2/255 au plus). Dans un bâtiment, la découpe suit
  // exactement l'image de l'intérieur : pleine résolution. Deux textures de taille fixe, recréées si la fenêtre
  // change de taille (rétrécir une texture de rendu existante la décale en WebGL). Elles débordent de l'écran de
  // DARK_MARGIN pixels de chaque côté : entre deux calculs, on les décale du défilement de la caméra.
  makeDarkness() {
    const w = this.scale.width, h = this.scale.height, m = DARK_MARGIN;
    for (const rt of [this.darkFull, this.darkHalf]) rt?.destroy();
    const make = (k) => {
      const rt = this.add.renderTexture(-m, -m, Math.ceil((w + 2 * m) * k), Math.ceil((h + 2 * m) * k)).setOrigin(0).setScale(1 / k).setDepth(200000);
      rt.cameraFilter = 0; // vue par la seule caméra d'interface
      this.cameras.main.ignore(rt);
      return rt;
    };
    this.darkFull = make(1);
    this.darkHalf = make(0.5);
    this.darkK = null;
    this.darkAt = null; // dernier calcul : { time, x, y, zoom, key }
    this.sizeDarkness();
  }

  sizeDarkness() {
    const k = this.space ? 1 : 0.5;
    if (k === this.darkK) return;
    this.darkK = k;
    this.darkRT = k === 1 ? this.darkFull : this.darkHalf;
    this.darkFull.setVisible(k === 1);
    this.darkHalf.setVisible(k !== 1);
    this.darkAt = null;
  }

  // Obscurité recalculée au plus 30 fois par seconde dehors (les flammes vacillent lentement, les lumières du décor
  // sont fixes : entre deux calculs, la texture suit simplement le défilement), et seulement quand la caméra bouge
  // dans un intérieur (rien d'autre n'y change). Toutes les lumières sont dessinées d'un seul lot, puis effacées
  // de l'obscurité en une fois (au lieu d'un passage complet de la texture par lumière).
  drawDarkness(time) {
    this.sizeDarkness();
    const cam = this.cameras.main, k = this.darkK, z = cam.zoom * k, rt = this.darkRT, m = DARK_MARGIN;
    const wv = cam.worldView, last = this.darkAt;
    const key = this.space ? `${this.space}|${!!this.buildings.get(this.space)?.mask}` : 'dehors';
    const dx = last ? (wv.x - last.x) * cam.zoom : 0, dy = last ? (wv.y - last.y) * cam.zoom : 0;
    const fresh = last && last.key === key && last.zoom === cam.zoom && last.lit === (this.weatherFx?.flashLight ?? 0);
    if (fresh && (this.space ? !dx && !dy : time - last.time < DARK_PERIOD && Math.abs(dx) < m && Math.abs(dy) < m)) {
      rt.setPosition(-m - dx, -m - dy);
      return;
    }
    this.darkAt = { time, x: wv.x, y: wv.y, zoom: cam.zoom, key, lit: this.weatherFx?.flashLight ?? 0 };
    rt.setPosition(-m, -m);
    const ox = m * k, oy = m * k; // coin de l'écran dans la texture
    const season = SEASONS.find((x) => x.id === this.cal?.season) ?? SEASONS[2];
    const wdark = { couvert: 0.05, brume: 0.05, pluie: 0.1, orage: 0.18, neige: 0.04, cendres: 0.12 }[this.meteo?.type] ?? 0;
    // Sous terre (la crypte) : presque le noir complet ; la torche du personnage, les cierges, les soupiraux et les
    // torches de la carte (shared/map.js, CRYPTE_DRESSING) dessinent les salles. Hors de leur portée, on devine à
    // peine les masses (5 %) : la lumière reste une ressource.
    const dark = this.space ? 0.35 : this.world.underground ? UNDERGROUND_DARK : Math.min(0.95, skyDarkness(this.hour, season) + wdark * (this.meteo?.intensity ?? 0));
    const lit = this.world.underground ? 0 : this.darkAt.lit; // l'éclair illumine un instant toute la scène (pas sous terre)
    rt.clear();
    if (this.space) {
      // Dedans : tout est noir sauf l'intérieur du bâtiment (même empreinte que dehors).
      rt.fill(0x000000, 1);
      const bl = this.buildings.get(this.space), b = bl.def;
      if (bl.mask) {
        // Intérieur rendu : la zone visible est exactement celle de l'image (son alpha), faiblement voilée.
        const { img, m: r } = bl.mask;
        img.setScale(z).setAlpha(0.8);
        rt.erase(img, (r.left - wv.x) * z + ox, (r.top - wv.y) * z + oy);
        return;
      }
      const sc = (x, y, up = 0) => { const p = iso(x, y); return { x: (p.x - wv.x) * z + ox, y: (p.y - up - wv.y) * z + oy }; };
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
    if (dark * (1 - 0.75 * lit) <= 0) return;
    // Un seul lot : les lumières sont empilées normalement dans une image de travail (opacités composées comme des
    // effacements successifs : 1 - (1 - a1)(1 - a2)…), qui efface ensuite l'obscurité en une fois.
    const tex = rt.texture, webgl = !!tex.renderTarget, W = rt.width, H = rt.height;
    tex.beginDraw();
    if (!webgl) tex._eraseMode = true; // Canvas : chaque image est dessinée en mode « effacer »
    const img = this.lightImg;
    const light = (wx, wy, radius, strength = 1) => {
      const sx = (wx - wv.x) * z + ox, sy = (wy - wv.y) * z + oy, r = radius * z;
      if (sx < -r || sy < -r || sx > W + r || sy > H + r) return;
      img.setScale((radius * 2 * z) / 256).setAlpha(strength);
      tex.batchDraw(img, sx, sy);
    };
    const flick = (seed) => 1 + Math.sin(time / 130 + seed) * 0.03 + Math.sin(time / 57 + seed * 3) * 0.02;
    const me = this.views.get(this.myId);
    if (me) light(me.container.x, me.container.y - 20, (this.world.underground ? UNDERGROUND_TORCH : dark > 0.7 ? 190 : 330) * flick(1), 1);
    for (const f of this.fires) if (f.space === this.space) light(f.x, f.y, f.r * flick(f.x), 0.95);
    for (const g of this.glows) light(g.x, g.y, 34 * flick(g.x), 0.55);
    if (this.lampsOn) for (const l of this.lamps) light(l.x, l.y + 20, 125 * flick(l.x), 0.9);
    for (const v of this.views.values()) {
      if (!v.container.visible) continue;
      if (v.kind === 'npc' && v.data.torch) light(v.container.x, v.container.y - 30, 130 * flick(v.x), 0.95);
      else if (v.kind === 'loot' && !v.data.empty) light(v.container.x, v.container.y, 70, 0.7);
      else if (v.kind === 'lore' && !v.data.read) light(v.container.x, v.container.y - 10, 55 * flick(v.y), 0.6);
    }
    tex.endDraw(true);
    tex._eraseMode = false;
  }

  // Distance (en cases) d'une entité au point de référence.
  distance(d) { return this.focus && d ? Math.hypot(d.x - this.focus.x, d.y - this.focus.y) : 0; }

  dropView(id, v) {
    if (this.focusId === id) this.focusOn(null); // la caméra ne suit pas une vue qui disparaît
    this.tweens.killTweensOf(v.container.list); // halo, rebond, lueur : tweens infinis, arrêtés avec la vue
    v.container.destroy(); v.bubble?.destroy(); v.ghost?.destroy(); for (const [o] of v.plates ?? []) o.destroy(); this.views.delete(id); }

  // Nom, barre de vie et état : dessinés au-dessus du décor (murs d'un intérieur, bâtiments), et non à la profondeur
  // du personnage, sinon un mur placé devant les coupe. Ils suivent le personnage à chaque image (updatePlates).
  // Dessinés par la caméra d'interface (comme l'aperçu des sorts de zone), au-dessus de l'obscurité : un nom reste
  // lisible même là où la lumière n'arrive pas. Positionnés en coordonnées d'écran à chaque image.
  plate(v, objs) {
    v.plates = objs.map((o) => {
      o.setDepth(PLATE_DEPTH);
      o.cameraFilter = 0;
      this.cameras.main.ignore(o);
      return [o, o.x, o.y];
    });
  }

  updatePlates(v) {
    if (!v.plates) return;
    const c = v.container, on = c.visible, cam = this.cameras.main, z = cam.zoom, wv = cam.worldView;
    for (const [o, dx, dy] of v.plates) {
      if (o.visible !== on) o.setVisible(on);
      if (on) o.setPosition(Math.round((c.x + dx * c.scaleX - wv.x) * z), Math.round((c.y + dy * c.scaleY - wv.y) * z));
    }
  }

  // Planche prérendue d'une entité : clé si elle est prête (animations comprises), null s'il n'y en a pas (silhouette
  // de repli), false si elle est en chargement (la vue sera créée avec un prochain état du serveur).
  sheetFor(kind, data) {
    const pr = prerenduKey(this, kind, data);
    if (!pr) return null;
    if (ensureTexture(this, `pr_${pr}`, 1 + this.distance(data) / 10)) { createPrerenduAnims(this, pr); return pr; }
    return hasFailed(`pr_${pr}`) ? null : false;
  }

  upsert(id, kind, data) {
    let v = this.views.get(id);
    if (!v) {
      // Entité lointaine : pas de vue (ni de planche en mémoire graphique) tant qu'elle ne s'approche pas. Un peu avant,
      // l'image de sa planche est téléchargée et décodée : à son arrivée, il ne reste que le téléversement.
      if (id !== this.myId && this.distance(data) > FAR) {
        if (kind !== 'loot' && kind !== 'lore' && this.distance(data) < FAR_PREFETCH) {
          const pr = prerenduKey(this, kind, data);
          if (pr) request(`pr_${pr}`, 25).catch(() => {});
        }
        return;
      }
      const pr = kind === 'loot' || kind === 'lore' ? null : this.sheetFor(kind, data);
      if (pr === false) return;
      // Dépouille d'un monstre ou d'un joueur : sa planche (le corps couché) ; repli sur le sac et le crâne si elle manque.
      const corpseSheet = kind !== 'loot' ? null
        : data.monster ? this.sheetFor('monster', { type: data.monster, x: data.x, y: data.y })
          : data.cls ? this.sheetFor('player', { cls: data.cls, x: data.x, y: data.y }) : null;
      if (corpseSheet === false) return;
      if (kind === 'npc' || kind === 'lore') return this.createStatic(id, kind, data, pr);
      const c = this.add.container(0, 0);
      let sprite;
      if (pr) {
        const m = prerenduMeta(pr);
        sprite = this.add.sprite(0, 0, `pr_${pr}`, 6 * 16).setOrigin(m.ox, m.oy);
        sprite.play({ key: `pr_${pr}_idle_6`, startFrame: Math.floor(Math.random() * 4) });
      } else if (kind === 'player') sprite = this.add.image(0, 0, this.lookTexture(`pc_${data.cls}`, { body: CLASS_COLORS[data.cls] ?? 0x6a5a4a, head: 0xc8a888 })).setOrigin(0.5, 1);
      else if (kind === 'monster') {
        const def = MONSTERS[data.type] ?? {};
        sprite = this.add.image(0, 0, this.lookTexture(`mob_${data.type}`, { body: def.color ?? 0x5a5a5a, head: 0x8a9a7a, small: def.shape === 'small' })).setOrigin(0.5, 1);
      } else if (corpseSheet) {
        const m = prerenduMeta(corpseSheet);
        sprite = this.add.image(0, 0, `pr_${corpseSheet}`, 6 * 16 + 1).setOrigin(m.ox, m.oy).setAngle(80).setTint(0x8a7c70);
      } else if (kind === 'loot' && data.tas) sprite = this.add.image(0, 0, 'tas').setOrigin(0.5, 0.85);
      else sprite = this.add.image(0, 0, data.corpse ? 'corpse' : 'loot').setOrigin(0.5, 0.8);
      const shadow = pr || corpseSheet || data.tas ? null : this.add.ellipse(0, 0, 26, 10, 0x000000, 0.35); // les sprites Flare ont déjà leur ombre
      if (kind === 'loot' && corpseSheet) {
        // Flaque sombre sous le corps ; halo discret seulement s'il reste quelque chose à prendre.
        const pool = this.add.ellipse(4, -2, 46, 18, 0x3a0806, 0.55);
        const glow = this.add.image(0, -4, 'glow_or').setScale(1.2, 0.55).setAlpha(0.5);
        this.tweens.add({ targets: glow, alpha: { from: 0.25, to: 0.6 }, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        c.add([pool, glow]);
        c.glow = glow;
      } else if (kind === 'loot' && !data.tas) {
        // Halo pulsant (doré : butin, rouge : dépouille) pour repérer le butin de loin.
        const glow = this.add.image(0, -2, data.corpse ? 'glow_mort' : 'glow_or').setScale(1.3, 0.65).setAlpha(0.7);
        this.tweens.add({ targets: glow, alpha: { from: 0.45, to: 1 }, scaleX: { from: 1.1, to: 1.6 }, scaleY: { from: 0.55, to: 0.8 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: sprite, y: -4, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        c.add(glow);
        c.glow = glow;
      }
      c.add([shadow, sprite].filter(Boolean));
      if (kind === 'monster' && MONSTERS[data.type]?.floating) {
        // Le pendu ne touche jamais le sol : il flotte à une demi-tête du sol, se balance, et une corde file vers le haut.
        const h = pr ? prerenduMeta(pr).height : sprite.height;
        const rope = this.add.rectangle(0, -h - 14, 2, 90, 0x6a5a3a, 0.85).setOrigin(0.5, 1);
        const shade = this.add.ellipse(0, 0, 30, 10, 0x000000, 0.3);
        c.addAt(shade, 0); c.add(rope);
        sprite.y = -16;
        this.tweens.add({ targets: [sprite, rope], y: '-=6', duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: sprite, angle: { from: -4, to: 4 }, duration: 2300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        sprite.setAlpha(0.9);
      }
      if (kind !== 'loot') {
        const color = kind === 'player' ? (id === this.myId ? '#e8d9a8' : '#a8c4e8') : (data.elite ? '#e07a5f' : '#c8b8a8');
        const sh = pr ? prerenduMeta(pr).height : sprite.height;
        const label = this.add.text(0, -sh - 14, '', { fontFamily: FONT_NOM, fontSize: '13px', fontStyle: '600', color, stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5);
        const bar = this.add.graphics();
        // États (poison, saignement, peur, étourdi) : un mot coloré au-dessus du nom.
        const etat = this.add.text(0, -sh - 29, '', { fontFamily: FONT_NOM, fontSize: '12px', fontStyle: 'italic 600', color: '#e0d0a8', stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5);
        v = { container: c, sprite, label, bar, etat, kind, x: data.x, y: data.y, h: sh, pr, dir: 6, anim: 'idle', moveT: 0, floating: kind === 'monster' && !!MONSTERS[data.type]?.floating };
        this.plate(v, [label, bar, etat]);
      } else {
        const text = data.corpse ? data.label : (data.summary || data.label);
        // Le tas reste discret : pas d'étiquette (l'infobulle au survol dit ce qu'il contient).
        const label = data.tas ? null : this.add.text(0, -40, text, {
          fontFamily: FONT_NOM, fontSize: '13px', color: data.corpse ? '#ff9a8a' : '#ffe08a',
          backgroundColor: 'rgba(10,10,12,0.75)', padding: { x: 5, y: 2 },
        }).setOrigin(0.5);
        if (label) c.add(label);
        v = { container: c, sprite, label, glow: c.glow, kind, x: data.x, y: data.y, h: data.tas ? 18 : 30, sheet: corpseSheet };
      }
      this.views.set(id, v);
      const p = iso(data.x, data.y);
      c.setPosition(p.x, p.y);
    }
    v.data = data;
    this.retarget(v, data.x, data.y);
    if (kind === 'npc') {
      if (data.torch && !v.torch) { v.torch = makeFeu(this, 10, -30, 0.45); v.container.add(v.torch); }
      v.torch?.setVisible(!!data.torch);
      return;
    }
    if (kind === 'lore') {
      v.glow?.setVisible(!data.read);
      const lu = data.read && propTexture(this, `lore_${data.id}_lu`);
      if (lu && v.sprite.frame?.name !== lu.frame) v.sprite.setTexture(lu.key, lu.frame).setDisplayOrigin(lu.ox, lu.oy);
      return;
    }
    if (kind === 'loot') {
      v.label?.setVisible(!data.empty);
      v.glow?.setVisible(!data.empty);
      return;
    }
    if (v.label && kind !== 'loot') {
      v.label.setText(kind === 'player' ? `${data.name} (${data.level})` : data.name);
      if (v.barHp !== data.hp || v.barMax !== data.hpMax) { // barre redessinée seulement si les PV changent
        v.barHp = data.hp; v.barMax = data.hpMax;
        v.bar.clear();
        const w = 34, ratio = Math.min(1, Math.max(0, data.hp / data.hpMax));
        v.bar.fillStyle(0x000000, 0.6).fillRect(-w / 2, -v.h - 6, w, 4);
        v.bar.fillStyle(kind === 'player' ? 0x6fae5a : 0xb13a2f).fillRect(-w / 2, -v.h - 6, w * ratio, 4);
      }
      v.sprite.setAlpha(data.dead ? 0.25 : 1);
      // Couché (renversé, ou gisant au réveil) ; au sortir du linceul, il se relève en trois temps : une main, un genou, debout.
      if (data.lying) { v.wasLying = true; v.sprite.setAngle(80); }
      else if (v.wasLying) {
        v.wasLying = false; v.rising = true;
        [[55, 0], [25, 550], [0, 1100]].forEach(([angle, delay], i) => this.tweens.add({
          targets: v.sprite, angle, delay, duration: 380, ease: 'Sine.easeOut',
          onComplete: i === 2 ? () => { v.rising = false; } : undefined,
        }));
      } else if (!v.rising && !v.floating) v.sprite.setAngle(data.prone ? 80 : 0);
      v.sprite.setTint(stateTint(data));
      const etats = (data.etats ?? []).filter((id) => CONDITIONS[id]);
      v.etats = etats;
      const key = etats.join(',');
      if (v.etat && v.etatKey !== key) {
        v.etatKey = key;
        v.etat.setText(etats.map((id) => CONDITIONS[id].short).join(' · '));
        if (etats.length) v.etat.setColor(CONDITIONS[etats[0]].css);
      }
    }
  }

  createStatic(id, kind, data, pr) {
    const c = this.add.container(0, 0);
    let v;
    if (kind === 'npc') {
      // Prérendu : sprite animé comme les joueurs (attente / marche / direction via animatePrerendu).
      // Villageois : planche choisie par le serveur (data.sprite, variante), puis la planche de base, puis la silhouette.
      let sprite, h;
      if (pr) {
        const m = prerenduMeta(pr);
        sprite = this.add.sprite(0, 0, `pr_${pr}`, 6 * 16).setOrigin(m.ox, m.oy);
        sprite.play({ key: `pr_${pr}_idle_6`, startFrame: Math.floor(Math.random() * 4) });
        if (data.key === 'melis') sprite.setAlpha(0.82); // l'enfant n'est pas tout à fait là
        h = m.height;
      } else {
        const tk = this.lookTexture(`vlg_${data.sprite ?? data.key}`, data.look ?? NPCS[data.key]?.look ?? { body: 0x5a4a3a, head: 0xb09078 });
        sprite = this.add.image(0, 0, tk).setOrigin(0.5, 1);
        h = sprite.height;
      }
      // Les sprites Flare ont déjà leur ombre : l'ellipse ne sert qu'aux silhouettes de repli.
      const shadow = pr ? null : this.add.ellipse(0, 0, 24, 9, 0x000000, 0.35);
      // Les villageois anonymes portent un nom plus discret que les PNJ de l'histoire.
      const label = this.add.text(0, -h - 10, data.name, { fontFamily: FONT_NOM, fontSize: data.villager ? '12px' : '13px', fontStyle: '600', color: data.villager ? '#b4a88e' : '#e0d0a8', stroke: '#0a0806', strokeThickness: 3 }).setOrigin(0.5).setAlpha(data.villager ? 0.75 : 1);
      const torch = data.torch ? makeFeu(this, 10, -30, 0.45) : null; // créée seulement quand le PNJ porte une torche
      c.add([shadow, sprite, torch].filter(Boolean));
      v = { container: c, sprite, label, torch, kind, x: data.x, y: data.y, h, pr, dir: 6, anim: 'idle', moveT: 0 };
      this.plate(v, [label]);
    } else {
      // Objet rendu propre à cet écrit (crypte : la petite caisse, le gisant à la masse, l'éclat sous l'eau ; « _lu »
      // une fois lu, s'il existe), sinon celui de son genre.
      const pt = (data.read && propTexture(this, `lore_${data.id}_lu`)) || propTexture(this, `lore_${data.id}`) || propTexture(this, `lore_${data.kind}`);
      const sprite = pt ? this.add.image(0, 0, pt.key, pt.frame).setDisplayOrigin(pt.ox, pt.oy) : this.add.image(0, 0, `lore_${data.kind}`).setOrigin(0.5, 0.85);
      // Écrit déjà dessiné dans le rendu d'un bâtiment (ex. le registre sur son lutrin) : on ne garde que la lueur.
      const baked = !!this.renderedLore?.has(data.id);
      if (baked) sprite.setVisible(false);
      const glow = this.add.image(0, -6, 'glow_or').setScale(0.8, 0.45).setAlpha(0.5).setVisible(!data.read);
      this.tweens.add({ targets: glow, alpha: { from: 0.2, to: 0.6 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      c.add([glow, sprite]);
      v = { container: c, sprite, glow, kind, x: data.x, y: data.y, h: 24, baked };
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
    const touch = touchUi();
    const b = this.add.text(v.container.x, v.container.y - v.h - 30, text, {
      fontFamily: FONT_NOM, fontSize: touch ? '13px' : '14px', fontStyle: 'italic', color: '#ece4d0', align: 'center',
      backgroundColor: touch ? 'rgba(12,12,14,0.72)' : 'rgba(12,12,14,0.85)', padding: { x: 7, y: 4 }, wordWrap: { width: touch ? 140 : 170 },
    }).setOrigin(0.5, 1).setDepth(99998);
    v.bubble = b;
    const life = touch ? Math.min(4500, 2000 + text.length * 35) : Math.min(7000, 2500 + text.length * 45);
    this.time.delayedCall(life, () => { if (v.bubble === b) { b.destroy(); v.bubble = null; } });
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
    if (!this.frozen) this.weatherFx?.update(delta / 1000, this.cal, this.meteo, this.sheltered());
    if (this.ash) this.ash.frequency = this.meteo?.type === 'cendres' && !this.sheltered() ? Math.max(60, 420 - 360 * this.meteo.intensity) : 420;
    const meV = this.views.get(this.myId);
    if (this.aim?.at) this.drawAim(this.aim.at); // le cône suit le personnage qui marche
    if (meV && this.buildings) this.refreshSpace(this.world.buildingAt(meV.x, meV.y));
    if (meV && this.fogLayer) this.fogLayer.update(meV, this.cal?.period, this.space, !!meV.etats?.includes('chandelle'));
    if (this.buildings) {
      // Lanternes allumées du soir à l'aube.
      const on = !!this.cal && this.cal.period !== 'jour';
      if (on !== this.lampsOn) { this.lampsOn = on; const hide = this.hideWorld(); for (const l of this.lamps) this.want(l.glow, on && !hide); }
      // Nouvelle saison : la teinte du sol est repeinte dans les zones existantes, une zone par image en jeu (toutes
      // d'un coup feraient une saccade).
      const tint = this.weatherFx?.groundTint;
      for (const z of this.zones.values()) if (z.tint !== tint) { this.paintGround(z); if (this.shown) break; }
      if (this.followed) this.updateZones();
      this.cull();
      this.collectTextures(time);
    }
    // Personnages : visibles dans le même espace que nous, et seulement près du champ de la caméra.
    const wv = this.cameras.main.worldView, vm = 200;
    for (const v of this.views.values()) {
      const c = v.container;
      const near = c.x > wv.x - vm && c.x < wv.right + vm && c.y > wv.y - vm && c.y < wv.bottom + vm + 100;
      const vis = near && this.world.buildingAt(v.x, v.y) === this.space && (!this.fogLayer || v === meV || this.fogLayer.shows(v));
      c.setVisible(vis);
      if (vis !== v.awake) this.wakeView(v, vis);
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
      if (v.pr && !this.frozen && v.container.visible) this.animatePrerendu(v, time); // hors champ : rien à animer
      if (v.pr && v.torch?.visible) v.torch.setPosition(...(TORCH_HAND[v.dir] ?? TORCH_HAND[6]));
      // Profondeur changée seulement si elle change : chaque setDepth relance le tri de toute la liste d'affichage.
      const depth = (v.x + v.y) * 10 + (v.kind === 'loot' ? 6 : v.kind === 'lore' ? 4 : 1);
      if (v.container.depth !== depth) v.container.setDepth(depth);
      if (v.bubble) v.bubble.setPosition(v.container.x, v.container.y - v.h - 30 - this.bubbleLift(v)).setVisible(v.container.visible);
      this.updatePlates(v);
    }
    this.updateGhosts();
    // Premier affichage : le personnage est là et le décor autour de lui est construit (fin de l'écran de chargement).
    if (!this.shown && this.views.has(this.myId) && this.worldReady()) {
      if ((this.shownFrames = (this.shownFrames ?? 0) + 1) >= 3) { this.shown = true; this.cb.onShown?.(); }
    }
    this.updateHighlights();
    if (this.destMark) this.destMark.setVisible(!!this.dest && !this.space); // dehors seulement
    const t = this.targetId && this.views.get(this.targetId);
    this.ring.setVisible(!!t);
    if (t) { this.ring.setPosition(t.container.x, t.container.y); if (this.ring.depth !== t.container.depth - 1) this.ring.setDepth(t.container.depth - 1); }
  }

  // Repère au sol de la destination d'un voyage lancé depuis la carte (L) : un petit fanion rouge sur un anneau de
  // laiton, discret, qui respire. setDestination(null) l'efface (arrivée, ordre qui interrompt, ennemi en vue).
  makeDestMark() {
    const g = this.add.graphics();
    g.lineStyle(1.5, 0xc9a45c, 0.85).strokeEllipse(0, 0, 30, 15);
    g.lineStyle(1, 0xc9a45c, 0.45).strokeEllipse(0, 0, 18, 9);
    g.fillStyle(0x1a120a, 0.35).fillEllipse(1, 1, 8, 4); // ombre du pied
    g.lineStyle(2, 0x3a2614, 1).lineBetween(0, 0, 0, -26); // hampe
    g.fillStyle(0xa3332b, 1).fillTriangle(1, -26, 15, -21, 1, -16); // fanion (--blood)
    g.lineStyle(1, 0x5a1810, 1).strokeTriangle(1, -26, 15, -21, 1, -16);
    g.fillStyle(0xc9a45c, 1).fillCircle(0, -27, 1.8); // pommeau de laiton
    this.destMark = g.setVisible(false);
    this.tweens.add({ targets: g, alpha: { from: 1, to: 0.55 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  setDestination(pt) {
    this.dest = pt ? { x: pt.x, y: pt.y } : null;
    if (!this.dest) { this.destMark.setVisible(false); return; }
    const p = iso(this.dest.x, this.dest.y);
    this.destMark.setPosition(p.x, p.y).setDepth((this.dest.x + this.dest.y) * 10 - 2);
  }

  // Vue hors champ (ou dans un autre espace) : ses animations et ses tweens (halo, rebond, lueur) sont suspendus.
  wakeView(v, on) {
    v.awake = on;
    const a = v.sprite?.anims;
    if (a) { if (on) a.resume(); else a.pause(); }
    for (const t of this.tweens.getTweensOf(v.container.list)) { if (on) t.resume(); else t.pause(); }
  }

  // Silhouette à travers les bâtiments (comme dans Baldur's Gate) : si un bâtiment situé devant un joueur
  // le recouvre réellement (pixel opaque de son image), on dessine une copie translucide par-dessus.
  // Le test n'est refait que toutes les 4 images (décalées d'une vue à l'autre), ou plus tôt si la vue a bougé de
  // plusieurs pixels ; entre deux, la silhouette suit simplement le personnage.
  updateGhosts() {
    if (!this.buildings) return;
    this.ghostFrame = (this.ghostFrame ?? 0) + 1;
    let n = 0;
    for (const v of this.views.values()) {
      if (v.kind !== 'player' && v.kind !== 'npc') continue;
      n++;
      let occluded = false;
      if (v.container.visible && !this.space) {
        const c = v.container, moved = !v.occAt || Math.abs(c.x - v.occAt.x) > 6 || Math.abs(c.y - v.occAt.y) > 6;
        if (moved || (this.ghostFrame + n) % 4 === 0) { v.occ = this.isOccluded(v); v.occAt = { x: c.x, y: c.y, d: c.depth }; }
        occluded = v.occ;
      } else v.occAt = null;
      if (occluded && !v.ghost) {
        v.ghost = this.add.sprite(0, 0, v.sprite.texture.key, v.sprite.frame.name).setDepth(150000);
      }
      if (!v.ghost) continue;
      v.ghost.setVisible(occluded);
      if (!occluded) continue;
      const sp = v.sprite;
      v.ghost.setTexture(sp.texture.key, sp.frame.name).setOrigin(sp.originX, sp.originY)
        .setPosition(v.container.x + sp.x, v.container.y + sp.y).setScale(sp.scaleX, sp.scaleY).setFlipX(sp.flipX)
        .setAlpha(v.id === this.myId ? 0.7 : 0.4);
      if (this.renderer.type === Phaser.WEBGL) v.ghost.setTintFill(v.id === this.myId ? 0xd8c890 : 0x9aa8c0);
    }
  }

  // Plusieurs points du corps (tête, buste, jambes, côtés) : il suffit que l'un soit caché. L'opacité vient d'un
  // masque réduit calculé une fois par texture (opacityMask), pas d'une lecture de la texture à chaque image.
  isOccluded(v) {
    const cx = Math.round(v.container.x), by = Math.round(v.container.y), d = v.container.depth, h = v.h;
    const pts = OCC_PTS;
    for (let i = 0; i < 5; i++) { pts[i][0] = cx + OCC_DX[i]; pts[i][1] = by - h * OCC_F[i]; }
    for (const bl of this.buildings.values()) {
      if (!bl.built) continue;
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
        let mask = null;
        for (const [px, py] of pts) {
          const lx = (px - o.x) / o.scaleX, ly = (py - o.y) / o.scaleY;
          if (lx < 0 || ly < 0 || lx >= o.frame.width || ly >= o.frame.height) continue;
          mask ??= opacityMask(this, key);
          if (!mask) break;
          const sx = (o.frame.cutX + Math.floor(lx)) >> 1, sy = (o.frame.cutY + Math.floor(ly)) >> 1;
          if (mask.bits[sy * mask.w + sx]) return true;
        }
      }
    }
    return false;
  }

  // Nouvelle position serveur d'une entité : départ d'un segment d'interpolation depuis la position affichée.
  retarget(v, x, y) {
    if (v.tx === x && v.ty === y) return;
    v.tx = x; v.ty = y;
    // Téléportation (réapparition) ou changement de zone (porte) : pas de glissade à travers les murs.
    if (Math.hypot(x - v.x, y - v.y) > 4 || this.world.buildingAt(x, y) !== this.world.buildingAt(v.x, v.y)) { v.x = x; v.y = y; }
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
  // Élément cliquable sous un point du monde : [id, vue] ou null.
  // Test en coordonnées écran sur le corps des sprites (priorité : monstre > PNJ > butin > écrit > joueur).
  pickView(wx, wy) {
    let best = null, bestD = this.sys.game.device.input.touch ? 40 : 26;
    for (const [id, v] of this.views) {
      if (id === this.myId || !v.container.visible || (v.kind === 'loot' && v.data?.empty)) continue;
      const d = Math.hypot(wx - v.container.x, wy - (v.container.y - v.h / 2));
      const prio = v.kind === 'monster' ? 0 : v.kind === 'npc' ? 1 : v.kind === 'loot' ? 2 : v.kind === 'lore' ? 3 : 8;
      if (d + prio < bestD) { best = [id, v]; bestD = d + prio; }
    }
    // Portes des bâtiments ouverts (zone voisine), visées au milieu de leur ouverture.
    for (const b of this.world.doors ?? []) {
      if (!this.doorVisible(b)) continue;
      const c = this.doorCenter(b);
      const d = Math.hypot(wx - c.x, wy - c.y);
      if (d + 4 < bestD) { best = [`porte:${b.id}`, { kind: 'door', door: b }]; bestD = d + 4; }
    }
    // Passages vers une autre carte : la dalle au sol (dehors seulement).
    for (const gv of this.space ? [] : this.gateViews ?? []) {
      const c = this.gateCenter(gv.def), d = Math.hypot(wx - c.x, wy - (c.y - 20));
      if (d + 4 < bestD) { best = [`grille:${gv.def.id}`, { kind: 'door', door: gv.def }]; bestD = d + 4; }
    }
    if (!this.space) for (const ps of this.passages ?? []) {
      if (ps.porte ? !this.doorVisible(ps.porte) : !ps.img.visible) continue;
      const c = ps.porte ? this.doorCenter(ps.porte) : ps.img;
      const d = Math.hypot(wx - c.x, wy - c.y);
      if (d + 4 < bestD) { best = [`passage:${ps.def.id}`, { kind: 'door', door: ps.def }]; bestD = d + 4; }
    }
    return best;
  }

  // Porte cliquable : celle du bâtiment où l'on est, ou, dehors, celles qui sont près du champ de la caméra.
  doorVisible(b) {
    if (this.space) return this.space === b.id;
    const v = this.cameras.main.worldView, c = this.doorCenter(b);
    return c.x > v.x - 64 && c.x < v.right + 64 && c.y > v.y - 64 && c.y < v.bottom + 64;
  }

  // Ouverture de la porte, dessinée sur la face du mur (bord bas : face gauche ; bord droit : face droite).
  // Vue de dedans, le mur de devant est rendu bas : l'ouverture aussi.
  // Forme mesurée sur les rendus : début et fin le long du bord (en cases), hauteur et décalage vertical (pixels).
  doorQuad(b) {
    const { door, entry } = b, low = this.space === b.id;
    const f = DOOR_SHAPE[b.id] ?? DOOR_SHAPE.defaut;
    const h = low ? 16 : f.h, lift = low ? 0 : f.lift;
    const [a, c] = entry.y > door.y
      ? [iso(door.x + f.w0, door.y + 1), iso(door.x + f.w1, door.y + 1)]
      : [iso(door.x + 1, door.y + f.w0), iso(door.x + 1, door.y + f.w1)];
    return [{ x: a.x, y: a.y - lift }, { x: c.x, y: c.y - lift }, { x: c.x, y: c.y - lift - h }, { x: a.x, y: a.y - lift - h }];
  }

  doorCenter(b) {
    const q = this.doorQuad(b);
    return { x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 };
  }

  onClick(pointer) {
    // Visée d'un sort de zone : clic gauche = lancer ici (sur le sol ou sur un ennemi), clic droit = annuler.
    if (this.aim) {
      if (pointer.rightButtonDown()) return this.cancelAim();
      const t = unIso(pointer.worldX, pointer.worldY);
      const { onPick } = this.aim;
      this.cancelAim();
      onPick(+t.x.toFixed(2), +t.y.toFixed(2));
      return;
    }
    if (pointer.rightButtonDown()) return;
    const wx = pointer.worldX, wy = pointer.worldY;
    const best = this.pickView(wx, wy);
    if (best) {
      const [id, v] = best;
      if (v.kind === 'door') return this.cb.onClickDoor?.(v.door.id);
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

  // Monstre sous la souris (pour viser avec les touches 1 à 4 sans cliquer d'abord), ou null.
  hoveredMonster() {
    const v = this.hoverId != null && this.views.get(this.hoverId);
    return v && v.kind === 'monster' && !v.data?.dead ? this.hoverId : null;
  }

  // ------------------------------------------------------------ visée des sorts de zone
  // Aperçu au sol sous la souris : cône depuis le personnage (vers la souris) ou cercle centré sur la souris,
  // rouge si le point est hors de portée. onPick(x, y) reçoit le point visé, en cases.
  startAim(id, def, onPick) {
    this.cancelAim();
    // Repère de visée : par-dessus tout, obscurité comprise (voir overDark), assez transparent pour laisser voir
    // les monstres pris dans la zone. Redessiné à chaque image (update) : il suit la caméra et le personnage.
    this.aim = { id, def, onPick, gfx: this.overDark(this.add.graphics()) };
    this.game.canvas.dataset.cur = 'attaque';
    const p = this.input.activePointer;
    this.drawAim(p ? unIso(p.worldX, p.worldY) : null);
  }

  cancelAim() {
    if (!this.aim) return;
    this.aim.gfx.destroy();
    this.aim = null;
    delete this.game.canvas.dataset.cur;
  }

  // L'obscurité n'est vue que par la caméra d'interface, rendue après celle du monde : pour passer par-dessus,
  // un objet doit être rendu par elle seule, en coordonnées écran (screenPt).
  overDark(o) {
    o.setDepth(AREA_DEPTH);
    o.cameraFilter = 0;
    this.cameras.main.ignore(o);
    return o;
  }

  screenPt(q) {
    const cam = this.cameras.main, p = iso(q.x, q.y);
    return { x: (p.x - cam.worldView.x) * cam.zoom, y: (p.y - cam.worldView.y) * cam.zoom };
  }

  // Points de la forme (en cases) : cône du SRD (aussi large au bout que long) ou cercle.
  static areaShape(def, from, to) {
    const pts = [];
    if (def.shape === 'cone') {
      const a = Math.atan2(to.y - from.y, to.x - from.x), half = Math.atan(0.5);
      pts.push({ x: from.x, y: from.y });
      for (let i = 0; i <= 12; i++) {
        const t = a - half + (2 * half * i) / 12;
        pts.push({ x: from.x + Math.cos(t) * def.size, y: from.y + Math.sin(t) * def.size });
      }
    } else {
      for (let i = 0; i < 32; i++) {
        const t = (i / 32) * Math.PI * 2;
        pts.push({ x: to.x + Math.cos(t) * def.size, y: to.y + Math.sin(t) * def.size });
      }
    }
    return pts;
  }

  drawAim(t) {
    const a = this.aim;
    const me = this.views.get(this.myId);
    if (!a || !t || !me) return;
    a.at = t;
    const from = { x: me.x, y: me.y };
    const far = a.def.shape === 'circle' && Math.hypot(t.x - from.x, t.y - from.y) > a.def.range;
    const color = far ? 0xc0392b : a.def.fx === 'tonnerre' ? 0x9fc4ff : 0xff8a3a;
    const pts = WorldScene.areaShape(a.def, from, t).map((q) => this.screenPt(q));
    a.gfx.clear().fillStyle(color, 0.22).fillPoints(pts, true).lineStyle(2, color, 0.85).strokePoints(pts, true);
    if (a.def.shape === 'circle') {
      // Portée du sort : cercle discret autour du personnage.
      const ring = WorldScene.areaShape({ shape: 'circle', size: a.def.range }, from, from).map((q) => this.screenPt(q));
      a.gfx.lineStyle(1, 0xc9a45c, 0.4).strokePoints(ring, true);
    }
  }

  // Effet d'un sort de zone (message 'zone' du serveur) : la forme s'embrase (feu) ou une onde s'élargit (tonnerre).
  showZone(m) {
    if (!this.ready) return;
    const def = { shape: m.shape, size: m.size };
    const fire = m.fx === 'feu';
    const color = fire ? 0xff7a2a : 0xbcd4ff;
    // Le sort éclaire : il passe par-dessus l'obscurité (coordonnées écran, le lanceur ne bouge pas pendant l'effet).
    const g = this.overDark(this.add.graphics());
    const pts = WorldScene.areaShape(def, { x: m.x, y: m.y }, { x: m.tx, y: m.ty }).map((q) => this.screenPt(q));
    g.fillStyle(color, fire ? 0.55 : 0.35).fillPoints(pts, true).lineStyle(3, fire ? 0xffd27a : 0xffffff, 0.9).strokePoints(pts, true);
    if (this.renderer.type === Phaser.WEBGL) g.setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: g, alpha: 0, duration: 650, ease: 'Cubic.easeIn', onComplete: () => g.destroy() });
    if (fire) {
      // Langues de feu : quelques flammèches qui montent dans le cône.
      for (let i = 0; i < 14; i++) {
        const k = 0.3 + Math.random() * 0.7, s = (Math.random() - 0.5) * 0.9;
        const a = Math.atan2(m.ty - m.y, m.tx - m.x) + s * Math.atan(0.5) * 2;
        const q = this.screenPt({ x: m.x + Math.cos(a) * m.size * k, y: m.y + Math.sin(a) * m.size * k });
        const f = this.overDark(this.add.ellipse(q.x, q.y, 10, 16, i % 2 ? 0xffb347 : 0xff5a1a, 0.9));
        this.tweens.add({ targets: f, y: q.y - 30 - Math.random() * 20, scale: 0.2, alpha: 0, duration: 450 + Math.random() * 300, onComplete: () => f.destroy() });
      }
    } else {
      // Onde de choc : un anneau qui s'élargit depuis le centre, et la caméra qui tremble un peu.
      const c = this.screenPt({ x: m.tx, y: m.ty }), z = this.cameras.main.zoom;
      const w = m.size * TW * Math.SQRT2 * z, h = m.size * TH * Math.SQRT2 * z;
      const ring = this.overDark(this.add.ellipse(c.x, c.y, w * 0.3, h * 0.3).setStrokeStyle(4, 0xffffff, 0.9));
      this.tweens.add({ targets: ring, scaleX: 3.4, scaleY: 3.4, alpha: 0, duration: 500, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.cameras.main.shake(180, 0.004); // pas avec « réduire les animations »
    }
  }

  // Projectile (flèche, carreau, trait de feu) qui vole de l'attaquant à la cible ; onArrive à l'impact.
  shoot(kind, s, v, onArrive) {
    const x0 = s.container.x, y0 = s.container.y - s.h * 0.6;
    const x1 = v.container.x, y1 = v.container.y - v.h / 2;
    const d = Math.hypot(x1 - x0, y1 - y0);
    const g = this.add.graphics().setDepth(99995).setPosition(x0, y0).setRotation(Math.atan2(y1 - y0, x1 - x0));
    if (kind === 'feu') {
      g.fillStyle(0xff5a1a, 0.5).fillEllipse(-6, 0, 22, 8).fillStyle(0xffd27a, 1).fillCircle(0, 0, 4);
      if (this.renderer.type === Phaser.WEBGL) g.setBlendMode(Phaser.BlendModes.ADD);
    } else {
      const len = kind === 'carreau' ? 12 : 18;
      g.lineStyle(2, 0x6a4a2e, 1).lineBetween(-len, 0, 0, 0);                  // fût
      g.fillStyle(0xc8ccd2, 1).fillTriangle(0, -3, 0, 3, 5, 0);                 // pointe
      g.fillStyle(kind === 'carreau' ? 0x3a3a3a : 0xe8e0c8, 1).fillTriangle(-len, 0, -len - 4, -3, -len + 3, 0).fillTriangle(-len, 0, -len - 4, 3, -len + 3, 0); // empennage
    }
    // Petite courbe vers le haut pour une flèche (tir en cloche), droit pour le reste.
    const arc = kind === 'fleche' ? Math.min(40, d * 0.15) : 0;
    const dur = Math.max(120, (d / 700) * 1000);
    this.tweens.addCounter({
      from: 0, to: 1, duration: dur,
      onUpdate: (tw) => {
        const k = tw.getValue();
        const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k - Math.sin(Math.PI * k) * arc;
        const dy = (y1 - y0) - Math.cos(Math.PI * k) * Math.PI * arc;
        g.setPosition(x, y).setRotation(Math.atan2(dy, x1 - x0));
      },
      onComplete: () => { g.destroy(); onArrive(); },
    });
  }

  // ------------------------------------------------------------ contours des éléments interactifs
  // Contour (lueur serrée autour de la silhouette) sur ce qu'on peut cliquer : au survol de la souris, ou sur tout
  // ce qui est à l'écran tant que le joueur le demande (Tab maintenue, bouton « Révéler » sur téléphone).
  onHover(pointer) {
    if (this.aim) {
      // Pendant la visée : l'aperçu suit la souris, curseur d'attaque, pas d'infobulle.
      this.aim.at = unIso(pointer.worldX, pointer.worldY);
      this.drawAim(this.aim.at);
      this.game.canvas.dataset.cur = 'attaque';
      this.cb.onHover?.(null);
      return;
    }
    const best = this.pickView(pointer.worldX, pointer.worldY);
    this.hoverId = best ? best[0] : null;
    this.game.canvas.style.cursor = best ? 'pointer' : '';
    // Curseurs du jeu (client/curseurs.js) : épée sur un ennemi, bulle sur un PNJ, bourse, parchemin, porte…
    if (best) this.game.canvas.dataset.cur = sceneCursor(best[1].kind); else delete this.game.canvas.dataset.cur;
    // Infobulle (client/main.js) : ce qu'on survole, et où est la souris à l'écran.
    const v = best?.[1];
    this.cb.onHover?.(v && best[0] !== this.myId ? { kind: v.kind, data: v.data ?? null, door: v.door ?? null } : null, pointer.event?.clientX, pointer.event?.clientY);
  }

  setRevealAll(on) { this.revealAll = !!on; }

  // Appelé à chaque image : n'allume ou n'éteint un contour que si son état change.
  updateHighlights() {
    for (const [id, v] of this.views) {
      const want = id !== this.myId && !v.data?.dead && !(v.kind === 'loot' && v.data?.empty) && v.container.visible && (this.revealAll || this.hoverId === id);
      if (!!v.lit !== want) this.setHighlight(v, want);
    }
    // Ce qu'on survolait a disparu (tas vidé, monstre tombé) : curseur et infobulle s'effacent avec lui.
    if (this.hoverId && !this.views.has(this.hoverId) && !/^(porte|passage|grille):/.test(String(this.hoverId))) { this.hoverId = null; this.game.canvas.style.cursor = ''; delete this.game.canvas.dataset.cur; this.cb.onHover?.(null); }
    for (const b of this.world.doors ?? []) {
      const want = this.doorVisible(b) && (this.revealAll || this.hoverId === `porte:${b.id}`);
      const g = this.doorMarks?.get(b.id);
      if (!want) { g?.setVisible(false); continue; }
      this.doorMarks ??= new Map();
      const key = `${this.space === b.id ? 1 : 0}`;
      if (!g || g.key !== key) { g?.destroy(); this.doorMarks.set(b.id, this.drawDoorMark(b, key)); }
      else g.setVisible(true);
    }
    // Grilles : le plan des barreaux cerné de lumière, comme une porte.
    for (const gv of this.gateViews ?? []) {
      const want = !this.space && (this.revealAll || this.hoverId === `grille:${gv.def.id}`);
      if (want && !gv.mark) {
        const cs = gv.def.cells, xs = cs.map(([x]) => x), ys = cs.map(([, y]) => y);
        const vertical = new Set(xs).size === 1;
        const a = iso(vertical ? xs[0] + 0.5 : Math.min(...xs), vertical ? Math.min(...ys) : ys[0] + 0.5);
        const b = iso(vertical ? xs[0] + 0.5 : Math.max(...xs) + 1, vertical ? Math.max(...ys) + 1 : ys[0] + 0.5);
        const h = 48, q = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }, { x: b.x, y: b.y - h }, { x: a.x, y: a.y - h }];
        gv.mark = this.add.graphics().setDepth(gv.gfx.depth + 1);
        gv.mark.fillStyle(HIGHLIGHT.door, 0.12).fillPoints(q, true).lineStyle(4, HIGHLIGHT.door, 0.25).strokePoints(q, true)
          .lineStyle(1.5, HIGHLIGHT.door, 0.95).strokePoints(q, true);
      }
      gv.mark?.setVisible(want);
    }
    for (const ps of this.passages ?? []) {
      const want = !this.space && (this.revealAll || this.hoverId === `passage:${ps.def.id}`);
      if (want && !ps.mark && ps.porte) ps.mark = this.drawDoorMark(ps.porte, 'porte'); // l'ouverture cernée, comme l'église
      else if (want && !ps.mark) {
        const c = iso(ps.def.x, ps.def.y), pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([dx, dy]) => iso(ps.def.x + dx, ps.def.y + dy));
        ps.mark = this.add.graphics().setDepth((ps.def.x + ps.def.y) * 10 + 2);
        ps.mark.lineStyle(4, HIGHLIGHT.door, 0.25).strokePoints(pts, true).lineStyle(1.5, HIGHLIGHT.door, 0.95).strokePoints(pts, true);
        ps.mark.c = c;
      }
      ps.mark?.setVisible(want && (!ps.porte || this.doorVisible(ps.porte)));
    }
  }

  // Contour d'une porte : son ouverture cernée de lumière (le bâtiment est une image : pas de sprite à détourer).
  drawDoorMark(b, key) {
    const q = this.doorQuad(b), color = HIGHLIGHT.door;
    // Juste au-dessus de la bande du bâtiment qui porte la porte : un bâtiment situé devant la cache.
    // (une porte plus large qu'une case, comme le portail de l'église, prend la profondeur de la case la plus avancée).
    const f = DOOR_SHAPE[b.id] ?? DOOR_SHAPE.defaut;
    const g = this.add.graphics().setDepth((b.door.x + b.door.y + Math.max(1, Math.ceil(f.w1))) * 10 + 6);
    g.fillStyle(color, 0.18).fillPoints(q, true);
    g.lineStyle(4, color, 0.25).strokePoints(q, true);
    g.lineStyle(1.5, color, 0.95).strokePoints(q, true);
    g.key = key;
    return g;
  }

  // Changement de zone (porte franchie) : fondu depuis le noir, comme le chargement d'une zone dans Baldur's Gate.
  enterArea() {
    this.cameras.main.fadeIn(450, 0, 0, 0);
    for (const g of this.doorMarks?.values() ?? []) g.destroy();
    this.doorMarks = null;
  }

  setHighlight(v, on) {
    v.lit = on;
    const color = HIGHLIGHT[v.kind] ?? 0xffffff;
    // Écrit : sa lueur au sol se rallume aussi (même déjà lu).
    if (v.kind === 'lore') v.glow.setVisible(on || !v.data?.read);
    // Écrit déjà dessiné dans le rendu d'un bâtiment (pas d'image à détourer) : anneau au sol, comme le cercle de cible.
    if (v.baked) {
      if (!v.mark) { v.mark = this.add.ellipse(0, 0, 44, 22).setStrokeStyle(2, color); v.container.addAt(v.mark, 0); }
      v.mark.setVisible(on);
      return;
    }
    const fx = v.sprite.preFX; // WebGL seulement ; en Canvas, une teinte claire fait office de contour
    if (!fx) { if (on) v.sprite.setTint(0xfff0c0); else v.sprite.setTint(stateTint(v.data)); return; }
    if (!v.outline) { fx.setPadding(8); v.outline = fx.addGlow(color, 5, 0, false, 0.1, 6); }
    v.outline.active = on;
  }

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

  showFx(m) {
    if (!this.ready) return;
    const { kind, src, dst, amount, proj, aoe } = m;
    const v = this.views.get(dst);
    if (!v) return;
    const s = this.views.get(src);
    // Tir à distance : le projectile vole jusqu'à la cible, les dégâts s'affichent à l'impact.
    if (proj && s && s !== v && !m.flown) {
      this.playAttack(s, v);
      return this.shoot(proj, s, v, () => this.showFx({ ...m, flown: true }));
    }
    if (s && s !== v && kind !== 'heal' && !proj && !aoe) this.playAttack(s, v);
    if (s && s !== v && s.kind === 'player' && kind !== 'heal' && !proj && !aoe) {
      // Petite traînée entre l'attaquant et la cible.
      const line = this.add.line(0, 0, s.container.x, s.container.y - s.h / 2, v.container.x, v.container.y - v.h / 2, 0xc9a45c, 0.5).setOrigin(0).setDepth(99990);
      this.tweens.add({ targets: line, alpha: 0, duration: 250, onComplete: () => line.destroy() });
    }
    const text = kind === 'miss' ? 'raté' : kind === 'heal' ? `+${amount}` : `${amount}`;
    const color = kind === 'miss' ? '#9a9a9a' : kind === 'heal' ? '#7fdf6a' : kind === 'crit' ? '#ffb347' : (v.kind === 'player' ? '#ff6b5b' : '#ffffff');
    // Sur téléphone : plus petit, monte moins haut et s'efface plus vite (sinon il couvre les ennemis situés derrière la cible).
    const touch = touchUi();
    const t = this.add.text(v.container.x + (Math.random() * 16 - 8), v.container.y - v.h - 10, text, {
      fontFamily: 'Georgia', fontSize: kind === 'crit' ? (touch ? '17px' : '20px') : (touch ? '13px' : '15px'), color, stroke: '#000', strokeThickness: 3, fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(99999);
    this.tweens.add({ targets: t, y: t.y - (touch ? 22 : 34), alpha: 0, duration: touch ? 750 : 1000, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
    if (kind !== 'miss' && kind !== 'heal') {
      v.sprite.setTintFill(0xffffff);
      this.time.delayedCall(80, () => { if (v.sprite.active) v.sprite.setTint(stateTint(v.data)); });
    }
  }
}

export function startGame(parent, callbacks) {
  const scene = new WorldScene(callbacks);
  const game = new Phaser.Game({
    type: new URLSearchParams(location.search).has('canvas') ? Phaser.CANVAS : Phaser.AUTO, parent, backgroundColor: '#0b0d10',
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    scene, render: { antialias: true }, disableContextMenu: true,
  });
  // Contexte WebGL perdu (mémoire, pilote, retour de veille) : les textures générées et l'obscurité sont perdues,
  // la reprise à chaud n'est pas fiable. Message, puis rechargement : la partie est sauvegardée à la fermeture de la page.
  game.events.once('ready', () => {
    const canvas = game.canvas;
    if (!canvas || game.renderer?.type !== Phaser.WEBGL) return; // sans effet en Canvas
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      scene.contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      const note = document.createElement('div');
      note.textContent = 'L’affichage a été interrompu. Rechargement…';
      note.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#0b0d10;color:#e8d9a8;font:18px serif;z-index:99999';
      document.body.append(note);
      setTimeout(() => location.reload(), 600);
    });
  });
  if (new URLSearchParams(location.search).has('debug')) window.__scene = scene;
  return scene;
}
