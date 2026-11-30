// Musique et bruitages 8 bits, synthétisés en direct (Web Audio), comme une console d'époque :
// deux voix « carrées » (impulsions), une basse triangle et une voix de bruit pour les percussions.
// Toutes les mélodies sont originales.

const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const freq = (name) => {
  const m = /^([A-G][#b]?)(\d)$/.exec(name);
  return 440 * 2 ** ((NOTE[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12);
};

// Notation : une case = une croche ; « . » silence ; « - » prolonge la note précédente ; « | » ignoré.
function parse(str) {
  const toks = str.split(/\s+/).filter((t) => t && t !== '|');
  const events = [];
  toks.forEach((t, i) => {
    if (t === '.' || t === '-') return;
    let len = 1;
    while (toks[i + len] === '-') len++;
    events.push({ step: i, note: t, len });
  });
  return { length: toks.length, events };
}

// ------------------------------------------------------------------ thèmes
const THEMES = {
  // Cendrefort : berceuse mélancolique (la comptine de la petite y est cachée).
  village: {
    bpm: 76,
    lead: { wave: 'pulse25', vol: 0.09, notes: `E5 - D5 C5 B4 - A4 - | C5 - B4 A4 G#4 - E4 - | A4 - B4 C5 D5 - E5 - | F5 - E5 D5 C5 B4 A4 -
      E5 - - - D5 - C5 - | B4 - - - A4 - G#4 - | A4 - C5 - B4 - G#4 - | A4 - - - - - - -` },
    bass: { wave: 'triangle', vol: 0.16, notes: 'A2 - E3 - A3 - E3 - | F2 - C3 - F3 - C3 - | D2 - A2 - D3 - A2 - | E2 - B2 - E3 - G#2 -' },
  },
  // La nuit : presque rien, des notes longues, l'impression d'être seul.
  nuit: {
    bpm: 58,
    lead: { wave: 'pulse12', vol: 0.07, notes: `D5 - - - - - A4 - | F4 - - - E4 - - - | . . . . . . . . | D4 - - - - - - - |
      F4 - G4 - A4 - - - | Bb4 - A4 - G4 - - - | E4 - - - - - - - | . . . . . . . .` },
    bass: { wave: 'triangle', vol: 0.15, notes: 'D2 - - - - - - - | Bb1 - - - - - - - | G1 - - - - - - - | A1 - - - - - - -' },
  },
  // Landes et forêt : une marche inquiète.
  exploration: {
    bpm: 100,
    lead: { wave: 'pulse25', vol: 0.08, notes: `E4 - G4 - B4 - A4 G4 | F#4 - - - D4 - - - | E4 - G4 - B4 - D5 C5 | B4 - - - - - - - |
      C5 - B4 A4 G4 - A4 - | B4 - G4 - E4 - - - | F#4 - G4 A4 B4 - A4 G4 | F#4 - D#4 - E4 - - -` },
    bass: { wave: 'triangle', vol: 0.16, notes: 'E2 . E3 . E2 . E3 . | C2 . C3 . C2 . C3 . | A1 . A2 . A1 . A2 . | B1 . B2 . B1 . D#3 .' },
    drums: { vol: 0.05, notes: 'k . h . s . h . k . h k s . h .' },
  },
  // Ruines du Glas : intervalles faux et une cloche fêlée.
  ruines: {
    bpm: 64,
    lead: { wave: 'pulse12', vol: 0.07, notes: `C5 - - Db5 C5 - - - | . . . . G4 - - - | Ab4 - G4 - F4 - Eb4 - | Db4 - - - - - - - |
      C5 - - - Bb4 - Ab4 - | G4 - - - - - - - | F4 - Gb4 - F4 - Eb4 - | C4 - - - - - - -` },
    bass: { wave: 'triangle', vol: 0.15, notes: 'C2 - - - - - - - | Db2 - - - - - - -' },
    bell: { wave: 'pulse50', vol: 0.05, notes: 'C6 . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . . . . . | Gb5 . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . . . . .' },
  },
  // Combat : rapide, mode phrygien.
  combat: {
    bpm: 150,
    lead: { wave: 'pulse25', vol: 0.08, notes: 'A4 A4 . A4 Bb4 - A4 . | G4 - F4 - E4 - . . | A4 A4 . A4 C5 - Bb4 . | A4 - G4 - A4 - - -' },
    bass: { wave: 'triangle', vol: 0.18, notes: 'A2 A2 A3 A2 A2 A3 A2 Bb2 | A2 A2 A3 A2 G2 G3 F2 E2' },
    drums: { vol: 0.07, notes: 'k h s h k k s h k h s h k s s s' },
  },
};
for (const t of Object.values(THEMES)) for (const ch of Object.values(t)) if (ch.notes) Object.assign(ch, parse(ch.notes));

// ------------------------------------------------------------------ moteur
const SETTINGS_KEY = 'brumeval-son';
const MODES = ['tout', 'effets', 'muet'];

class Chip {
  constructor() {
    this.ctx = null;
    this.mode = 'tout';
    try { this.mode = localStorage.getItem(SETTINGS_KEY) ?? 'tout'; } catch { /* stockage indisponible */ }
    if (!MODES.includes(this.mode)) this.mode = 'tout';
    this.theme = null;
    this.wanted = null;
  }

  // À appeler lors d'un geste de l'utilisateur (règle des navigateurs).
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.6; this.master.connect(c.destination);
    this.musicBus = c.createGain(); this.musicBus.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.waves = {};
    for (const [k, d] of [['pulse12', 0.125], ['pulse25', 0.25], ['pulse50', 0.5]]) {
      const n = 32, real = new Float32Array(n), imag = new Float32Array(n);
      for (let i = 1; i < n; i++) real[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * d);
      this.waves[k] = c.createPeriodicWave(real, imag);
    }
    const len = c.sampleRate;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.applyMode();
    this.timer = setInterval(() => this.schedule(), 25);
    document.addEventListener('visibilitychange', () => { if (document.hidden) c.suspend(); else c.resume(); });
    if (this.wanted) this.play(this.wanted);
  }

  applyMode() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.mode === 'tout' ? 1 : 0, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(this.mode === 'muet' ? 0 : 1, t, 0.1);
  }

  cycleMode() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    try { localStorage.setItem(SETTINGS_KEY, this.mode); } catch { /* ignoré */ }
    this.applyMode();
    return this.mode;
  }

  label() { return { tout: 'Son : musique et effets', effets: 'Son : effets seuls', muet: 'Son : muet' }[this.mode]; }

  play(name) {
    this.wanted = name;
    if (!this.ctx || this.theme?.name === name) return;
    const c = this.ctx;
    // Fondu : l'ancien thème s'éteint, le nouveau démarre sur une nouvelle sortie.
    if (this.theme) {
      const old = this.theme.out;
      old.gain.setTargetAtTime(0, c.currentTime, 0.4);
      setTimeout(() => old.disconnect(), 2500);
    }
    const out = c.createGain();
    out.gain.value = 0; out.gain.setTargetAtTime(1, c.currentTime + 0.3, 0.5);
    out.connect(this.musicBus);
    this.theme = { name, def: THEMES[name], out, step: 0, next: c.currentTime + 0.35 };
  }

  schedule() {
    const th = this.theme;
    if (!th || !this.ctx) return;
    const stepDur = 60 / th.def.bpm / 2;
    while (th.next < this.ctx.currentTime + 0.15) {
      for (const [chName, ch] of Object.entries(th.def)) {
        if (!ch.events) continue;
        const local = th.step % ch.length;
        for (const ev of ch.events) {
          if (ev.step !== local) continue;
          if (chName === 'drums') this.drum(ev.note, th.next, ch.vol, th.out);
          else this.tone(ch.wave, freq(ev.note), th.next, ev.len * stepDur * 0.92, ch.vol, th.out, chName === 'bell');
        }
      }
      th.step++;
      th.next += stepDur;
    }
  }

  tone(wave, f, t, dur, vol, out, bell = false) {
    const c = this.ctx;
    const o = c.createOscillator();
    if (wave === 'triangle') o.type = 'triangle'; else o.setPeriodicWave(this.waves[wave]);
    o.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    if (bell) g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
    else { g.gain.setTargetAtTime(vol * 0.7, t + 0.02, 0.08); g.gain.setTargetAtTime(0, t + dur, 0.03); }
    o.connect(g).connect(out);
    o.start(t); o.stop(t + (bell ? 2.6 : dur + 0.2));
  }

  drum(kind, t, vol, out) {
    const c = this.ctx;
    if (kind === 'k') {
      const o = c.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      const g = c.createGain(); g.gain.setValueAtTime(vol * 3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.16);
      return;
    }
    const src = c.createBufferSource(); src.buffer = this.noise;
    const filt = c.createBiquadFilter();
    filt.type = kind === 'h' ? 'highpass' : 'bandpass';
    filt.frequency.value = kind === 'h' ? 7000 : 1800;
    const g = c.createGain();
    const d = kind === 'h' ? 0.04 : 0.12;
    g.gain.setValueAtTime(vol * (kind === 'h' ? 0.6 : 1.4), t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(filt).connect(g).connect(out); src.start(t, Math.random() * 0.5); src.stop(t + d + 0.02);
  }

  // ---------------------------------------------------------------- météo
  // Bruit de pluie (bruit filtré en boucle) et vent (bruit grave), dosés selon l'intensité.
  setWeather(meteo, inside) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.rainSrc) {
      const mk = (type, freq, q) => {
        const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
        const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = c.createGain(); g.gain.value = 0;
        src.connect(f).connect(g).connect(this.sfxBus); src.start();
        return g;
      };
      this.rainSrc = mk('bandpass', 1400, 0.6);
      this.windSrc = mk('lowpass', 320, 0.7);
    }
    const t = meteo?.type, k = (meteo?.intensity ?? 0) * (inside ? 0.35 : 1);
    const rain = t === 'pluie' ? 0.05 * k : t === 'orage' ? 0.08 * k : 0;
    const wind = t === 'neige' || t === 'brume' ? 0.05 * k : t === 'orage' ? 0.06 * k : t === 'cendres' ? 0.04 * k : 0.008;
    this.rainSrc.gain.setTargetAtTime(this.mode === 'muet' ? 0 : rain, c.currentTime, 0.8);
    this.windSrc.gain.setTargetAtTime(this.mode === 'muet' ? 0 : wind, c.currentTime, 0.8);
  }

  // ---------------------------------------------------------------- bruitages
  sfx(name) {
    if (!this.ctx || this.mode === 'muet') return;
    const t = this.ctx.currentTime, out = this.sfxBus;
    const seq = (notes, wave, step, vol, len = step) => notes.forEach((n, i) => this.tone(wave, freq(n), t + i * step, len, vol, out));
    switch (name) {
      case 'coup': this.drum('s', t, 0.12, out); this.tone('pulse50', 180, t, 0.05, 0.06, out); break;
      case 'critique': this.drum('s', t, 0.18, out); seq(['A5', 'E5'], 'pulse25', 0.05, 0.08); break;
      case 'rate': this.tone('pulse12', 300, t, 0.04, 0.04, out); break;
      case 'blesse': this.drum('k', t, 0.08, out); this.tone('pulse50', 110, t, 0.08, 0.07, out); break;
      case 'soin': seq(['C5', 'E5', 'G5', 'C6'], 'triangle', 0.06, 0.12); break;
      case 'or': seq(['B5', 'E6'], 'pulse25', 0.07, 0.07); break;
      case 'niveau': seq(['C5', 'E5', 'G5', 'C6', 'G5', 'C6'], 'pulse25', 0.09, 0.08); break;
      case 'mort': seq(['A4', 'G#4', 'G4', 'F#4', 'F4', 'E4', 'D#4'], 'pulse50', 0.18, 0.08); break; // sept notes, à rebours
      case 'fragment': this.tone('pulse50', freq('E6'), t, 0.1, 0.05, out, true); this.tone('triangle', freq('B5'), t + 0.12, 0.1, 0.08, out, true); break;
      case 'tonnerre': {
        const src = this.ctx.createBufferSource(); src.buffer = this.noise;
        const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t + 0.3); g.gain.exponentialRampToValueAtTime(0.5, t + 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
        src.connect(f).connect(g).connect(out); src.start(t + 0.3, Math.random() * 0.3); src.stop(t + 3);
        break;
      }
      case 'parole': this.tone('pulse25', 520 + Math.random() * 200, t, 0.03, 0.025, out); break;
    }
  }
}

