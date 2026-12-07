import {
  ABILITIES, ABILITY_LABELS, ABILITY_DEFS, BACKGROUNDS, CLASSES, CONDITIONS, FEATS, ITEMS, MASTERIES, POINT_BUY_BUDGET, PORTRAITS,
  SPECIES, WEAPONS, abilityLocked, acFor, defaultPortrait, finalScores, fmtMod, hpMaxFor, mod, pointBuyCost, tirEnMain, validateCreation,
} from '../shared/rules.js';
import { LORE_ITEMS, fragmentOf } from '../shared/lore.js';
import { journalOf } from '../shared/quests.js';
import { accorder } from '../shared/grammaire.js';
import { ordinal } from '../shared/calendar.js';
import { MAIN_MAP } from '../shared/map.js';
import { decodeFogs, encodeFogs, fogOf } from '../shared/brouillard.js';
import { chargerNotes, lireNotesCartes, serialiserNotes, serialiserNotesCartes } from '../shared/notes-carte.js';

import { startGame } from './scene.js';
import { uiIcon } from './icons.js';
import { iconeObjet, urlAtlasObjets } from './icones-objets.js';
import { iconeAction, urlAtlasActions } from './icones-actions.js';
import { drawPortrait } from './ui-portrait.js';
import { focusPosition, npcPortraitId, portraitChoices, portraitEntry, portraitFallback, portraitImg, portraitUrl } from './ui-portraits.js';
import { sheetHtml } from './ui-sheet.js';
import { bourseHtml, createShopUi } from './ui-commerce.js';
import { annoncerEquipement, reponseJournal, sonObjet } from './sons-objets.js';
import { besaceHtml, gabaritTexte, grilleHtml, installBagDrag, jaugeHtml, mannequinHtml } from './ui-sac.js';
import { emplacementPour, equipable, refusEchange } from '../shared/equipement.js';
import { disposition, encombrement, gabarit, livres } from '../shared/inventaire.js';
import { createLevelUi } from './ui-niveau.js';
import { audio, themeFor } from './audio.js';
import { installTitleMusic, installUiSounds } from './ui-sons.js';
import { installJoystick, installKeyboardMove, toucheInterface } from './clavier.js';
import { createPauseUi } from './pause-ui.js';
import { installCredits } from './credits.js';
import { startPreload, preloadState } from './preload.js';
import { barChoices, barksOn, loadBar, orderBark, saveBar, setBarks, showChapter, tipContent } from './ui-jeu.js';
import { saves } from './saves.js';
import { installBarrier } from './barriere.js';
import { installCursors } from './curseurs.js';
import { installTooltips } from './ui-bulle.js';
import { ficheHtml } from './ui-fiche.js';
import { attrRarete } from '../shared/raretes.js';
import { ficheObjet } from '../shared/fiche-objet.js';
import { catalogKeys, urlOf, warm } from './textures.js';
import { createMapPanel } from './carte.js';
import { boutonFermer, boutonFermerHtml } from './ui-fermer.js';
import { createPanneaux } from './panneaux.js';
import { doubleClicSouris, ordreDoubleClicSac } from './ui-double-clic.js';
import { cleFocus, garderFocus, rendreFocus } from './ui-focus.js';
import { cendres } from '../shared/cendre.js';

const $ = (s) => document.querySelector(s);
// Typographie française : espaces insécables avant « ; : ! ? » et à l'intérieur des guillemets.
const fr = (t) => String(t).replace(/« /g, '«\u00a0').replace(/ ([»;:!?])/g, '\u00a0$1');
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of children) e.append(c);
  return e;
};

// Mode solo (démo jouable hors ligne : le serveur tourne dans la page).
const SOLO = import.meta.env.MODE === 'solo';
// Icônes des boutons d'une sauvegarde (accueil) : corbeille et flèche vers le bas, au trait, couleur du texte.
// La croix n'y sert plus : elle est réservée au bouton « Fermer » (client/ui-fermer.js).
const ICO_SUPPRIMER = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.8 9h6.4l.8-9M6.7 7v4.5M9.3 7v4.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICO_EXPORTER = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TOUCH = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
if (TOUCH) document.body.classList.add('touch');
// Registre des panneaux (client/panneaux.js) : Échap, panneaux de gauche exclusifs, ce qui se ferme quand on agit.
// Rempli plus bas (« registre des panneaux »), une fois tous les panneaux créés.
const panneaux = createPanneaux();

