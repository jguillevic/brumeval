// Prologue (docs/narration/pitch-introduction.md, « Prologue ») : planches peintes fixes à la manière d'un livre d'heures,
// or terni, encres brunes, marges historiées. Seule la cendre bouge, en surimpression.
// Joué une fois, à la création d'un personnage solo, avant le réveil dans le linceul (voir client/main.js).
// Vignettes des planches I à VI : de vraies enluminures du domaine public (sources et licences : LICENSE-ASSETS.md,
// « Enluminures du prologue » ; recadrage et teinte : scripts/enluminures.py). Le reste (marges, drôleries, planche VII,
// médaillons, registre) est dessiné ici en SVG et CSS (styles dans style.css, section « Prologue »).
import { audio } from './audio.js';
import { genreDe } from '../shared/grammaire.js';

const INK = '#2b1c0e';
const ink = (w = 2) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
// Typographie française : espaces insécables avant « ; : ! ? » et à l'intérieur des guillemets.
const fr = (t) => String(t).replace(/« /g, '« ').replace(/ ([»;:!?])/g, ' $1');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Hasard reproductible : les planches sont les mêmes à chaque fois.
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ------------------------------------------------------------------ définitions communes (motifs, dégradés)
const DEFS = `<svg class="pro-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
  <filter id="pro-ink" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/>
  </filter>
  <linearGradient id="pro-hiver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d7a88"/><stop offset="1" stop-color="#dcd8c8"/></linearGradient>
  <symbol id="pro-lis" viewBox="-10 -12 20 24">
    <path d="M0-11C-3-7-3-3 0 2C3-3 3-7 0-11ZM-1 2C-4-2-9-3-9 1C-9 4-6 5-4 3C-5 6-3 7-1 4ZM1 2C4-2 9-3 9 1C9 4 6 5 4 3C5 6 3 7 1 4ZM-5 4H5V6H-5ZM-1 6L-3 11H3L1 6Z" fill="#d9b45e" stroke="#5e4620" stroke-width=".6"/>
  </symbol>
</defs></svg>`;

// ------------------------------------------------------------------ marges historiées
// Rinceaux « à la française » : une tige en trait de plume, des vrilles, des feuilles de lierre dorées.
const LEAF = 'M0 0C-4-3-7-8-3.5-11.5C-1.5-10-0.5-10 0-14C0.5-10 1.5-10 3.5-11.5C7-8 4-3 0 0Z';
function vine(len, across, seed, vertical) {
  const rnd = seeded(seed), mid = across / 2;
  const P = (a, b) => (vertical ? `${b.toFixed(1)} ${a.toFixed(1)}` : `${a.toFixed(1)} ${b.toFixed(1)}`);
  let d = `M${P(0, mid)}`;
  const wave = 46, amp = across * 0.18;
  for (let a = 0; a < len; a += wave) d += ` Q${P(a + wave / 2, mid + (Math.floor(a / wave) % 2 ? amp : -amp) * 2)} ${P(a + wave, mid)}`;
  let out = `<path d="${d}" fill="none" stroke="${INK}" stroke-width=".9"/>`;
  for (let a = 20; a < len - 10; a += 23 + rnd() * 10) {
    const side = rnd() < 0.5 ? -1 : 1;
    const b0 = mid + side * 2, b1 = mid + side * across * (0.26 + rnd() * 0.12);
    const a1 = a + (rnd() - 0.5) * 18;
    out += `<path d="M${P(a, b0)} Q${P(a + 8, (b0 + b1) / 2 + side * 4)} ${P(a1, b1)}" fill="none" stroke="${INK}" stroke-width=".6"/>`;
    const r = rnd();
    const [x, y] = vertical ? [b1, a1] : [a1, b1];
    const rot = (vertical ? (side > 0 ? 90 : -90) : (side > 0 ? 180 : 0)) + (rnd() - 0.5) * 50;
    if (r < 0.62) out += `<path d="${LEAF}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)}) scale(${(0.7 + rnd() * 0.35).toFixed(2)})" fill="#c9a14f" stroke="${INK}" stroke-width=".7"/>`;
    else if (r < 0.82) out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="#d4ae62" stroke="${INK}" stroke-width=".6"/>`;
    else {
      const col = r < 0.91 ? '#8e2b1f' : '#3f5584';
      out += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${[0, 72, 144, 216, 288].map((t) => `<ellipse rx="2" ry="3.6" transform="rotate(${t}) translate(0 -3.4)" fill="${col}" stroke="${INK}" stroke-width=".4"/>`).join('')}<circle r="1.6" fill="#d4ae62"/></g>`;
    }
  }
  return out;
}

