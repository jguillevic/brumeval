// Partie en ligne (hôte dans le navigateur) : briques sans dépendance au DOM ni au réseau,
// partagées par l'hôte, l'invité et les tests.
// - code de partie court et facile à dicter ;
// - import et validation basique d'un personnage apporté par un invité (façon BG1) ;
// - compression des messages « state » : seuls les changements partent sur le réseau.
import {
  ABILITIES, BACKGROUNDS, ITEMS, XP_TABLE, buildCharacter, finalScores, hpMaxFor, levelForXp, maxResources, validateCreation,
} from './rules.js';
import { LORE_ITEMS, LORE_NOTES, LORE_OBJECTS } from './lore.js';
import { TRIGGERS, sanitizeQuests } from './quests.js';
import { replayLevelUps } from './niveaux.js';
import { reprendre, separerArmes, trierEquipement } from './equipement.js';

export const MAX_PLAYERS = 16;        // hôte compris
export const PROTOCOL_VERSION = 1;
export const PEER_PREFIX = 'brumeval-v1-';

// ------------------------------------------------------------------ code de partie
// 6 caractères pris dans un alphabet sans ambiguïté à l'oral comme à l'écrit :
// ni 0/O, ni 1/I/L, ni 2/Z, ni 5/S, ni 8/B, ni U/V, ni G/6. 21 symboles : 21^6 ≈ 86 millions de codes.
export const CODE_ALPHABET = 'ACDEFHJKMNPQRTWXY3479';
export const CODE_LENGTH = 6;

export function generateCode(rng = Math.random) {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return s;
}

// Accepte « abc-def », « ABC DEF », minuscules… Renvoie le code canonique ou null.
export function normalizeCode(input) {
  const s = String(input ?? '').toUpperCase().replace(/[\s\-_.]/g, '');
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}

// Affichage : « ACD-EFH ».
export const formatCode = (code) => `${code.slice(0, 3)}-${code.slice(3)}`;
export const peerIdFor = (code) => PEER_PREFIX + code.toLowerCase();

// ------------------------------------------------------------------ limite de joueurs
export function joinRefusal(playerCount, max = MAX_PLAYERS) {
  return playerCount >= max
    ? `La partie est complète (${max} joueurs au maximum, hôte compris). Revenez plus tard !`
    : null;
}

// ------------------------------------------------------------------ import de personnage
const KNOWN_NOTES = new Set([...LORE_OBJECTS.map((o) => o.id), ...Object.keys(LORE_ITEMS), ...Object.keys(LORE_NOTES)]);
const MAX_GOLD = 1_000_000;
const MAX_STACK = 999;
const isInt = (n) => Number.isInteger(n);

function boolMap(v, max = 500) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  let n = 0;
  for (const [k, b] of Object.entries(v)) {
    if (b === true && k.length <= 80 && n++ < max) out[k] = true;
  }
  return out;
}

