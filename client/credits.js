// Écran « Crédits » : attributions exigées par les licences des ressources tierces (détail par fichier : LICENSE-ASSETS.md,
// livré avec chaque version). Un lien « Crédits » est ajouté à côté de chaque mention du SRD de l'accueil (.srd).
import './credits.css';
import { boutonFermer } from './ui-fermer.js';

const DEPOT = 'https://github.com/jguillevic/brumeval';
const CC_SA = 'https://creativecommons.org/licenses/by-sa/3.0/';
const CC_BY = 'https://creativecommons.org/licenses/by/3.0/';
const FLARE = 'https://github.com/flareteam/flare-game';

const CONTENU = `
<h2>Crédits et licences</h2>
<p class="cr-intro">Brumeval réutilise des images, des sons et des polices libres. Merci à leurs auteurs. Le détail fichier par fichier est dans
<a href="${DEPOT}/blob/main/LICENSE-ASSETS.md" target="_blank" rel="noopener">LICENSE-ASSETS.md</a>, livré avec le jeu.</p>

<h3>Règles</h3>
<p>This work includes material from the System Reference Document 5.2.1 (« SRD 5.2.1 ») by Wizards of the Coast LLC, available at
<a href="https://www.dndbeyond.com/srd" target="_blank" rel="noopener">dndbeyond.com/srd</a>. The SRD 5.2.1 is licensed under the
<a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noopener">Creative Commons Attribution 4.0 International License</a>.
Les règles sont adaptées au temps réel.</p>

<h3>Personnages, décor et sons — Flare</h3>
<p>Projet <a href="${FLARE}" target="_blank" rel="noopener">Flare</a> (Clint Bellanger et les contributeurs de Flare, dépôt <code>flareteam/flare-game</code>,
commit <code>c641d2a</code>), graphismes sous <a href="${CC_SA}" target="_blank" rel="noopener">CC-BY-SA 3.0</a>.
Auteurs détaillés : <a href="${FLARE}/wiki/Credits" target="_blank" rel="noopener">page de crédits de Flare</a>
(dont Blender Foundation, Hythlodaeus, Lamoot, Lattice, p0ss, TiZiana, Yughues, Public Domain Textures ; concept de l’épée du squelette : Misha, CC-BY 3.0).</p>
<p><b>Modifications</b> : les personnages prérendus (guerrier, magicien, clerc, gobelin, squelette, zombie, goule, PNJ et habitants) sont des œuvres dérivées :
calques superposés, poses extraites et réarrangées en planches, réduits, éclaircis, recolorés ; certains sont rendus avec Blender à partir des modèles 3D de Flare,
habillés pour Brumeval. Les tuiles du décor (sols, arbres, murs, mobilier) sont extraites des planches de Flare, réduites, recadrées, assombries et désaturées.
Ces images modifiées sont redistribuées sous la même licence, <b>CC-BY-SA 3.0</b> (partage à l’identique).</p>

<h3>Musiques et bruitages — Flare et OpenGameArt</h3>
<p>Extraits mixés en mono, normalisés, bouclés et compressés en MP3 (modifications). Sous <a href="${CC_SA}" target="_blank" rel="noopener">CC-BY-SA 3.0</a> :
<b>remaxim</b> (Town Theme, Safe Room Theme, Dungeon Theme, Battle Theme, Heal). Sous <a href="${CC_BY}" target="_blank" rel="noopener">CC-BY 3.0</a> :
<b>Brandon Morris (Augmentality)</b> (Creepy Forest, niveau gagné, pas), <b>artisticdude</b> (pièces d’or). Domaine public ou CC0 :
Luke.RUSTLTD (vent), Ezwa (feu), Bidone (corbeaux), Stephan (treuil), Iwan « qubodup » Gabovitch (porte).</p>

<h3>Portraits — Battle for Wesnoth</h3>
<p>Portraits des artistes de <a href="https://www.wesnoth.org" target="_blank" rel="noopener">Battle for Wesnoth</a>
(<a href="https://github.com/wesnoth/wesnoth" target="_blank" rel="noopener">dépôt</a>, commit <code>48d648a</code>, auteurs crédités dans <code>data/core/about.cfg</code>),
sous licence <a href="https://www.gnu.org/licenses/old-licenses/gpl-2.0.html" target="_blank" rel="noopener">GNU GPL version 2 ou ultérieure</a>.
<b>Modifications</b> : recadrage, fond, désaturation, teinte chaude, vignette, conversion WebP. Ces images restent sous GPL ; l’outil de
transformation (<code>tools/portraits/</code>) est dans le <a href="${DEPOT}" target="_blank" rel="noopener">dépôt de Brumeval</a>, les originaux dans celui de Wesnoth.</p>

<h3>Enluminures du prologue — domaine public</h3>
<p>Miniatures médiévales du domaine public, d’après <a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a> :
Gilles Li Muisis dictant son traité (Courtrai, Openbare Bibliotheek, cod. 135, f. 9v) ; les morts de la peste enterrés à Tournai, <i>Chroniques</i> de
Gilles Li Muisis (Bruxelles, KBR, ms. 13076-77, f. 24v) ; le bûcher des Templiers, <i>Chroniques de France ou de St Denis</i> (British Library, Royal MS 20 C VII, f. 48r) ;
le fondeur de cloches, Codex de Balthasar Behem (Cracovie, Bibliothèque Jagellonne) ; le sacristain sonneur, <i>Hausbuch</i> de la fondation Mendel
(Nuremberg, Stadtbibliothek, Amb. 317.2°, f. 33r) ; la bataille de Poitiers, <i>Chroniques</i> de Froissart (Besançon, Bibliothèque municipale, ms. 864, f. 172).
<b>Modifications</b> : recadrage, couleurs passées, teinte de parchemin, grain, conversion WebP.</p>

<h3>Textures de maçonnerie — Poly Haven</h3>
<p>Photos de <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a> (CC0 1.0), plaquées sur les remparts et les tours rendus avec Blender.</p>

<h3>Polices</h3>
<p>Cinzel (Natanael Gama), EB Garamond (Georg Duffner, Octavio Pardo) et IM Fell English (Igino Marini), sous
<a href="https://openfontlicense.org" target="_blank" rel="noopener">SIL Open Font License 1.1</a>, via <a href="https://fontsource.org" target="_blank" rel="noopener">Fontsource</a>.</p>

<h3>Créations de Brumeval</h3>
<p>Bâtiments, intérieurs, objets, icônes, flammes, loup (modélisés et rendus avec Blender par les scripts de <code>tools/blender/</code>), musique de l’écran titre
et sons synthétisés par le code : œuvres originales du projet Brumeval.</p>
`;

