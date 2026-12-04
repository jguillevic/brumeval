// Moteur des quêtes et des déclencheurs (côté serveur, qui fait autorité). Données : shared/quests.js.
// Chaque quête avance personnage par personnage : en ligne, chacun garde son journal dans sa propre sauvegarde.
import { ECLATS_RENDUS, ITEMS, deriveStats, fiolesMax } from '../shared/rules.js';
import { LORE_ITEMS, fragmentOf } from '../shared/lore.js';
import { QUESTS, TRIGGERS, firstStep, questHelpers } from '../shared/quests.js';
import { COMMUNION } from '../shared/communion.js';
import { cendres } from '../shared/cendre.js';
import { at } from '../shared/lieux.js';
import { MAIN_MAP } from '../shared/map.js';

const CHECK_EVERY = 0.5; // secondes entre deux vérifications des étapes et déclencheurs
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const itemName = (id) => ITEMS[id]?.name ?? LORE_ITEMS[id]?.title ?? id;

export class QuestSystem {
  constructor(zone) {
    this.zone = zone;
    this.checkIn = CHECK_EVERY;
  }

  // Contexte des conditions : celui des PNJ (heure, météo, objets, drapeaux) + les quêtes.
  ctx(p) {
    const c = p.char;
    return { ...this.zone.npcs.context(p), ...questHelpers(c), cendre: c.cendre, ...this.zone.servicesCtx(p) };
  }

  tick(dt) {
    this.checkIn -= dt;
    if (this.checkIn > 0) return;
    this.checkIn = CHECK_EVERY;
    for (const p of this.zone.players.values()) if (!p.dead) this.check(p);
  }

  // Vérifie les étapes en cours (objet, drapeau, lieu, compteur atteint) puis les déclencheurs du monde.
  check(p) {
    const c = p.char;
    for (const [id, st] of Object.entries(c.quests ?? {})) {
      if (st.st !== 'actif') continue;
      const step = QUESTS[id]?.steps[st.s];
      if (step?.done && this.met(p, step.done, st)) this.advance(p, id);
    }
    c.trig ??= {};
    const ctx = this.ctx(p);
    for (const t of TRIGGERS) {
      if (!t.repeat && c.trig[t.id]) continue;
      if (!this.met(p, t.when, null) || (t.cond && !t.cond(ctx))) continue;
      c.trig[t.id] = true;
      this.apply(p, t.does);
    }
  }

  met(p, done, st) {
    const c = p.char;
    if (done.kill) return (st?.n ?? 0) >= (done.count ?? 1);
    if (done.has) return (c.inventory[done.has] ?? 0) > 0;
    if (done.flag) return !!c.flags?.[done.flag];
    if (done.near) {
      // Lieu nommé (shared/lieux.js) sur sa carte : on doit être sur la même carte, à moins de r cases.
      const n = done.near, map = n.map ?? MAIN_MAP;
      if ((p.map ?? MAIN_MAP) !== map) return false;
      return dist(p, n.place ? at(n.place, map) : n) <= (n.r ?? 2);
    }
    return false;
  }

  // Un monstre est tombé : chaque joueur qui l'a combattu (ceux qui se partagent sa cendre) compte une prise.
  onKill(players, type) {
    for (const p of players) {
      for (const [id, st] of Object.entries(p.char.quests ?? {})) {
        const done = QUESTS[id]?.steps[st.s]?.done;
        if (st.st !== 'actif' || done?.kill !== type) continue;
        st.n = (st.n ?? 0) + 1;
        if (st.n <= (done.count ?? 1)) this.zone.log(p, `${QUESTS[id].title} : ${Math.min(st.n, done.count ?? 1)} / ${done.count ?? 1}`, 'quest');
      }
      this.check(p);
    }
  }

  // Un objet de quête doit-il tomber de ce monstre ? (drops : [objet, chance, { quest, step }])
  wanted(players, rule) {
    if (!rule) return true;
    return players.some((p) => {
      const st = p.char.quests?.[rule.quest];
      return st?.st === 'actif' && (!rule.step || st.s === rule.step);
    });
  }

  // --- Changements d'état --------------------------------------------------------------------
  start(p, id) {
    const c = p.char;
    const def = QUESTS[id];
    if (!def || c.quests?.[id]) return;
    const s = firstStep(id, c);
    if (!s) return; // pas de piste pour ce personnage (historique inconnu)
    c.quests ??= {};
    c.quests[id] = { s, st: 'actif', n: 0, j: [s] };
    // Pas de point après un titre qui finit déjà par une ponctuation (« Qui me pleure ? »).
    this.zone.log(p, `Nouvelle quête : ${def.title}${/[.!?…]$/.test(def.title) ? '' : '.'}`, 'quest');
    this.notify(p, id, 'start');
    this.check(p); // l'étape est peut-être déjà remplie (objet déjà en poche…)
  }

  setStep(p, id, s) {
    const st = p.char.quests?.[id];
    if (!st || st.st !== 'actif' || !QUESTS[id].steps[s] || st.s === s) return;
    st.s = s; st.n = 0;
    if (!st.j.includes(s)) st.j.push(s);
    this.zone.log(p, `Journal mis à jour : ${QUESTS[id].title}.`, 'quest');
    this.notify(p, id, 'step');
    this.check(p);
  }

  advance(p, id) {
    const st = p.char.quests[id];
    const next = QUESTS[id].steps[st.s].next;
    if (next) this.setStep(p, id, next);
    else this.finish(p, id);
  }

