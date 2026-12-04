// Simulation Monte-Carlo de l'équilibrage (lot 6b), sur le modèle de la revue du POC (docs/BACKLOG.md, design-1) :
// rounds de 2 s, monstres tous au contact, fuite des vivants à 25 % de leurs PV ; ni pause tactique, ni terrain, ni
// clochette, ni repli : une borne basse. Étendu :
//  - expéditions : plusieurs combats à la suite, sans repos à la Veille entre eux ;
//  - règles « avant » : repos court entre deux combats (+50 % des PV max, +1 Second souffle), 2 potions au départ,
//    clerc à la masse ; règles « après » : aucun PV hors combat, fioles de cendre, clerc à la Flamme sacrée.
//  - le clerc lance Soins (2d8 + Sag) sous 50 % de ses PV, dans les deux cas (sim3 ne le modélisait pas).
// Usage : node tools/simulation/combats.mjs [N combats par cas, 4000] [all|quete|camps]
const ROOT = new URL('../../', import.meta.url).href;
const { buildCharacter, deriveStats, roll, d20, mod, cantripDice, maxResources, ABILITY_DEFS } = await import(ROOT + 'shared/rules.js');
const { MONSTERS } = await import(ROOT + 'shared/monsters.js');
const N = Number(process.argv[2] ?? 4000);
const builds = {
  guerrier: { name: 'Test', species: 'humain', cls: 'guerrier', background: 'soldat', scores: { for: 15, dex: 13, con: 14, int: 8, sag: 10, cha: 12 }, bonus: { plus2: 'for', plus1: 'con' } },
  magicien: { name: 'Test', species: 'elfe', cls: 'magicien', background: 'sage', scores: { for: 8, dex: 13, con: 14, int: 15, sag: 12, cha: 10 }, bonus: { plus2: 'int', plus1: 'con' } },
  clerc: { name: 'Test', species: 'nain', cls: 'clerc', background: 'acolyte', scores: { for: 13, dex: 12, con: 14, int: 8, sag: 15, cha: 10 }, bonus: { plus2: 'sag', plus1: 'cha' } },
};
const atk = (bonus, ac) => { const r = d20(); return { hit: r === 20 || (r !== 1 && r + bonus >= ac), crit: r === 20 }; };
const FIOLE = ABILITY_DEFS.fiole ?? { dice: [2, 4], bonus: 2 };

// Personnage pour une expédition. regles : 'avant' | 'apres'.
function hero(cls, level, regles) {
  const c = buildCharacter(builds[cls]); c.level = level;
  const s = deriveStats(c);
  const r = maxResources(c);
  return { cls, level, s, hp: s.hpMax, regles, slots: r.slots + (r.freeSpell ?? 0), sw: r.secondWind,
    potions: regles === 'avant' ? 2 : 0, swMax: r.secondWind, sag: mod(c.scores.sag), fioles: regles === 'apres' ? r.fioles : 0, usedHeal: 0 };
}

function fight(h, type, n) {
  const { s, level, cls } = h;
  const def = MONSTERS[type];
  const mons = Array.from({ length: n }, () => { const v = roll(def.hp[0], def.hp[1]) + def.hp[2]; return { hp: v, max: v }; });
  const ranged = cls === 'magicien' || (cls === 'clerc' && h.regles === 'apres');
  let t = 0;
  while (h.hp > 0 && mons.some((m) => m.hp > 0) && t < 200) {
    t++;
    const low = h.hp < s.hpMax * 0.5;
    // Soins rapides (action instantanée) : Second souffle, puis fiole ou potion.
    if (low && h.sw > 0) { h.sw--; h.hp += roll(1, 10) + level; }
    else if (low && h.fioles > 0) { h.fioles--; h.usedHeal++; h.hp += roll(FIOLE.dice[0], FIOLE.dice[1]) + FIOLE.bonus; }
    else if (low && h.potions > 0) { h.potions--; h.usedHeal++; h.hp += roll(2, 4) + 2; }
    h.hp = Math.min(h.hp, s.hpMax);
    const tgt = mons.find((m) => m.hp > 0);
    const approche = t === 1 && ranged; // à distance : seul le sort mineur (Mains brûlantes est un cône au contact)
    if (approche && cls === 'magicien') { const r = atk(s.spellAttack, def.ac); if (r.hit) tgt.hp -= roll(cantripDice(level) * (r.crit ? 2 : 1), 10); }
    else if (cls === 'magicien') {
      const alive = mons.filter((m) => m.hp > 0);
      if (h.slots > 0 && alive.length >= 2) { h.slots--; const d = roll(3, 6); for (const m of alive.slice(0, 3)) { const sv = d20() + 2; m.hp -= sv >= 13 ? Math.floor(d / 2) : d; } }
      else if (h.slots > 0 && tgt.hp > 6) { h.slots--; tgt.hp -= 3 * (roll(1, 4) + 1); }
      else { const r = atk(s.spellAttack, def.ac); if (r.hit) tgt.hp -= roll(cantripDice(level) * (r.crit ? 2 : 1), 10); }
    } else if (cls === 'clerc' && h.hp < s.hpMax * 0.5 && h.slots > 0) {
      h.slots--; h.hp = Math.min(s.hpMax, h.hp + roll(2, 8) + h.sag); // Soins : prend l'action du round
    } else if (cls === 'clerc' && h.regles === 'apres') {
      // Flamme sacrée : jet de Dex (score 10 par défaut dans shared/monsters.js) contre le DD des sorts.
      const save = d20() + mod(def.saves?.dex ?? 10);
      if (save < s.spellDC) tgt.hp -= roll(cantripDice(level), 8);
    } else {
      const r = atk(s.weaponAttack, def.ac);
      if (r.hit) { const k = s.weapon.dice[0] * (r.crit ? 2 : 1); let d = roll(k, s.weapon.dice[1]); if (cls === 'guerrier') d = Math.max(d, roll(k, s.weapon.dice[1])); tgt.hp -= Math.max(1, d + s.weaponDmgMod); }
    }
    if (!def.undead) for (const m of mons) if (m.hp > 0 && !m.fled && m.hp <= m.max * 0.25) { m.fled = true; m.hp = 0; }
    // Attaque automatique à distance (Trait de feu, Flamme sacrée, 10 cases) : le premier sort part pendant que les
    // monstres approchent (aggro 5 à 7 cases, 2 à 4,5 cases par seconde), avant qu'ils ne frappent.
    if (t === 1 && ranged) continue;
    for (const m of mons) {
      if (m.hp <= 0) continue;
      const r = atk(def.attack.bonus, s.ac); if (r.hit) h.hp -= roll(def.attack.dice[0] * (r.crit ? 2 : 1), def.attack.dice[1]) + def.attack.dmgBonus;
    }
  }
  return h.hp > 0;
}