export function installCredits() {
  const ecran = document.createElement('section');
  ecran.id = 'credits';
  ecran.className = 'panel-screen hidden';
  ecran.setAttribute('role', 'dialog');
  ecran.setAttribute('aria-modal', 'true');
  ecran.setAttribute('aria-label', 'Crédits et licences');
  const livre = document.createElement('div');
  livre.className = 'book credits-book';
  livre.innerHTML = CONTENU;
  const retour = document.createElement('button');
  retour.type = 'button';
  retour.className = 'btn-primaire btn-bloc';
  retour.textContent = 'Retour';
  let dernier = null;
  const fermer = () => { ecran.classList.add('hidden'); if (dernier?.isConnected) dernier.focus(); };
  livre.prepend(boutonFermer(fermer));
  livre.append(retour);
  ecran.append(livre);
  document.body.append(ecran);
  retour.addEventListener('click', fermer);
  ecran.addEventListener('click', (e) => { if (e.target === ecran) fermer(); });
  const ouvrir = (depuis) => { dernier = depuis; ecran.classList.remove('hidden'); ecran.scrollTop = 0; retour.focus({ preventScroll: true }); };
  // Capture : Échap ferme l'écran sans toucher aux autres raccourcis du jeu.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || ecran.classList.contains('hidden')) return;
    e.preventDefault(); e.stopImmediatePropagation(); fermer();
  }, true);
  for (const p of document.querySelectorAll('.srd')) {
    p.append(' ');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'credits-lien';
    b.textContent = 'Crédits';
    b.addEventListener('click', () => ouvrir(b));
    p.append(b);
  }
}