// ------------------------------------------------------------------ réseau
const net = {
  ws: null, handlers: {}, local: null,
  ready() { return this.local || this.ws?.readyState === 1; },
  async connect() {
    if (SOLO) {
      // Solo, hôte d'une partie en ligne ou invité (WebRTC) : choisi sur l'écran d'accueil.
      const { createNet } = await import('./online/lobby.js');
      this.local = await createNet((m) => this.handlers[m.t]?.(m));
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

installTooltips(document, { fiche: (id, slot) => ficheObjet(id, game.self, slot) }); // infobulles du jeu, et fiche des objets au survol (client/ui-bulle.js)
installBarrier(); // erreur inattendue : bandeau et sauvegarde (client/barriere.js)
installCursors(); // gantelet doré façon Baldur's Gate (sur ordinateur), dès l'écran titre
const game = { started: false, self: null, stats: null, scene: null, state: null, mode: 'solo' };

// Icônes de l'interface (boutons du menu).
document.querySelectorAll('[data-ico]').forEach((i) => { i.innerHTML = uiIcon(i.dataset.ico); });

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
  portrait: 'humain_guerrier',
};
let portraitPicked = false; // tant que le joueur n'a pas choisi, le portrait suit l'espèce et la classe
const RECOMMENDED = {
  guerrier: { scores: { for: 15, dex: 13, con: 14, int: 10, sag: 12, cha: 8 }, background: 'soldat', bonus: { mode: 'deux', plus2: 'for', plus1: 'con' } },
  magicien: { scores: { for: 8, dex: 14, con: 13, int: 15, sag: 12, cha: 10 }, background: 'sage', bonus: { mode: 'deux', plus2: 'int', plus1: 'con' } },
  clerc: { scores: { for: 14, dex: 10, con: 13, int: 8, sag: 15, cha: 12 }, background: 'acolyte', bonus: { mode: 'deux', plus2: 'sag', plus1: 'int' } },
};

function choiceButtons(container, entries, key, onPick) {
  container.replaceChildren(...entries.map(([id, title, desc]) => {
    const b = el('button', { type: 'button', className: `choice${creation[key] === id ? ' selected' : ''}`, ariaPressed: String(creation[key] === id) },
      el('b', { textContent: title }), el('small', { textContent: desc }));
    b.dataset.focus = `${key}-${id}`;
    b.addEventListener('click', () => { creation[key] = id; onPick?.(id); renderCreation(); });
    return b;
  }));
}

// Chaque choix redessine la création : le focus clavier revient sur le même contrôle (data-focus), pas sur <body>.
function renderCreation() { garderFocus($('#create-form'), dessinerCreation); }
function dessinerCreation() {
  choiceButtons($('#class-choices'), Object.entries(CLASSES).map(([id, c]) => [id, c.name, `${c.desc} (dé de vie d${c.hitDie})`]), 'cls', (id) => {
    const r = RECOMMENDED[id];
    creation.scores = { ...r.scores }; creation.background = r.background; creation.bonus = { ...r.bonus };
  });
  choiceButtons($('#species-choices'), Object.entries(SPECIES).map(([id, s]) => [id, s.name, s.trait]), 'species');
  if (!portraitPicked || !PORTRAITS[creation.portrait]) creation.portrait = defaultPortrait(creation);
  renderPortraitPicker();
  choiceButtons($('#background-choices'), Object.entries(BACKGROUNDS).map(([id, b]) => [id, b.name,
    `${b.abilities.map((a) => ABILITY_LABELS[a]).join(', ')} · Don : ${FEATS[b.feat].name}`]), 'background', (id) => {
    const ab = BACKGROUNDS[id].abilities;
    creation.bonus = { mode: 'deux', plus2: ab[0], plus1: ab[1] };
  });

  // Bonus d'historique (+2/+1 ou +1/+1/+1).
  const bg = BACKGROUNDS[creation.background];
  const sel = (field) => {
    const s = el('select', { ariaLabel: field === 'plus2' ? 'Bonus de +2' : 'Bonus de +1' });
    s.dataset.focus = `bonus-${field}`;
    for (const a of bg.abilities) s.append(el('option', { value: a, textContent: ABILITY_LABELS[a], selected: creation.bonus[field] === a }));
    s.addEventListener('change', () => { creation.bonus[field] = s.value; renderCreation(); });
    return s;
  };
  const mode = el('select', { ariaLabel: 'Répartition du bonus d’historique' });
  mode.dataset.focus = 'bonus-mode';
  mode.append(el('option', { value: 'deux', textContent: '+2 / +1', selected: creation.bonus.mode !== 'trois' }),
    el('option', { value: 'trois', textContent: '+1 / +1 / +1', selected: creation.bonus.mode === 'trois' }));
  mode.addEventListener('change', () => { creation.bonus.mode = mode.value; renderCreation(); });
  $('#bonus-row').replaceChildren(el('span', { textContent: 'Bonus d’historique :' }), mode,
    ...(creation.bonus.mode === 'trois' ? [] : [el('span', { textContent: '+2' }), sel('plus2'), el('span', { textContent: '+1' }), sel('plus1')]));

  // Achat de points.
  const left = POINT_BUY_BUDGET - pointBuyCost(creation.scores);
  $('#points-left').textContent = `Achat de points : ${left} / ${POINT_BUY_BUDGET} restants`;
  const valid = validateCreation({ ...creation, name: 'Test' }).ok;
  const fin = valid ? finalScores(creation) : creation.scores;
  $('#scores').replaceChildren(...ABILITIES.map((a) => {
    const minus = el('button', { type: 'button', textContent: '−', ariaLabel: `Diminuer ${ABILITY_LABELS[a]}` });
    const plus = el('button', { type: 'button', textContent: '+', ariaLabel: `Augmenter ${ABILITY_LABELS[a]}` });
    minus.dataset.focus = `moins-${a}`; plus.dataset.focus = `plus-${a}`;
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
      PV <b>${hpMaxFor(c)}</b> · CA <b>${acFor(c)}</b> (${cls.tenue}) · Arme : ${w.name} ${w.dice[0]}d${w.dice[1]} (${MASTERIES[w.mastery]})<br>
      Don d’origine : <b>${FEATS[BACKGROUNDS[creation.background].feat].name}</b> — ${FEATS[BACKGROUNDS[creation.background].feat].desc}<br>
      Capacités : ${[cls.auto, ...Object.values(cls.abilities)].map((id) => ABILITY_DEFS[id].name).join(', ')}`;
  }
}
// Choix du portrait : grand aperçu avec flèches (téléphone) + vignettes, l'espèce choisie d'abord.
function pickPortrait(id) {
  creation.portrait = id; portraitPicked = true;
  garderFocus($('#create-form'), renderPortraitPicker);
}
function renderPortraitPicker() {
  const box = $('#portrait-picker');
  const ids = portraitChoices(creation.species, creation.cls);
  if (!ids.length) { box.replaceChildren(); return; }
  const i = Math.max(0, ids.indexOf(creation.portrait));
  const cur = PORTRAITS[ids[i]];
  const arrow = (dir, label) => {
    const b = el('button', { type: 'button', className: `pp-arrow ${dir < 0 ? 'prev' : 'next'}`, ariaLabel: label, textContent: dir < 0 ? '‹' : '›' });
    b.dataset.focus = `portrait-${dir}`;
    b.addEventListener('click', () => pickPortrait(ids[(i + dir + ids.length) % ids.length]));
    return b;
  };
  const fits = (p) => (p.species ?? []).includes(creation.species);
  const same = ids.filter((id) => fits(PORTRAITS[id]));
  const thumbs = el('div', { className: 'pp-thumbs', role: 'listbox', ariaLabel: 'Portraits' });
  ids.forEach((id, k) => {
    if (k === same.length && same.length) thumbs.append(el('span', { className: 'pp-sep', textContent: 'Autres' }));
    const p = PORTRAITS[id];
    const small = p.small && portraitUrl(id, true) !== portraitUrl(id);
    const thumb = el('img', { src: portraitUrl(id, true), alt: p.name, loading: 'lazy' });
    if (!small) thumb.style.objectPosition = focusPosition(id); // grande image : carré recadré sur le visage
    const t = el('button', { type: 'button', className: `pp-thumb${id === ids[i] ? ' selected' : ''}${fits(p) ? '' : ' other'}`,
      title: `${p.name}${p.species?.length ? ` (${p.species.map((x) => SPECIES[x]?.name.toLowerCase() ?? x).join(', ')})` : ''}`,
      role: 'option', ariaSelected: String(id === ids[i]) }, thumb);
    t.dataset.focus = `portrait-${id}`;
    t.addEventListener('click', () => pickPortrait(id));
    thumbs.append(t);
  });
  box.replaceChildren(
    el('div', { className: 'pp-main' }, arrow(-1, 'Portrait précédent'),
      el('figure', { className: 'pp-big' }, portraitImg(ids[i], cur.name),
        el('figcaption', {}, el('b', { textContent: cur.name ?? '' }), el('small', { textContent: [
          (cur.species ?? []).map((x) => SPECIES[x]?.name ?? x).join(', '),
          (cur.classes ?? []).map((x) => CLASSES[x]?.name.toLowerCase() ?? x).join(', '),
          `${i + 1} / ${ids.length}`].filter(Boolean).join(' · ') }))),
      arrow(1, 'Portrait suivant')),
    thumbs);
  const sel = thumbs.querySelector('.selected');
  if (sel) requestAnimationFrame(() => { thumbs.scrollLeft = sel.offsetLeft - (thumbs.clientWidth - sel.clientWidth) / 2; });
}

renderCreation();

// ------------------------------------------------------------------ préchargement et écran de chargement
// Dès l'écran titre, les textures du démarrage se chargent en arrière-plan (petite barre sous le titre).
function preloadOnTitle(save) {
  const box = $('#preload');
  box.classList.remove('hidden');
  const st = startPreload(save, (done, total) => {
    const k = total ? done / total : 1;
    $('#preload-fill').style.width = `${Math.round(k * 100)}%`;
    $('#preload-text').textContent = k < 1 ? `Le bourg se prépare… ${Math.round(k * 100)} %` : 'Le bourg est prêt.';
    box.classList.toggle('done', k >= 1);
  });
  st.promise.then(registerServiceWorker);
}
// Sans service worker (navigateur ancien, page non sécurisée…), le reste des images est quand même téléchargé
// tranquillement une fois en jeu, pour que le cache du navigateur les serve vite à l'approche.
function warmRest() {
  if (typeof __BRUMEVAL_SW__ !== 'undefined' && 'serviceWorker' in navigator) return; // le service worker s'en charge
  warmFallback();
}
// Cache hors ligne (version web publiée seulement) : enregistré une fois le démarrage chargé, pour ne pas lui
// disputer la bande passante.
function registerServiceWorker() {
  if (typeof __BRUMEVAL_SW__ === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').then(watchUpdates).catch((e) => {
    console.warn('service worker', e);
    warmFallback(); // pas de service worker : le préchauffage du cache du navigateur prend le relais
  });
}
// Données économes (économiseur de données, réseau 2g/3g) : aucun préchauffage supplémentaire.
function lowData() {
  const c = navigator.connection;
  return !!c && (c.saveData || c.effectiveType === '2g' || c.effectiveType === '3g' || c.effectiveType === 'slow-2g');
}
function warmFallback() {
  if (lowData()) return;
  const start = new Set(preloadState()?.keys ?? []);
  setTimeout(() => warm(catalogKeys().filter((k) => !start.has(k)).map(urlOf)), 5000);
}
// Nouvelle version : bandeau discret ; l'activation n'a lieu que si le joueur le demande (ou à la fermeture des onglets).
function watchUpdates(reg) {
  // Les textures du démarrage, déjà chargées avant l'enregistrement, rejoignent le cache hors ligne (sans nouveau téléchargement).
  navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ precache: [...(preloadState()?.keys ?? []).map(urlOf).filter(Boolean), urlAtlasObjets, urlAtlasActions] })).catch(() => {});
  const offer = (worker) => {
    if (!navigator.serviceWorker.controller || document.getElementById('maj-sw')) return;
    const bar = document.createElement('div');
    bar.id = 'maj-sw';
    bar.setAttribute('role', 'status'); // place et style : style.css (#maj-sw), à l'écart des menus et des boutons
    const text = document.createElement('span');
    text.textContent = 'Nouvelle version disponible';
    const go = document.createElement('button');
    go.type = 'button'; go.textContent = 'Recharger';
    go.onclick = () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      worker.postMessage('skipWaiting');
    };
    bar.append(text, go);
    document.body.append(bar);
    // Sur téléphone, notifications et journal se placent sous le bandeau (--maj-h, voir style.css).
    const fit = () => document.documentElement.style.setProperty('--maj-h', `${bar.offsetHeight + 8}px`);
    fit(); new ResizeObserver(fit).observe(bar);
  };
  if (reg.waiting) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
}
if (!SOLO) preloadOnTitle(null);

const QUOTES = [
  'Sept hivers que la cendre tombe. On ne balaie plus le parvis : on attend.',
  'Au Dernier Glas, on boit à ceux qui sont partis. Et l’on garde un œil sur la porte.',
  'La cloche de la Veille ne sonne plus que pour les vivants qui reviennent.',
  'Les lanternes du bourg brûlent toute la nuit. Personne ne demande pourquoi.',
  'Hors les murs, la brume garde ses morts debout.',
];
const loading = {
  show() {
    $('#loading-quote').textContent = QUOTES[Math.floor(Math.random() * QUOTES.length)];
    $('#loading').classList.remove('hidden');
  },
  progress(k, text) {
    const pct = Math.round(Math.max(0, Math.min(1, k)) * 100);
    $('#loading-fill').style.width = `${pct}%`;
    $('#loading .loading-bar').setAttribute('aria-valuenow', String(pct));
    if (text) $('#loading-text').textContent = text;
  },
  hide() { $('#loading').classList.add('hidden'); $('#loading').setAttribute('aria-busy', 'false'); },
};

// Entrée en jeu : textures du démarrage (déjà en partie chargées depuis l'écran titre), puis le monde lui-même.
// La barre : 80 % pour les fichiers, le reste pour la construction du bourg autour du personnage.
async function loadWorld() {
  const st = preloadState() ?? startPreload(null);
  const onFiles = (done, total) => loading.progress(0.8 * (total ? done / total : 1), `Chargement des images… ${done} / ${total}`);
  onFiles(st.done, st.total);
  st.listeners.add(onFiles);
  await st.promise;
  st.listeners.delete(onFiles);
  loading.progress(0.8, 'Le bourg prend forme…');
  warmRest();
}

// Le formulaire serveur (Connexion, Mot de passe) reste masqué tant que l'accueil solo n'est pas prêt (index.html, style.css).
if (SOLO) setupSoloLobby().finally(() => document.body.classList.add('lobby-pret'));
// Accueil sans serveur (solo, hôte, invité) : une partie par personnage (client/saves.js).
// « Continuer » liste les personnages de ce navigateur ; « Nouveau personnage » en ajoute un sans écraser les autres.
async function setupSoloLobby() {
  const { loadSave } = await import('./local-net.js');
  const { saves } = await import('./saves.js');
  preloadOnTitle(loadSave());
  document.querySelectorAll('input[name=password]').forEach((i) => { i.required = false; i.closest('label').classList.add('hidden'); });
  $('#create-form .grid2').style.gridTemplateColumns = '1fr';
  const nameLabel = $('#login-form input[name=name]').closest('label');
  nameLabel.classList.add('hidden');
  $('#login-form input[name=name]').required = false;
  const list = el('div', { id: 'save-list', className: 'save-list', role: 'listbox', ariaLabel: 'Personnages enregistrés' });
  nameLabel.after(list);
  const note = $('#solo-note');
  note.classList.remove('hidden');
  const submit = $('#login-form button[type=submit]');
  let mode = 'solo';

  const when = (t) => {
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ', ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };
  function render() {
    const all = saves.list();
    const cur = saves.currentId();
    const sel = all.find((x) => x.id === cur) ?? all[0];
    if (sel && sel.id !== cur) saves.select(sel.id);
    $('.tabs button[data-tab=login]').classList.toggle('hidden', !all.length);
    if (!all.length) {
      $('.tabs button[data-tab=create]').click();
      note.textContent = 'Démo solo : pas de compte, chaque personnage a sa propre partie, enregistrée dans ce navigateur.';
      return;
    }
    $('.tabs button[data-tab=login]').textContent = 'Continuer';
    list.replaceChildren(...all.map((x) => {
      const pid = Object.hasOwn(PORTRAITS, x.portrait ?? '') ? x.portrait : null;
      const card = el('div', { className: `save-card${x.id === sel.id ? ' selected' : ''}`, role: 'option', tabIndex: 0, ariaSelected: String(x.id === sel.id) },
        el('figure', { className: 'save-face' }, pid ? portraitImg(pid, '') : portraitFallback(x.name)),
        el('div', { className: 'save-info' },
          el('b', { textContent: x.name }),
          el('span', { textContent: `${CLASSES[x.cls]?.name ?? ''} ${SPECIES[x.species]?.name?.toLowerCase() ?? ''}, niveau ${x.level}` }),
          el('small', { textContent: `Dernière partie : ${when(x.updated)}` })));
      const del = el('button', { type: 'button', className: 'save-del', title: `Supprimer ${x.name}`, ariaLabel: `Supprimer ${x.name}`, innerHTML: ICO_SUPPRIMER });
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!confirm(`Supprimer ${x.name}, niveau ${x.level}, et sa partie ? C’est définitif.`)) return;
        saves.remove(x.id);
        render();
      });
      const exp = el('button', { type: 'button', className: 'save-exp', title: `Exporter ${x.name} dans un fichier`, ariaLabel: `Exporter ${x.name}`, innerHTML: ICO_EXPORTER });
      exp.addEventListener('click', (e) => { e.stopPropagation(); exportSave(x); });
      card.append(exp, del);
      const pick = () => { saves.select(x.id); render(); };
      card.addEventListener('click', pick);
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      // Double-clic : continuer cette partie (le premier clic redessine la liste, d'où e.detail : ui-double-clic.js).
      card.addEventListener('click', (e) => { if (doubleClicSouris(e)) { saves.select(x.id); submit.click(); } });
      return card;
    }));
    submit.textContent = mode === 'guest' ? `Présenter ${sel.name} (niv. ${sel.level}) au Sonneur` : `Reprendre avec ${sel.name} (niv. ${sel.level})`;
    $('#login-form input[name=name]').value = sel.name;
    note.textContent = mode === 'guest'
      ? "Votre personnage reste enregistré dans ce navigateur ; le Sonneur vérifie seulement qu’il est plausible."
      : `Démo solo : chaque personnage a sa propre partie, enregistrée dans ce navigateur (${all.length} personnage${all.length > 1 ? 's' : ''}). Un nouveau personnage n’en remplace aucun.`;
  }
  // Export d'un personnage (et de son monde) dans un fichier ; import d'un fichier dans un nouvel emplacement.
  function exportSave(x) {
    const data = saves.exportSlot(x.id);
    if (!data) return;
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })), download: `brumeval-${x.name}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const file = el('input', { type: 'file', accept: '.json,application/json', className: 'hidden' });
  const importBtn = el('button', { type: 'button', className: 'btn save-import', textContent: 'Importer un personnage (fichier)…' });
  importBtn.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    const { validateImport } = await import('../shared/online.js');
    let data = null;
    try { data = JSON.parse(await f.text()); } catch { /* illisible */ }
    const r = saves.importSlot(data, validateImport);
    if (!r.ok) return showError(`Import impossible : ${(r.errors ?? ['fichier illisible.']).join(' ')}`);
    $('#lobby-error').textContent = '';
    $('.tabs button[data-tab=login]').click();
    render();
  });
  note.after(importBtn, file); // visible aussi sans personnage (onglet « Nouveau personnage »)
  render();
  // Retour sur une sauvegarde rapide (F9) : la page a été rechargée, on reprend aussitôt ce personnage.
  let reprise = null;
  try { reprise = sessionStorage.getItem('brumeval-reprise'); sessionStorage.removeItem('brumeval-reprise'); } catch { /* ignoré */ }
  // Accueil : jouer seul (par défaut), héberger une partie en ligne, ou en rejoindre une.
  const { setupWelcome, setupPartyToggle } = await import('./online/lobby.js');
  setupPartyToggle();
  setupWelcome({ onChosen: (m) => { game.mode = m; mode = m; render(); } });
  if (reprise && saves.select(reprise)) { $('#mode-solo').click(); render(); $('#login-form').requestSubmit(); }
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
let prologueOn = false;
$('#create-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (prologueOn) return;
  const f = new FormData(e.target);
  const character = { ...creation, name: f.get('name') };
  if (!PORTRAITS[character.portrait]) delete character.portrait;
  const v = validateCreation(character);
  if (!v.ok) return showError(v.errors.join(' '));
  audio.unlock(); audio.ui('creation');
  // Partie solo : le prologue (planches du livre d'heures) avant le réveil dans le linceul.
  // Le monde n'est créé qu'ensuite : rien ne tourne pendant qu'on le regarde. Le jeu en ligne n'en a pas.
  if (SOLO && game.mode === 'solo') {
    prologueOn = true;
    audio.unlock();
    try {
      const { playPrologue } = await import('./prologue.js');
      await playPrologue({ ...character, name: v.name ?? character.name });
    } catch (err) { console.warn('prologue', err); }
    prologueOn = false;
  }
  enter({ t: 'create', password: f.get('password') || 'solo', character });
});

// ------------------------------------------------------------------ messages serveur
net.handlers.error = (m) => showError(m.error, game.started);
function showGame() {
  if (game.shown) return;
  game.shown = true;
  loading.progress(1); loading.hide();
  $('#hud').classList.remove('hidden');
  requestAnimationFrame(layoutHud);
}
net.handlers.welcome = async () => {
  $('#lobby').classList.add('hidden');
  game.started = true;
  loading.show();
  await loadWorld();
  game.scene = startGame($('#game'), {
    // Le bourg est construit autour du personnage : fin de l'écran de chargement.
    onShown: () => showGame(),
    onBuildProgress: (k) => loading.progress(0.8 + 0.2 * k),
    // Un clic reprend la main sur le clavier : le serveur oublie la direction en cours.
    onClickGround: (x, y) => { panneaux.fermerJeu(); keyboard.forget(); net.send({ t: 'move', x, y }); say('move'); },
    onClickMonster: (id) => { keyboard.forget(); net.send({ t: 'target', id }); say('attack'); },
    onHover: (info, cx, cy) => showTip(info, cx, cy),
    onClickLoot: (id) => { keyboard.forget(); net.send({ t: 'pickup', id }); },
    onClickPlayer: (id) => { game.allyTarget = id; addLog('Allié sélectionné pour vos soins.', 'system'); },
    onClickNpc: (id) => { keyboard.forget(); net.send({ t: 'talk', id }); },
    onThunder: () => audio.sfx('tonnerre'),
    onClickLore: (id) => { keyboard.forget(); net.send({ t: 'read', id }); },
    // Porte : on y va, puis on passe dans l'autre zone (intérieur ou dehors), comme dans Baldur's Gate.
    onClickDoor: (id) => { panneaux.fermerJeu(); keyboard.forget(); net.send({ t: 'door', id }); },
  });
  if (game.myId) game.scene.setMyId(game.myId, game.self?.name);
  if (SOLO && game.mode === 'solo') startFog();
  setTimeout(showGame, 20000); // filet de sécurité : un fichier qui ne vient pas ne bloque pas l'entrée en jeu
  if (game.state) game.scene.applyState(game.state);
  if (!TOUCH) addLog('Déplacement : clic, ou ZQSD (WASD en QWERTY) et les flèches. Deux touches pour les diagonales. Tab maintenue : révèle ce qui est interactif.', 'system');
  // Médaillon : recadrage du sprite du joueur (léger : ne redessine que si l'image change).
  setInterval(() => {
    const ok = drawPortrait(game.scene, $('#h-face'), game.self);
    $('#h-medal').classList.toggle('has-face', ok);
  }, 1000);
};
net.handlers.self = (m) => {
  if (m.dead && !game.wasDead) audio.sfx('mort');
  game.wasDead = m.dead;
  game.self = m.char; game.stats = m.stats; game.myId = m.id;
  game.scene?.setMyId(m.id, m.char.name);
  $('#death').classList.toggle('hidden', !m.dead);
  if (m.dead) for (const t of document.querySelectorAll('#death .death-title, #death small')) t.textContent = accorder(t.dataset.t ??= t.textContent, m.char);
  renderHud();
  renderLoot(); // le sac change : la fenêtre de transfert aussi
  shopUi.render(); // et celle du commerce
};
net.handlers.state = (m) => {
  game.state = m;
  if (m.me?.map && game.scene && m.me.map !== game.scene.mapId) enterMap(m.me.map); // partie reprise sur une autre carte
  game.scene?.applyState(m);
  const period = m.cal?.period ?? 'jour';
  game.cal = m.cal; game.meteo = m.meteo;
  audio.play(themeFor({ inCombat: m.me.inCombat, region: m.me.region, night: period === 'nuit', safe: m.me.safe }));
  // Ambiance spatialisée : le joueur est l'auditeur (position, bâtiment où il se trouve).
  const me = m.players.find((p) => p.id === game.myId);
  // Sur une autre carte que le monde ouvert (sous terre) : le bourg n'est plus qu'une rumeur étouffée, et il ne pleut pas.
  const w = game.scene?.world, ailleurs = !!w && w.id !== MAIN_MAP;
  if (me && w) audio.setListener(me.x, me.y, ailleurs ? `carte:${w.id}` : w.buildingAt(me.x, me.y), { hour: m.hour, period, npcs: ailleurs ? [] : m.npcs, world: ailleurs ? undefined : w, ground: w });
  audio.setWeather(m.meteo, !!game.scene?.space || !!w?.underground);
  const h = Math.floor(m.hour ?? 0);
  const periodName = { aube: 'aube', jour: 'jour', soir: 'crépuscule', nuit: 'nuit' }[period];
  const temps = m.meteo && m.meteo.intensity > 0.2 ? `, ${m.meteo.name}` : '';
  $('#h-region').textContent = `${m.me.region} · ${h}h, ${periodName}${temps}${m.me.inCombat ? ' · en combat' : ''}`;
  $('#veille').classList.toggle('hidden', !m.me.nearTemple);
  // États du joueur (poison, saignement, peur, étourdi), redessinés seulement s'ils changent.
  const etats = [...(me?.paralyzed ? ['paralyse'] : []), ...(me?.etats ?? []).filter((id) => CONDITIONS[id])];
  const charge = game.self ? encombrement(game.self) : null; // encombré : rappelé sous le portrait
  if (charge && charge.etat !== 'leger') etats.push(`charge:${charge.etat}`);
  const etatsKey = etats.join(',');
  if ($('#h-etats').dataset.k !== etatsKey) {
    $('#h-etats').dataset.k = etatsKey;
    $('#h-etats').innerHTML = etats.map((id) => id === 'paralyse' ? `<span style="color:#8899ff">${accorder('Paralysé{e}', game.self)}</span>`
      : id.startsWith('charge:') ? `<span style="color:${charge.desavantage ? '#ff8a7a' : '#f0b24a'}" title="${livres(charge.poids)} / ${charge.capacite} lb">${charge.nom}</span>`
      : `<span style="color:${CONDITIONS[id].css}">${accorder(CONDITIONS[id].name, game.self)}</span>`).join('');
  }
  const cd = Math.min(1, Math.max(0, (m.me.cooldown ?? 0) / 2));
  for (const s of document.querySelectorAll('#hotbar .slot.timed')) s.style.setProperty('--cd', cd.toFixed(3));
  if (game.map?.isOpen()) game.map.refresh();
};
net.handlers.fx = (m) => {
  game.scene?.showFx(m);
  if (m.dst === game.myId && m.kind !== 'heal' && m.kind !== 'miss') audio.sfx('blesse');
  else if (m.kind === 'heal' && m.dst === game.myId) audio.sfx('soin');
  else if (m.src === game.myId) audio.sfx(m.kind === 'crit' ? 'critique' : m.kind === 'miss' ? 'rate' : 'coup');
};
// Sort de zone (Mains brûlantes, Fracassement) : la forme s'embrase ou tremble dans la scène.
net.handlers.zone = (m) => {
  game.scene?.showZone(m);
  audio.sfx(m.fx === 'tonnerre' ? 'tonnerre' : 'coup');
};
net.handlers.bark = (m) => {
  game.scene?.showBark(m.id, m.text);
  audio.sfx('parole');
  if (!m.ambient) addLog(`${m.name} : « ${m.text} »`, 'npc'); // les causeries entre villageois restent dans les bulles
};
net.handlers.dialogue = (m) => openDialogue(m);
// Écran de chapitre (fin du réveil, etc.) : le dialogue en cours reste dessous.
net.handlers.chapter = (m) => { audio.sfx('niveau'); showChapter(m.n, m.title); };
// Quête commencée, avancée ou terminée : bandeau et son ; le journal se met à jour avec la fiche (message self).
net.handlers.quest = (m) => {
  const head = { start: 'Nouvelle quête', step: 'Journal mis à jour', done: 'Quête accomplie', fail: 'Quête échouée' }[m.kind] ?? 'Journal';
  questBanner(head, m.title, m.kind);
  audio.sfx(m.kind === 'done' ? 'niveau' : 'fragment');
  if (m.kind === 'start' || m.kind === 'step') $('#quests-toggle').classList.add('news');
};
function questBanner(head, title, kind) {
  const b = el('div', { className: `quest-banner k-${kind}` }, el('small', { textContent: head }), el('b', { textContent: title }));
  $('#quest-banners').append(b);
  setTimeout(() => b.classList.add('out'), 3800);
  setTimeout(() => b.remove(), 4600);
}
// Fenêtre de transfert (dépouille ↔ sac) : ouverte, mise à jour ou fermée par le serveur.
net.handlers.container = (m) => {
  if (m.closed) { if (!game.loot || game.loot.id === m.id) closeLoot(false); return; }
  game.loot = m;
  $('#loot').classList.remove('hidden');
  renderLoot();
};
// Fenêtre de commerce (Fennec, Garin) : client/ui-commerce.js.
const shopUi = createShopUi({ net, game, $, touch: TOUCH });
net.handlers.shop = (m) => { if (!m.closed && game.loot) closeLoot(true); shopUi.onMessage(m); };
// Porte franchie : fondu au noir, la nouvelle zone apparaît (le serveur n'envoie plus que ce qui s'y trouve).
net.handlers.area = () => { panneaux.fermerJeu(); game.scene?.enterArea(); };
// Autre carte (escalier, retour à la Veille après une mort, commande du MJ) : la scène est reconstruite.
net.handlers.map = (m) => { panneaux.fermerJeu(); enterMap(m.map); };
function enterMap(id) {
  if (!game.scene?.changeMap(id)) return;
  game.voyage = null;
  game.scene.setDestination(null);
  game.onMapChange?.(); // brouillard et notes de cette carte (solo)
}
net.handlers.reading = (m) => { if (m.isNew) audio.sfx('fragment'); openReading(m); };
net.handlers.log = (m) => {
  addLog(m.text, m.kind, !m.fx);
  if (reponseJournal(m)) { /* équiper, ôter ou refus : son d'objet */ } else if (m.kind === 'loot') audio.sfx('or');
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

// « quest » n'en fait pas partie : le bandeau de quête (#quest-banners) l'annonce déjà.
const TOAST_KINDS = new Set(['story', 'crit', 'bad', 'good', 'heal', 'xp', 'level', 'loot', 'warn', 'system']);
// Au plus 2 notifications à la fois, et brèves : elles passent par-dessus la scène (et les ennemis au-dessus du personnage).
function toast(text, kind) {
  const box = $('#toasts');
  const t = el('div', { className: `k-${kind}`, textContent: text });
  box.append(t);
  while (box.children.length > 2) box.firstChild.remove();
  setTimeout(() => { t.style.opacity = '0'; }, 2200);
  setTimeout(() => t.remove(), 2800);
}
// toastOk = false : journal seulement (coups et soins, déjà montrés par les chiffres flottants de la scène).
function addLog(text, kind = 'info', toastOk = true) {
  if (TOUCH && toastOk && TOAST_KINDS.has(kind) && !$('#log').classList.contains('open')) toast(text, kind);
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
  $('#h-lvl').textContent = c.level;
  $('#h-medal').classList.toggle('has-face', drawPortrait(game.scene, $('#h-face'), c));
  const enMain = s.weapon.unarmed && s.ranged && !s.offhand ? s.ranged.weapon.id : s.weapon.id; // l'arc, s'il tient les deux mains
  if ($('#h-face-ico').dataset.w !== enMain) { $('#h-face-ico').innerHTML = iconeObjet(enMain); $('#h-face-ico').dataset.w = enMain; } // l'arme en main
  $('#h-hp').textContent = `${Math.max(0, c.hp)} / ${s.hpMax} PV · CA ${s.ac}`;
  const hpRatio = Math.max(0, c.hp / s.hpMax);
  $('#h-hp-fill').style.width = `${hpRatio * 100}%`;
  $('#portrait').classList.toggle('low', hpRatio > 0 && hpRatio <= 0.3);
  audio.setDanger(hpRatio > 0 && hpRatio < 0.25); // l'essieu de la charrette d'Aubin se rapproche
  // Cendre (shared/cendre.js) : la barre se remplit vers le prix du niveau suivant, à consacrer à la Veille.
  const cout = s.nextLevelCost, pret = !!cout && c.cendre >= cout;
  $('#h-xp-fill').style.width = `${cout ? Math.min(100, (c.cendre / cout) * 100) : 100}%`;
  $('#portrait .bar.xp').classList.toggle('pret', pret);
  $('#portrait .bar.xp').title = cout ? `Cendre : ${c.cendre} sur les ${cout} du niveau ${c.level + 1}${pret ? ', à consacrer à la Veille' : ''}` : `Cendre : ${c.cendre}`;
  renderConsacrer(c, cout);
  const r = c.resources, mr = s.maxResources;
  const parts = [`Cendre <b>${c.cendre}</b>${cout ? ` / ${cout}` : ''}`];
  if (mr.slots) parts.push(`Sorts <b>${r.slots}/${mr.slots}</b>`);
  if (mr.secondWind) parts.push(`Second souffle <b>${r.secondWind}/${mr.secondWind}</b>`);
  parts.push(`Fioles <b>${r.fioles ?? 0}/${mr.fioles}</b>`);
  if (mr.inspiration) parts.push(`Inspiration <b>${r.inspiration}</b>`);
  if (mr.relentless) parts.push(`Endurance <b>${r.relentless}</b>`);
  $('#h-res').innerHTML = parts.join(' · ');
  levelUi.update(c);
  renderHotbar();
  if (!$('#sheet').classList.contains('hidden')) renderSheet();
  renderBag();
  renderNotes();
  requestAnimationFrame(layoutHud);
}

// Barre d'actions : l'attaque automatique de la classe, puis 4 emplacements configurables (touches 1 à 4).
// Clic droit (ou appui long) sur un emplacement : choisir ce qu'on y met (client/ui-jeu.js, gardé par personnage).
function renderHotbar() {
  const c = game.self;
  const cls = CLASSES[c.cls];
  game.bar = loadBar(c);
  const slot = (key, id, auto, index) => {
    if (!id) {
      const b = el('div', { className: 'slot empty', title: `Emplacement ${key} vide : cliquez pour y mettre une action` });
      b.innerHTML = `<span class="face">+</span><span class="key">${key}</span>`;
      b.addEventListener('click', () => openBarMenu(index, b));
      return b;
    }
    const def = ABILITY_DEFS[id];
    let count = '';
    if (id === 'potion') count = c.inventory.potion_soins ?? 0;
    else if (def.cost === 'slot') count = c.resources.slots + (c.resources.freeSpell ?? 0);
    else if (def.cost) count = c.resources[def.cost];
    const timed = !def.instant;
    const locked = abilityLocked(c, id); // Fracassement avant le niveau 3
    const b = el('div', {
      className: `slot${auto ? ' auto' : ''}${timed ? ' timed' : ''}${locked || (count !== '' && !count) ? ' spent' : ''}`,
      title: auto ? `${def.name} (automatique : touchez un ennemi)`
        : `${def.name}${locked ? ` (niveau ${def.minLevel})` : ''} (touche ${key} ; clic droit pour changer)`,
    });
    b.innerHTML = `<span class="face">${iconeAction(id, game.stats)}</span><span class="cd"></span><span class="key">${auto ? 'auto' : key}</span>`
      + `<span class="name">${def.name}</span>${count !== '' ? `<span class="count">${count ?? 0}</span>` : ''}`;
    if (!auto) {
      b.setAttribute('role', 'button');
      b.addEventListener('click', () => { if (!b.dataset.held) useKey(key); delete b.dataset.held; });
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); openBarMenu(index, b); });
      let hold = 0; // appui long sur écran tactile
      b.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') hold = setTimeout(() => { b.dataset.held = '1'; openBarMenu(index, b); }, 550); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(hold));
    }
    return b;
  };
  // L'arc en main, sans arme de corps à corps : l'attaque automatique est le tir (shared/rules.js, tirEnMain).
  const auto = (ABILITY_DEFS[cls.auto].kind === 'weapon' && tirEnMain(c)) || cls.auto;
  $('#hotbar').replaceChildren(slot('A', auto, true, -1), ...game.bar.map((id, i) => slot(String(i + 1), id, false, i)));
}

// Menu d'un emplacement : les actions possibles pour la classe, ou « (Vide) ». Une action déjà placée ailleurs est échangée.
function openBarMenu(index, anchor) {
  document.querySelector('.bar-menu')?.remove();
  const c = game.self;
  const menu = el('div', { className: 'bar-menu', role: 'menu' }, el('small', { textContent: `Emplacement ${index + 1}` }));
  const pick = (id) => {
    const bar = [...game.bar];
    const other = id ? bar.indexOf(id) : -1;
    if (other >= 0 && other !== index) bar[other] = bar[index];
    bar[index] = id;
    saveBar(c, bar); menu.remove(); renderHotbar();
  };
  for (const id of barChoices(c.cls, c)) {
    const b = el('button', { type: 'button', className: game.bar[index] === id ? 'on' : '', role: 'menuitem' });
    b.innerHTML = `<span class="face">${iconeAction(id, game.stats)}</span><span>${ABILITY_DEFS[id].name}</span>`;
    b.addEventListener('click', () => pick(id));
    menu.append(b);
  }
  const none = el('button', { type: 'button', textContent: '(Vide)', role: 'menuitem' });
  none.addEventListener('click', () => pick(null));
  menu.append(none);
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.left + r.width / 2 - menu.offsetWidth / 2))}px`;
  menu.style.top = `${Math.max(8, r.top - menu.offsetHeight - 8)}px`;
  const off = (e) => { if (!menu.contains(e.target)) { menu.remove(); removeEventListener('pointerdown', off, true); } };
  setTimeout(() => addEventListener('pointerdown', off, true));
}

// ------------------------------------------------------------------ infobulle au survol (nom, état, menace)
const tip = el('div', { id: 'tip', className: 'hidden', role: 'tooltip' });
document.body.append(tip);
function showTip(info, cx, cy) {
  const t = tipContent(info, game.self, game.stats?.hpMax ?? 1);
  if (!t || cx == null) { tip.classList.add('hidden'); return; }
  tip.replaceChildren(el('b', { textContent: t.title }), ...t.lines.map((l) => el('span', { textContent: l })),
    ...(t.threat ? [el('span', { className: `threat ${t.threat.cls}`, textContent: `Menace : ${t.threat.label}` })] : []));
  tip.classList.remove('hidden');
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(innerWidth - w - 8, cx + 16)}px`;
  tip.style.top = `${Math.min(innerHeight - h - 8, cy + 18)}px`;
}

