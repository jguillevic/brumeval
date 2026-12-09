// Équilibrage de la crypte du Glas au bot (docs/niveaux/crypte.md, section 8, étape 2).
// Contrairement à combats.mjs (rounds abstraits), le bot joue la vraie Zone (server/zone.js) : la vraie carte, les
// vrais monstres, le vrai sergent (deux frappes, Levés par vagues, Rassemblement), la pause en moins. C'est un joueur
// prudent mais simple : il suit le chemin des salles, attaque le monstre le plus proche qui le menace, boit une fiole
// sous 50 % de ses PV (Second souffle d'abord pour le guerrier, Soins pour le clerc), lance Projectile magique sur le
// boss et Mains brûlantes / Fracassement sur les groupes (magicien), invoque l'Arme spirituelle contre le sergent ou un
// groupe (clerc). Contre un mort plus lent que lui (Levés, squelettes, la goule), chacun recule en tirant : sorts
// mineurs des lanceurs, arc court du sac pour le guerrier (l'épée et le bouclier reviennent en main au contact du
// sergent, aussi rapide que lui, ou acculé). Ni sel, ni clochette, ni repli : une borne basse.
//
// Personnage : niveau 3 de chaque classe (/crypte : choix par défaut, PV, fioles et sorts pleins), 3 fioles.
// Cas :
//  - boss   : du seuil de l'antichambre, frais (après le raccourci) : victoire, fioles bues pendant le combat ;
//  - crypte : toute la crypte depuis l'escalier, chapelle comprise, sans remonter : où l'on meurt, ce qui reste.
//  - retour : la crypte jusqu'à la grille (ouverte), repos à la Veille, retour par le raccourci jusqu'au boss.
// Usage : node tools/simulation/crypte.mjs [N parties par cas, 40] [boss|crypte|retour|all]
// TRACE=1 : le journal de chaque partie ; DETAIL=1 : une seconde table par cas (durée du combat du boss, dégâts au
// boss par round de 6 s, dégâts aux Levés et subis pendant ce combat, Soins lancés, emplacements dépensés par sort) ;
// CLASSES=clerc,magicien : seulement ces classes.
const ROOT = new URL('../../', import.meta.url).href;
const { buildCharacter } = await import(ROOT + 'shared/rules.js');
const { buildWorld } = await import(ROOT + 'shared/map.js');
const { at } = await import(ROOT + 'shared/lieux.js');
const { Zone } = await import(ROOT + 'server/zone.js');
const { MONSTERS } = await import(ROOT + 'shared/monsters.js');
// Essais de réglage sans toucher au jeu : REGLAGE='{"sergent":{"ac":14},"leve_dauphin":{"hp":[2,8,6]}}' (fusion
// superficielle, attack et boss fusionnés à part).
for (const [type, o] of Object.entries(JSON.parse(process.env.REGLAGE || '{}'))) {
  const d = MONSTERS[type];
  Object.assign(d, { ...o, attack: { ...d.attack, ...o.attack }, ...(d.boss ? { boss: { ...d.boss, ...o.boss } } : {}) });
}

const N = Number(process.argv[2] ?? 40);
// AVANT=1 : le bot d'avant le lot 9 bis (guerrier toujours à l'épée, clerc à la masse contre les squelettes aussi),
// pour comparer. GUERRIER_MASSE=1 : le guerrier prend la masse de frère contre le sergent (voir docs/ETAT.md).
const AVANT = process.env.AVANT === '1';
const VITESSE_JOUEUR = 4; // PLAYER_SPEED de server/zone.js : plus lent que soi, on peut reculer en tirant
const CAS = process.argv[3] ?? 'all';
const builds = {
  guerrier: { name: 'Bot', species: 'humain', cls: 'guerrier', background: 'soldat', scores: { for: 15, dex: 13, con: 14, int: 8, sag: 10, cha: 12 }, bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } },
  magicien: { name: 'Bot', species: 'elfe', cls: 'magicien', background: 'sage', scores: { for: 8, dex: 13, con: 14, int: 15, sag: 12, cha: 10 }, bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } },
  clerc: { name: 'Bot', species: 'nain', cls: 'clerc', background: 'acolyte', scores: { for: 13, dex: 12, con: 14, int: 8, sag: 15, cha: 10 }, bonus: { mode: 'deux', plus2: 'sag', plus1: 'cha' } },
};
const world = buildWorld();
let seed = 1;
const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const C = (name) => at(name, 'crypte');

