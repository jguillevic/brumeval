// IA de comportement des PNJ : emplois du temps, déplacements, mémoire des joueurs,
// réactions au contexte (heure, blessures, morts, objets portés) et échanges entre PNJ.
// Volontairement sans IA générative : fiable, gratuit, et toujours dans le ton.
import { findPath, nearestWalkable } from './pathfinding.js';
import { NPCS, NPC_EXCHANGES } from '../shared/lore.js';
import { SEASONS, periodAt } from '../shared/calendar.js';
import { Villageois } from './villageois.js';
import { resolveNode } from '../shared/quests.js';
import { accorder, genreDe } from '../shared/grammaire.js';
import { communionStage } from '../shared/communion.js';
import { reputationOf } from '../shared/commerce.js';

const SPEED = 1.6;
const BARK_RANGE = 4.5;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

// Période de la journée selon l'heure (printemps par défaut ; le monde utilise calendarAt).
export function periodOf(hour, season = SEASONS[0]) { return periodAt(hour, season); }

export class NpcSystem {
  // Deux entités se voient et s'entendent seulement si elles sont dans le même espace : la même carte, puis dehors
  // ou le même bâtiment (server/zone.js, spaceOf).
  same(a, b) { return this.zone.spaceOf(a) === this.zone.spaceOf(b); }

  constructor(zone) {
    this.zone = zone;
    this.npcs = new Map();
    this.exchangeIn = 20;
    for (const [key, def] of Object.entries(NPCS)) {
      const home = this.placeFor(def, zone.hour());
      const pos = home ?? zone.world.places.place;
      this.npcs.set(key, {
        id: `n_${key}`, key, def, x: pos.x, y: pos.y, path: [], hidden: !home,
        goal: null, idleIn: 2 + zone.rng() * 4, patrolIdx: 0, barkCd: {}, speaking: 0,
      });
    }
    // Habitants anonymes (même table que les PNJ : dialogue et instantané passent par ici).
    this.village = new Villageois(this);
  }

  // Lieu prévu à cette heure (null = caché / chez soi).
  placeFor(def, hour) {
    for (const [from, to, where] of def.schedule) {
      const h = hour < from ? hour + 24 : hour;
      if (h >= from && h < to) {
        if (where === 'cache') return null;
        if (where === 'ronde') return this.zone.world.places[def.patrol[0]];
        return this.zone.world.places[where];
      }
    }
    return null;
  }

  context(p) {
    const c = p.char;
    const hour = this.zone.hour();
    const cal = this.zone.calendar();
    c.flags ??= {};
    return {
      night: cal.period === 'nuit', period: cal.period, hour, season: cal.season, weather: this.zone.weather.intensity > 0.3 ? this.zone.weather.type : 'clair',
      hpLow: c.hp < p.stats.hpMax * 0.4, deaths: c.deaths ?? 0, level: c.level, name: c.name, genre: genreDe(c), cls: c.cls, background: c.background,
      prologue: !!c.prologue && !c.flags.reveil_fini, // nouveau personnage, scène du réveil pas encore jouée
      communion: communionStage(c), // stade de la Communion (shared/communion.js) : 0 à 4
      reputation: reputationOf(c), // réputation du bourg (shared/commerce.js) : 1 à 20
      has: (item) => (c.inventory[item] ?? 0) > 0, flag: (f) => !!c.flags[f], known: false,
    };
  }

  fill(text, ctx) { return accorder(text.replace('{deaths}', ctx.deaths).replace('{name}', ctx.name).replace('{rachat}', ctx.rachat ?? ''), ctx.genre); }