// Petites figures du bas de page (drôleries), dessinées à l'encre sur le parchemin.
function skeleton(x, s, pose) {
  const leg = pose ? 'M0 22L-6 34M0 22L7 32L10 36' : 'M0 22L-7 32L-10 36M0 22L5 35';
  return `<g transform="translate(${x} 6) scale(${s})" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round">
    <circle cx="0" cy="0" r="4.2" fill="#efe3c4"/><path d="M-1.6-.4h.1M1.6-.4h.1" stroke-width="1.6"/>
    <path d="M0 4V22M-4 9H4M-4 12.5H4M-3.5 16H3.5"/><path d="M0 7L-11 10L-15 14M0 7L11 10L15 14"/><path d="${leg}"/></g>`;
}
const DROLERIES = {
  danse: () => [40, 75, 110, 145, 180, 215].map((x, i) => skeleton(x, 0.9, i % 2)).join('')
    + `<path d="M24 20H230" stroke="${INK}" stroke-width=".5" stroke-dasharray="2 3" opacity=".5"/>`,
  corbeau: () => `<g transform="translate(110 4)"><path d="M0 22Q10 8 26 12L38 6L34 14Q40 18 34 26Q22 32 8 28L-4 34L0 26Z" fill="#2b2420" stroke="${INK}"/><circle cx="31" cy="12" r="1.2" fill="#d4ae62"/><path d="M-10 36H50" stroke="${INK}"/></g>`,
  cloche: () => `<g transform="translate(116 2)"><path d="M14 4Q4 4 4 18V28L0 34H28L24 28V18Q24 4 14 4Z" fill="#a8843f" stroke="${INK}"/><path d="M10 34Q14 39 18 34" fill="none" stroke="${INK}"/><path d="M14 0V4" stroke="${INK}"/><path d="M9 14L13 20L10 26" fill="none" stroke="#5c1d15" stroke-width="1.2"/></g>`,
  crane: () => `<g transform="translate(118 6)"><path d="M12 0C4 0 0 6 0 13C0 18 3 20 4 22V28H20V22C21 20 24 18 24 13C24 6 20 0 12 0Z" fill="#efe3c4" stroke="${INK}"/><circle cx="7.5" cy="13" r="3" fill="${INK}"/><circle cx="16.5" cy="13" r="3" fill="${INK}"/><path d="M12 17L10.5 20H13.5Z" fill="${INK}"/><path d="M8 24V28M12 24V28M16 24V28" stroke="${INK}" stroke-width=".8"/></g>`,
  lis: () => `<use href="#pro-lis" x="112" y="0" width="34" height="38"/>`,
  sceau: () => `<g transform="translate(128 20)"><circle r="13" fill="#8e1e16" stroke="${INK}"/><circle r="9" fill="none" stroke="#5a0f0a" stroke-width="1.2"/><use href="#pro-lis" x="-6" y="-7" width="12" height="14" opacity=".6"/></g>`,
};
function marges(drolerie) {
  return `<svg class="pro-marge-g" viewBox="0 0 40 640" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">${vine(640, 40, 11, true)}</svg>
  <svg class="pro-marge-b" viewBox="0 0 260 44" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    ${DROLERIES[drolerie]?.() ?? ''}</svg>
  <svg class="pro-marge-h" viewBox="0 0 900 24" preserveAspectRatio="xMinYMid slice" aria-hidden="true" focusable="false">${vine(900, 24, 7, false)}</svg>`;
}

// ------------------------------------------------------------------ les vignettes (4:3)
// new URL(…, import.meta.url) : Vite émet le fichier (démo web, service worker) ou l'inclut dans la page (build solo).
const ENLUMINURES = {
  chroniqueur: new URL('./assets/prologue/chroniqueur.webp', import.meta.url).href,
  tournai: new URL('./assets/prologue/tournai.webp', import.meta.url).href,
  bucher: new URL('./assets/prologue/bucher.webp', import.meta.url).href,
  fondeur: new URL('./assets/prologue/fondeur.webp', import.meta.url).href,
  sonneur: new URL('./assets/prologue/sonneur.webp', import.meta.url).href,
  poitiers: new URL('./assets/prologue/poitiers.webp', import.meta.url).href,
};
const imgArt = (src, label) => `<img class="pro-art pro-enlum" src="${src}" alt="${esc(label)}" decoding="async">`;
const svgArt = (body, label) => `<svg class="pro-art" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(label)}"><g filter="url(#pro-ink)">${body}</g></svg>`;