// Valide un personnage présenté par un invité. Contrôle simple et raisonnable (pas d'anti-triche lourd) :
// - la création doit être légale (achat de points, bonus d'historique) : les scores sont recalculés ;
// - XP, or, objets dans des bornes plausibles ; le niveau est déduit de l'XP ;
// - PV et ressources ramenés à leur maximum.
// Renvoie { ok, char, errors }.
export function validateImport(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['Personnage illisible.'] };
  let raw;
  try {
    const json = JSON.stringify(input);
    if (json.length > 32 * 1024) return { ok: false, errors: ['Fiche de personnage trop volumineuse.'] };
    raw = JSON.parse(json);
  } catch { return { ok: false, errors: ['Personnage illisible.'] }; }

  const creation = { name: raw.name, species: raw.species, cls: raw.cls, background: raw.background, scores: raw.baseScores, bonus: raw.bonus };
  const v = validateCreation(creation);
  if (!v.ok) return { ok: false, errors: v.errors.map((e) => `Création invalide : ${e}`) };

  // Base saine reconstruite par les règles, puis progression importée par-dessus.
  const char = { ...raw, ...buildCharacter({ ...creation, name: v.name }) };
  const xp = raw.xp ?? 0;
  if (!isInt(xp) || xp < 0 || xp > XP_TABLE[XP_TABLE.length - 1] * 2) errors.push('Expérience impossible.');
  const gold = raw.gold ?? 0;
  if (!isInt(gold) || gold < 0 || gold > MAX_GOLD) errors.push('Or impossible.');
  const inventory = {};
  if (raw.inventory && typeof raw.inventory === 'object' && !Array.isArray(raw.inventory)) {
    for (const [id, n] of Object.entries(raw.inventory)) {
      if (!ITEMS[id] && !LORE_ITEMS[id]) continue; // objet inconnu de cette version : ignoré
      if (!isInt(n) || n < 0 || n > MAX_STACK) { errors.push(`Quantité impossible : ${id}.`); continue; }
      if (n > 0) inventory[id] = n;
    }
  }
  // Équipement porté (shared/equipement.js) : chaque objet à une place permise, avec la formation de la classe.
  // Absent (personnage d'avant le mannequin) : il reçoit le kit de sa classe à la reprise, juste après.
  let equipment = null;
  if (raw.equipment != null) {
    if (typeof raw.equipment !== 'object' || Array.isArray(raw.equipment)) errors.push('Équipement illisible.');
    else {
      // Épée, bouclier et arc ensemble (sauvegarde d'avant les deux mains de l'arc) : l'arc retourne au sac, sans refus.
      const eq = { ...raw.equipment };
      const tir = separerArmes(eq);
      if (tir) inventory[tir] = (inventory[tir] ?? 0) + 1;
      const { garde, rendus } = trierEquipement(eq, raw.cls);
      for (const id of rendus) errors.push(`Équipement impossible : ${ITEMS[id].name}.`);
      equipment = garde;
    }
  }
  if (errors.length) return { ok: false, errors };

  char.xp = xp;
  char.level = levelForXp(xp);
  char.gold = gold;
  char.inventory = inventory;
  char.equipment = equipment ?? undefined;
  reprendre(char);
  char.scores = finalScores(creation);
  // Choix de montée de niveau rejoués un à un par les règles : un choix illégal et les suivants restent en attente.
  replayLevelUps(char, raw.levelUps);
  const hpMax = hpMaxFor(char);
  char.hp = isInt(raw.hp) ? Math.max(1, Math.min(hpMax, raw.hp)) : hpMax;
  const max = maxResources(char);
  const res = raw.resources && typeof raw.resources === 'object' ? raw.resources : {};
  char.resources = Object.fromEntries(Object.entries(max).map(([k, m]) => [k, isInt(res[k]) ? Math.max(0, Math.min(m, res[k])) : m]));
  char.notes = Array.isArray(raw.notes) ? [...new Set(raw.notes.filter((id) => KNOWN_NOTES.has(id)))] : [];
  char.flags = boolMap(raw.flags);
  char.met = boolMap(raw.met);
  char.heard = boolMap(raw.heard, 2000);
  char.quests = sanitizeQuests(raw.quests);
  char.communion = Number.isInteger(raw.communion) ? Math.max(0, Math.min(100, raw.communion)) : 0;
  char.communionDay = Number.isInteger(raw.communionDay) ? raw.communionDay : undefined;
  char.prologue = raw.prologue === true; // personnage créé à l'instant (création) : il se réveillera dans le linceul
  char.trig = Object.fromEntries(Object.keys(boolMap(raw.trig)).filter((id) => TRIGGERS.some((t) => t.id === id)).map((id) => [id, true]));
  char.deaths = isInt(raw.deaths) && raw.deaths >= 0 ? raw.deaths : 0;
  const p = raw.pos;
  char.pos = p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y, v: isInt(p.v) ? p.v : 1 } : null;
  for (const a of ABILITIES) if (!isInt(char.scores[a])) return { ok: false, errors: ['Scores invalides.'] };
  if (!BACKGROUNDS[char.background]) return { ok: false, errors: ['Historique inconnu.'] };
  return { ok: true, char, errors: [] };
}