// ------------------------------------------------------------------ répliques du personnage aux ordres
function say(kind) {
  const c = game.self;
  const line = c && !game.state?.paused && orderBark(kind, c.cls);
  if (line) game.scene?.showBark(game.myId, line);
}

function renderSheet() {
  const c = game.self, s = game.stats;
  if (!c) return;
  const cal = game.cal ? `<h4>Calendrier</h4><p>${ordinal(game.cal.day)} jour de la ${game.cal.lune} (${game.cal.seasonName}), an ${game.cal.year} après le Glas<br><small>Soleil : ${Math.floor(game.cal.sunrise)}h – ${Math.floor(game.cal.sunset)}h${game.meteo ? ` · ${game.meteo.name}` : ''}</small></p>` : '';
  const scroll = $('#sheet').scrollTop;
  $('#sheet').innerHTML = sheetHtml(c, s, cal);
  $('#sheet').scrollTop = scroll;
}

// ------------------------------------------------------------------ sac
// Grille de 10 × 6 cases à la Diablo, poids à la Baldur's Gate (client/ui-sac.js, shared/inventaire.js).
// game.bagSel : { i, id } pour une pile de la grille, { besace: id } pour un écrit de la besace,
// { slot, id } pour un objet porté (mannequin).
function bagSelection(c) {
  const s = game.bagSel;
  if (!s) return null;
  if (s.besace) return c.inventory[s.besace] > 0 ? s : null;
  if (s.slot) return c.equipment?.[s.slot]?.id ? { slot: s.slot, id: c.equipment[s.slot].id } : null;
  const items = disposition(c);
  if (items[s.i]?.id === s.id) return s;
  const i = items.findIndex((e) => e.id === s.id); // la pile a changé de rang (vente, fusion) : on la suit
  return i >= 0 ? { i, id: s.id } : null;
}
// Détail de l'objet choisi : sa fiche complète (client/ui-fiche.js, la même que l'infobulle au survol : caractéristiques,
// « Si vous l'équipez / l'ôtez », alertes), et ce qu'on peut en faire. slot : l'objet est porté à cet emplacement.
// Sur téléphone, c'est un volet collé en bas de l'écran (en paysage, à droite), qu'une croix referme.
function itemDetail(id, buttons = '', slot = null) {
  const f = ficheObjet(id, game.self, slot);
  const titre = f?.titre ?? ITEMS[id]?.name ?? LORE_ITEMS[id]?.title ?? id;
  const corps = f ? ficheHtml(f, { titre: false }) : `<span class="sous">${gabaritTexte(id)}</span>`;
  const fermer = TOUCH ? boutonFermerHtml({ classe: 'd-fermer', data: 'desel', titre: 'Fermer la fiche de l’objet', label: 'Fermer la fiche de l’objet' }) : '';
  return `<div class="detail fiche-detail"${attrRarete(id)}><div class="d-tete">${iconeObjet(id)}<b>${titre.replace(/</g, '&lt;')}</b>${fermer}</div>`
    + `<div class="d-fiche">${corps}</div>${buttons ? `<div class="d-actions">${buttons}</div>` : ''}</div>`;
}
let bagDrag = null, bagEnAttente = false;
// Refus du serveur (bagRefus) : bandeau en bas du sac quelques secondes, et secousse de l'objet ou de l'emplacement visé.
// L'état vit ici, hors du HTML : renderBag refait tout le sac à chaque fiche et remet le bandeau après.
let bagRefus = null, bagRefusTimer = 0;
const REFUS_MS = 4000, SECOUSSE_MS = 450;
function appliquerRefus() {
  const box = $('#bag');
  box.querySelector('.bag-refus')?.remove();
  if (!bagRefus || Date.now() > bagRefus.fin) return;
  const b = el('div', { className: 'bag-refus', textContent: bagRefus.text });
  b.setAttribute('role', 'status');
  box.append(b);
  if (Date.now() < bagRefus.secousse) {
    const cible = bagRefus.slot ? box.querySelector(`.mq-slot[data-slot="${bagRefus.slot}"]`)
      : bagRefus.i != null ? box.querySelector(`.pile[data-pile="${bagRefus.i}"]${bagRefus.id ? `[data-id="${bagRefus.id}"]` : ''}`) : null;
    cible?.classList.add('secoue');
  }
}
net.handlers.bagRefus = (m) => {
  const now = Date.now();
  bagRefus = { text: m.text, slot: m.slot, i: Number.isInteger(m.i) ? m.i : null, id: m.id, fin: now + REFUS_MS, secousse: now + SECOUSSE_MS };
  clearTimeout(bagRefusTimer);
  bagRefusTimer = setTimeout(() => { bagRefus = null; $('#bag').querySelector('.bag-refus')?.remove(); }, REFUS_MS);
  if (!$('#bag').classList.contains('hidden') && !bagDrag?.dragging()) appliquerRefus();
};
function renderBag() {
  const c = game.self;
  if (!c || $('#bag').classList.contains('hidden')) return;
  // Pas de redessin au milieu d'un glisser (une fiche arrive à chaque coup reçu) : il effacerait surbrillance et cadre.
  if (bagDrag?.dragging()) { bagEnAttente = true; return; }
  bagEnAttente = false;
  game.bagSel = bagSelection(c);
  const sel = game.bagSel, id = sel?.id ?? sel?.besace;
  const pile = sel?.besace || sel?.slot ? null : disposition(c)[sel?.i];
  const g = id ? gabarit(id) : null;
  const buttons = !id ? '' : [
    sel.slot ? `<button type="button" class="use" data-unequip="${sel.slot}">Retirer</button>` : '',
    pile && equipable(id) && !refusEchange(c, emplacementPour(c, id), id) ? '<button type="button" class="use" data-equip>Équiper</button>' : '',
    id === 'potion_soins' ? '<button type="button" class="use" data-use="potion">Boire</button>' : '',
    ITEMS[id]?.usable ? `<button type="button" class="use" data-use-item="${id}">${ITEMS[id].usable}</button>` : '',
    LORE_ITEMS[id] ? `<button type="button" class="use" data-read="${id}">Lire</button>` : '',
    pile && g.w !== g.h ? '<button type="button" class="use" data-turn>Tourner</button>' : '',
    pile && !ITEMS[id]?.quest ? '<button type="button" class="use" data-deposer title="Le poser à vos pieds : un tas que tous peuvent ramasser, jusqu’à la prochaine Veille">Déposer au sol</button>' : '',
  ].join('');
  const detail = id ? itemDetail(id, buttons, sel.slot ?? null)
    : `<div class="detail hint">${TOUCH ? 'Touchez un objet pour le choisir, puis une case vide pour l’y poser, ou un emplacement du mannequin pour l’équiper.' : 'Clic droit sur un objet : l’équiper, le boire ou le lire (sur le mannequin : le ranger). Double-clic : équiper ou retirer. Glissez un objet pour le déplacer (clic droit ou R pendant le glissement : le tourner), ou hors du sac pour le poser au sol.'}</div>`;
  const focus = cleFocus($('#bag')); // rendu au même contrôle après le redessin (clavier : Tab, Entrée), ui-focus.js
  $('#bag').innerHTML = `<div class="bag-head"><b>Sac</b>${bourseHtml(c)}<button type="button" class="use sort" data-sort title="Regrouper les piles et ranger les grands objets d’abord">Ranger</button>${boutonFermerHtml()}</div>
    <div class="bag-corps"><div class="bag-mq">${mannequinHtml(c, game.stats, { sel: sel?.slot, porter: pile ? id : null })}</div>
    <div class="bag-sac">${grilleHtml(c, { sel: sel?.besace || sel?.slot ? null : sel?.i })}${jaugeHtml(c)}${besaceHtml(c, sel?.besace)}${detail}</div></div>
    <p class="warn-death">À votre mort, votre cendre et le contenu du sac tombent dans votre dépouille : mourez avant de les reprendre, et ce que garde la cendre est oublié une seconde fois. La besace et l’équipement porté restent sur vous.</p>`;
  appliquerRefus();
  rendreFocus($('#bag'), focus);
  // Téléphone : le volet du détail couvre le bas du sac ; on réserve sa hauteur (--volet) pour pouvoir tout faire
  // défiler au-dessus, et l'objet choisi reste visible au-dessus du volet.
  const bag = $('#bag');
  bag.classList.toggle('avec-volet', !!id);
  if (!TOUCH) return;
  const volet = id ? bag.querySelector('.fiche-detail') : null;
  bag.style.setProperty('--volet', `${volet ? volet.offsetHeight : 0}px`);
  if (volet && matchMedia('(orientation: portrait)').matches) bag.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
}
function toggleBag() {
  const open = $('#bag').classList.toggle('hidden') === false;
  $('#bag-toggle').classList.toggle('on', open);
  if (open) panneaux.ouvrirLateral('sac');
  renderBag();
}
$('#bag-toggle').addEventListener('click', toggleBag);
// Glisser-déposer entre le sac, la dépouille et le marchand ; toucher une case vide y pose la pile choisie.
bagDrag = installBagDrag({
  net, game,
  onEnd: () => { if (bagEnAttente) renderBag(); },
  onSelectCell: (x, y) => {
    const s = game.bagSel;
    // Un objet porté choisi, puis une case vide : il retourne au sac, à cette place.
    if (s?.slot) { annoncerEquipement('oter', s.id); net.send({ t: 'unequip', slot: s.slot, at: { x, y } }); game.bagSel = null; return; }
    const p = s && !s.besace ? disposition(game.self)[s.i] : null;
    if (!p) return;
    net.send({ t: 'bagMove', i: s.i, item: s.id, x, y, rot: p.rot });
    sonObjet('poser', s.id);
    game.bagSel = null;
  },
});
$('#bag').addEventListener('click', (e) => {
  // Double-clic (souris) : équiper un objet du sac à sa place naturelle, ou ranger un objet porté (ui-double-clic.js).
  const dbl = doubleClicSouris(e) && ordreDoubleClicSac(e.target, equipable);
  if (dbl) { annoncerEquipement(dbl.geste, dbl.id); net.send(dbl.ordre); game.bagSel = null; return renderBag(); }
  if (e.target.closest('[data-desel]')) { game.bagSel = null; return renderBag(); }
  if (e.target.closest('.fermer')) return toggleBag();
  if (e.target.closest('[data-sort]')) return net.send({ t: 'bagSort' });
  const rd = e.target.closest('[data-read]');
  if (rd) return net.send({ t: 'readItem', item: rd.dataset.read });
  const useItem = e.target.closest('[data-use-item]');
  if (useItem) return net.send({ t: 'useItem', item: useItem.dataset.useItem });
  const use = e.target.closest('[data-use]');
  if (use) return useKey(use.dataset.use);
  // Tourner la pile choisie sur place (sur téléphone, à défaut de clic droit pendant le glissement).
  if (e.target.closest('[data-turn]') && game.bagSel && !game.bagSel.besace) {
    const p = disposition(game.self)[game.bagSel.i];
    if (p) net.send({ t: 'bagMove', i: game.bagSel.i, item: game.bagSel.id, x: p.x, y: p.y, rot: !p.rot });
    return;
  }
  const b = e.target.closest('[data-besace]');
  if (b) { game.bagSel = game.bagSel?.besace === b.dataset.besace ? null : { besace: b.dataset.besace }; return renderBag(); }
  // Déposer au sol la pile choisie : un tas aux pieds du personnage (server/zone.js, dropOnGround).
  if (e.target.closest('[data-deposer]') && game.bagSel?.id && game.bagSel.i != null) {
    sonObjet('poser', game.bagSel.id);
    net.send({ t: 'drop', item: game.bagSel.id, i: game.bagSel.i });
    game.bagSel = null;
    return renderBag();
  }
  // Mannequin : Équiper / Retirer depuis le détail ; toucher un emplacement avec un objet du sac en main l'y équipe.
  if (e.target.closest('[data-equip]') && game.bagSel?.id && game.bagSel.i != null) {
    annoncerEquipement('equiper', game.bagSel.id);
    net.send({ t: 'equip', item: game.bagSel.id, i: game.bagSel.i });
    game.bagSel = null;
    return;
  }
  const un = e.target.closest('[data-unequip]');
  if (un) { annoncerEquipement('oter', game.bagSel?.id); net.send({ t: 'unequip', slot: un.dataset.unequip }); game.bagSel = null; return; }
  const slotEl = e.target.closest('[data-slot]');
  if (slotEl) {
    const s = game.bagSel, slot = slotEl.dataset.slot;
    if (s && !s.besace && !s.slot) { // un objet du sac en main : on l'équipe ici (le serveur explique un refus)
      annoncerEquipement('equiper', s.id);
      net.send({ t: 'equip', item: s.id, slot, i: s.i });
      game.bagSel = null;
      return;
    }
    game.bagSel = slotEl.dataset.id && s?.slot !== slot ? { slot, id: slotEl.dataset.id } : null;
    return renderBag();
  }
  const cell = e.target.closest('[data-pile]');
  if (cell) {
    const i = Number(cell.dataset.pile), id = cell.dataset.id;
    const s = game.bagSel;
    // Toucher une autre pile du même objet avec une pile en main : elles se fondent.
    if (s && !s.besace && !s.slot && s.i !== i && s.id === id) {
      const p = disposition(game.self)[i];
      net.send({ t: 'bagMove', i: s.i, item: s.id, x: p.x, y: p.y, rot: disposition(game.self)[s.i]?.rot });
      sonObjet('poser', id);
      game.bagSel = null;
      return;
    }
    game.bagSel = s && !s.besace && !s.slot && s.i === i ? null : { i, id };
    if (game.bagSel) sonObjet('prendre', id); // l'objet est choisi : on le prend en main
    renderBag();
  }
});
// Clic droit (PC) : l'action principale de l'objet, comme dans Diablo — équiper, boire ou utiliser, lire (besace),
// ranger un objet porté. Pendant un glisser, le clic droit tourne l'objet (ui-sac.js) ; jamais de menu du navigateur ici.
$('#bag').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (bagDrag?.dragging()) return;
  const pile = e.target.closest('[data-pile]');
  if (pile) {
    const id = pile.dataset.id;
    game.bagSel = null;
    if (equipable(id)) { annoncerEquipement('equiper', id); return net.send({ t: 'equip', item: id, i: Number(pile.dataset.pile) }); }
    if (id === 'potion_soins') return useKey('potion');
    if (ITEMS[id]?.usable) return net.send({ t: 'useItem', item: id });
    if (LORE_ITEMS[id]) return net.send({ t: 'readItem', item: id });
    return;
  }
  const bes = e.target.closest('[data-besace]');
  if (bes) return net.send({ t: 'readItem', item: bes.dataset.besace });
  const slot = e.target.closest('[data-slot][data-id]');
  if (slot) { annoncerEquipement('oter', slot.dataset.id); net.send({ t: 'unequip', slot: slot.dataset.slot }); game.bagSel = null; }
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
  const open = $('#sheet').classList.toggle('hidden') === false;
  $('#sheet-toggle').classList.toggle('on', open);
  if (open) panneaux.ouvrirLateral('fiche');
  renderSheet();
}
$('#sheet-toggle').addEventListener('click', toggleSheet);
$('#h-medal').addEventListener('click', toggleSheet);
$('#sheet').addEventListener('click', (e) => { if (e.target.closest('.fermer')) toggleSheet(); });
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
$('#consacrer-btn').addEventListener('click', () => net.send({ t: 'consacrer' }));
// « Consacrer la cendre » (autel de la Veille) : le prix du niveau suivant, et ce qu'on en a.
function renderConsacrer(c, cout) {
  const b = $('#consacrer-btn');
  const texte = cout ? `Consacrer la cendre (${cout})` : 'Consacrer la cendre';
  if (b.textContent !== texte) b.textContent = texte;
  b.disabled = !cout || c.cendre < cout;
  b.title = !cout ? 'Vous êtes au plus haut niveau.'
    : c.cendre >= cout ? `Brûler ${cendres(cout)} sous la Veille pour vous souvenir (niveau ${c.level + 1}).`
      : `Il vous faut ${cendres(cout)} pour le niveau ${c.level + 1} : il vous en manque ${c.cendre >= 0 ? cout - c.cendre : cout}.`;
}

