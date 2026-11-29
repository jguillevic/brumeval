// Rendu isométrique avec Phaser 3. Le client n'a aucune autorité : il affiche
// l'état envoyé par le serveur et transmet les clics.
import Phaser from 'phaser';
import { buildWorld, T } from '../shared/map.js';
import { MONSTERS } from '../shared/monsters.js';

const TW = 64, TH = 32;
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });
const unIso = (sx, sy) => ({ x: (sx / (TW / 2) + sy / (TH / 2)) / 2, y: (sy / (TH / 2) - sx / (TW / 2)) / 2 });

// Palette « fantasy sombre » : couleurs désaturées.
const GROUND = {
  [T.GRASS]: [0x2f3a2a, 0x2c3727, 0x33402d],
  [T.PATH]: [0x5a4f3e, 0x564b3a, 0x5e5341],
  [T.WATER]: [0x16222c, 0x18252f, 0x152029],
  [T.FLOOR]: [0x4a4744, 0x464340, 0x4e4b47],
  [T.DEAD]: [0x2e2a28, 0x332d2a, 0x2a2725],
  [T.DIRT]: [0x4a3d2c, 0x463a2a, 0x4f412f],
};
const CLASS_COLORS = { guerrier: 0x9a3b32, magicien: 0x3d4f9a, clerc: 0xc9b46a };

class WorldScene extends Phaser.Scene {
  constructor(callbacks) {
    super('world');
    this.cb = callbacks;
    this.world = buildWorld();
    this.views = new Map(); // id -> vue (joueurs, monstres, butin)
    this.myId = null;
    this.targetId = null;
  }

