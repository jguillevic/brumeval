// Effets visuels de la météo et des saisons (affichage seulement : la météo est décidée par le serveur).
// Principe : plusieurs couches (lointaine / proche) pour la profondeur, un vent qui varie par rafales,
// des nappes de brume et de neige accrochées au monde (elles défilent avec la caméra), et un étalonnage
// de couleur propre à chaque temps.
import Phaser from 'phaser';
import { DISABLED_WEATHERS } from '../shared/calendar.js';

// Teinte du sol selon la saison (sous les ombres et les personnages).
const SEASON_TINT = {
  printemps: { color: 0x3a6a2a, alpha: 0.06 },
  ete: { color: 0x8a7a30, alpha: 0.07 },
  automne: { color: 0x9a5a18, alpha: 0.16 },
  hiver: { color: 0x9aa6b8, alpha: 0.1 },
};
// Étalonnage plein écran (mode « produit ») : la couleur de l'air selon le temps.
const GRADE = {
  clair: [0xffffff, 0], couvert: [0xb8bcc4, 0.35], brume: [0xc4c8cc, 0.45], pluie: [0x8e9cb4, 0.5],
  orage: [0x7a86a4, 0.6], neige: [0xc8d8f0, 0.4], cendres: [0xb0a490, 0.55],
};

export class WeatherFx {
  constructor(scene, world, uiCam) {
    this.scene = scene;
    this.world = world;
    this.uiCam = uiCam;
    this.snowCover = 0;
    this.wind = 0;          // vent actuel (−1 … 1), ressenti par la pluie et la neige
    this.windTarget = 0;
    this.windT = 0;
    this.flashLight = 0;    // l'éclair éclaire la scène (lu par l'obscurité)
    this.textures();
    const w = scene.scale.width, h = scene.scale.height;

    // --- Monde (caméra principale) : manteau de neige par plaques. La teinte de saison du sol (groundTint) est
    // peinte par la scène dans les textures du sol de chaque zone (pas un aplat de plus à chaque image).
    this.groundTint = null;
    this.snowGround = scene.add.tileSprite(0, 0, w, h, 'neige_sol').setOrigin(0).setScrollFactor(0).setDepth(-955).setAlpha(0);

    // --- Écran (caméra d'interface, au-dessus de l'obscurité).
    const top = 200010;
    this.grade = scene.add.rectangle(0, 0, w, h, 0xffffff).setOrigin(0).setDepth(top - 20).setAlpha(0)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.fogFar = scene.add.tileSprite(0, 0, w, h, 'brouillard').setOrigin(0).setDepth(top - 10).setAlpha(0).setTileScale(4);
    this.fogNear = scene.add.tileSprite(0, 0, w, h, 'brouillard').setOrigin(0).setDepth(top - 9).setAlpha(0).setTileScale(2.9);
    const rainLayer = (len, speed, alpha, depth) => scene.add.particles(0, 0, `goutte${len}`, {
      x: { min: -200, max: w + 200 }, y: -30, lifespan: 1400, speedY: { min: speed * 0.9, max: speed * 1.1 },
      alpha: { start: alpha, end: alpha * 0.6 }, tint: 0xc4d0e4, frequency: -1, quantity: 1, emitting: false,
    }).setDepth(depth);
    this.rainFar = rainLayer(6, 420, 0.25, top);
    this.rainMid = rainLayer(10, 620, 0.4, top + 1);
    this.rainNear = rainLayer(18, 900, 0.55, top + 2);
    this.splash = scene.add.particles(0, 0, 'eclabousse', {
      x: { min: 0, max: w }, y: { min: h * 0.15, max: h }, lifespan: 320, scaleX: { start: 0.3, end: 1.3 }, scaleY: { start: 0.3, end: 1.0 },
      alpha: { start: 0.55, end: 0 }, frequency: -1, quantity: 1, emitting: false,
    }).setDepth(top - 1);
    const snowLayer = (tex, speed, scale, alpha, depth) => scene.add.particles(0, 0, tex, {
      x: { min: -150, max: w + 150 }, y: -20, lifespan: 14000, speedY: { min: speed * 0.7, max: speed * 1.3 },
      scale: { min: scale * 0.6, max: scale }, alpha: { start: alpha, end: alpha }, rotate: { min: 0, max: 360 },
      frequency: -1, quantity: 1, emitting: false,
    }).setDepth(depth);
    this.snowFar = snowLayer('flocon', 28, 0.7, 0.7, top);
    this.snowNear = snowLayer('flocon_flou', 70, 1.4, 0.8, top + 3);
    this.ashFall = snowLayer('cendre_flocon', 22, 1.1, 0.75, top + 1);
    this.flash = scene.add.rectangle(0, 0, w, h, 0xe8eeff).setOrigin(0).setDepth(top + 5).setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.screenObjs = [this.grade, this.fogFar, this.fogNear, this.rainFar, this.rainMid, this.rainNear, this.splash,
      this.snowFar, this.snowNear, this.ashFall, this.flash];
    // Visibles seulement par la caméra d'interface (le crochet d'ajout les masque par défaut pour elle).
    for (const o of this.screenObjs) { o.cameraFilter = 0; scene.cameras.main.ignore(o); }
    uiCam.ignore(this.snowGround);
    scene.scale.on('resize', () => this.resize());
  }

