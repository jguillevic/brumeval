// Une Zone = une partie simulée par le serveur : toutes ses cartes (le monde ouvert, la crypte des ruines…),
// avec une seule horloge, une seule météo, une seule pause, les mêmes PNJ, quêtes et chat.
//
// Plusieurs cartes (docs/BACKLOG.md, monde-3) : chaque entité porte sa carte (e.map, absente = le monde ouvert,
// MAIN_MAP) et ses coordonnées dans la grille de cette carte. Deux entités n'interagissent que si elles sont dans le
// même espace (spaceOf : la carte, puis dehors ou le bâtiment), comme déjà d'un bâtiment à l'autre. Le serveur Node,
// l'hôte en ligne et le solo gardent ainsi une seule Zone chacun, et rien ne change dans leur façon de la mener.
import { findPath, nearestWalkable } from './pathfinding.js';
import { MONSTERS } from '../shared/monsters.js';
import {
  ABILITY_DEFS, ACTION_COOLDOWN, BACKGROUNDS, CHANDELLE, CLASSES, CONDITIONS, CONDITION_ORDER, CONE_HALF_ANGLE, DEATH, FRAGMENTS_CLOCHE, INCANTATION, ITEMS, SPECIES, USABLES,
  MAX_LEVEL, abilityLocked, cantripDice, d20, deriveStats, hpMaxFor, mainWeaponId, maxResources, mod, rangedWeaponId, resistsCondition, roll, shotWeapon, tirEnMain,
  spellMod, usableAffects, weaponStats,
} from '../shared/rules.js';
import { EMPLACEMENTS, emplacementPour, equiper, genre, oter, phraseEquipement, reprendre } from '../shared/equipement.js';
import { accorder, leNom } from '../shared/grammaire.js';
import { applyLevelChoice, choiceKind, choiceLabel, pendingCount, pendingLevel, subclassesFor, validateLevelChoice } from '../shared/niveaux.js';
import { LORE_ITEMS, LORE_OBJECTS } from '../shared/lore.js';
import { NpcSystem } from './npcs.js';
import { QuestSystem } from './quests.js';
import { REP_MAX, REP_MIN, SHOPS, SHOP_MIN_REP, SHOP_REACH, VALUE, buyPrice, rareVisible, reputationLabel, reputationOf, restock, sellPrice, sellRefusal } from '../shared/commerce.js';
import { ACHATS_VEILLE, MESSE, MESSES_PAR_JOUR, OFFRANDE, partageRachat } from '../shared/services.js';
import { COMMUNION, COMMUNION_MAX, FAST_PER_DAY, STAGES, communionStage } from '../shared/communion.js';
import { ajouter, combienTient, deplacer, encombrement, enBesace, ranger, refusAjout, retirer, trier } from '../shared/inventaire.js';
import { cendreDuMonstre, cendres, coutNiveau, partDeCendre } from '../shared/cendre.js';
import { migrer, notesDeMigration } from '../shared/migrations.js';
import { Weather } from './weather.js';
import { DAY, DAYS_PER_SEASON, DISABLED_WEATHERS, SEASONS, WEATHERS, calendarAt, ordinal } from '../shared/calendar.js';
import { MAIN_MAP, MAPS, OUTSIDE, buildWorld } from '../shared/map.js';
import { AUTO_PAUSES, ENEMY_FORGET, ENEMY_SIGHT, GamePause, PAUSE_RIGHTS, WOUNDED_RATIO, sanitizeAutoPause } from './pause.js';

const PLAYER_SPEED = 4;          // cases par seconde
const CHASE_NODES = 4000;        // plafond de nœuds de l'A* d'une poursuite (≈ 1,5 ms) ; au-delà, la cible est jugée inaccessible
const CHASE_FAILS = 2;           // échecs de poursuite consécutifs avant d'abandonner la cible
const PLAYER_RADIUS = 0.3;       // demi-largeur du joueur pour les collisions du déplacement au clavier (en cases)
const SHORT_REST_AFTER = 30;     // secondes hors combat avant de reprendre son souffle (Fougue rechargée, aucun PV rendu)
const COMBAT_TIMEOUT = 6;        // secondes sans coup donné/reçu pour sortir du combat
const GAME_SPEED = 60;           // 1 seconde réelle = 1 minute de jeu (une journée = 24 min)
const LOOT_REACH = 2.5;
const TAS_REACH = 1.2;             // un dépôt à moins de cette distance (cases) d'un tas existant s'y ajoute           // distance (cases) jusqu'à laquelle la fenêtre de transfert reste ouverte
const RESPAWN_DELAY = 7 * DAY;   // un monstre tué revient au bout d'une semaine de jeu (horloge du jeu, ~2 h 48 réelles)
const FLEE_RATIO = 0.25;         // sous ce quart de ses PV, une créature vivante prend la fuite (une fois)
const FLEE_SECONDS = 5;
const PACK_RADIUS = 10;          // une bête de meute entraîne celles de son groupe à moins de 10 cases
const CRIT_BLEED = 6;            // coup critique tranchant ou perforant : la cible saigne (secondes)
const CRIT_STUN = 1.5;           // coup critique contondant : la cible est étourdie (secondes)

let nextId = 1;
// Détail d'un jet d'attaque pour le journal, façon Baldur's Gate : « 14 + 5 = 19 contre CA 15 ».
const rollText = (res, bonus, ac) => `${res.r} ${bonus >= 0 ? '+' : '−'} ${Math.abs(bonus)} = ${res.total} contre CA ${ac}${res.r === 20 ? ', 20 naturel' : res.r === 1 ? ', 1 naturel' : ''}`;
// Registre des vivants de Hugues : vingt-neuf habitants, plus les Rendus (les joueurs).
export const VIVANTS = 29;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const NPC_NAME = (n) => n?.def?.name ?? 'Le marchand';
// Case du sac visée par un glisser-déposer ({ x, y, rot }), ou null.
const cellOf = (a) => (a && Number.isInteger(a.x) && Number.isInteger(a.y) ? { x: a.x, y: a.y, rot: !!a.rot } : null);

// Stocks des marchands rechargés d'une sauvegarde : un objet retiré du jeu depuis disparaît des étals (tech-8).
function cleanShops(shops) {
  if (!shops || typeof shops !== 'object') return {};
  for (const sh of Object.values(shops)) {
    if (sh?.stock && typeof sh.stock === 'object') for (const id of Object.keys(sh.stock)) if (!ITEMS[id]) delete sh.stock[id];
  }
  return shops;
}

export class Zone {
  constructor(id, world, opts = {}) {
    const { rng = Math.random, onSave = () => {} } = opts;
    this.id = id;
    this.world = world; // le monde ouvert (carte MAIN_MAP)
    // Cartes chargées : id -> { world, pworld }. pworld : grille vue par les joueurs, où les portes ne se traversent
    // pas (on change de zone en cliquant dessus). Les autres cartes se construisent à la demande (buildMap).
    this.buildMap = opts.buildMap ?? buildWorld;
    this.maps = new Map();
    this.registerMap(MAIN_MAP, world);
    this.pworld = this.maps.get(MAIN_MAP).pworld;
    this.rng = rng;
    this.onSave = onSave;
    this.players = new Map();   // id -> joueur
    this.monsters = new Map();
    this.loot = new Map();
    this.time = 0;
    // Horloge du jeu en secondes de jeu ; par défaut, 1er jour de la Lune du Glas, an 8, 22 h (la nuit du réveil).
    this.startClock = (opts.startDay ?? 21) * DAY + (opts.startHour ?? 22) * 3600;
    this.clock = opts.world?.clock ?? this.startClock;
    this.weather = new Weather(rng, opts.world?.weather);
    this.onSaveWorld = opts.onSaveWorld ?? (() => {});
    // Barrière d'erreur : un bug dans un sous-système est journalisé une fois, l'entité fautive est mise à l'écart,
    // et la partie continue (voir safe). onFault(label, erreur) : prévenir le joueur (client/barriere.js).
    this.onFault = opts.onFault ?? (() => {});
    this.faults = new Set();
    this.isGM = opts.isGM ?? (() => false);
    // Accès fermés au public (passages gate: …, shared/map.js) : 'crypte' ouvre la descente à la crypte du Glas,
    // encore en carte grise (?crypte dans l’adresse en solo et pour l’hôte, ACCES=crypte pour le serveur Node).
    this.acces = new Set(opts.acces ?? []);
    // Pause tactique : état de la partie, partagé par toutes ses zones (voir server/pause.js).
    this.solo = !!opts.solo;
    this.pause = opts.pause ?? new GamePause({ rights: opts.pauseRights });
    this.timers = [];           // minuteries en temps simulé (figées pendant la pause)
    // Monstres tués avant la dernière sauvegarde : ils restent morts jusqu'à leur date de retour (voir loadMap).
    this.pendingRespawns = Array.isArray(opts.world?.respawns) ? opts.world.respawns : [];
    this.spawnMap(MAIN_MAP);
    // Les autres cartes (sauf celles de mise au point) vivent dès le départ : leurs monstres y attendent.
    for (const id of Object.keys(MAPS)) if (id !== MAIN_MAP && !MAPS[id].debug) this.loadMap(id);
    this.shops = cleanShops(opts.world?.shops); // stocks des marchands
    // Rendus réveillés dans cette partie : les sept premiers sont les sept du dauphin, les suivants sont « en trop »
    // (docs/narration/bible.md, section 4 ; voir startPrologue).
    this.rendus = Number.isInteger(opts.world?.rendus) && opts.world.rendus >= 0 ? opts.world.rendus : 0;
    this.npcs = new NpcSystem(this);
    this.quests = new QuestSystem(this);
  }

  // Nouvelle partie (solo ou hébergée, à la création d'un personnage) : le monde repart à neuf, sans les morts
  // en attente de retour, l'heure, la météo ni les dépouilles de la partie précédente, puis il est enregistré.
  resetWorld() {
    this.monsters.clear();
    this.pendingRespawns = [];
    for (const id of this.maps.keys()) this.spawnMap(id);
    this.loot.clear();
    this.shops = {};
    this.rendus = 0;
    this.clock = this.startClock;
    this.weather = new Weather(this.rng);
    this.saveAll();
  }

  hour() { return (this.clock / 3600) % 24; }
  calendar() { return calendarAt(this.clock); }
  isNight() { return this.calendar().period === 'nuit'; }

  // ---------------------------------------------------------------- cartes
  // Une carte entre dans la partie : son monde, et la grille vue par les joueurs.
  registerMap(id, world) {
    const pworld = world.playerWalkable ? { ...world, walkable: world.playerWalkable } : world;
    this.maps.set(id, { world, pworld });
  }

  // Carte construite à la première visite (ou au chargement de la partie) ; ses monstres apparaissent, et ceux qui
  // étaient morts à la sauvegarde restent morts jusqu'à leur date de retour. Une carte inconnue : null.
  loadMap(id) {
    if (this.maps.has(id)) return this.maps.get(id);
    if (!MAPS[id]) return null;
    const world = this.buildMap(id);
    world.id ??= id;
    this.registerMap(id, world);
    this.spawnMap(id);
    return this.maps.get(id);
  }

  // Monstres d'une carte, puis les morts en attente qui la concernent (respawns : { id, map, v, at }, ou l'ancien
  // format { s: indice dans les spawns du monde ouvert }). Un mort sauvegardé sur une autre version de la carte est
  // oublié : son monstre revient tout de suite (docs/BACKLOG.md, tech-8).
  spawnMap(id) {
    const world = this.maps.get(id).world;
    for (const s of world.spawns) for (let i = 0; i < s.count; i++) this.spawnMonster(s, id);
    const keep = [];
    for (const r of this.pendingRespawns) {
      const legacy = Number.isInteger(r?.s);
      const map = legacy ? MAIN_MAP : r?.map;
      if (map !== id) { keep.push(r); continue; }
      if (!legacy && (r.v ?? 1) !== (world.version ?? 1)) continue;
      const spawn = legacy ? world.spawns[r.s] : world.spawns.find((s) => s.id === r.id);
      const m = spawn && [...this.monsters.values()].find((x) => x.spawn === spawn && !x.dead);
      if (m && Number.isFinite(r.at)) { m.dead = true; m.hp = 0; m.respawnAt = r.at; }
    }
    this.pendingRespawns = keep;
  }

  mapOf(e) { return e?.map ?? MAIN_MAP; }
  worldOf(e) { return (this.maps.get(this.mapOf(e)) ?? this.maps.get(MAIN_MAP)).world; }
  // Grille des déplacements (portes fermées aux joueurs) de la carte de cette entité.
  // Un joueur qui a ouvert une grille (world.gates, drapeau gate.flag) la traverse ; les monstres, jamais.
  pw(e) {
    const m = this.maps.get(this.mapOf(e)) ?? this.maps.get(MAIN_MAP);
    if (e?.kind !== 'player' || !m.world.gates?.length) return m.pworld;
    const open = m.world.gates.filter((g) => e.char.flags?.[g.flag]).map((g) => g.id).sort();
    if (!open.length) return m.pworld;
    const key = open.join(',');
    m.open ??= new Map();
    if (!m.open.has(key)) m.open.set(key, { ...m.world, walkable: m.world.playerWalkableWith(new Set(open)) });
    return m.open.get(key);
  }
  // Grilles de sa carte que ce joueur a ouvertes (identifiants).
  grillesOuvertes(p) { return (this.worldOf(p).gates ?? []).filter((g) => p.char.flags?.[g.flag]).map((g) => g.id); }
  // Zone dans sa carte : 'dehors' ou l'identifiant du bâtiment où elle se trouve (ce que voit le client).
  areaOf(e) { return this.worldOf(e).buildingAt(e.x, e.y) ?? OUTSIDE; }
  // Espace d'une entité : sa carte, puis sa zone. On ne voit, ne frappe et ne parle que dans son espace.
  spaceOf(e) { return `${this.mapOf(e)}|${this.areaOf(e)}`; }
  sameMap(a, b) { return this.mapOf(a) === this.mapOf(b); }

  // ---------------------------------------------------------------- monstres
  spawnMonster(spawn, map = MAIN_MAP) {
    const def = MONSTERS[spawn.type];
    const world = this.maps.get(map).world;
    let pos = null;
    for (let tries = 0; tries < 30 && !pos; tries++) {
      const x = Math.floor(spawn.x + (this.rng() * 2 - 1) * spawn.radius);
      const y = Math.floor(spawn.y + (this.rng() * 2 - 1) * spawn.radius);
      if (world.walkable(x, y)) pos = { x: x + 0.5, y: y + 0.5 };
    }
    pos ??= { x: spawn.x + 0.5, y: spawn.y + 0.5 };
    const hp = roll(def.hp[0], def.hp[1], this.rng) + def.hp[2];
    const m = {
      id: `m${nextId++}`, kind: 'monster', type: spawn.type, def, spawn, map,
      x: pos.x, y: pos.y, home: { ...pos }, hp, hpMax: hp,
      target: null, path: [], cooldown: 0, wanderIn: this.rng() * 5, repathIn: 0,
      prone: 0, sapped: false, paralyzedTarget: null, dead: false, respawnAt: 0,
      fortitudeUsed: false, etats: {}, fled: false, lure: null, dreaded: new Set(),
      foes: new Set(), // joueurs qui l'ont combattu (frappé ou été frappés) : ils se partagent sa cendre
    };
    // Endormi dans son linceul (les cinq du dauphin) : compté comme mort, sans date de retour, jusqu'à ce que son
    // chef le réveille (tickBoss). Rien d'autre ne le voit ni ne le touche.
    if (spawn.dormant) { m.dead = true; m.dormant = true; m.respawnAt = Infinity; }
    this.monsters.set(m.id, m);
    return m;
  }

  // ---------------------------------------------------------------- joueurs
  addPlayer(char, send) {
    // Anciennes sauvegardes (shared/migrations.js) : ressources, équipement porté, or et expérience devenus cendre.
    // Sans effet sur un personnage déjà à jour (déjà migré au chargement ou à l'import). Puis l'équipement est remis
    // en ordre : ce qui ne peut plus être porté (objet disparu de cette version, par exemple) retourne au sac.
    migrer(char);
    // Position sauvegardée, si sa carte existe encore dans la même version et que la case est praticable
    // (sinon retour à la Veille, dans le monde ouvert).
    const pos = this.savedPos(char.pos) ?? { map: MAIN_MAP, ...this.world.respawn };
    const notes = notesDeMigration(char);
    char.cendre = Number.isInteger(char.cendre) && char.cendre >= 0 ? char.cendre : 0;
    const rendus = reprendre(char);
    const p = {
      id: `p${nextId++}`, kind: 'player', char, send, map: pos.map,
      x: pos.x, y: pos.y, path: [], dir: null, target: null, pendingPickup: null, pendingTalk: null, pendingRead: null, pendingDoor: null, openLoot: null, openShop: null,
      cooldown: 0, inCombatFor: 0, outOfCombat: SHORT_REST_AFTER, repathIn: 0,
      prone: 0, paralyzed: 0, incante: 0, sapped: false, surge: 0, dead: false, etats: {},
    };
    p.stats = deriveStats(char);
    char.hp = Math.min(char.hp, p.stats.hpMax);
    this.players.set(p.id, p);
    this.initPausePlayer(p);
    if (this.startPrologue(p)) this.sendSelf(p);
    else {
      this.sendSelf(p);
      this.log(p, `Bienvenue à ${this.world.name}, ${char.name}. Les cendres du Glas tombent encore sur le village.`, 'system');
    }
    for (const n of notes) this.log(p, n, 'warn');
    if (rendus.length) this.log(p, `Vous ne pouvez pas tout tenir à la fois : ${rendus.map((id) => leNom(id)).join(', ')} ${rendus.length > 1 ? 'retournent' : 'retourne'} dans votre sac.`, 'warn');
    this.broadcastChat(null, `${char.name} entre dans Cendrefort. Registre des vivants : ${VIVANTS + this.players.size}.`);
    return p;
  }

  removePlayer(p) {
    this.persist(p);
    this.players.delete(p.id);
    if (!this.players.size) this.pause.state = null; // partie vide : personne ne doit la retrouver figée
    for (const m of this.monsters.values()) if (m.target === p.id) m.target = null;
    this.broadcastChat(null, `${p.char.name} quitte les terres. Registre des vivants : ${VIVANTS + this.players.size}.`);
  }

  // Position enregistrée : la carte, les coordonnées et la version de la carte (shared/migrations.js, « carte »).
  persist(p) {
    this.syncBag(p);
    p.char.pos = p.dead ? null : { map: this.mapOf(p), x: p.x, y: p.y, v: this.worldOf(p).version ?? 1 };
    this.onSave(p.char);
  }