// Sauvegarde rapide (F5) et chargement rapide (F9), en solo seulement : une copie par personnage (client/saves.js).
// Le chargement recharge la page sur la copie ; plus rien n'est écrit entre-temps (le monde est figé).
function quick(saving) {
  if (!SOLO || game.mode !== 'solo' || !net.local?.flush) return addLog('Sauvegarde rapide : en solo seulement.', 'warn');
  if (saving) {
    if (game.self?.prologue && !game.self.flags?.reveil_fini) return addLog('Pas de sauvegarde rapide pendant le réveil.', 'warn');
    net.local.flush();
    game.saveFog?.();
    if (saves.quickSave(net.local.slot())) { addLog('Sauvegarde rapide (F9 pour y revenir).', 'level'); audio.sfx('fragment'); }
    return;
  }
  const q = saves.quickInfo(net.local.slot());
  if (!q) return addLog('Aucune sauvegarde rapide pour ce personnage (F5 pour en faire une).', 'warn');
  const at = new Date(q.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (!confirm(`Revenir à la sauvegarde rapide de ${at} ? Ce qui s’est passé depuis sera perdu.`)) return;
  net.local.freeze();
  game.fogFrozen = true;
  saves.quickLoad(net.local.slot());
  try { sessionStorage.setItem('brumeval-reprise', net.local.slot()); } catch { /* ignoré */ }
  location.reload();
}

function useKey(key) {
  const c = game.self;
  if (!c) return;
  // 9 : une gorgée de fiole de cendre ; « potion » : la potion de soins bue depuis le sac.
  const id = key === '9' ? 'fiole' : key === 'potion' ? 'potion' : game.bar?.[Number(key) - 1];
  if (!id) return;
  const def = ABILITY_DEFS[id];
  if (abilityLocked(c, id)) { addLog(`${def.name} : il faut être niveau ${def.minLevel}.`, 'warn'); return; }
  // Sort de zone : on vise au sol (aperçu du cercle ou du cône sous la souris), Échap ou clic droit pour annuler.
  if (def.kind === 'area') {
    if (game.scene?.aim?.id === id) { game.scene.cancelAim(); return; }
    game.scene?.startAim(id, def, (x, y) => { net.send({ t: 'ability', key: id, x, y }); say('attack'); });
    addLog(`${def.name} : ${def.shape === 'cone' ? 'choisissez la direction' : 'choisissez où frapper'} (Échap pour annuler).`, 'system');
    return;
  }
  // Ennemi visé : celui sous la souris d'abord (tir à l'arc sans s'approcher), sinon la cible choisie.
  const target = def.ally ? (game.allyTarget ?? null) : (game.scene?.hoveredMonster() ?? game.scene?.targetId ?? null);
  net.send({ t: 'ability', key: id, target });
  if (!def.ally && !def.instant) say('attack');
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
  if (e.key === 'F5' || e.key === 'F9') { e.preventDefault(); quick(e.key === 'F5'); return; }
  // Un bouton d'un panneau, ou atteint au clavier, garde Entrée (l'activer) et Tab (passer au suivant) : clavier.js.
  if ((e.key === 'Enter' || e.key === 'Tab') && toucheInterface()) return;
  if (e.key === 'Enter') { chatInput.focus(); e.preventDefault(); return; }
  if (e.key === 'Tab') { e.preventDefault(); game.scene?.setRevealAll(true); return; } // tant qu'elle est maintenue
  if (dialogueKey(e)) return;
  if (['1', '2', '3', '4', '9'].includes(e.key)) useKey(e.key);
  if (e.key === 'c' || e.key === 'C') toggleSheet();
  if (e.key === 'i' || e.key === 'I') toggleBag();
  if (e.key === 'n' || e.key === 'N') toggleNotes('fragments');
  if (e.key === 'k' || e.key === 'K') $('#quests-toggle').click();
  if (e.key === 'm' || e.key === 'M') $('#sound-toggle').click();
  if (e.key === 'j' || e.key === 'J') $('#log-toggle').click();
  if (e.key === 'l' || e.key === 'L') toggleMap();
  // Échap : la montée de niveau se ferme seule, avant tout le reste (elle remet à plus tard).
  if (e.key === 'Escape' && panneaux.echapPrioritaire()) return;
  if (e.key === 'Escape' && game.scene?.aim) { game.scene.cancelAim(); return; } // visée d'un sort de zone
  if (e.key === 'Escape') {
    // Dialogue obligatoire : Échap ne ferme rien et n'ouvre pas le menu, il rappelle seulement qu'il faut répondre.
    if (game.dlgLocked && !$('#dialogue').classList.contains('hidden')) { net.handlers.dlgLocked(); return; }
    // Échap : ferme d'abord ce qui est ouvert (menu, panneaux, dialogue), sinon ouvre le menu.
    game.allyTarget = null; game.scene?.clearTarget();
    if (!panneaux.echap()) setMenu(true);
  }
});