  // ---------------------------------------------------------------- textures
  textures() {
    const sc = this.scene;
    const g = sc.add.graphics();
    for (const len of [6, 10, 18]) {           // gouttes : un trait dégradé (tête claire, queue transparente)
      g.clear();
      for (let i = 0; i < len; i++) g.fillStyle(0xffffff, (i + 1) / len).fillRect(0, i, 1, 1);
      g.generateTexture(`goutte${len}`, 1, len);
    }
    g.clear().lineStyle(1, 0xd8e2f0, 1).strokeEllipse(6, 3, 11, 5);
    g.generateTexture('eclabousse', 12, 6);
    g.clear().fillStyle(0xffffff).fillCircle(2, 2, 2);
    g.generateTexture('flocon', 4, 4);
    g.destroy();
    // Flocon proche, flou (dégradé radial) et flocon de cendre gris irrégulier.
    const radial = (key, size, rgb, hard = 0.2) => {
      const t = sc.textures.createCanvas(key, size, size), ctx = t.getContext();
      const gr = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(hard, `rgba(${rgb},0.9)`); gr.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = gr; ctx.fillRect(0, 0, size, size); t.refresh();
    };
    radial('flocon_flou', 10, '255,255,255', 0.35);
    const ash = sc.textures.createCanvas('cendre_flocon', 8, 8), actx = ash.getContext();
    actx.fillStyle = 'rgba(70,64,60,0.9)'; // cendre sombre, pas de la neige
    actx.beginPath(); actx.moveTo(1, 3); actx.lineTo(5, 0); actx.lineTo(7, 4); actx.lineTo(3, 7); actx.closePath(); actx.fill();
    ash.refresh();
    // Brume : un voile continu, à peine plus dense par endroits (pas de trous, sinon des taches dures).
    this.noiseTexture('brouillard', 256, [176, 180, 186], -1.2, 0.5, 10);
    this.noiseTexture('neige_sol', 256, [236, 242, 250], 0.42, 3.2, 1.5);
  }