  // Position sauvegardée encore valable ({ map, x, y }), ou null.
  savedPos(pos) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
    const map = typeof pos.map === 'string' ? pos.map : MAIN_MAP;
    const m = this.loadMap(map);
    if (!m || (pos.v ?? 1) !== (m.world.version ?? 1) || !m.pworld.walkable(Math.floor(pos.x), Math.floor(pos.y))) return null;
    return { map, x: pos.x, y: pos.y };
  }

  // Passage d'une carte à l'autre (escalier, commande du MJ) : on arrive en (x, y) sur la carte `map`. Ce qui tient
  // à l'ancien espace est lâché (cible, fenêtres, poursuites) ; le client reconstruit la scène (message « map »).
  changeMap(p, map, x, y) {
    const m = this.loadMap(map);
    if (!m) return false;
    for (const q of this.monsters.values()) if (q.target === p.id) q.target = null;
    if (p.openLoot) this.sendContainer(p, null);
    if (p.openShop) this.sendShop(p, null);
    if (p.voyage) this.finVoyage(p, 'annule');
    p.map = map; p.x = x; p.y = y;
    p.path = []; p.dir = null; p.target = null; p.stance = null;
    p.pendingDoor = null; p.pendingPickup = null; p.pendingTalk = null; p.pendingRead = null;
    p.seenEnemies?.clear();
    p.send({ t: 'map', map, name: m.world.name, area: this.areaOf(p) });
    this.persist(p);
    return true;
  }

  // ---------------------------------------------------------------- barrière d'erreur
  // fn() dans un try/catch : false si elle a levé une exception, journalisée une fois par sous-système et message.
  safe(label, fn) {
    try { fn(); return true; } catch (e) { this.fault(label, e); return false; }
  }
  fault(label, e) {
    const key = `${label} : ${e?.message ?? e}`;
    if (this.faults.has(key)) return;
    if (this.faults.size < 200) this.faults.add(key);
    console.error(`[Brumeval] zone ${this.id}, ${label} :`, e);
    try { this.onFault(label, e); } catch { /* ignoré */ }
  }

  // Monstre dont le tick a levé une exception : mis hors jeu comme s'il était mort (plus de cible ni de coups),
  // il revient neuf une heure de jeu plus tard, par la voie normale (tickMonster).
  isolate(m) {
    if (!m.dead) { m.dead = true; m.hp = 0; }
    m.respawnAt = this.clock + 3600;
    m.target = null;
    for (const p of this.players.values()) if (p.target === m.id) p.target = null;
  }

  // ---------------------------------------------------------------- commandes
  // Une commande qui lève une exception est perdue, pas la partie : le joueur en est averti, le reste continue.
  handle(p, msg) {
    try { return this.handleCommand(p, msg); } catch (e) {
      this.fault(`commande « ${msg?.t} »`, e);
      this.safe('avertissement', () => this.log(p, 'Cette action a échoué (erreur interne). La partie continue.', 'warn'));
    }
  }

  handleCommand(p, msg) {
    if (this.handlePause(p, msg)) return;
    if (p.dead) return;
    // Dialogue obligatoire : il faut répondre avant de faire quoi que ce soit d'autre.
    if (p.dlgLock && ['move', 'dir', 'target', 'read', 'pickup', 'door', 'ability', 'rest', 'consacrer', 'useItem'].includes(msg.t)) {
      if (msg.t !== 'dir') p.send({ t: 'dlgLocked' });
      return;
    }
    // Réveil : couché dans le linceul, le premier ordre le relève ; il ne bouge pas tant qu'il se relève.
    if ((p.lying || p.rising) && ['move', 'dir', 'target', 'talk', 'read', 'pickup', 'door', 'ability', 'rest', 'consacrer', 'useItem'].includes(msg.t)) {
      if (msg.t === 'talk' && msg.topic && !p.lying) { /* répondre à Aldegonde pendant qu'on se relève */ } else {
        if (p.lying) this.rise(p);
        return;
      }
    }
    // Étourdi : on ne fait rien. Effrayé : on fuit, sans frapper ni lancer de sort.
    if (p.etats.etourdi && ['move', 'dir', 'target', 'pickup', 'door', 'ability', 'rest', 'consacrer', 'useItem'].includes(msg.t)) {
      if (msg.t !== 'dir') this.log(p, 'Vous êtes étourdi{e}.', 'warn');
      return;
    }
    if (p.etats.peur && ['target', 'rest', 'consacrer'].includes(msg.t)) return this.log(p, 'La peur vous tient : vous ne pensez qu’à fuir.', 'warn');
    // Voyage depuis la carte : tout autre ordre de marche ou d'action l'interrompt (le fanion et le repère s'effacent).
    if (p.voyage && ['move', 'dir', 'target', 'talk', 'read', 'pickup', 'door'].includes(msg.t) && !(msg.t === 'move' && msg.voyage)
      && !(msg.t === 'dir' && !Number(msg.x) && !Number(msg.y))) this.finVoyage(p, 'annule');
    switch (msg.t) {
      case 'move': {
        const x = Number(msg.x), y = Number(msg.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        p.target = null; p.pendingPickup = null; p.pendingTalk = null; p.pendingRead = null; p.pendingDoor = null; p.dir = null;
        const dest = nearestWalkable(this.pw(p), x, y);
        if (!dest) { if (msg.voyage) this.log(p, 'Vous ne voyez pas comment vous y rendre.', 'warn'); return; }
        p.path = findPath(this.pw(p), p.x, p.y, dest.x, dest.y) ?? [];
        // Voyage demandé depuis la carte : le client reçoit le chemin (tracé et fanion) jusqu'à l'arrivée ou l'arrêt.
        if (msg.voyage) {
          if (p.path.length) {
            p.voyage = { x: dest.x + 0.5, y: dest.y + 0.5 };
            p.send({ t: 'voyage', x: p.voyage.x, y: p.voyage.y, path: p.path.flatMap((q) => [Math.floor(q.x), Math.floor(q.y)]) });
          } else if (dist(p, { x: dest.x + 0.5, y: dest.y + 0.5 }) > 1) this.log(p, 'Vous ne voyez pas comment vous y rendre.', 'warn');
        }
        break;
      }
      // Déplacement au clavier (ou joystick) : direction dans la grille, appliquée à chaque tick
      // avec les collisions, jusqu'au message suivant ({ x: 0, y: 0 } pour s'arrêter net).
      case 'dir': {
        const x = Number(msg.x), y = Number(msg.y);
        const n = Math.hypot(x, y);
        if (!Number.isFinite(n) || n < 1e-6) { p.dir = null; break; }
        // Une composante négligeable (cos(π/2) d'un joystick ou d'un angle calculé) vaut zéro : la direction reste
        // dans l'axe, et moveDir peut recentrer le joueur pour s'engager dans un passage au lieu de buter sur son coin.
        const ax = Math.abs(x / n) < 1e-6 ? 0 : x / n, ay = Math.abs(y / n) < 1e-6 ? 0 : y / n;
        p.dir = { x: ax, y: ay };
        // Marcher interrompt l'attaque, la conversation, la lecture ou le ramassage en cours.
        p.target = null; p.pendingPickup = null; p.pendingTalk = null; p.pendingRead = null; p.pendingDoor = null; p.path = [];
        break;
      }
      case 'target': {
        const m = this.monsters.get(msg.id);
        if (!m || m.dead || !this.sameMap(m, p)) return;
        if (this.worldOf(p).inSafeZone(p.x, p.y)) return this.log(p, 'Les armes restent au fourreau dans l’enceinte de Cendrefort.', 'warn');
        p.target = m.id; p.pendingPickup = null; p.pendingDoor = null; p.path = []; p.dir = null; p.repathIn = 0; p.chaseFails = 0;
        p.stance = null; // un clic sur un ennemi reprend l'attaque de la classe (fin du tir à l'arc)
        break;
      }
      case 'talk': {
        const n = [...this.npcs.npcs.values()].find((x) => x.id === msg.id);
        if (!n || n.hidden || this.spaceOf(n) !== this.spaceOf(p)) return; // on ne parle pas à travers les murs
        if (msg.topic) return this.npcs.talk(p, n.id, String(msg.topic));
        p.target = null; p.pendingPickup = null; p.pendingRead = null; p.pendingDoor = null; p.pendingTalk = n.id; p.dir = null;
        const dest = nearestWalkable(this.pw(p), n.x, n.y, 2);
        p.path = dest ? (findPath(this.pw(p), p.x, p.y, dest.x, dest.y) ?? []) : [];
        break;
      }
      case 'read': {
        const o = LORE_OBJECTS.find((x) => x.id === msg.id);
        if (!o || !this.sameMap(o, p)) return;
        p.target = null; p.pendingPickup = null; p.pendingTalk = null; p.pendingDoor = null; p.pendingRead = o.id; p.dir = null;
        const dest = nearestWalkable(this.pw(p), o.x, o.y + 1, 2);
        p.path = dest ? (findPath(this.pw(p), p.x, p.y, dest.x, dest.y) ?? []) : [];
        break;
      }
      case 'readItem': {
        const it = LORE_ITEMS[msg.item];
        if (!it || !p.char.inventory[msg.item]) return;
        this.discover(p, msg.item, it.title, it.text, it.flag);
        break;
      }
      case 'take': this.transfer(p, msg, true); break;
      case 'put': this.transfer(p, msg, false); break;
      case 'drop': this.dropOnGround(p, msg); break;
      case 'closeLoot': p.openLoot = null; break;
      case 'buy': this.trade(p, msg, true); break;
      case 'sell': this.trade(p, msg, false); break;
      case 'closeShop': p.openShop = null; break;
      // Sac en grille (shared/inventaire.js) : déplacer ou tourner une pile, ou tout ranger.
      case 'bagMove': {
        // msg.item : l'objet visé (un vieux client qui ne l'envoie pas garde l'ancien comportement, par index seul).
        const r = deplacer(p.char, Number(msg.i), Number(msg.x), Number(msg.y), !!msg.rot, msg.item != null ? String(msg.item) : null);
        if (!r.ok) this.refusSac(p, r.raison, { i: Number(msg.i), id: msg.item != null ? String(msg.item) : undefined });
        this.sendSelf(p);
        this.refreshOpenWindows(p);
        break;
      }
      // Mannequin (shared/equipement.js) : équiper depuis le sac, ou retirer vers le sac. Tout est vérifié ici.
      case 'equip': this.equip(p, msg); break;
      case 'unequip': this.unequip(p, msg); break;
      case 'bagSort': {
        if (!trier(p.char)) this.log(p, 'Impossible de tout ranger mieux : le sac reste tel quel.', 'warn');
        this.sendSelf(p);
        this.refreshOpenWindows(p);
        break;
      }
      case 'pickup': {
        const l = this.loot.get(msg.id);
        if (!l || this.lootEmpty(l) || !this.sameMap(l, p)) return;
        p.target = null; p.pendingPickup = l.id; p.pendingDoor = null; p.dir = null;
        p.path = findPath(this.pw(p), p.x, p.y, l.x, l.y) ?? [];
        break;
      }
      // Porte d'un bâtiment ouvert : on va jusqu'à elle (du côté où l'on est), puis on passe de l'autre côté.
      // Passage vers une autre carte (escalier) : même chose, on va jusqu'à la case devant lui (voir passOf).
      case 'door': {
        const ps = this.passageOf(p, msg.id);
        if (ps) {
          p.target = null; p.pendingPickup = null; p.pendingTalk = null; p.pendingRead = null; p.dir = null;
          p.pendingDoor = ps.id;
          p.path = findPath(this.pw(p), p.x, p.y, ps.entry.x + 0.5, ps.entry.y + 0.5) ?? [];
          if (!p.path.length && dist(p, { x: ps.entry.x + 0.5, y: ps.entry.y + 0.5 }) > 1.2) {
            p.pendingDoor = null;
            this.log(p, 'Impossible d’atteindre ce passage.', 'warn');
          }
          break;
        }
        // Passage fermé au public (gate) dont on a cliqué la porte : elle ne s'ouvre pas, mais elle répond.
        const scelle = this.worldOf(p).passages?.find((x) => x.id === msg.id && x.gate);
        if (scelle) { this.log(p, scelle.ferme ?? 'C’est fermé.', 'warn'); break; }
        const g = this.gateOf(p, msg.id);
        if (g) return this.approachGate(p, g);
        const b = this.worldOf(p).doors?.find((d) => d.id === msg.id);
        if (!b) return;
        const here = this.areaOf(p);
        if (here !== OUTSIDE && here !== b.id) return; // depuis l'intérieur d'un autre bâtiment : pas cette porte
        const side = here === b.id ? b.inner : b.entry;
        p.target = null; p.pendingPickup = null; p.pendingTalk = null; p.pendingRead = null; p.dir = null;
        p.pendingDoor = b.id;
        p.path = findPath(this.pw(p), p.x, p.y, side.x + 0.5, side.y + 0.5) ?? [];
        if (!p.path.length && dist(p, { x: side.x + 0.5, y: side.y + 0.5 }) > 1.2) {
          p.pendingDoor = null;
          this.log(p, "Impossible d’atteindre cette porte.", 'warn');
        }
        break;
      }
      case 'ability': {
        const x = Number(msg.x), y = Number(msg.y);
        this.useAbility(p, String(msg.key), msg.target, Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null);
        break;
      }
      case 'useItem': this.useItem(p, String(msg.item)); break;
      case 'rest': this.longRest(p); break;
      case 'consacrer': this.consacrer(p); break;
      case 'levelUp': this.levelUp(p, msg); break;
      case 'chat': {
        const text = String(msg.text ?? '').slice(0, 200).trim();
        if (text.startsWith('/')) this.command(p, text);
        else if (text) this.broadcastChat(p.char.name, text);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- Communion (shared/communion.js)
  // Chaque gorgée coupée de cendre fait monter la jauge cachée ; on l'annonce seulement par ses signes.
  addCommunion(p, amount) {
    const c = p.char;
    const before = communionStage(c);
    c.communion = Math.min(COMMUNION_MAX, (c.communion ?? 0) + amount);
    c.communionDay = this.calendar().totalDays; // pas de jeûne aujourd'hui
    const after = communionStage(c);
    if (after > before) {
      const st = STAGES[after];
      this.log(p, st.sign, 'story');
      if (after === STAGES.length - 1) return this.ghoul(p);
    }
    this.sendSelf(p);
  }

  // Au bout de la Communion, la goule : le visage se défait, on tombe. On se relève sous la flamme, la faim un peu calmée.
  ghoul(p) {
    const c = p.char;
    this.log(p, 'Vos traits se dérobent sous vos doigts. Vous n\u2019avez plus faim de pain, plus du tout. Le monde se couche.', 'bad');
    c.flags = { ...c.flags, presque_goule: true };
    this.killPlayer(p);
    c.communion = STAGES[3].at - 5; // l'oubli reste tout proche
  }

  tickCommunion(p, dt) {
    const c = p.char;
    if (!c.communion) return;
    const today = this.calendar().totalDays;
    c.communionDay ??= today;
    if (today > c.communionDay) { // un jour (ou plus) sans cendre : le jeûne fait redescendre la jauge
      const before = communionStage(c);
      c.communion = Math.max(0, c.communion - FAST_PER_DAY * (today - c.communionDay));
      c.communionDay = today;
      if (communionStage(c) < before) this.log(p, 'Une journée sans cendre. La faim desserre un peu les dents.', 'story');
    }
    if (communionStage(c) >= 1 && p.inCombatFor === 0) {
      p.hungerIn = (p.hungerIn ?? 120 + this.rng() * 120) - dt;
      if (p.hungerIn <= 0) {
        p.hungerIn = 180 + this.rng() * 180;
        const lines = ['Votre ventre gronde. Ce n\u2019est pas du pain qu\u2019il réclame.', 'Vous vous surprenez à regarder une tombe avec envie.', 'Une odeur de cendre chaude vous met l\u2019eau à la bouche.'];
        this.log(p, lines[Math.floor(this.rng() * lines.length)], 'story');
      }
    }
  }

  // ---------------------------------------------------------------- réveil (nouveau personnage)
  // Le personnage neuf est couché dans le septième linceul, devant le chœur de l'église ; le premier ordre le relève,
  // puis Mère Aldegonde lui parle la première (sujet « reveil », shared/lore.js). Rejoué tant que la scène n'est pas finie.
  startPrologue(p) {
    const c = p.char;
    if (!c.prologue || c.flags?.reveil_fini) return false;
    p.map = MAIN_MAP; p.x = this.world.respawn.x; p.y = this.world.respawn.y;
    if (c.flags?.reveil_leve) { // parti au milieu de la scène : on la reprend où on l'avait laissée, debout
      this.log(p, "Vous êtes de nouveau devant le chœur. Mère Aldegonde n’a pas bougé.", 'story');
      this.after(1.2, () => { if (this.players.has(p.id) && !c.flags.reveil_fini) this.npcs.engage(p, 'aldegonde', 'reveil'); });
      return true;
    }
    c.flags ??= {};
    if (!c.flags.rendu_compte) { // compté une fois, même s'il se déconnecte avant de se relever
      c.flags.rendu_compte = true;
      this.rendus += 1;
      if (this.rendus > 7) c.flags.rendu_en_trop = true;
    }
    p.lying = true;
    this.log(p, "Vous rouvrez les yeux sur les dalles froides de l’église de Cendrefort.", 'system');
    this.log(p, 'Il y a de la cendre sur vous, mais pas autour de vous. (Cliquez pour vous relever.)', 'story');
    return true;
  }

  rise(p) {
    p.lying = false; p.rising = true;
    (p.char.flags ??= {}).reveil_leve = true;
    this.log(p, 'Une main, un genou, debout. La cendre glisse de vos épaules. Six séries de pas partent du chœur vers le portail ; aucune ne revient.', 'story');
    this.after(1.6, () => {
      p.rising = false;
      if (this.players.has(p.id) && !p.char.flags?.reveil_fini) this.npcs.engage(p, 'aldegonde', 'reveil');
    });
  }

  // ---------------------------------------------------------------- simulation
  tick(dt) {
    // Pause : rien n'avance (ni this.time, ni l'horloge, ni la météo) ; dt est simplement oublié,
    // si bien que la reprise ne rattrape rien.
    // Chaque sous-système est isolé (safe) : une exception est journalisée une fois et n'arrête pas les autres,
    // ni la diffusion de l'état. Un monstre fautif est mis hors jeu (isolate) ; un joueur fautif reste (son tick est sauté).
    if (this.pause.paused) return this.safe('diffusion', () => this.broadcastState());
    if (this.solo && [...this.players.values()].some((p) => p.dlgLock)) return this.safe('diffusion', () => this.broadcastState());
    this.time += dt;
    this.tickTimers();
    for (const p of this.players.values()) this.safe(`joueur ${p.char?.name}`, () => this.tickPlayer(p, dt));
    for (const m of this.monsters.values()) {
      if (!this.safe(`monstre ${m.type} ${m.id}`, () => this.tickMonster(m, dt))) this.isolate(m);
    }
    this.clock += dt * GAME_SPEED;
    this.safe('météo', () => this.weather.tick(dt * GAME_SPEED, this.calendar().season));
    this.safe('PNJ', () => this.npcs.tick(dt));
    this.safe('quêtes', () => this.quests.tick(dt));
    this.safe('dépouilles', () => {
      for (const l of this.loot.values()) if (this.time > l.expiresAt) { this.refreshContainer(l, true); this.loot.delete(l.id); }
    });
    this.safe('vue des ennemis', () => this.checkEnemySight());
    this.safe('voyages', () => this.checkVoyages());
    this.safe('diffusion', () => this.broadcastState());
  }

  moveAlong(e, speed, dt) {
    let budget = speed * dt * (e.slowedUntil > this.time ? 0.5 : 1); // maîtrise Ralentissement (arbalète)
    while (budget > 0 && e.path.length) {
      const wp = e.path[0];
      const d = dist(e, wp);
      if (d <= budget) { e.x = wp.x; e.y = wp.y; e.path.shift(); budget -= d; }
      else { e.x += ((wp.x - e.x) / d) * budget; e.y += ((wp.y - e.y) / d) * budget; budget = 0; }
    }
  }

  // Le carré du joueur (demi-largeur PLAYER_RADIUS) centré en (x, y) ne touche-t-il que des cases praticables ?
  // Murs, bâtiments, mobilier, décor bloquant et eau sont tous des cases non praticables (world.walkable).
  fits(x, y, w = this.pworld) {
    const r = PLAYER_RADIUS, e = 1e-6;
    for (let ty = Math.floor(y - r); ty <= Math.floor(y + r - e); ty++) {
      for (let tx = Math.floor(x - r); tx <= Math.floor(x + r - e); tx++) if (!w.walkable(tx, ty)) return false;
    }
    return true;
  }

  // Avance selon p.dir, axe par axe : si la direction exacte est bloquée, la composante libre
  // continue seule (on glisse le long du mur) et l'autre s'arrête au contact.
  moveDir(p, speed, dt) {
    let budget = speed * dt;
    // Joueur déjà à cheval sur un obstacle (ancienne sauvegarde, réapparition) : test au centre seulement.
    const w = this.pw(p);
    const fits = this.fits(p.x, p.y, w) ? (x, y) => this.fits(x, y, w) : (x, y) => w.walkable(Math.floor(x), Math.floor(y));
    while (budget > 1e-9) {
      const s = Math.min(budget, 0.2); // petits pas : jamais de traversée d'un obstacle, contact précis
      budget -= s;
      const sx = p.dir.x * s, sy = p.dir.y * s;
      let moved = false;
      if (sx) {
        if (fits(p.x + sx, p.y)) { p.x += sx; moved = true; }
        else if (!sy) moved = this.nudge(p, 'y', s, fits);
      }
      if (sy) {
        if (fits(p.x, p.y + sy)) { p.y += sy; moved = true; }
        else if (!sx) moved = this.nudge(p, 'x', s, fits) || moved;
      }
      if (!moved) break;
    }
  }

  // Marche droit dans l'axe de la grille contre un coin : si la case juste devant le centre est libre
  // (porte, passage d'une case), on recentre doucement sur la rangée pour s'y engager au lieu de bloquer.
  nudge(p, axis, s, fits) {
    const ahead = axis === 'y'
      ? this.pw(p).walkable(Math.floor(p.x + Math.sign(p.dir.x) * (PLAYER_RADIUS + 0.05)), Math.floor(p.y))
      : this.pw(p).walkable(Math.floor(p.x), Math.floor(p.y + Math.sign(p.dir.y) * (PLAYER_RADIUS + 0.05)));
    if (!ahead) return false;
    const c = Math.floor(p[axis]) + 0.5, d = c - p[axis];
    if (Math.abs(d) < 1e-6) return false;
    const v = Math.sign(d) * Math.min(Math.abs(d), s);
    const nx = axis === 'x' ? p.x + v : p.x, ny = axis === 'y' ? p.y + v : p.y;
    if (!fits(nx, ny)) return false;
    p.x = nx; p.y = ny;
    return true;
  }

  tickPlayer(p, dt) {
    if (p.dead) return;
    this.tickCommunion(p, dt);
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.prone = Math.max(0, p.prone - dt);
    p.paralyzed = Math.max(0, p.paralyzed - dt);
    const enCombat = p.inCombatFor > 0;
    p.inCombatFor = Math.max(0, p.inCombatFor - dt);
    // La pierre à aiguiser tient le temps d’un combat (USABLES.pierre_aiguiser) : le fil s’émousse quand il finit.
    if (enCombat && p.inCombatFor === 0 && p.etats.affute) {
      delete p.etats.affute;
      this.log(p, 'Le combat fini, le fil de votre lame s’émousse.', 'system');
    }
    if (p.inCombatFor === 0) {
      p.outOfCombat += dt;
      if (p.outOfCombat >= SHORT_REST_AFTER && p.outOfCombat - dt < SHORT_REST_AFTER) this.shortRest(p);
    }
    this.tickEtats(p, dt);
    if (p.dead) return;
    if (p.paralyzed > 0 || p.etats.etourdi) return;
    this.tickArmeSpirituelle(p);
    if (p.dead) return;
    // Incantation (INCANTATION) : le temps de lancer un sort à emplacement, on reste sur place, sans attaque automatique.
    if (p.incante > 0) { p.incante = Math.max(0, p.incante - dt); return; }

    // Encombrement (shared/inventaire.js) : le poids du sac et de l'équipement ralentit, quel que soit le déplacement.
    const abri = this.worldOf(p).underground || this.areaOf(p) !== OUTSIDE; // sous terre ou sous un toit : pas de météo
    const slow = (p.prone > 0 ? 0.3 : 1) * (abri ? 1 : this.weather.effects.speed) * encombrement(p.char).vitesse;
    if (p.etats.peur) { // effrayé : on tourne le dos à ce qui fait peur, quoi qu'on ait demandé
      const from = this.monsters.get(p.etats.peur.src);
      p.target = null; p.path = [];
      if (from && !from.dead) {
        const d = dist(p, from) || 1;
        const keep = p.dir;
        p.dir = { x: (p.x - from.x) / d, y: (p.y - from.y) / d };
        this.moveDir(p, PLAYER_SPEED * slow, dt);
        p.dir = keep;
      }
      return;
    }
    if (p.dir) {
      // Déplacement au clavier : il prime sur la poursuite. Une cible prise en marchant (sort lancé)
      // n'est pas poursuivie, mais l'attaque automatique part si elle est à portée.
      this.moveDir(p, PLAYER_SPEED * slow * (p.stats.speedMul ?? 1), dt);
      const m = p.target && this.monsters.get(p.target);
      if (p.target && (!m || m.dead || !this.sameMap(m, p))) p.target = null;
      else if (m) {
        const ab = this.autoAbility(p);
        if (dist(p, m) <= (ab.range ?? p.stats.weapon.range) && p.cooldown === 0 && p.prone === 0) this.performAttack(p, m, ab);
      }
      return;
    }
    if (p.target) {
      const m = this.monsters.get(p.target);
      if (!m || m.dead || !this.sameMap(m, p)) { p.target = null; return; }
      const ab = this.autoAbility(p);
      const range = ab.range ?? p.stats.weapon.range;
      if (dist(p, m) <= range) {
        p.path = [];
        if (p.cooldown === 0 && p.prone === 0) this.performAttack(p, m, ab);
      } else {
        // Le délai de recalcul vaut aussi quand le chemin est vide ; après un échec (cible inaccessible),
        // on attend plus longtemps et, au bout de CHASE_FAILS échecs, on abandonne la cible.
        p.repathIn -= dt;
        if (p.repathIn <= 0) {
          const dest = nearestWalkable(this.pw(p), m.x, m.y, 2);
          const path = dest ? findPath(this.pw(p), p.x, p.y, dest.x, dest.y, CHASE_NODES) : null;
          if (path) { p.path = path; p.repathIn = 0.4; p.chaseFails = 0; }
          else {
            p.path = []; p.repathIn = 1;
            if (++p.chaseFails >= CHASE_FAILS) { p.target = null; p.chaseFails = 0; this.log(p, 'Vous ne parvenez pas à l’atteindre.', 'warn'); return; }
          }
        }
        this.moveAlong(p, PLAYER_SPEED * slow * (p.stats.speedMul ?? 1), dt);
      }
      return;
    }
    this.moveAlong(p, PLAYER_SPEED * slow * (p.stats.speedMul ?? 1), dt);
    if (p.pendingTalk) {
      const n = [...this.npcs.npcs.values()].find((x) => x.id === p.pendingTalk);
      if (!n || n.hidden || this.spaceOf(n) !== this.spaceOf(p)) p.pendingTalk = null;
      else if (dist(p, n) <= 2.4) { p.path = []; p.pendingTalk = null; this.npcs.talk(p, n.id); }
      else if (!p.path.length) {
        const dest = nearestWalkable(this.pw(p), n.x, n.y, 2);
        p.path = dest ? (findPath(this.pw(p), p.x, p.y, dest.x, dest.y) ?? []) : [];
        if (!p.path.length) p.pendingTalk = null;
      }
    }
    if (p.pendingRead) {
      const o = LORE_OBJECTS.find((x) => x.id === p.pendingRead);
      if (!o || !this.sameMap(o, p)) p.pendingRead = null;
      else if (dist(p, o) <= 2.6) { p.path = []; p.pendingRead = null; this.discover(p, o.id, o.title, o.text, o.flag); }
      else if (!p.path.length) p.pendingRead = null;
    }
    if (p.pendingPickup) {
      const l = this.loot.get(p.pendingPickup);
      if (!l || !this.sameMap(l, p)) p.pendingPickup = null;
      else if (dist(p, l) <= 1.5) { p.pendingPickup = null; p.path = []; this.openLoot(p, l); }
    }
    // Fenêtre de transfert : elle se ferme si l'on s'éloigne de la dépouille.
    if (p.openLoot) {
      const l = this.loot.get(p.openLoot);
      if (!l || !this.sameMap(l, p) || dist(p, l) > LOOT_REACH) this.sendContainer(p, null);
    }
    // Fenêtre de commerce : elle se ferme si l'on s'éloigne du marchand, ou s'il ferme boutique.
    if (p.openShop && this.shopRefusal(p, p.openShop)) this.sendShop(p, null);
    if (p.pendingDoor) {
      const ps = this.passageOf(p, p.pendingDoor);
      const g = ps ? null : this.gateOf(p, p.pendingDoor);
      const b = ps || g ? null : this.worldOf(p).doors.find((d) => d.id === p.pendingDoor);
      if (ps) {
        if (dist(p, { x: ps.entry.x + 0.5, y: ps.entry.y + 0.5 }) <= 1.2) this.takePassage(p, ps);
        else if (!p.path.length) p.pendingDoor = null;
      } else if (g) {
        if (dist(p, { x: g.inner.x + 0.5, y: g.inner.y + 0.5 }) <= 1.2) this.openGate(p, g);
        else if (!p.path.length) p.pendingDoor = null;
      } else if (!b) p.pendingDoor = null;
      else {
        const inside = this.areaOf(p) === b.id;
        const side = inside ? b.inner : b.entry;
        if (dist(p, { x: side.x + 0.5, y: side.y + 0.5 }) <= 1.2) this.passDoor(p, b, inside);
        else if (!p.path.length) p.pendingDoor = null;
      }
    }
  }

  // Passage de la carte de ce joueur, par son identifiant (ou undefined). Un passage fermé au public (gate) n'existe
  // pas tant que la partie n'en a pas ouvert l'accès (this.acces).
  passageOf(p, id) { return this.worldOf(p).passages?.find((ps) => ps.id === id && (!ps.gate || this.acces.has(ps.gate))); }

  // Grille de la carte de ce joueur (world.gates), par son identifiant (ou undefined).
  gateOf(p, id) { return this.worldOf(p).gates?.find((g) => g.id === id); }

  // Clic sur une grille : on va l'ouvrir, du côté où elle s'ouvre (inner). De l'autre côté, elle reste fermée.
  approachGate(p, g) {
    p.target = null; p.pendingPickup = null; p.pendingTalk = null; p.pendingRead = null; p.dir = null;
    if (p.char.flags?.[g.flag]) { p.pendingDoor = null; return this.log(p, `${g.name} est ouverte.`, 'system'); }
    const inner = { x: g.inner.x + 0.5, y: g.inner.y + 0.5 }, outer = { x: g.outer.x + 0.5, y: g.outer.y + 0.5 };
    const near = dist(p, inner) <= 1.2;
    const path = near ? [] : findPath(this.pw(p), p.x, p.y, inner.x, inner.y);
    // Du mauvais côté (plus près de l'extérieur, ou le loquet n'est qu'au bout d'un long détour) : elle reste fermée.
    const detour = !path?.length || dist(p, outer) < dist(p, inner) || path.length > dist(p, inner) * 1.5 + 12;
    if (!near && detour) {
      p.pendingDoor = null; p.path = [];
      return this.log(p, 'La grille ne cède pas. Le loquet est de l’autre côté, hors de portée du bras.', 'warn');
    }
    p.pendingDoor = g.id; p.path = path ?? [];
    if (near) this.openGate(p, g);
  }

  // La grille s'ouvre, pour ce personnage, une fois pour toutes (drapeau sauvegardé) : le raccourci est ouvert.
  openGate(p, g) {
    p.pendingDoor = null; p.path = [];
    if (p.char.flags?.[g.flag]) return;
    (p.char.flags ??= {})[g.flag] = true;
    this.log(p, 'Vous tirez le loquet. La grille grince et s’ouvre. Derrière, le couloir remonte droit vers l’escalier : le chemin du retour sera court.', 'story');
    this.sendSelf(p);
    this.persist(p);
  }

  // Prendre un passage : on arrive sur l'autre carte, à l'endroit qu'il indique (fondu au noir côté client).
  takePassage(p, ps) {
    const to = ps.to;
    if (!this.changeMap(p, to.map, to.x, to.y)) {
      p.pendingDoor = null;
      return this.log(p, 'Ce passage ne mène nulle part.', 'warn');
    }
    this.log(p, `${ps.name}.`, 'system');
  }

  // Passage d'une porte : le joueur réapparaît de l'autre côté, dans l'autre zone (le client fait un fondu au noir).
  passDoor(p, b, inside) {
    const to = inside ? b.entry : b.inner;
    p.x = to.x + 0.5; p.y = to.y + 0.5;
    p.path = []; p.dir = null; p.pendingDoor = null; p.target = null;
    p.send({ t: 'area', area: this.areaOf(p), name: inside ? null : b.name });
  }

  tickMonster(m, dt) {
    if (m.dead) {
      if (this.clock >= m.respawnAt) { this.monsters.delete(m.id); this.spawnMonster(m.spawn, m.map); }
      return;
    }
    m.cooldown = Math.max(0, m.cooldown - dt);
    m.prone = Math.max(0, m.prone - dt);
    const def = m.def;
    this.tickEtats(m, dt);
    if (m.dead) return;
    const shelter = (p) => this.worldOf(p).inSafeZone(p.x, p.y);
    const pw = this.pw(m), space = this.spaceOf(m);

    // Appât (pain bénit) : la goule va au pain et le dévore, sourde à tout le reste.
    if (m.lure) {
      m.lure.t -= dt;
      if (m.lure.t <= 0) m.lure = null;
      else {
        m.target = null;
        if (dist(m, m.lure) > 0.8) {
          if (!m.path.length) m.path = findPath(pw, m.x, m.y, m.lure.x, m.lure.y, 800) ?? [];
          this.moveAlong(m, def.speed, dt);
        } else m.path = [];
        return;
      }
    }
    if (m.etats.etourdi) { m.path = []; return; }
    if (m.etats.peur) return this.flee(m, dt);

    // Choix de la cible.
    let target = m.target ? this.players.get(m.target) : null;
    // Pas de poursuite ni de coup d'une zone à l'autre (un joueur rentré dans un bâtiment est à l'abri).
    if (target && (target.dead || target.dlgLock || shelter(target) || this.spaceOf(target) !== space)) target = null;
    if (!target) {
      let best = null, bestD = Infinity;
      for (const p of this.players.values()) {
        if (p.dead || p.dlgLock || shelter(p) || this.spaceOf(p) !== space) continue;
        const fx = this.weather.effects;
        // Chandelle allumée (USABLES.chandelle) : les morts voient qu’il y a quelqu’un et passent leur chemin.
        const aggro = def.aggro - (p.char.species === 'elfe' ? 2 : 0) - (p.stats.sightMalus ?? 0) + (this.isNight() ? 2 : 0) + fx.aggro + (def.undead ? fx.undeadAggro : 0)
          - (p.etats.chandelle ? CHANDELLE.aggro : 0);
        const d = dist(m, p);
        if (d < aggro && d < bestD) { best = p; bestD = d; }
      }
      target = best;
    }
    m.target = target?.id ?? null;
    if (def.boss) this.tickBoss(m, target, dt);
    if (target) {
      if (def.pack) this.callPack(m, target);
      // Effroi (pendu) : la première fois qu'il remarque quelqu'un, jet de Sagesse ou la peur.
      if (def.dread && !m.dreaded.has(target.id)) {
        m.dreaded.add(target.id);
        this.log(target, def.dread.text, 'story');
        const save = d20(this.rng) + mod(target.char.scores[def.dread.save]);
        if (save < def.dread.dc && this.inflict(target, 'peur', def.dread.seconds, m)) this.log(target, `Vous êtes effrayé{e} (JS ${save} contre DD ${def.dread.dc}).`, 'bad');
      }
    }

    // Laisse : trop loin de son repaire, la créature lâche prise et rentre. Elle garde ses blessures en chemin
    // (les coups portés pendant le retour comptent) et ne récupère qu'une fois chez elle. Frappée en route, elle se
    // retourne et se bat, sauf si elle est vraiment trop loin (au-delà de deux fois sa laisse) : elle rentre quand même.
    const away = dist(m, m.home);
    if (away > def.leash && !m.returning) { m.returning = true; m.returnedAt = this.time; m.target = null; target = null; m.path = []; }
    if (m.returning) {
      const struck = (m.provokedAt ?? -1) > m.returnedAt && m.provoker && this.players.get(m.provoker);
      if (struck && away <= def.leash * 2) { m.returning = false; m.target = m.provoker; target = struck; } // frappée en chemin : elle fait face
      else {
        m.target = null; target = null;
        if (away < 1) { m.returning = false; m.hp = m.hpMax; m.path = []; if (def.boss) this.resetSquad(m); } // rentrée au repaire : elle récupère
        else if (!m.path.length) m.path = findPath(pw, m.x, m.y, m.home.x, m.home.y) ?? [];
      }
    }

    if (m.prone > 0) return;
    if (target) {
      if (dist(m, target) <= def.attack.range) {
        m.path = [];
        if (m.cooldown === 0) this.monsterAttack(m, target);
      } else {
        m.repathIn -= dt;
        if (m.repathIn <= 0 || !m.path.length) {
          m.repathIn = 0.5;
          const dest = nearestWalkable(pw, target.x, target.y, 2);
          m.path = dest ? (findPath(pw, m.x, m.y, dest.x, dest.y, 1500) ?? []) : [];
        }
        this.moveAlong(m, def.speed, dt);
      }
      return;
    }
    // Errance. En meute, on suit le chef (la première bête vivante du groupe) au lieu de son propre repaire.
    m.wanderIn -= dt;
    if (m.wanderIn <= 0 && !m.path.length) {
      m.wanderIn = 3 + this.rng() * 6;
      const leader = def.pack ? this.packOf(m)[0] : null;
      const near = leader && leader !== m && dist(leader, m.home) <= def.leash ? leader : null;
      const c = near ?? m.home, r = near ? 2 : m.spawn.radius;
      const x = c.x + (this.rng() * 2 - 1) * r;
      const y = c.y + (this.rng() * 2 - 1) * r;
      const dest = nearestWalkable(pw, x, y, 1);
      if (dest) m.path = findPath(pw, m.x, m.y, dest.x, dest.y, 400) ?? [];
    }
    this.moveAlong(m, def.speed * 0.5, dt);
  }

  // ---------------------------------------------------------------- boss et sa troupe (la crypte du Glas)
  // Troupe d'un chef (spawn.squad) : les autres monstres de la même troupe, sur sa carte.
  squadOf(m) {
    const sq = m.spawn.squad;
    return sq ? [...this.monsters.values()].filter((o) => o !== m && o.spawn.squad === sq && o.map === m.map) : [];
  }

  // Message de l'histoire à tous ceux qui sont dans l'espace de ce monstre.
  announce(m, text) {
    const space = this.spaceOf(m);
    for (const p of this.players.values()) if (!p.dead && this.spaceOf(p) === space) this.log(p, text, 'story');
  }

  // Le boss engagé (def.boss) : il compte en voyant le joueur ; ses hommes se lèvent de leurs linceuls par vagues
  // (seuils de ses PV : boss.waves) ; « Rassemblement » : boss.rally fois par combat, il relève un des siens tombé,
  // au prix de son attaque. Sans cible quelques secondes (le joueur est mort ou parti), tout se rendort.
  tickBoss(m, target, dt) {
    const b = m.def.boss;
    if (!target) {
      if (m.engaged && (m.calm = (m.calm ?? 0) + dt) > 6) this.resetSquad(m);
      return;
    }
    m.calm = 0;
    if (!m.engaged) {
      Object.assign(m, { engaged: true, wave: 0, rallies: 0, rallyIn: b.rallyEvery });
      this.announce(m, 'Au fond de la salle, un homme en gambison lève la tête. Ses lèvres comptent les linceuls, un à un, puis s’arrêtent sur vous : « Six. … Sept ? »');
    }
    const squad = this.squadOf(m);
    while (m.wave < b.waves.length && m.hp <= m.hpMax * b.waves[m.wave][0] + 1e-9) {
      const n = b.waves[m.wave++][1];
      const sleepers = squad.filter((o) => o.dormant).slice(0, n);
      for (const o of sleepers) {
        Object.assign(o, { dead: false, dormant: false, risen: true, hp: o.hpMax, x: o.home.x, y: o.home.y, respawnAt: 0, cooldown: 1, path: [], etats: {} });
        o.target = target.id;
      }
      const reste = squad.filter((o) => o.dormant).length;
      if (sleepers.length) this.announce(m, `${sleepers.length > 1 ? 'Des linceuls se soulèvent, comme des poitrines' : 'Un linceul se soulève, comme une poitrine'}${reste ? '' : ' : il n’en reste plus un seul couché'}.`);
    }
    m.rallyIn -= dt;
    if (m.rallies < b.rally && m.rallyIn <= 0 && m.cooldown === 0) {
      const fallen = squad.find((o) => o.dead && !o.dormant && o.risen);
      if (fallen) {
        m.rallies++; m.rallyIn = b.rallyEvery; m.cooldown = ACTION_COOLDOWN;
        Object.assign(fallen, { dead: false, hp: Math.ceil(fallen.hpMax / 2), respawnAt: 0, cooldown: 1, path: [], etats: {}, fortitudeUsed: false, sansCendre: true });
        fallen.target = target.id;
        this.announce(m, '« Rassemblement ! » Le sergent frappe la dalle du pommeau. Un des siens se relève, sans hâte, et reprend sa place dans le rang.');
      }
    }
  }

  // Fin de combat sans vainqueur : le boss reprend ses PV et rentre ; ses hommes, debout ou tombés, se recouchent.
  resetSquad(m) {
    Object.assign(m, { engaged: false, calm: 0, wave: 0, rallies: 0 });
    if (!m.dead) {
      m.hp = m.hpMax; m.etats = {}; m.fortitudeUsed = false;
      if (dist(m, m.home) > 1) m.path = findPath(this.pw(m), m.x, m.y, m.home.x, m.home.y) ?? [];
    }
    for (const o of this.squadOf(m)) {
      if (o.dormant || (o.dead && !o.risen)) continue;
      Object.assign(o, { dead: true, dormant: true, risen: false, respawnAt: Infinity, hp: o.hpMax, x: o.home.x, y: o.home.y,
        target: null, path: [], etats: {}, sansCendre: false, fortitudeUsed: false });
      for (const p of this.players.values()) if (p.target === o.id) p.target = null;
    }
  }

  // Le boss tombe : ceux des siens qui sont debout tombent avec lui, et chacun de ses combattants reçoit son
  // butin unique (boss.unique : [objet, drapeau], une fois par personnage).
  bossDown(killer, m, near) {
    m.engaged = false;
    this.announce(m, '« Six… » Le sergent vous regarde, et ne finit pas son compte. Ses hommes se recouchent avec lui, chacun dans son drap. Au bout de la rangée, le septième linceul est vide. Il est à votre taille.');
    for (const o of this.squadOf(m)) if (!o.dead) this.killMonster(killer, o);
    const [item, flag] = m.def.boss.unique ?? [];
    if (!item) return;
    for (const p of near) {
      if (p.char.flags?.[flag]) continue;
      (p.char.flags ??= {})[flag] = true;
      this.giveItem(p, item, 1);
      this.log(p, `Vous recevez : ${ITEMS[item].name}.`, 'loot');
      this.sendSelf(p);
    }
  }

  // ---------------------------------------------------------------- meute et fuite
  // Bêtes vivantes du même groupe d'apparition (le chef en premier).
  packOf(m) { return [...this.monsters.values()].filter((o) => o.spawn === m.spawn && !o.dead); }

  // Un loup qui prend une proie entraîne ceux de son groupe : ils la chassent ensemble.
  callPack(m, target) {
    for (const o of this.packOf(m)) {
      if (o === m || o.target || o.lure || o.etats.peur || dist(o, m) > PACK_RADIUS) continue;
      o.target = target.id; o.repathIn = 0;
    }
  }

  // Effrayée, la créature tourne le dos à ce qui lui fait peur (ou à sa cible) et court.
  flee(m, dt) {
    let from = this.players.get(m.etats.peur.src) ?? this.players.get(m.target);
    if (from && !this.sameMap(from, m)) from = null;
    m.repathIn -= dt;
    if (from && (m.repathIn <= 0 || !m.path.length)) {
      m.repathIn = 0.5;
      const d = dist(m, from) || 1;
      const dest = nearestWalkable(this.pw(m), m.x + ((m.x - from.x) / d) * 5, m.y + ((m.y - from.y) / d) * 5, 2);
      m.path = dest ? (findPath(this.pw(m), m.x, m.y, dest.x, dest.y, 600) ?? []) : [];
    }
    this.moveAlong(m, m.def.speed, dt);
  }

  // ---------------------------------------------------------------- états (shared/rules.js, CONDITIONS)
  // Pose un état (joueur ou monstre) ; renvoie false si la créature n'y est pas sujette. Une durée plus longue remplace.
  inflict(e, id, seconds, src = null) {
    if (e.dead || !CONDITIONS[id]) return false;
    if (e.kind === 'monster' && resistsCondition(e.def, id)) return false;
    const cur = e.etats[id];
    e.etats[id] = { t: Math.max(cur?.t ?? 0, seconds), src: src?.id ?? cur?.src ?? null, acc: cur?.acc ?? 0 };
    if (id === 'etourdi' || id === 'peur') { e.path = []; if (e.kind === 'monster') e.lure = null; }
    return true;
  }

  // Écoule les états ; le poison et le saignement font leurs dégâts toutes les `every` secondes.
  tickEtats(e, dt) {
    for (const [id, st] of Object.entries(e.etats)) {
      const def = CONDITIONS[id];
      const step = Math.min(dt, st.t);
      st.t -= dt;
      if (def.dice) {
        st.acc += step;
        while (st.acc >= def.every - 1e-9 && !e.dead) {
          st.acc -= def.every;
          let dmg = roll(def.dice[0], def.dice[1], this.rng);
          if (e.kind === 'player') {
            if (id === 'poison' && e.char.species === 'nain') dmg = Math.max(1, Math.floor(dmg / 2));
            this.fx(e, e, 'hit', dmg, def.name);
            this.damagePlayer(e, dmg);
          } else {
            const src = this.players.get(st.src) ?? null;
            this.damageMonster(src, e, dmg, def.dmgType, false, def.name, { dot: true });
          }
        }
      }
      if (st.t <= 0 && e.etats[id] === st) delete e.etats[id];
    }
  }

  // Liste envoyée au client (dans l'ordre d'affichage).
  etatsOf(e) { return CONDITION_ORDER.filter((id) => e.etats[id]); }

  // ---------------------------------------------------------------- combat
  autoAbility(p) {
    // Tir à l'arc (ou à l'arbalète) lancé depuis la barre : il continue tant que l'arme est équipée.
    const wid = p.stance && shotWeapon(p.char, p.stance);
    if (wid) return { id: p.stance, ...ABILITY_DEFS[p.stance], weapon: wid, range: weaponStats(p.char, wid).weapon.range };
    p.stance = null;
    // L'arc en main, sans arme de corps à corps (il se tient à deux mains) : l'attaque de base est le tir.
    const tir = ABILITY_DEFS[CLASSES[p.char.cls].auto].kind === 'weapon' && tirEnMain(p.char);
    if (tir) { const wt = shotWeapon(p.char, tir); return { id: tir, ...ABILITY_DEFS[tir], weapon: wt, range: weaponStats(p.char, wt).weapon.range }; }
    const id = CLASSES[p.char.cls].auto;
    const d = ABILITY_DEFS[id];
    return { id, ...d, range: d.range ? d.range + (p.stats.spellRange ?? 0) : p.stats.weapon.range };
  }

  // Action apportée par l'arme à distance équipée (arc court ou arc long → Tir à l'arc).
  hasItemAbility(p, id) {
    return !!shotWeapon(p.char, id);
  }

  // Attaque à distance au contact d'un ennemi : désavantage (SRD 5.2.1), s'il est vivant, debout, dans la même zone.
  enemyAdjacent(p) {
    const area = this.spaceOf(p);
    for (const m of this.monsters.values()) {
      if (!m.dead && m.prone <= 0 && dist(p, m) <= (m.def.attack?.range ?? 1.6) && this.spaceOf(m) === area) return true;
    }
    return false;
  }

  actionCooldown(p) {
    if (p.surge > 0) {
      if (--p.surge === 0) this.autoPause(p, 'ability', 'Fougue');
      return 0.25;
    }
    return ACTION_COOLDOWN * (BACKGROUNDS[p.char.background].feat === 'vigilant' ? 0.9 : 1);
  }

  enterCombat(p) { p.inCombatFor = COMBAT_TIMEOUT; p.outOfCombat = 0; }

  // Jet d'attaque d20 avec avantage/désavantage et inspiration héroïque.
  // critOn : 19 pour le Champion (Critique amélioré), 20 sinon ; un critique touche toujours.
  attackRoll(bonus, ac, { adv = false, dis = false, inspiration = null, critOn = 20 } = {}) {
    let r = d20(this.rng);
    if (adv && !dis) r = Math.max(r, d20(this.rng));
    if (dis && !adv) r = Math.min(r, d20(this.rng));
    let hit = r >= critOn || (r !== 1 && r + bonus >= ac);
    let inspired = false;
    if (!hit && inspiration && inspiration.char.resources.inspiration > 0) {
      inspiration.char.resources.inspiration--;
      inspired = true;
      r = d20(this.rng);
      hit = r >= critOn || (r !== 1 && r + bonus >= ac);
    }
    return { r, total: r + bonus, hit, crit: r >= critOn, inspired };
  }

  // Un coup d'arme : jet d'attaque, dégâts, maîtrise d'arme et effet de critique.
  weaponStrike(p, m, ws, { adv, dis, why = '', inspiration = false, mastery = false, label: suffix = '' }) {
    const w = ws.weapon;
    const label = (res) => `${w.name}${suffix} (${rollText(res, ws.attack, m.def.ac)}${why})`;
    const extra = w.proj ? { proj: w.proj } : null;
    const res = this.attackRoll(ws.attack, m.def.ac, { adv, dis, inspiration: inspiration ? p : null, critOn: p.stats.critOn ?? 20 });
    if (res.inspired) this.log(p, 'Inspiration héroïque : vous relancez le dé !', 'good');
    if (!res.hit) return this.fx(p, m, 'miss', 0, label(res), extra);
    const n = w.dice[0] * (res.crit ? 2 : 1);
    let dmg = roll(n, w.dice[1], this.rng);
    if (BACKGROUNDS[p.char.background].feat === 'attaquant_sauvage') dmg = Math.max(dmg, roll(n, w.dice[1], this.rng));
    const affute = p.etats.affute && !w.unarmed ? USABLES.pierre_aiguiser.degats : 0; // pierre à aiguiser
    dmg = Math.max(1, dmg + ws.dmgMod + affute);
    this.damageMonster(p, m, dmg, w.dmgType, res.crit, label(res), extra);
    if (!m.dead && mastery && w.mastery) this.applyMastery(p, m, w.mastery);
    if (!m.dead && res.crit) this.critEffect(p, m, w.dmgType);
  }

  performAttack(p, m, ab) {
    this.enterCombat(p);
    p.lastFoe = m.id; // l'arme spirituelle frappe le dernier ennemi visé
    p.cooldown = this.actionCooldown(p);
    const lvl = p.char.level;
    // Vexation (maîtrise de l'arc court) : la prochaine attaque de ce joueur contre cette cible a l'avantage.
    const vexed = m.vexedBy === p.id;
    if (vexed) m.vexedBy = null;
    const adv = m.prone > 0 || vexed || !!m.etats.etourdi || !!m.lure; // à terre, vexée, étourdie ou occupée à dévorer
    if (ab.kind === 'weapon') {
      const ws = ab.weapon ? weaponStats(p.char, ab.weapon) : { weapon: p.stats.weapon, attack: p.stats.weaponAttack, dmgMod: p.stats.weaponDmgMod };
      const w = ws.weapon;
      // Arme à distance : désavantage au contact d'un ennemi, ou au-delà de la portée normale.
      // Lourdement encombré : désavantage à toute attaque d'arme (SRD 5.2.1, encombrement détaillé).
      const far = w.ranged && dist(p, m) > w.range;
      const adj = w.ranged && !far && this.enemyAdjacent(p);
      const lourd = encombrement(p.char).desavantage;
      const dis = far || adj || lourd;
      const why = [far && 'longue portée', adj && 'au contact', lourd && 'encombré'].filter(Boolean).map((t) => `, ${t}`).join('');
      this.weaponStrike(p, m, ws, { adv, dis, why, inspiration: true, mastery: true });
      // Seconde arme légère en main secondaire (shared/equipement.js) : elle frappe aussi, sans maîtrise d'arme.
      const off = !ab.weapon && p.stats.offhand;
      if (off && !m.dead) this.weaponStrike(p, m, off, { adv, dis: lourd, why: lourd ? ', encombré' : '', label: ' (main secondaire)' });
    } else if (ab.kind === 'spell_attack') {
      // Attaque de sort à distance : même désavantage au contact d'un ennemi.
      const dis = ab.range > 2 && this.enemyAdjacent(p);
      const label = (res) => `${ab.name} (${rollText(res, p.stats.spellAttack, m.def.ac)}${dis ? ', au contact' : ''})`;
      const extra = ab.dmgType === 'feu' ? { proj: 'feu' } : null;
      const res = this.attackRoll(p.stats.spellAttack, m.def.ac, { adv, dis, inspiration: p });
      const dice = (ab.cantrip ? cantripDice(lvl) : 1) * ab.dice[0];
      if (!res.hit) {
        // Sort mineur puissant (Évocateur) : un sort mineur raté inflige quand même la moitié de ses dégâts.
        if (!this.sortMineurPuissant(p, ab)) return this.fx(p, m, 'miss', 0, label(res), extra);
        return this.damageMonster(p, m, Math.floor(roll(dice, ab.dice[1], this.rng) / 2), ab.dmgType, false, `${label(res)} (sort mineur puissant : moitié)`, extra);
      }
      const dmg = roll(dice * (res.crit ? 2 : 1), ab.dice[1], this.rng);
      this.damageMonster(p, m, dmg, ab.dmgType, res.crit, label(res), extra);
    } else if (ab.kind === 'spell_save') {
      const save = d20(this.rng) + mod(m.def.saves?.[ab.save] ?? 10);
      const dice = (ab.cantrip ? cantripDice(lvl) : 1) * ab.dice[0];
      if (save >= p.stats.spellDC) {
        if (!this.sortMineurPuissant(p, ab)) return this.fx(p, m, 'miss', 0, `${ab.name} : la cible esquive (JS ${save} contre DD ${p.stats.spellDC})`);
        return this.damageMonster(p, m, Math.floor(roll(dice, ab.dice[1], this.rng) / 2), ab.dmgType, false, `${ab.name} (JS ${save} contre DD ${p.stats.spellDC} : réussi, sort mineur puissant : moitié)`);
      }
      const dmg = roll(dice, ab.dice[1], this.rng);
      this.damageMonster(p, m, dmg, ab.dmgType, false, `${ab.name} (JS ${save} contre DD ${p.stats.spellDC} : raté)`);
    } else if (ab.kind === 'auto_hit') {
      let total = 0;
      for (let i = 0; i < ab.darts; i++) total += roll(ab.dice[0], ab.dice[1], this.rng) + ab.bonus;
      this.damageMonster(p, m, total, ab.dmgType, false, ab.name);
    }
  }

  // Évocateur (sous-classe du magicien, niveau 3, SRD 5.2.1) : Sort mineur puissant, un sort mineur de dégâts raté (ou
  // dont la cible réussit son jet de sauvegarde) inflige quand même la moitié de ses dégâts. Évocation renforcée
  // (+ Int aux dégâts) est une capacité du niveau 10 : le jeu s'arrête au niveau 5.
  sortMineurPuissant(p, ab) {
    return !!ab.cantrip && p.stats.subclass === 'evocateur';
  }

  // Arme spirituelle (clerc, ABILITY_DEFS.arme_spirituelle) : tant qu'elle dure, un coup toutes les ACTION_COOLDOWN
  // secondes, indépendant des actions du clerc, sur sa cible, le dernier ennemi qu'il a frappé, sinon le plus proche
  // qui le vise, à portée du sort.
  tickArmeSpirituelle(p) {
    const a = p.armeSpirituelle;
    if (!a) return;
    if (this.time >= a.until) { p.armeSpirituelle = null; return this.log(p, 'Votre arme spirituelle s’efface.', 'system'); }
    if (this.time < a.next || this.worldOf(p).inSafeZone(p.x, p.y)) return;
    const ab = ABILITY_DEFS.arme_spirituelle;
    const ok = (m) => m && !m.dead && this.spaceOf(m) === this.spaceOf(p) && dist(p, m) <= ab.range;
    let m = [p.target, p.lastFoe].map((id) => id && this.monsters.get(id)).find(ok);
    if (!m) {
      const visent = [...this.monsters.values()].filter((x) => x.target === p.id && ok(x));
      m = visent.sort((x, y) => dist(p, x) - dist(p, y))[0];
    }
    if (!m) return;
    a.next = this.time + ACTION_COOLDOWN;
    this.enterCombat(p);
    const res = this.attackRoll(p.stats.spellAttack, m.def.ac, { adv: m.prone > 0 || !!m.etats.etourdi });
    const label = `${ab.name} (${rollText(res, p.stats.spellAttack, m.def.ac)})`;
    if (!res.hit) return this.fx(p, m, 'miss', 0, label);
    const dmg = roll(ab.dice[0] * (res.crit ? 2 : 1), ab.dice[1], this.rng) + spellMod(p.char);
    this.damageMonster(p, m, Math.max(1, dmg), ab.dmgType, res.crit, label);
  }

  applyMastery(p, m, mastery) {
    if (mastery === 'sape') m.sapped = true;
    if (mastery === 'vexation') m.vexedBy = p.id;
    if (mastery === 'ralentissement') m.slowedUntil = this.time + 2;
    if (mastery === 'repoussement') { // 10 pieds : deux cases, dans l'axe du coup, si le sol le permet
      const d = Math.hypot(m.x - p.x, m.y - p.y) || 1;
      for (let k = 2; k > 0; k--) {
        const x = m.x + ((m.x - p.x) / d) * k, y = m.y + ((m.y - p.y) / d) * k;
        if (this.worldOf(m).walkable(Math.floor(x), Math.floor(y))) { m.x = x; m.y = y; m.path = []; break; }
      }
    }
    if (mastery === 'renversement') {
      const save = d20(this.rng) + 1;
      if (save < 8 + p.stats.weaponAttack) { m.prone = 1.5; this.log(p, `${m.def.name} est renversé !`, 'good'); }
    }
  }

  // Coup critique d'arme : une lame ou une pointe fait saigner, un coup sourd étourdit.
  critEffect(p, m, dmgType) {
    if (dmgType === 'contondant') {
      if (this.inflict(m, 'etourdi', CRIT_STUN, p)) this.log(p, `${m.def.name} est étourdi par le choc.`, 'good');
    } else if ((dmgType === 'tranchant' || dmgType === 'perforant') && this.inflict(m, 'saignement', CRIT_BLEED, p)) {
      this.log(p, `${m.def.name} saigne.`, 'good');
    }
  }

  // Couper la corde d'un pendu : un coup critique, ou une lame (ou le feu) quand il ne tient plus qu'à un fil
  // (moitié de ses PV ou moins après le coup). Il tombe, et ne se relève pas.
  cutsRope(m, dmg, dmgType, crit) {
    if (!m.def.rope) return false;
    return crit || ((dmgType === 'tranchant' || dmgType === 'feu') && m.hp - dmg <= m.hpMax / 2);
  }

  // p : le joueur qui frappe (null pour un saignement dont l'auteur est parti). opts.dot : dégâts d'un état.
  // opts.dot : dégâts d’un état ; les autres champs (proj, aoe) sont des extras visuels transmis à fx.
  damageMonster(p, m, dmg, dmgType, crit, label, opts) {
    opts ??= {};
    const { dot: _dot, ...vis } = opts; // extras visuels transmis à fx : projectile, sort de zone…
    const visual = Object.keys(vis).length ? vis : null;
    if (m.def.immune?.includes(dmgType)) dmg = 0;
    if (m.def.vulnerable?.includes(dmgType)) dmg *= 2;
    const rope = !opts.dot && dmg > 0 && this.cutsRope(m, dmg, dmgType, crit);
    if (rope) dmg = Math.max(dmg, m.hp);
    m.hp -= dmg;
    const src = p ?? m;
    if (p?.kind === 'player') m.foes?.add(p.id); // il l'a combattu : il aura sa part de cendre
    if (p && !m.target) m.target = p.id;
    if (p) { m.provokedAt = this.time; m.provoker = p.id; } // frappée : une créature qui rentrait peut faire face (tickMonster)
    if (p && m.def.pack) this.callPack(m, p);
    if (m.lure && dmg > 0) { m.lure = null; if (p) this.log(p, `${m.def.name} lâche le pain et se retourne.`, 'warn'); }
    if (m.hp <= 0 && m.def.undeadFortitude && !m.fortitudeUsed && dmgType !== 'radiant' && !crit) {
      const save = d20(this.rng) + 3;
      if (save >= 5 + dmg) { m.hp = 1; m.fortitudeUsed = true; if (p) this.log(p, `${m.def.name} se relève dans un craquement d’os…`, 'warn'); }
    }
    const extra = m.def.vulnerable?.includes(dmgType) && dmg > 0 ? (dmgType === 'feu' ? ' (le feu le dévore !)' : ' (vulnérable !)') : '';
    this.fx(src, m, crit ? 'crit' : 'hit', dmg, `${label}${crit ? ' : coup critique' : ''}${extra}`, visual);
    if (rope && p) this.log(p, 'La corde cède. Le pendu tombe enfin à terre, et n’en bouge plus.', 'good');
    if (m.hp <= 0) return this.killMonster(p, m);
    // Très blessée, une créature vivante prend la fuite (jamais les morts-vivants).
    if (!m.def.undead && !m.fled && m.hp <= m.hpMax * FLEE_RATIO && this.inflict(m, 'peur', FLEE_SECONDS, p)) {
      m.fled = true;
      if (p) this.log(p, `${m.def.name} prend la fuite.`, 'good');
    }
  }

  killMonster(killer, m) {
    m.dead = true; m.hp = 0; m.path = []; m.target = null; m.etats = {}; m.lure = null;
    m.respawnAt = this.clock + RESPAWN_DELAY;
    // Sans auteur (un saignement dont l'auteur est parti), on prend le joueur le plus proche.
    killer ??= [...this.players.values()].filter((p) => !p.dead && this.sameMap(p, m)).sort((a, b) => dist(a, m) - dist(b, m))[0] ?? m;
    if (killer.kind === 'player') this.log(killer, `${m.def.name} s’effondre.`, 'good');
    if (killer.kind === 'player') this.autoPause(killer, 'kill', m.def.name);
    // Cendre partagée à parts égales entre ceux qui l'ont combattu et sont encore debout (shared/cendre.js).
    const near = [...(m.foes ?? [])].map((id) => this.players.get(id)).filter((p) => p && !p.dead);
    if (killer.kind === 'player' && !killer.dead && !near.includes(killer)) near.push(killer);
    m.foes?.clear();
    // Un Levé relevé par son sergent (Rassemblement) ne rend pas sa cendre une seconde fois.
    const share = m.sansCendre ? 0 : partDeCendre(cendreDuMonstre(m.def, this.rng), near.length);
    for (const p of near) this.gainCendre(p, share);
    this.quests.onKill(near, m.type);
    if (m.def.boss) this.bossDown(killer, m, near);
    // Butin. Un objet de quête ([objet, chance, { quest, step }]) ne tombe que si un de ses combattants en a besoin.
    const items = {};
    for (const [item, chance, rule] of m.def.drops) {
      if (rule && (!this.quests.wanted(near, rule) || near.some((p) => p.char.inventory[item]))) continue;
      if (this.rng() < chance) items[item] = (items[item] ?? 0) + 1;
    }
    // Dépouille du monstre, toujours laissée sur place (vide, elle n'est qu'un décor) ; on la fouille par la fenêtre de transfert.
    this.dropLoot(m.x, m.y, 0, items, `Dépouille : ${m.def.name}`, null, DEATH.corpseLifetime, { monster: m.type, map: m.map });
  }

  // Une attaque de monstre : attack.strikes frappes (le sergent des six en porte deux), chacune avec son jet.
  monsterAttack(m, p) {
    m.cooldown = ACTION_COOLDOWN;
    m.foes?.add(p.id);
    this.enterCombat(p);
    const n = m.def.attack.strikes ?? 1;
    for (let i = 0; i < n && !p.dead && !m.dead; i++) this.monsterStrike(m, p);
  }

  monsterStrike(m, p) {
    const def = m.def;
    const dis = m.sapped; m.sapped = false;
    const res = this.attackRoll(def.attack.bonus, p.stats.ac, { adv: p.prone > 0 || p.paralyzed > 0 || !!p.etats.etourdi, dis });
    const jet = rollText(res, def.attack.bonus, p.stats.ac);
    if (!res.hit) return this.fx(m, p, 'miss', 0, `${def.name} : ${def.attack.name}${dis ? ' (sapé)' : ''} (${jet})`);
    let dmg = roll(def.attack.dice[0] * (res.crit ? 2 : 1), def.attack.dice[1], this.rng) + def.attack.dmgBonus;
    if (p.char.species === 'nain' && def.attack.dmgType === 'poison') dmg = Math.floor(dmg / 2);
    this.fx(m, p, res.crit ? 'crit' : 'hit', dmg, `${def.name} : ${def.attack.name} (${jet})`);
    const para = def.attack.paralyze;
    if (para) {
      const save = d20(this.rng) + mod(p.char.scores[para.save]);
      if (save < para.dc && !p.paralyzed) { p.paralyzed = para.seconds; this.log(p, 'Vous êtes paralysé{e} par les griffes de la goule !', 'bad'); }
    }
    const inf = def.attack.inflict;
    if (inf) {
      const save = d20(this.rng) + mod(p.char.scores[inf.save]);
      if (save < inf.dc && this.inflict(p, inf.cond, inf.seconds, m)) {
        this.log(p, `${inf.text ? `${inf.text} ` : ''}${CONDITIONS[inf.cond].name} (JS ${save} contre DD ${inf.dc}).`, 'bad');
      }
    }
    this.damagePlayer(p, dmg);
  }

  damagePlayer(p, dmg) {
    const before = p.char.hp;
    p.char.hp -= dmg;
    if (p.char.hp <= 0) {
      if (p.char.resources.relentless > 0) {
        p.char.resources.relentless--; p.char.hp = 1;
        this.log(p, 'Endurance implacable : vous refusez de tomber !', 'good');
      } else this.killPlayer(p);
    }
    const seuil = p.stats.hpMax * WOUNDED_RATIO;
    if (!p.dead && before >= seuil && p.char.hp < seuil) this.autoPause(p, 'wounded', `${p.char.hp} PV sur ${p.stats.hpMax}`);
    this.sendSelf(p);
  }

  // Mort (docs/PILIERS.md) : la cendre non dépensée et le sac tombent dans une dépouille ; la cendre d'une dépouille
  // précédente, pas encore reprise, est perdue. Retour à la Veille, qui coûte de la Communion.
  killPlayer(p) {
    const c = p.char;
    p.dead = true; c.hp = 0; p.path = []; p.target = null; p.dir = null; p.etats = {}; p.armeSpirituelle = null;
    c.deaths = (c.deaths ?? 0) + 1;
    // Les objets de quête (ITEMS[id].quest) et la besace restent sur le défunt : on ne perd pas l'histoire en mourant.
    const keep = (id) => !!ITEMS[id]?.quest || enBesace(id);
    const items = DEATH.dropInventory ? Object.fromEntries(Object.entries(c.inventory).filter(([id]) => !keep(id))) : {};
    const cendre = DEATH.dropCendre ? c.cendre : 0;
    if (DEATH.dropInventory) c.inventory = Object.fromEntries(Object.entries(c.inventory).filter(([id]) => keep(id)));
    // L'équipement porté reste sur le défunt (DEATH.dropEquipment = false) ; réglé autrement, il rejoint la dépouille.
    if (DEATH.dropEquipment) {
      for (const e of Object.values(c.equipment ?? {})) if (e?.id) items[e.id] = (items[e.id] ?? 0) + 1;
      c.equipment = {};
      p.stats = deriveStats(c);
    }
    if (DEATH.dropCendre) c.cendre = 0;
    // Mourir avant d'avoir repris sa cendre la perd : celle des dépouilles précédentes se disperse.
    let perdue = 0;
    for (const l of this.loot.values()) {
      if (l.owner !== c.name || !l.corpse || !l.cendre) continue;
      perdue += l.cendre; l.cendre = 0;
      this.refreshContainer(l, this.lootEmpty(l));
    }
    // Dépouille du joueur, toujours laissée (comme celle d'un monstre) : vide, ce n'est qu'un décor.
    this.dropLoot(p.x, p.y, cendre, items, `Dépouille de ${c.name}`, c.name, DEATH.corpseLifetime, { cls: c.cls, map: this.mapOf(p) });
    this.log(p, `Vous êtes mort{e}. ${cendre ? `Vos ${cendres(cendre)} et votre sac gisent` : 'Votre sac gît'} là où vous êtes tombé{e}. Reprenez-les avant de mourir encore, ou ce que garde la cendre sera oublié une seconde fois.`, 'bad');
    if (perdue) this.log(p, `La cendre que vous n’aviez pas reprise a refroidi : ${cendres(perdue)}, oubliées une seconde fois.`, 'bad');
    this.broadcastChat(null, `☠ ${c.name} a péri (${this.worldOf(p).regionName(p.x, p.y)}).`);
    for (const m of this.monsters.values()) if (m.target === p.id) m.target = null;
    this.after(4, () => {
      if (!this.players.has(p.id)) return;
      p.dead = false;
      // On se relève toujours à la Veille, dans le monde ouvert, quelle que soit la carte où l'on est tombé.
      const ailleurs = this.mapOf(p) !== MAIN_MAP;
      p.map = MAIN_MAP; p.x = this.world.respawn.x; p.y = this.world.respawn.y;
      if (ailleurs) p.send({ t: 'map', map: MAIN_MAP, name: this.world.name, area: this.areaOf(p) });
      c.hp = Math.max(1, Math.floor(p.stats.hpMax * DEATH.respawnHpRatio));
      p.prone = 0; p.paralyzed = 0;
      this.log(p, 'Vous rouvrez les yeux sur les dalles froides de l’église de Cendrefort.', 'system');
      // Revenir coûte : on remonte par la flamme, et l'on en garde le goût (shared/communion.js).
      this.log(p, 'Vous avez de la cendre grise plein la bouche. Quelqu’un, quelque part, vous pleure encore.', 'story');
      this.addCommunion(p, COMMUNION.mort);
      this.sendSelf(p);
      this.persist(p);
    });
    this.persist(p);
  }

  // Cendre gagnée (monstre, quête) : elle s'accumule, et ne fait monter de niveau qu'une fois consacrée à la Veille.
  gainCendre(p, amount) {
    if (!(amount > 0)) return;
    const c = p.char;
    const cout = coutNiveau(c.level);
    const avant = c.cendre;
    c.cendre += amount;
    this.log(p, `+${cendres(amount)}`, 'xp');
    if (cout && avant < cout && c.cendre >= cout) this.log(p, `La cendre que vous portez est tiède : assez pour vous souvenir (niveau ${c.level + 1}). Consacrez-la sous la flamme de la Veille.`, 'level');
    this.sendSelf(p);
  }

  // « Consacrer la cendre » à l'autel de la Veille : le prix d'un niveau (table d'XP du SRD), puis la montée habituelle
  // (PV, ressources, choix en attente dans la fenêtre de niveau : shared/niveaux.js).
  consacrer(p) {
    const c = p.char;
    if (!this.nearTemple(p)) return this.log(p, 'La cendre se consacre à l’autel de la Veille, dans l’église de Cendrefort.', 'warn');
    if (p.inCombatFor > 0) return this.log(p, 'Pas en plein combat.', 'warn');
    const cout = coutNiveau(c.level);
    if (!cout || c.level >= MAX_LEVEL) return this.log(p, 'La flamme ne prend plus rien : vous êtes au plus haut niveau.', 'warn');
    if (c.cendre < cout) return this.log(p, `Il vous faut ${cendres(cout)} pour le niveau ${c.level + 1} (vous en avez ${c.cendre}).`, 'warn');
    c.cendre -= cout;
    c.level += 1;
    p.stats = deriveStats(c);
    c.hp = p.stats.hpMax;
    c.resources = { ...maxResources(c), relentless: c.resources.relentless, inspiration: c.resources.inspiration };
    // Monter de niveau, c'est se souvenir (docs/narration/bible.md, section 4) : la première fois, la phrase de la bible.
    this.log(p, `Vous brûlez ${cendres(cout)} sous la Veille. La flamme se couche, puis se redresse. ${c.level === 2 ? 'Le nom revient en premier. Le reste revient après.' : 'Quelque chose vous revient.'}`, 'story');
    this.log(p, `Niveau ${c.level} atteint ! PV max : ${p.stats.hpMax}. Touchez l’étoile du portrait pour vos choix.`, 'level');
    this.broadcastChat(null, `${c.name} atteint le niveau ${c.level}.`);
    this.persist(p);
    this.sendSelf(p);
  }

  // ---------------------------------------------------------------- montée de niveau (shared/niveaux.js)
  // Le client envoie { t: 'levelUp', level, choice } pour le premier niveau en attente ; tout le reste est refusé.
  levelUp(p, msg) {
    const c = p.char;
    const level = Number(msg.level);
    const v = validateLevelChoice(c, level, msg.choice);
    if (!v.ok) {
      p.send({ t: 'levelRefused', level: pendingLevel(c), error: v.error });
      return this.log(p, `Choix refusé : ${v.error}`, 'warn');
    }
    const hpMaxBefore = p.stats.hpMax;
    applyLevelChoice(c, level, v.clean);
    p.stats = deriveStats(c);
    c.hp = Math.min(p.stats.hpMax, c.hp + Math.max(0, p.stats.hpMax - hpMaxBefore)); // Endurci, Robuste : PV gagnés tout de suite
    const left = pendingCount(c);
    this.log(p, `Progression, niveau ${level} : ${choiceLabel(c, v.clean)}.${left ? ` Encore ${left} niveau${left > 1 ? 'x' : ''} à valider.` : ''}`, 'good');
    this.persist(p);
    this.sendSelf(p);
  }

  // ---------------------------------------------------------------- capacités
  useAbility(p, key, targetId, point = null) {
    if (p.paralyzed > 0) return this.log(p, 'Vous êtes paralysé{e}.', 'warn');
    if (p.etats.etourdi) return this.log(p, 'Vous êtes étourdi{e}.', 'warn');
    if (p.etats.peur && !['9', 'fiole', 'potion'].includes(key)) return this.log(p, 'La peur vous tient : vous ne pensez qu’à fuir.', 'warn');
    let id;
    const own = Object.values(CLASSES[p.char.cls].abilities);
    if (key === '9' || key === 'fiole') id = 'fiole';
    else if (key === 'potion') id = 'potion'; // potion de soins trouvée (butin rare) : bue depuis le sac
    // Barre de raccourcis configurable : l'action est désignée par son identifiant (y compris celles d'un objet du sac).
    else if (own.includes(key) || key === 'arme' || this.hasItemAbility(p, key)) id = key;
    else id = CLASSES[p.char.cls].abilities[key];
    if (id === 'arme' && tirEnMain(p.char)) id = tirEnMain(p.char); // l'arc en main : « Attaque » tire
    if (!id || !ABILITY_DEFS[id]) return;
    const ab = { id, ...ABILITY_DEFS[id] };
    if (abilityLocked(p.char, id)) return this.log(p, `${ab.name} : il faut être niveau ${ab.minLevel}.`, 'warn');
    if (id === 'arme') {
      const m = this.monsters.get(targetId ?? p.target);
      if (!m || m.dead || this.spaceOf(m) !== this.spaceOf(p)) return this.log(p, 'Aucune cible.', 'warn');
      if (dist(p, m) > p.stats.weapon.range) return this.log(p, 'Trop loin pour frapper.', 'warn');
      if (p.cooldown > 0) return;
      return this.performAttack(p, m, { ...ab, kind: 'weapon' });
    }
    // Tir à l'arc ou à l'arbalète : sans contact, jusqu'à la longue portée ; le tir continue ensuite contre la même cible.
    if (ab.kind === 'weapon' && ab.weapon) {
      ab.weapon = shotWeapon(p.char, id);
      if (!ab.weapon) return this.log(p, 'Équipez d’abord une arme à distance de ce genre (emplacement « arme à distance »).', 'warn');
      const m = this.monsters.get(targetId ?? p.target);
      if (!m || m.dead || this.spaceOf(m) !== this.spaceOf(p)) return this.log(p, 'Aucune cible : touchez d’abord un ennemi.', 'warn');
      if (this.worldOf(p).inSafeZone(p.x, p.y)) return this.log(p, 'Les armes restent au fourreau dans l’enceinte de Cendrefort.', 'warn');
      const w = weaponStats(p.char, ab.weapon).weapon;
      if (dist(p, m) > (w.long ?? w.range)) return this.log(p, 'Cible hors de portée.', 'warn');
      p.target = m.id; p.stance = id; p.path = []; p.pendingPickup = null; p.pendingDoor = null;
      if (p.cooldown > 0) return;
      return this.performAttack(p, m, ab);
    }
    const r = p.char.resources;
    // Coût.
    const payCost = () => {
      if (ab.cost === 'slot') {
        if (ab.freeFeat && BACKGROUNDS[p.char.background].feat === ab.freeFeat && r.freeSpell > 0) { r.freeSpell--; p.incante = INCANTATION; return true; }
        const n = ab.slotCost ?? 1;
        if (r.slots >= n) { r.slots -= n; p.incante = INCANTATION; return true; }
        if (n > 1 && r.slots > 0) { this.log(p, `${ab.name} demande ${n} emplacements de sort.`, 'warn'); return false; }
        this.log(p, 'Plus d’emplacement de sort. Dormez sous la flamme de la Veille.', 'warn'); return false;
      }
      if (ab.cost === 'fioles') {
        if (r.fioles > 0) { r.fioles--; return true; }
        this.log(p, 'Vos fioles sont vides. Elles se remplissent à la Veille, sous la flamme.', 'warn'); return false;
      }
      if (ab.cost) {
        if (r[ab.cost] > 0) { r[ab.cost]--; return true; }
        this.log(p, `${ab.name} n’est pas disponible (repos nécessaire).`, 'warn'); return false;
      }
      return true;
    };
    if (ab.kind === 'potion') {
      if (!p.char.inventory.potion_soins) return this.log(p, 'Plus de potion de soins.', 'warn');
      p.char.inventory.potion_soins--;
      if (!p.char.inventory.potion_soins) delete p.char.inventory.potion_soins;
      this.heal(p, p, roll(ab.dice[0], ab.dice[1], this.rng) + ab.bonus, ab.name);
      return this.addCommunion(p, COMMUNION.potion_soins);
    }
    // Fiole de cendre : une gorgée soigne et coûte un peu de Communion (shared/communion.js).
    if (ab.kind === 'fiole') {
      if (p.char.hp >= p.stats.hpMax) return this.log(p, 'Vous n’êtes pas blessé{e} : la fiole reste bouchée.', 'warn');
      if (!payCost()) return;
      this.heal(p, p, roll(ab.dice[0], ab.dice[1], this.rng) + ab.bonus, `${ab.name} (encore ${r.fioles})`);
      return this.addCommunion(p, COMMUNION.gorgee);
    }
    if (ab.kind === 'self_heal') {
      if (!payCost()) return;
      this.heal(p, p, roll(ab.dice[0], ab.dice[1], this.rng) + p.char.level, ab.name);
      return this.autoPause(p, 'ability', ab.name);
    }
    if (ab.kind === 'surge') {
      if (!payCost()) return;
      p.surge = 2; p.cooldown = 0;
      return this.log(p, 'Fougue ! Vos deux prochaines attaques partent sans délai.', 'good');
    }
    if (p.cooldown > 0) return;
    if (ab.kind === 'heal') {
      const ally = (targetId && this.players.get(targetId)) || p;
      if (ally.dead || this.spaceOf(ally) !== this.spaceOf(p)) return;
      if (dist(p, ally) > ab.range) return this.log(p, 'Trop loin : approchez-vous pour toucher votre allié.', 'warn');
      if (!payCost()) return;
      p.cooldown = this.actionCooldown(p);
      // Domaine de la Vie (sous-classe du clerc, niveau 3) : Disciple de la Vie, 2 + niveau du sort de plus.
      const life = p.stats.subclass === 'vie' ? 3 : 0;
      this.heal(p, ally, roll(ab.dice[0], ab.dice[1], this.rng) + mod(p.char.scores.sag) + life, life ? `${ab.name} (Disciple de la Vie)` : ab.name);
      return this.autoPause(p, 'ability', ab.name);
    }
    if (ab.kind === 'spirit') {
      if (this.worldOf(p).inSafeZone(p.x, p.y)) return this.log(p, 'Les armes restent au fourreau dans l’enceinte de Cendrefort.', 'warn');
      if (!payCost()) return;
      p.cooldown = this.actionCooldown(p);
      p.armeSpirituelle = { until: this.time + ab.duree, next: this.time }; // elle peut frapper aussitôt
      this.log(p, 'Une arme spectrale se dresse à vos côtés.', 'good');
      return this.autoPause(p, 'ability', ab.name);
    }
    if (ab.kind === 'area') return this.castArea(p, ab, point, payCost);
    // Sorts offensifs.
    const m = this.monsters.get(targetId ?? p.target);
    if (!m || m.dead || this.spaceOf(m) !== this.spaceOf(p)) return this.log(p, 'Aucune cible.', 'warn');
    if (this.worldOf(p).inSafeZone(p.x, p.y)) return;
    if (dist(p, m) > ab.range + (p.stats.spellRange ?? 0)) return this.log(p, 'Cible hors de portée.', 'warn');
    if (!payCost()) return;
    p.target = m.id;
    this.performAttack(p, m, ab);
    this.autoPause(p, 'ability', ab.name);
  }

  // Monstres dans la zone d'un sort : cône depuis le lanceur vers le point visé, ou cercle centré sur le point visé.
  // Une créature compte si son centre est dans la forme, avec une demi-case de marge (sa taille).
  monstersInArea(p, ab, point) {
    const area = this.spaceOf(p);
    const out = [];
    const dx = point.x - p.x, dy = point.y - p.y;
    const aim = Math.atan2(dy, dx);
    for (const m of this.monsters.values()) {
      if (m.dead || this.spaceOf(m) !== area) continue;
      if (ab.shape === 'circle') {
        if (dist(m, point) <= ab.size + 0.4) out.push(m);
        continue;
      }
      const d = dist(p, m);
      if (d > ab.size + 0.4) continue;
      let da = Math.abs(Math.atan2(m.y - p.y, m.x - p.x) - aim);
      if (da > Math.PI) da = 2 * Math.PI - da;
      // Tout contre le lanceur, la marge de la créature suffit à la mettre dans le cône.
      if (d <= 0.6 || da <= CONE_HALF_ANGLE + Math.asin(Math.min(1, 0.4 / d))) out.push(m);
    }
    return out;
  }

  // Sort de zone (Mains brûlantes, Fracassement) : un seul jet de dégâts, chaque monstre touché fait son jet
  // de sauvegarde contre le DD du lanceur, moitié des dégâts s'il le réussit (SRD 5.2.1).
  castArea(p, ab, point, payCost) {
    if (!point) return this.log(p, 'Choisissez où lancer le sort.', 'warn');
    if (this.worldOf(p).inSafeZone(p.x, p.y)) return this.log(p, 'Pas de sort de guerre dans l’enceinte de Cendrefort.', 'warn');
    if (p.cooldown > 0) return;
    if (ab.shape === 'cone') {
      // Le cône part du lanceur : seul compte la direction du point visé.
      const d = dist(p, point);
      if (d < 1e-3) return this.log(p, 'Choisissez une direction.', 'warn');
      point = { x: p.x + ((point.x - p.x) / d) * ab.size, y: p.y + ((point.y - p.y) / d) * ab.size };
    } else if (dist(p, point) > ab.range) return this.log(p, 'Trop loin : rapprochez le point visé.', 'warn');
    if (!payCost()) return;
    this.enterCombat(p);
    p.cooldown = this.actionCooldown(p);
    p.path = []; p.dir = null;
    // Effet visuel pour tous ceux qui voient la scène.
    const msg = { t: 'zone', src: p.id, shape: ab.shape, fx: ab.fx, size: ab.size, x: +p.x.toFixed(2), y: +p.y.toFixed(2), tx: +point.x.toFixed(2), ty: +point.y.toFixed(2) };
    const here = this.spaceOf(p);
    for (const q of this.players.values()) if (dist(q, p) < 25 && this.spaceOf(q) === here) q.send(msg);
    const hit = this.monstersInArea(p, ab, point);
    if (!hit.length) this.log(p, `${ab.name} : personne dans la zone.`, 'info');
    const full = roll(ab.dice[0], ab.dice[1], this.rng);
    const dc = p.stats.spellDC;
    for (const m of hit) {
      const save = d20(this.rng) + mod(m.def.saves?.[ab.save] ?? 10);
      const ok = save >= dc;
      const dmg = ok ? Math.floor(full / 2) : full;
      this.damageMonster(p, m, dmg, ab.dmgType, false, `${ab.name} (JS ${save} contre DD ${dc} : ${ok ? 'réussi, moitié' : 'raté'})`, { aoe: true });
    }
    this.autoPause(p, 'ability', ab.name);
    return hit;
  }

  heal(src, dst, amount, label) {
    const before = dst.char.hp;
    dst.char.hp = Math.min(dst.stats.hpMax, dst.char.hp + amount);
    this.fx(src, dst, 'heal', dst.char.hp - before, label);
    this.sendSelf(src);
    if (dst !== src) this.sendSelf(dst);
  }

  // Objets utilisables (USABLES dans shared/rules.js), consommés à l’usage ; chacun suit la règle des morts.
  // Clochette : la sonnerie fige les squelettes alentour. Sel : les morts proches s’agenouillent. Pain bénit : jeté à
  // terre, il attire les goules et les Levés. Chandelle : allumée, elle éloigne les morts et éclaire la nuit. Pierre à
  // aiguiser : +1 aux dégâts des armes pour un combat.
  useItem(p, item) {
    const use = USABLES[item];
    if (!use || !(p.char.inventory[item] > 0)) return;
    // Ce qui ne servirait à rien n’est pas gâché.
    if (use.kind === 'chandelle' && p.etats.chandelle) return this.log(p, 'Une chandelle brûle déjà. Gardez celle-ci pour plus tard.', 'warn');
    if (use.kind === 'affutage') {
      if (p.etats.affute) return this.log(p, 'Votre lame est déjà affûtée.', 'warn');
      if (mainWeaponId(p.char) === 'mains_nues' && !rangedWeaponId(p.char)) return this.log(p, 'Il vous faut une arme en main pour l’aiguiser.', 'warn');
    }
    const inv = p.char.inventory;
    if (--inv[item] <= 0) delete inv[item];
    const near = use.radius ? [...this.monsters.values()].filter((m) => !m.dead && usableAffects(use, m.def, m.type) && dist(m, p) <= use.radius && this.spaceOf(m) === this.spaceOf(p)) : [];
    if (use.kind === 'sel') {
      // Les morts s’agenouillent pour compter les grains : à terre, ils n’agissent plus et l’on frappe avec l’avantage.
      for (const m of near) { m.prone = Math.max(m.prone, use.seconds); m.path = []; }
      this.log(p, near.length
        ? `Vous jetez le sel en cercle autour de vous. ${near.length > 1 ? 'Les morts tombent à genoux et se mettent' : 'Le mort tombe à genoux et se met'} à compter les grains, un à un.`
        : 'Vous jetez le sel en cercle autour de vous. Les grains se perdent dans la cendre ; aucun mort n’est là pour les compter.', near.length ? 'good' : 'system');
    } else if (use.kind === 'chandelle') {
      this.inflict(p, 'chandelle', use.seconds, p);
      this.log(p, `Vous allumez la chandelle. Elle fume plus qu’elle n’éclaire, mais les morts voient qu’il y a quelqu’un (${Math.round(use.seconds / 60)} min).`, 'good');
    } else if (use.kind === 'affutage') {
      this.inflict(p, 'affute', 1e6, p); // jusqu’à la fin du combat (tickPlayer)
      this.log(p, `Vous passez la pierre sur le fil, sept fois. +${use.degats} aux dégâts de vos armes ${p.inCombatFor > 0 ? 'jusqu’à la fin de ce combat' : 'pour le prochain combat'}. La pierre s’effrite.`, 'good');
    } else if (use.kind === 'sonnerie') {
      for (const m of near) this.inflict(m, 'etourdi', use.seconds, p);
      this.log(p, near.length
        ? `Vous sonnez la clochette. ${near.length > 1 ? 'Les squelettes s’arrêtent net' : 'Le squelette s’arrête net'}, la mâchoire entrouverte, comme pour compter. La clochette se fend.`
        : 'Vous sonnez la clochette. Le son s’en va dans la brume, et personne ne s’arrête pour l’écouter. Elle se fend.', near.length ? 'good' : 'system');
    } else if (use.kind === 'appat') {
      // Le pain tombe à deux pas devant soi (côté goule s'il y en a une).
      const g = near[0];
      const d = g ? dist(p, g) || 1 : 1;
      const cell = nearestWalkable(this.pw(p), g ? p.x + ((g.x - p.x) / d) * 2 : p.x + 1.5, g ? p.y + ((g.y - p.y) / d) * 2 : p.y, 2);
      const at = cell ? { x: cell.x + 0.5, y: cell.y + 0.5 } : { x: p.x, y: p.y };
      for (const m of near) { m.lure = { x: at.x, y: at.y, t: use.seconds }; m.target = null; m.path = []; }
      this.log(p, near.length
        ? `Vous jetez le pain bénit. ${near.some((m) => m.type === 'goule') ? 'La goule se détourne de vous et rampe vers lui, les mains d’abord.' : `${near.length > 1 ? 'Les Levés se détournent' : 'Le Levé se détourne'} de vous et ${near.length > 1 ? 'vont' : 'va'} vers lui, la bouche ouverte.`}`
        : 'Vous jetez le pain bénit dans la cendre. Rien ne vient le prendre.', near.length ? 'good' : 'system');
    }
    this.sendSelf(p);
  }

  // Plus de repos court (docs/PILIERS.md) : hors combat, on ne récupère aucun PV. Seule la Fougue du guerrier revient,
  // le temps de reprendre son souffle ; le Second souffle soigne, il attend la Veille.
  shortRest(p) {
    const c = p.char, max = maxResources(c);
    if (c.resources.actionSurge >= max.actionSurge) return;
    c.resources.actionSurge = max.actionSurge;
    this.log(p, 'Vous reprenez votre souffle : la Fougue est de nouveau prête.', 'system');
    this.sendSelf(p);
  }

  // La Veille, seul lieu de repos (docs/PILIERS.md) : on dort sous la flamme, près de l'autel de l'église. Soins
  // complets, fioles remplies, sorts et capacités rechargés ; les morts de la vallée se relèvent (wakeTheDead).
  longRest(p) {
    if (!this.nearTemple(p)) return this.log(p, 'On ne dort que sous la flamme de la Veille, près de l’autel de l’église.', 'warn');
    if (p.inCombatFor > 0) return this.log(p, 'Impossible de se reposer en plein combat.', 'warn');
    p.etats = {};
    p.char.hp = p.stats.hpMax;
    p.char.resources = maxResources(p.char);
    this.log(p, `Repos à la Veille : PV, sorts et capacités restaurés, fioles remplies (${p.char.resources.fioles}). Mère Aldegonde veille sur votre sommeil.`, 'good');
    this.wakeTheDead(p);
    // La foi corrompt : sous la flamme, on dort dans sa cendre (shared/communion.js).
    this.log(p, 'Au réveil, vous avez sur la langue le goût de la flamme. Vous avez prié en dormant, sans savoir qui.', 'story');
    this.addCommunion(p, COMMUNION.veille);
    this.sendSelf(p);
    this.persist(p);
    return true;
  }

  // Le sommeil des Rendus (docs/narration/pitch-introduction.md) : un Rendu ne dort pas, il se recouche ; le temps
  // de son sommeil, la cloche fêlée le compte parmi ses morts et appelle tous les siens. À chaque repos long, comme
  // aux feux de camp de Dark Souls, les monstres tués se relèvent, et ceux qui ne se battent pas reviennent à leur
  // place, soignés. (La réapparition au septième jour reste pour qui ne dort jamais.)
  wakeTheDead(sleeper) {
    (sleeper.char.flags ??= {}).a_dormi = true; // Hugues et Aldegonde en parlent ensuite (shared/lore.js)
    let risen = 0;
    for (const m of [...this.monsters.values()]) {
      if (m.dead) { this.monsters.delete(m.id); this.spawnMonster(m.spawn, m.map); if (!m.dormant) risen++; continue; }
      const busy = m.target && this.players.get(m.target)?.inCombatFor > 0; // en ligne : on n'interrompt pas le combat d'un autre
      if (busy) continue;
      if (m.def.boss) this.resetSquad(m); // ses hommes se recouchent dans leurs linceuls
      m.hp = m.hpMax; m.x = m.home.x; m.y = m.home.y; m.path = []; m.target = null;
      m.prone = 0; m.sapped = false; m.fortitudeUsed = false;
      m.etats = {}; m.fled = false; m.lure = null; m.dreaded.clear();
    }
    // Les tas posés au sol ne passent pas la nuit : la cendre les recouvre (dropOnGround).
    for (const l of [...this.loot.values()]) if (l.tas) { this.refreshContainer(l, true); this.loot.delete(l.id); }
    this.log(sleeper, risen
      ? 'Pendant votre sommeil, la cendre est tombée plus épaisse. Au réveil, on entend marcher hors les murs : ce que vous aviez couché s’est relevé.'
      : 'Pendant votre sommeil, la cendre est tombée plus épaisse. Hors les murs, quelque chose a changé de place.', 'story');
    if (this.players.size > 1) this.broadcastChat(null, `${sleeper.char.name} s’est recouché. Dans toute la vallée, les morts se relèvent.`);
    return risen;
  }

  // ---------------------------------------------------------------- commandes de MJ
  command(p, text) {
    const [cmd, ...args] = text.slice(1).trim().split(/\s+/);
    const c = (cmd ?? '').toLowerCase();
    const sansAccents = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const aide = () => {
      this.log(p, 'Déplacement : clic, ou ZQSD (WASD en QWERTY) et les flèches ; deux touches pour les diagonales.', 'system');
      this.log(p, 'Pause tactique : barre d’Espace ou bouton « Pause » (ou /pause). Les ordres donnés pendant la pause (déplacement, cible, capacité) sont exécutés à la reprise. Pauses automatiques (désactivées par défaut) : menu, bouton « Pauses ».', 'system');
      if (!this.solo) this.log(p, `En ligne, la pause fige toute la partie. Droits actuels : ${this.pause.rights === 'hote' ? 'hôte et MJ seulement' : 'tous les joueurs'}.`, 'system');
      this.log(p, 'Commandes : /date, /pause. MJ : /meteo <clair|couvert|brume|pluie|orage|cendres> [0-100], /saison <printemps|ete|automne|hiver>, /heure <0-23>, /pause-droits <hote|tous>.', 'system');
    };
    if (c === 'date') {
      const k = this.calendar();
      return this.log(p, `${ordinal(k.day)} jour de la ${k.lune} (${k.seasonName}), an ${k.year} après le Glas, ${Math.floor(k.hour)} h. Temps : ${this.weather.snapshot().name}.`, 'system');
    }
    if (c === 'aide' || c === 'help') return aide();
    if (c === 'pause') return this.setPause(p, !this.pause.paused);
    if (!this.isGM(p)) return this.log(p, 'Seul un MJ peut changer le temps et les saisons.', 'warn');
    if (c === 'meteo') {
      const type = sansAccents(args[0] ?? '');
      if (!WEATHERS[type] || DISABLED_WEATHERS.has(type)) return aide();
      const k = Math.max(0, Math.min(100, Number(args[1] ?? 100))) / 100;
      Object.assign(this.weather, { type, intensity: k, target: k, pending: null, next: 6 * 3600 });
      return this.broadcastChat(null, `Le MJ change le temps : ${WEATHERS[type].name}${k < 1 ? ` (${Math.round(k * 100)} %)` : ''}.`);
    }
    if (c === 'saison') {
      const id = sansAccents(args[0] ?? '');
      const i = SEASONS.findIndex((s) => s.id === id);
      if (i < 0) return aide();
      const k = this.calendar();
      const yearStart = k.totalDays - k.dayOfYear;
      this.clock = (yearStart + i * DAYS_PER_SEASON + (k.day - 1)) * DAY + k.hour * 3600;
      return this.broadcastChat(null, `Le MJ fait tourner les saisons : nous voici en ${SEASONS[i].name} (${SEASONS[i].lune}).`);
    }
    if (c === 'pause-droits') {
      const r = sansAccents(args[0] ?? '');
      if (!PAUSE_RIGHTS.includes(r)) return this.log(p, `Droits de pause : ${this.pause.rights}. Usage : /pause-droits <hote|tous>.`, 'system');
      this.pause.rights = r;
      return this.broadcastChat(null, r === 'hote' ? 'Le MJ réserve la pause à l’hôte et aux MJ.' : 'Le MJ ouvre la pause à tous les joueurs.');
    }
    // Mise au point : /carte <id> mène le MJ au point d'arrivée d'une carte (la carte d'essai, shared/map.js).
    // Volontairement absente de l'aide.
    if (c === 'carte') {
      const id = sansAccents(args[0] ?? '');
      if (!MAPS[id]) return this.log(p, `Cartes : ${Object.keys(MAPS).join(', ')}. Usage : /carte <id>.`, 'system');
      const w = this.loadMap(id).world;
      this.changeMap(p, id, w.respawn.x, w.respawn.y);
      return this.log(p, `Vous voici : ${w.name}.`, 'system');
    }
    // Playtest de la crypte du Glas (carte grise) : seulement si la partie en a ouvert l'accès (?crypte, ?debug).
    // /crypte : le MJ descend au narthex ; s'il est sous le niveau 3, son personnage devient un personnage de test
    // de niveau 3 (choix par défaut, PV, fioles et sorts pleins). Absente de l'aide.
    if (c === 'crypte') {
      if (!this.acces.has('crypte')) return this.log(p, 'La crypte du Glas est fermée dans cette partie (ajoutez ?crypte à l’adresse).', 'warn');
      if (p.char.level < 3) this.personnageDeTest(p, 3);
      const w = this.loadMap('crypte').world;
      this.changeMap(p, 'crypte', w.respawn.x, w.respawn.y);
      return this.log(p, `Vous voici : ${w.name} (playtest, niveau ${p.char.level}).`, 'system');
    }
    if (c === 'heure') {
      const h = Number(args[0]);
      if (!Number.isFinite(h) || h < 0 || h >= 24) return aide();
      this.clock = Math.floor(this.clock / DAY) * DAY + h * 3600;
      return this.broadcastChat(null, `Le MJ avance le temps : il est ${Math.floor(h)} h.`);
    }
    aide();
  }

  // Personnage de test (playtest) : monté au niveau `level` avec les choix par défaut (Endurci, la sous-classe de sa
  // classe), PV, fioles et sorts pleins. Il garde son sac, son nom et ses drapeaux.
  personnageDeTest(p, level) {
    const c = p.char;
    c.level = level;
    c.levelUps ??= {};
    for (let l = 2; l <= level; l++) {
      if (c.levelUps[l]) continue;
      const kind = choiceKind(l);
      c.levelUps[l] = kind === 'talent' ? { talent: 'endurci' } : kind === 'subclass' ? { subclass: subclassesFor(c.cls)[0] } : {};
    }
    p.stats = deriveStats(c);
    c.hp = p.stats.hpMax;
    c.resources = { ...maxResources(c), relentless: c.resources?.relentless ?? 0, inspiration: c.resources?.inspiration ?? 0 };
    this.log(p, `Personnage de test : niveau ${level}, ${p.stats.hpMax} PV, ${c.resources.fioles} fioles. Cette sauvegarde est modifiée.`, 'warn');
    this.sendSelf(p);
  }

  // ---------------------------------------------------------------- écrits
  discover(p, id, title, text, flag) {
    const c = p.char;
    c.notes ??= []; c.flags ??= {};
    const isNew = !c.notes.includes(id);
    if (isNew) c.notes.push(id);
    const fragment = flag && FRAGMENTS_CLOCHE.includes(flag) && !c.flags[flag];
    // Écrit qui remet un objet à la première lecture (le gisant de la crypte et sa masse).
    const give = flag && !c.flags[flag] ? LORE_OBJECTS.find((o) => o.id === id)?.give : null;
    if (flag) c.flags[flag] = true;
    if (give) { this.giveItem(p, give, 1); this.log(p, `Vous recevez : ${ITEMS[give].name}.`, 'loot'); }
    if (fragment) { // un éclat d'Ossanne : dans le sac, à rapporter à la Veille (server/quests.js, effet « eclat »)
      this.giveItem(p, 'eclat_cloche', 1);
      this.log(p, 'Vous emportez l’éclat d’Ossanne. Rapportez-le à la Veille : Mère Aldegonde saura en tirer une fiole.', 'loot');
    }
    p.send({ t: 'reading', id, title, text: accorder(text, c), isNew });
    if (isNew) this.log(p, `Nouveau fragment : ${title}.`, 'level');
    this.sendSelf(p);
  }

  // ---------------------------------------------------------------- services du bourg (shared/services.js)
  // La dépouille de ce joueur qui garde encore quelque chose (la plus récente), hors celle que Bertil a déjà ramenée.
  depouilleDe(p) {
    let d = null;
    for (const l of this.loot.values()) if (l.corpse && l.owner === p.char.name && !l.monster && !l.chezBertil && !this.lootEmpty(l)) d = l;
    return d;
  }

  // Ce que les dialogues des services ont besoin de savoir (contexte des PNJ, server/quests.js).
  servicesCtx(p) {
    const c = p.char, l = this.depouilleDe(p);
    const r = l ? partageRachat(l.cendre, c.cendre) : null;
    return {
      messeDite: c.messes?.jour === this.calendar().totalDays && (c.messes?.n ?? 0) >= MESSES_PAR_JOUR,
      depouille: !!l, rachatPossible: !!r?.possible, rachat: r ? cendres(r.prix) : '',
    };
  }

  // Messe ou offrande à la Veille : payée en cendre, elle fait redescendre la Communion. kind : 'messe' | 'offrande'.
  messe(p, kind) {
    const c = p.char, s = kind === 'messe' ? MESSE : OFFRANDE;
    const today = this.calendar().totalDays;
    if (kind === 'messe' && c.messes?.jour === today && c.messes.n >= MESSES_PAR_JOUR) return this.log(p, 'Une messe a déjà été dite pour vous aujourd’hui.', 'warn');
    if (c.cendre < s.prix) return this.log(p, `Il vous faut ${cendres(s.prix)} (vous en avez ${c.cendre}).`, 'warn');
    c.cendre -= s.prix;
    if (kind === 'messe') c.messes = { jour: today, n: (c.messes?.jour === today ? c.messes.n : 0) + 1 };
    const avant = communionStage(c), had = c.communion ?? 0;
    c.communion = Math.max(0, had - s.communion);
    this.log(p, `−${cendres(s.prix)}`, 'loot');
    this.log(p, !had ? 'La flamme prend la cendre. Vous n’aviez pas faim ; elle la prend quand même.'
      : communionStage(c) < avant ? 'Quelque chose en vous se tait. La faim desserre les dents, et votre peau reprend un peu de couleur.'
        : 'Quelque chose en vous se tait un peu. La cendre que vous avez bue pèse moins.', 'story');
    this.sendSelf(p);
    this.persist(p);
    return true;
  }

  // Un objet béni à la Veille (shared/services.js, ACHATS_VEILLE), au prix de sa valeur : Aldegonde ne marchande pas.
  acheterVeille(p, id) {
    const c = p.char;
    if (!ACHATS_VEILLE.includes(id)) return false;
    const prix = VALUE[id];
    if (c.cendre < prix) return this.log(p, `Il vous faut ${cendres(prix)} (vous en avez ${c.cendre}).`, 'warn');
    const no = refusAjout(c, id, 1);
    if (no) return this.log(p, no, 'warn');
    c.cendre -= prix;
    ajouter(c, id, 1);
    this.log(p, `Vous recevez : ${ITEMS[id].name} (−${cendres(prix)}).`, 'loot');
    this.sendSelf(p);
    return true;
  }

  // Bertil va chercher la dépouille à la brouette et la couche près des tombes, au cimetière, où elle attend son
  // propriétaire (shared/services.js : le tiers de sa cendre, pris d’abord sur la dépouille, puis dans la bourse).
  rachatDepouille(p) {
    const c = p.char, l = this.depouilleDe(p);
    if (!l) return this.log(p, 'Bertil n’a rien à aller chercher : votre dépouille n’est plus nulle part.', 'warn');
    const r = partageRachat(l.cendre, c.cendre);
    if (!r.possible) return this.log(p, `Bertil veut ${cendres(r.prix)} : vous n’avez pas de quoi.`, 'warn');
    l.cendre -= r.surDepouille;
    c.cendre -= r.enBourse;
    const lieu = this.world.places.cimetiere;
    const cell = nearestWalkable(this.pworld, lieu.x + 1.5, lieu.y + 1.5, 4);
    l.map = MAIN_MAP; // même tombée dans une autre carte, elle revient au cimetière du bourg
    for (const q of this.players.values()) if (q.openLoot === l.id) this.sendContainer(q, null);
    l.x = cell ? cell.x + 0.5 : lieu.x; l.y = cell ? cell.y + 0.5 : lieu.y;
    l.chezBertil = true;
    l.expiresAt = Math.max(l.expiresAt, this.time + DEATH.corpseLifetime);
    l.ownerUntil = l.expiresAt; // Bertil la garde pour vous : personne d’autre n’y touche
    const detail = [r.surDepouille && `${cendres(r.surDepouille)} prises sur la dépouille`, r.enBourse && `${cendres(r.enBourse)} de votre bourse`].filter(Boolean).join(', ');
    this.log(p, `Bertil ramène votre dépouille au cimetière, près des tombes (−${cendres(r.prix)} : ${detail}).`, 'loot');
    this.sendSelf(p);
    this.persist(p);
    return true;
  }

  // ---------------------------------------------------------------- butin
  // Dépouille (d'un joueur : owner ; d'un monstre : opts.monster). Ce qu'elle contient se transfère objet par objet.
  dropLoot(x, y, cendre, items, label, owner, lifetime, opts = {}) {
    const l = { id: `l${nextId++}`, map: opts.map ?? MAIN_MAP, x, y, cendre, items, label, owner, ownerUntil: this.time + DEATH.ownerOnlySeconds, expiresAt: this.time + lifetime, corpse: opts.corpse ?? true, monster: opts.monster ?? null, cls: opts.cls ?? null, tas: !!opts.tas };
    this.loot.set(l.id, l);
    return l;
  }

  // Déposer au sol, depuis le sac : { t: 'drop', item, i? } (i : la pile glissée, sinon tout ce qu'on a de cet objet).
  // Le tas est un butin comme un autre (on l'ouvre et on y prend, en ligne aussi), sans propriétaire ni délai :
  // il disparaît une fois vide, ou à la prochaine Veille (wakeTheDead). Déposer au même endroit remplit le même tas.
  dropOnGround(p, msg) {
    const c = p.char, item = String(msg.item ?? '');
    if (p.dead) return;
    if (p.voyage) return this.log(p, 'On ne pose rien en chemin : arrêtez-vous d’abord.', 'warn');
    const n = c.inventory?.[item] ?? 0;
    if (n <= 0 || !ITEMS[item]) return; // pas dans le sac (un objet porté n'y est pas : il faut d'abord le ranger)
    if (ITEMS[item].quest || enBesace(item)) return this.log(p, `${ITEMS[item].name} : vous préférez le garder.`, 'warn');
    const i = Number.isInteger(msg.i) ? msg.i : -1;
    const pile = c.bag?.items?.[i]?.id === item ? c.bag.items[i].n : n;
    const map = this.mapOf(p), space = this.spaceOf(p);
    let l = [...this.loot.values()].find((t) => t.tas && this.spaceOf(t) === space && dist(t, p) <= TAS_REACH);
    const k = retirer(c, item, pile, i);
    if (!k) return;
    l ??= this.dropLoot(p.x, p.y, 0, {}, 'Tas au sol', null, Infinity, { corpse: false, tas: true, map });
    l.items[item] = (l.items[item] ?? 0) + k;
    this.log(p, `Vous posez au sol : ${k > 1 ? `${k} × ` : ''}${ITEMS[item].name}.`, 'loot');
    this.sendSelf(p);
    this.refreshOpenWindows(p);
    this.refreshContainer(l);
    this.persist(p);
    return l;
  }

  // Sac en grille : la disposition est réparée à chaque envoi de la fiche (shared/inventaire.js). Ce qui ne tient
  // plus dans la grille (récompense de quête dans un sac plein, vieille sauvegarde) est posé à terre, aux pieds du joueur.
  syncBag(p) {
    const reste = ranger(p.char);
    const ids = Object.keys(reste);
    if (!ids.length) return;
    for (const id of ids) {
      p.char.inventory[id] -= reste[id];
      if (p.char.inventory[id] <= 0) delete p.char.inventory[id];
    }
    this.dropAtFeet(p, reste);
  }

  dropAtFeet(p, items) {
    const names = Object.entries(items).map(([id, n]) => `${n > 1 ? `${n} × ` : ''}${ITEMS[id]?.name ?? id}`);
    this.dropLoot(p.x + 0.4, p.y + 0.4, 0, { ...items }, 'Posé à terre', p.char.name, DEATH.corpseLifetime, { corpse: false, map: this.mapOf(p) });
    this.log(p, `Votre sac est plein : ${names.join(', ')} ${names.length > 1 ? 'sont posés' : 'est posé'} à vos pieds.`, 'warn');
  }

  // Objet donné par l'histoire (quête, dialogue) : il ne se perd jamais. S'il ne tient pas dans la grille,
  // il est posé à vos pieds ; le poids, lui, n'empêche rien (on avance seulement plus lentement).
  giveItem(p, id, n) {
    const k = ajouter(p.char, id, n);
    if (k < n) this.dropAtFeet(p, { [id]: n - k });
    return k;
  }

  // Le sac a changé : les fenêtres de fouille et de commerce ouvertes se mettent à jour.
  refreshOpenWindows(p) {
    if (p.openShop) this.sendShop(p, p.openShop);
  }

  lootEmpty(l) { return !l.cendre && !Object.values(l.items).some((n) => n > 0); }

  // Ouvre la fenêtre de transfert (dépouille d'un côté, sac de l'autre) une fois arrivé à côté.
  openLoot(p, l) {
    if (l.owner && l.owner !== p.char.name && this.time < l.ownerUntil) {
      return this.log(p, `Seul ${l.owner} peut fouiller sa dépouille pour l’instant.`, 'warn');
    }
    if (this.lootEmpty(l)) return this.log(p, 'Il n’y a plus rien à prendre.', 'system');
    p.openLoot = l.id;
    this.sendContainer(p, l);
  }

  sendContainer(p, l) {
    if (!l) { p.send({ t: 'container', id: p.openLoot, closed: true }); p.openLoot = null; return; }
    p.send({ t: 'container', id: l.id, label: l.label, cendre: l.cendre, items: Object.fromEntries(Object.entries(l.items).filter(([, n]) => n > 0)) });
  }

  // Ferme la fenêtre de ceux qui fouillent cette dépouille, ou la met à jour.
  refreshContainer(l, closed = false) {
    for (const q of this.players.values()) if (q.openLoot === l.id) this.sendContainer(q, closed ? null : l);
  }

  // Transfert d'inventaire : de la dépouille vers le sac (prendre) ou du sac vers la dépouille (déposer).
  // item : un identifiant d'objet (toute la pile), 'cendre' ou 'tout' (prendre seulement).
  transfer(p, msg, take) {
    const l = this.loot.get(msg.id);
    if (!l || p.openLoot !== l.id) return;
    if (!this.sameMap(l, p) || dist(p, l) > LOOT_REACH) return this.sendContainer(p, null);
    const item = String(msg.item ?? '');
    const c = p.char, moved = [], refus = [];
    if (take) {
      // Le sac en grille et le poids décident : on prend ce qui tient, le reste demeure dans la dépouille.
      // at : la case visée en glissant l'objet vers le sac (sinon, la première place libre).
      const at = item !== 'tout' ? cellOf(msg.at) : null;
      const ids = item === 'tout' ? ['cendre', ...Object.keys(l.items).sort((a, b) => enBesace(b) - enBesace(a))] : [item];
      for (const id of ids) {
        if (id === 'cendre') { // la cendre ne pèse rien : on la reprend toujours en entier
          if (!l.cendre) continue;
          c.cendre += l.cendre; moved.push(cendres(l.cendre)); l.cendre = 0;
          continue;
        }
        const n = l.items[id] ?? 0;
        if (n <= 0) continue;
        const k = combienTient(c, id, n, at);
        if (k) ajouter(c, id, k, at);
        if (k < n) refus.push(refusAjout(c, id) ?? `${ITEMS[id]?.name ?? id} : pas de place pour tout.`);
        if (!k) continue;
        l.items[id] = n - k;
        if (!l.items[id]) delete l.items[id];
        moved.push(`${k > 1 ? `${k} × ` : ''}${ITEMS[id]?.name ?? id}`);
      }
      if (moved.length) this.log(p, `Vous prenez : ${moved.join(', ')}.`, 'loot');
      for (const r of refus) this.log(p, r.charAt(0).toUpperCase() + r.slice(1), 'warn');
    } else {
      const n = c.inventory[item] ?? 0;
      if (n <= 0 || !ITEMS[item]) return;
      if (ITEMS[item].quest) return this.log(p, `${ITEMS[item].name} : vous préférez le garder.`, 'warn');
      // i : la pile déposée (glissée depuis la grille), sinon tout ce qu'on a de cet objet.
      const i = Number.isInteger(msg.i) ? msg.i : -1;
      const pile = c.bag?.items?.[i]?.id === item ? c.bag.items[i].n : n;
      const k = retirer(c, item, pile, i);
      l.items[item] = (l.items[item] ?? 0) + k;
      this.log(p, `Vous déposez : ${k > 1 ? `${k} × ` : ''}${ITEMS[item].name}.`, 'loot');
      l.expiresAt = Math.max(l.expiresAt, this.time + DEATH.corpseLifetime); // ce qu'on y laisse ne disparaît pas aussitôt
    }
    this.sendSelf(p);
    this.refreshContainer(l);
    if (this.lootEmpty(l)) {
      for (const q of this.players.values()) if (q.openLoot === l.id) this.sendContainer(q, null);
      if (!l.corpse) this.loot.delete(l.id); // un tas posé à terre disparaît une fois vide (une dépouille reste)
    }
  }

  // ---------------------------------------------------------------- équipement (shared/equipement.js)
  // { t: 'equip', item, slot?, i? } : l'objet item, pris dans le sac (pile i si donnée), à l'emplacement slot (sinon sa
  // place naturelle). { t: 'unequip', slot, at? } : retour au sac (à la case at si donnée).
  // On n'enfile ni n'ôte une armure en plein combat (le SRD compte des minutes) ; les armes, si.
  equip(p, msg) {
    const c = p.char, id = String(msg.item ?? '');
    const slot = msg.slot != null ? String(msg.slot) : emplacementPour(c, id);
    if (!slot) return this.log(p, `${Object.hasOwn(ITEMS, id) ? leNom(id, true) : 'Cet objet'} ne se porte pas sur soi.`, 'warn');
    if (this.armorLocked(p, slot, id)) return;
    const r = equiper(c, slot, id, Number.isInteger(msg.i) ? msg.i : -1);
    if (!r.ok) { this.refusSac(p, r.raison, { slot, i: Number.isInteger(msg.i) ? msg.i : undefined, id }); return this.sendSelf(p); }
    p.send({ t: 'log', text: accorder(phraseEquipement(slot, id, r.avant, r.ranges), p.char), kind: 'loot', son: 'equiper', item: id });
    this.equipmentChanged(p);
  }

  unequip(p, msg) {
    const c = p.char, slot = String(msg.slot ?? '');
    const id = c.equipment?.[slot]?.id;
    if (!id) return;
    if (this.armorLocked(p, slot, id)) return;
    const r = oter(c, slot, cellOf(msg.at));
    if (!r.ok) { this.refusSac(p, r.raison, { slot }); return this.sendSelf(p); }
    p.send({ t: 'log', text: accorder(phraseEquipement(null, id), p.char), kind: 'loot', son: 'oter', item: id });
    this.equipmentChanged(p);
  }

  // Refus d'un ordre du sac : au journal comme avant, et près du sac (client : secousse + bandeau). cible : { i, id, slot }.
  refusSac(p, raison, cible = {}) {
    this.log(p, raison, 'warn');
    p.send({ t: 'bagRefus', text: raison, ...cible });
  }

  armorLocked(p, slot, id) {
    if (slot !== 'torse' || genre(id) !== 'armure' || p.inCombatFor <= 0) return false;
    this.log(p, 'On n’enfile pas une armure en plein combat : éloignez-vous d’abord.', 'warn');
    return true;
  }

  equipmentChanged(p) {
    p.stats = deriveStats(p.char);
    p.char.hp = Math.min(p.char.hp, p.stats.hpMax);
    if (p.stance && !this.hasItemAbility(p, p.stance)) p.stance = null; // plus d'arc : fin du tir
    this.sendSelf(p);
    this.refreshOpenWindows(p);
  }

  // ---------------------------------------------------------------- commerce et réputation
  // Réputation du bourg (shared/commerce.js) : de 1 à 20. why : raison affichée dans le journal.
  addReputation(p, delta, why = null) {
    const c = p.char;
    const before = reputationOf(c);
    c.reputation = Math.max(REP_MIN, Math.min(REP_MAX, before + delta));
    const d = c.reputation - before;
    if (!d) return;
    const label = reputationLabel(c.reputation).name;
    const was = reputationLabel(before).name;
    this.log(p, `Réputation du bourg : ${d > 0 ? '+' : '−'}${Math.abs(d)}${why ? ` (${why})` : ''}. ${label !== was ? `Vous voilà « ${label} ».` : `${c.reputation} / ${REP_MAX}`}`, d > 0 ? 'level' : 'bad');
    if (p.openShop) this.sendShop(p, p.openShop); // les prix changent
  }

  // Stock d'un marchand, renouvelé selon les jours écoulés depuis la dernière visite.
  shopStock(key) {
    this.shops[key] = restock(SHOPS[key], this.shops[key], this.calendar().totalDays, this.rng); // et ses pièces peu communes
    return this.shops[key].stock;
  }

  // Pourquoi ce joueur ne peut-il pas commercer avec ce marchand maintenant ? (null : il peut)
  shopRefusal(p, key) {
    const shop = SHOPS[key];
    if (!shop) return 'Marchand inconnu.';
    const n = this.npcs.npcs.get(shop.npc);
    if (!n || n.hidden) return `${NPC_NAME(n)} n’est pas là.`;
    if (this.npcs.placeFor(n.def, this.hour()) !== this.world.places[shop.place] || (shop.day && this.isNight())) {
      return `${n.def.name} ne commerce pas à cette heure-ci.`;
    }
    if (dist(n, p) > SHOP_REACH || this.spaceOf(n) !== this.spaceOf(p)) return `Approchez-vous de ${n.def.name}.`;
    if (reputationOf(p.char) <= SHOP_MIN_REP) return `${n.def.name} ne vous vend rien : votre réputation vous précède.`;
    return null;
  }

  openShop(p, key) {
    const why = this.shopRefusal(p, key);
    if (why) return this.log(p, why, 'warn');
    if (p.openLoot) this.sendContainer(p, null);
    p.openShop = key;
    this.sendShop(p, key);
  }

  // Fenêtre de commerce : stock et prix du marchand, prix de rachat de ce que le joueur porte.
  sendShop(p, key) {
    if (!key) { p.send({ t: 'shop', id: p.openShop, closed: true }); p.openShop = null; return; }
    const rep = reputationOf(p.char);
    // Une pièce peu commune ne se montre qu’à qui le marchand estime (shared/commerce.js, RARE_REP_MIN).
    const stock = Object.fromEntries(Object.entries(this.shopStock(key)).filter(([id, n]) => n > 0 && rareVisible(id, rep))
      .map(([id, n]) => [id, { n, price: buyPrice(id, rep) }]));
    const sell = {};
    for (const [id, n] of Object.entries(p.char.inventory)) {
      if (n <= 0) continue;
      const no = sellRefusal(key, id);
      sell[id] = no ? { no } : { price: sellPrice(id, rep) };
    }
    p.send({ t: 'shop', id: key, name: SHOPS[key].name, npc: `n_${SHOPS[key].npc}`, stock, sell, rep, repLabel: reputationLabel(rep).name });
  }

  // Achat ou vente d'une unité, tout vérifié ici : boutique ouverte, distance, horaires, stock, cendre.
  trade(p, msg, buy) {
    const key = String(msg.shop ?? '');
    if (p.openShop !== key) return;
    const why = this.shopRefusal(p, key);
    if (why) { this.log(p, why, 'warn'); return this.sendShop(p, null); }
    const item = String(msg.item ?? '');
    const c = p.char, rep = reputationOf(c), stock = this.shopStock(key);
    const name = ITEMS[item]?.name ?? item;
    if (buy) {
      if (!((stock[item] ?? 0) > 0) || !rareVisible(item, rep)) return this.log(p, `${name} : plus en stock.`, 'warn');
      const price = buyPrice(item, rep);
      if (price == null) return;
      if (c.cendre < price) return this.log(p, `${name} : il vous faut ${cendres(price)} (vous en avez ${c.cendre}).`, 'warn');
      // Le sac doit pouvoir le recevoir (place dans la grille, poids).
      const at = cellOf(msg.at);
      const no = refusAjout(c, item, 1, at);
      if (no) return this.log(p, no, 'warn');
      c.cendre -= price;
      stock[item] -= 1;
      ajouter(c, item, 1, at);
      this.log(p, `Vous achetez : ${name} (−${cendres(price)}).`, 'loot');
    } else {
      if (!((c.inventory[item] ?? 0) > 0)) return;
      const no = sellRefusal(key, item);
      if (no) return this.log(p, no, 'warn');
      const price = sellPrice(item, rep);
      retirer(c, item, 1, Number.isInteger(msg.i) ? msg.i : -1);
      stock[item] = (stock[item] ?? 0) + 1; // ce qu'on lui vend, il le revend
      c.cendre += price;
      this.log(p, `Vous vendez : ${name} (+${cendres(price)}).`, 'loot');
    }
    this.sendSelf(p);
    this.sendShop(p, key);
  }

  // ---------------------------------------------------------------- pause tactique
  // Tout ce qui touche à la pause est regroupé ici ; la boucle n'a que deux points d'entrée :
  // tick() s'arrête net si la partie est figée, et handle() passe d'abord par handlePause().
  initPausePlayer(p) {
    p.autoPause = sanitizeAutoPause(null); // aucune pause automatique tant que le client n'a rien demandé
    p.orders = [];                         // ordres instantanés reçus pendant la pause, rejoués à la reprise
    p.seenEnemies = new Set();             // monstres déjà « en vue » (pause automatique « ennemi en vue »)
  }

  // Minuteries en temps simulé, à la place de setTimeout : elles s'arrêtent avec la partie.
  after(seconds, fn) { this.timers.push({ at: this.time + seconds, fn }); }
  tickTimers() {
    if (!this.timers.length) return;
    const due = this.timers.filter((t) => t.at <= this.time);
    this.timers = this.timers.filter((t) => t.at > this.time);
    for (const t of due) this.safe('minuterie', t.fn);
  }

  // Hôte : un MJ, ou à défaut le joueur connecté depuis le plus longtemps (le premier de la Map).
  isHost(p) { return this.solo || this.isGM(p) || this.players.values().next().value === p; }
  canControlPause(p) { return this.pause.rights === 'tous' || this.isHost(p); }

  // Renvoie true si le message est entièrement traité ici.
  handlePause(p, msg) {
    if (msg.t === 'pause') { this.setPause(p, msg.on === undefined ? !this.pause.paused : !!msg.on); return true; }
    if (msg.t === 'autopause') { p.autoPause = sanitizeAutoPause(msg.prefs); return true; }
    // Sac ouvert ou fermé : en solo seulement, pause automatique (si réglée) et reprise à la fermeture,
    // mais uniquement si c'est la pause du sac qui a figé la partie (une pause manuelle ou autre reste en place).
    if (msg.t === 'bagopen') {
      if (!this.solo || p.kind !== 'player') return true;
      if (msg.open) this.autoPause(p, 'bag');
      else if (this.pause.state?.reason === 'bag') this.setPause(p, false);
      return true;
    }
    // Actions instantanées : pendant la pause, on les note sans les résoudre (pas d'attaque ni de soin gratuits).
    // Déplacements et cibles, eux, ne font que poser une intention que tick() exécutera à la reprise.
    if (this.pause.paused && (msg.t === 'ability' || msg.t === 'rest' || msg.t === 'useItem') && !p.dead) {
      if (p.orders.length >= 4) p.orders.shift();
      p.orders.push({ ...msg });
      this.log(p, 'Ordre noté : il sera exécuté à la reprise.', 'system');
      return true;
    }
    return false;
  }

  setPause(p, on, reason = null, detail = null) {
    if (on === this.pause.paused) return false;
    if (!this.canControlPause(p)) {
      this.log(p, 'Seuls l’hôte et les MJ peuvent mettre la partie en pause ou la relancer.', 'warn');
      return false;
    }
    const name = p.char.name;
    if (on) {
      this.pause.state = { by: name, reason, detail };
      const why = reason ? `${AUTO_PAUSES[reason]}${detail ? ` : ${detail}` : ''}` : null;
      // En solo, le bandeau suffit pour une pause manuelle ; le journal garde la raison des pauses automatiques.
      if (this.solo) { if (why && reason !== 'bag') this.log(p,`Pause automatique (${why}).`, 'system'); }
      else this.broadcastChat(null, why ? `⏸ Pause automatique pour ${name} (${why}).` : `⏸ ${name} met la partie en pause.`);
    } else {
      this.pause.state = null;
      if (!this.solo) this.broadcastChat(null, `▶ ${name} relance la partie.`);
      // Les ordres notés pendant la pause partent maintenant, dans l'ordre où ils ont été donnés.
      for (const q of this.players.values()) {
        const orders = q.orders.splice(0);
        for (const o of orders) this.handle(q, o);
      }
    }
    const msg = { t: 'pause', paused: this.pause.state };
    for (const q of this.players.values()) q.send(msg);
    this.broadcastState();
    return true;
  }

  // Pause automatique choisie par ce joueur ; en ligne, elle fige la partie pour tous (comme BG1).
  autoPause(p, reason, detail = null) {
    if (this.pause.paused || p.kind !== 'player' || !p.autoPause?.[reason] || !this.canControlPause(p)) return;
    this.setPause(p, true, reason, detail);
  }

  // Fin d'un voyage demandé depuis la carte : arrivé, interrompu (autre ordre, chemin perdu) ou ennemi en vue.
  finVoyage(p, fin) {
    if (!p.voyage) return;
    p.voyage = null;
    p.send({ t: 'voyage', fin });
  }

  // Voyage dont le chemin est épuisé : arrivé s'il est au bout, sinon interrompu (porte, mort, attaque…).
  checkVoyages() {
    for (const p of this.players.values()) {
      if (!p.voyage || p.path.length) continue;
      this.finVoyage(p, dist(p, p.voyage) <= 1.5 ? 'arrivee' : 'annule');
    }
  }

  // « Ennemi en vue » : un monstre vivant entre dans le champ de vision du joueur, ou l'engage.
  // En voyage depuis la carte, le personnage s'arrête (la pause automatique, si elle est cochée, fige en plus la partie).
  checkEnemySight() {
    for (const p of this.players.values()) {
      if (p.dead) { p.seenEnemies.clear(); continue; }
      const safe = this.worldOf(p).inSafeZone(p.x, p.y);
      let spotted = null;
      for (const m of this.monsters.values()) {
        const seen = p.seenEnemies.has(m.id);
        if (m.dead || !this.sameMap(m, p)) { if (seen) p.seenEnemies.delete(m.id); continue; }
        const d = dist(p, m);
        if (!seen && (m.target === p.id || (!safe && d <= ENEMY_SIGHT))) { p.seenEnemies.add(m.id); spotted ??= m; }
        else if (seen && d > ENEMY_FORGET && m.target !== p.id) p.seenEnemies.delete(m.id);
      }
      if (spotted && p.voyage) {
        p.path = [];
        this.finVoyage(p, 'ennemi');
        this.log(p, `Vous vous arrêtez en chemin : ${spotted.def.name} en vue.`, 'warn');
      }
      if (spotted) this.autoPause(p, 'enemy', spotted.def.name);
    }
  }

  // ---------------------------------------------------------------- réseau
  // extra : { proj } (flèche, carreau, feu : le client dessine le projectile), { aoe } (pas de traînée vers le lanceur).
  fx(src, dst, kind, amount, label, extra = null) {
    const msg = { t: 'fx', kind, src: src.id, dst: dst.id, amount, label, ...extra };
    const area = this.spaceOf(dst);
    for (const p of this.players.values()) if (dist(p, dst) < 25 && this.spaceOf(p) === area) p.send(msg);
    const text = kind === 'miss' ? `${label} : raté.` : kind === 'heal' ? `${label} : +${amount} PV.` : `${label} : ${amount} dégâts.`;
    // fx : ces lignes vont au journal seulement ; sur téléphone, le chiffre flottant au-dessus de la cible suffit (pas de notification).
    if (src.kind === 'player') this.log(src, text, src === dst && kind !== 'heal' ? 'bad' : kind, true); // poison, saignement : on se blesse « soi-même »
    if (dst.kind === 'player' && dst !== src) this.log(dst, text, kind === 'heal' ? 'heal' : 'bad', true);
  }

  log(p, text, kind = 'info', fx = false) { text = accorder(text, p.char); p.send(fx ? { t: 'log', text, kind, fx } : { t: 'log', text, kind }); }

  broadcastChat(from, text) {
    for (const p of this.players.values()) p.send({ t: 'chat', from, text });
  }

  sendSelf(p) {
    this.syncBag(p);
    p.send({ t: 'self', id: p.id, char: p.char, stats: p.stats, dead: p.dead });
  }

  broadcastState() {
    const players = [...this.players.values()].map((p) => ({ area: this.spaceOf(p),
      id: p.id, name: p.char.name, cls: p.char.cls, species: p.char.species, level: p.char.level,
      x: +p.x.toFixed(2), y: +p.y.toFixed(2), hp: p.char.hp, hpMax: p.stats.hpMax, dead: p.dead,
      prone: p.prone > 0, lying: !!p.lying, paralyzed: p.paralyzed > 0, target: p.target, etats: this.etatsOf(p),
    }));
    const monsters = [...this.monsters.values()].filter((m) => !m.dead).map((m) => ({ area: this.spaceOf(m),
      id: m.id, type: m.type, name: m.def.name, x: +m.x.toFixed(2), y: +m.y.toFixed(2),
      hp: m.hp, hpMax: m.hpMax, prone: m.prone > 0, elite: !!m.def.elite, etats: this.etatsOf(m),
    }));
    const loot = [...this.loot.values()].map((l) => ({ area: this.spaceOf(l),
      id: l.id, x: l.x, y: l.y, label: l.label, corpse: l.corpse, owner: l.owner, monster: l.monster, cls: l.cls, tas: l.tas, empty: this.lootEmpty(l),
      summary: [l.cendre ? cendres(l.cendre) : null, ...Object.entries(l.items).map(([id, n]) => `${n > 1 ? `${n} × ` : ''}${ITEMS[id]?.name ?? id}`)].filter(Boolean).join(', '),
    }));
    const npcs = this.npcs.snapshot();
    const c = this.calendar();
    const cal = { day: c.day, lune: c.lune, season: c.season, seasonName: c.seasonName, year: c.year, period: c.period, sunrise: c.sunrise, sunset: c.sunset };
    const meteo = { ...this.weather.snapshot(), lightning: this.weather.lightning };
    // Chaque joueur ne reçoit que ce qui se trouve dans son espace : sa carte, puis dehors ou l'intérieur où il est.
    const inArea = (list, space) => list.filter((e) => e.area === space).map(({ area: _a, ...e }) => e);
    const npcArea = npcs.map((n) => this.spaceOf(n));
    for (const p of this.players.values()) {
      const space = this.spaceOf(p), map = this.mapOf(p), w = this.worldOf(p);
      p.send({
        t: 'state', time: this.time, hour: +this.hour().toFixed(2), cal, meteo, paused: this.pause.state,
        players: inArea(players, space), monsters: inArea(monsters, space), loot: inArea(loot, space),
        npcs: npcs.filter((n, i) => npcArea[i] === space),
        lore: LORE_OBJECTS.filter((o) => (o.map ?? MAIN_MAP) === map)
          .map((o) => ({ id: o.id, kind: o.kind, x: o.x, y: o.y, title: o.title, read: !!p.char.notes?.includes(o.id) })),
        me: { map, area: this.areaOf(p), acces: [...this.acces], grilles: this.grillesOuvertes(p), cooldown: p.cooldown, inCombat: p.inCombatFor > 0, region: w.regionName(p.x, p.y), safe: w.inSafeZone(p.x, p.y), nearTemple: this.nearTemple(p), canPause: this.canControlPause(p) },
      });
    }
  }

  // Sous la flamme de la Veille : près de l'autel de l'église, dans le monde ouvert.
  nearTemple(p) { return this.mapOf(p) === MAIN_MAP && !!this.world.temple && dist(p, this.world.temple) <= 4; }

  saveAll() {
    for (const p of this.players.values()) this.persist(p);
    // Morts en attente : par identifiant de point d'apparition, avec la carte et sa version (docs/BACKLOG.md, tech-8).
    // Ceux d'une carte pas encore chargée cette fois-ci sont gardés tels quels.
    const respawns = [...this.monsters.values()].filter((m) => m.dead && !m.dormant && m.spawn.id)
      .map((m) => ({ id: m.spawn.id, map: m.map, v: this.worldOf(m).version ?? 1, at: m.respawnAt }))
      .concat(this.pendingRespawns.filter((r) => !this.maps.has(r?.map)));
    this.onSaveWorld({ clock: this.clock, weather: this.weather.save(), respawns, shops: this.shops, rendus: this.rendus });
  }
}

