import {
  ABILITIES, ABILITY_LABELS, ABILITY_DEFS, BACKGROUNDS, CLASSES, FEATS, ITEMS, MASTERIES, POINT_BUY_BUDGET,
  SPECIES, WEAPONS, XP_TABLE, acFor, finalScores, fmtMod, hpMaxFor, mod, pointBuyCost, validateCreation,
} from '../shared/rules.js';
import { startGame } from './scene.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of children) e.append(c);
  return e;
};

// ------------------------------------------------------------------ réseau
const net = {
  ws: null, handlers: {},
  connect() {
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
  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); },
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

async function enter(msg) {
  $('#lobby-error').textContent = '';
  try {
    if (!net.ws || net.ws.readyState !== 1) await net.connect();
    net.send(msg);
  } catch (e) { showError(e.message); }
}

$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  enter({ t: 'login', name: f.get('name'), password: f.get('password') });
});
$('#create-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const character = { ...creation, name: f.get('name') };
  const v = validateCreation(character);
  if (!v.ok) return showError(v.errors.join(' '));
  enter({ t: 'create', password: f.get('password'), character });
});

// ------------------------------------------------------------------ messages serveur
net.handlers.error = (m) => showError(m.error, game.started);
net.handlers.welcome = () => {
  $('#lobby').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  game.started = true;
  game.scene = startGame($('#game'), {
    onClickGround: (x, y) => net.send({ t: 'move', x, y }),
    onClickMonster: (id) => net.send({ t: 'target', id }),
    onClickLoot: (id) => net.send({ t: 'pickup', id }),
    onClickPlayer: (id) => { game.allyTarget = id; addLog('Allié sélectionné pour vos soins.', 'system'); },
  });
};
net.handlers.self = (m) => {
  game.self = m.char; game.stats = m.stats; game.myId = m.id;
  game.scene?.setMyId(m.id);
  $('#death').classList.toggle('hidden', !m.dead);
  renderHud();
};
net.handlers.state = (m) => {
  game.state = m;
  game.scene?.applyState(m);
  $('#h-region').textContent = `${m.me.region}${m.me.safe ? ' — zone sûre' : ''}${m.me.inCombat ? ' — en combat' : ''}`;
  $('#rest-btn').classList.toggle('hidden', !m.me.safe);
  const auto = document.querySelector('.slot.auto .cd');
  if (auto) auto.style.height = `${Math.min(100, (m.me.cooldown / 2) * 100)}%`;
};
net.handlers.fx = (m) => game.scene?.showFx(m);
net.handlers.log = (m) => addLog(m.text, m.kind);
net.handlers.chat = (m) => {
  const line = el('div');
  if (m.from) line.append(el('b', { textContent: `${m.from} : ` }), m.text);
  else { line.className = 'sys'; line.textContent = m.text; }
  const box = $('#chat-lines');
  box.append(line);
  while (box.children.length > 100) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
};

function addLog(text, kind = 'info') {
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
  const inv = Object.entries(c.inventory).map(([id, n]) => `<tr><td>${ITEMS[id]?.name ?? id}</td><td>× ${n}</td></tr>`).join('') || '<tr><td>Sac vide</td><td></td></tr>';
  $('#sheet').innerHTML = `<b>${c.name}</b> — ${SPECIES[c.species].name}, ${BACKGROUNDS[c.background].name}<br>
    ${CLASSES[c.cls].name} niveau ${c.level} · Maîtrise ${fmtMod(s.prof)}
    <h4>Caractéristiques</h4><table>${rows}</table>
    <h4>Combat</h4><table>
      <tr><td>Classe d'armure</td><td>${s.ac}</td></tr>
      <tr><td>${s.weapon.name}</td><td>${fmtMod(s.weaponAttack)}, ${s.weapon.dice[0]}d${s.weapon.dice[1]}${fmtMod(s.weaponDmgMod)}</td></tr>
      ${s.maxResources.slots ? `<tr><td>Attaque de sort / DD</td><td>${fmtMod(s.spellAttack)} / ${s.spellDC}</td></tr>` : ''}
    </table>
    <h4>Don</h4>${s.feat.name} — <small>${s.feat.desc}</small>
    <h4>Sac (${c.gold} po)</h4><table>${inv}</table>`;
}
$('#sheet-toggle').addEventListener('click', () => { $('#sheet').classList.toggle('hidden'); renderSheet(); });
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
  if (e.key === 'c' || e.key === 'C') { $('#sheet').classList.toggle('hidden'); renderSheet(); }
  if (e.key === 'Escape') { game.allyTarget = null; game.scene?.clearTarget(); }
});
