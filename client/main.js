import {
  ABILITIES, ABILITY_LABELS, ABILITY_DEFS, BACKGROUNDS, CLASSES, FEATS, ITEMS, MASTERIES, POINT_BUY_BUDGET,
  SPECIES, WEAPONS, XP_TABLE, acFor, finalScores, fmtMod, hpMaxFor, mod, pointBuyCost, validateCreation,
} from '../shared/rules.js';
import { LORE_ITEMS, LORE_OBJECTS } from '../shared/lore.js';
import { ordinal } from '../shared/calendar.js';
import { buildingAt } from '../shared/map.js';

import { startGame } from './scene.js';
import { icon } from './icons.js';
import { audio, themeFor } from './audio.js';
import { gfxMode, setGfxMode } from './pixelart.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of children) e.append(c);
  return e;
};

// Mode solo (démo jouable hors ligne : le serveur tourne dans la page).
const SOLO = import.meta.env.MODE === 'solo';
const TOUCH = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
if (TOUCH) document.body.classList.add('touch');

// ------------------------------------------------------------------ réseau
const net = {
  ws: null, handlers: {}, local: null,
  ready() { return this.local || this.ws?.readyState === 1; },
  async connect() {
    if (SOLO) {
      const { createLocalNet } = await import('./local-net.js');
      this.local = createLocalNet((m) => this.handlers[m.t]?.(m));
      return;
    }
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws`);
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('Serveur injoignable.'));
      ws.onclose = () => { if (game.started) showError('Connexion perdue. Rechargez la page.', true); };
      ws.onmessage = (e) => { const m = JSON.parse(e.data); net.handlers[m.t]?.(m); };
      this.ws = ws;
    });
  },
  send(msg) {
    if (this.local) this.local.send(msg);
    else if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  },
};

const game = { started: false, self: null, stats: null, scene: null, state: null };

function showError(text, inGame = false) {
  if (inGame) addLog(text, 'bad');
  else $('#lobby-error').textContent = text;
}

// ------------------------------------------------------------------ accueil
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
  $('#login-form').classList.toggle('hidden', b.dataset.tab !== 'login');
  $('#create-form').classList.toggle('hidden', b.dataset.tab !== 'create');
  $('#lobby-error').textContent = '';
}));

const creation = {
  cls: 'guerrier', species: 'humain', background: 'soldat',
  scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 },
  bonus: { mode: 'deux', plus2: 'for', plus1: 'con' },
};
const RECOMMENDED = {
  guerrier: { scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, background: 'soldat', bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } },
  magicien: { scores: { for: 8, dex: 14, con: 13, int: 15, sag: 12, cha: 10 }, background: 'sage', bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } },
  clerc: { scores: { for: 14, dex: 10, con: 13, int: 8, sag: 15, cha: 12 }, background: 'acolyte', bonus: { mode: 'deux', plus2: 'sag', plus1: 'int' } },
};

function choiceButtons(container, entries, key, onPick) {
  container.replaceChildren(...entries.map(([id, title, desc]) => {
    const b = el('button', { type: 'button', className: `choice${creation[key] === id ? ' selected' : ''}` },
      el('b', { textContent: title }), el('small', { textContent: desc }));
    b.addEventListener('click', () => { creation[key] = id; onPick?.(id); renderCreation(); });
    return b;
  }));
}

function renderCreation() {
  choiceButtons($('#class-choices'), Object.entries(CLASSES).map(([id, c]) => [id, c.name, `${c.desc} (dé de vie d${c.hitDie})`]), 'cls', (id) => {
    const r = RECOMMENDED[id];
    creation.scores = { ...r.scores }; creation.background = r.background; creation.bonus = { ...r.bonus };
  });
  choiceButtons($('#species-choices'), Object.entries(SPECIES).map(([id, s]) => [id, s.name, s.trait]), 'species');
  choiceButtons($('#background-choices'), Object.entries(BACKGROUNDS).map(([id, b]) => [id, b.name,
    `${b.abilities.map((a) => ABILITY_LABELS[a]).join(', ')} · Don : ${FEATS[b.feat].name}`]), 'background', (id) => {
    const ab = BACKGROUNDS[id].abilities;
    creation.bonus = { mode: 'deux', plus2: ab[0], plus1: ab[1] };
  });

  // Bonus d'historique (+2/+1 ou +1/+1/+1).
  const bg = BACKGROUNDS[creation.background];
  const sel = (field) => {
    const s = el('select');
    for (const a of bg.abilities) s.append(el('option', { value: a, textContent: ABILITY_LABELS[a], selected: creation.bonus[field] === a }));
    s.addEventListener('change', () => { creation.bonus[field] = s.value; renderCreation(); });
    return s;
  };
  const mode = el('select');
  mode.append(el('option', { value: 'deux', textContent: '+2 / +1', selected: creation.bonus.mode !== 'trois' }),
    el('option', { value: 'trois', textContent: '+1 / +1 / +1', selected: creation.bonus.mode === 'trois' }));
  mode.addEventListener('change', () => { creation.bonus.mode = mode.value; renderCreation(); });
  $('#bonus-row').replaceChildren(el('span', { textContent: 'Bonus d\'historique :' }), mode,
    ...(creation.bonus.mode === 'trois' ? [] : [el('span', { textContent: '+2' }), sel('plus2'), el('span', { textContent: '+1' }), sel('plus1')]));

  // Achat de points.
  const left = POINT_BUY_BUDGET - pointBuyCost(creation.scores);
  $('#points-left').textContent = `— achat de points : ${left} / ${POINT_BUY_BUDGET} restants`;
  const valid = validateCreation({ ...creation, name: 'Test' }).ok;
  const fin = valid ? finalScores(creation) : creation.scores;
  $('#scores').replaceChildren(...ABILITIES.map((a) => {
    const minus = el('button', { type: 'button', textContent: '−' });
    const plus = el('button', { type: 'button', textContent: '+' });
    minus.onclick = () => { if (creation.scores[a] > 8) { creation.scores[a]--; renderCreation(); } };
    plus.onclick = () => {
      if (creation.scores[a] >= 15) return;
      creation.scores[a]++;
      if (pointBuyCost(creation.scores) > POINT_BUY_BUDGET) creation.scores[a]--;
      renderCreation();
    };
    const bonus = fin[a] - creation.scores[a];
    return el('div', { className: 'score' }, el('span', { className: 'lbl', textContent: ABILITY_LABELS[a] }), minus,
      el('span', { className: 'val', innerHTML: `${fin[a]} <small>${bonus ? `(+${bonus})` : ''}</small> ${fmtMod(mod(fin[a]))}` }), plus);
  }));

  // Résumé.
  if (valid) {
    const c = { ...creation, scores: fin, level: 1 };
    const cls = CLASSES[creation.cls];
    const w = WEAPONS[cls.weapon];
    $('#summary').innerHTML = `<b>${cls.name} ${SPECIES[creation.species].name.toLowerCase()}, ${BACKGROUNDS[creation.background].name.toLowerCase()}</b> —
      PV <b>${hpMaxFor(c)}</b> · CA <b>${acFor(c)}</b> (${cls.armor.name}) · Arme : ${w.name} ${w.dice[0]}d${w.dice[1]} (${MASTERIES[w.mastery]})<br>
      Don d'origine : <b>${FEATS[BACKGROUNDS[creation.background].feat].name}</b> — ${FEATS[BACKGROUNDS[creation.background].feat].desc}<br>
      Capacités : ${[cls.auto, ...Object.values(cls.abilities)].map((id) => ABILITY_DEFS[id].name).join(', ')}`;
  }
}
renderCreation();

if (SOLO) setupSoloLobby();
async function setupSoloLobby() {
  const { loadSave } = await import('./local-net.js');
  document.querySelectorAll('input[name=password]').forEach((i) => { i.required = false; i.closest('label').classList.add('hidden'); });
  $('#create-form .grid2').style.gridTemplateColumns = '1fr';
  const save = loadSave();
  const note = $('#solo-note');
  note.classList.remove('hidden');
  if (save) {
    $('.tabs button[data-tab=login]').textContent = 'Continuer';
    const nameInput = $('#login-form input[name=name]');
    nameInput.value = save.name; nameInput.readOnly = true;
    $('#login-form button[type=submit]').textContent = `Reprendre avec ${save.name} (niv. ${save.level})`;
    note.textContent = `Démo solo : la partie est enregistrée dans ce navigateur. Créer un nouveau personnage remplacera ${save.name}.`;
  } else {
    $('.tabs button[data-tab=login]').classList.add('hidden');
    $('.tabs button[data-tab=create]').click();
    note.textContent = 'Démo solo : pas de compte, la partie est enregistrée dans ce navigateur.';
  }
}

async function enter(msg) {
  audio.unlock(); // le clic sur « Entrer » autorise le son
  $('#lobby-error').textContent = '';
  try {
    if (!net.ready()) await net.connect();
    net.send(msg);
  } catch (e) { showError(e.message); }
}

$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  enter({ t: 'login', name: f.get('name'), password: f.get('password') || 'solo' });
});
$('#create-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const character = { ...creation, name: f.get('name') };
  const v = validateCreation(character);
  if (!v.ok) return showError(v.errors.join(' '));
  enter({ t: 'create', password: f.get('password') || 'solo', character });
});

// ------------------------------------------------------------------ messages serveur
net.handlers.error = (m) => showError(m.error, game.started);
net.handlers.welcome = () => {
  $('#lobby').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  game.started = true;
  game.scene = startGame($('#game'), {
    onClickGround: (x, y) => { closePanels(); net.send({ t: 'move', x, y }); },
    onClickMonster: (id) => net.send({ t: 'target', id }),
    onClickLoot: (id) => net.send({ t: 'pickup', id }),
    onClickPlayer: (id) => { game.allyTarget = id; addLog('Allié sélectionné pour vos soins.', 'system'); },
    onClickNpc: (id) => net.send({ t: 'talk', id }),
    onThunder: () => audio.sfx('tonnerre'),
    onClickLore: (id) => net.send({ t: 'read', id }),
  });
};
net.handlers.self = (m) => {
  if (m.dead && !game.wasDead) audio.sfx('mort');
  game.wasDead = m.dead;
  game.self = m.char; game.stats = m.stats; game.myId = m.id;
  game.scene?.setMyId(m.id, m.char.name);
  $('#death').classList.toggle('hidden', !m.dead);
  renderHud();
};
net.handlers.state = (m) => {
  game.state = m;
  game.scene?.applyState(m);
  const period = m.cal?.period ?? 'jour';
  game.cal = m.cal; game.meteo = m.meteo;
  audio.play(themeFor({ inCombat: m.me.inCombat, region: m.me.region, night: period === 'nuit' }));
  // Ambiance spatialisée : le joueur est l'auditeur (position, bâtiment où il se trouve).
  const me = m.players.find((p) => p.id === game.myId);
  if (me) audio.setListener(me.x, me.y, buildingAt(me.x, me.y), { hour: m.hour, period, npcs: m.npcs, world: game.scene?.world });
  audio.setWeather(m.meteo, !!game.scene?.space);
  const h = Math.floor(m.hour ?? 0);
  const periodName = { aube: 'aube', jour: 'jour', soir: 'crépuscule', nuit: 'nuit' }[period];
  const temps = m.meteo && m.meteo.intensity > 0.2 ? `, ${m.meteo.name}` : '';
  $('#h-region').textContent = `${m.me.region} · ${h}h, ${periodName}${temps}${m.me.inCombat ? ' · en combat' : ''}`;
  $('#rest-btn').classList.toggle('hidden', !m.me.nearTemple);
  const auto = document.querySelector('.slot.auto .cd');
  if (auto) auto.style.height = `${Math.min(100, (m.me.cooldown / 2) * 100)}%`;
};
net.handlers.fx = (m) => {
  game.scene?.showFx(m);
  if (m.dst === game.myId && m.kind !== 'heal' && m.kind !== 'miss') audio.sfx('blesse');
  else if (m.kind === 'heal' && m.dst === game.myId) audio.sfx('soin');
  else if (m.src === game.myId) audio.sfx(m.kind === 'crit' ? 'critique' : m.kind === 'miss' ? 'rate' : 'coup');
};
net.handlers.bark = (m) => {
  game.scene?.showBark(m.id, m.text);
  audio.sfx('parole');
  if (!m.ambient) addLog(`${m.name} : « ${m.text} »`, 'npc'); // les causeries entre villageois restent dans les bulles
};
net.handlers.dialogue = (m) => openDialogue(m);
net.handlers.reading = (m) => { if (m.isNew) audio.sfx('fragment'); openReading(m); };
net.handlers.log = (m) => {
  addLog(m.text, m.kind);
  if (m.kind === 'loot') audio.sfx('or');
  if (m.kind === 'level' && m.text.startsWith('Niveau')) audio.sfx('niveau');
};
net.handlers.chat = (m) => {
  const line = el('div');
  if (m.from) line.append(el('b', { textContent: `${m.from} : ` }), m.text);
  else { line.className = 'sys'; line.textContent = m.text; }
  const box = $('#chat-lines');
  box.append(line);
  while (box.children.length > 100) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
  if (TOUCH && !$('#chat').classList.contains('open') && m.from) {
    game.unread = (game.unread ?? 0) + 1;
    $('#chat-badge').textContent = game.unread;
    $('#chat-badge').classList.remove('hidden');
  }
};

const TOAST_KINDS = new Set(['crit', 'bad', 'good', 'heal', 'xp', 'level', 'loot', 'warn', 'system']);
function toast(text, kind) {
  const box = $('#toasts');
  const t = el('div', { className: `k-${kind}`, textContent: text });
  box.append(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { t.style.opacity = '0'; }, 2600);
  setTimeout(() => t.remove(), 3300);
}
function addLog(text, kind = 'info') {
  if (TOUCH && TOAST_KINDS.has(kind) && !$('#log').classList.contains('open')) toast(text, kind);
  const box = $('#log');
  box.append(el('div', { className: `k-${kind}`, textContent: text }));
  while (box.children.length > 150) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
}

// ------------------------------------------------------------------ HUD
function renderHud() {
  const c = game.self, s = game.stats;
  if (!c) return;
  $('#h-name').textContent = c.name;
  $('#h-level').textContent = `${CLASSES[c.cls].name} niv. ${c.level}`;
  $('#h-hp').textContent = `${Math.max(0, c.hp)} / ${s.hpMax} PV · CA ${s.ac}`;
  $('#h-hp-fill').style.width = `${Math.max(0, (c.hp / s.hpMax) * 100)}%`;
  const lo = XP_TABLE[c.level - 1], hi = XP_TABLE[c.level] ?? lo;
  $('#h-xp-fill').style.width = `${hi > lo ? ((c.xp - lo) / (hi - lo)) * 100 : 100}%`;
  const r = c.resources, mr = s.maxResources;
  const parts = [`XP ${c.xp}${s.nextXp ? ` / ${s.nextXp}` : ''}`, `${c.gold} po`];
  if (mr.slots) parts.push(`Sorts <b>${r.slots}/${mr.slots}</b>`);
  if (mr.secondWind) parts.push(`Second souffle <b>${r.secondWind}/${mr.secondWind}</b>`);
  if (mr.inspiration) parts.push(`Inspiration <b>${r.inspiration}</b>`);
  if (mr.relentless) parts.push(`Endurance <b>${r.relentless}</b>`);
  $('#h-res').innerHTML = parts.join(' · ');
  renderHotbar();
  if (!$('#sheet').classList.contains('hidden')) renderSheet();
  renderBag();
  renderNotes();
  requestAnimationFrame(layoutHud);
}

function renderHotbar() {
  const c = game.self;
  const cls = CLASSES[c.cls];
  const slots = [['A', cls.auto, true], ['1', cls.abilities[1]], ['2', cls.abilities[2]], ['9', 'potion']];
  $('#hotbar').replaceChildren(...slots.filter(([, id]) => id).map(([key, id, auto]) => {
    const def = ABILITY_DEFS[id];
    let count = '';
    if (id === 'potion') count = c.inventory.potion_soins ?? 0;
    else if (def.cost === 'slot') count = c.resources.slots + (c.resources.freeSpell ?? 0);
    else if (def.cost) count = c.resources[def.cost];
    const b = el('div', { className: `slot${auto ? ' auto' : ''}`, title: auto ? 'Attaque automatique : cliquez sur un ennemi' : `Touche ${key}` },
      el('span', { className: 'key', textContent: auto ? 'auto' : key }), el('span', { textContent: def.name }),
      el('span', { className: 'count', textContent: String(count) }));
    if (auto) b.append(el('div', { className: 'cd' }));
    else b.addEventListener('click', () => useKey(key));
    return b;
  }));
}

function renderSheet() {
  const c = game.self, s = game.stats;
  const rows = ABILITIES.map((a) => `<tr><td>${ABILITY_LABELS[a]}</td><td>${c.scores[a]} (${fmtMod(mod(c.scores[a]))})</td></tr>`).join('');
  $('#sheet').innerHTML = `<button type="button" class="close">Fermer</button><b>${c.name}</b> — ${SPECIES[c.species].name}, ${BACKGROUNDS[c.background].name}<br>
    ${CLASSES[c.cls].name} niveau ${c.level} · Maîtrise ${fmtMod(s.prof)}
    ${game.cal ? `<h4>Calendrier</h4>${ordinal(game.cal.day)} jour de la ${game.cal.lune} (${game.cal.seasonName}), an ${game.cal.year} après le Glas<br><small>Soleil : ${Math.floor(game.cal.sunrise)}h – ${Math.floor(game.cal.sunset)}h${game.meteo ? ` · ${game.meteo.name}` : ''}</small>` : ''}
    <h4>Caractéristiques</h4><table>${rows}</table>
    <h4>Combat</h4><table>
      <tr><td>Classe d'armure</td><td>${s.ac}</td></tr>
      <tr><td>${s.weapon.name}</td><td>${fmtMod(s.weaponAttack)}, ${s.weapon.dice[0]}d${s.weapon.dice[1]}${fmtMod(s.weaponDmgMod)}</td></tr>
      ${s.maxResources.slots ? `<tr><td>Attaque de sort / DD</td><td>${fmtMod(s.spellAttack)} / ${s.spellDC}</td></tr>` : ''}
    </table>
    <h4>Don</h4>${s.feat.name} — <small>${s.feat.desc}</small>`;
}

// ------------------------------------------------------------------ sac
const BAG_SLOTS = 20;
function renderBag() {
  const c = game.self;
  if (!c || $('#bag').classList.contains('hidden')) return;
  const cls = CLASSES[c.cls];
  const items = Object.entries(c.inventory).filter(([, n]) => n > 0);
  if (game.bagSel && !c.inventory[game.bagSel]) game.bagSel = null;
  const cells = [];
  for (let i = 0; i < BAG_SLOTS; i++) {
    const it = items[i];
    if (!it) { cells.push('<div class="cell empty"></div>'); continue; }
    const [id, n] = it;
    cells.push(`<button type="button" class="cell${game.bagSel === id ? ' sel' : ''}" data-item="${id}" title="${ITEMS[id]?.name ?? id}">${icon(id)}${n > 1 ? `<span class="n">${n}</span>` : ''}</button>`);
  }
  const sel = game.bagSel && ITEMS[game.bagSel];
  const detail = sel
    ? `<div class="detail">${icon(game.bagSel)}<div><b>${sel.name}</b><small>${sel.desc}</small></div>${game.bagSel === 'potion_soins' ? '<button type="button" class="use" data-use="9">Boire</button>' : ''}${LORE_ITEMS[game.bagSel] ? `<button type="button" class="use" data-read="${game.bagSel}">Lire</button>` : ''}</div>`
    : '<div class="detail hint">Touchez un objet pour le détail.</div>';
  const armorIcon = cls.armor.base >= 13 ? 'armure' : 'robe';
  $('#bag').innerHTML = `<div class="bag-head"><b>Sac</b><span class="gold">${icon('or')}${c.gold} po</span><button type="button" class="close">Fermer</button></div>
    <div class="equip">
      <div class="eq">${icon(cls.weapon)}<span>${WEAPONS[cls.weapon].name}</span></div>
      <div class="eq">${icon(armorIcon)}<span>${cls.armor.name}</span></div>
    </div>
    <div class="grid">${cells.join('')}</div>${detail}
    <p class="warn-death">À votre mort, l'or et le contenu du sac tombent dans votre dépouille. L'équipement porté reste sur vous.</p>`;
}
function toggleBag() {
  const open = $('#bag').classList.toggle('hidden') === false;
  $('#bag-toggle').classList.toggle('on', open);
  if (open) { $('#sheet').classList.add('hidden'); $('#sheet-toggle').classList.remove('on'); }
  renderBag();
}
$('#bag-toggle').addEventListener('click', toggleBag);
$('#bag').addEventListener('click', (e) => {
  if (e.target.closest('.close')) return toggleBag();
  const rd = e.target.closest('[data-read]');
  if (rd) return net.send({ t: 'readItem', item: rd.dataset.read });
  const use = e.target.closest('[data-use]');
  if (use) return useKey(use.dataset.use);
  const cell = e.target.closest('[data-item]');
  if (cell) { game.bagSel = game.bagSel === cell.dataset.item ? null : cell.dataset.item; renderBag(); }
});

// Place journal et notifications entre le portrait et les boutons (écrans tactiles).
function layoutHud() {
  const p = $('#portrait').getBoundingClientRect();
  const root = document.documentElement.style;
  root.setProperty('--hud-top', `${Math.round(p.bottom + 8)}px`);
  root.setProperty('--hud-bottom', `${Math.round(innerHeight - $('#hotbar').getBoundingClientRect().top + 8)}px`);
}
addEventListener('resize', layoutHud);
function toggleSheet() {
  $('#bag').classList.add('hidden'); $('#bag-toggle').classList.remove('on');
  $('#sheet').classList.toggle('hidden');
  $('#sheet-toggle').classList.toggle('on', !$('#sheet').classList.contains('hidden'));
  renderSheet();
}
$('#sheet-toggle').addEventListener('click', toggleSheet);
$('#sheet').addEventListener('click', (e) => { if (e.target.closest('.close')) toggleSheet(); });
$('#log-toggle').addEventListener('click', () => {
  const open = $('#log').classList.toggle('open');
  $('#log-toggle').classList.toggle('on', open);
  if (open) { $('#chat').classList.remove('open'); $('#chat-toggle').classList.remove('on'); $('#log').scrollTop = $('#log').scrollHeight; }
});
$('#chat-toggle').addEventListener('click', () => {
  const open = $('#chat').classList.toggle('open');
  $('#chat-toggle').classList.toggle('on', open);
  if (open) {
    $('#log').classList.remove('open'); $('#log-toggle').classList.remove('on');
    game.unread = 0; $('#chat-badge').classList.add('hidden');
    $('#chat-lines').scrollTop = $('#chat-lines').scrollHeight;
  }
});
$('#rest-btn').addEventListener('click', () => net.send({ t: 'rest' }));

function useKey(key) {
  const c = game.self;
  if (!c) return;
  const id = key === '9' ? 'potion' : CLASSES[c.cls].abilities[key];
  if (!id) return;
  const def = ABILITY_DEFS[id];
  const target = def.ally ? (game.allyTarget ?? null) : (game.scene?.targetId ?? null);
  net.send({ t: 'ability', key, target });
}

// ------------------------------------------------------------------ clavier / chat
const chatInput = $('#chat-input');
if (TOUCH) chatInput.placeholder = 'Écrire un message… (/aide)';
window.addEventListener('keydown', (e) => {
  if (!game.started) return;
  if (document.activeElement === chatInput) {
    if (e.key === 'Enter') {
      if (chatInput.value.trim()) net.send({ t: 'chat', text: chatInput.value });
      chatInput.value = ''; chatInput.blur();
    } else if (e.key === 'Escape') chatInput.blur();
    return;
  }
  if (e.key === 'Enter') { chatInput.focus(); e.preventDefault(); return; }
  if (['1', '2', '9'].includes(e.key)) useKey(e.key);
  if (e.key === 'c' || e.key === 'C') toggleSheet();
  if (e.key === 'i' || e.key === 'I') toggleBag();
  if (e.key === 'n' || e.key === 'N') toggleNotes();
  if (e.key === 'm' || e.key === 'M') $('#sound-toggle').click();
  if (e.key === 'j' || e.key === 'J') $('#log-toggle').click();
  if (e.key === 'Escape') { game.allyTarget = null; game.scene?.clearTarget(); }
});

// ------------------------------------------------------------------ menu (téléphone)
const menuBtn = $('#menu-btn');
menuBtn.addEventListener('click', () => {
  const open = $('#toggles').classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', String(open));
});
$('#toggles').addEventListener('click', (e) => {
  if (e.target.closest('button') && TOUCH) { $('#toggles').classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); }
});
// Le badge du menu reprend celui du chat.
new MutationObserver(() => {
  $('#menu-badge').textContent = $('#chat-badge').textContent;
  $('#menu-badge').classList.toggle('hidden', $('#chat-badge').classList.contains('hidden'));
}).observe($('#chat-badge'), { attributes: true, childList: true });

function closePanels() {
  $('#dialogue').classList.add('hidden');
  $('#reading').classList.add('hidden');
  $('#toggles').classList.remove('open');
}

// ------------------------------------------------------------------ dialogues
function openDialogue(m) {
  game.dialogueNpc = m.id;
  const box = $('#dialogue');
  box.replaceChildren(
    el('div', { className: 'dlg-head' }, el('b', { textContent: m.name }), el('span', { textContent: m.title ? `, ${m.title}` : '' })),
    el('p', { className: 'dlg-text', textContent: `« ${m.text} »` }),
    ...(m.after ? [el('p', { className: 'dlg-after', textContent: m.after })] : []),
    el('div', { className: 'dlg-topics' },
      ...m.topics.map((t) => {
        const b = el('button', { type: 'button', className: t.heard ? 'heard' : '', textContent: t.label });
        b.addEventListener('click', () => net.send({ t: 'talk', id: m.id, topic: t.id }));
        return b;
      }),
      (() => { const b = el('button', { type: 'button', className: 'bye', textContent: 'Partir' }); b.addEventListener('click', () => box.classList.add('hidden')); return b; })(),
    ),
  );
  box.classList.remove('hidden');
}

// ------------------------------------------------------------------ écrits et fragments
function openReading(m) {
  const box = $('#reading');
  const close = el('button', { type: 'button', className: 'close', textContent: 'Fermer' });
  close.addEventListener('click', () => box.classList.add('hidden'));
  box.replaceChildren(el('div', { className: 'parchment' }, el('h4', { textContent: m.title }), el('p', { textContent: m.text }), close));
  box.classList.remove('hidden');
}

function fragmentText(id) {
  const o = LORE_OBJECTS.find((x) => x.id === id);
  if (o) return { title: o.title, text: o.text };
  const it = LORE_ITEMS[id];
  return it ? { title: it.title, text: it.text } : null;
}

function renderNotes() {
  const c = game.self;
  if (!c || $('#notes').classList.contains('hidden')) return;
  const notes = (c.notes ?? []).map(fragmentText).filter(Boolean);
  const close = el('button', { type: 'button', className: 'close', textContent: 'Fermer' });
  close.addEventListener('click', toggleNotes);
  $('#notes').replaceChildren(
    el('div', { className: 'bag-head' }, el('b', { textContent: 'Fragments' }), el('span', { className: 'count', textContent: `${notes.length} trouvé${notes.length > 1 ? 's' : ''}` }), close),
    notes.length
      ? el('div', { className: 'frag-list' }, ...notes.map((n) => el('details', {}, el('summary', { textContent: n.title }), el('p', { textContent: n.text }))))
      : el('p', { className: 'frag-empty', textContent: 'Rien encore. Les murs, les tombes et les morts ont pourtant beaucoup à dire, à qui sait regarder.' }),
  );
}
function toggleNotes() {
  const open = $('#notes').classList.toggle('hidden') === false;
  $('#notes-toggle').classList.toggle('on', open);
  if (open) { $('#bag').classList.add('hidden'); $('#sheet').classList.add('hidden'); $('#bag-toggle').classList.remove('on'); $('#sheet-toggle').classList.remove('on'); }
  renderNotes();
}
$('#notes-toggle').addEventListener('click', toggleNotes);

// ------------------------------------------------------------------ son
const soundBtn = $('#sound-toggle');
soundBtn.textContent = audio.label();
soundBtn.addEventListener('click', () => { audio.unlock(); audio.cycleMode(); soundBtn.textContent = audio.label(); addLog(audio.label(), 'system'); });

// ------------------------------------------------------------------ graphismes
const gfxBtn = $('#gfx-toggle');
const GFX_MODES = { prerendu: 'prérendu', pixel: 'pixel art', ancien: 'ancien' };
const GFX_ORDER = Object.keys(GFX_MODES);
gfxBtn.textContent = `Graphismes : ${GFX_MODES[gfxMode()] ?? GFX_MODES.prerendu}`;
gfxBtn.addEventListener('click', () => {
  setGfxMode(GFX_ORDER[(GFX_ORDER.indexOf(gfxMode()) + 1) % GFX_ORDER.length]);
  addLog('Changement de style graphique…', 'system');
  setTimeout(() => location.reload(), 300);
});
