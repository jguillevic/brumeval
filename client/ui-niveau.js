// Montée de niveau, côté client (règles : shared/niveaux.js) : une étoile luit sur le médaillon du portrait
// tant qu'un niveau attend d'être validé ; elle ouvre la fenêtre « Niveau N » (PV gagnés, nouveautés de la classe,
// choix du talent, de la sous-classe, ou de l'amélioration de caractéristique / du don). « Plus tard » la referme.
// Le client ne fait que proposer : le serveur valide ({ t: 'levelUp', level, choice }) ou refuse ('levelRefused').
import { ABILITIES, ABILITY_LABELS, CLASSES, FEATS, fmtMod } from '../shared/rules.js';
import {
  SUBCLASSES, TALENTS, choiceKind, featAbility, generalFeatsFor, hasFeat, levelSummary, pendingCount, pendingLevel, subclassesFor, validateLevelChoice,
} from '../shared/niveaux.js';
import { boutonFermerHtml } from './ui-fermer.js';

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.6 6.3 6.8.5-5.2 4.4 1.6 6.6L12 16.8l-5.8 3.5 1.6-6.6-5.2-4.4 6.8-.5z" fill="currentColor" stroke="#3e0d07" stroke-width="1.1" stroke-linejoin="round"/></svg>';
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function createLevelUi({ send, onOpen = () => {} }) {
  let char = null;
  let level = null;     // niveau affiché dans la fenêtre
  let choice = {};      // choix en cours (non envoyé)
  let mode = 'asi';     // 'asi' ou 'feat' (niveaux 4, 8…)
  let error = '';

  const btn = Object.assign(document.createElement('button'), {
    type: 'button', id: 'lvl-up-btn', className: 'lvl-up hidden', innerHTML: STAR,
  });
  btn.setAttribute('aria-label', 'Montée de niveau');
  document.querySelector('#portrait')?.append(btn);
  const box = Object.assign(document.createElement('div'), { id: 'levelup', className: 'hidden' });
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Montée de niveau');
  box.dataset.modal = '';
  document.querySelector('#hud')?.append(box);

  const isOpen = () => !box.classList.contains('hidden');
  function open() {
    if (!char || !pendingLevel(char)) return;
    onOpen();
    box.classList.remove('hidden');
    render();
  }
  function close() { box.classList.add('hidden'); }

  btn.addEventListener('click', () => (isOpen() ? close() : open()));
  // Échap : remet à plus tard (avant le gestionnaire général de main.js, qui ouvrirait le menu).
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) { e.stopImmediatePropagation(); close(); }
  }, true);

  function update(c) {
    char = c;
    const pending = c && pendingLevel(c);
    btn.classList.toggle('hidden', !pending);
    btn.title = pending ? `Niveau ${pending} : ${choiceKind(pending) ? 'choix à faire' : 'nouveautés à valider'}${pendingCount(c) > 1 ? ` (${pendingCount(c)} niveaux en attente)` : ''}` : '';
    if (!pending) return close();
    if (isOpen()) render();
  }

  function onRefused(m) {
    error = m.error ?? 'Choix refusé.';
    if (isOpen()) render(); else open();
  }

  // ------------------------------------------------------------------ rendu
  function render() {
    const lvl = pendingLevel(char);
    if (!lvl) return close();
    if (lvl !== level) { level = lvl; choice = {}; mode = 'asi'; error = ''; }
    const cls = CLASSES[char.cls];
    const s = levelSummary(char, lvl);
    const more = pendingCount(char) - 1;
    const v = validateLevelChoice(char, lvl, choice);
    const hp = `<p class="lv-hp"><b>+${s.hpGain} points de vie</b> <span>(${s.hpBefore} → ${s.hpAfter})</span><br><small>Moyenne du d${s.hitDie} : ${s.avg}, Constitution ${fmtMod(s.conMod)}${s.hpGain !== s.avg + s.conMod ? ', bonus compris' : ''}</small></p>`;
    const news = s.news.length ? `<h5>Nouveautés</h5><ul class="lv-news">${s.news.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
    box.innerHTML = `<div class="scroll">${boutonFermerHtml({ classe: 'en-coin' })}<div class="rod" aria-hidden="true"></div><div class="parchment lv-page">
      <h4>Niveau ${lvl}</h4><p class="lv-sub">${esc(char.name)}, ${cls.name.toLowerCase()}${more > 0 ? ` · encore ${more} niveau${more > 1 ? 'x' : ''} ensuite` : ''}</p>
      <div class="orn-rule" aria-hidden="true"></div>
      ${hp}${news}${choiceHtml(s.kind)}
      <p class="lv-err" aria-live="polite">${esc(error)}</p>
      <div class="lv-actions"><button type="button" class="btn lv-later">Plus tard</button><button type="button" class="primary lv-ok"${v.ok ? '' : ' disabled'}>Valider</button></div>
    </div><div class="rod" aria-hidden="true"></div></div>`;
  }

  const card = (attr, id, on, title, desc, disabled = false) => `<button type="button" class="lv-opt${on ? ' on' : ''}" data-${attr}="${id}"${disabled ? ' disabled' : ''} aria-pressed="${on}"><b>${esc(title)}</b><small>${esc(desc)}</small></button>`;

  function choiceHtml(kind) {
    if (kind === 'talent') {
      return `<h5>Talent</h5><div class="lv-opts">${Object.entries(TALENTS).map(([id, t]) => card('talent', id, choice.talent === id, t.name, t.desc)).join('')}</div>`;
    }
    if (kind === 'subclass') {
      return `<h5>Sous-classe</h5><div class="lv-opts">${subclassesFor(char.cls).map((id) => {
        const sc = SUBCLASSES[id];
        return card('subclass', id, choice.subclass === id, sc.name, `${sc.feature} : ${sc.desc.charAt(0).toLowerCase()}${sc.desc.slice(1)}`);
      }).join('')}</div>`;
    }
    if (kind !== 'asi') return '<p class="lv-none">Rien à choisir à ce niveau : validez pour en prendre acte.</p>';
    const tabs = `<div class="lv-tabs"><button type="button" class="${mode === 'asi' ? 'on' : ''}" data-mode="asi">Caractéristiques</button><button type="button" class="${mode === 'feat' ? 'on' : ''}" data-mode="feat">Don</button></div>`;
    if (mode === 'feat') {
      return `<h5>Amélioration ou don</h5>${tabs}<div class="lv-opts">${generalFeatsFor(char.cls).map((id) => {
        const f = FEATS[id], fa = featAbility(char, id);
        return card('feat', id, choice.feat === id, f.name, hasFeat(char, id) ? 'Déjà pris.' : f.desc.replace('caractéristique d’incantation', fa ? ABILITY_LABELS[fa] : 'caractéristique'), hasFeat(char, id));
      }).join('')}</div>`;
    }
    const asi = choice.asi ?? {};
    const left = 2 - Object.values(asi).reduce((a, b) => a + b, 0);
    const rows = ABILITIES.map((a) => {
      const n = asi[a] ?? 0, sc = char.scores[a];
      return `<li><span>${ABILITY_LABELS[a]}</span><b>${sc}${n ? ` → <em>${sc + n}</em>` : ''}</b>
        <button type="button" class="lv-step" data-dec="${a}"${n ? '' : ' disabled'} aria-label="Retirer un point en ${ABILITY_LABELS[a]}">−</button>
        <button type="button" class="lv-step" data-inc="${a}"${left > 0 && n < 2 && sc + n < 20 ? '' : ' disabled'} aria-label="Ajouter un point en ${ABILITY_LABELS[a]}">+</button></li>`;
    }).join('');
    return `<h5>Amélioration ou don</h5>${tabs}<p class="lv-left">${left ? `${left} point${left > 1 ? 's' : ''} à répartir (+2, ou +1 et +1 ; 20 au plus)` : 'Points répartis.'}</p><ul class="lv-asi">${rows}</ul>`;
  }

  box.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    if (t.classList.contains('lv-later') || t.classList.contains('fermer')) return close();
    if (t.classList.contains('lv-ok')) {
      error = '';
      return send({ t: 'levelUp', level, choice });
    }
    if (t.dataset.mode) { mode = t.dataset.mode; choice = {}; }
    else if (t.dataset.talent) choice = { talent: t.dataset.talent };
    else if (t.dataset.subclass) choice = { subclass: t.dataset.subclass };
    else if (t.dataset.feat) choice = { feat: t.dataset.feat };
    else if (t.dataset.inc || t.dataset.dec) {
      const a = t.dataset.inc ?? t.dataset.dec;
      const asi = { ...(choice.asi ?? {}) };
      asi[a] = (asi[a] ?? 0) + (t.dataset.inc ? 1 : -1);
      if (!asi[a]) delete asi[a];
      choice = { asi };
    } else return;
    error = '';
    render();
  });

  return { update, open, close, isOpen, onRefused };
}
