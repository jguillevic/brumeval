// Partie en ligne (hôte dans le navigateur) : briques sans dépendance au DOM ni au réseau,
// partagées par l'hôte, l'invité et les tests.
// - code de partie court et facile à dicter ;
// - import et validation basique d'un personnage apporté par un invité (façon BG1) ;
// - compression des messages « state » : seuls les changements partent sur le réseau.
import {
  ABILITIES, BACKGROUNDS, ECLATS_RENDUS, ITEMS, MAX_LEVEL, PORTRAITS, buildCharacter, finalScores, hpMaxFor, maxResources, validateCreation,
} from './rules.js';
import { MAX_CENDRE } from './cendre.js';
import { CARTE_PRINCIPALE, CHAR_VERSION, migrer, transmettreNotes } from './migrations.js';
import { LORE_ITEMS, LORE_NOTES, LORE_OBJECTS, NPCS, NPC_EXCHANGES } from './lore.js';
import { QUESTS, TRIGGERS, sanitizeQuests } from './quests.js';
import { REP_MAX, REP_MIN } from './commerce.js';
import { SAC_H, SAC_L, gabarit } from './inventaire.js';
import { replayLevelUps } from './niveaux.js';
import { reprendre, separerArmes, trierEquipement } from './equipement.js';

export const MAX_PLAYERS = 16;        // hôte compris
export const PROTOCOL_VERSION = 1;    // format des messages ; le contenu du jeu a sa propre empreinte (PROTOCOL)
export const PEER_PREFIX = 'brumeval-v1-'; // inchangé : deux versions différentes se trouvent, puis se refusent poliment
export const MAX_CHAR_BYTES = 32 * 1024;   // fiche de personnage présentée à l'hôte (JSON)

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

// ------------------------------------------------------------------ version du contenu
// L'hôte et l'invité doivent connaître les mêmes objets, quêtes, déclencheurs, écrits et PNJ : sinon l'hôte
// écarterait des objets de l'invité. L'empreinte est calculée sur ces identifiants : elle change d'elle-même
// à chaque ajout de contenu, sans qu'on ait à penser à monter PROTOCOL_VERSION.
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

// Parcours des données du jeu : drapeaux qu'elles peuvent poser, objets de quête et la quête qui les donne,
// réputation « une fois », chapitres. Sert à n'importer que ce que le jeu sait produire.
const KNOWN_FLAGS = new Set(), QUEST_OF_ITEM = {}, KNOWN_ONCE = new Set(), KNOWN_CHAPTERS = new Set();
(function walk(o, seen = new Set()) {
  if (!o || typeof o !== 'object' || seen.has(o)) return;
  seen.add(o);
  if (Array.isArray(o)) {
    // Une liste d'effets qui donne un objet de quête et fait avancer une quête : l'objet appartient à cette quête.
    const quest = o.map((e) => e?.start ?? e?.finish ?? e?.fail ?? (Array.isArray(e?.step) ? e.step[0] : null)).find((q) => typeof q === 'string');
    for (const e of o) if (quest && typeof e?.give === 'string' && ITEMS[e.give]?.quest) QUEST_OF_ITEM[e.give] ??= quest;
  } else {
    for (const k of ['flag', 'unflag', 'sets', 'setsOnSight']) if (typeof o[k] === 'string') KNOWN_FLAGS.add(o[k]);
    if (typeof o.once === 'string') KNOWN_ONCE.add(o.once);
    if (Array.isArray(o.chapter) && typeof o.chapter[0] === 'string') KNOWN_CHAPTERS.add(o.chapter[0]);
  }
  for (const v of Object.values(o)) walk(v, seen);
})([NPCS, NPC_EXCHANGES, LORE_OBJECTS, LORE_ITEMS, TRIGGERS, QUESTS]);
for (const f of ECLATS_RENDUS) KNOWN_FLAGS.add(f); // posés par l'effet « eclat » (server/quests.js)
for (const f of ['rendu_compte', 'rendu_en_trop']) KNOWN_FLAGS.add(f); // posés au réveil (server/zone.js, startPrologue)
// La crypte du Glas : la grille ouverte (world.gates de shared/map.js) et le gambison du sergent (MONSTERS.sergent.boss.unique).
for (const f of ['grille_crypte', 'eu_gambison']) KNOWN_FLAGS.add(f);
// Étapes « avoir l'objet » : l'objet appartient à la quête de l'étape.
for (const [qid, q] of Object.entries(QUESTS)) {
  for (const st of Object.values(q.steps)) {
    const id = st.done?.has;
    if (id && ITEMS[id]?.quest) QUEST_OF_ITEM[id] ??= qid;
  }
}