// Tab relâchée (ou fenêtre quittée) : les contours de tout ce qui est interactif s'éteignent.
window.addEventListener('keyup', (e) => { if (e.key === 'Tab') game.scene?.setRevealAll(false); });
window.addEventListener('blur', () => game.scene?.setRevealAll(false));
// Téléphone : le bouton « Révéler » détoure tout ce qui est interactif pendant quelques secondes (ou jusqu'au clic suivant).
let revealTimer = 0;
$('#reveal-btn').addEventListener('click', () => {
  const btn = $('#reveal-btn');
  const on = !btn.classList.contains('on');
  btn.classList.toggle('on', on);
  game.scene?.setRevealAll(on);
  clearTimeout(revealTimer);
  if (on) revealTimer = setTimeout(() => { btn.classList.remove('on'); game.scene?.setRevealAll(false); }, 5000);
});

// Déplacement au clavier (ZQSD / WASD / flèches), sauf pendant une saisie ou sous un panneau modal
// (panneau modal du registre ouvert). Se mettre en marche ferme le dialogue ou l'écrit ouvert et lâche la cible.
const keyboard = installKeyboardMove({
  send: (msg) => net.send(msg),
  enabled: () => game.started && !panneaux.modalOuvert(),
  onStart: () => { panneaux.fermerJeu(); game.scene?.clearTarget(); },
});
installJoystick($('#joystick'), (dirs) => keyboard.setStick(dirs));

