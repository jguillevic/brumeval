// Son de Brumeval (Web Audio) :
// - musiques : pistes du projet Flare (voir LICENSE-ASSETS.md), extraits bouclés, fondus enchaînés selon l'humeur ;
// - ambiance du village spatialisée autour du joueur (volume et stéréo selon la distance, étouffée à travers les murs) :
//   marteau de Garin, feux, cloche de l'église, treuil du puits, rumeur de l'auberge, vent, corbeaux, chouettes, loups, pas, portes ;
// - bruitages de jeu (coups, soins, butin…).
// Ce qui n'est pas un échantillon est synthétisé ici (cloche, enclume, chouette, loup, luth, conversations, chocs).
import { T } from '../shared/map.js';
import urlVillage from './assets/audio/musique-village.mp3';
import urlNuit from './assets/audio/musique-nuit.mp3';
import urlExploration from './assets/audio/musique-exploration.mp3';
import urlRuines from './assets/audio/musique-ruines.mp3';
import urlCombat from './assets/audio/musique-combat.mp3';
import urlVent from './assets/audio/amb-vent.mp3';
import urlFeu from './assets/audio/amb-feu.mp3';
import urlCorbeaux from './assets/audio/amb-corbeaux.mp3';
import urlTreuil from './assets/audio/amb-treuil.mp3';
import urlPorte from './assets/audio/sfx-porte.mp3';
import urlOr from './assets/audio/sfx-or.mp3';
import urlNiveau from './assets/audio/sfx-niveau.mp3';
import urlSoin from './assets/audio/sfx-soin.mp3';
import urlPas1 from './assets/audio/pas-1.mp3';
import urlPas2 from './assets/audio/pas-2.mp3';
import urlPas3 from './assets/audio/pas-3.mp3';
import urlPas4 from './assets/audio/pas-4.mp3';

// ------------------------------------------------------------------ réglages
// Volumes (0 à 1, multiplicatifs). C'est ici qu'on dose le mélange.
// Téléphone ou tablette (écran tactile) : réglages audio plus économes (voir Audio.unlock).
const MOBILE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const VOLUMES = {
  general: 0.8,
  musique: 0.38, // toutes les musiques
  effets: 0.85, // bruitages de jeu (coups, soins…)
  ambiance: 0.9, // tout l'environnement sonore
  essieu: 0.5, vent: 0.22, pluie: 0.06, feu: 0.5, forge: 0.5, cloche: 0.55, puits: 0.55,
  auberge: 0.32, marche: 0.26, fontaine: 0.07, luth: 0.22, corbeaux: 0.22, chouette: 0.16, loups: 0.13, pas: 0.16, porte: 0.45,
  reverb: 0.22, // part de réverbération (cloche, forge, bêtes au loin)
  interface: 0.7, // bruitages d'interface (boutons, panneaux, onglets…), sous les effets
};
// Intervalle minimal entre deux mêmes bruitages d'interface (ms) : pas de survol en rafale.
const UI_GAP = { survol: 90, clic: 50, onglet: 80, choix: 60, ouvrir: 120, fermer: 120, parchemin: 200, emplacement: 60, creation: 2000 };
const FADE = 3.5; // fondu enchaîné entre deux musiques (s)

// Musiques : durée exacte de la boucle (s), gain propre (pistes déjà égalisées en sonie).
const MUSIC = {
  village: { url: urlVillage, loop: 124.6552, gain: 1 },
  nuit: { url: urlNuit, loop: 90.3532, gain: 1 },
  exploration: { url: urlExploration, loop: 108.0000, gain: 0.95 },
  ruines: { url: urlRuines, loop: 86.8172, gain: 1 },
  combat: { url: urlCombat, loop: 60.0004, gain: 0.9 },
  // Écran titre (accueil, création, « Continuer ») : thème propre, synthétisé hors ligne (voir renderTitleTheme).
  titre: { synth: () => renderTitleTheme(), gain: 1 },
};
const SAMPLES = { vent: urlVent, feu: urlFeu, corbeaux: urlCorbeaux, treuil: urlTreuil, porte: urlPorte, or: urlOr, niveau: urlNiveau, soin: urlSoin, pas1: urlPas1, pas2: urlPas2, pas3: urlPas3, pas4: urlPas4 };
const LOOPS = { vent: 30, feu: 4 }; // échantillons en boucle : durée exacte

// Sources fixes du village : lues dans la carte (world.sounds, shared/map.js) dès qu'elle est connue.
let ANVIL = { x: 76.5, y: 61.5, space: 'forge', leak: { gain: 0.6, cutoff: 3500 } }; // forge ouverte : le son passe
let BELL = { x: 49.5, y: 53, space: 'clocher' }; // haut du clocher-porche
let WELL = { x: 45.5, y: 60.5, space: null };
let INN = { x: 51.5, y: 71.5, space: 'auberge', leak: { gain: 0.4, cutoff: 900 } };
let GRAVES = { x: 58, y: 47 };
let MARKET = { x: 64, y: 72.5, space: null };
let FOUNTAIN = { x: 64, y: 73, space: null };
let FORGE_PLACE = { x: 77.5, y: 61.5 };
function useWorldSounds(world) {
  const s = world.sounds ?? {};
  ANVIL = s.anvil ?? ANVIL; BELL = s.bell ?? BELL; WELL = s.well ?? WELL; INN = s.inn ?? INN;
  GRAVES = s.graves ?? GRAVES; MARKET = s.market ?? MARKET; FOUNTAIN = s.fountain ?? FOUNTAIN;
  FORGE_PLACE = world.places?.forge ?? FORGE_PLACE;
}