// Les vignettes brèves des sept coups (médaillons) : un cerf qui se relève, une main hors d'un sillon, des pas dans la neige.
const MEDAILLONS = [
  { label: 'Un cerf se relève dans un ruisseau.', svg: `<rect width="100" height="100" fill="#d8ccab"/>
    <path d="M0 78Q25 72 50 78T100 78V100H0Z" fill="#6f8aa0"/><path d="M8 86h18M40 90h24M72 84h18" stroke="#c4d2dc" stroke-width="1.4"/>
    <path d="M66 58L60 72L63 84" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M24 72Q22 60 34 56L58 52Q64 50 66 44L68 36Q69 30 74 29L80 30L86 33Q86 37 80 38L76 40L75 48Q74 56 70 60L69 72L72 84H67L64 72L62 64Q52 68 42 68L38 76Q33 80 27 78Z" fill="#6b4529" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M74 29L70 18L64 14M70 18L72 10M76 29L80 18L84 10M80 18L88 16M71 30L66 27" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <circle cx="79" cy="32" r=".9" fill="#f0e6c8"/>` },
  { label: 'Une main sort d’un sillon.', svg: `<rect width="100" height="100" fill="#c2a878"/>
    <path d="M0 40Q50 30 100 40M0 58Q50 48 100 58M0 76Q50 66 100 76M0 94Q50 84 100 94" fill="none" stroke="#6e5030" stroke-width="3"/>
    <path d="M40 70L42 50L40 34Q40 30 43 30Q46 30 46 34L47 48L49 28Q49 24 52 24Q55 24 55 28L55 47L58 30Q58 26 61 27Q64 28 63 32L61 50L65 40Q67 37 69 38Q71 40 70 43L64 60Q62 68 58 72Z" fill="#b7aa92" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M36 72Q50 64 64 72" fill="#6e5030" stroke="${INK}" stroke-width="1.6"/>` },
  { label: 'Des pas dans la neige, qui ne vont que dans un sens.', svg: `<rect width="100" height="100" fill="#eceee9"/>
    <path d="M0 30Q50 22 100 32M0 70Q50 62 100 74" fill="none" stroke="#c9ced2" stroke-width="2"/>
    ${[[40, 90], [56, 78], [42, 64], [57, 52], [45, 40], [58, 29], [48, 18], [59, 9]].map(([x, y], i) => `<g transform="translate(${x} ${y}) rotate(${i % 2 ? 8 : -8}) scale(${(1 - i * 0.07).toFixed(2)})" fill="#7d8a98" opacity="${(0.9 - i * 0.07).toFixed(2)}">
      <path d="M0-7Q4-7 4-2Q4 1 2 2Q0 3-2 2Q-4 1-4-2Q-4-7 0-7Z"/><ellipse cy="5.5" rx="2.6" ry="2.3"/></g>`).join('')}` },
];

