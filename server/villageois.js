// Habitants anonymes de Cendrefort : un logis, un métier, une journée.
// Lever, travail (étal, four, champ, linge, ronde…), parfois l'auberge le soir, puis retour au logis
// où ils disparaissent derrière leur porte. Les gardes tiennent la ronde jour et nuit, torche en main.
// Les chemins A* sont calculés au compte-gouttes (file d'attente) pour garder un tick serveur léger.
import { findPath, nearestWalkable } from './pathfinding.js';
import { SPRITES, SPRITE_BASE, LOOKS, METIERS, PRENOMS, SALUTS, METEO, SAISONS, PAR_TYPE, RUMEURS, SUJETS, CAUSERIES, PAR_REPUTATION, AUMONE } from '../shared/villageois.js';
import { ALMS_COST, ALMS_MAX_REP, reputationOf } from '../shared/commerce.js';
import { cendres } from '../shared/cendre.js';
import { accorder } from '../shared/grammaire.js';

const PATHS_PER_TICK = 3;     // calculs de chemin au plus par tick
const PATH_NODES = 6000;      // le bourg tient largement dans ce budget
const GREET_RANGE = 3.2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Hachage stable (jour, villageois, sel) -> [0, 1[ : les décisions du jour ne changent pas d'un tick à l'autre.
const roll = (a, b, c = 0) => mulberry32((a * 73856093) ^ (b * 19349663) ^ (c * 83492791))();

export class Villageois {
  // Deux entités se voient et s'entendent seulement si elles sont dans le même espace : la même carte, puis dehors
  // ou le même bâtiment (server/zone.js, spaceOf).
  same(a, b) { return this.zone.spaceOf(a) === this.zone.spaceOf(b); }

  constructor(sys) {
    this.sys = sys;
    this.zone = sys.zone;
    this.world = sys.zone.world;
    this.list = [];
    this.queue = [];
    this.talks = [];
    this.chatIn = 4;
    const rng = mulberry32(20261130); // mêmes noms et mêmes logis à chaque démarrage
    const homes = this.world.buildings.filter((b) => b.home && b.entry);
    const free = new Set(homes);
    const names = { m: [...PRENOMS.m], f: [...PRENOMS.f] };
    const takeName = (g) => names[g].splice(Math.floor(rng() * names[g].length), 1)[0] ?? 'Jehan';
    const workCount = {};
    METIERS.forEach((m, i) => {
      const type = m.type;
      const spots = m.work === 'ronde' ? this.world.patrols[m.ronde] : this.world.work[m.work];
      const k = workCount[m.work] = (workCount[m.work] ?? -1) + 1;
      const spot = m.work === 'ronde' ? spots[0] : spots[k % spots.length];
      // Logis : l'un des trois logis libres les plus proches du travail.
      const near = [...(free.size ? free : homes)].sort((a, b) => dist(a.entry, spot) - dist(b.entry, spot)).slice(0, 3);
      const home = near[Math.floor(rng() * near.length)];
      free.delete(home);
      const variants = SPRITES[type];
      const v = {
        id: `v_${i}`, key: `v${i}`, villager: true, idx: i, x: 0, y: 0, path: [], hidden: true,
        def: { name: takeName(m.f ? 'f' : 'm'), title: m.title, look: LOOKS[type], type, metier: m,
          sprite: variants[i % variants.length], spriteBase: SPRITE_BASE[type] },
        home, homeEntry: { x: home.entry.x + 0.5, y: home.entry.y + 0.5 }, spot: { x: spot.x, y: spot.y }, route: m.work === 'ronde' ? spots : null,
        speed: 1.35 + rng() * 0.4, activity: null, goal: null, waiting: false, idleIn: rng() * 5, patrolIdx: 0,
        speaking: 0, chatCd: 10 + rng() * 30, greetCd: {}, barkCd: {},
      };
      this.list.push(v);
      sys.npcs.set(v.id, v);
    });
    // Mise en place immédiate selon l'heure : chacun est déjà là où il doit être.
    for (const v of this.list) {
      const a = this.activity(v);
      v.activity = a.name;
      if (a.name === 'logis') continue;
      const p = nearestWalkable(this.world, a.target.x, a.target.y, 3) ?? v.homeEntry;
      v.x = p.x + 0.5; v.y = p.y + 0.5; v.hidden = false;
      v.goal = a.target;
    }
  }

  // Décisions du jour (stables) : auberge ce soir, flânerie à midi, heure du coucher.
  today(v) {
    const day = Math.floor(this.zone.clock / 86400), m = v.def.metier;
    const inn = roll(day, v.idx, 1) < (m.soir ?? 0);
    return {
      inn, midi: roll(day, v.idx, 2) < 0.4, flane: roll(day, v.idx, 3),
      bed: inn ? 21 + roll(day, v.idx, 4) * 1.5 : 19 + roll(day, v.idx, 5) * 1.5,
      wake: (m.from ?? 7) - 0.6 + roll(day, v.idx, 6) * 0.4,
    };
  }

  // Ce que fait le villageois à cette heure : { name, target } (target null = chez soi).
  activity(v) {
    const m = v.def.metier, h = this.zone.hour();
    if (m.work === 'ronde') return { name: 'ronde', target: v.route[v.patrolIdx % v.route.length] };
    const d = this.today(v);
    const w = this.world.work;
    if (h < d.wake || h >= d.bed) return { name: 'logis', target: v.homeEntry };
    if (h < m.to) {
      if (d.midi && h >= 12 && h < 13) return { name: 'midi', target: w.flanerie[Math.floor(d.flane * w.flanerie.length)] };
      return { name: 'travail', target: v.spot };
    }
    if (d.inn) return { name: 'auberge', target: w.taverne[v.idx % w.taverne.length] };
    if (h < m.to + 1) return { name: 'flanerie', target: w.flanerie[(v.idx + Math.floor(d.flane * 7)) % w.flanerie.length] };
    return { name: 'logis', target: v.homeEntry };
  }

  requestPath(v, target) {
    v.goal = target;
    v.path = [];
    if (!v.waiting) { v.waiting = true; this.queue.push(v); }
  }

  tick(dt) {
    // File des chemins : quelques calculs par tick seulement.
    for (let n = 0; n < PATHS_PER_TICK && this.queue.length; n++) {
      const v = this.queue.shift();
      v.waiting = false;
      if (v.hidden || !v.goal) continue;
      const dest = nearestWalkable(this.world, v.goal.x, v.goal.y, 2);
      v.path = dest ? (findPath(this.world, v.x, v.y, dest.x, dest.y, PATH_NODES) ?? []) : [];
      v.stuck = !v.path.length && dist(v, v.goal) > 1.2 ? (v.stuck ?? 0) + 1 : 0;
    }
    for (const v of this.list) this.tickOne(v, dt);
    this.chats(dt);
  }

  tickOne(v, dt) {
    v.speaking = Math.max(0, v.speaking - dt);
    const a = this.activity(v);
    if (v.hidden) {
      if (a.name === 'logis') return;
      // Sort de chez lui : apparaît sur le pas de sa porte.
      v.hidden = false; v.x = v.homeEntry.x; v.y = v.homeEntry.y; v.activity = a.name;
      this.requestPath(v, a.target);
      return;
    }
    if (a.name !== v.activity || (a.name === 'ronde' && a.target !== v.goal)) {
      v.activity = a.name;
      this.requestPath(v, a.target);
    }
    if (v.waiting) return;
    if (v.path.length) {
      if (v.speaking === 0) this.zone.moveAlong(v, v.speed, dt);
      return;
    }
    // Arrivé (ou bloqué).
    const there = dist(v, a.target) < 1.3 || v.stuck > 2;
    if (!there) { if (!v.stuck || v.stuck <= 2) this.requestPath(v, a.target); return; }
    if (a.name === 'logis') { v.hidden = true; v.stuck = 0; return; }
    v.idleIn -= dt;
    if (v.idleIn > 0 || v.speaking > 0) return;
    if (a.name === 'ronde') { v.patrolIdx++; v.idleIn = 2 + this.zone.rng() * 5; return; }
    // Petits pas autour du poste, dans le même espace (on ne sort pas du four pour rien).
    v.idleIn = 4 + this.zone.rng() * 9;
    const r = a.name === 'travail' && (v.def.metier.work === 'etal' || v.def.metier.work === 'four') ? 0.7 : 1.6;
    const tx = a.target.x + (this.zone.rng() * 2 - 1) * r, ty = a.target.y + (this.zone.rng() * 2 - 1) * r;
    if (this.world.walkable(Math.floor(tx), Math.floor(ty)) && this.world.buildingAt(tx, ty) === this.world.buildingAt(a.target.x, a.target.y)) {
      v.goal = a.target;
      const p = findPath(this.world, v.x, v.y, tx, ty, 120);
      if (p) v.path = p;
    }
  }

  // Deux villageois qui se croisent échangent quelques mots.
  chats(dt) {
    for (const t of this.talks) {
      t.next -= dt;
      if (t.next > 0 || t.i >= t.lines.length) continue;
      const who = t.i % 2 === 0 ? t.a : t.b;
      if (!who.hidden) this.sys.bark(who, t.lines[t.i], true);
      t.i++; t.next = 3.2;
    }
    this.talks = this.talks.filter((t) => t.i < t.lines.length);
    for (const v of this.list) v.chatCd -= dt;
    this.chatIn -= dt;
    if (this.chatIn > 0) return;
    this.chatIn = 5;
    const ctx = this.context();
    const idle = this.list.filter((v) => !v.hidden && !v.speaking && v.chatCd <= 0 && v.activity !== 'ronde' && v.activity !== 'logis');
    for (const a of idle) {
      const b = idle.find((o) => o !== a && dist(a, o) < 2.6 && this.same(a, o));
      if (!b) continue;
      const options = CAUSERIES.filter((c) => !c.cond || c.cond(ctx));
      const c = options[Math.floor(this.zone.rng() * options.length)];
      const len = c.lines.length * 3.2 + 1.5;
      a.speaking = b.speaking = len;
      a.path = []; b.path = [];
      a.chatCd = b.chatCd = 60 + this.zone.rng() * 90;
      this.talks.push({ a, b, lines: c.lines, i: 0, next: 0.3 });
      return; // une conversation qui commence à la fois
    }
  }

  context() {
    const cal = this.zone.calendar();
    const w = this.zone.weather;
    return { period: cal.period, season: cal.season, weather: w.intensity > 0.3 ? w.type : 'clair' };
  }

  // Une réplique au hasard, selon l'heure, le temps, la saison et le métier ; parfois une rumeur.
  // rep : réputation du bourg de celui à qui l'on parle (salut plus chaleureux, ou plus froid).
  line(v, { rumor = 0.1, rep = null } = {}) {
    const ctx = this.context(), r = this.zone.rng;
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    if (rep != null && rep >= 15 && v.def.type !== 'mendiant' && r() < 0.35) return pick(PAR_REPUTATION.haute);
    if (rep != null && rep <= 5 && r() < 0.35) return pick(PAR_REPUTATION.basse);
    if (ctx.period !== 'nuit' && r() < rumor) return pick(RUMEURS);
    const pools = [
      [SALUTS[ctx.period] ?? SALUTS.jour, 3],
      [METEO[ctx.weather], 2],
      [SAISONS[ctx.season], 1],
      [PAR_TYPE[v.def.type], 3],
    ].filter(([p]) => p?.length);
    let total = pools.reduce((s, [, w]) => s + w, 0) * r();
    for (const [p, w] of pools) { total -= w; if (total <= 0) return pick(p); }
    return pick(pools[0][0]);
  }

  // Salut aux joueurs qui passent (sans les noyer : un villageois à la fois par joueur).
  proximity() {
    const now = this.zone.time;
    for (const p of this.zone.players.values()) {
      if (p.dead || (p.vGreetAt ?? 0) > now) continue;
      for (const v of this.list) {
        if (v.hidden || v.speaking || dist(v, p) > GREET_RANGE || !this.same(v, p)) continue;
        if ((v.greetCd[p.id] ?? -1) > now) continue;
        v.greetCd[p.id] = now + 90 + this.zone.rng() * 60;
        p.vGreetAt = now + 7 + this.zone.rng() * 6;
        this.sys.bark(v, accorder(this.line(v, { rumor: 0.12, rep: reputationOf(p.char) }), p.char));
        break;
      }
    }
  }

  talk(p, v, topicId) {
    v.speaking = Math.max(v.speaking, 6);
    v.path = [];
    const pick = (arr) => arr[Math.floor(this.zone.rng() * arr.length)];
    let text;
    const beggar = v.def.type === 'mendiant';
    if (!topicId) text = this.line(v, { rumor: 0, rep: reputationOf(p.char) }); // nom et métier sont déjà dans l'en-tête du dialogue
    else if (topicId === 'nouvelles') { // le col est fermé l'hiver : les nouvelles du dehors attendent une autre saison
      const col = this.zone.calendar().season === 'hiver' ? SUJETS.col.hiver : SUJETS.col.autre;
      text = this.zone.rng() < 0.5 ? pick(RUMEURS) : pick([...SUJETS.nouvelles, ...col]);
    }
    else if (topicId === 'glas') text = pick(SUJETS.glas);
    else if (topicId === 'aumone' && beggar) text = this.alms(p, pick);
    else return;
    const topics = [{ id: 'nouvelles', label: 'Les nouvelles' }, { id: 'glas', label: 'Le Glas' }];
    if (beggar) topics.push({ id: 'aumone', label: `Faire l’aumône (${cendres(ALMS_COST)})` });
    p.send({ t: 'dialogue', id: v.id, name: v.def.name, title: v.def.title, text: accorder(text, p.char), topics });
  }

  // Aumône : une par jour de jeu ; elle fait monter la réputation du bourg, jusqu'à un plafond (shared/commerce.js).
  alms(p, pick) {
    const c = p.char, today = this.zone.calendar().totalDays;
    if (c.almsDay === today) return AUMONE.deja;
    if (c.cendre < ALMS_COST) return AUMONE.pauvre;
    c.cendre -= ALMS_COST;
    c.almsDay = today;
    this.zone.log(p, `−${cendres(ALMS_COST)}`, 'loot');
    if (reputationOf(c) < ALMS_MAX_REP) this.zone.addReputation(p, 1, 'aumône');
    this.zone.sendSelf(p);
    return pick(AUMONE.merci);
  }

  snapshot(night) {
    return this.list.filter((v) => !v.hidden).map((v) => ({
      id: v.id, key: v.key, name: v.def.name, title: v.def.title, x: +v.x.toFixed(2), y: +v.y.toFixed(2),
      look: v.def.look, sprite: v.def.sprite, spriteBase: v.def.spriteBase, villager: true,
      torch: v.def.type === 'garde' && night,
    }));
  }
}
