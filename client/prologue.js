// Prologue (docs/narration/pitch-introduction.md, « Prologue ») : planches peintes fixes à la manière d'un livre d'heures,
// or terni, encres brunes, marges historiées. Seule la cendre bouge, en surimpression.
// Joué une fois, à la création d'un personnage solo, avant le réveil dans le linceul (voir client/main.js).
// Tout est dessiné ici (SVG et CSS, styles dans style.css, section « Prologue ») : aucune image à télécharger.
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
  <pattern id="pro-diaper" width="26" height="26" patternUnits="userSpaceOnUse">
    <rect width="26" height="26" fill="#5c1d15"/>
    <path d="M0 13L13 0L26 13L13 26Z" fill="none" stroke="#b08a44" stroke-width=".8" opacity=".75"/>
    <circle cx="13" cy="13" r="1.7" fill="#d4ae62"/><circle cx="0" cy="0" r="1.2" fill="#d4ae62"/><circle cx="26" cy="0" r="1.2" fill="#d4ae62"/>
    <circle cx="0" cy="26" r="1.2" fill="#d4ae62"/><circle cx="26" cy="26" r="1.2" fill="#d4ae62"/>
  </pattern>
  <pattern id="pro-diaper-bleu" width="22" height="22" patternUnits="userSpaceOnUse">
    <rect width="22" height="22" fill="#27324a"/>
    <path d="M11 4v14M4 11h14" stroke="#a88a4c" stroke-width=".7" opacity=".6"/><circle cx="11" cy="11" r="1.4" fill="#c9a24f"/>
  </pattern>
  <filter id="pro-ink" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/>
  </filter>
  <filter id="pro-flou" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
  <linearGradient id="pro-feu" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff2b8"/><stop offset=".45" stop-color="#f2a43c"/><stop offset="1" stop-color="#b03a18"/>
  </linearGradient>
  <radialGradient id="pro-halo"><stop offset="0" stop-color="#ffd98a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
  <linearGradient id="pro-crepuscule" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#34405a"/><stop offset=".6" stop-color="#8d7c66"/><stop offset="1" stop-color="#c7a876"/>
  </linearGradient>
  <linearGradient id="pro-pluie" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5260"/><stop offset="1" stop-color="#959488"/></linearGradient>
  <linearGradient id="pro-gris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#848c94"/><stop offset="1" stop-color="#cfc6a8"/></linearGradient>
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

// ------------------------------------------------------------------ les vignettes (400 × 300)
const svgArt = (body, label) => `<svg class="pro-art" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(label)}"><g filter="url(#pro-ink)">${body}</g></svg>`;

function textLines(x0, x1, y0, y1, step, slope, rnd) {
  let d = '';
  for (let y = y0; y <= y1; y += step) {
    let x = x0;
    while (x < x1 - 6) {
      const w = 6 + rnd() * 16, e = Math.min(x + w, x1);
      d += `M${x.toFixed(1)} ${(y + (x - x0) * slope).toFixed(1)}L${e.toFixed(1)} ${(y + (e - x0) * slope).toFixed(1)}`;
      x = e + 3;
    }
  }
  return `<path d="${d}" stroke="#4a2f16" stroke-width="1.1" opacity=".8"/>`;
}