// ------------------------------------------------------------------ menu (bouton « Menu » ou Échap)
const menuBtn = $('#menu-btn');
const menuOpen = () => $('#toggles').classList.contains('open');
function setMenu(open) {
  $('#toggles').classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
}
menuBtn.addEventListener('click', () => setMenu(!menuOpen()));
// Un choix du menu le referme, sauf les réglages qu'on fait défiler (son).
$('#toggles').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && b.id !== 'sound-toggle') setMenu(false);
});
// Retour à l'écran titre : la partie est enregistrée au déchargement de la page (local-net.js), puis la page repart à zéro.
$('#title-btn').addEventListener('click', () => {
  const ask = game.mode === 'host' ? "Revenir à l’écran titre ? La veillée s’arrêtera pour tous les joueurs."
    : game.mode === 'guest' ? "Revenir à l’écran titre ? Vous quitterez la veillée."
      : !SOLO ? accorder("Revenir à l’écran titre ? Vous serez déconnecté{e}.", game.self) : null;
  if (ask && !confirm(ask)) return;
  location.reload();
});
// Le badge du menu reprend celui du chat.
new MutationObserver(() => {
  $('#menu-badge').textContent = $('#chat-badge').textContent;
  $('#menu-badge').classList.toggle('hidden', $('#chat-badge').classList.contains('hidden'));
}).observe($('#chat-badge'), { attributes: true, childList: true });