  tick(dt) {
    const hour = this.zone.hour();
    for (const n of this.npcs.values()) {
      if (n.villager) continue;
      n.speaking = Math.max(0, n.speaking - dt);
      const def = n.def;
      let target;
      const sched = def.schedule.find(([from, to]) => { const h = hour < from ? hour + 24 : hour; return h >= from && h < to; });
      const where = sched?.[2];
      if (where === 'ronde') {
        target = this.zone.world.places[def.patrol[n.patrolIdx % def.patrol.length]];
        if (dist(n, target) < 0.6 && !n.path.length) {
          n.idleIn -= dt;
          if (n.idleIn <= 0) { n.patrolIdx++; n.idleIn = 4 + this.zone.rng() * 6; }
        }
      } else target = where && where !== 'cache' ? this.zone.world.places[where] : null;

      if (!target) {
        // Personne ne sait où elle va : elle n'est simplement plus là.
        if (!n.hidden) { n.hidden = true; n.path = []; }
      } else {
        if (n.hidden) { // réapparaît à la porte la plus proche de sa destination
          n.hidden = false; n.x = target.x; n.y = target.y; n.path = [];
        }
        if (!n.goal || n.goal.base !== target) n.goal = { base: target, x: target.x, y: target.y };
        if (dist(n, n.goal) > 0.5 && !n.path.length) {
          const dest = nearestWalkable(this.zone.world, n.goal.x, n.goal.y, 2);
          n.path = dest ? (findPath(this.zone.world, n.x, n.y, dest.x, dest.y) ?? []) : [];
        } else if (!n.path.length && where !== 'ronde' && n.speaking === 0) {
          // Petite errance autour du lieu : on ne reste pas planté comme un piquet.
          n.idleIn -= dt;
          if (n.idleIn <= 0) {
            n.idleIn = 3 + this.zone.rng() * 7;
            const r = def.wander ?? 1;
            n.goal = { base: target, x: target.x + (this.zone.rng() * 2 - 1) * r, y: target.y + (this.zone.rng() * 2 - 1) * r };
          }
        }
      }
      if (n.speaking === 0) this.zone.moveAlong(n, SPEED, dt);
    }
    this.village.tick(dt);
    this.proximity(dt);
    this.village.proximity();
    this.exchanges(dt);
  }

  // Le PNJ remarque les joueurs proches et réagit (avec un délai par joueur).
  proximity() {
    const now = this.zone.time;
    for (const n of this.npcs.values()) {
      if (n.hidden || n.villager) continue;
      for (const p of this.zone.players.values()) {
        if (p.dead || dist(n, p) > BARK_RANGE || !this.same(n, p)) continue;
        const c = p.char;
        c.flags ??= {};
        if (n.def.setsOnSight && !c.flags[n.def.setsOnSight] && dist(n, p) < 3.5) {
          c.flags[n.def.setsOnSight] = true;
        }
        if ((n.barkCd[p.id] ?? -1) > now) continue;
        n.barkCd[p.id] = now + 25 + this.zone.rng() * 20;
        const ctx = this.context(p);
        const options = n.def.barks.filter((b) => !b.cond || b.cond(ctx));
        // Les répliques conditionnelles (blessure, nuit, mort) passent en priorité.
        const special = options.filter((b) => b.cond);
        const b = special.length && this.zone.rng() < 0.7 ? pick(special, this.zone.rng) : pick(options, this.zone.rng);
        if (b) this.bark(n, this.fill(b.text, ctx));
      }
    }
  }

  exchanges(dt) {
    this.exchangeIn -= dt;
    if (this.exchangeIn > 0) return;
    this.exchangeIn = 25 + this.zone.rng() * 25;
    const near = NPC_EXCHANGES.filter((e) => {
      const a = this.npcs.get(e.a), b = this.npcs.get(e.b);
      return !a.hidden && !b.hidden && dist(a, b) < 4 && this.same(a, b) && !a.speaking && !b.speaking;
    });
    if (!near.length) return;
    const ex = pick(near, this.zone.rng);
    ex.lines.forEach(([who, text], i) => {
      this.zone.after(i * 3.2, () => { const n = this.npcs.get(who); if (n && !n.hidden) this.bark(n, text); });
    });
  }

  // ambient : conversation entre villageois (bulle seulement, pas dans le journal du joueur).
  bark(n, text, ambient = false) {
    n.speaking = Math.max(n.speaking, 1.5);
    const msg = { t: 'bark', id: n.id, name: n.def.name, text, ...(ambient ? { ambient: true } : {}) };
    for (const p of this.zone.players.values()) if (dist(p, n) < 14 && this.same(p, n)) p.send(msg);
  }

