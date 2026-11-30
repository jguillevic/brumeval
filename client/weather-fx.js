// Effets visuels de la météo et des saisons (affichage seulement : la météo est décidée par le serveur).
import Phaser from 'phaser';

const TW = 64, TH = 32;
const iso = (x, y) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });

// Teinte du sol selon la saison (posée juste au-dessus du sol, sous les ombres et les personnages).
const SEASON_TINT = {
  printemps: { color: 0x3a6a2a, alpha: 0.06 },
  ete: { color: 0x8a7a30, alpha: 0.07 },
  automne: { color: 0x9a5a18, alpha: 0.16 },
  hiver: { color: 0x9aa6b8, alpha: 0.1 },
};

export class WeatherFx {
  constructor(scene, world, uiCam) {
    this.scene = scene;
    this.uiCam = uiCam;
    this.snowCover = 0;
    const w = scene.scale.width, h = scene.scale.height;
    const g = scene.add.graphics();
    g.fillStyle(0xffffff).fillRect(0, 0, 1, 12);
    g.generateTexture('goutte', 1, 12);
    g.clear().fillStyle(0xffffff).fillCircle(2, 2, 2);
    g.generateTexture('flocon', 4, 4);
    g.destroy();
    this.makeFogTexture();

    // Sol : losange couvrant toute la carte, pour la teinte de saison et le manteau de neige.
    const pts = [iso(0, 0), iso(world.W, 0), iso(world.W, world.H), iso(0, world.H)];
    this.tint = scene.add.graphics().setDepth(-960);
    this.snow = scene.add.graphics().setDepth(-955);
    this.tint.fillStyle(0xffffff, 1).fillPoints(pts, true);
    this.snow.fillStyle(0xe8eef5, 1).fillPoints(pts, true);
    this.tint.setAlpha(0); this.snow.setAlpha(0);

    // Écran : pluie, neige, brume, éclair (sur la caméra d'interface, au-dessus de l'obscurité).
    const top = 200010;
    this.rain = scene.add.particles(0, 0, 'goutte', {
      x: { min: -100, max: w + 200 }, y: -20, lifespan: 900, speedY: { min: 600, max: 760 }, speedX: { min: -140, max: -100 },
      rotate: 10, alpha: { start: 0.55, end: 0.3 }, tint: 0xc0cce0, frequency: -1, quantity: 4,
    }).setDepth(top);
    this.snowfall = scene.add.particles(0, 0, 'flocon', {
      x: { min: -50, max: w + 50 }, y: -10, lifespan: 9000, speedY: { min: 30, max: 60 }, speedX: { min: -25, max: 25 },
      scale: { min: 0.4, max: 1 }, alpha: { start: 0.85, end: 0.4 }, frequency: -1, quantity: 2,
    }).setDepth(top);
    this.fog = scene.add.tileSprite(0, 0, w, h, 'brouillard').setOrigin(0).setDepth(top - 5).setAlpha(0).setTileScale(3);
    this.flash = scene.add.rectangle(0, 0, w, h, 0xdde6ff).setOrigin(0).setDepth(top + 5).setAlpha(0);
    // Visibles seulement par la caméra d'interface (le crochet d'ajout les masque par défaut pour elle).
    for (const o of [this.rain, this.snowfall, this.fog, this.flash]) { o.cameraFilter = 0; scene.cameras.main.ignore(o); }
    for (const o of [this.tint, this.snow]) uiCam.ignore(o);
    scene.scale.on('resize', () => this.resize());
  }

  makeFogTexture() {
    // Nappes de brume douces et répétables (bruit de valeur lissé, bords raccordés).
    const S = 256, tex = this.scene.textures.createCanvas('brouillard', S, S);
    const ctx = tex.getContext();
    const n = 16, grid = Array.from({ length: n }, () => Array.from({ length: n }, () => Math.random()));
    const img = ctx.createImageData(S, S);
    const smooth = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let v = 0, amp = 1, tot = 0;
      for (const f of [1, 2, 4]) {
        const gx = (x / S) * (n / (4 / f)), gy = (y / S) * (n / (4 / f));
        const x0 = Math.floor(gx), y0 = Math.floor(gy), tx = smooth(gx - x0), ty = smooth(gy - y0);
        const m = n / (4 / f);
        const at = (i, j) => grid[(j % m + m) % m % n][(i % m + m) % m % n];
        const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx, b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
        v += (a * (1 - ty) + b * ty) * amp; tot += amp; amp *= 0.5;
      }
      v /= tot;
      const i = (y * S + x) * 4;
      img.data[i] = 170; img.data[i + 1] = 175; img.data[i + 2] = 180; img.data[i + 3] = Math.max(0, (v - 0.35) * 2) * 255;
    }
    ctx.putImageData(img, 0, 0);
    // Adoucit les nappes (évite l'effet « pâtés »).
    const copy = document.createElement('canvas'); copy.width = S; copy.height = S;
    copy.getContext('2d').putImageData(img, 0, 0);
    ctx.clearRect(0, 0, S, S);
    ctx.filter = 'blur(6px)';
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) ctx.drawImage(copy, dx, dy);
    ctx.filter = 'none';
    tex.refresh();
  }

  resize() {
    const w = this.scene.scale.width, h = this.scene.scale.height;
    this.fog.setSize(w, h);
    this.flash.setSize(w, h);
  }

  // Appelé à chaque image avec l'état reçu du serveur.
  update(dt, cal, meteo, inside) {
    const t = meteo?.type ?? 'clair', k = inside ? 0 : (meteo?.intensity ?? 0);
    const season = cal?.season ?? 'automne';
    const st = SEASON_TINT[season];
    this.tint.fillStyle(st.color, 1);
    this.tint.clear().fillStyle(st.color, 1).fillPoints([iso(0, 0), iso(this.scene.world.W, 0), iso(this.scene.world.W, this.scene.world.H), iso(0, this.scene.world.H)], true);
    this.tint.setAlpha(st.alpha);
    // Manteau de neige : il s'accumule quand il neige, fond lentement sinon (plus lentement en hiver).
    const want = t === 'neige' ? 0.25 + 0.4 * (meteo.intensity ?? 0) : season === 'hiver' ? 0.12 : 0;
    this.snowCover += (want - this.snowCover) * Math.min(1, dt / (want > this.snowCover ? 40 : 120));
    this.snow.setAlpha(this.snowCover);
    // Pluie et orage.
    const rainK = t === 'pluie' ? k : t === 'orage' ? Math.min(1, k * 1.3) : 0;
    this.emit(this.rain, rainK, 10);
    this.emit(this.snowfall, t === 'neige' ? k : 0, 3);
    this.fog.setAlpha((t === 'brume' ? 0.55 : t === 'pluie' || t === 'orage' ? 0.15 : t === 'cendres' ? 0.2 : 0) * k);
    this.fog.tilePositionX += dt * 2; this.fog.tilePositionY += dt * 0.7;
    if (meteo?.lightning && !inside && this.flash.alpha < 0.05) this.strike();
  }

  emit(emitter, k, max) {
    if (k < 0.05) { emitter.stop(); return; }
    emitter.quantity = Math.max(1, Math.round(max * k));
    if (!emitter.emitting) { emitter.frequency = 30; emitter.start(); }
  }

  strike() {
    this.flash.setAlpha(0.75);
    this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 450, ease: 'Cubic.easeOut' });
    this.scene.time.delayedCall(140, () => { this.flash.setAlpha(0.5); });
    this.scene.cb?.onThunder?.();
  }
}

export { Phaser };
