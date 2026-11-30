// Météo du monde, la même pour tous les joueurs. Chaîne de Markov douce : le temps change toutes les
// 2 à 6 heures de jeu, tiré selon le climat de la saison, et l'intensité monte et descend progressivement.
import { CLIMATE, DISABLED_WEATHERS, WEATHERS } from '../shared/calendar.js';

export class Weather {
  constructor(rng = Math.random, init = null) {
    this.rng = rng;
    // Un temps désactivé (la neige) sauvegardé dans une ancienne partie est remplacé tout de suite.
    this.type = init?.type && !DISABLED_WEATHERS.has(init.type) ? init.type : 'couvert';
    this.intensity = init?.intensity ?? 0.6;
    this.target = init?.target ?? this.intensity;
    this.next = init?.next ?? 3 * 3600;   // secondes de jeu avant le prochain changement
    this.pending = null;                  // temps qui arrive pendant que l'actuel se dissipe
    this.lightning = 0;
  }

  pick(season) {
    const table = CLIMATE[season] ?? CLIMATE.printemps;
    const total = Object.values(table).reduce((a, b) => a + b, 0);
    let r = this.rng() * total;
    for (const [k, w] of Object.entries(table)) { r -= w; if (r <= 0) return k; }
    return 'couvert';
  }

  // gameDt : secondes de jeu écoulées.
  tick(gameDt, season) {
    // Hors saison (neige en été…) : le temps se dissipe et laisse place à un temps de saison.
    if (!(this.type in (CLIMATE[season] ?? {})) && !this.pending) { this.pending = this.pick(season); this.target = 0; }
    this.next -= gameDt;
    if (this.next <= 0 && !this.pending) {
      this.next = (2 + this.rng() * 4) * 3600;
      const n = this.pick(season);
      if (n === this.type) this.target = 0.35 + this.rng() * 0.65;
      else { this.pending = n; this.target = 0; }
    }
    // Fondu de l'intensité (≈ 40 minutes de jeu pour passer de 0 à 1).
    const step = gameDt / 2400;
    if (this.intensity < this.target) this.intensity = Math.min(this.target, this.intensity + step);
    else this.intensity = Math.max(this.target, this.intensity - step);
    if (this.pending && this.intensity === 0) {
      this.type = this.pending; this.pending = null;
      this.target = 0.35 + this.rng() * 0.65;
    }
    this.lightning = this.type === 'orage' && this.intensity > 0.4 && this.rng() < gameDt / 1800 ? 1 : 0;
  }

  get effects() {
    const w = WEATHERS[this.type] ?? {};
    const k = this.intensity;
    return {
      dark: (w.dark ?? 0) * k,
      aggro: Math.round((w.aggro ?? 0) * k),
      undeadAggro: Math.round((w.undeadAggro ?? 0) * k),
      speed: 1 - (1 - (w.speed ?? 1)) * k,
    };
  }

  snapshot() {
    return { type: this.type, intensity: +this.intensity.toFixed(3), name: WEATHERS[this.type]?.name ?? this.type };
  }

  save() { return { type: this.type, intensity: this.intensity, target: this.target, next: this.next }; }
}