// ------------------------------------------------------------------ transfert d'inventaire (fouiller une dépouille)
// Deux grilles côte à côte, comme dans Baldur's Gate : toucher un objet de la dépouille le prend,
// toucher un objet du sac le dépose dans la dépouille.
function renderLoot() {
  const l = game.loot, c = game.self;
  if (!l || !c || $('#loot').classList.contains('hidden')) return;
  const cell = (attr, id, n, name) => `<button type="button" class="cell" ${attr}="${id}" data-fiche="${id}"${attrRarete(id)} title="${name}">${iconeObjet(id)}${n > 1 ? `<span class="n">${n}</span>` : ''}</button>`;
  const empty = (k) => Array.from({ length: k }, () => '<div class="cell empty"></div>');
  const fill = (cells, min) => [...cells, ...empty(Math.max(0, min - cells.length))].join('');
  const there = [
    ...(l.cendre ? [cell('data-take', 'cendre', l.cendre, cendres(l.cendre))] : []),
    ...Object.entries(l.items).map(([id, n]) => cell('data-take', id, n, ITEMS[id]?.name ?? id)),
  ];
  $('#loot').innerHTML = `<div class="bag-head"><b>Fouiller</b>${bourseHtml(c)}${boutonFermerHtml()}</div>
    <div class="xfer">
      <section data-drop="loot"><h5>${l.label}</h5><div class="grid">${fill(there, 10)}</div>
        <button type="button" class="use take-all"${there.length ? '' : ' disabled'}>Tout prendre</button></section>
      <section><h5>Votre sac</h5>${grilleHtml(c)}${jaugeHtml(c)}${besaceHtml(c)}</section>
    </div>
    <p class="xfer-hint">Touchez un objet de la dépouille pour le prendre, une pile du sac pour l’y déposer, ou glissez-les d’une grille à l’autre.</p>`;
}
$('#loot').addEventListener('click', (e) => {
  const l = game.loot;
  if (!l) return;
  if (e.target.closest('.fermer')) return closeLoot(true);
  if (e.target.closest('.take-all')) return net.send({ t: 'take', id: l.id, item: 'tout' });
  const take = e.target.closest('[data-take]');
  if (take) return net.send({ t: 'take', id: l.id, item: take.dataset.take });
  const put = e.target.closest('[data-pile]');
  if (put) net.send({ t: 'put', id: l.id, item: put.dataset.id, i: Number(put.dataset.pile) });
});
function closeLoot(tellServer) {
  if (tellServer && game.loot) net.send({ t: 'closeLoot' });
  game.loot = null;
  $('#loot').classList.add('hidden');
}


// ------------------------------------------------------------------ dialogues
// Comme dans Baldur's Gate : la caméra se pose sur le PNJ qui parle. Le joueur choisit une réplique, qu'il dit en bulle
// (la caméra reste sur le PNJ), puis le PNJ répond ; à la fin, retour au joueur.
// Dialogue obligatoire (m.locked, ex. le réveil) : on ne peut ni le fermer ni bouger tant qu'il attend une réponse.
const SPEAK_DELAY = 850; // ms pendant lesquels on voit le joueur dire sa réplique avant la réponse du PNJ
function hideDialogue() {
  const box = $('#dialogue');
  if (box.classList.contains('hidden') || game.dlgLocked) return false;
  box.classList.add('hidden');
  game.scene?.focusOn(null);
  return true;
}
function speak(label, send) {
  const box = $('#dialogue');
  box.querySelectorAll('.dlg-topics button').forEach((b) => { b.disabled = true; });
  if (!/^[([]/.test(label)) game.scene?.showBark(game.myId, label); // une action entre parenthèses ne se dit pas
  game.spokeAt = performance.now();
  send();
}
function openDialogue(m) {
  // La réplique du joueur reste un instant à l'écran avant la réponse du PNJ.
  const wait = game.spokeAt ? Math.max(0, SPEAK_DELAY - (performance.now() - game.spokeAt)) : 0;
  game.spokeAt = 0;
  if (wait > 0) { clearTimeout(game.dlgTimer); game.dlgTimer = setTimeout(() => renderDialogue(m), wait); return; }
  renderDialogue(m);
}
function renderDialogue(m) {
  game.dialogueNpc = m.id;
  game.dlgLocked = !!m.locked;
  const box = $('#dialogue');
  const choices = [];
  const choice = (n, label, cls, onPick) => {
    const b = el('button', { type: 'button', className: cls }, el('span', { className: 'num', textContent: `${n}.` }), el('span', { textContent: label }));
    b.addEventListener('click', onPick);
    choices.push(b);
    return b;
  };
  // Réponses du joueur (dialogue à choix) : il faut en choisir une, pas de « Partir ».
  if (m.replies?.length) m.replies.forEach((r, i) => choice(i + 1, r.label, 'reply', () => speak(r.label, () => net.send({ t: 'talk', id: m.id, topic: r.id }))));
  else {
    m.topics.forEach((t, i) => choice(i + 1, t.label, t.heard ? 'heard' : '', () => speak(t.label, () => net.send({ t: 'talk', id: m.id, topic: t.id }))));
    choice(m.topics.length + 1, 'Partir', 'bye', () => hideDialogue());
  }
  const npc = game.state?.npcs?.find((n) => n.id === m.id) ?? (String(m.id).startsWith('n_') ? { key: String(m.id).slice(2) } : null);
  const pid = npcPortraitId(npc);
  box.classList.add('has-portrait'); // portrait du PNJ, ou repli à son initiale
  box.classList.toggle('locked', game.dlgLocked);
  box.replaceChildren(
    el('figure', { className: `dlg-portrait${pid ? '' : ' none'}` }, pid ? portraitImg(pid, portraitEntry(pid)?.name ?? '') : portraitFallback(m.name)),
    el('div', { className: 'dlg-head' }, el('b', { textContent: m.name }), el('span', { textContent: m.title ? m.title : '' })),
    el('div', { className: 'dlg-body' },
      el('p', { className: 'dlg-text', textContent: fr(`« ${m.text} »`) }),
      ...(m.after ? [el('p', { className: 'dlg-after', textContent: fr(m.after) })] : [])),
    el('div', { className: 'dlg-topics' }, ...choices),
  );
  box.classList.remove('hidden');
  game.scene?.focusOn(m.id);
}
// Ordre refusé pendant un dialogue obligatoire : on le rappelle, sans insister.
net.handlers.dlgLocked = () => {
  const box = $('#dialogue');
  box.classList.remove('nudge'); void box.offsetWidth; box.classList.add('nudge');
  if (performance.now() - (game.lockWarnAt ?? -1e9) > 4000) {
    game.lockWarnAt = performance.now();
    addLog(`Répondez d’abord à ${box.querySelector('.dlg-head b')?.textContent ?? 'votre interlocuteur'}.`, 'warn');
  }
};
// Choix au clavier (1, 2, 3…) tant que le dialogue est ouvert.
function dialogueKey(e) {
  const box = $('#dialogue');
  if (box.classList.contains('hidden') || !/^[1-9]$/.test(e.key)) return false;
  const b = box.querySelectorAll('.dlg-topics button')[Number(e.key) - 1];
  if (!b) return false;
  b.click();
  return true;
}

// ------------------------------------------------------------------ écrits et fragments
function openReading(m) {
  const box = $('#reading');
  box.replaceChildren(el('div', { className: 'scroll' },
    boutonFermer(() => box.classList.add('hidden')),
    el('div', { className: 'rod', ariaHidden: 'true' }),
    el('div', { className: 'parchment' }, el('h4', { textContent: m.title }), el('div', { className: 'orn-rule', ariaHidden: 'true' }), el('p', { textContent: fr(m.text) })),
    el('div', { className: 'rod', ariaHidden: 'true' })));
  box.classList.remove('hidden');
  audio.ui('parchemin'); // aussi quand un écrit en remplace un autre déjà ouvert
}
// Clic sur le fond assombri, autour du rouleau : fermer (comme la carte).
$('#reading').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.classList.add('hidden'); });

const fragmentText = (id) => fragmentOf(id, game.self);

function renderNotes() {
  const c = game.self;
  if (!c || $('#notes').classList.contains('hidden')) return;
  const tab = game.notesTab ?? 'fragments';
  const close = boutonFermer(() => toggleNotes(tab));
  const tabBtn = (id, label) => {
    const b = el('button', { type: 'button', className: `notes-tab${tab === id ? ' on' : ''}`, textContent: label });
    b.addEventListener('click', () => { game.notesTab = id; renderNotes(); });
    return b;
  };
  const opened = new Set([...$('#notes').querySelectorAll('details[open] summary')].map((x) => x.textContent));
  let count, body;
  if (tab === 'quetes') {
    const quests = journalOf(c);
    const active = quests.filter((q) => q.state === 'actif').length;
    count = `${active} en cours`;
    body = quests.length
      ? el('div', { className: 'frag-list quest-list' }, ...quests.map((q, i) => el('details', { open: opened.size ? opened.has(q.title) : (q.state === 'actif' && i === 0), className: `q-${q.state}` },
        el('summary', { textContent: q.title }, el('span', { className: 'q-state', textContent: q.state === 'actif' ? (q.goal ?? '') : q.state === 'fini' ? 'accomplie' : 'échouée' })),
        ...q.entries.map((t, k) => el('p', { className: k === q.entries.length - 1 && q.state === 'actif' ? 'q-current' : '', textContent: fr(t) })))))
      : el('p', { className: 'frag-empty', textContent: 'Aucune quête. À Cendrefort, les gens ne demandent rien : il faut leur parler longtemps pour qu’ils avouent ce qui leur manque.' });
  } else {
    const notes = (c.notes ?? []).map(fragmentText).filter(Boolean);
    count = `${notes.length} trouvé${notes.length > 1 ? 's' : ''}`;
    body = notes.length
      ? el('div', { className: 'frag-list' }, ...notes.map((n) => el('details', { open: opened.has(n.title) }, el('summary', { textContent: n.title }), el('p', { textContent: fr(n.text) }))))
      : el('p', { className: 'frag-empty', textContent: 'Rien encore. Les murs, les tombes et les morts ont pourtant beaucoup à dire, à qui sait regarder.' });
  }
  $('#notes').replaceChildren(el('div', { className: 'notes-page' },
    el('div', { className: 'bag-head' }, el('div', { className: 'notes-tabs', role: 'tablist' }, tabBtn('quetes', 'Quêtes'), tabBtn('fragments', 'Fragments')), el('span', { className: 'count', textContent: count }), close),
    el('div', { className: 'orn-rule', ariaHidden: 'true' }),
    body,
  ));
}
// Ouvre le journal sur un onglet ; le referme si on redemande l'onglet déjà affiché.
function toggleNotes(tab = 'fragments') {
  const box = $('#notes');
  const wasOpen = !box.classList.contains('hidden');
  const open = !(wasOpen && (game.notesTab ?? 'fragments') === tab);
  game.notesTab = tab;
  box.classList.toggle('hidden', !open);
  $('#notes-toggle').classList.toggle('on', open && tab === 'fragments');
  $('#quests-toggle').classList.toggle('on', open && tab === 'quetes');
  if (open) panneaux.ouvrirLateral('journal');
  if (open && !wasOpen) box.replaceChildren(); // pas de détails « ouverts » hérités d'un autre onglet
  renderNotes();
}
$('#notes-toggle').addEventListener('click', () => toggleNotes('fragments'));
$('#quests-toggle').addEventListener('click', () => { $('#quests-toggle').classList.remove('news'); toggleNotes('quetes'); });