function walker(x, y, h, col, extra = '') {
  const s = h / 40;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M0-40Q8-39 8-31L12 0H-12L-8-31Q-8-39 0-40Z" fill="${col}" ${ink(1.6)}/>
    <ellipse cx="0" cy="-33" rx="4" ry="4.6" fill="#1f160e"/>${extra}</g>`;
}
const STAFF = `<path d="M10-28L16 2" stroke="#5a3f22" stroke-width="2.4"/>`;
const COIL = `<ellipse cx="-9" cy="-20" rx="6" ry="4" fill="none" stroke="#a88a54" stroke-width="2.4"/>`;

// VII. Une charrette au pied d'un col. Sept hommes. Une lettre fermée de cire rouge.
function artCol() {
  return `<rect width="400" height="300" fill="url(#pro-hiver)"/>
  <path d="M0 150L50 96L84 120L130 62L170 104L210 92L240 106L282 48L330 112L366 86L400 120V180H0Z" fill="#9aa3ab" ${ink(1.4)}/>
  <path d="M130 62L118 78L128 76L136 84L142 74ZM282 48L268 68L280 64L288 74L296 66ZM50 96L42 108L52 106ZM366 86L356 98L368 96Z" fill="#f4f2ec"/>
  <path d="M0 196L60 138L100 162L150 110L188 140L208 128L230 140L270 98L322 160L360 136L400 164V220H0Z" fill="#5d6066" ${ink(1.6)}/>
  <path d="M208 128L200 140L210 138L218 144Z" fill="#e8e6e0"/>
  <path d="M206 132Q190 160 214 176Q238 190 206 206Q180 218 200 236" fill="none" stroke="#d9d6ca" stroke-width="2.4" stroke-dasharray="5 4"/>
  <path d="M0 210Q200 194 400 212V300H0Z" fill="#c8c2b0" ${ink(1.6)}/>
  <path d="M20 236h50M120 250h40M300 230h50M220 276h60" stroke="#a49e8c" stroke-width="1.4"/>
  <path d="M30 206H122L116 236H36Z" fill="#7a5532" ${ink()}/>
  <path d="M40 206Q76 186 112 206" fill="#8a8068" ${ink(1.6)}/>
  <path d="M56 194L58 178L96 178L98 194" fill="none" stroke="#5a3f22" stroke-width="3"/><circle cx="77" cy="178" r="5" fill="#a88a54" ${ink(1.2)}/>
  <path d="M77 183V198" stroke="#a88a54" stroke-width="1.6"/>
  <circle cx="58" cy="242" r="18" fill="none" ${ink(3)}/><path d="M58 224V260M40 242H76M45 229L71 255M71 229L45 255" stroke="${INK}" stroke-width="1.5"/>
  <path d="M122 214L158 222" ${ink(3)}/>
  ${walker(176, 240, 38, '#5b4430', STAFF)}${walker(200, 236, 41, '#4a4a48', COIL)}${walker(222, 242, 36, '#6a2a20', STAFF)}
  ${walker(244, 236, 40, '#5b4430')}${walker(266, 240, 37, '#3e3a36', STAFF)}${walker(288, 236, 39, '#5e5242', COIL)}${walker(310, 242, 35, '#4b3a2c', STAFF)}
  <g transform="rotate(-8 330 266)"><rect x="282" y="244" width="96" height="50" fill="#ead9ad" ${ink(1.6)}/>
    <path d="M282 244L330 272L378 244" fill="none" stroke="${INK}" stroke-width="1.2"/>
    <path d="M326 278l-6 18M334 278l8 16" stroke="#8e1e16" stroke-width="3"/>
    <circle cx="330" cy="272" r="10" fill="#8e1e16" ${ink(1.4)}/><circle cx="330" cy="272" r="6.5" fill="none" stroke="#5a0f0a" stroke-width="1.2"/></g>`;
}

// ------------------------------------------------------------------ déroulé
const NARRATEUR = 'Frère Jean de Venette';
const words = (t) => t.split(/\s+/).length;
const readMs = (t) => 2200 + words(t) * 230; // un peu plus vite que la voix : on lit, on n’écoute pas

function steps(char) {
  const fem = genreDe(char) === 'f';
  const e = fem ? 'e' : '';
  const name = char?.name || '…';
  return [
    { kind: 'noir', sr: 'Noir. Un coup de cloche, très loin. Il ne finit pas de résonner.', sound: 'far', ms: 3400, ash: 0.1 },
    { kind: 'carton', lines: ['Paris, couvent des Carmes de la place Maubert.', 'Hiver de l’an de grâce 1356.'], ms: 4400 },
    { kind: 'planche', n: 'I', img: 'chroniqueur', drolerie: 'danse', alt: 'Enluminure du XIVe siècle : sous des arcades gothiques, un vieil abbé aveugle dicte sa chronique ; à l’autre bout de la pièce, un moine copiste écrit.',
      text: 'En l’an mil trois cent quarante-huit, la mortalité vint par la mer jusqu’à Marseille, puis en Avignon, puis à Paris. J’ai écrit qu’on sortait de l’Hôtel-Dieu plus de cinq cents corps par jour. Je l’ai écrit parce que c’était vrai. Je n’ai pas écrit la suite.' },
    { kind: 'planche', n: 'II', img: 'tournai', drolerie: 'corbeau', alt: 'Enluminure du XIVe siècle : les habitants de Tournai portent des cercueils en foule et les mettent en terre, en 1349.',
      text: 'Au septième soir, ceux qu’on avait couchés se levèrent.', ms: 6000 },
    { kind: 'planche', n: 'III', img: 'bucher', drolerie: 'crane', alt: 'Enluminure du XIVe siècle : au bord d’une rivière, un homme attise un bûcher où brûlent deux corps, devant une foule silencieuse.',
      text: 'Le pape Clément ordonna qu’on brûle les corps, contre l’usage et contre la loi. De leur cendre, on fondit sept cloches. On les baptisa comme on baptise les enfants, avec un parrain, une marraine et un nom. On les appela les Mères.' },
    { kind: 'planche', n: 'IV', img: 'fondeur', drolerie: 'cloche', alt: 'Enluminure du début du XVIe siècle : chez un fondeur, de grosses cloches de bronze ; un ouvrier remue la fonte près du feu.',
      text: 'Quand elles sonnèrent, les morts se recouchèrent. Personne ne demanda ce qu’il y avait dans le bronze. Tout le monde le savait.' },
    { kind: 'carton', lines: ['Abbaye du Glas.', 'Septième nuit d’une fièvre. 1349.'], ms: 4200 },
    { kind: 'glas', n: 'V', img: 'sonneur', drolerie: 'cloche', alt: 'Enluminure du XVe siècle : un sonneur, la tête levée, tire la corde de la cloche d’une petite église.',
      text: 'La plus vieille s’appelait Ossanne. Depuis cette nuit-là, sur cette vallée, il tombe quelque chose qui n’est pas de la neige.' },
    { kind: 'carton', lines: ['Poitiers.', '19 septembre 1356.'], ms: 4000 },
    { kind: 'planche', n: 'VI', img: 'poitiers', drolerie: 'lis', alt: 'Enluminure du XVe siècle : à Poitiers, le roi Jean, couronné, vêtu de fleurs de lis, est pris au milieu des lances anglaises ; des morts gisent à ses pieds.',
      text: 'Cette année, le roi Jean a été pris. Outre-mer aussi, les morts marchent, et l’on ne sait fondre une Mère qu’en Avignon. Les Anglais ne demandent pas seulement de l’or. Ils demandent nos cloches.' },
    { kind: 'planche', n: 'VII', art: artCol, drolerie: 'sceau', alt: 'Une charrette au pied d’un col enneigé. Sept hommes en marche. Au premier plan, une lettre fermée de cire rouge.',
      text: 'Le dauphin a envoyé sept hommes au col de Brumeval pour descendre le bronze du Glas avant eux. On ne m’a pas dit ce qu’ils sont devenus. J’écris ceci pour que quelqu’un, plus tard, le sache.',
      coda: 'La plume s’arrête. Une cendre se pose sur l’encre encore humide.' },
    { kind: 'registre', name, e, ms: 8500 },
    { kind: 'carton', fin: true, lines: ['« Je ne sais pas qui vous pleure. Mais quelqu’un vous pleure. »', 'Mère Aldegonde, prêtresse de la Veille'], ms: 6500 },
    { kind: 'comptine', text: '« Un coup pour dormir, deux coups pour rêver… sept coups à rebours, et maman vient me chercher. »', ms: 7000 },
    { kind: 'noir', sr: 'Silence. Une flamme crépite.', sound: 'flamme', ms: 2800, ash: 0.35 },
  ];
}

// ------------------------------------------------------------------ cendre (canvas en surimpression)
function ashLayer(canvas) {
  const ctx = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flakes = [], level = 0, target = 0, last = performance.now(), raf = 0, W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  };
  const spawn = (top) => ({
    x: Math.random() * W, y: top ? -10 : Math.random() * H, r: 0.6 + Math.random() ** 2 * 2.6,
    vy: 10 + Math.random() * 26, sway: 6 + Math.random() * 18, ph: Math.random() * 6.28, f: 0.3 + Math.random() * 0.8,
    a: 0.35 + Math.random() * 0.5, light: Math.random() < 0.55,
  });
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    level += (target - level) * Math.min(1, dt * 0.6);
    const want = Math.round(level * (W * H) / (calm ? 22000 : 7000));
    while (flakes.length < want) flakes.push(spawn(flakes.length > 0 && level > 0.05));
    if (flakes.length > want + 4) flakes.length = want;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (const p of flakes) {
      p.ph += dt * p.f;
      p.y += p.vy * dt * (calm ? 0.4 : 1);
      const x = p.x + Math.sin(p.ph) * p.sway;
      if (p.y > H + 10) Object.assign(p, spawn(true));
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.light ? '#d9d4ca' : '#6f6a63';
      ctx.beginPath(); ctx.ellipse(x, p.y, p.r, p.r * 0.7, p.ph, 0, 6.283); ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  };
  resize();
  addEventListener('resize', resize);
  raf = requestAnimationFrame(frame);
  return {
    set(v) { target = v; },
    stop() { cancelAnimationFrame(raf); removeEventListener('resize', resize); },
  };
}

// ------------------------------------------------------------------ rendu des étapes
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

function lettrine(text) {
  const t = fr(text);
  return `<span class="pro-lettrine" aria-hidden="true">${esc(t[0])}</span><span class="pro-sr">${esc(t[0])}</span>${esc(t.slice(1))}`;
}

function pageHtml(s, inner) {
  return `<article class="pro-page" aria-label="Planche ${s.n}">
    ${marges(s.drolerie)}
    <figure class="pro-mini">${s.img ? imgArt(ENLUMINURES[s.img], s.alt) : svgArt(s.art(), s.alt)}</figure>
    <div class="pro-col">
      <div class="pro-folio">Planche ${s.n}</div>
      <div class="pro-orateur">${NARRATEUR}</div>
      ${inner}
    </div></article>`;
}

function renderPlanche(s) {
  return el(pageHtml(s, `<p class="pro-text">${lettrine(s.text)}</p>${s.coda ? `<p class="pro-coda">${esc(fr(s.coda))}</p>` : ''}`));
}

function renderGlas(s) {
  const bells = Array.from({ length: 7 }, (_, i) => `<i class="pro-coup" data-i="${i}"></i>`).join('');
  const node = el(pageHtml(s, `<div class="pro-coups" aria-hidden="true">${bells}</div>
    <p class="pro-compte pro-sr" aria-live="polite"></p>
    <p class="pro-text pro-later">${lettrine(s.text)}</p>`));
  node.querySelector('.pro-mini').insertAdjacentHTML('beforeend', '<div class="pro-medaillon" aria-hidden="true"></div>');
  return node;
}

function renderRegistre(s) {
  const row = (who, when, word, cls = '') => `<li class="${cls}"><span class="r-nom">${who}</span><span class="r-date">${when}</span><span class="r-mot">${word}</span></li>`;
  return el(`<article class="pro-page pro-page-registre" aria-label="Planche VIII">
    ${marges('crane')}
    <div class="pro-folio pro-folio-registre">Planche VIII</div>
    <div class="pro-livre">
      <div class="pro-feuillet">
        <h2 class="r-titre">Registre des sépultures</h2>
        <p class="r-lieu">Paroisse de Cendrefort, l’an de grâce MCCCLVI</p>
        <ol class="r-liste">
          ${row('Jehan Corbel, charron', 'le IXe jour d’août', 'Inhumé', 'r-a')}
          ${row('Perrine, fille de Mahaut', 'le XVIIe jour d’août', 'Inhumée', 'r-b')}
          ${row('Aalis Morin, nourrice', 'le XXIVe jour d’août', 'Inhumée', 'r-d')}
          ${row('Un colporteur, sans nom', 'le IIe jour de septembre', 'Inhumé', 'r-c')}
        </ol>
      </div>
      <div class="pro-feuillet">
        <ol class="r-liste" start="5">
          ${row('Guillemette la Fileuse', 'le XXIe jour de septembre', 'Inhumée', 'r-d')}
          ${row('Thibaut Lorrain', 'le IVe jour d’octobre', 'Inhumé', 'r-a')}
          ${row('Six hommes du col, sans nom', 'le Ier jour de décembre', 'Inhumés', 'r-b')}
          <li class="r-moi"><span class="r-nom">${esc(s.name)}</span><span class="r-date">le Ier jour de décembre</span>
            <span class="r-mot"><del>Inhumé${s.e}</del><ins>Rouvert${s.e}</ins></span></li>
        </ol>
        <p class="pro-sr" aria-live="polite"></p>
      </div>
    </div>
    <svg class="pro-lutrin" viewBox="0 0 600 110" preserveAspectRatio="xMidYMin meet" aria-hidden="true" focusable="false">
      <path d="M40 0H560L540 16H60Z" fill="#5a3a20" stroke="#2b1c0e" stroke-width="2"/>
      <path d="M60 16H540" stroke="#8a6238" stroke-width="2"/>
      <path d="M280 16H320V30Q334 34 320 40V62Q334 66 320 72V94H280V72Q266 66 280 62V40Q266 34 280 30Z" fill="#4a2f18" stroke="#2b1c0e" stroke-width="2"/>
      <path d="M292 18V92" stroke="#7a5432" stroke-width="3"/>
      <path d="M300 94L210 108H250L300 100L350 108H390Z" fill="#3a2412" stroke="#2b1c0e" stroke-width="2"/></svg>
  </article>`);
}

function renderCarton(s) {
  return el(`<div class="pro-carton${s.fin ? ' pro-carton-fin' : ''}">
    <div class="pro-carton-orn" aria-hidden="true"></div>
    ${s.lines.map((l, i) => `<p class="${i ? 'pro-carton-date' : 'pro-carton-lieu'}">${esc(fr(l))}</p>`).join('')}
    <div class="pro-carton-orn" aria-hidden="true"></div></div>`);
}

function renderComptine(s) {
  const rnd = seeded(13);
  const t = fr(s.text);
  const spans = t.split(' ').map((w) => `<span style="--r:${((rnd() - 0.5) * 4).toFixed(1)}deg;--y:${((rnd() - 0.5) * 5).toFixed(1)}px">${esc(w)}</span>`).join(' ');
  return el(`<div class="pro-carton pro-comptine"><p aria-label="${esc(t)}"><span aria-hidden="true">${spans}</span></p></div>`);
}

// ------------------------------------------------------------------ lecture
// Joue le prologue ; la promesse se résout à la fin (ou dès qu'on passe), le voile noir s'efface ensuite tout seul.
// Options (essais) : start, l'étape de départ ; auto: false, pas d'avance automatique.
export function playPrologue(char, { start = 0, auto = true } = {}) {
  return new Promise((resolve) => {
    const list = steps(char);
    for (const src of Object.values(ENLUMINURES)) new Image().src = src; // les vignettes arrivent avant leur planche
    const root = el(`<section id="prologue" class="pro" role="dialog" aria-modal="true" aria-label="Prologue" tabindex="-1">
      ${DEFS}
      <div class="pro-stage" aria-live="polite"></div>
      <canvas class="pro-ash" aria-hidden="true"></canvas>
      <div class="pro-flash" aria-hidden="true"></div>
      <p class="pro-hint">Cliquez ou appuyez sur Espace pour tourner la page</p>
      <button type="button" class="pro-skip">Passer le prologue <span aria-hidden="true">›</span></button>
    </section>`);
    document.body.append(root);
    const stage = root.querySelector('.pro-stage'), flash = root.querySelector('.pro-flash');
    const ash = ashLayer(root.querySelector('.pro-ash'));
    audio.prologueWarm();
    let idx = -1, timers = [], finish = null, ended = false, current = null;
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const clear = () => { timers.forEach(clearTimeout); timers = []; finish = null; };
    const hold = (ms) => { if (auto) later(() => go(idx + 1), ms); };

    function show(node) {
      const old = current;
      current = node;
      if (old) { old.classList.remove('in'); old.classList.add('out'); setTimeout(() => old.remove(), 900); }
      stage.append(node);
      void node.offsetWidth; // l'état de départ est posé : le fondu peut partir
      node.classList.add('in');
    }

    function go(i) {
      clear();
      if (ended) return;
      if (i >= list.length) return end();
      idx = i;
      const s = list[i];
      if (s.ash !== undefined) ash.set(s.ash);
      if (s.kind === 'noir') {
        show(el(`<div class="pro-noir"><p class="pro-sr">${esc(s.sr)}</p></div>`));
        if (s.sound) audio.prologueBell(s.sound);
        hold(s.ms);
      } else if (s.kind === 'carton') { show(renderCarton(s)); hold(s.ms); }
      else if (s.kind === 'comptine') { show(renderComptine(s)); hold(s.ms); }
      else if (s.kind === 'planche') { show(renderPlanche(s)); hold(s.ms ?? readMs(s.text) + (s.coda ? 2600 : 0)); }
      else if (s.kind === 'glas') playGlas(s);
      else if (s.kind === 'registre') playRegistre(s);
    }

    // Planche V : sept coups à rebours (la résonance monte, l'attaque vient après), une vignette à chaque coup ;
    // au septième, le son se fend, l'écran blanchit puis grisaille, et la cendre se met à tomber.
    function playGlas(s) {
      const node = renderGlas(s);
      show(node);
      const med = node.querySelector('.pro-medaillon'), compte = node.querySelector('.pro-compte');
      const LEAD = 6.45, GAP = 2.2, START = 0.8; // secondes : durée du rebours avant l'attaque, écart des coups
      const NOMS = ['Premier', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième', 'Sixième', 'Septième'];
      const after = () => {
        node.classList.add('fini');
        ash.set(1);
        hold(readMs(s.text) + 800);
      };
      for (let i = 0; i < 7; i++) {
        later(() => audio.prologueBell(i === 6 ? 'fendu' : 'rebours'), (START + i * GAP) * 1000);
        later(() => {
          node.querySelector(`.pro-coup[data-i="${6 - i}"]`)?.classList.add('on');
          compte.textContent = `${NOMS[i]} coup.`;
          if (i < 6) {
            const m = MEDAILLONS[i % 3];
            med.innerHTML = `<svg viewBox="0 0 100 100" role="img" aria-label="${esc(m.label)}">${m.svg}</svg>`;
            med.classList.add('on');
            later(() => med.classList.remove('on'), 1500);
            node.querySelector('.pro-mini').classList.remove('frappe'); void node.offsetWidth; node.querySelector('.pro-mini').classList.add('frappe');
          } else {
            med.classList.remove('on');
            flash.className = 'pro-flash blanc';
            later(() => { flash.className = 'pro-flash gris'; }, 450);
            later(() => { flash.className = 'pro-flash'; }, 2200);
            later(after, 1600);
          }
        }, (START + LEAD + i * GAP) * 1000);
      }
      finish = () => { clear(); flash.className = 'pro-flash'; med.classList.remove('on'); node.querySelectorAll('.pro-coup').forEach((b) => b.classList.add('on')); after(); };
    }

    // Planche VIII : le nom du personnage s'éclaire ; une main qui tremble barre « Inhumé(e) » et écrit « Rouvert(e) ».
    function playRegistre(s) {
      const node = renderRegistre(s);
      show(node);
      const sr = node.querySelector('[aria-live]');
      const beats = [
        [1400, () => node.classList.add('eclaire')],
        [3000, () => node.classList.add('barre')],
        [4300, () => { node.classList.add('ecrit'); sr.textContent = `${s.name} : le mot « Inhumé${s.e} » est barré ; au-dessus, une main a écrit « Rouvert${s.e} ».`; }],
      ];
      for (const [ms, fn] of beats) later(fn, ms);
      hold(s.ms);
      finish = () => {
        clear();
        node.classList.add('eclaire', 'barre', 'ecrit', 'vite');
        sr.textContent = `${s.name} : le mot « Inhumé${s.e} » est barré ; au-dessus, une main a écrit « Rouvert${s.e} ».`;
        hold(4500);
      };
    }

    function next() {
      if (ended) return;
      if (finish) { const f = finish; finish = null; f(); return; }
      go(idx + 1);
    }
    function end() {
      if (ended) return;
      ended = true;
      clear();
      document.removeEventListener('keydown', onKey, true);
      root.classList.add('fin');
      resolve();
      setTimeout(() => { ash.stop(); root.remove(); }, 1400);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); end(); }
      else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        if (e.target?.closest?.('.pro-skip')) return; // le bouton « Passer » garde ses touches
        e.preventDefault(); next();
      } else return;
      e.stopPropagation();
    }
    root.addEventListener('click', (e) => {
      if (e.target.closest('.pro-skip')) { end(); return; }
      root.querySelector('.pro-hint').classList.add('vu');
      next();
    });
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => root.querySelector('.pro-hint')?.classList.add('vu'), 14000);
    root.focus();
    go(Math.max(0, Math.min(start, list.length - 1)));
  });
}