  create() {
    this.makeTextures();
    this.drawMap();
    this.cameras.main.setBackgroundColor('#0b0d10');
    this.cameras.main.setZoom(Math.min(this.scale.width, this.scale.height) < 600 ? 1 : 1.25);
    const dbg = new URLSearchParams(location.search);
    if (this.renderer.type === Phaser.WEBGL && !dbg.has('novfx')) this.cameras.main.postFX.addVignette(0.5, 0.5, 0.85, 0.45);
    if (!dbg.has('noash')) this.makeAsh();
    this.ring = this.add.ellipse(0, 0, 44, 22).setStrokeStyle(2, 0xc9a45c).setVisible(false).setDepth(1);
    this.input.on('pointerdown', (p) => this.onClick(p));
    this.scale.on('resize', () => this.cameras.main.setSize(this.scale.width, this.scale.height));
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
    block('wall', 0x5d5953, 0x3d3a36, 0x4a4641, 30);
    block('temple', 0x6e5a3e, 0x4a3b28, 0x574632, 46);

    // Arbre : tronc + houppier sombre.
    g.clear();
    g.fillStyle(0x000000, 0.25).fillEllipse(32, 86, 40, 14);
    g.fillStyle(0x3a2a1c).fillRect(28, 58, 8, 28);
    g.fillStyle(0x1c2a1f).fillCircle(32, 40, 22);
    g.fillStyle(0x223326).fillCircle(24, 32, 15);
    g.fillStyle(0x283b2c).fillCircle(38, 26, 13);
    g.generateTexture('tree', 64, 96);

    // Tombe.
    g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(32, 40, 26, 8);
    g.fillStyle(0x6a6762).fillRoundedRect(24, 14, 16, 26, { tl: 8, tr: 8, bl: 0, br: 0 });
    g.fillStyle(0x4a4844).fillRect(30, 20, 4, 12).fillRect(27, 23, 10, 3);
    g.generateTexture('grave', 64, 48);

    // Personnages (silhouette générique colorée par classe).
    const humanoid = (key, body, head = 0xc8a888, h = 44) => {
      g.clear();
      g.fillStyle(body).fillRoundedRect(8, h - 30, 16, 26, 5);
      g.fillStyle(0x000000, 0.35).fillRect(8, h - 10, 16, 6);
      g.fillStyle(head).fillCircle(16, h - 34, 7);
      g.generateTexture(key, 32, h);
    };
    for (const [cls, color] of Object.entries(CLASS_COLORS)) humanoid(`pc_${cls}`, color);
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
    g.clear();
    g.fillStyle(0xbab2a6).fillCircle(2, 2, 2);
    g.generateTexture('ash', 4, 4);
    g.destroy();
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
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = tiles[y * W + x];
      const groundType = GROUND[t] ? t : (t === T.WALL || t === T.TEMPLE ? T.FLOOR : t === T.GRAVE ? T.DEAD : T.GRASS);
      const v = (x * 7 + y * 13) % 3;
      const p = iso(x, y);
      const ch = chunkFor(x, y);
      ch.rt.drawFrame(`g${groundType}_${v}`, undefined, p.x - TW / 2 - ch.ox, p.y - ch.oy);
      // Objets en hauteur : sprites séparés pour le tri de profondeur.
      const base = iso(x + 1, y + 1);
      const depth = (x + y + 1) * 10;
      if (t === T.TREE) this.add.image(base.x, base.y - 6, 'tree').setOrigin(0.5, 1).setDepth(depth).setAlpha(0.97);
      else if (t === T.WALL) this.add.image(base.x, base.y, 'wall').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.TEMPLE) this.add.image(base.x, base.y, 'temple').setOrigin(0.5, 1).setDepth(depth);
      else if (t === T.GRAVE) this.add.image(base.x, base.y - 8, 'grave').setOrigin(0.5, 1).setDepth(depth);
    }
    const tp = iso(this.world.temple.x, this.world.temple.y - 1.6);
    this.add.text(tp.x, tp.y - 60, 'Temple de Cendrefort', { fontFamily: 'Georgia', fontSize: '12px', color: '#c9a45c' })
      .setOrigin(0.5).setDepth(99999).setAlpha(0.8);
  }

  makeAsh() {
    // Cendres qui tombent, attachées à la caméra.
    this.add.particles(0, 0, 'ash', {
      x: { min: 0, max: 2000 }, y: -10, lifespan: 9000, speedY: { min: 15, max: 35 }, speedX: { min: -10, max: 10 },
      scale: { min: 0.3, max: 0.9 }, alpha: { start: 0.5, end: 0 }, frequency: 120, quantity: 1,
    }).setScrollFactor(0).setDepth(100000);
  }

  // ------------------------------------------------------------ état serveur
  setMyId(id, name) { this.myId = id; if (name) this.myName = name; }

  applyState(state) {
    if (!this.ready) { this.pending = state; return; }
    const seen = new Set();
    for (const p of state.players) { seen.add(p.id); this.upsert(p.id, 'player', p); }
    for (const m of state.monsters) { seen.add(m.id); this.upsert(m.id, 'monster', m); }
    for (const l of state.loot) { seen.add(l.id); this.upsert(l.id, 'loot', l); }
    for (const [id, v] of this.views) if (!seen.has(id)) { v.container.destroy(); this.views.delete(id); }
    const me = state.players.find((p) => p.id === this.myId);
    if (me) {
      this.targetId = me.target ?? (this.views.has(this.targetId) ? this.targetId : null);
      const v = this.views.get(this.myId);
      if (v && !this.followed) { this.cameras.main.startFollow(v.container, true, 0.12, 0.12); this.followed = true; }
    }
  }

  upsert(id, kind, data) {
    let v = this.views.get(id);
    if (!v) {
      const c = this.add.container(0, 0);
      let sprite;
      if (kind === 'player') sprite = this.add.image(0, 0, `pc_${data.cls}`).setOrigin(0.5, 1);
      else if (kind === 'monster') sprite = this.add.image(0, 0, `mob_${data.type}`).setOrigin(0.5, 1);
      else sprite = this.add.image(0, 0, data.corpse ? 'corpse' : 'loot').setOrigin(0.5, 0.8);
      const shadow = this.add.ellipse(0, 0, 26, 10, 0x000000, 0.35);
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
        const label = this.add.text(0, -sprite.height - 14, '', { fontFamily: 'Georgia', fontSize: '11px', color, stroke: '#000', strokeThickness: 3 }).setOrigin(0.5);
        const bar = this.add.graphics();
        c.add([label, bar]);
        v = { container: c, sprite, label, bar, kind, x: data.x, y: data.y, h: sprite.height };
      } else {
        const text = data.corpse ? data.label : (data.summary || data.label);
        const label = this.add.text(0, -40, text, {
          fontFamily: 'Georgia', fontSize: '12px', color: data.corpse ? '#ff9a8a' : '#ffe08a',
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
    v.tx = data.x; v.ty = data.y;
    if (v.label && kind !== 'loot') {
      v.label.setText(kind === 'player' ? `${data.name} (${data.level})` : data.name);
      v.bar.clear();
      const w = 34, ratio = Math.max(0, data.hp / data.hpMax);
      v.bar.fillStyle(0x000000, 0.6).fillRect(-w / 2, -v.h - 6, w, 4);
      v.bar.fillStyle(kind === 'player' ? 0x6fae5a : 0xb13a2f).fillRect(-w / 2, -v.h - 6, w * ratio, 4);
      v.sprite.setAlpha(data.dead ? 0.25 : 1);
      v.sprite.setAngle(data.prone ? 80 : 0);
      v.sprite.setTint(data.paralyzed ? 0x8899ff : 0xffffff);
    }
  }

  update(_, delta) {
    const k = Math.min(1, delta / 90);
    for (const v of this.views.values()) {
      v.x += (v.tx - v.x) * k; v.y += (v.ty - v.y) * k;
      const p = iso(v.x, v.y);
      v.container.setPosition(p.x, p.y);
      v.container.setDepth((v.x + v.y) * 10 + (v.kind === 'loot' ? 6 : 1));
    }
    const t = this.targetId && this.views.get(this.targetId);
    this.ring.setVisible(!!t);
    if (t) this.ring.setPosition(t.container.x, t.container.y).setDepth(t.container.depth - 1);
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
      const prio = v.kind === 'monster' ? 0 : v.kind === 'loot' ? 2 : 8;
      if (d + prio < bestD) { best = [id, v]; bestD = d + prio; }
    }
    if (best) {
      const [id, v] = best;
      if (v.kind === 'monster') { this.targetId = id; return this.cb.onClickMonster(id); }
      if (v.kind === 'loot') return this.cb.onClickLoot(id);
      if (v.kind === 'player') return this.cb.onClickPlayer(id);
    }
    this.targetId = null;
    const t = unIso(wx, wy);
    this.cb.onClickGround(t.x, t.y);
    this.pulse(wx, wy);
  }

  clearTarget() { this.targetId = null; }

  pulse(x, y) {
    const e = this.add.ellipse(x, y, 30, 15).setStrokeStyle(1.5, 0xc9a45c).setDepth(5);
    this.tweens.add({ targets: e, scale: 0.2, alpha: 0, duration: 400, onComplete: () => e.destroy() });
  }

  showFx({ kind, src, dst, amount }) {
    if (!this.ready) return;
    const v = this.views.get(dst);
    if (!v) return;
    const s = this.views.get(src);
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