// I. Une main tachée d'encre, une plume, un registre ouvert à la lueur d'une chandelle.
function artRegistre() {
  const rnd = seeded(3);
  return `<rect width="400" height="300" fill="url(#pro-diaper)"/>
  <path d="M40 160V74Q40 34 76 20Q112 34 112 74V160Z" fill="#1b2335" ${ink()}/>
  <path d="M76 20V160M40 98H112" stroke="${INK}" stroke-width="3"/>
  <circle cx="58" cy="54" r="1.6" fill="#e6cf8a"/><circle cx="94" cy="76" r="1.3" fill="#e6cf8a"/><circle cx="62" cy="128" r="1.1" fill="#e6cf8a"/>
  <circle cx="340" cy="104" r="86" fill="url(#pro-halo)"/>
  <path d="M10 226L388 196L398 300H2Z" fill="#6b4728" ${ink()}/>
  <path d="M12 227L387 197" stroke="#a37b4a" stroke-width="3"/>
  <path d="M74 216Q138 196 200 206L200 264Q138 252 64 270Z" fill="#ecdcb0" ${ink()}/>
  <path d="M200 206Q262 190 326 198L336 254Q264 246 200 264Z" fill="#e3cf9f" ${ink()}/>
  <path d="M200 206V264" stroke="${INK}" stroke-width="1.4"/>
  <rect x="88" y="214" width="9" height="9" fill="#8e2b1f" transform="rotate(-9 92 218)"/>
  ${textLines(102, 192, 216, 254, 6.5, -0.09, rnd)}${textLines(208, 300, 205, 232, 6.5, -0.05, rnd)}
  <path d="M208 239L246 236" stroke="#2b1c0e" stroke-width="1.6"/>
  <ellipse cx="342" cy="192" rx="24" ry="7" fill="#8a6a3a" ${ink(1.6)}/>
  <rect x="333" y="124" width="18" height="66" rx="2" fill="#efe3c6" ${ink(1.6)}/>
  <path d="M337 124q2 10 0 16" stroke="#cdbd9a" stroke-width="2" fill="none"/>
  <path d="M342 86Q353 106 348 117Q342 126 336 117Q331 106 342 86Z" fill="url(#pro-feu)" stroke="#8a3a14" stroke-width="1"/>
  <path d="M342 118V124" stroke="${INK}" stroke-width="1.4"/>
  <path d="M112 300L150 252Q170 236 198 240L210 264L176 300Z" fill="#4a3424" ${ink()}/>
  <path d="M150 252Q170 262 210 264" fill="none" stroke="#6e5238" stroke-width="2"/>
  <path d="M196 240Q206 226 224 228Q240 230 246 238Q242 247 226 247L210 252Q198 252 196 240Z" fill="#d7b18a" ${ink(1.6)}/>
  <path d="M214 234Q226 236 236 236M210 243Q222 244 232 242" fill="none" stroke="${INK}" stroke-width="1"/>
  <ellipse cx="236" cy="236" rx="4" ry="2" fill="#2b1c0e" opacity=".75"/><ellipse cx="226" cy="244" rx="3" ry="1.6" fill="#2b1c0e" opacity=".6"/>
  <path d="M248 238L240 232" stroke="${INK}" stroke-width="2"/>
  <path d="M242 234Q204 186 150 92Q192 128 214 162Q232 196 246 230Z" fill="#f1e8d2" ${ink(1.4)}/>
  <path d="M243 232L156 100" stroke="${INK}" stroke-width="1"/>
  <path d="M222 200l-14 2M212 184l-14 0M200 166l-14-2M188 148l-13-4M176 130l-12-5" stroke="#8d7c60" stroke-width=".8"/>`;
}