export const audio = new Chip();
if (new URLSearchParams(location.search).has('debug')) window.__audio = { audio, renderTheme: (...a) => renderTheme(...a) };

// Choix du thème selon la situation du joueur.
export function themeFor({ inCombat, region, night }) {
  if (inCombat) return 'combat';
  if (region === 'Ruines du Glas') return 'ruines';
  if (night) return 'nuit';
  if (region === 'Cendrefort' || region.startsWith('Église') || region.startsWith('Cimetière') || region.startsWith('Auberge') || region.includes('Garin')) return 'village';
  return 'exploration';
}

// Rendu hors ligne d'un thème (pour l'écouter ou l'exporter en fichier). Renvoie un AudioBuffer.
export async function renderTheme(name, seconds = 30, sampleRate = 22050) {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  const chip = Object.create(Chip.prototype);
  chip.ctx = ctx;
  chip.waves = {};
  for (const [k, d] of [['pulse12', 0.125], ['pulse25', 0.25], ['pulse50', 0.5]]) {
    const n = 32, real = new Float32Array(n), imag = new Float32Array(n);
    for (let i = 1; i < n; i++) real[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * d);
    chip.waves[k] = ctx.createPeriodicWave(real, imag);
  }
  chip.noise = ctx.createBuffer(1, sampleRate, sampleRate);
  const data = chip.noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const out = ctx.createGain(); out.gain.value = 1.2; out.connect(ctx.destination);
  chip.theme = { name, def: THEMES[name], out, step: 0, next: 0.05 };
  const stepDur = 60 / THEMES[name].bpm / 2;
  // Programme toutes les notes d'avance (pas d'horloge en rendu hors ligne).
  let now = 0;
  Object.defineProperty(ctx, 'currentTime', { get: () => now, configurable: true });
  while (chip.theme.next < seconds - 1) { now = chip.theme.next - 0.1; chip.schedule(); }
  delete ctx.currentTime;
  void stepDur;
  return ctx.startRendering();
}
