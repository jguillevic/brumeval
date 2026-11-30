// Flamme pré-rendue dans Blender (tools/blender/feu.py) : 16 images en boucle, affichées en mode additif.
import Phaser from 'phaser';
import feuUrl from './assets/prerendu/feu.png';
import feuMeta from './assets/prerendu/feu.json';

export function preloadFeu(scene) {
  scene.load.spritesheet('pr_feu', feuUrl, { frameWidth: feuMeta.w, frameHeight: feuMeta.h });
}

export function hasFeu(scene) { return scene.textures.exists('pr_feu'); }

// Crée une flamme animée dont le pied est en (x, y). `scale` : 1 pour un brasero, ~0.5 pour une torche.
export function makeFeu(scene, x, y, scale = 1) {
  if (!scene.anims.exists('pr_feu')) {
    scene.anims.create({ key: 'pr_feu', frames: scene.anims.generateFrameNumbers('pr_feu', { start: 0, end: feuMeta.frames - 1 }), frameRate: 14, repeat: -1 });
  }
  const s = scene.add.sprite(x, y, 'pr_feu', 0).setOrigin(feuMeta.ox, feuMeta.oy).setScale(scale)
    .setBlendMode(Phaser.BlendModes.ADD);
  s.play({ key: 'pr_feu', startFrame: Math.floor(Math.random() * feuMeta.frames) });
  return s;
}