// II. Une fosse à la lisière d'un bourg. Une charrette. Un drap qui bouge.
function artFosse() {
  return `<rect width="400" height="300" fill="url(#pro-crepuscule)"/>
  <circle cx="306" cy="138" r="24" fill="#ecd197" opacity=".55"/>
  <path d="M60 64q7-7 14 0q7-7 14 0M104 48q5-5 10 0q5-5 10 0" fill="none" stroke="${INK}" stroke-width="1.8"/>
  <path d="M0 162H28V142L44 130L60 142V162H76V148L92 136L108 148V162H124V122L131 82L138 122V162H160V144L178 132L196 144V162H220V150L232 140L244 150V162H400V178H0Z" fill="#4a3c30" ${ink(1.5)}/>
  <path d="M131 82V72M127 76H135" stroke="${INK}" stroke-width="1.5"/>
  <rect x="44" y="146" width="5" height="6" fill="#e0b660" opacity=".8"/><rect x="182" y="148" width="5" height="6" fill="#e0b660" opacity=".7"/>
  <path d="M0 170Q120 158 220 170T400 166V300H0Z" fill="#76643f" ${ink()}/>
  <path d="M20 200l40-4M260 186l60-6M40 262l70-6M300 270l60-4M120 222l30-2" stroke="#5a4a2c" stroke-width="1.2"/>
  <path d="M136 220Q146 196 174 204Q190 194 204 212Z" fill="#5a4628" ${ink(1.6)}/>
  <path d="M318 214Q330 194 350 202Q370 200 378 222Z" fill="#5a4628" ${ink(1.6)}/>
  <path d="M362 204L372 168M366 170l14 4l-6 16l-12-4Z" fill="#8a8478" ${ink(1.4)}/>
  <path d="M148 216Q232 200 334 216L320 250Q232 266 160 248Z" fill="#1c130b" ${ink()}/>
  <path d="M30 186H130L124 216H36Z" fill="#7a5532" ${ink()}/>
  <path d="M34 196H128M34 206H126" stroke="#4f351d" stroke-width="1.2"/>
  <path d="M130 198L184 210" ${ink(3.5)}/>
  <circle cx="64" cy="224" r="23" fill="none" ${ink(3.4)}/>
  <path d="M64 201V247M41 224H87M48 208L80 240M80 208L48 240" stroke="${INK}" stroke-width="1.8"/>
  <circle cx="64" cy="224" r="4" fill="#4f351d" ${ink(1.2)}/>
  <path d="M190 220Q206 200 230 206Q234 186 238 168Q240 156 246 152Q250 146 254 150Q258 146 261 152Q265 150 266 158Q266 176 262 198Q284 196 304 210Q300 224 280 226Q240 232 194 228Z" fill="#dcd5c4" ${ink(1.8)}/>
  <path d="M242 166Q240 190 234 222M258 170Q256 196 262 224M268 202Q280 212 286 224" fill="none" stroke="#6d665a" stroke-width="1.1"/>
  <path d="M247 156v6M253 153v7M259 155v6" stroke="#8d867a" stroke-width="1"/>
  <path d="M226 176l-8-4M228 188l-9 0M272 172l8-5M272 184l9-1" stroke="${INK}" stroke-width="1" opacity=".55"/>`;
}

