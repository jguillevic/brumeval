// Fiche de personnage façon Baldur's Gate : grand portrait peint, caractéristiques, sauvegardes, combat,
// ressources, équipement porté (« poupée ») et or. Une colonne sur téléphone, deux sur grand écran.
import { STAGES, communionStage } from '../shared/communion.js';
import { REP_MAX, reputationLabel, reputationOf } from '../shared/commerce.js';
import {
  ABILITIES, ABILITY_LABELS, ABILITY_DEFS, ARMORS, ARMOR_CATS, BACKGROUNDS, CLASSES, ITEMS, MASTERIES, SPECIES, WEAPONS, WEAPON_PROPS,
  cantripDice, fmtMod, mod, portraitOf,
} from '../shared/rules.js';
import { EMPLACEMENTS } from '../shared/equipement.js';
import { accorder } from '../shared/grammaire.js';
import { SUBCLASSES, choiceLabel, pendingLevel, subclassOf } from '../shared/niveaux.js';
import { iconeObjet } from './icones-objets.js';
import { cendres } from '../shared/cendre.js';
import { charPortraitUrl, focusPosition } from './ui-portraits.js';
import { boutonFermerHtml } from './ui-fermer.js';

const ABBR = { for: 'FOR', dex: 'DEX', con: 'CON', int: 'INT', sag: 'SAG', cha: 'CHA' };
// Maîtrise des jets de sauvegarde par classe (SRD 5.2.1).
export const SAVE_PROFS = { guerrier: ['for', 'con'], magicien: ['int', 'sag'], clerc: ['sag', 'cha'] };
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function sheetHtml(c, s, calHtml = '') {
  const cls = CLASSES[c.cls];
  const prof = s.prof;
  const saves = SAVE_PROFS[c.cls] ?? [];
  // Cendre (shared/cendre.js) : vers le prix du niveau suivant, à consacrer à la Veille.
  const cout = s.nextLevelCost;
  const xpPct = cout ? Math.max(0, Math.min(100, (c.cendre / cout) * 100)) : 100;
  const url = charPortraitUrl(c);
  // Progression (shared/niveaux.js) : choix validés niveau par niveau, et ce qui attend encore.
  const sub = subclassOf(c) && SUBCLASSES[subclassOf(c)];
  const ups = Object.entries(c.levelUps ?? {}).filter(([, x]) => Object.keys(x).length).sort((a, b) => a[0] - b[0]);
  const pend = pendingLevel(c);
  const prog = ups.map(([l, x]) => `<li><span>Niveau ${l}</span><b>${esc(choiceLabel(c, x))}</b></li>`).join('')
    + (pend ? `<li class="pending"><span>Niveau ${pend}</span><b>à valider : touchez l’étoile du portrait</b></li>` : '');
  const r = c.resources ?? {}, mr = s.maxResources;
  const repVal = reputationOf(c), rep = reputationLabel(repVal); // réputation du bourg (shared/commerce.js)

  const stats = ABILITIES.map((a) => `<div class="stat" title="${ABILITY_LABELS[a]}"><span class="ab">${ABBR[a]}</span><span class="full">${ABILITY_LABELS[a]}</span><b class="mod">${fmtMod(mod(c.scores[a]))}</b><span class="sc">${c.scores[a]}</span></div>`).join('');
  const saveRows = ABILITIES.map((a) => {
    const p = saves.includes(a);
    return `<li class="${p ? 'prof' : ''}"><i class="pip" aria-hidden="true"></i><span>${ABILITY_LABELS[a]}</span><b>${fmtMod(mod(c.scores[a]) + (p ? prof : 0))}</b></li>`;
  }).join('');

  const w = s.weapon;
  const wRow = (name, atk, x, dm, note = '') => `<tr><th>${esc(name)}</th><td>${fmtMod(atk)} au toucher${note}<br><small>${x.dice[0]}d${x.dice[1]}${dm ? fmtMod(dm) : ''} ${x.dmgType}</small></td></tr>`;
  const combat = [wRow(`${w.name}${w.twoHands ? ' (à deux mains)' : ''}`, s.weaponAttack, w, s.weaponDmgMod, s.weaponProficient === false ? ' <small>(sans maîtrise)</small>' : '')];
  if (s.offhand) combat.push(wRow(`${s.offhand.weapon.name} (main secondaire)`, s.offhand.attack, s.offhand.weapon, s.offhand.dmgMod));
  if (s.ranged) combat.push(wRow(s.ranged.weapon.name, s.ranged.attack, s.ranged.weapon, s.ranged.dmgMod, s.ranged.proficient ? '' : ' <small>(sans maîtrise)</small>'));
  const autoDef = ABILITY_DEFS[cls.auto];
  if (autoDef && autoDef.kind !== 'weapon') {
    const n = autoDef.cantrip ? cantripDice(c.level) : autoDef.dice[0];
    const how = autoDef.kind === 'spell_save' ? `JS ${ABILITY_LABELS[autoDef.save]} DD ${s.spellDC}` : `${fmtMod(s.spellAttack)} au toucher`;
    combat.push(`<tr><th>${autoDef.name}</th><td>${how}<br><small>${n}d${autoDef.dice[1]} ${autoDef.dmgType}</small></td></tr>`);
  }
  for (const id of Object.values(cls.abilities)) {
    const d = ABILITY_DEFS[id];
    if (!d?.dice || d.kind === 'self_heal' || id === cls.auto) continue;
    const n = d.cantrip ? cantripDice(c.level) : d.dice[0];
    const how = d.kind === 'spell_save' ? `JS ${ABILITY_LABELS[d.save]} DD ${s.spellDC}` : d.kind === 'auto_hit' ? `${d.darts} projectiles, touche toujours` : d.kind === 'heal' ? 'soigne un allié' : `${fmtMod(s.spellAttack)} au toucher`;
    combat.push(`<tr><th>${d.name}</th><td>${how}<br><small>${d.darts ? `${d.darts} × ` : ''}${n}d${d.dice[1]}${d.bonus ? `+${d.bonus}` : ''}${d.kind === 'heal' ? ` ${fmtMod(mod(c.scores[cls.primary]))} PV` : ` ${d.dmgType ?? ''}`}</small></td></tr>`);
  }
  if (mr.slots) combat.push(`<tr><th>Sorts (${ABILITY_LABELS[cls.primary]})</th><td>attaque ${fmtMod(s.spellAttack)} · DD ${s.spellDC}</td></tr>`);

  const res = [];
  const pips = (have, max) => `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < have ? 'on' : ''}"></i>`).join('')}</span>`;
  if (mr.slots) res.push(['Emplacements de sorts', r.slots ?? 0, mr.slots]);
  if (mr.freeSpell) res.push([`Sort du don (${ABILITY_DEFS[BACKGROUNDS[c.background].feat === 'initie_clerc' ? 'soins' : 'projectile_magique'].name})`, r.freeSpell ?? 0, mr.freeSpell]);
  if (mr.secondWind) res.push(['Second souffle', r.secondWind ?? 0, mr.secondWind]);
  if (mr.actionSurge) res.push(['Fougue', r.actionSurge ?? 0, mr.actionSurge]);
  if (mr.fioles) res.push(['Fioles de cendre', r.fioles ?? 0, mr.fioles]);
  if (mr.inspiration) res.push(['Inspiration héroïque', r.inspiration ?? 0, mr.inspiration]);
  if (mr.relentless) res.push(['Endurance implacable', r.relentless ?? 0, mr.relentless]);
  const resHtml = res.map(([n, h, m]) => `<li><span>${n}</span>${m <= 12 ? pips(h, m) : `<b>${h} / ${m}</b>`}</li>`).join('');

  // Poupée : ce qui est porté (shared/equipement.js) ; on équipe depuis le mannequin du sac.
  const slot = (label, ico, name, note = '') => `<div class="doll-slot${name ? '' : ' empty'}"><span class="doll-ico">${ico}</span><span class="doll-txt"><small>${label}</small>${name ? esc(name) : '—'}${note ? `<em>${note}</em>` : ''}</span></div>`;
  const eq = c.equipment ?? {};
  const noteOf = (id) => {
    const it = ITEMS[id];
    const a = it.armor && ARMORS[it.armor];
    if (a?.cat === 'bouclier') return `+${a.bonus} CA`;
    if (a) return `${ARMOR_CATS[a.cat]} · CA ${a.base}${a.dexMax > 0 ? ` + Dex${a.dexMax < 99 ? ` (max ${a.dexMax})` : ''}` : ''}${a.discretion ? ' · bruyante' : ''}`;
    const wp = it.weapon && WEAPONS[it.weapon];
    if (wp) return [wp.mastery && MASTERIES[wp.mastery].split(' : ')[0], ...(wp.props ?? []).filter((p) => p !== 'munitions').map((p) => WEAPON_PROPS[p])].filter(Boolean).join(' · ');
    return '';
  };
  const doll = Object.entries(EMPLACEMENTS).filter(([k]) => eq[k]?.id || ['main', 'secondaire', 'torse'].includes(k))
    .map(([k, e]) => { const id = eq[k]?.id; return slot(e.nom, id ? iconeObjet(id) : '', id ? ITEMS[id].name : '', id ? noteOf(id) : ''); }).join('')
    + (s.armor?.heavy ? '<p class="doll-warn">Armure trop lourde pour votre Force : vous avancez moins vite.</p>' : '')
    + (s.armor?.stealthDis ? '<p class="doll-warn">Armure bruyante : désavantage en Discrétion.</p>' : '');

  return `<div class="sheet-page">${boutonFermerHtml()}
  <div class="sh-cols">
    <div class="sh-left">
      <figure class="sh-portrait">${url ? `<img src="${url}" alt="Portrait de ${esc(c.name)}" style="object-position:${focusPosition(portraitOf(c))}">` : `<div class="pf-fallback" aria-hidden="true">${esc(c.name.charAt(0).toUpperCase())}</div>`}<span class="sh-lvl" title="Niveau">${c.level}</span></figure>
      <div class="vitals">
        <div class="vital ac"><b>${s.ac}</b><span>Armure</span></div>
        <div class="vital hp"><b>${Math.max(0, c.hp)}<small>/${s.hpMax}</small></b><span>Points de vie</span></div>
        <div class="vital"><b>${fmtMod(prof)}</b><span>Maîtrise</span></div>
      </div>
      <h4 class="eq-h">Équipement</h4>
      <div class="doll">${doll}
        <div class="doll-slot gold"><span class="doll-ico">${iconeObjet('cendre')}</span><span class="doll-txt"><small>Cendre</small>${cendres(c.cendre)}</span></div>
      </div>
    </div>
    <div class="sh-right">
      <header class="sh-head"><div class="sh-name">${esc(c.name)}</div>
        <div class="sh-sub">${SPECIES[c.species].name} · ${cls.name}${sub ? ` (${sub.name})` : ''} de niveau ${c.level} · ${BACKGROUNDS[c.background].name}</div></header>
      <div class="sh-xp" title="Cendre"><div class="sh-xp-bar"><i style="width:${xpPct.toFixed(1)}%"></i></div><small>${cout ? `Cendre : ${c.cendre} sur les ${cout} du niveau ${c.level + 1}${c.cendre >= cout ? ', à consacrer à la Veille' : ''}` : `Cendre : ${c.cendre}`}</small></div>
      <div class="orn-rule" aria-hidden="true"></div>
      <div class="stat-block">${stats}</div>
      <h4>Jets de sauvegarde</h4>
      <ul class="saves">${saveRows}</ul>
      <h4>Combat</h4>
      <table class="combat">${combat.join('')}</table>
      ${resHtml ? `<h4>Ressources</h4><ul class="sh-res">${resHtml}</ul>` : ''}
      ${prog ? `<h4>Progression</h4><ul class="sh-prog">${prog}</ul>${sub ? `<p><b>${sub.feature}</b> — ${sub.desc}</p>` : ''}` : ''}
      <h4>Don d’origine</h4><p><b>${s.feat.name}</b> — ${s.feat.desc}</p>
      <h4>${SPECIES[c.species].name}</h4><p>${SPECIES[c.species].trait}</p>
      ${communionStage(c) ? `<h4>Communion</h4><p>${STAGES.slice(1, communionStage(c) + 1).map((st) => `<b>${st.name}</b> — ${accorder(st.sign, c)}`).join("<br>")}</p>` : ""}
      <h4>Réputation du bourg</h4><p class="sh-rep"><b>${rep.name}</b> <small>(${repVal} / ${REP_MAX})</small><span class="sh-rep-bar" aria-hidden="true"><i style="width:${((repVal / REP_MAX) * 100).toFixed(0)}%"></i></span><small>${rep.desc}</small></p>
      <h4>Registre des vivants</h4><p>Inscrit par Hugues le Veilleur${c.chapter ? ` · chapitre ${esc(c.chapter)}` : ''}<br><small>${c.deaths ? `En marge : « rendu${accorder('{e}', c)} ${c.deaths} fois ».` : 'Pas encore de note en marge.'}</small></p>
      ${calHtml}
    </div>
  </div></div>`;
}