// ------------------------------------------------------------------ son
const soundBtn = $('#sound-toggle');
// Libellé « Son : musique et effets » → titre « Son » + état en petit.
function setToggleLabel(btn, text) {
  const [main, ...rest] = text.split(' : ');
  btn.querySelector('.lbl').textContent = main;
  let sub = btn.querySelector('.sub');
  if (!sub) { sub = el('span', { className: 'sub' }); btn.querySelector('.lbl').after(sub); }
  sub.textContent = rest.join(' : ');
  btn.title = text;
}
setToggleLabel(soundBtn, audio.label());
soundBtn.addEventListener('click', () => { audio.unlock(); audio.cycleMode(); setToggleLabel(soundBtn, audio.label()); addLog(audio.label(), 'system'); });
// Écran titre : sa musique (au premier geste), un petit bouton son, et les bruitages d'interface partout.
const titleSound = $('#title-sound');
const showTitleSound = () => {
  titleSound.title = `${audio.label()} (cliquer pour changer)`;
  titleSound.ariaLabel = audio.label();
  titleSound.dataset.mode = audio.mode;
  titleSound.querySelector('.lbl').textContent = audio.label().split(' : ')[1];
};
showTitleSound();
titleSound.addEventListener('click', () => {
  audio.unlock(); audio.play('titre'); audio.cycleMode();
  showTitleSound(); setToggleLabel(soundBtn, audio.label());
});
installTitleMusic(audio, () => !game.started && !$('#lobby').classList.contains('hidden'));
installUiSounds(audio);
installCredits();
// Répliques du personnage aux ordres (bulle au-dessus de lui), comme les voix de Baldur's Gate.
const barksBtn = $('#barks-toggle');
const barksLabel = () => `Répliques : ${barksOn() ? 'oui' : 'non'}`;
setToggleLabel(barksBtn, barksLabel());
barksBtn.addEventListener('click', () => { setBarks(!barksOn()); setToggleLabel(barksBtn, barksLabel()); addLog(barksLabel(), 'system'); });

// ------------------------------------------------------------------ pause tactique (voir pause-ui.js)
const pauseUi = createPauseUi({ send: (m) => net.send(m), scene: () => game.scene, log: addLog, touch: TOUCH, onOpenPanel: () => panneaux.ouvrirLateral('pauses') });
for (const [t, extra] of [['welcome', (m) => pauseUi.start(m.solo)], ['state', (m) => pauseUi.onState(m)]]) {
  const base = net.handlers[t];
  net.handlers[t] = (m) => { base(m); extra(m); };
}
net.handlers.pause = (m) => pauseUi.onPause(m);
// Pause automatique à l'ouverture du sac (solo) : on suit l'état visible du sac, quelle que soit la façon dont il se ferme.
{
  let bagWasOpen = false;
  new MutationObserver(() => {
    const open = !$('#bag').classList.contains('hidden');
    if (open !== bagWasOpen) { bagWasOpen = open; pauseUi.bagOpen(open); }
  }).observe($('#bag'), { attributes: true, attributeFilter: ['class'] });
}

// ------------------------------------------------------------------ brouillard de guerre et carte (solo)
// Ce que le personnage a vu (shared/brouillard.js) : voile dans la scène, carte de zone (L), rangé avec sa partie.
// Un brouillard et des notes par carte (shared/brouillard.js, shared/notes-carte.js), rangés ensemble.
function startFog() {
  const slot = net.local.slot(); // emplacement figé à l'ouverture de la partie (un autre onglet peut changer le courant)
  const fogs = decodeFogs(saves.loadFog(slot));
  const notesRangees = lireNotesCartes(saves.loadNotes(slot));
  const notesParCarte = new Map();
  let dirty = false;
  // Brouillard et notes de la carte affichée.
  const useMap = () => {
    const world = game.scene.world;
    game.fog = fogOf(fogs, world.id, world.W, world.H);
    if (!notesParCarte.has(world.id)) notesParCarte.set(world.id, chargerNotes(notesRangees.get(world.id), world));
    game.notes = notesParCarte.get(world.id);
    game.scene.setFog(game.fog, { onReveal: () => { dirty = true; } });
    game.map?.setWorld(world);
  };
  game.saveFog = () => {
    if (!dirty || game.fogFrozen) return;
    dirty = false;
    saves.storeFog(encodeFogs(fogs), slot);
  };
  useMap();
  game.onMapChange = () => { game.saveFog(); useMap(); };
  setInterval(game.saveFog, 5000);
  addEventListener('pagehide', game.saveFog);
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.saveFog(); });
  game.map = createMapPanel({
    root: $('#carte'), button: $('#map-toggle'), world: game.scene.world,
    getFog: () => game.fog,
    getChar: () => game.self,
    getPos: () => { const me = game.state?.players?.find((p) => p.id === game.myId); return me ? { x: me.x, y: me.y } : null; },
    onTravel: (x, y) => {
      if (game.scene?.space) { addLog('Sortez d’abord : la carte ne montre que les chemins du dehors.', 'warn'); return false; }
      if (game.dlgLocked) { net.handlers.dlgLocked?.(); return false; }
      keyboard.forget();
      net.send({ t: 'move', x, y, voyage: true }); // le serveur renvoie le chemin (message voyage), puis sa fin
      say('move');
      return true;
    },
    log: addLog,
    getVoyage: () => game.voyage,
    getNotes: () => game.notes,
    setNotes: (notes) => {
      game.notes = notes;
      notesParCarte.set(game.scene.world.id, notes);
      notesRangees.set(game.scene.world.id, serialiserNotes(notes)); // les autres cartes gardent leurs notes telles quelles
      saves.storeNotes(serialiserNotesCartes(notesRangees), slot);
    },
  });
  $('#map-toggle').classList.remove('hidden');
  if (new URLSearchParams(location.search).has('debug')) window.__carte = game.map;
}
// Voyage lancé depuis la carte : { x, y, path } au départ (tracé sur la carte, fanion au sol), { fin } à l'arrivée,
// à l'annulation (autre ordre) ou quand un ennemi est en vue.
net.handlers.voyage = (m) => {
  game.voyage = m.fin ? null : { x: m.x, y: m.y, path: m.path ?? [] };
  game.scene?.setDestination(game.voyage);
  game.map?.refresh();
};
function toggleMap() {
  if (!game.map) return addLog('La carte de zone : en solo seulement.', 'warn');
  if (!game.map.isOpen()) panneaux.fermerTout();
  game.map.toggle();
}
$('#map-toggle').addEventListener('click', () => toggleMap());
// ------------------------------------------------------------------ montée de niveau (voir ui-niveau.js)
const levelUi = createLevelUi({ send: (m) => net.send(m), onOpen: () => panneaux.fermerJeu() });
net.handlers.levelRefused = (m) => levelUi.onRefused(m);

// ------------------------------------------------------------------ registre des panneaux (voir panneaux.js)
// L'ordre compte : Échap ferme dans cet ordre, et un panneau « prioritaire » ou « seul » passe avant les autres.
{
  const vu = (sel) => () => !$(sel).classList.contains('hidden');
  const cacher = (sel, ...boutons) => () => { $(sel).classList.add('hidden'); for (const b of boutons) $(b)?.classList.remove('on'); };
  const ouvertTactile = (sel) => () => TOUCH && $(sel).classList.contains('open');
  const replier = (sel, bouton) => () => { $(sel).classList.remove('open'); $(bouton).classList.remove('on'); };
  panneaux.ajouter(
    { id: 'niveau', ouvert: () => levelUi.isOpen(), fermer: () => levelUi.close(), modal: true, echap: 'prioritaire' },
    // Note ouverte sur la carte (ou punaise en main) : Échap la referme seule, la carte reste ouverte.
    { id: 'note-carte', ouvert: () => !!game.map?.noteOuverte(), fermer: () => game.map.fermerNote(), modal: true, echap: 'prioritaire' },
    { id: 'menu', ouvert: menuOpen, fermer: () => setMenu(false), jeu: true, echap: 'seul' },
    { id: 'fouille', ouvert: () => !!game.loot, fermer: () => closeLoot(true), jeu: true, echap: true },
    { id: 'carte', ouvert: () => !!game.map?.isOpen(), fermer: () => game.map.hide(), modal: true, jeu: true, echap: true },
    { id: 'commerce', ouvert: () => !!game.shop, fermer: () => shopUi.close(true), jeu: true, echap: true },
    { id: 'fiche', ouvert: vu('#sheet'), fermer: cacher('#sheet', '#sheet-toggle'), lateral: true, echap: true },
    { id: 'sac', ouvert: vu('#bag'), fermer: cacher('#bag', '#bag-toggle'), lateral: true, echap: true },
    { id: 'journal', ouvert: vu('#notes'), fermer: cacher('#notes', '#notes-toggle', '#quests-toggle'), lateral: true, echap: true },
    { id: 'dialogue', ouvert: vu('#dialogue'), fermer: hideDialogue, modal: () => game.dlgLocked, jeu: true, echap: true },
    { id: 'lecture', ouvert: vu('#reading'), fermer: cacher('#reading'), jeu: true, echap: true },
    { id: 'pauses', ouvert: () => pauseUi.panelOpen(), fermer: () => pauseUi.closePanel(), lateral: true, echap: true },
    { id: 'partie', ouvert: vu('#party'), fermer: cacher('#party', '#party-toggle'), echap: true },
    { id: 'journal-tactile', ouvert: ouvertTactile('#log'), fermer: replier('#log', '#log-toggle'), echap: true },
    { id: 'chat-tactile', ouvert: ouvertTactile('#chat'), fermer: replier('#chat', '#chat-toggle'), echap: true },
    { id: 'mort', ouvert: vu('#death'), modal: true }, // ni fermable ni fermée par Échap : on se relève
  );
}