const SETTINGS_KEY = 'brumeval-son';
const MODES = ['tout', 'effets', 'muet'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ------------------------------------------------------------------ outils Web Audio
function decode(ctx, ab) {
  return new Promise((ok, ko) => {
    const p = ctx.decodeAudioData(ab, ok, ko); // forme à rappels : vieux Safari
    if (p?.then) p.then(ok, ko);
  });
}
// Les fichiers intégrés à la page (démo solo) sont des URL « data: » : on les décode nous-mêmes, car certaines
// pages hôtes (aperçus, artefacts) interdisent fetch() sur ce type d'adresse.
function dataUrlToBuffer(url) {
  const i = url.indexOf(',');
  const meta = url.slice(5, i), body = url.slice(i + 1);
  if (meta.endsWith(';base64')) {
    const bin = atob(body), out = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
    return out.buffer;
  }
  return new TextEncoder().encode(decodeURIComponent(body)).buffer;
}
async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} : ${url}`);
  return res.arrayBuffer();
}
async function loadBuffer(ctx, url) {
  const ab = url.startsWith('data:') ? dataUrlToBuffer(url) : await fetchBuffer(url);
  return decode(ctx, ab);
}
// Fichiers en boucle : la boucle exacte (loopLen secondes) est précédée de PRE s de sa fin et suivie de PRE s de son début,
// pour que le décodeur MP3 ait du contexte aux points de bouclage (pas de clic). Chromium et Firefox retirent le délai
// de l'encodeur ; sinon (durée trop longue), on saute le court silence de tête.
const PRE = 0.1;
function loopPoints(buf, loopLen) {
  let lead = 0;
  if (buf.duration - (loopLen + 2 * PRE) > 0.01) {
    const d = buf.getChannelData(0), max = Math.min(d.length, Math.floor(buf.sampleRate * 0.08));
    for (let i = 0; i < max; i++) if (Math.abs(d[i]) > 1e-3) { lead = i / buf.sampleRate; break; }
  }
  const start = lead + PRE;
  return { start, end: Math.min(buf.duration, start + loopLen), loop: Math.min(loopLen, buf.duration - start) };
}
function noiseBuffer(ctx, seconds = 4) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
// Courbe d'écrêtage doux : identité sur [-0,8 ; 0,8], puis approche de ±1 sans jamais l'atteindre brutalement.
function softClip(n = 4096, knee = 0.8) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    curve[i] = a <= knee ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee)));
  }
  return curve;
}
// Réponse impulsionnelle synthétique (salle de pierre) pour la réverbération.
function impulse(ctx, seconds = 2.8, decay = 3) {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) { lp += 0.35 * ((Math.random() * 2 - 1) - lp); d[i] = lp * (1 - i / n) ** decay; }
  }
  return b;
}
// Enveloppe percussive : 0 -> peak en `att`, puis décroissance exponentielle jusqu'à t + dur.
function env(g, t, peak, att, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function partial(ctx, out, t, f, peak, dur, type = 'sine', att = 0.004) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
  const g = ctx.createGain(); env(g, t, peak, att, dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  return o;
}
function noiseBurst(ctx, noise, out, t, { type = 'bandpass', freq = 2000, q = 1, peak = 0.3, att = 0.002, dur = 0.1, freqTo } = {}) {
  const s = ctx.createBufferSource(); s.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  const g = ctx.createGain(); env(g, t, peak, att, dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.max(0, Math.random() * (noise.duration - dur - 0.1))); s.stop(t + dur + 0.05);
}
function playBuffer(ctx, out, t, buf, { gain = 1, rate = 1, offset = 0, dur } = {}) {
  if (!buf) return;
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = gain;
  s.connect(g).connect(out);
  if (dur) { g.gain.setValueAtTime(gain, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur); s.start(t, offset, dur); } else s.start(t, offset);
}

// ------------------------------------------------------------------ synthèses
// Cloche d'église fêlée : partiels inharmoniques (bourdon, fondamentale, tierce mineure, quinte, nominale…),
// chacun doublé d'un jumeau désaccordé (battements), tierce un peu fausse : grave, longue, inquiétante.
const BELL_PARTIALS = [
  [0.5, 0.55, 11], [1, 0.6, 8], [1.183, 0.42, 6], [1.5, 0.2, 4.5], [2, 0.36, 4],
  [2.52, 0.14, 2.8], [2.68, 0.12, 2.4], [3.01, 0.09, 2], [4.17, 0.06, 1.4], [5.43, 0.04, 0.8],
];
export function synthBell(ctx, out, t, { f = 110, gain = 1, cracked = 1, length = 1, noise } = {}) {
  for (const [ratio, a, dur] of BELL_PARTIALS) {
    const fr = f * ratio * (1 + (Math.random() - 0.5) * 0.004);
    const d = dur * length;
    partial(ctx, out, t, fr, a * gain * 0.5, d, 'sine', 0.003);
    if (cracked) partial(ctx, out, t, fr + rand(0.7, 2.6) * cracked * (ratio > 1 ? 1 : 0.5), a * gain * 0.35, d * 0.8, 'sine', 0.003);
  }
  if (noise) noiseBurst(ctx, noise, out, t, { freq: f * 9, q: 1.5, peak: 0.25 * gain, dur: 0.06 }); // le battant
}
// Coup de cloche retourné (prologue) : synthétisé hors ligne, puis lu à l'envers. Fendu : deux cloches désaccordées,
// l'une un peu en retard, qui se séparent au lieu de se rejoindre.
async function renderReversedBell(rate, split = false) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) return null;
  const secs = 6.5, oc = new OAC(1, Math.floor(rate * secs), rate);
  const noise = noiseBuffer(oc, 1);
  synthBell(oc, oc.destination, 0.02, { f: 98, noise, cracked: split ? 2.4 : 1.2, length: 0.6, gain: split ? 0.7 : 1 });
  if (split) synthBell(oc, oc.destination, 0.31, { f: 98 * 1.06, noise, cracked: 2.4, length: 0.55, gain: 0.7 });
  const b = await new Promise((ok, ko) => { const p = oc.startRendering(); if (p?.then) p.then(ok, ko); else oc.oncomplete = (e) => ok(e.renderedBuffer); });
  b.getChannelData(0).reverse();
  return b;
}
// Marteau sur l'enclume : tintement métallique inharmonique, claquement, masse sourde.
export function synthAnvil(ctx, out, t, { gain = 1, noise, f = 1040 } = {}) {
  const fr = f * rand(0.98, 1.02);
  for (const [ratio, a, dur] of [[1, 0.5, 0.9], [2.13, 0.35, 0.6], [3.29, 0.26, 0.45], [4.94, 0.16, 0.3], [6.61, 0.1, 0.2]]) {
    partial(ctx, out, t, fr * ratio, a * gain * 0.4, dur, 'sine', 0.001);
  }
  noiseBurst(ctx, noise, out, t, { type: 'highpass', freq: 2500, q: 0.7, peak: 0.5 * gain, dur: 0.035 });
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
  const g = ctx.createGain(); env(g, t, 0.35 * gain, 0.002, 0.12);
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.15);
}
// Trempe : le fer rouge plongé dans l'eau.
export function synthQuench(ctx, out, t, { gain = 1, noise }) {
  noiseBurst(ctx, noise, out, t, { freq: 4200, q: 0.6, peak: 0.25 * gain, att: 0.04, dur: 2.4, freqTo: 2400 });
  noiseBurst(ctx, noise, out, t + 0.05, { type: 'lowpass', freq: 500, q: 0.5, peak: 0.12 * gain, att: 0.05, dur: 1.2 });
}
// Essieu de la charrette d'Aubin : frottement de bois sec, un grincement qui monte puis redescend, à chaque tour de roue.
export function synthAxle(ctx, out, t, { gain = 1, noise } = {}) {
  const squeak = (at, len, f0, f1) => {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, at); o.frequency.linearRampToValueAtTime(f1, at + len * 0.6); o.frequency.linearRampToValueAtTime(f0 * 0.92, at + len);
    const j = ctx.createOscillator(); j.frequency.value = rand(23, 31); const jg = ctx.createGain(); jg.gain.value = f0 * 0.05; j.connect(jg).connect(o.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f1 * 1.6; bp.Q.value = 3.5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.16 * gain, at + 0.08);
    g.gain.setValueAtTime(0.16 * gain, at + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(bp).connect(g).connect(out); o.start(at); o.stop(at + len + 0.05); j.start(at); j.stop(at + len + 0.05);
  };
  const f = rand(380, 460);
  squeak(t, rand(0.45, 0.6), f, f * 1.35);
  squeak(t + rand(0.75, 0.95), rand(0.4, 0.55), f * 0.95, f * 1.28);
  if (noise) noiseBurst(ctx, noise, out, t, { type: 'lowpass', freq: 260, peak: 0.08 * gain, att: 0.05, dur: 1.4 }); // les roues sur la terre
}
// Chouette hulotte : « hou… hou-hou-houuu ».
export function synthOwl(ctx, out, t, { gain = 1 } = {}) {
  const hoot = (at, len, f0, f1) => {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, at); o.frequency.linearRampToValueAtTime(f1, at + len);
    const v = ctx.createOscillator(); v.frequency.value = 9; const vg = ctx.createGain(); vg.gain.value = 6; v.connect(vg).connect(o.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.3 * gain, at + len * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.05); v.start(at); v.stop(at + len + 0.05);
  };
  const f = rand(360, 420);
  hoot(t, 0.5, f, f * 0.96);
  if (Math.random() < 0.7) { hoot(t + 1.4, 0.16, f * 0.95, f * 0.93); hoot(t + 1.65, 0.16, f * 0.97, f * 0.95); hoot(t + 1.95, 0.9, f, f * 0.9); }
}
// Loup au loin : hurlement qui monte, tient en vibrant, puis retombe. Parfois un second répond.
export function synthWolf(ctx, out, t, { gain = 1 } = {}) {
  const howl = (at, base, len) => {
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(base * 0.62, at);
    o.frequency.exponentialRampToValueAtTime(base, at + 0.7);
    o.frequency.setValueAtTime(base, at + len - 1.3);
    o.frequency.exponentialRampToValueAtTime(base * 0.68, at + len);
    const v = ctx.createOscillator(); v.frequency.value = 5.2; const vg = ctx.createGain(); vg.gain.value = base * 0.012;
    v.connect(vg).connect(o.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.3 * gain, at + 0.5);
    g.gain.setValueAtTime(0.3 * gain, at + len - 1.1); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(lp).connect(g).connect(out); o.start(at); o.stop(at + len + 0.05); v.start(at); v.stop(at + len + 0.05);
  };
  const base = rand(480, 560);
  howl(t, base, rand(3, 4.2));
  if (Math.random() < 0.6) howl(t + rand(1.2, 2.5), base * 1.26, rand(2.6, 3.6));
}
// Corde pincée (Karplus-Strong), pour le luth de l'auberge. Tampons mis en cache par hauteur.
function pluckBuffer(ctx, f, cache) {
  const key = Math.round(f);
  if (cache.has(key)) return cache.get(key);
  const sr = ctx.sampleRate, n = Math.floor(sr * 2.2), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  const N = Math.max(2, Math.round(sr / f)), ring = new Float32Array(N);
  for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  let p = 0;
  for (let i = 0; i < n; i++) {
    const nx = (p + 1) % N;
    const v = ring[p];
    ring[p] = 0.4985 * (v + ring[nx]);
    d[i] = v * 0.5;
    p = nx;
  }
  cache.set(key, b);
  return b;
}
const LUTE_NOTES = [146.83, 174.61, 196, 220, 261.63, 293.66, 329.63, 349.23]; // ré mineur (dorien)
// Rumeur de conversations : voix de synthèse (impulsions glottales filtrées par deux formants), syllabes au hasard.
// Calculée une fois, bouclée ; derrière un mur on n'entend plus que le grave : un brouhaha.
function babbleBuffer(ctx, seconds = 9, voices = 5) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), xf = Math.floor(sr * 0.5);
  const b = ctx.createBuffer(1, n, sr), out = b.getChannelData(0);
  const tmp = new Float32Array(n + xf);
  const VOWELS = [[730, 1090], [530, 1840], [570, 840], [300, 870], [440, 1020], [660, 1700], [390, 2000]];
  const reso = (f, bw) => { const r = Math.exp(-Math.PI * bw / sr); return { a1: 2 * r * Math.cos(2 * Math.PI * f / sr), a2: -r * r, y1: 0, y2: 0 }; };
  const step = (s, x) => { const y = x + s.a1 * s.y1 + s.a2 * s.y2; s.y2 = s.y1; s.y1 = y; return y; };
  for (let v = 0; v < voices; v++) {
    const f0 = rand(95, 230);
    let phase = 0, i = Math.floor(rand(0, sr * 0.8));
    while (i < n + xf) {
      // Une phrase : quelques syllabes, puis un silence.
      const syl = 2 + Math.floor(Math.random() * 7);
      for (let s = 0; s < syl && i < n + xf; s++) {
        const [F1, F2] = pick(VOWELS), len = Math.floor(sr * rand(0.09, 0.24));
        const r1 = reso(F1 * rand(0.9, 1.1), 90), r2 = reso(F2 * rand(0.9, 1.1), 120);
        const pitch = f0 * rand(0.9, 1.15), amp = rand(0.4, 1);
        for (let k = 0; k < len && i < n + xf; k++, i++) {
          phase += pitch * (1 + 0.1 * Math.sin(k / len * Math.PI)) / sr;
          const pulse = phase >= 1 ? (phase -= 1, 1) : 0;
          const x = pulse + (Math.random() - 0.5) * 0.08;
          const e = Math.sin(Math.PI * k / len) ** 0.7 * amp;
          tmp[i] += (step(r1, x) * 0.012 + step(r2, x) * 0.006) * e;
        }
        i += Math.floor(sr * rand(0.01, 0.07));
      }
      i += Math.floor(sr * rand(0.3, 1.6));
    }
  }
  let peak = 1e-6;
  for (let i = 0; i < n; i++) {
    out[i] = i < xf ? tmp[i] * (i / xf) + tmp[n + i] * (1 - i / xf) : tmp[i];
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < n; i++) out[i] *= 0.8 / peak;
  return b;
}

// ------------------------------------------------------------------ thème de l'écran titre
// « Les Cloches de Cendre » : composé ici, synthétisé hors ligne (aucun fichier audio) en un tampon stéréo qui boucle
// sans couture, puis lu comme les autres musiques (fondus, réglage du son). Ré dorien, 60 à la noire, trois sections
// de 48 s : A, l'appel (glas lointain, bourdon de vielle, le luth entre) ; B, la complainte (l'orgue chante, le luth
// répond) ; C, les sept coups à rebours (la résonance monte avant l'attaque, le septième se fend), puis un dernier
// glas qui ne finit pas de résonner. Partout, le bourdon et le souffle de la cendre. Chaque rendu tire ses variantes
// (ordre des phrases, ornements, rubato, instants des cloches) : d'une visite à l'autre, le thème n'est pas tout à
// fait le même.
export const TITLE_LOOP = 144; // durée exacte de la boucle (s)
const TITLE_RATE = 24000; // fréquence d'échantillonnage du rendu : thème grave et sombre, mémoire divisée par deux
const TITLE_PEAK = 0.85; // crête visée après normalisation (≈ −1,4 dBFS, comme les pistes de Flare) : jamais de saturation
const TITLE_RMS = 0.1; // sonie visée (RMS), celle des pistes de Flare (0,098 à 0,101)
// Hauteurs (Hz) : ré dorien, du ré grave au la aigu.
const NOTE = {
  D2: 73.42, F2: 87.31, G2: 98, A2: 110, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196, A3: 220, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440,
};
// Phrases du luth (quatre mesures à trois temps) : [temps, note] pour la mélodie, puis la basse pincée.
const LUTE_PHRASES = {
  question: { mel: [[0, 'A3'], [1, 'D4'], [2, 'E4'], [3, 'F4'], [5, 'E4'], [6, 'D4'], [7, 'C4'], [8, 'A3'], [9, 'D4']],
    bass: [[0, 'D3'], [3, 'A2'], [6, 'C3'], [9, 'D3']] },
  reponse: { mel: [[0, 'F4'], [1, 'G4'], [2, 'A4'], [3, 'G4'], [4, 'F4'], [5, 'E4'], [6, 'F4'], [7.5, 'E4'], [8, 'C4'], [9, 'D4']],
    bass: [[0, 'D3'], [3, 'C3'], [6, 'F2'], [9, 'D3']] },
  complainte: { mel: [[0, 'D4'], [1, 'C4'], [2, 'A3'], [3, 'B3'], [4.5, 'A3'], [5, 'G3'], [6, 'F3'], [7, 'E3'], [8, 'F3'], [9, 'D3']],
    bass: [[0, 'D3'], [3, 'G2'], [6, 'A2'], [9, 'D2']] },
  attente: { mel: [[0, 'A3'], [1.5, 'C4'], [2, 'D4'], [3, 'E4'], [4, 'D4'], [5, 'C4'], [6, 'A3'], [8, 'G3'], [9, 'A3']],
    bass: [[0, 'D3'], [3, 'C3'], [6, 'F2'], [9, 'A2']] },
};
// Chant de l'orgue (section B) : [début, durée, note], en secondes depuis le début de la section.
const ORGAN_LINE = [[2, 9, 'A3'], [10, 7, 'G3'], [16, 7, 'F3'], [22, 6, 'E3'], [27, 15, 'D3']];
// Niveau du bourdon le long de la boucle : [instant (s), niveau] ; même niveau aux deux bouts.
const DRONE_CURVE = [[0, 0.75], [40, 0.9], [50, 0.95], [92, 0.95], [99, 0.65], [121.5, 0.95], [123, 0.25], [131, 0.35], [144, 0.75]];
// Souffle de la cendre : plus présent quand le reste se tait.
const ASH_CURVE = [[0, 0.8], [46, 0.6], [96, 0.6], [122, 0.7], [126, 1.25], [138, 1.1], [144, 0.8]];

// Générateur pseudo-aléatoire à graine (mulberry32) : une graine donne toujours les mêmes choix (phrases, ornements,
// instants) ; seuls le grain du bruit et les infimes désaccords des cloches changent.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Les nappes se répètent toutes les 48 s (un tiers de la boucle) ; leurs niveaux suivent les courbes sur toute la boucle.
const BED_PERIOD = TITLE_LOOP / 3;
// Fréquence arrondie à un nombre entier de cycles sur la période : le bourdon reprend exactement en phase.
const onBed = (f) => Math.max(1, Math.round(f * BED_PERIOD)) / BED_PERIOD;
function curveAt(curve, m) {
  m = ((m % TITLE_LOOP) + TITLE_LOOP) % TITLE_LOOP;
  for (let i = 1; i < curve.length; i++) {
    const [t1, v1] = curve[i], [t0, v0] = curve[i - 1];
    if (m <= t1) return v0 + (v1 - v0) * (m - t0) / (t1 - t0);
  }
  return curve[0][1];
}
async function renderOffline(ctx) {
  const p = ctx.startRendering();
  return p?.then ? p : new Promise((ok) => { ctx.oncomplete = (e) => ok(e.renderedBuffer); });
}
// Rendu avec des événements créés juste à temps : le rendu s'interrompt toutes les `chunk` secondes (suspend) pour créer
// les nœuds de la tranche qui vient. Créés tous d'avance, des centaines de nœuds en attente coûteraient du calcul
// pendant tout le rendu (plusieurs fois plus lent dans Chromium).
async function renderScheduled(ctx, queue, chunk = 2) {
  const groups = new Map();
  for (const [t, fn] of queue) {
    const c = ctx.suspend ? Math.max(0, Math.floor(t / chunk) * chunk) : 0;
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(fn);
  }
  for (const [c, fns] of groups) {
    if (c === 0) fns.forEach((fn) => fn());
    else ctx.suspend(c).then(() => { fns.forEach((fn) => fn()); ctx.resume(); });
  }
  return renderOffline(ctx);
}

// Nappes continues (bourdon de vielle, orgue grave, souffle de la cendre) : périodiques sur BED_PERIOD (fréquences et
// oscillations lentes arrondies, bruit de 4 s), rendues une seule fois avec une avance `pre` (filtres établis), puis
// refermées par un fondu enchaîné de `xf` secondes. Quatre canaux : bourdon (gauche, droite), cendre (gauche, droite),
// pour que le mixage leur applique séparément leur courbe de niveau. Sans réverbération : elles sont diffuses
// d’elles-mêmes, et une convolution de plus doublerait le temps de calcul.
async function renderTitleBeds(OAC, sr, pre, xf) {
  const len = pre + BED_PERIOD + xf;
  const ctx = new OAC(4, Math.ceil(len * sr), sr);
  ctx.destination.channelCount = 4; ctx.destination.channelInterpretation = 'discrete';
  const merger = ctx.createChannelMerger(4); merger.connect(ctx.destination);
  const toChannels = (node, first) => {
    const split = ctx.createChannelSplitter(2); node.connect(split);
    split.connect(merger, 0, first); split.connect(merger, 1, first + 1);
  };
  const osc = (type, f, out, gain, detune = 0) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = onBed(f) + detune;
    const g = ctx.createGain(); g.gain.value = gain; o.connect(g).connect(out); o.start(0); return o;
  };
  const lfo = (cycles, depth, param) => { // `cycles` oscillations par période
    const o = ctx.createOscillator(); o.frequency.value = cycles / BED_PERIOD;
    const g = ctx.createGain(); g.gain.value = depth; o.connect(g).connect(param); o.start(0);
  };
  // Vielle à roue : ré et la en dents de scie, désaccordés (battements lents), filtrés ; une pointe nasale.
  const drone = ctx.createGain(); drone.gain.value = 0.055; drone.channelCount = 2; drone.channelCountMode = 'explicit';
  // Le timbre respire (une fois toutes les 24 s) : deux filtres fixes, sombre et clair, mélangés par une oscillation
  // de leurs volumes (moduler la fréquence d'un filtre le recalculerait à chaque échantillon : trop lent).
  const nasal = ctx.createBiquadFilter(); nasal.type = 'peaking'; nasal.frequency.value = 1050; nasal.Q.value = 2.5; nasal.gain.value = 5;
  nasal.connect(drone);
  const vIn = ctx.createGain();
  for (const [cut, sign] of [[420, 1], [950, -1]]) {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.value = sign > 0 ? 0.6 : 0.4; lfo(2, 0.4 * sign, g.gain);
    vIn.connect(lp).connect(g).connect(nasal);
  }
  const vPan = ctx.createStereoPanner(); vPan.pan.value = -0.12;
  const vPan2 = ctx.createStereoPanner(); vPan2.pan.value = 0.12;
  vPan.connect(vIn); vPan2.connect(vIn);
  osc('sawtooth', NOTE.D2, vPan, 0.5); osc('sawtooth', NOTE.D2, vPan2, 0.45, 7 / BED_PERIOD);
  osc('sawtooth', NOTE.A2, vPan2, 0.28); osc('sawtooth', NOTE.D3, vPan, 0.12, 5 / BED_PERIOD);
  // Orgue grave : un ré presque pur, sous la vielle.
  osc('sine', NOTE.D2 / 2, drone, 0.3); osc('sine', NOTE.D2, drone, 0.35);
  toChannels(drone, 0);
  // Souffle de la cendre : bruit filtré qui monte et retombe (trois bandes, chacune avec sa propre lenteur).
  const noise = noiseBuffer(ctx, 4);
  const ash = ctx.createGain(); ash.gain.value = 0.05; ash.channelCount = 2; ash.channelCountMode = 'explicit';
  for (const [freq, q, pan, cycles, offset] of [[480, 0.7, -0.4, 2, 0], [900, 0.6, 0.35, 3, 1.3], [1600, 0.9, 0, 5, 2.6]]) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0.5; lfo(cycles, 0.45, g.gain);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(bp).connect(g).connect(p).connect(ash); s.start(0, offset);
  }
  const hiss = ctx.createBufferSource(); hiss.buffer = noise; hiss.loop = true;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5200;
  const hg = ctx.createGain(); hg.gain.value = 0.12; hiss.connect(hp).connect(hg).connect(ash); hiss.start(0, 1);
  toChannels(ash, 2);
  return renderOffline(ctx);
}

// Événements (cloches, luth, orgue, coups à rebours, braises) : placés dans [0, boucle), rendus avec leur queue, que
// l'on replie ensuite sur le début (la résonance de la fin de boucle sonne par-dessus son commencement).
async function renderTitleEvents(OAC, sr, tail, rnd, reversed) {
  const len = TITLE_LOOP + tail;
  const ctx = new OAC(2, Math.ceil(len * sr), sr);
  const r = (a, b) => a + rnd() * (b - a);
  const queue = [], later = (t, fn) => queue.push([t, fn]); // les tirages au sort se font tout de suite, les nœuds plus tard
  const master = ctx.createGain(); master.connect(ctx.destination);
  const rev = ctx.createConvolver(); rev.buffer = impulse(ctx, 4.5, 2.2);
  const revIn = ctx.createGain(); revIn.gain.value = 0.5; revIn.connect(rev).connect(master);
  const bus = ({ gain = 1, pan = 0, cutoff = 20000, wet = 0 } = {}) => {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain(); g.gain.value = gain;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    f.connect(g).connect(p).connect(master);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; p.connect(w).connect(revIn); }
    return f;
  };
  const noise = noiseBuffer(ctx, 2);
  // Glas lointain : la cloche fêlée du village (sol grave), très loin, longue, noyée dans la réverbération.
  const glas = bus({ gain: 0.16, pan: -0.25, cutoff: 1300, wet: 1.1 });
  const toll = (t, length = 1.5, gain = 1) => later(t, () => synthBell(ctx, glas, t, { f: 98, noise, cracked: 0.8, length, gain }));
  // Luth : cordes pincées, un peu de rubato, parfois un ornement (petite note un ton au-dessus, juste avant).
  const plucks = new Map(), lute = bus({ gain: 0.42, pan: 0.18, cutoff: 2600, wet: 0.45 });
  const pluck = (t, name, gain, f = NOTE[name]) => later(t, () => playBuffer(ctx, lute, t, pluckBuffer(ctx, f, plucks), { gain, dur: 2.1 }));
  const steps = Object.keys(NOTE);
  const phrase = (t0, key, gain = 1) => {
    const { mel, bass } = LUTE_PHRASES[key];
    for (const [beat, name] of mel) {
      const t = t0 + beat + r(-0.03, 0.04) + (beat === 9 ? r(0.05, 0.2) : 0); // la dernière note s'attarde
      const v = gain * r(0.62, 0.8) * (beat % 3 === 0 ? 1.1 : 1);
      if (rnd() < 0.16 && beat > 0) {
        const up = steps[Math.min(steps.length - 1, steps.indexOf(name) + 1)];
        pluck(t - 0.11, up, v * 0.5);
      }
      pluck(t, name, v);
    }
    for (const [beat, name] of bass) {
      const t = t0 + beat + r(-0.01, 0.01);
      pluck(t, name, gain * 0.42, NOTE[name] / 2);
      if (beat === 0) pluck(t + 0.045, name, gain * 0.28); // accord égrené
    }
  };
  // Orgue : un chant tenu, trois sinus par note, vibrato lent ; montée et extinction douces.
  const organ = bus({ gain: 0.06, pan: -0.1, cutoff: 1900, wet: 0.7 });
  const pipe = (t, dur, f) => later(t, () => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 1.8);
    g.gain.setValueAtTime(1, t + dur - 0.5); g.gain.linearRampToValueAtTime(0, t + dur + 2.2);
    g.connect(organ);
    const vib = ctx.createOscillator(); vib.frequency.value = 4.6; const vg = ctx.createGain(); vg.gain.value = f * 0.003;
    vib.connect(vg); vib.start(t); vib.stop(t + dur + 2.3);
    for (const [h, a] of [[1, 1], [2, 0.32], [3, 0.12], [4, 0.05]]) {
      const o = ctx.createOscillator(); o.frequency.value = f * h; vg.connect(o.frequency);
      const a2 = ctx.createGain(); a2.gain.value = a; o.connect(a2).connect(g); o.start(t); o.stop(t + dur + 2.3);
    }
  });
  // Braises : de rares crépitements, très bas.
  const embers = bus({ gain: 0.5, pan: 0, cutoff: 9000, wet: 0.2 });
  for (let t = r(2, 6); t < TITLE_LOOP - 1; t += r(2.5, 7)) {
    const opts = { type: 'highpass', freq: r(3000, 6000), q: 0.7, peak: r(0.01, 0.025), dur: r(0.008, 0.02) };
    later(t, () => noiseBurst(ctx, noise, embers, t, opts));
  }

  // A — l'appel (0–48 s).
  for (const at of [1, 13, 25, 37]) toll(at + r(-0.4, 0.4));
  const [a1, a2] = rnd() < 0.5 ? ['question', 'reponse'] : ['question', 'attente'];
  phrase(15 + r(0, 0.5), a1); phrase(27.5 + r(0, 0.4), a2, 0.95);
  // B — la complainte (48–96 s).
  toll(49 + r(-0.3, 0.3), 1.3, 0.85); toll(85 + r(-0.3, 0.3), 1.3, 0.8);
  for (const [t, dur, name] of ORGAN_LINE) pipe(48 + t, dur, NOTE[name]);
  const bOrder = rnd() < 0.5 ? ['complainte', 'reponse', 'question'] : ['complainte', 'attente', 'reponse'];
  bOrder.forEach((k, i) => phrase(51 + i * 12 + r(0, 0.3), k, i === 2 ? 0.85 : 1));
  // C — les sept coups à rebours (96–144 s) : chaque coup est la cloche retournée, sa résonance monte jusqu'à l'attaque.
  if (reversed.rebours) {
    const rb = bus({ gain: 0.36, pan: 0.05, cutoff: 3200, wet: 0.9 });
    const first = 104 + r(-0.5, 0.5);
    for (let i = 0; i < 7; i++) {
      const buf = i === 6 && reversed.fendu ? reversed.fendu : reversed.rebours;
      const attack = first + i * 2.9;
      const rate = 1 - i * 0.004; // chaque coup un peu plus grave
      const start = attack - (buf.duration - 0.03) / rate;
      later(start, () => playBuffer(ctx, rb, start, buf, { gain: 0.55 + i * 0.07, rate }));
    }
  }
  toll(127 + r(-0.3, 0.3), 2.2, 0.9); // le glas qui ne finit pas de résonner
  phrase(133 + r(0, 0.3), 'attente', 0.6); // le luth revient, à peine : il rouvre la boucle
  return renderScheduled(ctx, queue);
}

// Rend le thème complet : AudioBuffer stéréo d'exactement TITLE_LOOP secondes, prêt à boucler.
export async function renderTitleTheme({ seed = (Math.random() * 2 ** 32) >>> 0, sampleRate = TITLE_RATE } = {}) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) throw new Error('OfflineAudioContext indisponible');
  const rnd = seeded(seed), sr = sampleRate, pre = 1, xf = 8, tail = 16;
  const [rebours, fendu] = await Promise.all([renderReversedBell(sr, false), renderReversedBell(sr, true)]);
  const [beds, events] = await Promise.all([
    renderTitleBeds(OAC, sr, pre, xf),
    renderTitleEvents(OAC, sr, tail, rnd, { rebours, fendu }),
  ]);
  const n = Math.round(TITLE_LOOP * sr), nb = Math.round(BED_PERIOD * sr), P = Math.round(pre * sr), X = Math.round(xf * sr);
  // Niveaux du bourdon et de la cendre, lus dans leurs courbes (un point toutes les 10 ms, interpolé).
  const step = Math.round(sr / 100), lv = (curve) => Float32Array.from({ length: Math.ceil(n / step) + 2 }, (_, j) => curveAt(curve, j * step / sr));
  const droneLv = lv(DRONE_CURVE), ashLv = lv(ASH_CURVE);
  const at = (arr, i) => { const j = i / step, j0 = Math.floor(j); return arr[j0] + (arr[j0 + 1] - arr[j0]) * (j - j0); };
  // Une période de nappes bouclable : fondu enchaîné entre la fin (qui précède le début) et le début.
  const bedLoop = (ch) => {
    const b = beds.getChannelData(ch), o = new Float32Array(nb);
    for (let i = 0; i < nb; i++) o[i] = i < X ? b[P + i] * (i / X) + b[P + nb + i] * (1 - i / X) : b[P + i];
    return o;
  };
  const out = new OAC(2, n, sr).createBuffer(2, n, sr);
  let peak = 1e-9, sum = 0;
  for (let ch = 0; ch < 2; ch++) {
    const dr = bedLoop(ch), as = bedLoop(ch + 2), e = events.getChannelData(ch), o = out.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      const k = i % nb;
      // Événements : la queue qui dépasse la boucle est repliée sur son début.
      const ev = e[i] + (n + i < e.length ? e[n + i] : 0);
      const v = o[i] = dr[k] * at(droneLv, i) + as[k] * at(ashLv, i) + ev;
      peak = Math.max(peak, Math.abs(v)); sum += v * v;
    }
  }
  // Normalisation : la sonie visée, sans jamais dépasser la crête visée.
  const k = Math.min(TITLE_RMS / Math.sqrt(sum / (2 * n)), TITLE_PEAK / peak);
  for (let ch = 0; ch < 2; ch++) { const o = out.getChannelData(ch); for (let i = 0; i < n; i++) o[i] *= k; }
  return out;
}

// ------------------------------------------------------------------ moteur
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.mode = 'tout';
    try { this.mode = localStorage.getItem(SETTINGS_KEY) ?? 'tout'; } catch { /* stockage indisponible */ }
    if (!MODES.includes(this.mode)) this.mode = 'tout';
    this.wanted = null;
    this.current = null; // musique en cours { name, src, gain, started, loop }
    this.musicCache = new Map(); // nom -> Promise<AudioBuffer> (3 au plus en mémoire)
    this.resumeAt = {}; // nom -> position où reprendre une musique quittée récemment
    this.buf = {};
    this.L = { x: 47.5, y: 43.4, space: null, moved: 0 }; // auditeur (le joueur)
    this.world = null;
    this.npcs = [];
    this.period = 'jour';
    this.lastHour = null;
    this.dbg = { tolls: [], strikes: 0, lastStrikeGain: 0, events: {}, ui: {} };
  }

  // À appeler lors d'un geste de l'utilisateur (règle des navigateurs).
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // Téléphone : tampon audio plus long (« playback », quelques dizaines de ms au lieu de 10). Le son part un peu plus
    // tard, mais un ralentissement passager du téléphone ne fait plus manquer de paquet (craquements, grésillements).
    const c = this.ctx = new AC(MOBILE ? { latencyHint: 'playback' } : undefined);
    const gain = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; };
    const lowpass = (f = 20000) => { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = 0.5; return b; };
    // Sortie : quand plusieurs bruitages s'empilent (plusieurs ennemis), le total dépassait 1 et saturait net
    // (grésillement). Écrêtage doux : sans effet jusqu'à 0,8 (le jeu normal reste dessous), il arrondit au-delà.
    // (Pas de DynamicsCompressor : Chrome lui ajoute un gain automatique qui remonterait tout le mixage.)
    this.output = c.createWaveShaper(); this.output.curve = softClip();
    this.output.connect(c.destination);
    this.master = gain(VOLUMES.general); this.master.connect(this.output);
    // Musique : entrée -> filtre (étouffée à l'intérieur) -> volume -> mode -> général.
    this.musicBus = gain(); this.musicBus.connect(this.master);
    this.musicVol = gain(VOLUMES.musique); this.musicVol.connect(this.musicBus);
    this.musicLP = lowpass(); this.musicLP.connect(this.musicVol);
    this.sfxBus = gain(VOLUMES.effets); this.sfxBus.connect(this.master);
    this.ambBus = gain(VOLUMES.ambiance); this.ambBus.connect(this.master);
    // Dehors (vent, pluie, bêtes) : étouffé quand on est dans un bâtiment.
    this.outGain = gain(); this.outLP = lowpass(); this.outLP.connect(this.outGain).connect(this.ambBus);
    // Réverbération : la convolution est le calcul le plus lourd du mixage ; plus courte sur téléphone.
    this.reverb = c.createConvolver(); this.reverb.buffer = MOBILE ? impulse(c, 1.6, 3) : impulse(c);
    this.reverbIn = gain(VOLUMES.reverb); this.reverbIn.connect(this.reverb);
    this.reverbOut = gain(); this.reverb.connect(this.reverbOut).connect(this.ambBus);
    this.noise = noiseBuffer(c);
    this.plucks = new Map();
    this.applyMode();
    for (const [k, url] of Object.entries(SAMPLES)) {
      loadBuffer(c, url).then((b) => { this.buf[k] = b; if (k === 'vent' || k === 'feu') this.startBeds(); })
        .catch((e) => console.warn('son', k, e));
    }
    this.babble = babbleBuffer(c);
    this.startBeds();
    this.timer = setInterval(() => this.tick(), 100);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { clearInterval(this.timer); this.timer = null; c.suspend(); } // onglet masqué : plus de tick
      else {
        this.timer ??= setInterval(() => this.tick(), 100);
        if (this.mode !== 'muet') c.resume();
      }
    });
    // iOS : le contexte peut passer en « interrupted » (appel, verrouillage) ; un geste de l'utilisateur le relance.
    addEventListener('pointerdown', () => { if (this.mode !== 'muet' && !document.hidden && c.state !== 'running') c.resume?.(); }, { passive: true });
    this.updateListener(true);
    if (this.wanted) { const w = this.wanted; this.wanted = null; this.play(w); }
  }

  applyMode() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.mode === 'tout' ? 1 : 0, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(this.mode === 'muet' ? 0 : VOLUMES.effets, t, 0.1);
    this.ambBus.gain.setTargetAtTime(this.mode === 'muet' ? 0 : VOLUMES.ambiance, t, 0.1);
  }

  cycleMode() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    try { localStorage.setItem(SETTINGS_KEY, this.mode); } catch { /* ignoré */ }
    this.applyMode();
    return this.mode;
  }

  label() { return { tout: 'Son : musique et effets', effets: 'Son : effets seuls', muet: 'Son : muet' }[this.mode]; }

  // ---------------------------------------------------------------- musique
  musicBuffer(name) {
    if (!this.musicCache.has(name)) {
      const def = MUSIC[name];
      const p = def.synth ? def.synth() : loadBuffer(this.ctx, def.url);
      p.catch(() => this.musicCache.delete(name));
      this.musicCache.set(name, p);
      // Mémoire : une piste décodée pèse ~20 Mo ; on garde les trois dernières (une seule, plus celle en fondu,
      // sur écran tactile ou petit écran).
      const keep = (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700) ? 1 : 3;
      while (this.musicCache.size > keep) {
        const old = [...this.musicCache.keys()].find((k) => k !== name && k !== this.current?.name);
        if (!old) break;
        this.musicCache.delete(old);
      }
    } else { const p = this.musicCache.get(name); this.musicCache.delete(name); this.musicCache.set(name, p); }
    return this.musicCache.get(name);
  }

  // Prépare une musique synthétisée avant tout geste (un rendu hors ligne n'a pas besoin du contexte audio) :
  // le thème de l'écran titre est prêt au premier clic. Rien si la musique est coupée.
  prepare(name) {
    if (!MUSIC[name]?.synth || this.mode !== 'tout') return;
    this.musicBuffer(name).catch((e) => console.warn('musique', name, e));
  }

  play(name) {
    if (this.wanted === name) return;
    this.wanted = name;
    if (!this.ctx || !MUSIC[name]) return;
    this.musicBuffer(name).then((buf) => {
      if (this.wanted !== name || this.current?.name === name) return;
      this.startMusic(name, buf);
    }).catch((e) => console.warn('musique', name, e));
  }

  startMusic(name, buf) {
    const c = this.ctx, t = c.currentTime, def = MUSIC[name];
    if (this.current) {
      const o = this.current;
      o.gain.gain.cancelScheduledValues(t);
      o.gain.gain.setValueAtTime(o.gain.gain.value, t);
      o.gain.gain.linearRampToValueAtTime(0, t + FADE);
      o.src.stop(t + FADE + 0.1);
      this.resumeAt[o.name] = { pos: (t - o.started) % o.loop, at: t };
    }
    // Chromium/Firefox retirent le délai de l'encodeur (durée = boucle) ; sinon on saute le silence de tête.
    // Thème synthétisé : le tampon est la boucle exacte.
    const { start, end, loop } = def.synth ? { start: 0, end: buf.duration, loop: buf.duration } : loopPoints(buf, def.loop);
    const src = c.createBufferSource();
    src.buffer = buf; src.loop = true; src.loopStart = start; src.loopEnd = end;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(def.gain, t + FADE);
    src.connect(g).connect(this.musicLP);
    // Retour vers une musique quittée il y a moins de 3 minutes : on reprend où on en était.
    const r = this.resumeAt[name];
    const pos = r && t - r.at < 180 ? r.pos % loop : 0;
    src.start(t, start + pos);
    this.current = { name, src, gain: g, started: t - pos, loop };
  }

  // ---------------------------------------------------------------- nappes continues
  // Vent (échantillon en boucle), pluie (bruit filtré), feux, rumeur de l'auberge.
  startBeds() {
    const c = this.ctx;
    if (!c) return;
    const loopSrc = (buf, loopLen, rate = 1) => {
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
      const lp = loopPoints(buf, loopLen);
      s.loopStart = lp.start; s.loopEnd = lp.end;
      s.start(c.currentTime, lp.start + Math.random() * lp.loop * 0.9);
      return s;
    };
    if (!this.rain) {
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.6;
      this.rain = c.createGain(); this.rain.gain.value = 0;
      s.connect(f).connect(this.rain).connect(this.outLP); s.start();
    }
    if (!this.wind && this.buf.vent) {
      this.wind = c.createGain(); this.wind.gain.value = 0;
      loopSrc(this.buf.vent, LOOPS.vent).connect(this.wind).connect(this.outLP);
      this.applyWeather();
    }
    if (!this.innBed && this.babble) {
      const s = c.createBufferSource(); s.buffer = this.babble; s.loop = true; s.start();
      this.innBed = this.emitter(s, INN, { ref: 3, max: 18, gain: VOLUMES.auberge });
    }
    // Place du marché : rumeur de la foule le jour (selon le monde présent) ; fontaine : eau qui ruisselle.
    if (!this.marketBed && this.ctx && this.world) {
      this.crowd = babbleBuffer(c, 11, 8);
      const s = c.createBufferSource(); s.buffer = this.crowd; s.loop = true; s.playbackRate.value = 0.94; s.start();
      this.marketBed = this.emitter(s, MARKET, { ref: 5, max: 26, gain: VOLUMES.marche });
      const w = c.createBufferSource(); w.buffer = this.noise; w.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.5;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
      // Clapotis : le volume ondule lentement.
      const lfo = c.createOscillator(), lg = c.createGain(), wg = c.createGain();
      lfo.frequency.value = 0.7; lg.gain.value = 0.3; wg.gain.value = 0.7;
      lfo.connect(lg).connect(wg.gain); lfo.start();
      w.connect(bp).connect(hp).connect(wg); w.start();
      this.fountainBed = this.emitter(wg, FOUNTAIN, { ref: 2, max: 14, gain: VOLUMES.fontaine });
    }
    if (!this.fireBeds && this.buf.feu && this.world) {
      this.fireBeds = this.world.fires.filter((f) => !f.lumiere).map((f) => {
        const pos = { x: f.x, y: f.y, space: this.world.buildingAt(f.x, f.y) };
        return this.emitter(loopSrc(this.buf.feu, LOOPS.feu, rand(0.85, 1.12)), pos, { ref: 1.3, max: 10, gain: VOLUMES.feu * clamp(f.s ?? 1, 0.35, 1) });
      });
    }
    this.updateListener(true);
  }

  // Source continue spatialisée : src -> filtre -> volume -> stéréo -> ambiance (+ réverbération).
  emitter(src, pos, { ref, max, gain, reverb = 0 }) {
    const c = this.ctx;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000;
    const g = c.createGain(); g.gain.value = 0;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    src.connect(lp).connect(g);
    if (pan) g.connect(pan).connect(this.ambBus); else g.connect(this.ambBus);
    if (reverb) { const s = c.createGain(); s.gain.value = reverb; g.connect(s).connect(this.reverbIn); }
    return { src, lp, g, pan, pos, ref, max, gain, level: 0 };
  }

  // Effet d'une source placée en (x, y, espace) pour l'auditeur : volume, stéréo, coupure des aigus.
  spatial(pos, ref, max) {
    const L = this.L;
    const dx = pos.x - L.x, dy = pos.y - L.y, d = Math.hypot(dx, dy);
    let gain = 1 / (1 + (d / ref) ** 2);
    if (d >= max) gain = 0; else if (d > max * 0.6) gain *= (max - d) / (max * 0.4);
    let cutoff = Math.max(900, 18000 / (1 + d / 12)); // l'air mange les aigus au loin
    // Vue isométrique : à l'écran, la gauche/droite correspond à x - y.
    const pan = clamp((dx - dy) / 14, -1, 1) * 0.8;
    const here = L.space ?? null, space = pos.space ?? null;
    // À travers les murs : plus bas et sourd. Le clocher s'entend depuis la nef ; forge et auberge laissent filer le son.
    let wall = null;
    if (space === 'clocher') wall = here === null ? null : here === 'eglise' ? { gain: 0.75, cutoff: 2200 } : { gain: 0.25, cutoff: 600 };
    else if (space !== here) wall = here === null && pos.leak ? pos.leak : { gain: 0.25, cutoff: 600 };
    if (wall) { gain *= wall.gain; cutoff = Math.min(cutoff, wall.cutoff); }
    return { gain, pan: here !== null && !wall ? pan * 0.5 : pan, cutoff, d };
  }

  updateEmitter(e, immediate) {
    const s = this.spatial(e.pos, e.ref, e.max), t = this.ctx.currentTime, k = immediate ? 0.01 : 0.25;
    e.level = s.gain * e.gain * (e.mul ?? 1);
    e.g.gain.setTargetAtTime(e.level, t, k);
    e.lp.frequency.setTargetAtTime(s.cutoff, t, k);
    e.pan?.pan.setTargetAtTime(s.pan, t, k);
  }

  // Bruit ponctuel spatialisé. `make(out, t)` y branche sa synthèse ou son échantillon.
  oneShot(pos, { ref, max, gain = 1, reverb = 0 }, make, at = 0) {
    const c = this.ctx;
    if (!c || this.mode === 'muet') return 0;
    const s = this.spatial(pos, ref, max), level = s.gain * gain;
    if (level < 0.002) return 0;
    const t = Math.max(c.currentTime, at || c.currentTime);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = s.cutoff;
    const g = c.createGain(); g.gain.value = level;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    lp.connect(g);
    if (pan) { pan.pan.value = s.pan; g.connect(pan).connect(this.ambBus); } else g.connect(this.ambBus);
    if (reverb) { const r = c.createGain(); r.gain.value = reverb; g.connect(r).connect(this.reverbIn); }
    make(lp, t);
    setTimeout(() => { lp.disconnect(); g.disconnect(); pan?.disconnect(); }, (t - c.currentTime + 14) * 1000);
    return level;
  }

  // ---------------------------------------------------------------- auditeur
  // Appelé à chaque état du serveur : position du joueur, bâtiment où il se trouve (ou null), contexte.
  // Presque mort (moins d'un quart des PV) : l'essieu de la charrette se rapproche (voir tick).
  setDanger(on) { this.danger = !!on; }

  // world : le monde ouvert (sources fixes du bourg, une fois) ; ground : la carte où l'on marche (sol des pas, zone sûre).
  setListener(x, y, space, { hour, period, npcs, world, ground } = {}) {
    const L = this.L;
    const prevSpace = L.space;
    const moved = Math.hypot(x - L.x, y - L.y);
    if (moved > 0.03 && moved < 3) L.movingUntil = performance.now() + 260;
    Object.assign(L, { x, y, space: space ?? null });
    if (world && !this.world) { this.world = world; useWorldSounds(world); this.startBeds(); }
    if (ground) this.ground = ground;
    if (npcs) this.npcs = npcs;
    if (period) this.period = period;
    if (this.ctx && L.init && prevSpace !== L.space && moved < 3) this.door(prevSpace ?? L.space);
    L.init = true;
    if (hour !== undefined) this.checkBell(hour);
    this.updateListener();
  }

  updateListener(immediate = false) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, k = immediate ? 0.01 : 0.4;
    const inside = this.L.space !== null;
    this.musicLP.frequency.setTargetAtTime(inside ? 1300 : 20000, t, k);
    this.musicVol.gain.setTargetAtTime(VOLUMES.musique * (inside ? 0.7 : 1), t, k);
    this.outLP.frequency.setTargetAtTime(inside ? 650 : 20000, t, k);
    this.outGain.gain.setTargetAtTime(inside ? 0.35 : 1, t, k);
    // Rumeur de l'auberge : selon le nombre de clients et l'heure.
    if (this.innBed) {
      const patrons = this.npcs.filter((n) => this.world?.buildingAt(n.x, n.y) === 'auberge').length;
      const evening = this.period === 'soir' || this.period === 'nuit';
      this.innBed.mul = clamp(patrons / 3, 0.25, 1) * (evening ? 1 : 0.45);
    }
    // Marché : la foule du jour (villageois autour de la place), presque rien la nuit.
    if (this.marketBed) {
      const crowd = this.npcs.filter((n) => Math.hypot(n.x - MARKET.x, n.y - MARKET.y) < 10).length;
      const day = this.period === 'jour' ? 1 : this.period === 'aube' || this.period === 'soir' ? 0.4 : 0.05;
      this.marketBed.mul = clamp(crowd / 6, 0.15, 1) * day;
    }
    for (const e of [this.innBed, this.marketBed, this.fountainBed, ...(this.fireBeds ?? [])]) if (e) this.updateEmitter(e, immediate);
    this.applyWeather();
  }

  // ---------------------------------------------------------------- météo
  setWeather(meteo, inside) {
    this.meteo = meteo;
    this.insideHint = inside;
    this.applyWeather();
  }

  applyWeather() {
    if (!this.ctx) return;
    const m = this.meteo, t = m?.type, k = m?.intensity ?? 0;
    const g = this.ground ?? this.world, wild = g ? !g.inSafeZone(this.L.x, this.L.y) : false;
    const rain = t === 'pluie' ? k : t === 'orage' ? 1.4 * k : 0;
    const wind = 0.45 + (wild ? 0.25 : 0) + (t === 'orage' ? 0.8 * k : t === 'neige' || t === 'brume' ? 0.4 * k : t === 'cendres' ? 0.5 * k : t === 'pluie' ? 0.3 * k : 0);
    const now = this.ctx.currentTime;
    this.rain?.gain.setTargetAtTime(VOLUMES.pluie * rain, now, 0.8);
    this.wind?.gain.setTargetAtTime(VOLUMES.vent * wind, now, 0.8);
  }

  // ---------------------------------------------------------------- événements
  checkBell(hour) {
    const h = Math.floor(hour) % 24; // l'état arrondit : 23,999 h peut arriver comme « 24 »
    const prev = this.lastHour;
    this.lastHour = h;
    if (prev === null || h === prev || (h - prev + 24) % 24 !== 1) return; // pas au premier état ni après un saut d'heure
    // Une seule frappe à chaque heure, l'angélus (3) à 6 h, midi et 18 h ; à minuit, sept coups.
    const n = h === 0 ? 7 : h === 6 || h === 12 || h === 18 ? 3 : 1;
    this.toll(n);
  }

  toll(n = 1) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.1;
    for (let i = 0; i < n; i++) {
      const lvl = this.oneShot(BELL, { ref: 22, max: 140, gain: VOLUMES.cloche, reverb: 0.6 },
        (out, t) => synthBell(this.ctx, out, t, { f: 98 * (n === 7 ? 1 - i * 0.004 : 1), noise: this.noise, cracked: 1 + i * 0.15 }), t0 + i * 2.9);
      this.dbg.tolls.push({ at: t0 + i * 2.9, level: lvl });
    }
    this.dbg.tolls = this.dbg.tolls.slice(-14);
  }

  // Prologue (client/prologue.js) : la cloche lointaine, puis les sept coups à rebours de la Mère fêlée.
  // « far » : un coup ordinaire, très loin. « rebours » : le même coup rendu hors ligne puis retourné
  // (la résonance monte, l'attaque vient en dernier). « fendu » : le septième, deux rebours désaccordés.
  // Passe par les effets : coupé en mode muet comme le reste.
  // Calcul des coups retournés dès l'ouverture du prologue : ils sont prêts à la planche V.
  prologueWarm() {
    if (!this.ctx) return;
    this.reversed ??= {};
    for (const k of ['rebours', 'fendu']) this.reversed[k] ??= renderReversedBell(this.ctx.sampleRate, k === 'fendu').catch(() => null);
  }

  async prologueBell(kind = 'far') {
    const c = this.ctx;
    if (!c || this.mode === 'muet') return;
    if (kind === 'flamme') { // « Silence. Une flamme crépite. »
      if (this.buf.feu) playBuffer(c, this.sfxBus, c.currentTime + 0.05, this.buf.feu, { gain: 0.5, dur: 3.5 });
      return;
    }
    const out = c.createGain(); out.gain.value = kind === 'far' ? 0.5 : 0.8;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'far' ? 1400 : 4200;
    lp.connect(out).connect(this.sfxBus);
    const r = c.createGain(); r.gain.value = 0.9; out.connect(r).connect(this.reverbIn);
    if (kind === 'far') {
      synthBell(c, lp, c.currentTime + 0.05, { f: 98, noise: this.noise, cracked: 0.6, length: 1.4 });
    } else {
      this.prologueWarm();
      const buf = await this.reversed[kind];
      if (buf) playBuffer(c, lp, c.currentTime + 0.02, buf, { gain: 1 });
    }
    setTimeout(() => { lp.disconnect(); out.disconnect(); r.disconnect(); }, 16000);
  }

  door(spaceId) {
    const heavy = spaceId === 'eglise' || spaceId === 'forge';
    this.oneShot({ x: this.L.x, y: this.L.y, space: this.L.space }, { ref: 3, max: 10, gain: VOLUMES.porte, reverb: heavy ? 0.4 : 0.1 },
      (out, t) => {
        playBuffer(this.ctx, out, t, this.buf.porte, { rate: heavy ? 0.72 : rand(0.92, 1.05) });
        if (heavy) synthAnvil(this.ctx, out, t + 0.45, { gain: 0.15, f: 180, noise: this.noise }); // le battant retombe
      });
    this.dbg.events.porte = (this.dbg.events.porte ?? 0) + 1;
  }

  // Ordonnanceur d'ambiance (toutes les 100 ms) : marteau, bêtes, puits, auberge, pas.
  tick() {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.mode === 'muet') return;
    if (!this.L.init) return; // écran titre : pas encore de monde autour de l'auditeur (seulement le vent)
    const now = c.currentTime, L = this.L, p = this.period, day = p === 'jour' || p === 'aube';
    const outside = L.space === null;
    const due = (k, lo, hi) => {
      this.next ??= {};
      if (this.next[k] === undefined) this.next[k] = now + rand(lo * 0.3, hi * 0.6);
      if (now < this.next[k]) return false;
      this.next[k] = now + rand(lo, hi);
      return true;
    };

    // Forge : Garin frappe par séries de sept, puis souffle ; parfois la trempe.
    const garin = this.npcs.find((n) => n.key === 'garin' || n.id === 'n_garin');
    this.hammerActive = !!garin && Math.hypot(garin.x - FORGE_PLACE.x, garin.y - FORGE_PLACE.y) < 3.5;
    const H = this.hammer ??= { t: 0, n: 0, series: 0 };
    if (this.hammerActive && Math.hypot(L.x - ANVIL.x, L.y - ANVIL.y) < 34) {
      if (H.t < now) H.t = now + 0.2;
      while (H.t < now + 0.25) {
        const i = H.n;
        const accent = i === 0 ? 1 : i === 6 ? 0.9 : 0.75 + Math.random() * 0.15;
        const lvl = this.oneShot(ANVIL, { ref: 4, max: 34, gain: VOLUMES.forge * accent, reverb: 0.35 },
          (out, t) => { synthAnvil(c, out, t, { gain: 1, noise: this.noise }); synthAnvil(c, out, t + 0.16, { gain: 0.22, noise: this.noise, f: 1060 }); }, H.t);
        this.dbg.strikes++; this.dbg.lastStrikeGain = lvl;
        H.n++;
        if (H.n >= 7) {
          H.n = 0; H.series++;
          if (H.series % 3 === 0) {
            this.oneShot(ANVIL, { ref: 4, max: 24, gain: VOLUMES.forge }, (out, t) => synthQuench(c, out, t, { noise: this.noise }), H.t + 1.2);
            H.t += rand(6, 9);
          } else H.t += rand(2.6, 5);
        } else H.t += rand(0.56, 0.66);
      }
    } else H.n = 0;

    // Corbeaux le jour, dehors ; plus nombreux près du cimetière et en forêt.
    if (day && due('corbeaux', 14, 40)) {
      const nearGraves = Math.hypot(L.x - GRAVES.x, L.y - GRAVES.y) < 16 || L.y < 34;
      if (nearGraves || Math.random() < 0.6) {
        const pos = { x: L.x + rand(-14, 14), y: L.y + rand(-14, 6), space: null };
        this.oneShot(pos, { ref: 8, max: 40, gain: VOLUMES.corbeaux, reverb: 0.2 },
          (out, t) => playBuffer(c, out, t, this.buf.corbeaux, { rate: rand(0.82, 1.05), offset: pick([0, 0, 1.2]), dur: rand(1.6, 3.6) }));
        this.dbg.events.corbeaux = (this.dbg.events.corbeaux ?? 0) + 1;
      }
    }
    // La charrette d'Aubin, la nuit hors les murs : on l'entend avant de la voir.
    const aubin = this.npcs.find((n) => n.key === 'aubin' || n.id === 'n_aubin');
    if (aubin && due('essieu', 1.6, 2.6)) {
      this.oneShot({ x: aubin.x, y: aubin.y, space: null }, { ref: 6, max: 46, gain: VOLUMES.essieu, reverb: 0.4 },
        (out, t) => synthAxle(c, out, t, { noise: this.noise }));
    }
    // Presque mort : l'essieu grince tout près, dans le dos (« c'est moi que vous entendez venir »).
    if (this.danger && due('essieuDanger', 5, 9)) {
      this.oneShot({ x: L.x + rand(-2, 2), y: L.y + 2.5, space: L.space }, { ref: 4, max: 20, gain: VOLUMES.essieu * 1.2, reverb: 0.5 },
        (out, t) => synthAxle(c, out, t, { noise: this.noise }));
    }
    // Nuit : chouettes, et des loups au nord (la forêt).
    if (p === 'nuit' && due('chouette', 14, 34)) {
      const pos = { x: L.x + rand(-16, 16), y: Math.min(L.y - rand(8, 16), 27), space: null };
      this.oneShot(pos, { ref: 10, max: 50, gain: VOLUMES.chouette, reverb: 0.5 }, (out, t) => synthOwl(c, out, t));
      this.dbg.events.chouette = (this.dbg.events.chouette ?? 0) + 1;
    }
    if (p === 'nuit' && due('loups', 35, 90)) {
      const pos = { x: rand(25, 70), y: rand(6, 20), space: null };
      this.oneShot(pos, { ref: 14, max: 90, gain: VOLUMES.loups, reverb: 0.9 }, (out, t) => synthWolf(c, out, t));
      this.dbg.events.loups = (this.dbg.events.loups ?? 0) + 1;
    }
    // Puits : le treuil grince, le seau tombe dans l'eau.
    if (p !== 'nuit' && Math.hypot(L.x - WELL.x, L.y - WELL.y) < 16 && due('puits', 12, 28)) {
      this.oneShot(WELL, { ref: 3, max: 16, gain: VOLUMES.puits }, (out, t) => {
        const r = rand(0.55, 0.75);
        playBuffer(c, out, t, this.buf.treuil, { rate: r });
        playBuffer(c, out, t + 0.9, this.buf.treuil, { rate: r * 0.9, gain: 0.7 });
        noiseBurst(c, this.noise, out, t + 2.3, { type: 'lowpass', freq: 700, q: 0.8, peak: 0.35, att: 0.01, dur: 0.5 });
        for (let i = 0; i < 4; i++) partial(c, out, t + 2.35 + i * rand(0.05, 0.12), rand(500, 900), 0.05, 0.06);
      });
      this.dbg.events.puits = (this.dbg.events.puits ?? 0) + 1;
    }
    // Auberge : verres qui trinquent, luth le soir.
    const nearInn = Math.hypot(L.x - INN.x, L.y - INN.y) < 18;
    const evening = p === 'soir' || p === 'nuit';
    if (nearInn && due('verres', 3, 9)) {
      const pos = { x: INN.x + rand(-2.5, 2.5), y: INN.y + rand(-2.5, 2.5), space: 'auberge' };
      this.oneShot(pos, { ref: 2.5, max: 14, gain: VOLUMES.auberge * 0.6 }, (out, t) => {
        const f = rand(2600, 3400);
        partial(c, out, t, f, 0.12, 0.3); partial(c, out, t, f * 1.47, 0.06, 0.2);
        if (Math.random() < 0.6) { partial(c, out, t + 0.07, f * 1.1, 0.1, 0.25); partial(c, out, t + 0.07, f * 1.6, 0.05, 0.18); }
      });
    }
    if (nearInn && evening && due('luth', 4, 9)) {
      const pos = { x: INN.x - 1.5, y: INN.y + 1, space: 'auberge' };
      const start = Math.floor(Math.random() * 4), len = 6 + Math.floor(Math.random() * 6), beat = rand(0.32, 0.42);
      this.oneShot(pos, { ref: 2.5, max: 16, gain: VOLUMES.luth }, (out, t) => {
        let idx = start;
        for (let i = 0; i < len; i++) {
          idx = clamp(idx + pick([-2, -1, -1, 1, 1, 2, 0]), 0, LUTE_NOTES.length - 1);
          const tt = t + i * beat * (i % 4 === 3 ? 1.5 : 1);
          playBuffer(c, out, tt, pluckBuffer(c, LUTE_NOTES[idx], this.plucks), { gain: 0.8 });
          if (i % 4 === 0) playBuffer(c, out, tt, pluckBuffer(c, LUTE_NOTES[Math.max(0, idx - 3)] / 2, this.plucks), { gain: 0.5 });
        }
      });
      this.next.luth = now + len * 0.45 + rand(2, 6);
    }
    // Pas du joueur, selon le sol.
    if (performance.now() < (L.movingUntil ?? 0)) {
      this.stepAt ??= 0;
      if (this.stepAt < now) this.stepAt = now + 0.02;
      while (this.stepAt < now + 0.15) {
        const tile = (this.ground ?? this.world)?.tileAt(L.x, L.y);
        const soft = tile === T.GRASS || tile === T.DEAD || tile === T.DIRT;
        const wood = tile === T.BFLOOR && L.space !== 'eglise' && L.space !== 'forge';
        const b = this.buf[`pas${1 + Math.floor(Math.random() * 4)}`];
        this.oneShot({ x: L.x, y: L.y, space: L.space }, { ref: 2, max: 6, gain: VOLUMES.pas * (soft ? 0.55 : 1), reverb: L.space === 'eglise' ? 0.5 : 0 }, (out, t) => {
          if (soft) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(out); out = f; }
          playBuffer(c, out, t, b, { rate: wood ? rand(1.1, 1.2) : rand(0.85, 1) });
        }, this.stepAt);
        this.stepAt += 0.36;
      }
    }
  }

  // ---------------------------------------------------------------- bruitages
  sfx(name) {
    if (!this.ctx || this.mode === 'muet') return;
    // Pas d'empilement : le même bruitage deux fois en 50 ms n'en fait qu'un, et au plus 6 bruitages par 150 ms
    // (des dizaines de nœuds créés d'un coup, et un total qui sature).
    const now = this.ctx.currentTime, recent = (this.sfxRecent ??= []);
    while (recent.length && now - recent[0][1] > 0.15) recent.shift();
    if (recent.length >= 6 || recent.some(([n, at]) => n === name && now - at < 0.05)) return;
    recent.push([name, now]);
    const c = this.ctx, t = c.currentTime + 0.005, out = this.sfxBus, nz = this.noise;
    const wet = (v) => { const g = c.createGain(); g.gain.value = v; g.connect(this.reverbIn); return g; };
    const both = (dryOut, w) => { const g = c.createGain(); g.connect(dryOut); g.connect(wet(w)); return g; };
    switch (name) {
      case 'coup': { // lame contre lame, ou contre l'os
        const o = both(out, 0.15);
        for (const f of [1720, 2630, 3910, 5270]) partial(c, o, t, f * rand(0.96, 1.04), 0.07, rand(0.12, 0.28));
        noiseBurst(c, nz, o, t, { freq: 2600, q: 0.9, peak: 0.35, dur: 0.06 });
        noiseBurst(c, nz, o, t, { type: 'lowpass', freq: 300, peak: 0.3, dur: 0.08 });
        break;
      }
      case 'critique': {
        const o = both(out, 0.3);
        for (const f of [1210, 1880, 2790, 3960, 5550]) partial(c, o, t, f * rand(0.97, 1.03), 0.09, rand(0.3, 0.6));
        noiseBurst(c, nz, o, t, { freq: 2200, q: 0.7, peak: 0.45, dur: 0.09 });
        const k = c.createOscillator(); k.frequency.setValueAtTime(120, t); k.frequency.exponentialRampToValueAtTime(40, t + 0.25);
        const g = c.createGain(); env(g, t, 0.5, 0.003, 0.3); k.connect(g).connect(o); k.start(t); k.stop(t + 0.32);
        break;
      }
      case 'rate': // l'arme fend l'air
        noiseBurst(c, nz, out, t, { freq: 500, q: 2.5, peak: 0.22, att: 0.06, dur: 0.22, freqTo: 2400 });
        break;
      case 'blesse': { // coup reçu : choc sourd
        const k = c.createOscillator(); k.frequency.setValueAtTime(110, t); k.frequency.exponentialRampToValueAtTime(42, t + 0.2);
        const g = c.createGain(); env(g, t, 0.55, 0.003, 0.24); k.connect(g).connect(out); k.start(t); k.stop(t + 0.26);
        noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 700, q: 0.7, peak: 0.25, dur: 0.12 });
        break;
      }
      case 'soin':
        playBuffer(c, both(out, 0.3), t, this.buf.soin, { gain: 0.45 });
        break;
      case 'or':
        playBuffer(c, out, t, this.buf.or, { gain: 0.55, rate: rand(0.95, 1.05) });
        break;
      case 'niveau':
        playBuffer(c, both(out, 0.3), t, this.buf.niveau, { gain: 0.5 });
        synthBell(c, both(out, 0.5), t + 0.1, { f: 392, gain: 0.25, cracked: 0, length: 0.5 });
        break;
      case 'mort': { // tambour grave, puis un glas fêlé
        const o = both(out, 0.6);
        for (const [dt, a] of [[0, 0.7], [0.55, 0.5]]) {
          const k = c.createOscillator(); k.frequency.setValueAtTime(75, t + dt); k.frequency.exponentialRampToValueAtTime(34, t + dt + 0.6);
          const g = c.createGain(); env(g, t + dt, a, 0.004, 0.8); k.connect(g).connect(o); k.start(t + dt); k.stop(t + dt + 0.85);
          noiseBurst(c, nz, o, t + dt, { type: 'lowpass', freq: 250, peak: a * 0.4, dur: 0.25 });
        }
        synthBell(c, o, t + 1.3, { f: 73.4, gain: 0.55, cracked: 2, noise: nz });
        break;
      }
      case 'fragment': // éclat de cloche : un tintement clair et faux, qui s'attarde
        synthBell(c, both(out, 0.7), t, { f: 659, gain: 0.22, cracked: 1.5, length: 0.6 });
        synthBell(c, both(out, 0.7), t + 0.18, { f: 494, gain: 0.16, cracked: 1.5, length: 0.6 });
        break;
      case 'tonnerre': { // éclair (claquement) puis roulement
        const o = both(out, 0.5);
        noiseBurst(c, nz, o, t + 0.3, { type: 'highpass', freq: 900, q: 0.5, peak: 0.25, att: 0.005, dur: 0.35 });
        const s = c.createBufferSource(); s.buffer = nz; s.loop = true;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t + 0.3); f.frequency.exponentialRampToValueAtTime(90, t + 4);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + 0.3); g.gain.exponentialRampToValueAtTime(0.7, t + 0.5);
        g.gain.setTargetAtTime(0.25, t + 0.8, 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
        s.connect(f).connect(g).connect(o); s.start(t + 0.3, Math.random()); s.stop(t + 4.6);
        break;
      }
      case 'parole': // un murmure : un fragment de voix de synthèse, très bas
        if (this.babble) {
          const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; f.connect(out);
          playBuffer(c, f, t, this.babble, { gain: 0.25, offset: rand(0, this.babble.duration - 0.4), dur: 0.22, rate: rand(0.9, 1.1) });
        }
        break;
    }
  }

  // ---------------------------------------------------------------- bruitages d'interface
  // Discrets, de la même matière que l'interface : cuir, parchemin, métal doré, petite cloche. Passent par le bus des
  // effets (donc par le réglage du son). Un même son ne se rejoue pas avant UI_GAP ms (survol en rafale, doubles clics).
  ui(name) {
    if (!this.ctx || this.mode === 'muet') return;
    const nowMs = performance.now(), gap = UI_GAP[name] ?? 40;
    this.uiAt ??= {};
    if (nowMs - (this.uiAt[name] ?? -1e9) < gap) return;
    this.uiAt[name] = nowMs;
    const c = this.ctx, t = c.currentTime + 0.005, nz = this.noise;
    const out = c.createGain(); out.gain.value = VOLUMES.interface; out.connect(this.sfxBus);
    const wet = (v) => { const g = c.createGain(); g.gain.value = v; g.connect(out); g.connect(this.reverbIn); return g; };
    switch (name) {
      case 'survol': // un effleurement de métal doré, à peine
        partial(c, out, t, rand(3000, 3300), 0.018, 0.05);
        noiseBurst(c, nz, out, t, { type: 'highpass', freq: 5000, q: 0.7, peak: 0.02, dur: 0.025 });
        break;
      case 'clic': // bouton de cuir pressé, petite agrafe dorée
        noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 1100, q: 0.8, peak: 0.16, dur: 0.05 });
        partial(c, out, t + 0.004, rand(1850, 1950), 0.035, 0.09);
        partial(c, out, t + 0.004, 2870, 0.015, 0.06);
        break;
      case 'onglet': // une page qu'on tourne
        noiseBurst(c, nz, out, t, { freq: 2600, q: 0.9, peak: 0.1, att: 0.015, dur: 0.11, freqTo: 1300 });
        noiseBurst(c, nz, out, t + 0.05, { type: 'highpass', freq: 3500, q: 0.6, peak: 0.04, dur: 0.05 });
        break;
      case 'choix': // petite cloche claire (classe, portrait, espèce, historique)
        synthBell(c, wet(0.25), t, { f: rand(870, 890), gain: 0.07, cracked: 0, length: 0.22 });
        noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 900, peak: 0.08, dur: 0.04 });
        break;
      case 'ouvrir': // cuir qui se déplie, couverture qu'on ouvre
        noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 1500, q: 0.7, peak: 0.13, att: 0.03, dur: 0.2, freqTo: 500 });
        partial(c, out, t + 0.02, 150, 0.09, 0.12);
        partial(c, out, t + 0.03, 2350, 0.012, 0.07);
        break;
      case 'fermer': // la couverture retombe : choc mat et court
        noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 800, q: 0.7, peak: 0.14, dur: 0.08 });
        partial(c, out, t, 115, 0.12, 0.1);
        break;
      case 'parchemin': // le rouleau qu'on déroule, ou une page des écrits
        noiseBurst(c, nz, out, t, { freq: 2200, q: 0.7, peak: 0.08, att: 0.06, dur: 0.32, freqTo: 4200 });
        noiseBurst(c, nz, out, t + 0.12, { freq: 3600, q: 1.2, peak: 0.05, att: 0.02, dur: 0.14, freqTo: 2400 });
        noiseBurst(c, nz, out, t + 0.02, { type: 'lowpass', freq: 400, peak: 0.07, dur: 0.1 });
        break;
      case 'replique': // la plume sur le papier
        noiseBurst(c, nz, out, t, { freq: 4200, q: 2, peak: 0.05, att: 0.01, dur: 0.07, freqTo: 2600 });
        partial(c, out, t, 660, 0.025, 0.12, 'triangle');
        break;
      case 'prendre': // l'objet glisse dans la bourse : cuir et cliquetis
        noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 1800, q: 0.7, peak: 0.12, att: 0.01, dur: 0.09 });
        partial(c, out, t + 0.05, rand(1500, 1700), 0.035, 0.1);
        partial(c, out, t + 0.09, rand(2200, 2400), 0.025, 0.08);
        break;
      case 'deposer': // posé dans la dépouille : plus bas, plus sourd
        noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 700, q: 0.7, peak: 0.15, att: 0.008, dur: 0.1 });
        partial(c, out, t + 0.01, 210, 0.08, 0.1);
        break;
      case 'emplacement': // l'emplacement de la barre : un cran de métal
        partial(c, out, t, rand(2050, 2150), 0.04, 0.06);
        partial(c, out, t, 3350, 0.015, 0.04);
        noiseBurst(c, nz, out, t, { type: 'highpass', freq: 2800, q: 0.7, peak: 0.05, dur: 0.02 });
        break;
      case 'creation': { // création du personnage : accord de cloches et tambour, solennel
        const o = wet(0.6);
        const k = c.createOscillator(); k.frequency.setValueAtTime(80, t); k.frequency.exponentialRampToValueAtTime(38, t + 0.7);
        const g = c.createGain(); env(g, t, 0.35, 0.004, 0.9); k.connect(g).connect(o); k.start(t); k.stop(t + 0.95);
        synthBell(c, o, t + 0.05, { f: 196, gain: 0.3, cracked: 0.3, length: 0.8, noise: nz });
        synthBell(c, o, t + 0.45, { f: 293.66, gain: 0.2, cracked: 0.2, length: 0.7 });
        synthBell(c, o, t + 0.85, { f: 392, gain: 0.16, cracked: 0.1, length: 0.7 });
        break;
      }
      default: return;
    }
    setTimeout(() => out.disconnect(), 9000);
    this.dbg.ui[name] = (this.dbg.ui[name] ?? 0) + 1;
  }

  // ---------------------------------------------------------------- bruits d'inventaire
  // geste : prendre | poser | equiper | oter | refus | or ; matiere : voir shared/matieres.js. Tout est synthétisé,
  // moins de 300 ms, avec une hauteur tirée au hasard à chaque fois (pas de mitraillette). Même réglage du son que le reste.
  objet(geste, matiere = 'cuir') {
    if (!this.ctx || this.mode === 'muet') return;
    const nowMs = performance.now();
    this.objAt ??= {};
    if (nowMs - (this.objAt[geste] ?? -1e9) < 45) return;
    this.objAt[geste] = nowMs;
    const c = this.ctx, t0 = c.currentTime + 0.005, nz = this.noise;
    const out = c.createGain(); out.gain.value = VOLUMES.interface; out.connect(this.sfxBus);
    const v = Math.pow(2, rand(-0.12, 0.12)); // hauteur : un peu plus ou moins d'un demi-ton
    // Une « frappe » de la matière : souffle filtré + partiels. h : hauteur relative, a : force.
    const frappe = (t, h, a) => {
      switch (matiere) {
        case 'metal':
          for (const f of [1900, 2830, 4150]) partial(c, out, t, f * h * v * rand(0.98, 1.02), 0.05 * a, 0.09 * (f > 3000 ? 0.7 : 1));
          noiseBurst(c, nz, out, t, { type: 'highpass', freq: 3500 * h, q: 0.7, peak: 0.07 * a, dur: 0.03 });
          break;
        case 'cuir':
          noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 1500 * h * v, q: 0.8, peak: 0.16 * a, att: 0.01, dur: 0.09 });
          partial(c, out, t, 190 * h * v, 0.06 * a, 0.08);
          break;
        case 'tissu':
          noiseBurst(c, nz, out, t, { freq: 1300 * h * v, q: 0.6, peak: 0.1 * a, att: 0.025, dur: 0.14, freqTo: 800 * h });
          break;
        case 'verre':
          partial(c, out, t, 3150 * h * v, 0.05 * a, 0.12);
          partial(c, out, t, 4720 * h * v, 0.03 * a, 0.08);
          noiseBurst(c, nz, out, t, { type: 'highpass', freq: 5000, q: 0.7, peak: 0.03 * a, dur: 0.02 });
          break;
        case 'parchemin':
          noiseBurst(c, nz, out, t, { freq: 3000 * h * v, q: 0.8, peak: 0.09 * a, att: 0.03, dur: 0.15, freqTo: 4200 * h });
          noiseBurst(c, nz, out, t + 0.05, { type: 'highpass', freq: 4000, q: 0.6, peak: 0.04 * a, dur: 0.05 });
          break;
        case 'bois':
          partial(c, out, t, 420 * h * v, 0.1 * a, 0.09, 'triangle');
          noiseBurst(c, nz, out, t, { type: 'lowpass', freq: 1100, q: 0.9, peak: 0.1 * a, dur: 0.05 });
          break;
        case 'os':
          partial(c, out, t, 1150 * h * v, 0.05 * a, 0.06, 'triangle');
          noiseBurst(c, nz, out, t, { freq: 2200, q: 1.2, peak: 0.09 * a, dur: 0.04 });
          break;
        case 'pierre':
          partial(c, out, t, 260 * h * v, 0.1 * a, 0.1);
          noiseBurst(c, nz, out, t, { type: 'bandpass', freq: 1800, q: 1, peak: 0.09 * a, dur: 0.05 });
          break;
        case 'or':
          for (const f of [2400, 3260, 4390]) partial(c, out, t, f * h * v * rand(0.98, 1.02), 0.045 * a, 0.14);
          break;
        default: break;
      }
    };
    switch (geste) {
      case 'prendre': frappe(t0, 1.1, 0.8); break;
      case 'poser': frappe(t0, 0.85, 1); partial(c, out, t0, 120, 0.06, 0.08); break; // posé : plus bas, avec un petit choc
      case 'equiper': frappe(t0, 0.9, 0.9); frappe(t0 + 0.07, 1.15, 0.7); partial(c, out, t0 + 0.07, 140, 0.05, 0.08); break;
      case 'oter': frappe(t0, 1.15, 0.7); frappe(t0 + 0.07, 0.9, 0.85); break;
      case 'or': // pièces : trois tintements qui s'égrènent
        for (let i = 0; i < 3; i++) for (const f of [2600, 3500]) partial(c, out, t0 + i * 0.055, f * v * rand(0.96, 1.04), 0.04, 0.09);
        break;
      case 'refus': // deux chocs sourds : « non »
        for (const dt of [0, 0.09]) {
          partial(c, out, t0 + dt, 150 * v * (dt ? 0.9 : 1), 0.16, 0.1, 'triangle');
          noiseBurst(c, nz, out, t0 + dt, { type: 'lowpass', freq: 600, q: 0.7, peak: 0.1, dur: 0.06 });
        }
        break;
      default: out.disconnect(); return;
    }
    setTimeout(() => out.disconnect(), 1500);
    this.dbg.ui[`objet-${geste}`] = (this.dbg.ui[`objet-${geste}`] ?? 0) + 1;
  }

  // ---------------------------------------------------------------- débogage (?debug)
  debugState() {
    const c = this.ctx;
    return {
      ctx: c?.state ?? 'absent', mode: this.mode, music: this.current?.name ?? null, wanted: this.wanted,
      musicPlaying: !!this.current && this.current.gain.gain.value > 0.01,
      musicGain: this.current?.gain.gain.value ?? 0,
      decoded: [...this.musicCache.keys()], samples: Object.keys(this.buf),
      listener: { ...this.L }, period: this.period, hammerActive: !!this.hammerActive,
      forge: this.spatial(ANVIL, 4, 34).gain, bell: this.spatial(BELL, 22, 140).gain, well: this.spatial(WELL, 3, 16).gain,
      inn: this.innBed?.level ?? 0, fires: (this.fireBeds ?? []).map((e) => +e.level.toFixed(4)),
      wind: this.wind?.gain.value ?? 0, musicCutoff: this.musicLP?.frequency.value, ...this.dbg,
    };
  }
}

export const audio = new SoundEngine();

// Choix du thème selon la situation du joueur.
// `safe` : le joueur est dans l'enceinte du bourg (quel que soit le nom du quartier ou du bâtiment).
export function themeFor({ inCombat, region, night, safe }) {
  if (inCombat) return 'combat';
  if (region === 'Ruines du Glas') return 'ruines';
  if (night) return 'nuit';
  if (safe || region === 'Cendrefort' || region.startsWith('Église') || region.startsWith('Cimetière') || region.startsWith('Auberge') || region.includes('Garin')) return 'village';
  return 'exploration';
}

// Démo hors ligne (débogage) : quelques scènes mixées avec les mêmes sons, rendues dans un AudioBuffer stéréo.
export async function renderDemo(seconds = 88, sampleRate = 44100) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const load = async (url) => loadBuffer(ctx, url);
  const [village, nuit, vent, feu, corbeaux, treuil, porte, pas] = await Promise.all(
    [urlVillage, urlNuit, urlVent, urlFeu, urlCorbeaux, urlTreuil, urlPorte, urlPas1].map(load));
  const noise = noiseBuffer(ctx);
  const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  const rev = ctx.createConvolver(); rev.buffer = impulse(ctx); const revIn = ctx.createGain(); revIn.gain.value = 0.25;
  revIn.connect(rev).connect(master);
  const bus = (gain, pan = 0, cutoff = 20000, wet = 0) => {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain(); g.gain.value = gain; const p = ctx.createStereoPanner(); p.pan.value = pan;
    f.connect(g).connect(p).connect(master);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(revIn); }
    return { in: f, g, f, p };
  };
  const loopAt = (buf, loopLen, b, from, to, offset = 0) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const lp = loopPoints(buf, loopLen);
    s.loopStart = lp.start; s.loopEnd = lp.end;
    s.connect(b.in); s.start(from, lp.start + offset); s.stop(to);
  };
  // Musique : village, étouffée dans l'auberge, puis la nuit.
  const mus = bus(0.32);
  loopAt(village, MUSIC.village.loop, mus, 0, 52);
  mus.g.gain.setValueAtTime(0.32, 34); mus.g.gain.linearRampToValueAtTime(0.22, 36); mus.f.frequency.setValueAtTime(20000, 35);
  mus.f.frequency.exponentialRampToValueAtTime(1300, 36);
  mus.g.gain.setValueAtTime(0.22, 48); mus.g.gain.linearRampToValueAtTime(0, 52);
  const mus2 = bus(0); loopAt(nuit, MUSIC.nuit.loop, mus2, 48, seconds); mus2.g.gain.setValueAtTime(0, 48); mus2.g.gain.linearRampToValueAtTime(0.34, 52);
  const wind = bus(0.12, 0, 20000); loopAt(vent, LOOPS.vent, wind, 0, seconds);
  wind.f.frequency.setValueAtTime(20000, 35); wind.f.frequency.exponentialRampToValueAtTime(650, 36); wind.f.frequency.setValueAtTime(650, 50);
  wind.f.frequency.exponentialRampToValueAtTime(20000, 51); wind.g.gain.setValueAtTime(0.12, 52); wind.g.gain.linearRampToValueAtTime(0.22, 56);
  // 0–20 s : devant la forge, de jour.
  const forge = bus(0.5, 0.35, 12000, 0.35);
  for (let s = 0, t = 1; t < 19; s++) {
    for (let i = 0; i < 7 && t < 19; i++, t += rand(0.56, 0.66)) { synthAnvil(ctx, forge.in, t, { noise, gain: i === 0 ? 1 : 0.8 }); synthAnvil(ctx, forge.in, t + 0.16, { noise, gain: 0.2 }); }
    if (s === 1) { synthQuench(ctx, forge.in, t + 1, { noise }); t += 6; } else t += 3.5;
  }
  const fire1 = bus(0.25, 0.4); loopAt(feu, LOOPS.feu, fire1, 0, 20);
  playBuffer(ctx, bus(0.2, -0.6, 20000, 0.2).in, 6, corbeaux, { rate: 0.95 });
  synthBell(ctx, bus(0.35, -0.3, 3500, 0.6).in, 12, { f: 98, noise });
  // 20–34 s : la place, les braseros, le puits ; on marche.
  const braz = bus(0.2, -0.3); loopAt(feu, LOOPS.feu, braz, 20, 34, 1.3);
  const braz2 = bus(0.16, 0.5); loopAt(feu, LOOPS.feu, braz2, 20, 34, 2.1);
  for (let t = 20; t < 24; t += 0.36) playBuffer(ctx, bus(0.14).in, t, pas, { rate: rand(0.85, 1) });
  const well = bus(0.5, 0.2);
  playBuffer(ctx, well.in, 25, treuil, { rate: 0.65 }); playBuffer(ctx, well.in, 25.9, treuil, { rate: 0.6, gain: 0.7 });
  noiseBurst(ctx, noise, well.in, 27.3, { type: 'lowpass', freq: 700, q: 0.8, peak: 0.35, att: 0.01, dur: 0.5 });
  playBuffer(ctx, bus(0.18, 0.7, 20000, 0.3).in, 30, corbeaux, { rate: 0.85, dur: 2.5 });
  // 34–50 s : l'auberge, le soir (rumeur, luth, verres, âtre).
  playBuffer(ctx, bus(0.45).in, 34.2, porte, { rate: 0.98 });
  const babble = babbleBuffer(ctx);
  const inn = bus(0.3, 0); const bs = ctx.createBufferSource(); bs.buffer = babble; bs.loop = true; bs.connect(inn.in); bs.start(35); bs.stop(49.5);
  inn.g.gain.setValueAtTime(0, 35); inn.g.gain.linearRampToValueAtTime(0.3, 35.6); inn.g.gain.setValueAtTime(0.3, 49); inn.g.gain.linearRampToValueAtTime(0, 49.5);
  const hearth = bus(0.3, -0.5); loopAt(feu, LOOPS.feu, hearth, 35, 49.5);
  const plucks = new Map(), lute = bus(0.25, 0.3, 20000, 0.15);
  let idx = 3;
  for (let i = 0, t = 36.5; t < 48.5; i++, t += i % 4 === 3 ? 0.55 : 0.37) {
    idx = clamp(idx + pick([-2, -1, -1, 1, 1, 2, 0]), 0, LUTE_NOTES.length - 1);
    playBuffer(ctx, lute.in, t, pluckBuffer(ctx, LUTE_NOTES[idx], plucks), { gain: 0.8 });
    if (i % 4 === 0) playBuffer(ctx, lute.in, t, pluckBuffer(ctx, LUTE_NOTES[Math.max(0, idx - 3)] / 2, plucks), { gain: 0.5 });
  }
  for (const t of [37.3, 40.8, 44.1, 46.9]) { const f = rand(2600, 3400), g = bus(0.3, rand(-0.6, 0.6)).in; partial(ctx, g, t, f, 0.12, 0.3); partial(ctx, g, t + 0.07, f * 1.1, 0.1, 0.25); }
  playBuffer(ctx, bus(0.45).in, 49.6, porte, { rate: 0.94 });
  // 50 s et après : minuit. Chouette, loups au nord, puis les sept coups.
  synthOwl(ctx, bus(0.16, -0.5, 6000, 0.5).in, 54);
  synthWolf(ctx, bus(0.13, 0.3, 3000, 0.9).in, 59);
  for (let i = 0; i < 7; i++) synthBell(ctx, bus(0.45, -0.2, 4500, 0.6).in, 66 + i * 2.9, { f: 98 * (1 - i * 0.004), noise, cracked: 1 + i * 0.15 });
  return ctx.startRendering();
}

if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug')) {
  window.__audio = { audio, state: () => audio.debugState(), renderDemo, renderTitleTheme };
}