// ------------------------------------------------------------------ compression de « state »
// Le serveur envoie l'état complet à chaque tick (10 Hz). Sur la connexion de l'hôte, on n'envoie
// à chaque invité que ce qui a changé depuis son message précédent (canal fiable et ordonné).
// Format : { t: 'sd', k?: 1 (image complète), s: { clé: valeur | { u: [entités modifiées], r: [ids retirés] } } }
const isEntityList = (v) => Array.isArray(v) && v.every((e) => e && typeof e === 'object' && 'id' in e);
const same = (a, b) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

export class StateEncoder {
  constructor() { this.prev = null; }
  reset() { this.prev = null; }
  encode(state) {
    const prev = this.prev;
    this.prev = state;
    if (!prev) return { t: 'sd', k: 1, s: stripT(state) };
    const s = {};
    for (const [key, val] of Object.entries(state)) {
      if (key === 't') continue;
      const old = prev[key];
      if (isEntityList(val) && isEntityList(old)) {
        const before = new Map(old.map((e) => [e.id, e]));
        const u = [], r = [];
        for (const e of val) {
          const o = before.get(e.id);
          before.delete(e.id);
          if (!o) { u.push(e); continue; }
          let patch = null;
          for (const [f, x] of Object.entries(e)) if (!same(x, o[f])) (patch ??= { id: e.id })[f] = x;
          for (const f of Object.keys(o)) if (!(f in e)) ((patch ??= { id: e.id }).$del ??= []).push(f);
          if (patch) u.push(patch);
        }
        for (const id of before.keys()) r.push(id);
        if (u.length || r.length) s[key] = r.length ? { u, r } : { u };
      } else if (!same(val, old)) s[key] = { v: val };
    }
    for (const key of Object.keys(prev)) if (!(key in state)) s[key] = { d: 1 }; // clé disparue (null reste une valeur)
    return { t: 'sd', s };
  }
}
function stripT(state) { const { t, ...rest } = state; return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, { v }])); }

export class StateDecoder {
  constructor() { this.state = null; }
  decode(msg) {
    if (msg.k) this.state = { t: 'state' };
    if (!this.state) return null; // delta reçu sans image de départ (ne devrait pas arriver)
    const next = { ...this.state };
    for (const [key, d] of Object.entries(msg.s)) {
      if (d.d) { delete next[key]; continue; }
      if ('v' in d) { next[key] = d.v; continue; }
      const list = this.state[key] ?? [];
      const removed = new Set(d.r ?? []);
      const byId = new Map(list.filter((e) => !removed.has(e.id)).map((e) => [e.id, e]));
      for (const patch of d.u ?? []) {
        const old = byId.get(patch.id);
        const e = old ? { ...old, ...patch } : { ...patch };
        if (e.$del) { for (const f of e.$del) delete e[f]; delete e.$del; }
        byId.set(patch.id, e);
      }
      next[key] = [...byId.values()];
    }
    this.state = next;
    return next;
  }
}

// Visibilité : un invité ne reçoit que les créatures, PNJ et butins proches de lui (la caméra en montre
// bien moins). Les joueurs restent tous listés : 16 au plus, et on voit où sont ses compagnons.
export const INTEREST_RADIUS = 50; // cases (un écran 2560 × 1440 au zoom 1 en montre environ ±42)
export function nearbyState(state, x, y, r = INTEREST_RADIUS) {
  const near = (e) => Math.abs(e.x - x) <= r && Math.abs(e.y - y) <= r;
  return { ...state, monsters: state.monsters?.filter(near), loot: state.loot?.filter(near), npcs: state.npcs?.filter(near) };
}

// Ce que l'hôte envoie réellement pour un message du jeu (les « state » deviennent des « sd »).
export function wireMessage(msg, encoder, pos = null) {
  if (msg.t !== 'state') return msg;
  return encoder.encode(pos ? nearbyState(msg, pos.x, pos.y) : msg);
}
