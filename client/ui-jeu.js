// Petites briques d'interface en jeu : infobulle au survol, écran de chapitre, barre de raccourcis configurable,
// répliques du personnage aux ordres (façon Baldur's Gate).
import { ABILITY_DEFS, CLASSES, abilityLocked, shotActions } from '../shared/rules.js';
import { MONSTERS } from '../shared/monsters.js';

const store = {
  get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignoré */ } },
};

// ------------------------------------------------------------------ état de santé et menace (infobulle)
// Comme dans Baldur's Gate : on ne voit pas les PV d'un ennemi, seulement son état.
export function healthState(hp, max) {
  const k = max > 0 ? hp / max : 0;
  if (k >= 1) return 'Indemne';
  if (k > 0.75) return 'Légèrement blessé';
  if (k > 0.5) return 'Blessé';
  if (k > 0.25) return 'Gravement blessé';
  return 'Presque mort';
}

// Menace d'un monstre pour ce personnage : élite, ou d'après ses PV et son attaque comparés aux vôtres.
export function threatOf(type, me, myHpMax) {
  const def = MONSTERS[type];
  if (!def || !me) return null;
  if (def.elite) return { label: 'Redoutable', cls: 'tres' };
  const avgHp = def.hp[0] * (def.hp[1] + 1) / 2 + def.hp[2];
  const avgHit = def.attack.dice[0] * (def.attack.dice[1] + 1) / 2 + def.attack.dmgBonus;
  const k = (avgHp / Math.max(1, myHpMax)) + (avgHit * 3 / Math.max(1, myHpMax));
  if (k >= 1.6) return { label: 'Dangereux', cls: 'haut' };
  if (k >= 0.9) return { label: 'Coriace', cls: 'moyen' };
  return { label: 'Facile', cls: 'bas' };
}

// Contenu de l'infobulle : [titre, lignes…] ou null.
export function tipContent(info, me, myHpMax) {
  if (!info) return null;
  const d = info.data ?? {};
  switch (info.kind) {
    case 'monster': {
      const t = threatOf(d.type, me, myHpMax);
      return { title: d.name, lines: [healthState(d.hp, d.hpMax), d.elite ? 'Élite' : null].filter(Boolean), threat: t };
    }
    case 'player': return { title: `${d.name} (niv. ${d.level})`, lines: [d.dead ? 'Mort' : healthState(d.hp, d.hpMax)] };
    case 'npc': return { title: d.name, lines: [d.title || 'Habitant de Cendrefort'] };
    case 'loot': return d.empty ? null : { title: d.label, lines: [d.summary || 'Vide'] };
    case 'lore': return { title: d.title, lines: [d.read ? 'Déjà lu' : 'À lire'] };
    case 'door': return { title: 'Porte', lines: ['Entrer ou sortir'] };
    default: return null;
  }
}

// ------------------------------------------------------------------ barre de raccourcis (touches 1 à 4)
export const BAR_SIZE = 4;
// Actions apportées par l'arme à distance équipée (arc court ou arc long → « Tir à l'arc », arbalète → « Tir à
// l'arbalète ») : l'arme portée remplace celle du sac (shared/equipement.js).
export const itemActions = (char) => (char?.equipment ? shotActions(char) : []);
// Actions qu'on peut mettre dans la barre : capacités de la classe, attaque manuelle, tir de l'arme équipée, fiole de
// cendre, et la potion de soins si l'on en porte une (butin rare : elles ne se vendent plus).
export function barChoices(cls, char = null) {
  const c = CLASSES[cls];
  const potion = !char || char.inventory?.potion_soins > 0 ? ['potion'] : [];
  return [...new Set([...Object.values(c.abilities), 'arme', ...itemActions(char), 'fiole', ...potion])].filter((id) => ABILITY_DEFS[id] && id !== c.auto);
}
const barKey = (char) => `brumeval-raccourcis-${char.name}-${char.cls}`;
export function loadBar(char) {
  const choices = barChoices(char.cls, char);
  const saved = store.get(barKey(char));
  if (Array.isArray(saved) && saved.length === BAR_SIZE) {
    const bar = saved.map((id) => (choices.includes(id) ? id : null));
    // Barre d'avant les fioles : la fiole prend la place de la potion, ou le premier emplacement libre.
    if (!bar.includes('fiole')) { const i = saved.indexOf('potion') >= 0 ? saved.indexOf('potion') : bar.indexOf(null); if (i >= 0) bar[i] = 'fiole'; }
    return bar;
  }
  const c = CLASSES[char.cls];
  // Quatrième case : la troisième capacité de la classe, sauf si elle attend encore son niveau (Arme spirituelle du
  // clerc) et qu'une arme à distance est équipée : le tir d'abord.
  const a3 = c.abilities[3] && !(abilityLocked(char, c.abilities[3]) && itemActions(char).length) ? c.abilities[3] : null;
  return [c.abilities[1] ?? null, c.abilities[2] ?? null, 'fiole', a3 ?? itemActions(char)[0] ?? null]
    .map((id) => (id && choices.includes(id) ? id : null));
}
export function saveBar(char, bar) { store.set(barKey(char), bar); }

// ------------------------------------------------------------------ répliques aux ordres
const LINES = {
  move: {
    guerrier: ['En route.', 'J’y vais.', 'Restez derrière moi.', 'Le chemin est à nous.'],
    magicien: ['Soit.', 'Si l’on y tient…', 'Je vous suis… enfin, j’y vais.', 'La cendre, encore.'],
    clerc: ['Que la Veille nous garde.', 'J’avance.', 'Pas un pas sans lumière.', 'Allons.'],
  },
  attack: {
    guerrier: ['À moi !', 'Recouche-toi !', 'Pour les vivants !', 'Approche.'],
    magicien: ['Brûle.', 'Assez.', 'Retourne en cendre.', 'Hors de ma vue !'],
    clerc: ['Retourne à la terre !', 'La flamme te juge.', 'Dors, enfin.', 'Par la Veille !'],
  },
};
const BARKS_KEY = 'brumeval-repliques';
export const barksOn = () => store.get(BARKS_KEY) !== false;
export const setBarks = (on) => store.set(BARKS_KEY, !!on);
let lastBark = 0;
// Une réplique de temps en temps (pas à chaque clic), seulement si l'option est active.
export function orderBark(kind, cls, now = Date.now(), rnd = Math.random) {
  if (!barksOn() || now - lastBark < 9000 || rnd() > (kind === 'attack' ? 0.5 : 0.25)) return null;
  const list = LINES[kind]?.[cls];
  if (!list) return null;
  lastBark = now;
  return list[Math.floor(rnd() * list.length)];
}

// ------------------------------------------------------------------ écran de chapitre
export function showChapter(n, title, onDone = () => {}) {
  const box = document.createElement('div');
  box.className = 'chapter-card';
  box.setAttribute('role', 'status');
  box.innerHTML = `<div class="ch-inner"><small>Chapitre</small><b>${n}</b><div class="orn-sep" aria-hidden="true"></div><span></span></div>`;
  box.querySelector('span').textContent = title;
  document.body.append(box);
  requestAnimationFrame(() => box.classList.add('in'));
  const close = () => { box.classList.remove('in'); setTimeout(() => { box.remove(); onDone(); }, 900); };
  const t = setTimeout(close, 5200);
  box.addEventListener('click', () => { clearTimeout(t); close(); });
}
