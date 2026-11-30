// Objets de décor du bourg (DECOR de shared/map.js) dessinés en attendant leurs rendus Blender
// (client/assets/prerendu/batiments/_props, voir docs/village-spec.md §2) : volumes simples, couleurs éteintes.
// Chaque texture « ph_<clé>[_<variante>] » a son point d'ancrage au centre de la première case, au sol.
const OX = 96, OY = 120, TEXW = 192, TEXH = 160;
// Point (u, v) en cases depuis le centre de la première case, z en pixels au-dessus du sol.
const P = (u, v, z = 0) => ({ x: OX + (u - v) * 32, y: OY + (u + v) * 16 - z });

// Prisme : dessus, face gauche (bord v1, tournée vers +y) et face droite (bord u1, tournée vers +x).
function box(g, u0, v0, u1, v1, z0, z1, [top, left, right], edge = 0x0a0806) {
  g.fillStyle(left).fillPoints([P(u0, v1, z0), P(u1, v1, z0), P(u1, v1, z1), P(u0, v1, z1)], true);
  g.fillStyle(right).fillPoints([P(u1, v1, z0), P(u1, v0, z0), P(u1, v0, z1), P(u1, v1, z1)], true);
  g.fillStyle(top).fillPoints([P(u0, v0, z1), P(u1, v0, z1), P(u1, v1, z1), P(u0, v1, z1)], true);
  g.lineStyle(1, edge, 0.7).strokePoints([P(u0, v1, z1), P(u0, v1, z0), P(u1, v1, z0), P(u1, v0, z0), P(u1, v0, z1), P(u0, v0, z1)], true);
}
function barrel(g, u, v, h = 22, r = 9) {
  const b = P(u, v, 0), t = P(u, v, h);
  g.fillStyle(0x3a2a1a).fillRect(b.x - r, t.y, r * 2, b.y - t.y);
  g.fillStyle(0x2a1c12).fillEllipse(b.x, b.y, r * 2, r);
  g.fillStyle(0x4e3824).fillEllipse(t.x, t.y, r * 2, r);
  g.fillStyle(0x1a1410).fillRect(b.x - r, t.y + h * 0.25, r * 2, 2).fillRect(b.x - r, t.y + h * 0.7, r * 2, 2);
}
const shadow = (g, u0, v0, u1, v1) => g.fillStyle(0x000000, 0.3).fillPoints([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], true);
const WOOD = [0x5a4028, 0x33241a, 0x3e2c1c], STONE = [0x5a5650, 0x3a3834, 0x48443e];
const AWNINGS = [[0x6a2a22, 0x8a6a4a], [0x4a5a2a, 0x8a7a5a], [0x7a5a22, 0x5a4a3a]];