// Entre deux combats : avant, le repos court automatique (+50 % des PV max, +1 Second souffle) ; après, rien.
function between(h) {
  if (h.regles !== 'avant') return;
  h.hp = Math.min(h.s.hpMax, h.hp + Math.ceil(h.s.hpMax / 2));
  h.sw = Math.min(h.swMax, h.sw + 1);
}

function expedition(cls, level, regles, fights) {
  const h = hero(cls, level, regles);
  for (let i = 0; i < fights.length; i++) {
    if (i) between(h);
    if (!fight(h, ...fights[i])) return { win: false, used: h.usedHeal, hp: 0 };
  }
  return { win: true, used: h.usedHeal, hp: h.hp / h.s.hpMax };
}

function run(label, level, fights) {
  console.log(`\n## ${label} (niveau ${level}) : ${fights.map(([t, n]) => `${n} ${t}`).join(' puis ')}`);
  console.log('| classe | avant : réussite | avant : potions bues | après : réussite | après : fioles bues | après : PV à la fin |');
  console.log('|---|---|---|---|---|---|');
  for (const cls of Object.keys(builds)) {
    const out = {};
    for (const regles of ['avant', 'apres']) {
      let w = 0, used = 0, hp = 0;
      for (let i = 0; i < N; i++) { const e = expedition(cls, level, regles, fights); if (e.win) { w++; hp += e.hp; } used += e.used; }
      out[regles] = { w: (100 * w / N).toFixed(0), used: (used / N).toFixed(2), hp: (100 * hp / Math.max(1, w)).toFixed(0) };
    }
    console.log(`| ${cls} | ${out.avant.w} % | ${out.avant.used} | ${out.apres.w} % | ${out.apres.used} | ${out.apres.hp} % |`);
  }
}

const scenarios = (process.argv[3] ?? 'all');
// Avant : la quête de Hugues envoyait vers les meutes (3 loups à abattre, la plus proche en compte 3).
if (scenarios === 'all' || scenarios === 'quete') {
  run('Première quête, avant : la meute la plus proche (3 loups)', 1, [['loup', 3]]);
  run('Première quête, après : les deux loups isolés de la porte nord, à la suite', 1, [['loup', 1], ['loup', 1]]);
}
if (scenarios === 'all' || scenarios === 'camps') {
  run('Première meute (2 loups)', 1, [['loup', 2]]);
  run('Première meute (2 loups)', 2, [['loup', 2]]);
  run('Expédition niveau 2 : meute de 3, puis premier camp gobelin (3)', 2, [['loup', 3], ['gobelin', 3]]);
  run('Expédition niveau 3 : second camp gobelin (4)', 3, [['gobelin', 4]]);
  run('Expédition niveau 3 : grande meute (4 loups), puis second camp gobelin (4)', 3, [['loup', 4], ['gobelin', 4]]);
  run('Expédition niveau 3 : ruines (3 squelettes, 3 Levés, la goule)', 3, [['squelette', 3], ['zombie', 3], ['goule', 1]]);
  run('Ruines, ancien réglage (5 squelettes, 4 Levés)', 3, [['squelette', 5], ['zombie', 4]]);
}