// Chemin des salles : la chapelle basse d'abord (l'éclat ; un détour qui revient au narthex), l'ossuaire et la
// caisse, le caveau et sa masse, l'antichambre, la grille, les linceuls.
// { lire } : examiner un écrit (la caisse, le gisant et sa masse, l'éclat) ; 'grille' : l'ouvrir.
const ROUTE = [
  C('narthex'), { x: 26.5, y: 5.5 }, { x: 32.5, y: 10 }, C('chapelle'), { x: 36.5, y: 16.5 }, { lire: 'cloche_crypte' },
  { x: 32.5, y: 10 }, { x: 24.5, y: 5.5 }, { x: 14.5, y: 6.5 }, { x: 8.5, y: 11 }, { x: 8.5, y: 14.5 }, { x: 7.5, y: 19.5 },
  { lire: 'petite_caisse' }, { x: 4.5, y: 22 }, { x: 4.5, y: 33.5 }, { x: 11.5, y: 33.5 }, { x: 11.5, y: 31 }, C('caveau'),
  { lire: 'gisant_masse' },
  { x: 17.5, y: 30.5 }, { x: 17.5, y: 33 }, C('antichambre'), 'grille', { x: 17.5, y: 39.5 }, C('linceuls'),
];
const BOSS_ROUTE = [C('antichambre'), { x: 17.5, y: 39.5 }, C('linceuls')];
// Le retour par le raccourci, après un repos à la Veille : le narthex (ses Levés se sont relevés), le couloir de la
// grille ouverte, l'antichambre, les linceuls.
const RACCOURCI = [C('narthex'), { x: 24.5, y: 10.5 }, { x: 26.5, y: 13 }, { x: 26.5, y: 34 }, C('raccourci'), C('antichambre'), { x: 17.5, y: 39.5 }, C('linceuls')];