export function contentFingerprint() {
  const keys = (o) => Object.keys(o).sort().join(',');
  return fnv1a([
    keys(ITEMS), keys(LORE_ITEMS), keys(LORE_NOTES), LORE_OBJECTS.map((o) => o.id).sort().join(','),
    Object.entries(QUESTS).map(([id, q]) => `${id}:${Object.keys(q.steps).join('+')}`).sort().join(','),
    TRIGGERS.map((t) => t.id).sort().join(','), keys(NPCS), [...KNOWN_FLAGS].sort().join(','),
  ].join('|'));
}
export const PROTOCOL = `${PROTOCOL_VERSION}.${contentFingerprint()}`;
export const VERSION_MISMATCH = 'Votre version du jeu diffère de celle du Sonneur (objets, quêtes ou lieux différents). '
  + 'Rechargez la page tous les deux pour avoir la même version, puis réessayez.';

// ------------------------------------------------------------------ import de personnage
const KNOWN_NOTES = new Set([...LORE_OBJECTS.map((o) => o.id), ...Object.keys(LORE_ITEMS), ...Object.keys(LORE_NOTES)]);
// Bornes plausibles, pas des maximums de règles : la cendre est plafonnée (MAX_CENDRE, shared/cendre.js : tous les
// niveaux payés et une grosse bourse), une pile tient dans une case et le sac a SAC_L × SAC_H cases ; un objet de
// quête est unique.
export { MAX_CENDRE };
const maxStack = (id) => (ITEMS[id]?.quest ? 1 : gabarit(id).pile * SAC_L * SAC_H);
const isInt = (n) => Number.isInteger(n);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function boolMap(v, max = 500, known = null) {
  const out = {};
  if (!isObj(v)) return out;
  let n = 0;
  for (const [k, b] of Object.entries(v)) {
    if (b === true && k.length <= 80 && (!known || known.has(k)) && n++ < max) out[k] = true;
  }
  return out;
}

// Champs du personnage que l'hôte accepte (liste blanche) : un champ ajouté plus tard n'est pas importé tant
// qu'il n'est pas validé ici. L'invité garde chez lui ce que l'hôte n'a pas repris (voir keepLocal).
export const IMPORT_FIELDS = [
  'v', 'name', 'species', 'cls', 'background', 'portrait', 'baseScores', 'bonus', 'scores', 'level', 'cendre',
  'inventory', 'equipment', 'bag', 'hp', 'resources', 'levelUps', 'reputation', 'repDone', 'chapter', 'almsDay',
  'notes', 'flags', 'met', 'heard', 'quests', 'trig', 'communion', 'communionDay', 'prologue', 'deaths', 'pos',
];