  // --- Dialogue ---------------------------------------------------------------
  // topicId : chemin « sujet » ou « sujet.réponse.réponse… » (dialogue à choix, voir shared/quests.js).
  // Un nœud qui a des réponses permises les propose à la place de la liste des sujets ;
  // sinon, on revient aux sujets. Les effets (« does ») s'appliquent quand on choisit le nœud.
  // force : le PNJ engage lui-même la conversation (scène), sans que le joueur soit venu à lui.
  talk(p, id, topicId, force = false) {
    const n = [...this.npcs.values()].find((x) => x.id === id);
    if (!n || n.hidden) return;
    if (p.dlgLock && p.dlgLock !== n.id) return;
    // Une réponse dans une conversation déjà ouverte (le PNJ a pu l'engager de loin) n'exige pas d'être à côté.
    const replying = p.dlgOpen?.npc === n.id && String(topicId ?? '').includes('.');
    if (!force && !replying && (dist(n, p) > 2.6 || !this.same(n, p))) return this.zone.log(p, 'Approchez-vous pour parler.', 'warn');
    if (n.villager) return this.village.talk(p, n, topicId);
    const c = p.char;
    c.flags ??= {}; c.met ??= {};
    const ctx = this.zone.quests.ctx(p);
    ctx.known = !!c.met[n.key];
    const forgotten = ctx.communion >= 3 && !['aldegonde', 'bertil', 'melis'].includes(n.key); // l'oubli de la Communion
    if (forgotten) ctx.known = false;
    n.speaking = 6; // s'arrête pour vous parler
    let text, after, node = null;
    if (!topicId) {
      const g = n.def.greet.find((x) => !x.cond || x.cond(ctx));
      text = forgotten ? `(${n.def.name} vous dévisage longuement.) On se connaît ? … Non. Je m’en souviendrais.` : this.fill(g.text, ctx);
      c.met[n.key] = true;
    } else {
      // Une réponse n'est valable que sous le nœud que ce joueur a ouvert en dernier avec ce PNJ.
      const cut = topicId.lastIndexOf('.');
      const open = p.dlgOpen?.npc === n.id && p.dlgOpen.path === topicId.slice(0, cut);
      if (cut >= 0 && !open) return;
      node = resolveNode(n.def.topics, topicId, ctx, cut >= 0 ? topicId.split('.').length - 1 : 0);
      if (!node) return;
      text = node.rumor ? pick(n.def.rumors, this.zone.rng) : this.fill(node.text ?? '', ctx);
      after = node.after && accorder(node.after, c);
      if (node.sets) c.flags[node.sets] = true;
      c.met[n.key] = true;
      c.heard ??= {};
      if (!topicId.includes('.')) c.heard[`${n.key}:${node.id}`] = true;
      if (node.does) this.zone.quests.apply(p, node.does);
    }
    // Dialogue obligatoire (sujet racine « lock », comme le réveil) : tant qu'une réponse est attendue, le joueur est
    // retenu dans la conversation (server/zone.js : pas de déplacement, monstres qui l'ignorent, monde figé en solo).
    const root = topicId ? n.def.topics.find((x) => x.id === topicId.split('.')[0]) : null;
    const ctx2 = { ...this.zone.quests.ctx(p), known: true };
    const replies = (node?.replies ?? []).filter((x) => !x.cond || x.cond(ctx2))
      .map((x) => ({ id: `${topicId}.${x.id}`, label: accorder(x.label, c) }));
    p.dlgOpen = replies.length ? { npc: n.id, path: topicId } : null;
    p.dlgLock = replies.length && root?.lock ? n.id : null;
    const topics = replies.length ? [] : n.def.topics.filter((x) => !x.cond || x.cond(ctx2)).map((x) => ({
      id: x.id, label: accorder(x.label, c), heard: !!c.heard?.[`${n.key}:${x.id}`] && !x.rumor && !x.does && !x.replies,
    }));
    p.send({ t: 'dialogue', id: n.id, name: n.def.name, title: n.def.title, text, after, topics, ...(replies.length ? { replies } : {}), ...(p.dlgLock ? { locked: true } : {}) });
    // Sujet « commerce » : la fenêtre du marchand s'ouvre une fois sa réplique envoyée.
    if (p.pendingShop) { const key = p.pendingShop; p.pendingShop = null; this.zone.openShop(p, key); }
  }

  // Un PNJ aborde le joueur et ouvre directement un sujet (ex. Aldegonde au réveil).
  engage(p, key, topicId) {
    const n = this.npcs.get(key);
    if (!n || n.hidden) return;
    this.talk(p, n.id, topicId, true);
  }

  snapshot() {
    const night = this.zone.calendar().period !== 'jour';
    return [...this.npcs.values()].filter((n) => !n.hidden && !n.villager).map((n) => ({
      id: n.id, key: n.key, name: n.def.name, title: n.def.title, x: +n.x.toFixed(2), y: +n.y.toFixed(2),
      look: n.def.look, torch: !!n.def.torch && night,
    })).concat(this.village.snapshot(night));
  }
}