function partie(cls, cas) {
  const zone = new Zone('bot', world, { onSave: () => {}, rng, startHour: 10, isGM: () => true, acces: ['crypte'] });
  // TRACE=1 : le journal de chaque partie, pour comprendre une défaite.
  let t = 0;
  const p = zone.addPlayer({ ...buildCharacter(builds[cls]) }, (m) => { if (process.env.TRACE && m.t === 'log') console.log(t.toFixed(1), m.text); });
  zone.handle(p, { t: 'chat', text: '/crypte' });
  p.zone = zone;
  const fiolesDepart = p.char.resources.fioles;
  // Après le raccourci, on a déjà la masse de frère du caveau (le clerc la porte).
  if (cas === 'boss') { const a = C('antichambre'); p.x = a.x; p.y = a.y; zone.giveItem(p, 'masse_frere', 1); }
  const masseEnMain = () => { if (cls === 'clerc' && p.char.inventory.masse_frere) zone.handle(p, { t: 'equip', item: 'masse_frere', slot: 'main' }); };
  masseEnMain();
  // Aller-retour : la crypte jusqu'à la grille, qu'on ouvre ; on remonte dormir à la Veille (PV, fioles et sorts
  // pleins, les morts se relèvent), puis on redescend par le raccourci jusqu'au boss.
  const route = (cas === 'boss' ? BOSS_ROUTE : cas === 'retour' ? ROUTE.slice(0, ROUTE.indexOf('grille') + 1).concat('veille', RACCOURCI) : ROUTE).slice();
  const boss = [...zone.monsters.values()].find((m) => m.type === 'sergent');
  // DETAIL=1 : dégâts au boss, aux Levés et subis pendant le combat du boss ; emplacements dépensés par sort ; Soins.
  const det = { bossDmg: 0, autresDmg: 0, subisBoss: 0, soins: 0, sorts: {}, subisSalle: {} };
  const dm = zone.damageMonster.bind(zone);
  zone.damageMonster = (src, m, dmg, ...rest) => {
    const avant = Math.max(0, m.hp), r = dm(src, m, dmg, ...rest), fait = avant - Math.max(0, m.hp);
    if (src === p) { if (m === boss) det.bossDmg += fait; else if (bossStart !== null) det.autresDmg += fait; }
    return r;
  };
  const dp = zone.damagePlayer.bind(zone);
  zone.damagePlayer = (q, dmg, ...rest) => {
    if (q === p) {
      if (bossStart !== null) det.subisBoss += dmg;
      const salle = zone.worldOf(p).regionName(p.x, p.y) ?? '?';
      det.subisSalle[salle] = (det.subisSalle[salle] ?? 0) + dmg;
    }
    return dp(q, dmg, ...rest);
  };
  const hd = zone.handle.bind(zone);
  const reserve = (q) => q.char.resources.slots + q.char.resources.freeSpell;
  zone.handle = (q, msg) => {
    const av = reserve(q), r = hd(q, msg), dep = av - reserve(q);
    if (msg.t === 'ability' && dep > 0) { det.sorts[msg.key] = (det.sorts[msg.key] ?? 0) + dep; if (msg.key === 'soins') det.soins++; }
    return r;
  };
  let last = { x: p.x, y: p.y, t: 0 }, bossStart = null, bossT0 = null, fiolesRetour = null, fiolesAller = 0, fiolesAvant = fiolesDepart;
  const out = { cls, win: false, mort: null, fioles: 0, fiolesBoss: 0, pvAuBoss: null, temps: 0, rallies: 0 };
  while (t < 1200) {
    zone.tick(0.1); t += 0.1;
    if (p.dead) { out.mort = zone.worldOf(p).regionName(p.x, p.y); break; }
    if (boss.dead) { out.win = true; break; }
    const c = p.char, r = c.resources, hpMax = p.stats.hpMax;
    if (fiolesRetour === null) fiolesAvant = r.fioles;
    if (bossStart === null && boss.engaged) { bossStart = r.fioles; bossT0 = t; out.pvAuBoss = c.hp / hpMax; }
    // Soins.
    if (c.hp < hpMax * 0.5) {
      if (cls === 'guerrier' && r.secondWind > 0) zone.handle(p, { t: 'ability', key: 'second_souffle' });
      else if (cls === 'clerc' && r.slots > 0 && (p.cooldown === 0 || c.hp >= hpMax * 0.3)) { if (p.cooldown === 0) zone.handle(p, { t: 'ability', key: 'soins', target: p.id }); }
      else if (r.fioles > 0) zone.handle(p, { t: 'ability', key: 'fiole' });
    }
    // Ennemis : ceux qui nous visent, sinon le plus proche à moins de 6 cases.
    const foes = [...zone.monsters.values()].filter((m) => !m.dead && m.map === p.map && (m.target === p.id || dist(m, p) < 6));
    if (foes.length) {
      foes.sort((a, b) => dist(a, p) - dist(b, p));
      // Le boss d'abord (sa mort couche les siens), s'il est à portée de marche.
      const near = foes.includes(boss) && dist(boss, p) < 8 ? boss : foes[0];
      if (cls === 'magicien' && p.cooldown === 0) {
        const groupe = foes.filter((m) => dist(m, near) < 2.2);
        if (groupe.length >= 2 && r.slots >= 2 && dist(near, p) < 10) zone.handle(p, { t: 'ability', key: 'fracassement', x: near.x, y: near.y });
        else if (groupe.length >= 2 && r.slots > 0 && dist(near, p) < 2.5) zone.handle(p, { t: 'ability', key: 'mains_brulantes', x: near.x, y: near.y });
        else if (near === boss && (r.slots > 0 || r.freeSpell > 0) && dist(boss, p) < 10) zone.handle(p, { t: 'ability', key: 'projectile_magique', target: boss.id });
      }
      // Guerrier : Fougue sur le boss. Clerc : la masse contre les morts sensibles au contondant aussi rapides que lui
      // (le sergent) ; contre les plus lents (les squelettes), il recule en lançant Flamme sacrée, comme le magicien.
      if (cls === 'guerrier' && near === boss && dist(boss, p) < 1.6 && r.actionSurge > 0) zone.handle(p, { t: 'ability', key: 'fougue' });
      // Clerc : l'arme spirituelle (deux emplacements) dès que le sergent est là, ou contre un groupe s'il reste de
      // quoi soigner ; elle frappe le dernier ennemi visé.
      if (cls === 'clerc' && !p.armeSpirituelle && p.cooldown === 0 && dist(near, p) < 10
        && ((foes.includes(boss) && r.slots >= 2) || (foes.length >= 2 && r.slots >= 4))) zone.handle(p, { t: 'ability', key: 'arme_spirituelle' });
      const masse = cls === 'clerc' && near.def.vulnerable?.includes('contondant') && (AVANT || near.def.speed >= VITESSE_JOUEUR);
      if (masse && dist(near, p) < 1.6 && p.cooldown === 0) zone.handle(p, { t: 'ability', key: 'arme', target: near.id });
      // Lanceurs de sorts (Trait de feu, Flamme sacrée : 10 cases) : on recule devant un ennemi au contact, en
      // tirant (l'attaque automatique part en marchant si la cible est à portée) ; coincé, on se bat sur place.
      // Le magicien garde ses emplacements pour le boss : tant qu'il en a, pas d'attaque automatique sur lui (elle
      // partirait avant le sort), il lance Projectile magique à chaque fois qu'il le peut.
      const sorts = cls === 'magicien' && (r.slots > 0 || r.freeSpell > 0) && near === boss;
      // Guerrier : l'arc court du sac contre les morts plus lents que lui (Levés, squelettes, la goule), en reculant
      // comme les lanceurs ; l'épée et le bouclier (la masse de frère contre qui craint le contondant) pour le sergent,
      // aussi rapide que lui, et quand il est acculé.
      const lent = cls === 'guerrier' && !AVANT && near !== boss && near.def.speed < VITESSE_JOUEUR;
      const kite = (cls !== 'guerrier' || lent) && !masse && dist(near, p) < 2.4;
      // Fuite : parmi huit directions, celle qui éloigne le plus des ennemis sans buter contre un mur.
      let fuite = null;
      if (kite) {
        let best = -1;
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4, q = { x: p.x + Math.cos(a) * 1.5, y: p.y + Math.sin(a) * 1.5 };
          if (!zone.pw(p).walkable(Math.floor(q.x), Math.floor(q.y))) continue;
          const sc = Math.min(...foes.map((m) => dist(q, m)));
          if (sc > best) { best = sc; fuite = { x: Math.cos(a), y: Math.sin(a) }; }
        }
        if (best <= dist(near, p)) fuite = null; // acculé : on se bat sur place
      }
      if (fuite) zone.handle(p, { t: 'dir', ...fuite });
      else if (p.dir) zone.handle(p, { t: 'dir', x: 0, y: 0 });
      if (cls === 'guerrier') {
        if (lent && (fuite || dist(near, p) >= 2.4)) {
          armes(p, 'arc', near);
          if (p.stance !== 'tir_arc') zone.handle(p, { t: 'ability', key: 'tir_arc', target: near.id });
          else p.target = near.id;
          continue;
        }
        armes(p, 'melee', near);
      }
      // À la masse : pas de cible (l'attaque automatique serait Flamme sacrée), on se tient au contact.
      if (masse) { if (dist(near, p) >= 1.4 && !p.path.length) zone.handle(p, { t: 'move', x: near.x, y: near.y }); }
      else if (sorts) { p.target = null; if (!fuite && dist(near, p) > 9 && !p.path.length) zone.handle(p, { t: 'move', x: near.x, y: near.y }); }
      else if (fuite) p.target = near.id; // en reculant, l'attaque automatique part si la cible est à portée
      else if (p.target !== near.id) zone.handle(p, { t: 'target', id: near.id });
      continue;
    }
    // En route.
    const next = route[0];
    if (p.dir) zone.handle(p, { t: 'dir', x: 0, y: 0 });
    if (!next) { if (!p.path.length) zone.handle(p, { t: 'move', x: boss.x, y: boss.y }); continue; }
    if (next === 'grille') {
      if (p.char.flags?.grille_crypte) route.shift();
      else if (!p.pendingDoor) zone.handle(p, { t: 'door', id: 'grille' });
      if (t - last.t > 8) { route.shift(); last = { x: p.x, y: p.y, t }; }
      continue;
    }
    if (next === 'veille') {
      route.shift();
      const tp = zone.world.temple;
      zone.changeMap(p, 'cendrefort', tp.x, tp.y + 1);
      p.inCombatFor = 0;
      zone.longRest(p);
      fiolesRetour = p.char.resources.fioles;
      fiolesAller = fiolesDepart - fiolesAvant;
      const a = C('arrivee');
      zone.changeMap(p, 'crypte', a.x, a.y);
      continue;
    }
    if (next.lire) {
      if (p.char.notes?.includes(next.lire)) { route.shift(); masseEnMain(); }
      else if (!p.pendingRead) zone.handle(p, { t: 'read', id: next.lire });
      if (t - last.t > 8) { route.shift(); last = { x: p.x, y: p.y, t }; }
      continue;
    }
    if (dist(p, next) < 1.5) { route.shift(); continue; }
    if (!p.path.length && !p.pendingDoor) zone.handle(p, { t: 'move', x: next.x, y: next.y });
    // Coincé : on passe au point suivant.
    if (t - last.t > 8) { if (dist(p, last) < 0.5) route.shift(); last = { x: p.x, y: p.y, t }; }
  }
  out.fioles = fiolesRetour === null ? fiolesDepart - p.char.resources.fioles : fiolesAller + fiolesRetour - p.char.resources.fioles;
  out.fiolesBoss = bossStart === null ? 0 : bossStart - p.char.resources.fioles;
  out.pvFin = p.dead ? 0 : p.char.hp / p.stats.hpMax;
  out.temps = t;
  out.rallies = boss.rallies ?? 0;
  out.det = det;
  out.tBoss = bossT0 === null ? 0 : t - bossT0;
  return out;
}