const DRAW = {
  etal(g, variant) {
    const [c1, c2] = AWNINGS[variant % AWNINGS.length];
    shadow(g, -0.45, -0.4, 1.45, 0.45);
    box(g, -0.35, -0.2, 1.35, 0.3, 0, 16, WOOD);
    const goods = [[0x7a6a3a, 0x5a6a2a, 0x8a4a2a], [0x6a4a5a, 0x5a5a7a, 0x8a7a6a], [0x7a5a3a, 0x6a4a2a, 0x8a6a4a]][variant % 3];
    for (let i = 0; i < 7; i++) { const p = P(-0.2 + i * 0.22, 0.05, 18); g.fillStyle(goods[i % 3]).fillEllipse(p.x, p.y, 9, 5); }
    g.lineStyle(2, 0x2a1c12);
    for (const [u, v] of [[-0.4, -0.35], [1.4, -0.35], [-0.4, 0.4], [1.4, 0.4]]) { const a = P(u, v, 0), b = P(u, v, 48); g.lineBetween(a.x, a.y, b.x, b.y); }
    // Auvent rayé.
    for (let i = 0; i < 6; i++) {
      const u0 = -0.5 + i / 3, u1 = u0 + 1 / 3;
      g.fillStyle(i % 2 ? c2 : c1).fillPoints([P(u0, -0.45, 52), P(u1, -0.45, 52), P(u1, 0.5, 40), P(u0, 0.5, 40)], true);
    }
    g.lineStyle(1, 0x0a0806, 0.8).strokePoints([P(-0.5, -0.45, 52), P(1.5, -0.45, 52), P(1.5, 0.5, 40), P(-0.5, 0.5, 40)], true);
  },
  charrette(g) {
    shadow(g, -0.5, -0.35, 1.5, 0.35);
    box(g, -0.3, -0.28, 1.25, 0.28, 10, 22, WOOD);
    const s1 = P(1.25, 0, 12), s2 = P(1.9, 0, 6);
    g.lineStyle(2, 0x2a1c12).lineBetween(s1.x, s1.y, s2.x, s2.y);
    for (const u of [0.15, 0.85]) { const c = P(u, 0.32, 11); g.fillStyle(0x1e1610).fillEllipse(c.x, c.y, 18, 22).fillStyle(0x3a2a1a).fillEllipse(c.x, c.y, 6, 7); }
    const s = P(0.4, -0.05, 24); g.fillStyle(0x6a5a3a).fillEllipse(s.x, s.y, 20, 9);
  },
  tonneaux(g) { shadow(g, -0.45, -0.45, 0.45, 0.45); barrel(g, 0.15, -0.2); barrel(g, -0.15, 0.15); },
  caisses(g) { shadow(g, -0.45, -0.45, 0.45, 0.45); box(g, -0.35, -0.3, 0.2, 0.25, 0, 16, WOOD); box(g, 0.05, -0.35, 0.4, 0.0, 0, 12, WOOD); box(g, -0.25, -0.2, 0.1, 0.15, 16, 28, WOOD); },
  botte_foin(g) { shadow(g, -0.4, -0.3, 0.4, 0.3); box(g, -0.35, -0.25, 0.35, 0.25, 0, 16, [0x8a7a44, 0x5a4e2a, 0x6e6034]); },
  tas_bois(g) {
    shadow(g, -0.45, -0.35, 0.45, 0.35);
    box(g, -0.4, -0.25, 0.4, 0.25, 0, 18, [0x4a3420, 0x3a2818, 0x4a3420]);
    for (let i = 0; i < 6; i++) { const p = P(-0.3 + (i % 3) * 0.28, 0.25, 4 + Math.floor(i / 3) * 8); g.fillStyle(0x7a5e3a).fillEllipse(p.x, p.y, 7, 6); }
  },
  banc(g) {
    shadow(g, -0.4, -0.15, 0.4, 0.15);
    for (const u of [-0.3, 0.3]) box(g, u - 0.04, -0.1, u + 0.04, 0.1, 0, 8, WOOD);
    box(g, -0.4, -0.12, 0.4, 0.12, 8, 11, WOOD);
  },
  abreuvoir(g) {
    shadow(g, -0.45, -0.35, 1.45, 0.35);
    box(g, -0.4, -0.3, 1.4, 0.3, 0, 13, STONE);
    g.fillStyle(0x10181e).fillPoints([P(-0.3, -0.2, 13), P(1.3, -0.2, 13), P(1.3, 0.2, 13), P(-0.3, 0.2, 13)], true);
  },
  lanterne(g) {
    shadow(g, -0.15, -0.15, 0.15, 0.15);
    box(g, -0.08, -0.08, 0.08, 0.08, 0, 4, STONE);
    const a = P(0, 0, 4), b = P(0, 0, 54);
    g.lineStyle(3, 0x1e1a16).lineBetween(a.x, a.y, b.x, b.y);
    g.fillStyle(0x1e1a16).fillRect(b.x - 6, b.y - 2, 12, 3);
    g.fillStyle(0xd8a050).fillRect(b.x - 4, b.y - 12, 8, 10);
    g.lineStyle(1, 0x1e1a16).strokeRect(b.x - 4, b.y - 12, 8, 10);
    g.fillStyle(0x1e1a16).fillTriangle(b.x - 6, b.y - 12, b.x + 6, b.y - 12, b.x, b.y - 18);
  },
  arbre_village(g, variant) {
    const c = P(0, 0), s = 0.9 + (variant % 3) * 0.1;
    g.fillStyle(0x000000, 0.28).fillEllipse(c.x, c.y, 50 * s, 18 * s);
    g.fillStyle(0x2e2014).fillRect(c.x - 4, c.y - 44 * s, 8, 44 * s);
    const greens = [[0x1c2a1a, 0x223220, 0x2a3a24], [0x26281a, 0x2e321e, 0x363a22], [0x1e2a22, 0x243228, 0x2c3a2c]][variant % 3];
    g.fillStyle(greens[0]).fillCircle(c.x, c.y - 62 * s, 26 * s);
    g.fillStyle(greens[1]).fillCircle(c.x - 12 * s, c.y - 72 * s, 18 * s);
    g.fillStyle(greens[2]).fillCircle(c.x + 10 * s, c.y - 80 * s, 15 * s);
  },
  palissade_x(g) {
    for (let i = 0; i < 4; i++) { const u = -0.45 + i * 0.3; box(g, u, -0.04, u + 0.12, 0.04, 0, 22 + (i % 2) * 3, WOOD); }
    const a = P(-0.5, 0, 14), b = P(0.5, 0, 14); g.lineStyle(2, 0x2a1c12).lineBetween(a.x, a.y, b.x, b.y);
  },
  palissade_y(g) {
    for (let i = 0; i < 4; i++) { const v = -0.45 + i * 0.3; box(g, -0.04, v, 0.04, v + 0.12, 0, 22 + (i % 2) * 3, WOOD); }
    const a = P(0, -0.5, 14), b = P(0, 0.5, 14); g.lineStyle(2, 0x2a1c12).lineBetween(a.x, a.y, b.x, b.y);
  },
  linge(g, variant) {
    for (const u of [-0.4, 1.4]) { const a = P(u, 0, 0), b = P(u, 0, 42); g.lineStyle(2, 0x2a1c12).lineBetween(a.x, a.y, b.x, b.y); }
    const a = P(-0.4, 0, 40), b = P(1.4, 0, 40); g.lineStyle(1, 0x8a8070).lineBetween(a.x, a.y, b.x, b.y);
    const cloth = [0x9a9488, 0x7a6e5e, 0x8a8478, 0x6a645a];
    for (let i = 0; i < 4; i++) {
      const u0 = -0.25 + i * 0.42 + (variant % 2) * 0.05, u1 = u0 + 0.3, h = 14 + ((i + variant) % 3) * 4;
      g.fillStyle(cloth[(i + variant) % 4]).fillPoints([P(u0, 0, 40), P(u1, 0, 40), P(u1, 0, 40 - h), P(u0, 0, 40 - h)], true);
    }
  },
  potager(g, variant) {
    g.fillStyle(0x2a2016).fillPoints([P(-0.45, -0.45), P(0.45, -0.45), P(0.45, 0.45), P(-0.45, 0.45)], true);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
      const p = P(-0.3 + i * 0.2, -0.3 + r * 0.3, 3);
      g.fillStyle([0x2e3a1e, 0x3a4222, 0x384a26][(r + i + variant) % 3]).fillEllipse(p.x, p.y, 7, 5);
    }
  },
  fontaine(g) {
    shadow(g, -0.5, -0.5, 1.5, 1.5);
    box(g, -0.42, -0.42, 1.42, 1.42, 0, 14, STONE);
    g.fillStyle(0x0e161c).fillPoints([P(-0.3, -0.3, 14), P(1.3, -0.3, 14), P(1.3, 1.3, 14), P(-0.3, 1.3, 14)], true);
    g.fillStyle(0x1a2a34, 0.8).fillPoints([P(0, 0, 14), P(1, 0, 14), P(1, 1, 14), P(0, 1, 14)], true);
    box(g, 0.38, 0.38, 0.62, 0.62, 14, 44, STONE);
    box(g, 0.2, 0.2, 0.8, 0.8, 44, 50, STONE);
    const t = P(0.5, 0.5, 50); g.fillStyle(0x6a7a84, 0.6).fillEllipse(t.x, t.y - 4, 6, 10);
  },
  pilori(g) {
    shadow(g, -0.3, -0.3, 0.3, 0.3);
    box(g, -0.3, -0.3, 0.3, 0.3, 0, 6, STONE);
    box(g, -0.06, -0.06, 0.06, 0.06, 6, 52, WOOD);
    box(g, -0.34, -0.06, 0.34, 0.06, 36, 44, WOOD);
    for (const u of [-0.2, 0, 0.2]) { const p = P(u, 0.06, 40); g.fillStyle(0x0a0806).fillCircle(p.x, p.y, u ? 2 : 3); }
  },
  gibet(g) {
    box(g, -0.06, -0.06, 0.06, 0.06, 0, 70, WOOD);
    box(g, -0.06, -0.06, 0.7, 0.06, 64, 70, WOOD);
    const a = P(0.6, 0, 64), b = P(0.6, 0, 40); g.lineStyle(1, 0x6a5a40).lineBetween(a.x, a.y, b.x, b.y);
  },
};
// Nombre de variantes dessinées (tirées par case, comme les rendus).
const NVAR = { etal: 3, arbre_village: 3, linge: 2, potager: 3 };

const hash = (x, y) => { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

// Image de repli pour un objet du décor, ou null si la clé est inconnue.
export function fallbackProp(scene, d) {
  const draw = DRAW[d.key];
  if (!draw) return null;
  const variant = d.variant ?? Math.floor(hash(d.x, d.y) * (NVAR[d.key] ?? 1));
  const key = `ph_${d.key}_${variant}`;
  if (!scene.textures.exists(key)) {
    const g = scene.make.graphics({ add: false });
    draw(g, variant);
    g.generateTexture(key, TEXW, TEXH);
    g.destroy();
  }
  const c = { x: (d.x - d.y) * 32, y: (d.x + d.y + 1) * 16 };
  return scene.add.image(c.x, c.y, key).setDisplayOrigin(OX, OY);
}