function pyre(x, y, s) {
  return `<path d="M${x} ${y - 52 * s}Q${x - 18 * s} ${y - 92 * s} ${x + 6 * s} ${y - 124 * s}Q${x + 24 * s} ${y - 156 * s} ${x + 12 * s} ${y - 200 * s}" stroke="#5f5f5a" stroke-width="${14 * s}" fill="none" opacity=".42" stroke-linecap="round"/>
  <path d="M${x - 24 * s} ${y - 10 * s}Q${x - 20 * s} ${y - 42 * s} ${x - 7 * s} ${y - 34 * s}Q${x} ${y - 66 * s} ${x + 9 * s} ${y - 36 * s}Q${x + 20 * s} ${y - 46 * s} ${x + 24 * s} ${y - 10 * s}Z" fill="url(#pro-feu)" stroke="#7a2a10" stroke-width="1"/>
  <path d="M${x - 32 * s} ${y}L${x + 32 * s} ${y - 9 * s}M${x - 32 * s} ${y - 9 * s}L${x + 32 * s} ${y}M${x - 28 * s} ${y - 15 * s}L${x + 28 * s} ${y - 15 * s}" stroke="#3e2614" stroke-width="${5 * s}" stroke-linecap="round"/>`;
}
function friar(x, y, s, extra = '') {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M0-52Q13-50 13-38L19 0H-19L-13-38Q-13-50 0-52Z" fill="#5b4430" ${ink(1.8)}/>
    <path d="M-7-42Q0-50 7-42Q7-34 0-32Q-7-34-7-42Z" fill="#20160d"/>
    <path d="M-12-20Q0-14 12-20" fill="none" stroke="#3a2a1c" stroke-width="1.4"/>${extra}</g>`;
}
const BASKET = `<path d="M8-30L30-34L28-14L12-12Z" fill="#a07a44" ${ink(1.4)}/><path d="M12-26L29-29M11-20L28-22M16-33L15-13M22-34L21-13" stroke="#6b4e28" stroke-width=".9"/><path d="M9-31Q19-42 30-35Z" fill="#9b968c" ${ink(1)}/>`;
const SHOVEL = `<path d="M6-30L-34 4" stroke="#5a3f22" stroke-width="3"/><path d="M-34 4L-44 12L-38 18L-28 10Z" fill="#8a8478" ${ink(1.2)}/><path d="M-42 12q4-4 8-2" fill="none" stroke="#c9c4b8" stroke-width="2"/>`;

// III. Avignon sous la pluie. Des bûchers au bord du Rhône. Des frères ramassent la cendre dans des paniers d'osier.
function artBuchers() {
  const rnd = seeded(9);
  let rain = '';
  for (let i = 0; i < 70; i++) { const x = rnd() * 420, y = rnd() * 300; rain += `M${x.toFixed(0)} ${y.toFixed(0)}l-6 18`; }
  return `<rect width="400" height="300" fill="url(#pro-pluie)"/>
  <path d="M196 162Q230 140 280 146Q340 136 392 150V176H196Z" fill="#6f6650" ${ink(1.6)}/>
  <path d="M222 152V74H230V66H238V74H246V66H254V74H262V92H286V58H292V50H298V58H304V50H310V58H316V92H338V68H344V60H350V68H356V60H362V68H368V152Z" fill="#a69878" ${ink(1.6)}/>
  <path d="M236 96v14M252 96v14M300 76v16M326 104v14M354 90v14M300 118v16" stroke="#3a2e22" stroke-width="3"/>
  <path d="M0 166H400V206H0Z" fill="#4c5b66" ${ink(1.4)}/>
  <path d="M10 184h40M90 194h60M200 186h50M290 196h70M140 178h30" stroke="#8a9aa4" stroke-width="1.2"/>
  <path d="M0 152H150V172H140Q130 158 120 172H100Q90 158 80 172H60Q50 158 40 172H20Q10 158 0 172Z" fill="#9c8f72" ${ink(1.4)}/>
  <path d="M150 152L160 160L152 172" fill="none" stroke="${INK}" stroke-width="1.4"/>
  <path d="M0 204Q200 196 400 206V300H0Z" fill="#5c4d33" ${ink()}/>
  ${pyre(372, 222, 0.4)}${pyre(318, 228, 0.5)}${pyre(252, 236, 0.62)}${pyre(168, 248, 0.8)}${pyre(66, 264, 1)}
  ${friar(212, 272, 0.78, BASKET)}${friar(128, 290, 1, SHOVEL)}${friar(340, 252, 0.55, BASKET)}
  <path d="M96 290l-14 2" stroke="#9b968c" stroke-width="5" stroke-linecap="round"/>
  <path d="${rain}" stroke="#d6dade" stroke-width="1" opacity=".38"/>`;
}

// IV. La fonte. Une coulée orange dans un moule de terre. Une main y vide un panier gris.
function artFonte() {
  const rnd = seeded(5);
  let ash = '', sparks = '';
  for (let i = 0; i < 46; i++) { const t = rnd(); ash += `<circle cx="${(268 + t * 6 + (rnd() - 0.5) * 12).toFixed(1)}" cy="${(132 + t * 54).toFixed(1)}" r="${(0.8 + rnd() * 1.6).toFixed(1)}" fill="#7d786f"/>`; }
  for (let i = 0; i < 14; i++) sparks += `<circle cx="${(240 + rnd() * 80).toFixed(0)}" cy="${(150 + rnd() * 50).toFixed(0)}" r="${(0.8 + rnd()).toFixed(1)}" fill="#ffd98a"/>`;
  return `<rect width="400" height="300" fill="#2a1b12"/>
  <path d="M0 40H400M0 90H400M0 140H400M60 0V40M180 0V40M300 0V40M120 40V90M240 40V90M360 40V90M30 90V140M330 90V140" stroke="#3d2a1c" stroke-width="2"/>
  <circle cx="82" cy="206" r="70" fill="url(#pro-halo)" opacity=".7"/>
  <path d="M16 236V142Q16 92 80 92Q144 92 144 142V236Z" fill="#6a3f2a" ${ink()}/>
  <path d="M16 150H144M16 176H144M16 202H144M40 92V150M80 92V150M120 92V150M50 150V176M110 150V176" stroke="#4a2a1a" stroke-width="1.4"/>
  <path d="M56 236V192Q80 170 104 192V236Z" fill="url(#pro-feu)" ${ink(1.6)}/>
  <path d="M166 300L186 236H364L384 300Z" fill="#3b2617" ${ink()}/>
  <path d="M100 216Q160 218 204 202Q240 188 272 192" stroke="#ffb050" stroke-width="34" fill="none" opacity=".32" filter="url(#pro-flou)"/>
  <path d="M100 216Q160 218 204 202Q240 188 272 192" stroke="#3a2414" stroke-width="18" fill="none"/>
  <path d="M100 216Q160 218 204 202Q240 188 272 192" stroke="#f09a3a" stroke-width="11" fill="none"/>
  <path d="M100 216Q160 218 204 202Q240 188 272 192" stroke="#ffe7a0" stroke-width="3.5" fill="none"/>
  <path d="M218 292Q222 240 250 222Q260 204 274 200Q288 204 298 222Q326 240 332 292Z" fill="#8c6a44" ${ink()}/>
  <path d="M232 250Q275 240 318 250M224 274Q275 264 328 274" fill="none" stroke="#3a2a1a" stroke-width="3"/>
  <path d="M264 202L260 188H288L284 202Z" fill="#5a3f28" ${ink(1.6)}/>
  <path d="M272 192L274 200" stroke="#ffe7a0" stroke-width="3"/>
  ${sparks}
  <path d="M400 26L330 66Q314 82 320 96L344 104L400 70Z" fill="#4a3424" ${ink()}/>
  <path d="M322 96Q304 98 298 112Q304 124 320 122L338 110Z" fill="#d7b18a" ${ink(1.6)}/>
  <path d="M258 104L316 90L322 132L274 148Z" fill="#a07a44" ${ink(1.8)}/>
  <path d="M262 116L318 103M266 128L320 116M269 140L321 128M276 100L282 146M292 96L298 142M306 93L312 138" stroke="#6b4e28" stroke-width="1"/>
  <path d="M258 104Q262 126 272 146" fill="none" stroke="#9a958b" stroke-width="5" opacity=".8"/>
  ${ash}`;
}

// V. Le clocher vu d'en dessous. Une corde, deux mains de femme.
function artClocher() {
  // Regard vers le haut : quatre murs qui fuient vers l'ouverture du beffroi, assises en anneaux de plus en plus serrés.
  const I = { x0: 136, y0: 62, x1: 264, y1: 158 };
  const at = (k) => ({ x0: I.x0 * k, y0: I.y0 * k, x1: 400 - (400 - I.x1) * k, y1: 300 - (300 - I.y1) * k });
  let rings = '', joints = '';
  for (let i = 1; i < 10; i++) {
    const k = 1 - (1 - i / 10) ** 1.7, r = at(k);
    rings += `M${r.x0.toFixed(1)} ${r.y0.toFixed(1)}H${r.x1.toFixed(1)}V${r.y1.toFixed(1)}H${r.x0.toFixed(1)}Z`;
    const r2 = at(1 - (1 - (i + 1) / 10) ** 1.7);
    for (const t of [0.22, 0.5, 0.78].map((u) => (u + (i % 2) * 0.13) % 1)) {
      joints += `M${(r.x0 + (r.x1 - r.x0) * t).toFixed(1)} ${r.y0.toFixed(1)}L${(r2.x0 + (r2.x1 - r2.x0) * t).toFixed(1)} ${r2.y0.toFixed(1)}`;
      joints += `M${(r.x0 + (r.x1 - r.x0) * t).toFixed(1)} ${r.y1.toFixed(1)}L${(r2.x0 + (r2.x1 - r2.x0) * t).toFixed(1)} ${r2.y1.toFixed(1)}`;
      joints += `M${r.x0.toFixed(1)} ${(r.y0 + (r.y1 - r.y0) * t).toFixed(1)}L${r2.x0.toFixed(1)} ${(r2.y0 + (r2.y1 - r2.y0) * t).toFixed(1)}`;
      joints += `M${r.x1.toFixed(1)} ${(r.y0 + (r.y1 - r.y0) * t).toFixed(1)}L${r2.x1.toFixed(1)} ${(r2.y0 + (r2.y1 - r2.y0) * t).toFixed(1)}`;
    }
  }
  return `<rect width="400" height="300" fill="#16110d"/>
  <path d="M0 0H400L${I.x1} ${I.y0}H${I.x0}Z" fill="#5a4a38" ${ink(1.6)}/>
  <path d="M400 0V300L${I.x1} ${I.y1}V${I.y0}Z" fill="#3e3226" ${ink(1.6)}/>
  <path d="M0 0V300L${I.x0} ${I.y1}V${I.y0}Z" fill="#4d3f30" ${ink(1.6)}/>
  <path d="M0 300H400L${I.x1} ${I.y1}H${I.x0}Z" fill="#33291f" ${ink(1.6)}/>
  <path d="${rings}" fill="none" stroke="#221a12" stroke-width="1.5"/>
  <path d="${joints}" stroke="#221a12" stroke-width="1"/>
  <path d="M0 0L${I.x0} ${I.y0}M400 0L${I.x1} ${I.y0}M400 300L${I.x1} ${I.y1}M0 300L${I.x0} ${I.y1}" stroke="${INK}" stroke-width="2"/>
  <path d="M344 120L366 112V172L344 176Z" fill="#c8c2ae" opacity=".7" ${ink(1.2)}/>
  <rect x="${I.x0}" y="${I.y0}" width="${I.x1 - I.x0}" height="${I.y1 - I.y0}" fill="#0e0a07" ${ink(1.6)}/>
  <path d="M${I.x0} 84H${I.x1}M${I.x0} 136H${I.x1}" stroke="#5a3a20" stroke-width="6"/>
  <circle cx="200" cy="110" r="40" fill="#7a5a2c" ${ink(1.8)}/>
  <circle cx="200" cy="110" r="31" fill="#120c07"/>
  <circle cx="200" cy="110" r="35.5" fill="none" stroke="#c9a25a" stroke-width="1.2"/>
  <path d="M178 84q-6 8-4 16" fill="none" stroke="#e0bf78" stroke-width="2" opacity=".6"/>
  <circle cx="200" cy="114" r="8" fill="#5a4020" ${ink(1.4)}/>
  <path d="M200 122Q206 200 197 300" stroke="#b08a54" stroke-width="7" fill="none"/>
  <path d="M200 122Q206 200 197 300" stroke="#6e5230" stroke-width="7" fill="none" stroke-dasharray="2 5"/>
  <path d="M52 300L140 226Q158 234 174 246L120 300Z" fill="#5a1d17" ${ink()}/>
  <path d="M140 226Q158 234 174 246" fill="none" stroke="#c9a14f" stroke-width="2.4"/>
  <path d="M148 232Q166 212 190 206Q208 202 214 212Q216 222 205 228Q194 236 178 240Z" fill="#e2c29e" ${ink(1.6)}/>
  <path d="M194 207Q210 209 211 220M188 212Q204 214 205 226M182 218Q196 220 198 232" fill="none" stroke="${INK}" stroke-width=".9"/>
  <path d="M348 300L262 272Q246 280 230 292L240 300Z" fill="#5a1d17" ${ink()}/>
  <path d="M262 272Q246 280 230 292" fill="none" stroke="#c9a14f" stroke-width="2.4"/>
  <path d="M256 280Q236 260 212 256Q194 252 188 262Q186 272 197 277Q208 286 224 290Z" fill="#e2c29e" ${ink(1.6)}/>
  <path d="M206 256Q190 258 190 268M212 262Q197 264 197 276M220 268Q206 270 206 282" fill="none" stroke="${INK}" stroke-width=".9"/>`;
}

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

// VI. Des fleurs de lis dans la boue. Un roi à genoux devant un prince vêtu de noir.
function artPoitiers() {
  return `<rect width="400" height="300" fill="url(#pro-gris)"/>
  <path d="M0 140Q80 120 170 134Q260 116 400 132V170H0Z" fill="#7d7a62" ${ink(1.4)}/>
  <path d="M300 136L316 108L332 136ZM338 134L350 114L362 134Z" fill="#c9bfa4" ${ink(1.2)}/>
  <path d="M304 128h24M341 128h18" stroke="#8e2b1f" stroke-width="3"/>
  <path d="M316 108V96L330 100L316 104M350 114V102L362 106L350 110" fill="#8e2b1f" ${ink(1)}/>
  <path d="M0 162Q200 150 400 166V300H0Z" fill="#5b4a32" ${ink()}/>
  <ellipse cx="330" cy="200" rx="34" ry="5" fill="#77797a" opacity=".7"/><ellipse cx="80" cy="190" rx="26" ry="4" fill="#77797a" opacity=".6"/>
  <path d="M8 274Q60 250 120 262Q160 270 196 256L204 288Q150 300 100 296Q50 300 12 296Z" fill="#2f4170" ${ink()}/>
  <path d="M196 256L232 226" stroke="#6b4e28" stroke-width="4" stroke-linecap="round"/><path d="M232 226l8-8" stroke="#6b4e28" stroke-width="4" stroke-dasharray="3 4"/>
  <use href="#pro-lis" x="36" y="264" width="18" height="22"/><use href="#pro-lis" x="86" y="262" width="18" height="22"/>
  <use href="#pro-lis" x="138" y="268" width="16" height="20"/>
  <path d="M30 286q30-8 60 0M110 284q30-6 64-2" fill="none" stroke="#3e3020" stroke-width="2" opacity=".7"/>
  <path d="M110 252Q102 208 116 178Q126 160 144 160Q164 164 168 186L172 226Q190 232 198 252Z" fill="#33467a" ${ink()}/>
  <path d="M110 252Q130 246 150 250Q174 252 198 252" fill="none" stroke="#c9a14f" stroke-width="2.4"/>
  <use href="#pro-lis" x="122" y="190" width="14" height="17"/><use href="#pro-lis" x="146" y="210" width="14" height="17"/><use href="#pro-lis" x="124" y="224" width="12" height="15"/>
  <path d="M166 186Q180 190 186 196L180 204Q170 202 164 198Z" fill="#33467a" ${ink(1.6)}/>
  <path d="M184 194Q192 192 194 198Q192 204 184 204Z" fill="#dcb892" ${ink(1.4)}/>
  <circle cx="148" cy="148" r="13" fill="#dcb892" ${ink(1.6)}/>
  <path d="M156 152Q160 162 152 166Q146 162 148 156Z" fill="#6b4a2a"/>
  <path d="M135 140L137 126L142 134L148 124L154 134L159 126L161 140Z" fill="#d4ae62" ${ink(1.4)}/>
  <path d="M238 272L236 228H252L254 272ZM258 272L258 228H272L276 272Z" fill="#1c1a1d" ${ink(1.6)}/>
  <path d="M232 230Q226 196 234 162Q244 150 256 150Q272 152 276 166L284 230Z" fill="#1c1a1d" ${ink(1.8)}/>
  <path d="M250 182q-6-10 2-16q-2 8 4 14M258 184q-4-12 4-18q-2 10 2 16M266 182q-2-10 6-14q-4 8-2 14" fill="#e8e2d2" stroke="#8d877a" stroke-width=".6"/>
  <path d="M250 186H270" stroke="#d4ae62" stroke-width="1.4"/>
  <circle cx="254" cy="136" r="13" fill="#d8b38c" ${ink(1.6)}/>
  <path d="M240 136Q240 118 254 118Q268 118 268 134L266 126Q254 122 242 128Z" fill="#2a2628" ${ink(1.4)}/>
  <path d="M278 196L284 272" stroke="#b9b9b0" stroke-width="4"/><path d="M270 198H288" stroke="#b9b9b0" stroke-width="4"/><circle cx="278" cy="192" r="4" fill="#d4ae62" ${ink(1.2)}/>
  <path d="M280 200Q276 194 270 196" fill="#d8b38c" ${ink(1.2)}/>`;
}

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
    { kind: 'planche', n: 'I', art: artRegistre, drolerie: 'danse', alt: 'Une main tachée d’encre tient une plume au-dessus d’un registre ouvert, à la lueur d’une chandelle.',
      text: 'En l’an mil trois cent quarante-huit, la mortalité vint par la mer jusqu’à Marseille, puis en Avignon, puis à Paris. J’ai écrit qu’on sortait de l’Hôtel-Dieu plus de cinq cents corps par jour. Je l’ai écrit parce que c’était vrai. Je n’ai pas écrit la suite.' },
    { kind: 'planche', n: 'II', art: artFosse, drolerie: 'corbeau', alt: 'Une fosse à la lisière d’un bourg, au crépuscule. Une charrette. Au bord de la fosse, un drap qui bouge.',
      text: 'Au septième soir, ceux qu’on avait couchés se levèrent.', ms: 6000 },
    { kind: 'planche', n: 'III', art: artBuchers, drolerie: 'crane', alt: 'Avignon sous la pluie. Des bûchers alignés au bord du Rhône ; des frères ramassent la cendre à la pelle dans des paniers d’osier.',
      text: 'Le pape Clément ordonna qu’on brûle les corps, contre l’usage et contre la loi. De leur cendre, on fondit sept cloches. On les baptisa comme on baptise les enfants, avec un parrain, une marraine et un nom. On les appela les Mères.' },
    { kind: 'planche', n: 'IV', art: artFonte, drolerie: 'cloche', alt: 'La fonte : une coulée orange descend dans un moule de terre ; une main y vide un panier de cendre grise.',
      text: 'Quand elles sonnèrent, les morts se recouchèrent. Personne ne demanda ce qu’il y avait dans le bronze. Tout le monde le savait.' },
    { kind: 'carton', lines: ['Abbaye du Glas.', 'Septième nuit d’une fièvre. 1349.'], ms: 4200 },
    { kind: 'glas', n: 'V', art: artClocher, drolerie: 'cloche', alt: 'Le clocher vu d’en dessous : la bouche de la cloche, une corde, deux mains de femme qui la tirent.',
      text: 'La plus vieille s’appelait Ossanne. Depuis cette nuit-là, sur cette vallée, il tombe quelque chose qui n’est pas de la neige.' },
    { kind: 'carton', lines: ['Poitiers.', '19 septembre 1356.'], ms: 4000 },
    { kind: 'planche', n: 'VI', art: artPoitiers, drolerie: 'lis', alt: 'Des fleurs de lis dans la boue. Un roi couronné, à genoux, devant un prince vêtu de noir.',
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
    <figure class="pro-mini">${svgArt(s.art(), s.alt)}</figure>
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