  // Bruit de valeur lissé et raccordé (texture répétable) : nappes de brume ou plaques de neige.
  noiseTexture(key, S, rgb, cut, gain, blur) {
    const tex = this.scene.textures.createCanvas(key, S, S), ctx = tex.getContext();
    const img = ctx.createImageData(S, S);
    const smooth = (t) => t * t * (3 - 2 * t);
    const octaves = [4, 8, 16].map((n) => ({ n, g: Array.from({ length: n * n }, () => Math.random()) }));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let v = 0, amp = 1, tot = 0;
      for (const { n, g } of octaves) {
        const gx = (x / S) * n, gy = (y / S) * n, x0 = Math.floor(gx), y0 = Math.floor(gy);
        const tx = smooth(gx - x0), ty = smooth(gy - y0), at = (i, j) => g[(j % n) * n + (i % n)];
        const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx, b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
        v += (a * (1 - ty) + b * ty) * amp; tot += amp; amp *= 0.5;
      }
      v /= tot;
      const i = (y * S + x) * 4;
      img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2];
      img.data[i + 3] = Math.max(0, Math.min(1, (v - cut) * gain)) * 255;
    }
    // Flou raccordé : la texture est posée 3 × 3 fois, floutée, puis on garde la case du milieu (sans cela, le flou
    // s'éclaircit au bord et la répétition dessine un quadrillage).
    const tmp = document.createElement('canvas'); tmp.width = S; tmp.height = S;
    tmp.getContext('2d').putImageData(img, 0, 0);
    const big = document.createElement('canvas'); big.width = 3 * S; big.height = 3 * S;
    const bctx = big.getContext('2d');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) bctx.drawImage(tmp, i * S, j * S);
    ctx.filter = `blur(${blur}px)`; // un seul tracé flouté : le flou voit les voisins
    ctx.drawImage(big, -S, -S);
    ctx.filter = 'none';
    tex.refresh();
  }

  resize() {
    const w = this.scene.scale.width, h = this.scene.scale.height;
    for (const o of [this.grade, this.fogFar, this.fogNear, this.flash, this.snowGround]) o.setSize(w, h);
    for (const e of [this.rainFar, this.rainMid, this.rainNear, this.snowFar, this.snowNear, this.ashFall]) e.updateConfig({ x: { min: -200, max: w + 200 } });
    this.splash.updateConfig({ x: { min: 0, max: w }, y: { min: h * 0.15, max: h } });
  }

  // ---------------------------------------------------------------- image par image
  update(dt, cal, meteo, inside) {
    const t0 = meteo?.type ?? 'clair', t = DISABLED_WEATHERS.has(t0) ? 'couvert' : t0, k = inside ? 0 : (meteo?.intensity ?? 0);
    const cam = this.scene.cameras.main;
    const season = cal?.season ?? 'automne';

    // Vent : rafales tirées toutes les 3 à 7 s, plus fortes par orage.
    this.windT -= dt;
    if (this.windT <= 0) {
      this.windT = 3 + Math.random() * 4;
      const base = t === 'orage' ? 0.7 : t === 'pluie' || t === 'neige' || t === 'cendres' ? 0.35 : 0.15;
      this.windTarget = -(0.2 + Math.random() * 0.8) * base * (Math.random() < 0.85 ? 1 : -0.5);
    }
    this.wind += (this.windTarget - this.wind) * Math.min(1, dt * 0.8);

    // Sol : teinte de saison (lue par la scène), et neige par plaques accrochée au monde.
    this.groundTint = SEASON_TINT[season];
    const want = t === 'neige' ? 0.35 + 0.55 * (meteo.intensity ?? 0) : 0; // pas de manteau d'hiver tant que la neige est désactivée
    this.snowCover += (want - this.snowCover) * Math.min(1, dt / (want > this.snowCover ? 50 : 160));
    this.snowGround.setAlpha(this.snowCover).setTilePosition(cam.scrollX, cam.scrollY);

    // Étalonnage de couleur de l'air.
    const [gc, ga] = GRADE[t] ?? GRADE.clair;
    this.grade.setFillStyle(gc).setAlpha(ga * k);

    // Pluie : trois couches, inclinées par le vent, et des éclaboussures au sol.
    const rainK = t === 'pluie' ? k : t === 'orage' ? Math.min(1, k * 1.4) : 0;
    const slant = this.wind * 420;
    this.layer(this.rainFar, rainK, 5, slant * 0.6, 8);
    this.layer(this.rainMid, rainK, 5, slant * 0.85, 10);
    this.layer(this.rainNear, rainK, 3, slant, 12);
    this.layer(this.splash, rainK, 4);
    // Neige : flocons lointains fins, proches gros et flous, qui dérivent avec le vent.
    const snowK = t === 'neige' ? k : 0;
    this.layer(this.snowFar, snowK, 3, this.wind * 60, 18);
    this.layer(this.snowNear, snowK, 1, this.wind * 110, 30);
    this.layer(this.ashFall, t === 'cendres' ? k : 0, 2, this.wind * 50 + 10, 40);

    // Brume : deux nappes accrochées au monde, qui dérivent à des vitesses différentes.
    const fogK = (t === 'brume' ? 0.7 : t === 'pluie' || t === 'orage' ? 0.2 : t === 'cendres' ? 0.3 : t === 'neige' ? 0.15 : 0) * k;
    this.fogDrift = (this.fogDrift ?? 0) + dt * (6 + Math.abs(this.wind) * 25);
    this.fogFar.setAlpha(fogK * 0.4).setTilePosition(cam.scrollX * 0.9 / 4 + this.fogDrift / 4, cam.scrollY * 0.9 / 4);
    this.fogNear.setAlpha(fogK * 0.55).setTilePosition(cam.scrollX / 2.9 + this.fogDrift / 1.5, cam.scrollY / 2.9 + this.fogDrift / 6);

    // Éclair : flash, la scène s'éclaire un instant (voir drawDarkness), puis le tonnerre.
    this.flashLight = Math.max(0, this.flashLight - dt * 2.2);
    if (meteo?.lightning && !inside && this.flashLight < 0.05) this.strike();
  }

  // Règle une couche de particules : débit selon l'intensité, inclinaison selon le vent.
  layer(e, k, maxPerTick, speedX = null, gust = 0) {
    if (k < 0.04) { if (e.emitting) e.stop(); return; }
    e.quantity = Math.max(1, Math.round(maxPerTick * k));
    if (speedX !== null && Math.abs((e.lastSpeedX ?? 1e9) - speedX) > 4) {
      e.lastSpeedX = speedX;
      const cfg = { speedX: { min: speedX - gust, max: speedX + gust } };
      if (e.texture.key.startsWith('goutte')) cfg.rotate = -Math.atan2(speedX, 700) * 180 / Math.PI;
      e.updateConfig(cfg);
    }
    if (!e.emitting) { e.frequency = 25; e.start(); }
  }

  strike() {
    // « Réduire les animations » (système) : pas de flash blanc ni de second éclat, un éclaircissement doux et lent.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.flashLight = 0.35;
      this.flash.setAlpha(0.15);
      this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 900, ease: 'Sine.easeOut' });
    } else {
      this.flashLight = 1;
      this.flash.setAlpha(0.55);
      this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 380, ease: 'Cubic.easeOut' });
      this.scene.time.delayedCall(160, () => this.flash.setAlpha(0.35));
    }
    this.scene.time.delayedCall(300 + Math.random() * 1200, () => this.scene.cb?.onThunder?.());
  }
}