// Jeux d'armes du guerrier : l'arc court (à deux mains : l'épée et le bouclier vont au sac), ou l'arme de corps à
// corps et le bouclier ; la masse de frère, s'il l'a, contre qui craint le contondant.
function armes(p, jeu, near) {
  const e = p.char.equipment, inv = p.char.inventory, equip = (item, slot) => p.zone.handle(p, { t: 'equip', item, slot });
  if (jeu === 'arc') { if (e.distance?.id !== 'arc_court' && inv.arc_court) equip('arc_court', 'distance'); return; }
  const masse = !!process.env.GUERRIER_MASSE && near.def.vulnerable?.includes('contondant') && (inv.masse_frere || e.main?.id === 'masse_frere');
  const lame = masse ? 'masse_frere' : 'epee_longue';
  if (e.main?.id !== lame && inv[lame]) equip(lame, 'main');
  if (e.secondaire?.id !== 'bouclier' && inv.bouclier) equip('bouclier', 'secondaire');
}

const pct = (x) => `${Math.round(100 * x)} %`;
function rapport(cas) {
  const titre = { boss: 'Le sergent des six, frais (après le raccourci)', crypte: 'Toute la crypte depuis l’escalier, sans remonter',
    retour: 'La crypte jusqu’à la grille, repos à la Veille, retour par le raccourci jusqu’au boss' }[cas];
  console.log(`\n## ${titre} : ${N} parties par classe`);
  console.log('| classe | victoire | fioles bues (boss) | fioles bues (total) | PV en arrivant au boss | PV à la fin (victoires) | durée moyenne | morts : où |');
  console.log('|---|---|---|---|---|---|---|---|');
  const detail = [], salles = [];
  for (const cls of (process.env.CLASSES ?? Object.keys(builds).join(',')).split(',')) {
    const rs = Array.from({ length: N }, () => partie(cls, cas));
    const w = rs.filter((r) => r.win);
    const morts = {};
    for (const r of rs) if (r.mort) morts[r.mort] = (morts[r.mort] ?? 0) + 1;
    const moy = (f, l = rs) => (l.length ? l.reduce((s, r) => s + f(r), 0) / l.length : 0);
    const auBoss = rs.filter((r) => r.pvAuBoss !== null);
    const sorts = {};
    for (const r of rs) for (const [k, v] of Object.entries(r.det.sorts)) sorts[k] = (sorts[k] ?? 0) + v / N;
    const parSalle = {};
    for (const r of rs) for (const [k, v] of Object.entries(r.det.subisSalle)) parSalle[k] = (parSalle[k] ?? 0) + v / N;
    salles.push(`| ${cls} | ${Object.entries(parSalle).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ') || '—'} |`);
    detail.push(`| ${cls} | ${moy((r) => r.tBoss, auBoss).toFixed(1)} s | ${moy((r) => (r.det.bossDmg / Math.max(1, r.tBoss)) * 6, auBoss).toFixed(1)} | ${moy((r) => r.det.autresDmg, auBoss).toFixed(1)} | ${moy((r) => r.det.subisBoss, auBoss).toFixed(1)} | ${moy((r) => r.det.soins).toFixed(1)} | ${Object.entries(sorts).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ') || '—'} |`);
    console.log(`| ${cls} | ${pct(w.length / N)} | ${moy((r) => r.fiolesBoss, w).toFixed(2)} | ${moy((r) => r.fioles).toFixed(2)} | ${auBoss.length ? pct(moy((r) => r.pvAuBoss, auBoss)) : '—'} | ${w.length ? pct(moy((r) => r.pvFin, w)) : '—'} | ${Math.round(moy((r) => r.temps))} s | ${Object.entries(morts).map(([k, v]) => `${k} ${v}`).join(', ') || '—'} |`);
  }
  if (process.env.DETAIL) {
    console.log('\n| classe | durée du boss | dégâts au boss par round (6 s) | dégâts aux Levés | dégâts subis au boss | Soins lancés | emplacements dépensés |');
    console.log('|---|---|---|---|---|---|---|');
    for (const l of detail) console.log(l);
    console.log('\n| classe | dégâts subis par salle (moyenne par partie) |');
    console.log('|---|---|');
    for (const l of salles) console.log(l);
  }
}
const t0 = Date.now();
if (CAS === 'boss' || CAS === 'all') rapport('boss');
if (CAS === 'crypte' || CAS === 'all') rapport('crypte');
if (CAS === 'retour' || CAS === 'all') rapport('retour');
console.log(`\n(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