  finish(p, id) {
    const st = p.char.quests?.[id];
    if (!st || st.st !== 'actif') return;
    const def = QUESTS[id];
    st.st = 'fini';
    this.zone.log(p, `Quête accomplie : ${def.title}.`, 'quest');
    this.notify(p, id, 'done');
    const r = def.reward ?? {};
    if (r.cendre) this.zone.gainCendre(p, r.cendre);
    if (r.reputation) this.zone.addReputation(p, r.reputation, def.title);
    if (r.items) for (const [it, n] of Object.entries(r.items)) this.apply(p, [{ give: it, n }]);
    this.zone.persist(p);
  }

  fail(p, id) {
    const st = p.char.quests?.[id];
    if (!st || st.st !== 'actif') return;
    st.st = 'echec';
    this.zone.log(p, `Quête échouée : ${QUESTS[id].title}.`, 'bad');
    this.notify(p, id, 'fail');
  }

  // Bandeau côté client, puis la fiche (le journal des quêtes s'y lit).
  notify(p, id, kind) {
    p.send({ t: 'quest', id, kind, title: QUESTS[id].title });
    this.zone.sendSelf(p);
  }

  // Applique une liste d'effets (réponse de dialogue, déclencheur).
  apply(p, does) {
    if (!does) return;
    const c = p.char;
    c.flags ??= {};
    for (const e of [].concat(does)) {
      if (e.unless && c.flags[e.unless]) continue; // effet sauté si le personnage porte ce drapeau
      if (e.start) this.start(p, e.start);
      else if (e.step) this.setStep(p, e.step[0], e.step[1]);
      else if (e.finish) this.finish(p, e.finish);
      else if (e.fail) this.fail(p, e.fail);
      else if (e.give) {
        const n = e.n ?? 1;
        this.zone.log(p, `Vous recevez : ${n > 1 ? `${n} × ` : ''}${itemName(e.give)}.`, 'loot');
        this.zone.giveItem(p, e.give, n); // rangé dans le sac, ou posé à vos pieds s'il est plein
      } else if (e.take) {
        const n = Math.min(e.n ?? 1, c.inventory[e.take] ?? 0);
        if (!n) continue;
        c.inventory[e.take] -= n;
        if (c.inventory[e.take] <= 0) delete c.inventory[e.take];
        this.zone.log(p, `Vous donnez : ${n > 1 ? `${n} × ` : ''}${itemName(e.take)}.`, 'loot');
      } else if (e.cendre > 0) this.zone.gainCendre(p, e.cendre);
      else if (e.cendre < 0) {
        const n = Math.min(c.cendre, -e.cendre);
        c.cendre -= n;
        if (n) this.zone.log(p, `−${cendres(n)}`, 'loot');
      }
      else if (e.flag) c.flags[e.flag] = true;
      else if (e.unflag) delete c.flags[e.unflag];
      else if (e.log) this.zone.log(p, e.log, 'story');
      else if (e.rep) { // réputation du bourg ; once : ne compte qu'une fois par personnage ; why : raison affichée
        c.repDone ??= {};
        if (e.once && c.repDone[e.once]) continue;
        if (e.once) c.repDone[e.once] = true;
        this.zone.addReputation(p, e.rep, e.why ?? null);
      } else if (e.shop) p.pendingShop = e.shop; // la fenêtre de commerce s'ouvre après la réplique (server/npcs.js)
      else if (e.heal) { // soins : 'max' ou un nombre de PV
        const before = c.hp;
        c.hp = e.heal === 'max' ? p.stats.hpMax : Math.min(p.stats.hpMax, c.hp + e.heal);
        if (c.hp > before) this.zone.fx(p, p, 'heal', c.hp - before, 'Soins');
      } else if (e.chapter) { // écran de chapitre : [numéro, titre]
        c.chapter = e.chapter[0];
        p.send({ t: 'chapter', n: e.chapter[0], title: e.chapter[1] });
      } else if (e.die) { // monter dans la charrette d'Aubin : la mort habituelle, annoncée par la scène
        this.zone.log(p, e.die, 'story');
        this.zone.killPlayer(p);
        return;
      } else if (e.eclat) { // un éclat d'Ossanne rapporté à la Veille : une fiole de plus (shared/rules.js, ECLATS_RENDUS)
        const libre = ECLATS_RENDUS.find((f) => !c.flags[f]);
        if (!libre || !(c.inventory.eclat_cloche > 0)) continue;
        if (--c.inventory.eclat_cloche <= 0) delete c.inventory.eclat_cloche;
        c.flags[libre] = true;
        c.resources.fioles = (c.resources.fioles ?? 0) + 1; // la nouvelle fiole arrive pleine
        p.stats = deriveStats(c); // le maximum affiché suit
        this.zone.log(p, `Vous donnez : ${itemName('eclat_cloche')}. Une fiole de cendre de plus (${fiolesMax(c)} en tout).`, 'level');
      } else if (e.communion) { // gorgée coupée de cendre : nombre, ou clé de shared/communion.js (COMMUNION)
        this.zone.addCommunion(p, typeof e.communion === 'number' ? e.communion : (COMMUNION[e.communion] ?? 0));
      }
      // Services du bourg payés en cendre (shared/services.js), tout vérifié par la Zone.
      else if (e.messe) this.zone.messe(p, e.messe); // 'messe' | 'offrande' : la Communion redescend
      else if (e.achat) this.zone.acheterVeille(p, e.achat); // pain bénit, à la Veille
      else if (e.rachat) this.zone.rachatDepouille(p); // Bertil ramène la dépouille au cimetière
      else if (e.note) { // fragment ajouté sans ouvrir de fenêtre (on est au milieu d'un dialogue)
        c.notes ??= [];
        const f = fragmentOf(e.note, c);
        if (f && !c.notes.includes(e.note)) { c.notes.push(e.note); this.zone.log(p, `Nouveau fragment : ${f.title}.`, 'level'); }
      }
    }
    this.zone.sendSelf(p);
  }
}