// Valide un personnage présenté par un invité. Contrôle simple (jeu entre amis, pas d'anti-triche lourd),
// mais qui ferme les abus grossiers :
// - la création doit être légale (achat de points, bonus d'historique) : les scores sont recalculés ;
// - ancienne sauvegarde (or et XP) d'abord migrée (shared/migrations.js) ; cendre ramenée à MAX_CENDRE, niveau
//   entre 1 et le maximum des règles, piles dans des bornes plausibles ;
// - objets de quête : un exemplaire, et seulement si la quête qui les donne est commencée ;
// - drapeaux d'histoire, PNJ rencontrés, réputation « une fois » : seulement ceux que le jeu sait poser ;
// - PV et ressources ramenés à leur maximum. Tout autre champ est ignoré.
// Renvoie { ok, char, errors }.
export function validateImport(input) {
  const errors = [];
  if (!isObj(input)) return { ok: false, errors: ['Personnage illisible.'] };
  let raw;
  try {
    const json = JSON.stringify(input);
    if (json.length > MAX_CHAR_BYTES) return { ok: false, errors: [tooBig(json.length)] };
    raw = JSON.parse(json);
  } catch { return { ok: false, errors: ['Personnage illisible.'] }; }

  const creation = { name: raw.name, species: raw.species, cls: raw.cls, background: raw.background, scores: raw.baseScores, bonus: raw.bonus, portrait: raw.portrait };
  const v = validateCreation(creation);
  if (!v.ok) return { ok: false, errors: v.errors.map((e) => `Création invalide : ${e}`) };

  // Base saine reconstruite par les règles, puis progression importée champ par champ (jamais ...raw).
  const char = buildCharacter({ ...creation, name: v.name });
  // Ancienne sauvegarde : or et expérience vérifiés tels quels, puis convertis en cendre par la migration.
  if (raw.xp !== undefined && (!isInt(raw.xp) || raw.xp < 0)) errors.push('Ancienne fiche illisible.');
  if (raw.gold !== undefined && (!isInt(raw.gold) || raw.gold < 0)) errors.push('Ancienne fiche illisible.');
  if (errors.length) return { ok: false, errors };
  // La migration joue sur une copie : l'équipement et les ressources sont revalidés plus bas, tels que présentés.
  const migre = structuredClone(raw);
  try { migrer(migre); } catch { return { ok: false, errors: ['Personnage illisible.'] }; }
  const cendre = migre.cendre ?? 0;
  if (!isInt(cendre) || cendre < 0) errors.push('Cendre impossible.');
  const level = migre.level ?? 1;
  if (!isInt(level) || level < 1 || level > MAX_LEVEL) errors.push(`Niveau impossible (de 1 à ${MAX_LEVEL}).`);
  const quests = sanitizeQuests(raw.quests);
  const inventory = {};
  if (isObj(raw.inventory)) {
    for (const [id, n] of Object.entries(raw.inventory)) {
      if (!ITEMS[id] && !LORE_ITEMS[id]) continue; // objet inconnu de cette version : ignoré (l'invité le garde chez lui)
      if (!isInt(n) || n < 0 || n > maxStack(id)) { errors.push(`Quantité impossible : ${id}.`); continue; }
      // Objet de quête sans la quête qui le donne : ignoré (l'invité le garde chez lui).
      if (ITEMS[id]?.quest && !(QUEST_OF_ITEM[id] ? quests[QUEST_OF_ITEM[id]] : Object.keys(quests).length)) continue;
      if (n > 0) inventory[id] = n;
    }
  }
  // Équipement porté (shared/equipement.js) : chaque objet à une place permise, avec la formation de la classe.
  // Absent (personnage d'avant le mannequin) : il reçoit le kit de sa classe à la reprise, juste après.
  let equipment = null;
  if (raw.equipment != null) {
    if (!isObj(raw.equipment)) errors.push('Équipement illisible.');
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

  char.v = CHAR_VERSION;
  char.level = level;
  char.cendre = Math.min(cendre, MAX_CENDRE);
  transmettreNotes(migre, char); // « les pièces ne passent plus le col… », dit au joueur à son arrivée
  char.inventory = inventory;
  if (equipment) char.equipment = equipment;
  else delete char.equipment;
  // Disposition du sac : réparée par ranger() au premier usage si elle ne colle pas aux quantités.
  if (Array.isArray(raw.bag?.items)) {
    char.bag = { items: raw.bag.items.slice(0, SAC_L * SAC_H)
      .filter((e) => isObj(e) && typeof e.id === 'string' && isInt(e.n) && isInt(e.x) && isInt(e.y))
      .map((e) => ({ id: e.id, n: e.n, x: e.x, y: e.y, rot: e.rot === true })) };
  }
  reprendre(char);
  char.scores = finalScores(creation);
  // Choix de montée de niveau rejoués un à un par les règles : un choix illégal et les suivants restent en attente.
  replayLevelUps(char, raw.levelUps);
  const hpMax = hpMaxFor(char);
  char.hp = isInt(raw.hp) ? Math.max(1, Math.min(hpMax, raw.hp)) : hpMax;
  if (isInt(raw.reputation)) char.reputation = Math.max(REP_MIN, Math.min(REP_MAX, raw.reputation));
  const repDone = boolMap(raw.repDone, 200, KNOWN_ONCE);
  if (Object.keys(repDone).length) char.repDone = repDone;
  if (KNOWN_CHAPTERS.has(raw.chapter)) char.chapter = raw.chapter;
  if (isInt(raw.almsDay)) char.almsDay = raw.almsDay;
  char.notes = Array.isArray(raw.notes) ? [...new Set(raw.notes.filter((id) => KNOWN_NOTES.has(id)))] : [];
  char.flags = boolMap(raw.flags, 500, KNOWN_FLAGS);
  // Ressources bornées par les règles, après les drapeaux : les fragments de la cloche fêlée comptent dans les fioles.
  const max = maxResources(char);
  const res = isObj(raw.resources) ? raw.resources : {};
  char.resources = Object.fromEntries(Object.entries(max).map(([k, m]) => [k, isInt(res[k]) ? Math.max(0, Math.min(m, res[k])) : m]));
  char.met = boolMap(raw.met, 200);
  char.heard = boolMap(raw.heard, 2000);
  char.quests = quests;
  char.communion = isInt(raw.communion) ? Math.max(0, Math.min(100, raw.communion)) : 0;
  if (isInt(raw.communionDay)) char.communionDay = raw.communionDay;
  char.prologue = raw.prologue === true; // personnage créé à l'instant (création) : il se réveillera dans le linceul
  char.trig = Object.fromEntries(Object.keys(boolMap(raw.trig)).filter((id) => TRIGGERS.some((t) => t.id === id)).map((id) => [id, true]));
  char.deaths = isInt(raw.deaths) && raw.deaths >= 0 ? raw.deaths : 0;
  const p = raw.pos;
  // La carte : un identifiant court (la Zone vérifie ensuite qu'elle existe, dans la même version, et que la case est
  // praticable ; sinon retour à la Veille).
  const map = typeof p?.map === 'string' && /^[a-z0-9_]{1,40}$/.test(p.map) ? p.map : CARTE_PRINCIPALE;
  char.pos = p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { map, x: p.x, y: p.y, v: isInt(p.v) ? p.v : 1 } : null;
  for (const a of ABILITIES) if (!isInt(char.scores[a])) return { ok: false, errors: ['Scores invalides.'] };
  if (!BACKGROUNDS[char.background]) return { ok: false, errors: ['Historique inconnu.'] };
  return { ok: true, char, errors: [] };
}
export const tooBig = (bytes) => `Fiche de personnage trop volumineuse (${Math.ceil(bytes / 1024)} Ko, ${MAX_CHAR_BYTES / 1024} Ko au plus).`;

// ------------------------------------------------------------------ côté invité : ne rien perdre chez soi
// L'invité réenregistre chez lui le personnage que l'hôte lui renvoie. Ce que l'hôte n'a pas repris à l'import
// (objet inconnu de sa version, objet de quête non vérifiable, champ hors liste blanche) ne doit pas disparaître
// de la sauvegarde de l'invité : on le met de côté à l'arrivée et on le rajoute à chaque enregistrement.
const countItems = (c) => {
  const n = { ...(isObj(c?.inventory) ? c.inventory : {}) };
  for (const e of Object.values(isObj(c?.equipment) ? c.equipment : {})) {
    const id = typeof e === 'string' ? e : e?.id;
    if (id) n[id] = (n[id] ?? 0) + 1;
  }
  return n;
};
// before : personnage présenté ; after : premier personnage renvoyé par l'hôte, avant toute partie jouée.
export function setAside(before, after) {
  const items = {};
  const had = countItems(before), got = countItems(after);
  for (const [id, n] of Object.entries(had)) if (isInt(n) && n > (got[id] ?? 0)) items[id] = n - (got[id] ?? 0);
  const fields = {};
  for (const [k, v] of Object.entries(before ?? {})) if (!IMPORT_FIELDS.includes(k)) fields[k] = v;
  return { items, fields };
}
// Copie du personnage de l'hôte, complétée de ce qui a été mis de côté (rangé dans le sac par ranger() au chargement).
export function keepLocal(char, aside) {
  if (!aside) return char;
  const out = { ...aside.fields, ...char, inventory: { ...char.inventory } };
  for (const [id, n] of Object.entries(aside.items)) out.inventory[id] = (out.inventory[id] ?? 0) + n;
  return out;
}

// ------------------------------------------------------------------ limites par invité (pause, chat)
// Un invité ne peut ni figer et relancer la partie en boucle, ni inonder le chat : une bascule de pause par
// seconde, trois lignes de chat par seconde (rafale de cinq), jamais deux fois la même ligne d'affilée.
export const PAUSE_GAP = 1000;   // ms entre deux bascules de pause
export const CHAT_RATE = 3;      // lignes par seconde
export const CHAT_BURST = 5;
export class FloodGuard {
  constructor(now = () => Date.now()) {
    this.now = now; this.lastPause = -Infinity; this.tokens = CHAT_BURST; this.at = now(); this.lastLine = null;
  }
  // Renvoie null si le message passe, sinon un avertissement pour le seul expéditeur.
  check(msg) {
    const t = this.now();
    if (msg.t === 'pause') {
      if (t - this.lastPause < PAUSE_GAP) return 'Doucement : une pause par seconde au plus.';
      this.lastPause = t;
      return null;
    }
    if (msg.t !== 'chat') return null;
    this.tokens = Math.min(CHAT_BURST, this.tokens + ((t - this.at) / 1000) * CHAT_RATE);
    this.at = t;
    const line = String(msg.text ?? '').slice(0, 200).trim();
    if (this.tokens < 1) return 'Doucement : vos messages partent trop vite.';
    if (line && !line.startsWith('/') && line === this.lastLine) return 'Message déjà envoyé.';
    if (/^\/pause\s*$/i.test(line)) { const w = this.check({ t: 'pause' }); if (w) return w; }
    this.tokens -= 1;
    this.lastLine = line;
    return null;
  }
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
    // Changement de carte : tout ce qu'on voyait disparaît et tout est nouveau ; une image complète part, plutôt
    // qu'une longue liste de retraits et d'ajouts.
    if (!prev || prev.me?.map !== state.me?.map) return { t: 'sd', k: 1, s: stripT(state) };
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
